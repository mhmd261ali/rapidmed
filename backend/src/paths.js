const path = require('path');

const uploadsDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));

module.exports = { uploadsDir };
