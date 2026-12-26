const auth = require('./customer-auth.service');
const ApiResponse = require('../../utils/ApiResponse');
const { pool } = require('../../config/database');
const COOKIE = process.env.CUSTOMER_REFRESH_COOKIE || 'mandiva_customer_refresh';
const opts = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.COOKIE_SAME_SITE || 'lax', path: '/api/v1/store/auth', maxAge: 7 * 86400000 });
const clear = (res) => res.clearCookie(COOKIE, { ...opts(), maxAge: undefined });
async function mergeGuestCart(customerId, guestToken) { if (!guestToken) return; const [guest] = await pool.execute('SELECT id FROM carts WHERE guest_token=? LIMIT 1',[guestToken]); if (!guest.length) return; const [owned] = await pool.execute('SELECT id FROM carts WHERE customer_id=? ORDER BY id DESC LIMIT 1',[customerId]); let cartId=owned[0]?.id; if (!cartId) { await pool.execute('UPDATE carts SET customer_id=?,guest_token=NULL WHERE id=?',[customerId,guest[0].id]); return; } const [items] = await pool.execute('SELECT variant_id,quantity FROM cart_items WHERE cart_id=?',[guest[0].id]); for (const item of items) await pool.execute('INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES(?,?,?) ON DUPLICATE KEY UPDATE quantity=LEAST(quantity+VALUES(quantity),99)',[cartId,item.variant_id,item.quantity]); await pool.execute('DELETE FROM carts WHERE id=?',[guest[0].id]); }
async function register(req, res) { const out = await auth.register(req.body); await mergeGuestCart(out.customer.id,req.get('x-cart-token')); res.cookie(COOKIE, out.refreshToken, opts()); res.status(201).json(new ApiResponse(201, 'Customer account created', { customer: out.customer, accessToken: out.accessToken, tokenType: 'Bearer' })); }
async function login(req, res) { const out = await auth.login(req.body); await mergeGuestCart(out.customer.id,req.get('x-cart-token')); res.cookie(COOKIE, out.refreshToken, opts()); res.json(new ApiResponse(200, 'Customer login successful', { customer: out.customer, accessToken: out.accessToken, tokenType: 'Bearer' })); }
async function refresh(req, res) { const out = await auth.refresh(req.cookies[COOKIE]); res.cookie(COOKIE, out.refreshToken, opts()); res.json(new ApiResponse(200, 'Token refreshed', { accessToken: out.accessToken, tokenType: 'Bearer' })); }
async function logout(req, res) { await auth.logout(req.cookies[COOKIE]); clear(res); res.json(new ApiResponse(200, 'Logged out successfully')); }
async function forgotPassword(req,res) { const data=await auth.forgotPassword(req.body.email); res.json(new ApiResponse(200,'If an active account exists, password reset instructions have been sent',data)); }
async function resetPassword(req,res) { await auth.resetPassword(req.body.token,req.body.newPassword); res.json(new ApiResponse(200,'Password reset successful. Please log in again.')); }
async function changePassword(req,res) { await auth.changePassword(req.customer.id,req.body.currentPassword,req.body.newPassword); clear(res); res.json(new ApiResponse(200,'Password updated. Please log in again.')); }
async function me(req, res) { res.json(new ApiResponse(200, 'Customer profile fetched', { customer: req.customer })); }
async function updateProfile(req, res) { await pool.execute('UPDATE customers SET name = ?, phone = ? WHERE id = ?', [req.body.name.trim(), req.body.phone || null, req.customer.id]); const [rows] = await pool.execute('SELECT id, name, email, phone FROM customers WHERE id = ?', [req.customer.id]); res.json(new ApiResponse(200, 'Profile updated', { customer: rows[0] })); }
async function addresses(req, res) {
  if (req.method === 'GET') { const [rows] = await pool.execute('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC', [req.customer.id]); return res.json(new ApiResponse(200, 'Addresses fetched', rows)); }
  const b = req.body;
  if (req.method === 'POST') {
    if (b.isDefault) await pool.execute('UPDATE customer_addresses SET is_default=0 WHERE customer_id=?',[req.customer.id]);
    const [r] = await pool.execute('INSERT INTO customer_addresses (customer_id, label, full_name, phone, address_line1, address_line2, city, state, postal_code, country, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [req.customer.id, b.label || 'Home', b.fullName, b.phone, b.addressLine1, b.addressLine2 || null, b.city, b.state, b.postalCode, b.country || 'India', Boolean(b.isDefault)]);
    return res.status(201).json(new ApiResponse(201, 'Address added', { id: r.insertId }));
  }
  if (b.isDefault) await pool.execute('UPDATE customer_addresses SET is_default=0 WHERE customer_id=?',[req.customer.id]);
  const [r] = await pool.execute('UPDATE customer_addresses SET label=?, full_name=?, phone=?, address_line1=?, address_line2=?, city=?, state=?, postal_code=?, country=?, is_default=? WHERE id=? AND customer_id=?', [b.label || 'Home', b.fullName, b.phone, b.addressLine1, b.addressLine2 || null, b.city, b.state, b.postalCode, b.country || 'India', Boolean(b.isDefault), req.params.id, req.customer.id]);
  if (!r.affectedRows) return res.status(404).json({ success: false, message: 'Address not found' });
  res.json(new ApiResponse(200, 'Address updated'));
}
async function deleteAddress(req, res) { const [r] = await pool.execute('DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?', [req.params.id, req.customer.id]); if (!r.affectedRows) return res.status(404).json({ success: false, message: 'Address not found' }); res.json(new ApiResponse(200, 'Address deleted')); }
module.exports = { register, login, refresh, logout, forgotPassword, resetPassword, changePassword, me, updateProfile, addresses, deleteAddress };
