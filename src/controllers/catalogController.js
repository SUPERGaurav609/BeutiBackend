import fs from 'node:fs/promises'
import path from 'node:path'
import { fileToBase64DataUrl } from '../middlewares/uploadMiddleware.js'
import Category from '../models/Category.js'
import Product from '../models/Product.js'
import SubCategory from '../models/SubCategory.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'
import {
  getCachedStoreData,
  invalidateStoreCache,
  setCachedStoreData,
} from '../utils/storeCache.js'

const parseListField = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

const parseImageListField = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item).trim()).filter(Boolean)
        }
      } catch {
        // Fallback to delimiter split below
      }
    }
    return trimmed
      .split(/,(?=data:|\/uploads\/|https?:\/\/)/i)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

const toBoolean = (value, fallback = true) => {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

const toSlug = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

const getPublicBaseUrl = (req) => `${req.protocol}://${req.get('host')}`

const resolveRelativeApiImages = (items, baseUrl, isProduct = false) =>
  items.map((item) => {
    if (!isProduct) {
      const img = String(item.image || '')
      return img.startsWith('/api/store/')
        ? { ...item, image: `${baseUrl}${img}` }
        : item
    }
    const imgs = Array.isArray(item.images)
      ? item.images.map((img) =>
          String(img || '').startsWith('/api/store/') ? `${baseUrl}${img}` : img
        )
      : []
    return { ...item, images: imgs }
  })

function sendBase64OrRedirect(res, rawImage, notFoundMsg = 'Image not found') {
  const raw = String(rawImage || '').trim()
  if (!raw) {
    throw createHttpError(notFoundMsg, 404)
  }
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return res.redirect(raw)
  }
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) {
    throw createHttpError('Invalid image format', 400)
  }
  const mime = match[1]
  const buffer = Buffer.from(match[2], 'base64')
  res.setHeader('Content-Type', mime)
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  return res.send(buffer)
}

export const getCategoryImage = asyncHandler(async (req, res) => {
  const cat = await Category.findById(req.params.id).select('image').lean()
  if (!cat) throw createHttpError('Category not found', 404)
  return sendBase64OrRedirect(res, cat.image, 'Category image not found')
})

export const getProductImage = asyncHandler(async (req, res) => {
  const idx = Math.max(0, Number.parseInt(req.params.index || '0', 10) || 0)
  const prod = await Product.findById(req.params.id, {
    images: { $slice: [idx, 1] },
  }).lean()
  if (!prod) throw createHttpError('Product not found', 404)
  return sendBase64OrRedirect(res, prod.images?.[0], 'Product image not found')
})

/* ─── Categories ──────────────────────────────────────────────────────────── */
export const getCategories = asyncHandler(async (req, res) => {
  const cached = getCachedStoreData('admin:categories')
  if (cached) {
    return sendSuccess(res, { data: cached })
  }

  const [categories, productCounts] = await Promise.all([
    Category.find().sort({ createdAt: -1 }).allowDiskUse(true).lean(),
    Product.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
  ])

  const countMap = productCounts.reduce((acc, row) => {
    if (row._id) acc[row._id.toString()] = row.count
    return acc
  }, {})

  const data = categories.map((cat) => ({
    ...cat,
    productCount: countMap[cat._id.toString()] || 0,
  }))

  setCachedStoreData('admin:categories', data)
  return sendSuccess(res, { data })
})

export const createCategory = asyncHandler(async (req, res) => {
  const { name, status = 'Active' } = req.body
  if (!name?.trim()) throw createHttpError('Category name is required', 400)

  const slug = toSlug(name)
  const exists = await Category.exists({ $or: [{ name: name.trim() }, { slug }] })
  if (exists) throw createHttpError('Category already exists', 409)

  const image = req.file
    ? fileToBase64DataUrl(req.file)
    : typeof req.body.image === 'string'
      ? req.body.image.trim()
      : ''

  const category = await Category.create({
    name: name.trim(),
    slug,
    image,
    status,
  })
  invalidateStoreCache()

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Category created',
    data: { ...category.toObject(), productCount: 0 },
  })
})

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params
  const updates = {}
  if (req.body.name?.trim()) {
    updates.name = req.body.name.trim()
    updates.slug = toSlug(req.body.name)
  }
  if (req.body.status) updates.status = req.body.status
  if (req.file) {
    updates.image = fileToBase64DataUrl(req.file)
  } else if (typeof req.body.image === 'string') {
    updates.image = req.body.image.trim()
  }

  const category = await Category.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true,
  }).lean()
  if (!category) throw createHttpError('Category not found', 404)
  invalidateStoreCache()

  return sendSuccess(res, { message: 'Category updated', data: category })
})

