const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const ApiError = require('./ApiError');

function assertJwtSecrets() {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (!process.env[key] || process.env[key].length < 32 || process.env[key].startsWith('REPLACE_')) {
      throw new Error(`${key} must be configured with at least 32 characters.`);
    }
  }
  if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT access and refresh secrets must be different.');
  }
}
function signAccessToken(subject, audience) {
  return jwt.sign({ sub: String(subject), type: 'access', aud: audience }, process.env.JWT_ACCESS_SECRET, { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' });
}
function signRefreshToken(subject, audience) {
  return jwt.sign({ sub: String(subject), type: 'refresh', aud: audience, jti: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' });
}
function verifyAccessToken(token, audience) {
  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { audience });
    if (decoded.type !== 'access' || !decoded.sub) throw new Error('Invalid token type');
    return decoded;
  } catch (_) { throw new ApiError(401, 'Invalid or expired access token'); }
}
function verifyRefreshToken(token, audience) {
  try {
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET, { audience });
    if (decoded.type !== 'refresh' || !decoded.sub) throw new Error('Invalid token type');
    return decoded;
  } catch (_) { throw new ApiError(401, 'Invalid or expired refresh token'); }
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function getRefreshExpiryDate() {
  const days = Number(process.env.REFRESH_SESSION_DAYS || 7);
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
module.exports = { assertJwtSecrets, signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken, hashToken, getRefreshExpiryDate };
