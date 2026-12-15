// routes/item.routes.js
// Route definitions for lost and found item management

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { uploadItemImage } = require('../middleware/upload.middleware');
const { aiRateLimit } = require('../middleware/ai-rate-limit.middleware');
const {
  getAllItems,
  getItemById,
  getMyItems,
  semanticSearchItems,
  categorizeItem,
  createItem,
  updateItem,
  deleteItem,
  updateItemStatus,
} = require('../controllers/item.controller');

// GET  /api/items       — List all items (with optional query filters)
router.get('/', getAllItems);
router.get('/mine', protect, getMyItems);
router.get('/semantic-search', aiRateLimit, semanticSearchItems);
router.post('/suggest-category', protect, aiRateLimit, categorizeItem);

// POST /api/items       — Create new item report (requires auth)
router.post('/', protect, uploadItemImage, createItem);

// GET  /api/items/:id   — Get single item by ID
router.get('/:id', getItemById);

// PUT  /api/items/:id   — Update item (requires auth — owner or admin)
router.put('/:id', protect, uploadItemImage, updateItem);

// PATCH /api/items/:id/status — Update item status (requires auth — owner or admin)
router.patch('/:id/status', protect, updateItemStatus);

// DELETE /api/items/:id — Delete item (requires auth — owner or admin)
router.delete('/:id', protect, deleteItem);

module.exports = router;