export const deleteCategory = asyncHandler(async (req, res) => {
  const deleted = await Category.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Category not found', 404)
  invalidateStoreCache()
  return sendSuccess(res, { message: 'Category deleted' })
})

/* ─── Sub-Categories ──────────────────────────────────────────────────────── */
export const getSubCategories = asyncHandler(async (req, res) => {
  const [subCategories, productCounts] = await Promise.all([
    SubCategory.find()
      .populate('category', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    Product.aggregate([{ $group: { _id: '$subCategory', count: { $sum: 1 } } }]),
  ])

  const countMap = productCounts.reduce((acc, row) => {
    if (row._id) acc[row._id.toString()] = row.count
    return acc
  }, {})

  const data = subCategories.map((sub) => ({
    ...sub,
    parentName: sub.category?.name || 'Uncategorized',
    productCount: countMap[sub._id.toString()] || 0,
  }))

  return sendSuccess(res, { data })
})

export const createSubCategory = asyncHandler(async (req, res) => {
  const { name, categoryId, status = 'Active' } = req.body
  if (!name?.trim() || !categoryId) {
    throw createHttpError('Sub-category name and parent category are required', 400)
  }

  const parent = await Category.findById(categoryId).select('_id name').lean()
  if (!parent) throw createHttpError('Parent category not found', 404)

  const subCategory = await SubCategory.create({
    name: name.trim(),
    slug: toSlug(name),
    category: parent._id,
    status,
  })

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Sub-category created',
    data: {
      ...subCategory.toObject(),
      category: parent,
      parentName: parent.name,
      productCount: 0,
    },
  })
})

export const updateSubCategory = asyncHandler(async (req, res) => {
  const updates = {}
  if (req.body.name?.trim()) {
    updates.name = req.body.name.trim()
    updates.slug = toSlug(req.body.name)
  }
  if (req.body.categoryId) updates.category = req.body.categoryId
  if (req.body.status) updates.status = req.body.status

  const updated = await SubCategory.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  })
    .populate('category', 'name')
    .lean()

  if (!updated) throw createHttpError('Sub-category not found', 404)

  return sendSuccess(res, {
    message: 'Sub-category updated',
    data: { ...updated, parentName: updated.category?.name || 'Uncategorized' },
  })
})

export const deleteSubCategory = asyncHandler(async (req, res) => {
  const deleted = await SubCategory.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Sub-category not found', 404)
  return sendSuccess(res, { message: 'Sub-category deleted' })
})

/* ─── Products & Pricing ──────────────────────────────────────────────────── */
export const getProducts = asyncHandler(async (req, res) => {
  const cached = getCachedStoreData('admin:products')
  if (cached) {
    return sendSuccess(res, { data: cached })
  }

  const products = await Product.find({}, { images: { $slice: 1 } })
    .populate('category', 'name')
    .sort({ createdAt: -1 })
    .allowDiskUse(true)
    .lean()

  setCachedStoreData('admin:products', products)
  return sendSuccess(res, { data: products })
})

export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id)
    .populate('category', 'name')
    .lean()
  if (!product) throw createHttpError('Product not found', 404)
  return sendSuccess(res, { data: product })
})

