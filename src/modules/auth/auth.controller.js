const service = require('./auth.service');
const ApiResponse = require('../../utils/ApiResponse');
const COOKIE = process.env.ADMIN_REFRESH_COOKIE || 'mandiva_admin_refresh';
const COOKIE_PATH = '/api/v1/admin/auth';
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.COOKIE_SAME_SITE || 'lax', path: COOKIE_PATH, maxAge: 7 * 24 * 60 * 60 * 1000 });
const clearCookie = (res) => res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined });
async function login(req, res) {
  const result = await service.loginAdmin(req.body.email, req.body.password);
  res.cookie(COOKIE, result.refreshToken, cookieOptions());
  res.json(new ApiResponse(200, 'Admin login successful', { admin: result.admin, accessToken: result.accessToken, tokenType: 'Bearer', expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' }));
}
async function refresh(req, res) {
  const result = await service.refreshAdminToken(req.cookies[COOKIE]);
  res.cookie(COOKIE, result.refreshToken, cookieOptions());
  res.json(new ApiResponse(200, 'Token refreshed successfully', { accessToken: result.accessToken, tokenType: 'Bearer' }));
}
async function logout(req, res) {
  await service.logoutAdmin(req.cookies[COOKIE]); clearCookie(res);
  res.json(new ApiResponse(200, 'Admin logged out successfully'));
}
async function me(req, res) { res.json(new ApiResponse(200, 'Admin profile fetched', { admin: req.admin })); }
async function updateProfile(req, res) {
  const admin = await service.updateAdminProfile(req.admin.id, req.body);
  res.json(new ApiResponse(200, 'Admin profile updated', { admin }));
}
async function changePassword(req, res) {
  await service.changeAdminPassword(req.admin.id, req.body.currentPassword, req.body.newPassword);
  clearCookie(res);
  res.json(new ApiResponse(200, 'Password updated. Please log in again.'));
}
module.exports = { login, refresh, logout, me, updateProfile, changePassword };
