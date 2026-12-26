const { v2: cloudinary } = require('cloudinary');
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
function isConfigured() { return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET); }
function uploadBuffer(buffer, folder = 'mandiva') {
  if (!isConfigured()) throw new Error('Cloudinary is not configured. Add CLOUDINARY_* variables first.');
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'image' }, (error, result) => error ? reject(error) : resolve(result));
    stream.end(buffer);
  });
}
module.exports = { cloudinary, isConfigured, uploadBuffer };
