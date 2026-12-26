const router = require('express').Router();
const crypto = require('crypto');
const { pool } = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const ah = require('../../utils/asyncHandler');
const { optionalCustomer } = require('../../middlewares/auth.middleware');

async function getCart(req, res) {
  let guest = req.get('x-cart-token');
  if (!req.customer && !guest) guest = crypto.randomBytes(32).toString('hex');
  let rows;
  if (req.customer) {
    [rows] = await pool.execute('SELECT id FROM carts WHERE customer_id=? ORDER BY id DESC LIMIT 1', [req.customer.id]);
  } else {
    [rows] = await pool.execute('SELECT id FROM carts WHERE guest_token=? ORDER BY id DESC LIMIT 1', [guest]);
  }
  let cart = rows[0];
  if (!cart) {
    const [r] = await pool.execute('INSERT INTO carts(customer_id,guest_token,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY))', [req.customer?.id || null, req.customer ? null : guest]);
    cart = { id: r.insertId };
  }
  if (!req.customer && guest) res.set('x-cart-token', guest);
  return cart.id;
}
async function fetchCart(cartId) {
  const [rows] = await pool.execute(`SELECT ci.id item_id,ci.variant_id,ci.quantity,v.title variant_title,v.sku,v.price,v.compare_at_price,p.id product_id,p.name product_name,p.slug,p.status, (SELECT image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.is_primary DESC,pi.sort_order LIMIT 1) image_url,COALESCE(i.quantity-i.reserved_quantity,0) available_stock FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id LEFT JOIN inventory i ON i.variant_id=v.id WHERE ci.cart_id=? ORDER BY ci.id DESC`, [cartId]);
  const items = rows.map((r) => ({ ...r, line_total: Number(r.price) * Number(r.quantity), is_available: r.status === 'active' && Number(r.available_stock) >= Number(r.quantity) }));
  return { items, subtotal: items.reduce((s, i) => s + i.line_total, 0), itemCount: items.reduce((s, i) => s + Number(i.quantity), 0) };
}
router.use(optionalCustomer);
router.get('/', ah(async (req,res)=>{const id=await getCart(req,res);res.json(new ApiResponse(200,'Cart fetched',await fetchCart(id)));}));
router.post('/items', ah(async(req,res)=>{const b=req.body;const qty=b.quantity===undefined?1:Number(b.quantity);if(!Number.isInteger(qty)||qty<1||qty>99)throw new ApiError(422,'Quantity must be an integer between 1 and 99');if(!Number.isInteger(Number(b.variantId))||Number(b.variantId)<1)throw new ApiError(422,'A valid variantId is required');const [variants]=await pool.execute("SELECT v.id,v.product_id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=? AND v.is_active=1 AND p.status='active' AND p.deleted_at IS NULL",[b.variantId]);if(!variants.length)throw new ApiError(404,'Product variant is unavailable');const id=await getCart(req,res);await pool.execute('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=LEAST(quantity+VALUES(quantity),99)',[id,b.variantId,qty]);res.status(201).json(new ApiResponse(201,'Item added to cart',await fetchCart(id)));}));
router.patch('/items/:itemId', ah(async(req,res)=>{const id=await getCart(req,res);const qty=Number(req.body.quantity);if(!Number.isInteger(qty)||qty<1||qty>99)throw new ApiError(422,'Quantity must be between 1 and 99');const[r]=await pool.execute('UPDATE cart_items SET quantity=? WHERE id=? AND cart_id=?',[qty,req.params.itemId,id]);if(!r.affectedRows)throw new ApiError(404,'Cart item not found');res.json(new ApiResponse(200,'Cart item updated',await fetchCart(id)));}));
router.delete('/items/:itemId', ah(async(req,res)=>{const id=await getCart(req,res);const[r]=await pool.execute('DELETE FROM cart_items WHERE id=? AND cart_id=?',[req.params.itemId,id]);if(!r.affectedRows)throw new ApiError(404,'Cart item not found');res.json(new ApiResponse(200,'Cart item removed',await fetchCart(id)));}));
router.delete('/', ah(async(req,res)=>{const id=await getCart(req,res);await pool.execute('DELETE FROM cart_items WHERE cart_id=?',[id]);res.json(new ApiResponse(200,'Cart cleared',{items:[],subtotal:0,itemCount:0}));}));
module.exports=router;
