const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mailer = require('../../config/mailer');
const ApiError = require('../../utils/ApiError');
const { pool, withTransaction } = require('../../config/database');
const { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken, getRefreshExpiryDate } = require('../../utils/tokens');
async function issueSession(customer) {
  const accessToken = signAccessToken(customer.id, 'mandiva-customer');
  const refreshToken = signRefreshToken(customer.id, 'mandiva-customer');
  await pool.execute('INSERT INTO customer_refresh_tokens (customer_id, token_hash, expires_at) VALUES (?, ?, ?)', [customer.id, hashToken(refreshToken), getRefreshExpiryDate()]);
  return { accessToken, refreshToken };
}
async function register({ name, email, phone, password }) {
  const [existing] = await pool.execute('SELECT id FROM customers WHERE email = ? LIMIT 1', [email.trim().toLowerCase()]);
  if (existing.length) throw new ApiError(409, 'An account with this email already exists');
  const passwordHash = await bcrypt.hash(password, 12);
  const [result] = await pool.execute('INSERT INTO customers (name, email, phone, password_hash) VALUES (?, ?, ?, ?)', [name.trim(), email.trim().toLowerCase(), phone || null, passwordHash]);
  const customer = { id: result.insertId, name: name.trim(), email: email.trim().toLowerCase(), phone: phone || null };
  return { customer, ...(await issueSession(customer)) };
}
async function login({ email, password }) {
  const [rows] = await pool.execute('SELECT id, name, email, phone, password_hash, is_active FROM customers WHERE email = ? LIMIT 1', [email.trim().toLowerCase()]);
  const customer = rows[0];
  if (!customer || !(await bcrypt.compare(password, customer.password_hash))) throw new ApiError(401, 'Invalid email or password');
  if (Number(customer.is_active) !== 1) throw new ApiError(403, 'Customer account is inactive');
  await pool.execute('UPDATE customers SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [customer.id]);
  const safe = { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone };
  return { customer: safe, ...(await issueSession(safe)) };
}
async function refresh(token) {
  if (!token) throw new ApiError(401, 'Refresh session is missing');
  const decoded = verifyRefreshToken(token, 'mandiva-customer');
  const [customers] = await pool.execute('SELECT id, is_active FROM customers WHERE id = ?', [decoded.sub]);
  if (!customers[0] || Number(customers[0].is_active) !== 1) throw new ApiError(401, 'Customer account is unavailable');
  const next = signRefreshToken(decoded.sub, 'mandiva-customer');
  await withTransaction(async (conn) => {
    const [sessions] = await conn.execute('SELECT id FROM customer_refresh_tokens WHERE customer_id = ? AND token_hash = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE', [decoded.sub, hashToken(token)]);
    if (!sessions.length) throw new ApiError(401, 'Refresh session is invalid or already used');
    await conn.execute('UPDATE customer_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [sessions[0].id]);
    await conn.execute('INSERT INTO customer_refresh_tokens (customer_id, token_hash, expires_at) VALUES (?, ?, ?)', [decoded.sub, hashToken(next), getRefreshExpiryDate()]);
  });
  return { accessToken: signAccessToken(decoded.sub, 'mandiva-customer'), refreshToken: next };
}
async function logout(token) {
  if (!token) return;
  try { const decoded = verifyRefreshToken(token, 'mandiva-customer'); await pool.execute('UPDATE customer_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE customer_id = ? AND token_hash = ? AND revoked_at IS NULL', [decoded.sub, hashToken(token)]); } catch (_) {}
}
async function forgotPassword(email) {
  const [rows] = await pool.execute('SELECT id,name,email FROM customers WHERE email=? AND is_active=1 LIMIT 1',[String(email||'').trim().toLowerCase()]);
  if (!rows.length) return { accepted: true };
  const customer = rows[0];
  const token = crypto.randomBytes(32).toString('hex');
  await pool.execute('UPDATE customer_password_resets SET used_at=UTC_TIMESTAMP() WHERE customer_id=? AND used_at IS NULL',[customer.id]);
  await pool.execute('INSERT INTO customer_password_resets(customer_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 MINUTE))',[customer.id,hashToken(token)]);
  const link = `${(process.env.WEBSITE_URL||'http://localhost:3001').replace(/\/$/,'')}/reset-password?token=${token}`;
  await mailer.sendMail({to:customer.email,subject:'Reset your Mandiva password',text:`Hello ${customer.name}, use this one-time link to reset your password within 30 minutes: ${link}`}).catch(e=>console.error('Password reset email failed:',e.message));
  return { accepted:true, ...(process.env.NODE_ENV==='development' && !mailer.isConfigured() ? { developmentToken:token } : {}) };
}
async function changePassword(customerId,currentPassword,newPassword) {
  const [rows]=await pool.execute('SELECT password_hash FROM customers WHERE id=? LIMIT 1',[customerId]);
  if(!rows.length||!(await bcrypt.compare(currentPassword,rows[0].password_hash)))throw new ApiError(400,'Current password is incorrect');
  const passwordHash=await bcrypt.hash(newPassword,12);
  await withTransaction(async(conn)=>{
    await conn.execute('UPDATE customers SET password_hash=? WHERE id=?',[passwordHash,customerId]);
    await conn.execute('UPDATE customer_refresh_tokens SET revoked_at=UTC_TIMESTAMP() WHERE customer_id=? AND revoked_at IS NULL',[customerId]);
  });
}
async function resetPassword(token,newPassword) {
  if(!token)throw new ApiError(400,'Reset token is required');
  const passwordHash=await bcrypt.hash(newPassword,12);
  await withTransaction(async(conn)=>{
    const[rows]=await conn.execute('SELECT id,customer_id FROM customer_password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() LIMIT 1 FOR UPDATE',[hashToken(token)]);
    if(!rows.length)throw new ApiError(400,'Password reset token is invalid or expired');
    await conn.execute('UPDATE customers SET password_hash=? WHERE id=?',[passwordHash,rows[0].customer_id]);
    await conn.execute('UPDATE customer_password_resets SET used_at=UTC_TIMESTAMP() WHERE id=?',[rows[0].id]);
    await conn.execute('UPDATE customer_refresh_tokens SET revoked_at=UTC_TIMESTAMP() WHERE customer_id=? AND revoked_at IS NULL',[rows[0].customer_id]);
  });
}
module.exports = { register, login, refresh, logout, forgotPassword, resetPassword, changePassword };
