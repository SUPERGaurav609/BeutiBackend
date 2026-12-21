import fs from 'node:fs/promises'
import path from 'node:path'
import Category from '../models/Category.js'
import Product from '../models/Product.js'
import SubCategory from '../models/SubCategory.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { createHttpError } from '../utils/httpError.js'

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

/* ─── Categories ──────────────────────────────────────────────────────────── */
export const getCategories = asyncHandler(async (req, res) => {
  const [categories, productCounts] = await Promise.all([
    Category.find().sort({ createdAt: -1 }).lean(),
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

  return sendSuccess(res, { data })
})

export const createCategory = asyncHandler(async (req, res) => {
  const { name, status = 'Active' } = req.body
  if (!name?.trim()) throw createHttpError('Category name is required', 400)

  const slug = toSlug(name)
  const exists = await Category.exists({ $or: [{ name: name.trim() }, { slug }] })
  if (exists) throw createHttpError('Category already exists', 409)

  const category = await Category.create({
    name: name.trim(),
    slug,
    status,
  })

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

  const category = await Category.findByIdAndUpdate(id, updates, {
    new: true,
    runValidators: true,
  }).lean()
  if (!category) throw createHttpError('Category not found', 404)

  return sendSuccess(res, { message: 'Category updated', data: category })
})

export const deleteCategory = asyncHandler(async (req, res) => {
  const deleted = await Category.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Category not found', 404)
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
  const products = await Product.find()
    .populate('category', 'name')
    .sort({ createdAt: -1 })
    .lean()

  return sendSuccess(res, { data: products })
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
    status = 'Active',
  } = req.body

  if (!name?.trim() || !categoryId || !mrp || !price) {
    throw createHttpError('Name, category, MRP, and price are required', 400)
  }

  const uploadedFiles = req.files || []
  if (uploadedFiles.length < 5) {
    await Promise.all(
      uploadedFiles.map((file) => fs.unlink(file.path).catch(() => {}))
    )
    throw createHttpError('Please upload at least 5 product images', 400)
  }

  const images = uploadedFiles.map(
    (file) => `/uploads/products/${file.filename}`
  )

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
    images,
    status,
  })

  const populated = await Product.findById(created._id)
    .populate('category', 'name')
    .lean()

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
  if (req.body.status) updates.status = req.body.status

  if (req.body.existingImages !== undefined || (req.files && req.files.length > 0)) {
    const keptImages = parseListField(req.body.existingImages)
    const newImages = (req.files || []).map(
      (file) => `/uploads/products/${file.filename}`
    )
    const combinedImages = [...keptImages, ...newImages]
    if (combinedImages.length < 5) {
      await Promise.all(
        (req.files || []).map((file) => fs.unlink(file.path).catch(() => {}))
      )
      throw createHttpError('Product must have at least 5 images', 400)
    }

    const removedImages = (existing.images || []).filter(
      (img) => !keptImages.includes(img)
    )
    await Promise.all(
      removedImages.map((imgPath) =>
        fs.unlink(path.resolve(imgPath.replace(/^\/+/, ''))).catch(() => {})
      )
    )
    updates.images = combinedImages
  }

  const updated = await Product.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  })
    .populate('category', 'name')
    .lean()

  return sendSuccess(res, { message: 'Product updated', data: updated })
})

export const deleteProduct = asyncHandler(async (req, res) => {
  const deleted = await Product.findByIdAndDelete(req.params.id).lean()
  if (!deleted) throw createHttpError('Product not found', 404)

  if (Array.isArray(deleted.images) && deleted.images.length > 0) {
    await Promise.all(
      deleted.images.map((imgPath) => {
        const cleanRel = imgPath.replace(/^\/+/, '')
        return fs.unlink(path.resolve(cleanRel)).catch(() => {})
      })
    )
  }

  return sendSuccess(res, { message: 'Product deleted' })
})