export const createProduct = asyncHandler(async (req, res) => {
  const {
    name,
    brand = 'Outline Belle',
    categoryId,
    mrp,
    price,
    stock = 0,
    netQuantity = '30 ml',
    skinType = 'All Skin Types',
    concerns,
    keyIngredients,
    benefits,
    description = '',
    howToUse = '',
    shelfLife = '24 Months',
    isDermatologicallyTested,
    isParabenFree,
    isCrueltyFree,
    isBestSeller,
    shippingType = 'free',
    shippingCharge = 0,
    status = 'Active',
  } = req.body

  if (!name?.trim() || !categoryId || !mrp || !price) {
    throw createHttpError('Name, category, MRP, and price are required', 400)
  }

  const uploadedFiles = req.files || []
  if (uploadedFiles.length < 5) {
    throw createHttpError('Please upload at least 5 product images', 400)
  }

  const images = uploadedFiles
    .map((file) => fileToBase64DataUrl(file))
    .filter(Boolean)

  const count = await Product.countDocuments()
  const sku = `OB-SKN-${101 + count + Math.floor(Math.random() * 90)}`

  const created = await Product.create({
    sku,
    name: name.trim(),
    brand: brand.trim() || 'Outline Belle',
    category: categoryId,
    mrp: Number(mrp),
    price: Number(price),
    stock: Number(stock) || 0,
    netQuantity: netQuantity.trim() || '30 ml',
    skinType,
    concerns: parseListField(concerns),
    keyIngredients: parseListField(keyIngredients),
    benefits: parseListField(benefits),
    description: description.trim(),
    howToUse: howToUse.trim(),
    shelfLife: shelfLife.trim() || '24 Months',
    isDermatologicallyTested: toBoolean(isDermatologicallyTested, true),
    isParabenFree: toBoolean(isParabenFree, true),
    isCrueltyFree: toBoolean(isCrueltyFree, true),
    isBestSeller: toBoolean(isBestSeller, false),
    shippingType: shippingType === 'paid' ? 'paid' : 'free',
    shippingCharge:
      shippingType === 'paid' ? Math.max(0, Number(shippingCharge) || 0) : 0,
    images,
    status,
  })

  const populated = await Product.findById(created._id)
    .populate('category', 'name')
    .lean()
  invalidateStoreCache()

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Product created',
    data: populated,
  })
})

export const updateProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findById(req.params.id)
  if (!existing) throw createHttpError('Product not found', 404)

  const updates = {}
  if (req.body.name?.trim()) updates.name = req.body.name.trim()
  if (req.body.brand?.trim()) updates.brand = req.body.brand.trim()
  if (req.body.categoryId) updates.category = req.body.categoryId
  if (req.body.mrp !== undefined) updates.mrp = Number(req.body.mrp)
  if (req.body.price !== undefined) updates.price = Number(req.body.price)
  if (req.body.stock !== undefined) updates.stock = Number(req.body.stock)
  if (req.body.netQuantity?.trim()) updates.netQuantity = req.body.netQuantity.trim()
  if (req.body.skinType) updates.skinType = req.body.skinType
  if (req.body.shelfLife?.trim()) updates.shelfLife = req.body.shelfLife.trim()
  if (req.body.concerns !== undefined) updates.concerns = parseListField(req.body.concerns)
  if (req.body.keyIngredients !== undefined) {
    updates.keyIngredients = parseListField(req.body.keyIngredients)
  }
  if (req.body.benefits !== undefined) updates.benefits = parseListField(req.body.benefits)
  if (req.body.description !== undefined) updates.description = req.body.description.trim()
  if (req.body.howToUse !== undefined) updates.howToUse = req.body.howToUse.trim()
  if (req.body.isDermatologicallyTested !== undefined) {
    updates.isDermatologicallyTested = toBoolean(req.body.isDermatologicallyTested, true)
  }
  if (req.body.isParabenFree !== undefined) {
    updates.isParabenFree = toBoolean(req.body.isParabenFree, true)
  }
  if (req.body.isCrueltyFree !== undefined) {
    updates.isCrueltyFree = toBoolean(req.body.isCrueltyFree, true)
  }
  if (req.body.isBestSeller !== undefined) {
    updates.isBestSeller = toBoolean(req.body.isBestSeller, false)
  }
  if (req.body.shippingType !== undefined) {
    const nextShippingType = req.body.shippingType === 'paid' ? 'paid' : 'free'
    updates.shippingType = nextShippingType
    updates.shippingCharge =
      nextShippingType === 'paid'
        ? Math.max(0, Number(req.body.shippingCharge ?? existing.shippingCharge) || 0)
        : 0
  } else if (req.body.shippingCharge !== undefined) {
    updates.shippingCharge = Math.max(0, Number(req.body.shippingCharge) || 0)
  }
  if (req.body.status) updates.status = req.body.status

  if (req.body.existingImages !== undefined || (req.files && req.files.length > 0)) {
    const keptImages = parseImageListField(req.body.existingImages)
    const newImages = (req.files || [])
      .map((file) => fileToBase64DataUrl(file))
      .filter(Boolean)
    const combinedImages = [...keptImages, ...newImages]
    if (combinedImages.length < 5) {
      throw createHttpError('Product must have at least 5 images', 400)
    }

    const removedLegacyImages = (existing.images || []).filter(
      (img) => img.startsWith('/uploads/') && !keptImages.includes(img)
    )
    if (removedLegacyImages.length > 0) {
      await Promise.all(
        removedLegacyImages.map((imgPath) =>
          fs.unlink(path.resolve(imgPath.replace(/^\/+/, ''))).catch(() => {})
        )
      )
    }
    updates.images = combinedImages
  }

  const updated = await Product.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  })
    .populate('category', 'name')
    .lean()
  invalidateStoreCache()

  return sendSuccess(res, { message: 'Product updated', data: updated })
})

