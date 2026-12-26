class ApiResponse {
  constructor(statusCode, message, data = null, meta = undefined) {
    this.success = statusCode < 400;
    this.statusCode = statusCode;
    this.message = message;
    if (data !== undefined) this.data = data;
    if (meta !== undefined) this.meta = meta;
  }
}
module.exports = ApiResponse;
