const router = require('express').Router();
const { pool } = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const ah = require('../../utils/asyncHandler');
const { authenticateCustomer } = require('../../middlewares/auth.middleware');
router.use(authenticateCustomer);
async function getWishlistId(customerId){let [r]=await pool.execute('SELECT id FROM wishlists WHERE customer_id=?',[customerId]);if(r.length)return r[0].id;const[x]=await pool.execute('INSERT INTO wishlists(customer_id) VALUES(?)',[customerId]);return x.insertId;}
router.get('/',ah(async(req,res)=>{const id=await getWishlistId(req.customer.id);const[rows]=await pool.execute("SELECT p.id,p.name,p.slug,(SELECT MIN(price) FROM product_variants WHERE product_id=p.id AND is_active=1) price,(SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,sort_order LIMIT 1) image_url,wi.created_at FROM wishlist_items wi JOIN products p ON p.id=wi.product_id WHERE wi.wishlist_id=? AND p.status='active' AND p.deleted_at IS NULL ORDER BY wi.created_at DESC",[id]);res.json(new ApiResponse(200,'Wishlist fetched',rows));}));
router.post('/:productId',ah(async(req,res)=>{const[products]=await pool.execute("SELECT id FROM products WHERE id=? AND status='active' AND deleted_at IS NULL",[req.params.productId]);if(!products.length)throw new ApiError(404,'Product not found');const id=await getWishlistId(req.customer.id);await pool.execute('INSERT IGNORE INTO wishlist_items(wishlist_id,product_id) VALUES(?,?)',[id,req.params.productId]);res.status(201).json(new ApiResponse(201,'Product added to wishlist'));}));
router.delete('/:productId',ah(async(req,res)=>{const id=await getWishlistId(req.customer.id);await pool.execute('DELETE FROM wishlist_items WHERE wishlist_id=? AND product_id=?',[id,req.params.productId]);res.json(new ApiResponse(200,'Product removed from wishlist'));}));
module.exports=router;