export const deleteProduct = asyncHandler(async (req, res) => {
  const deleted = await Product.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Product not found', 404)

  if (Array.isArray(deleted.images) && deleted.images.length > 0) {
    const legacyPaths = deleted.images.filter((img) => img.startsWith('/uploads/'))
    if (legacyPaths.length > 0) {
      await Promise.all(
        legacyPaths.map((imgPath) => {
          const cleanRel = imgPath.replace(/^\/+/, '')
          return fs.unlink(path.resolve(cleanRel)).catch(() => {})
        })
      )
    }
  }
  invalidateStoreCache()

  return sendSuccess(res, { message: 'Product deleted' })
})

/* ─── Public Storefront APIs (Website) ────────────────────────────────────── */
export const getPublicCategories = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  const baseUrl = getPublicBaseUrl(req)
  const cached = getCachedStoreData('store:categories')
  if (cached) {
    return sendSuccess(res, { data: resolveRelativeApiImages(cached, baseUrl, false) })
  }

  const [categories, subCategories, productCounts] = await Promise.all([
    Category.aggregate([
      { $match: { status: 'Active' } },
      { $sort: { createdAt: 1 } },
      {
        $project: {
          name: 1,
          slug: 1,
          status: 1,
          description: 1,
          createdAt: 1,
          updatedAt: 1,
          _isDataImage: {
            $eq: [{ $substrCP: [{ $ifNull: ['$image', ''] }, 0, 11] }, 'data:image/'],
          },
          _imageRaw: {
            $cond: [
              { $eq: [{ $substrCP: [{ $ifNull: ['$image', ''] }, 0, 11] }, 'data:image/'] },
              '',
              { $ifNull: ['$image', ''] },
            ],
          },
        },
      },
    ]),
    SubCategory.find({ status: 'Active' }).sort({ createdAt: 1 }).lean(),
    Product.aggregate([
      { $match: { status: 'Active' } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ])

  const countMap = productCounts.reduce((acc, row) => {
    if (row._id) acc[row._id.toString()] = row.count
    return acc
  }, {})

  const subMap = subCategories.reduce((acc, sub) => {
    const catId = sub.category?.toString()
    if (!catId) return acc
    if (!acc[catId]) acc[catId] = []
    acc[catId].push(sub.name)
    return acc
  }, {})

  const data = categories.map(({ _isDataImage, _imageRaw, ...cat }) => ({
    ...cat,
    image: _isDataImage ? `/api/store/categories/${cat._id}/image` : _imageRaw,
    productCount: countMap[cat._id.toString()] || 0,
    subCategories: subMap[cat._id.toString()] || [],
  }))

  setCachedStoreData('store:categories', data)
  return sendSuccess(res, { data: resolveRelativeApiImages(data, baseUrl, false) })
})

export const getPublicProducts = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  const baseUrl = getPublicBaseUrl(req)
  const categoryParam = String(req.query.category || 'all').trim().toLowerCase()
  const bestSellerParam = req.query.bestSeller === 'true' ? '1' : '0'
  const limitParam = Math.min(Math.max(Number(req.query.limit) || 0, 0), 100)
  const cacheKey = `store:products:${categoryParam}:${bestSellerParam}:${limitParam}`

  const cached = getCachedStoreData(cacheKey)
  if (cached) {
    return sendSuccess(res, { data: resolveRelativeApiImages(cached, baseUrl, true) })
  }

  const filter = { status: 'Active' }

  if (bestSellerParam === '1') {
    filter.isBestSeller = true
  }

  if (categoryParam && categoryParam !== 'all') {
    const cat = await Category.findOne({
      slug: categoryParam,
      status: 'Active',
    })
      .select('_id')
      .lean()
    if (!cat) {
      setCachedStoreData(cacheKey, [])
      return sendSuccess(res, { data: [] })
    }
    filter.category = cat._id
  }

  const pipeline = [
    { $match: filter },
    { $sort: { createdAt: -1 } },
    ...(limitParam > 0 ? [{ $limit: limitParam }] : []),
    {
      $lookup: {
        from: 'categories',
        localField: 'category',
        foreignField: '_id',
        pipeline: [{ $project: { name: 1, slug: 1 } }],
        as: '_catDoc',
      },
    },
    {
      $addFields: {
        category: { $ifNull: [{ $arrayElemAt: ['$_catDoc', 0] }, '$category'] },
        _firstImg: { $ifNull: [{ $arrayElemAt: ['$images', 0] }, ''] },
      },
    },
    {
      $addFields: {
        _firstIsData: { $eq: [{ $substrCP: ['$_firstImg', 0, 11] }, 'data:image/'] },
        _firstNonDataImg: {
          $cond: [
            { $eq: [{ $substrCP: ['$_firstImg', 0, 11] }, 'data:image/'] },
            '',
            '$_firstImg',
          ],
        },
      },
    },
    {
      $project: {
        images: 0,
        _firstImg: 0,
        _catDoc: 0,
      },
    },
  ]

  const rawProducts = await Product.aggregate(pipeline)
  const products = rawProducts.map(({ _firstIsData, _firstNonDataImg, ...prod }) => ({
    ...prod,
    images: _firstIsData
      ? [`/api/store/products/${prod._id}/image/0`]
      : _firstNonDataImg
        ? [_firstNonDataImg]
        : [],
  }))

  setCachedStoreData(cacheKey, products)
  return sendSuccess(res, { data: resolveRelativeApiImages(products, baseUrl, true) })
})

