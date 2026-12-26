const ApiError = require('../utils/ApiError');
module.exports = (err, req, res, next) => {
  let error = err;
  if (err && err.code === 'ER_DUP_ENTRY') error = new ApiError(409, 'A record with this value already exists.');
  if (err && err.code === 'ER_NO_REFERENCED_ROW_2') error = new ApiError(400, 'The selected related record does not exist.');
  if (err && err.code === 'ER_ROW_IS_REFERENCED_2') error = new ApiError(409, 'This record is in use and cannot be deleted.');
  const status = Number(error.statusCode) || 500;
  if (status >= 500) console.error(`[${new Date().toISOString()}]`, err);
  res.status(status).json({ success: false, statusCode: status, message: status === 500 ? 'Internal server error' : error.message, errors: error.errors || [], ...(process.env.NODE_ENV === 'development' ? { stack: error.stack } : {}) });
};
