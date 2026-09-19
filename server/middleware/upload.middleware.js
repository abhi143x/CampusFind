// middleware/upload.middleware.js
// Multer middleware for uploading images to Cloudinary

const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../config/cloudinary');

// ─── Item Image Storage ──────────────────────────────────────────────────────
const itemStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'campusfind/items',
    allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto' }],
  },
});

// ─── Profile Picture Storage ─────────────────────────────────────────────────
const profileStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'campusfind/profiles',
    allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto' }],
  },
});

// File filter — only images
const imageFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed.'), false);
  }
};

// 5 MB limit
const FILE_SIZE_LIMIT = 5 * 1024 * 1024;

const uploadItemImage = multer({
  storage: itemStorage,
  fileFilter: imageFileFilter,
  limits: { fileSize: FILE_SIZE_LIMIT },
}).single('image');

const uploadProfilePic = multer({
  storage: profileStorage,
  fileFilter: imageFileFilter,
  limits: { fileSize: FILE_SIZE_LIMIT },
}).single('profilePic');

// Wrap multer in error-handling middleware so file validation errors become
// user-friendly JSON responses rather than raw Express errors.
const handleUpload = (uploader) => (req, res, next) => {
  uploader(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ message: 'File is too large. Maximum size is 5 MB.' });
      }
      return res.status(400).json({ message: err.message });
    }
    if (err) {
      return res.status(400).json({ message: err.message });
    }
    next();
  });
};

module.exports = {
  uploadItemImage: handleUpload(uploadItemImage),
  uploadProfilePic: handleUpload(uploadProfilePic),
};
