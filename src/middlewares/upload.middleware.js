const multer = require('multer');
const ApiError = require('../utils/ApiError');
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 8 }, fileFilter: (req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) return cb(new ApiError(400, 'Only JPG, PNG, WEBP and AVIF images are allowed.'));
    cb(null, true);
  }
});
module.exports = upload;
