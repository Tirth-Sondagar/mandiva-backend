const { pool } = require('../config/database');
function logActivity(action, entityType = null) {
  return async (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode < 400 && req.admin) {
        pool.execute('INSERT INTO activity_logs (admin_id, action, entity_type, entity_id, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?)', [req.admin.id, action, entityType, req.params.id || null, req.ip, req.get('user-agent') || null]).catch((e) => console.error('Activity log failed:', e.message));
      }
    });
    next();
  };
}
module.exports = { logActivity };
