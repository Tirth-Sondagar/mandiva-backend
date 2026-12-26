const router = require('express').Router();
const { buildResourceRouter } = require('../../utils/crudFactory');
const { pool } = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const ah = require('../../utils/asyncHandler');
const slugify = require('../../utils/slugify');
const { logActivity } = require('../../middlewares/activity.middleware');
const { authenticateAdmin } = require('../../middlewares/auth.middleware');
router.use(authenticateAdmin);

router.use('/categories', buildResourceRouter({ table: 'categories', label: 'Categories', labelSingular: 'Category', fields: ['parent_id', 'name', 'slug', 'description', 'image_url', 'sort_order', 'is_active', 'seo_title', 'seo_description'], required: ['name'], slugField: 'slug', activeField: 'is_active', search: ['name', 'slug'], orderBy: 'sort_order ASC, id DESC' }));
router.use('/brands', buildResourceRouter({ table: 'brands', label: 'Brands', labelSingular: 'Brand', fields: ['name', 'slug', 'description', 'logo_url', 'is_active'], required: ['name'], slugField: 'slug', activeField: 'is_active', search: ['name', 'slug'] }));

router.get('/products', ah(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20)), offset = (page - 1) * limit;
  const where = ['p.deleted_at IS NULL']; const values = [];
  if (req.query.status) { where.push('p.status=?'); values.push(req.query.status); }
  if (req.query.search) { where.push('(p.name LIKE ? OR p.sku LIKE ?)'); values.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  const ws = `WHERE ${where.join(' AND ')}`; const [[cnt]] = await pool.execute(`SELECT COUNT(*) total FROM products p ${ws}`, values);
  const [rows] = await pool.execute(`SELECT p.*,c.name category_name,b.name brand_name,(SELECT MIN(price) FROM product_variants WHERE product_id=p.id) min_price,(SELECT MAX(price) FROM product_variants WHERE product_id=p.id) max_price,(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM product_variants v LEFT JOIN inventory i ON i.variant_id=v.id WHERE v.product_id=p.id) available_stock FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id ${ws} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`, [...values, limit, offset]);
  res.json(new ApiResponse(200, 'Products fetched', rows, { page, limit, total: cnt.total, totalPages: Math.ceil(cnt.total / limit) }));
}));
router.get('/products/:id', ah(async (req, res) => {
  const [p] = await pool.execute('SELECT * FROM products WHERE id=? AND deleted_at IS NULL', [req.params.id]); if (!p.length) throw new ApiError(404, 'Product not found');
  const [variants] = await pool.execute('SELECT v.*,COALESCE(i.quantity,0) quantity,COALESCE(i.reserved_quantity,0) reserved_quantity,COALESCE(i.reorder_level,5) reorder_level FROM product_variants v LEFT JOIN inventory i ON i.variant_id=v.id WHERE v.product_id=? ORDER BY v.id', [req.params.id]);
  const [images] = await pool.execute('SELECT * FROM product_images WHERE product_id=? ORDER BY is_primary DESC,sort_order', [req.params.id]);
  res.json(new ApiResponse(200, 'Product fetched', { ...p[0], variants, images }));
}));
router.post('/products', logActivity('product.create', 'product'), ah(async (req, res) => {
  const b = req.body; if (!b.name || !Array.isArray(b.variants) || !b.variants.length) throw new ApiError(422, 'Product name and at least one variant are required');
  const productId = await require('../../config/database').withTransaction(async (conn) => {
    const slug = b.slug || slugify(b.name); const [r] = await conn.execute('INSERT INTO products(category_id,brand_id,name,slug,short_description,description,sku,status,is_featured,tax_rate,seo_title,seo_description) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [b.categoryId || null, b.brandId || null, b.name, slug, b.shortDescription || null, b.description || null, b.sku || null, b.status || 'draft', Boolean(b.isFeatured), Math.min(100, Math.max(0, Number(b.taxRate) || 0)), b.seoTitle || null, b.seoDescription || null]);
    for (const v of b.variants) { if (!v.sku || v.price === undefined || !Number.isFinite(Number(v.price)) || Number(v.price) < 0) throw new ApiError(422, 'Every variant needs a unique SKU and non-negative price'); const [vr] = await conn.execute('INSERT INTO product_variants(product_id,title,sku,attributes,price,compare_at_price,cost_price,weight_grams,is_active) VALUES(?,?,?,?,?,?,?,?,?)', [r.insertId, v.title || 'Default', v.sku, JSON.stringify(v.attributes || {}), Number(v.price), v.compareAtPrice ?? null, v.costPrice ?? null, v.weightGrams ?? null, v.isActive === false ? 0 : 1]); await conn.execute('INSERT INTO inventory(variant_id,quantity,reserved_quantity,reorder_level) VALUES(?,?,0,?)', [vr.insertId, Math.max(0, Number(v.stock) || 0), Math.max(0, Number(v.reorderLevel) || 5)]); }
    return r.insertId;
  });
  res.status(201).json(new ApiResponse(201, 'Product created with variants and stock', { id: productId }));
}));
router.patch('/products/:id', logActivity('product.update', 'product'), ah(async (req, res) => {
  const map = { categoryId: 'category_id', brandId: 'brand_id', name: 'name', slug: 'slug', shortDescription: 'short_description', description: 'description', sku: 'sku', status: 'status', isFeatured: 'is_featured', taxRate: 'tax_rate', seoTitle: 'seo_title', seoDescription: 'seo_description' }; const keys = [], vals = [];
  for (const [k, col] of Object.entries(map)) if (req.body[k] !== undefined) { keys.push(`${col}=?`); vals.push(k === 'isFeatured' ? Boolean(req.body[k]) : req.body[k]); }
  if (!keys.length) throw new ApiError(400, 'No editable product fields supplied'); vals.push(req.params.id);
  const [r] = await pool.execute(`UPDATE products SET ${keys.join(',')} WHERE id=? AND deleted_at IS NULL`, vals); if (!r.affectedRows) throw new ApiError(404, 'Product not found'); res.json(new ApiResponse(200, 'Product updated'));
}));
router.post('/products/:id/variants', ah(async (req, res) => {
  const b = req.body; const price = Number(b.price); const stock = Number(b.stock ?? 0); const reorderLevel = Number(b.reorderLevel ?? 5);
  if (!b.sku || b.price === undefined || !Number.isFinite(price) || price < 0) throw new ApiError(422, 'A unique SKU and non-negative price are required');
  if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(reorderLevel) || reorderLevel < 0) throw new ApiError(422, 'Stock and reorderLevel must be non-negative integers');
  if (b.compareAtPrice !== undefined && b.compareAtPrice !== null && (!Number.isFinite(Number(b.compareAtPrice)) || Number(b.compareAtPrice) < 0)) throw new ApiError(422, 'compareAtPrice must be non-negative');
  if (b.costPrice !== undefined && b.costPrice !== null && (!Number.isFinite(Number(b.costPrice)) || Number(b.costPrice) < 0)) throw new ApiError(422, 'costPrice must be non-negative');
  const id = await require('../../config/database').withTransaction(async (conn) => { const [product] = await conn.execute('SELECT id FROM products WHERE id=? AND deleted_at IS NULL', [req.params.id]); if (!product.length) throw new ApiError(404, 'Product not found'); const [r] = await conn.execute('INSERT INTO product_variants(product_id,title,sku,attributes,price,compare_at_price,cost_price,weight_grams,is_active) VALUES(?,?,?,?,?,?,?,?,?)', [req.params.id, b.title || 'Default', b.sku, JSON.stringify(b.attributes || {}), price, b.compareAtPrice ?? null, b.costPrice ?? null, b.weightGrams ?? null, b.isActive === false ? 0 : 1]); await conn.execute('INSERT INTO inventory(variant_id,quantity,reorder_level) VALUES(?,?,?)', [r.insertId, stock, reorderLevel]); return r.insertId; }); res.status(201).json(new ApiResponse(201, 'Variant created', { id }));
}));
router.patch('/variants/:id', ah(async (req, res) => { for (const field of ['price', 'compareAtPrice', 'costPrice']) if (req.body[field] !== undefined && req.body[field] !== null && (!Number.isFinite(Number(req.body[field])) || Number(req.body[field]) < 0)) throw new ApiError(422, `${field} must be non-negative`); if (req.body.weightGrams !== undefined && (!Number.isInteger(Number(req.body.weightGrams)) || Number(req.body.weightGrams) < 0)) throw new ApiError(422, 'weightGrams must be a non-negative integer'); const map = { title: 'title', sku: 'sku', attributes: 'attributes', price: 'price', compareAtPrice: 'compare_at_price', costPrice: 'cost_price', weightGrams: 'weight_grams', isActive: 'is_active' }; const keys = [], vals = []; for (const [k, c] of Object.entries(map)) if (req.body[k] !== undefined) { keys.push(`${c}=?`); vals.push(k === 'attributes' ? JSON.stringify(req.body[k]) : req.body[k]); } if (!keys.length) throw new ApiError(400, 'No variant fields supplied'); vals.push(req.params.id); const [r] = await pool.execute(`UPDATE product_variants SET ${keys.join(',')} WHERE id=?`, vals); if (!r.affectedRows) throw new ApiError(404, 'Variant not found'); res.json(new ApiResponse(200, 'Variant updated')); }));
router.delete('/products/:id', logActivity('product.archive', 'product'), ah(async (req, res) => { const [r] = await pool.execute("UPDATE products SET status='archived',deleted_at=UTC_TIMESTAMP() WHERE id=? AND deleted_at IS NULL", [req.params.id]); if (!r.affectedRows) throw new ApiError(404, 'Product not found'); res.json(new ApiResponse(200, 'Product archived')); }));
module.exports = router;
