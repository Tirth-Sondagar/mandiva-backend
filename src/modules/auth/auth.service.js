const bcrypt = require('bcryptjs');
const ApiError = require('../../utils/ApiError');
const { pool, withTransaction } = require('../../config/database');
const { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken, getRefreshExpiryDate } = require('../../utils/tokens');

async function loginAdmin(email, password) {
  const [rows] = await pool.execute('SELECT id, name, email, password_hash, is_active FROM admin_users WHERE email = ? LIMIT 1', [email.trim().toLowerCase()]);
  const admin = rows[0];
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) throw new ApiError(401, 'Invalid email or password');
  if (Number(admin.is_active) !== 1) throw new ApiError(403, 'Admin account is inactive');
  const accessToken = signAccessToken(admin.id, 'mandiva-admin');
  const refreshToken = signRefreshToken(admin.id, 'mandiva-admin');
  await pool.execute('INSERT INTO admin_refresh_tokens (admin_id, token_hash, expires_at) VALUES (?, ?, ?)', [admin.id, hashToken(refreshToken), getRefreshExpiryDate()]);
  await pool.execute('UPDATE admin_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [admin.id]);
  return { admin: { id: admin.id, name: admin.name, email: admin.email }, accessToken, refreshToken };
}
async function refreshAdminToken(token) {
  if (!token) throw new ApiError(401, 'Refresh session is missing');
  const decoded = verifyRefreshToken(token, 'mandiva-admin');
  const [rows] = await pool.execute('SELECT id, is_active FROM admin_users WHERE id = ? LIMIT 1', [decoded.sub]);
  if (!rows[0] || Number(rows[0].is_active) !== 1) throw new ApiError(401, 'Admin account is unavailable');
  const next = signRefreshToken(decoded.sub, 'mandiva-admin');
  await withTransaction(async (conn) => {
    const [sessions] = await conn.execute('SELECT id FROM admin_refresh_tokens WHERE admin_id = ? AND token_hash = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE', [decoded.sub, hashToken(token)]);
    if (!sessions.length) throw new ApiError(401, 'Refresh session is invalid or already used');
    await conn.execute('UPDATE admin_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [sessions[0].id]);
    await conn.execute('INSERT INTO admin_refresh_tokens (admin_id, token_hash, expires_at) VALUES (?, ?, ?)', [decoded.sub, hashToken(next), getRefreshExpiryDate()]);
  });
  return { accessToken: signAccessToken(decoded.sub, 'mandiva-admin'), refreshToken: next };
}
async function logoutAdmin(token) {
  if (!token) return;
  try {
    const decoded = verifyRefreshToken(token, 'mandiva-admin');
    await pool.execute('UPDATE admin_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE admin_id = ? AND token_hash = ? AND revoked_at IS NULL', [decoded.sub, hashToken(token)]);
  } catch (_) { /* Expired or invalid cookie is still cleared by controller. */ }
}
async function updateAdminProfile(adminId, { name, email }) {
  await pool.execute('UPDATE admin_users SET name = ?, email = ? WHERE id = ?', [name.trim(), email.trim().toLowerCase(), adminId]);
  const [rows] = await pool.execute('SELECT id, name, email, last_login_at FROM admin_users WHERE id = ?', [adminId]);
  return rows[0];
}
async function changeAdminPassword(adminId, currentPassword, newPassword) {
  const [rows] = await pool.execute('SELECT password_hash FROM admin_users WHERE id = ?', [adminId]);
  if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) throw new ApiError(400, 'Current password is incorrect');
  const hash = await bcrypt.hash(newPassword, 12);
  await withTransaction(async (conn) => {
    await conn.execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [hash, adminId]);
    await conn.execute('UPDATE admin_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE admin_id = ? AND revoked_at IS NULL', [adminId]);
  });
}
module.exports = { loginAdmin, refreshAdminToken, logoutAdmin, updateAdminProfile, changeAdminPassword };
