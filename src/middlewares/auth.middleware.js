const { verifyAccessToken } = require('../utils/tokens');
const ApiError = require('../utils/ApiError');
const { pool } = require('../config/database');

async function authenticateAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new ApiError(401, 'Admin access token is required');
    const decoded = verifyAccessToken(header.slice(7), 'mandiva-admin');
    const [rows] = await pool.execute('SELECT id, name, email, is_active FROM admin_users WHERE id = ? LIMIT 1', [decoded.sub]);
    const admin = rows[0];
    if (!admin || Number(admin.is_active) !== 1) throw new ApiError(401, 'Admin account is unavailable');
    req.admin = { id: admin.id, name: admin.name, email: admin.email };
    next();
  } catch (error) { next(error); }
}
async function authenticateCustomer(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new ApiError(401, 'Customer access token is required');
    const decoded = verifyAccessToken(header.slice(7), 'mandiva-customer');
    const [rows] = await pool.execute('SELECT id, name, email, phone, is_active FROM customers WHERE id = ? LIMIT 1', [decoded.sub]);
    const customer = rows[0];
    if (!customer || Number(customer.is_active) !== 1) throw new ApiError(401, 'Customer account is unavailable');
    req.customer = customer;
    next();
  } catch (error) { next(error); }
}
async function optionalCustomer(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      const decoded = verifyAccessToken(header.slice(7), 'mandiva-customer');
      const [rows] = await pool.execute('SELECT id, name, email, phone, is_active FROM customers WHERE id = ? LIMIT 1', [decoded.sub]);
      if (rows[0] && Number(rows[0].is_active) === 1) req.customer = rows[0];
    }
    next();
  } catch (error) { next(error); }
}
module.exports = { authenticateAdmin, authenticateCustomer, optionalCustomer };
