const router = require('express').Router();
const { pool } = require('../../config/database');
const ApiResponse = require('../../utils/ApiResponse');
const ApiError = require('../../utils/ApiError');
const ah = require('../../utils/asyncHandler');
const { getPagination, paginationMeta } = require('../../utils/pagination');

router.get('/categories', ah(async (req, res) => {
  const [rows] = await pool.execute('SELECT id, parent_id, name, slug, description, image_url, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC');
  res.json(new ApiResponse(200, 'Categories fetched', rows));
}));
router.get('/brands', ah(async (req, res) => {
  const [rows] = await pool.execute('SELECT id, name, slug, description, logo_url FROM brands WHERE is_active = 1 ORDER BY name ASC');
  res.json(new ApiResponse(200, 'Brands fetched', rows));
}));
router.get('/products', ah(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query);
  const where = ["p.status = 'active'", 'p.deleted_at IS NULL']; const values = [];
  if (req.query.category) { where.push('p.category_id = ?'); values.push(req.query.category); }
  if (req.query.brand) { where.push('p.brand_id = ?'); values.push(req.query.brand); }
  if (req.query.featured === 'true') where.push('p.is_featured = 1');
  if (req.query.search) { where.push('(p.name LIKE ? OR p.short_description LIKE ?)'); values.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  if (req.query.minPrice !== undefined) { where.push('v.price >= ?'); values.push(Number(req.query.minPrice)); }
  if (req.query.maxPrice !== undefined) { where.push('v.price <= ?'); values.push(Number(req.query.maxPrice)); }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [[count]] = await pool.execute(`SELECT COUNT(DISTINCT p.id) AS total FROM products p JOIN product_variants v ON v.product_id=p.id AND v.is_active=1 ${whereSql}`, values);
  const order = req.query.sort === 'price_asc' ? 'MIN(v.price) ASC' : req.query.sort === 'price_desc' ? 'MIN(v.price) DESC' : req.query.sort === 'oldest' ? 'p.created_at ASC' : 'p.created_at DESC';
  const [rows] = await pool.execute(`SELECT p.id,p.name,p.slug,p.short_description,p.is_featured,c.name AS category_name,b.name AS brand_name,MIN(v.price) AS price,MIN(v.compare_at_price) AS compare_at_price,(SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.is_primary DESC,pi.sort_order ASC LIMIT 1) AS image_url,COALESCE(SUM(i.quantity-i.reserved_quantity),0) AS available_stock FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id JOIN product_variants v ON v.product_id=p.id AND v.is_active=1 LEFT JOIN inventory i ON i.variant_id=v.id ${whereSql} GROUP BY p.id ORDER BY ${order} LIMIT ? OFFSET ?`, [...values, limit, offset]);
  res.json(new ApiResponse(200, 'Products fetched', rows, paginationMeta(page, limit, count.total)));
}));
router.get('/products/:slug', ah(async (req, res) => {
  const [rows] = await pool.execute("SELECT p.*,c.name AS category_name,b.name AS brand_name FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE p.slug=? AND p.status='active' AND p.deleted_at IS NULL LIMIT 1", [req.params.slug]);
  if (!rows.length) throw new ApiError(404, 'Product not found');
  const product = rows[0];
  const [variants] = await pool.execute('SELECT v.id,v.title,v.sku,v.attributes,v.price,v.compare_at_price,v.weight_grams,COALESCE(i.quantity-i.reserved_quantity,0) AS available_stock FROM product_variants v LEFT JOIN inventory i ON i.variant_id=v.id WHERE v.product_id=? AND v.is_active=1 ORDER BY v.id', [product.id]);
  const [images] = await pool.execute('SELECT id,variant_id,image_url,alt_text,sort_order,is_primary FROM product_images WHERE product_id=? ORDER BY is_primary DESC,sort_order ASC', [product.id]);
  const [reviewStats] = await pool.execute("SELECT COUNT(*) AS review_count, COALESCE(AVG(rating),0) AS average_rating FROM reviews WHERE product_id=? AND status='approved'", [product.id]);
  delete product.deleted_at;
  res.json(new ApiResponse(200, 'Product details fetched', { ...product, variants, images, reviews: reviewStats[0] }));
}));
module.exports = router;