export const getPublicProductById = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  const baseUrl = getPublicBaseUrl(req)
  const { id } = req.params
  const cacheKey = `store:product:${id}`
  const cached = getCachedStoreData(cacheKey)
  if (cached) {
    return sendSuccess(res, {
      data: {
        product: resolveRelativeApiImages([cached.product], baseUrl, true)[0],
        related: resolveRelativeApiImages(cached.related, baseUrl, true),
      },
    })
  }

  const isObjectId = /^[0-9a-fA-F]{24}$/.test(id)

  const product = await Product.findOne(
    isObjectId ? { _id: id, status: 'Active' } : { sku: id, status: 'Active' }
  )
    .populate('category', 'name slug')
    .lean()

  if (!product) {
    throw createHttpError('Product not found', 404)
  }

  const rewrittenProduct = {
    ...product,
    images: Array.isArray(product.images)
      ? product.images.map((img, idx) =>
          String(img || '').startsWith('data:image/')
            ? `/api/store/products/${product._id}/image/${idx}`
            : img
        )
      : [],
  }

  const rawRelated = await Product.aggregate([
    { $match: { status: 'Active', _id: { $ne: product._id } } },
    { $sort: { createdAt: -1 } },
    { $limit: 4 },
    {
      $lookup: {
        from: 'categories',
        localField: 'category',
        foreignField: '_id',
        pipeline: [{ $project: { name: 1, slug: 1 } }],
        as: '_catDoc',
      },
    },
    {
      $addFields: {
        category: { $ifNull: [{ $arrayElemAt: ['$_catDoc', 0] }, '$category'] },
        _firstImg: { $ifNull: [{ $arrayElemAt: ['$images', 0] }, ''] },
      },
    },
    {
      $addFields: {
        _firstIsData: { $eq: [{ $substrCP: ['$_firstImg', 0, 11] }, 'data:image/'] },
        _firstNonDataImg: {
          $cond: [
            { $eq: [{ $substrCP: ['$_firstImg', 0, 11] }, 'data:image/'] },
            '',
            '$_firstImg',
          ],
        },
      },
    },
    {
      $project: {
        images: 0,
        _firstImg: 0,
        _catDoc: 0,
      },
    },
  ])

  const related = rawRelated.map(({ _firstIsData, _firstNonDataImg, ...prod }) => ({
    ...prod,
    images: _firstIsData
      ? [`/api/store/products/${prod._id}/image/0`]
      : _firstNonDataImg
        ? [_firstNonDataImg]
        : [],
  }))

  const payload = { product: rewrittenProduct, related }
  setCachedStoreData(cacheKey, payload)

  return sendSuccess(res, {
    data: {
      product: resolveRelativeApiImages([payload.product], baseUrl, true)[0],
      related: resolveRelativeApiImages(payload.related, baseUrl, true),
    },
  })
})
