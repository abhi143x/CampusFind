// controllers/item.controller.js
// Handles CRUD operations for lost and found items

const Item = require('../models/Item');
const Claim = require('../models/Claim');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { notify } = require('../services/notifications');
const { CATEGORIES, EMBEDDING_MODEL, buildItemText, generateEmbedding, suggestCategory } = require('../services/gemini');
const { refreshItemMatches } = require('../services/item-matching');
const ItemMatch = require('../models/ItemMatch');

const publicReporterFields = 'name';
const editableItemFields = ['title', 'description', 'category', 'color', 'location', 'date', 'image'];
const searchStopWords = new Set(['a', 'an', 'and', 'at', 'for', 'found', 'have', 'i', 'in', 'is', 'it', 'lost', 'me', 'my', 'near', 'of', 'on', 'the', 'to', 'was', 'were', 'with', 'yesterday', 'today', 'item', 'report']);
const searchSynonyms = {
  phone: ['mobile', 'cellphone', 'smartphone', 'handset'],
  mobile: ['phone', 'cellphone', 'smartphone', 'handset'],
  cellphone: ['phone', 'mobile', 'smartphone', 'handset'],
  smartphone: ['phone', 'mobile', 'cellphone', 'handset'],
  handset: ['phone', 'mobile', 'cellphone', 'smartphone'],
  wallet: ['purse', 'billfold'],
  purse: ['wallet', 'billfold'],
  laptop: ['notebook', 'computer'],
  notebook: ['laptop', 'computer'],
  spectacles: ['glasses', 'eyeglasses'],
  glasses: ['spectacles', 'eyeglasses'],
  keys: ['key'],
};

const regexEscape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchGroups = (query) => [...new Set(String(query).toLowerCase().match(/[a-z0-9]+/g) || [])]
  .filter((word) => word.length > 1 && !searchStopWords.has(word))
  .slice(0, 8)
  .map((word) => [word, ...(searchSynonyms[word] || [])]);

const keywordClause = (query) => {
  const groups = searchGroups(query);
  if (!groups.length) return null;
  const variants = [...new Set(groups.flat())];
  return { $or: variants.flatMap((word) => {
    const wholeWord = `(^|[^a-z0-9])${regexEscape(word)}($|[^a-z0-9])`;
    return [
      { title: { $regex: wholeWord, $options: 'i' } },
      { description: { $regex: wholeWord, $options: 'i' } },
    ];
  }) };
};

const rankKeywordItems = (items, query) => {
  const groups = searchGroups(query);
  if (!groups.length) return [];
  return items.map((item) => {
    const title = item.title.toLowerCase();
    const description = (item.description || '').toLowerCase();
    let matchedGroups = 0;
    let exactMatches = 0;
    for (const [original, ...alternates] of groups) {
      const exactInTitle = new RegExp(`(^|[^a-z0-9])${regexEscape(original)}($|[^a-z0-9])`, 'i').test(title);
      const exactInDescription = new RegExp(`(^|[^a-z0-9])${regexEscape(original)}($|[^a-z0-9])`, 'i').test(description);
      const alternateInText = alternates.some((word) => {
        const expression = new RegExp(`(^|[^a-z0-9])${regexEscape(word)}($|[^a-z0-9])`, 'i');
        return expression.test(title) || expression.test(description);
      });
      if (exactInTitle || exactInDescription || alternateInText) matchedGroups += 1;
      if (exactInTitle || exactInDescription) exactMatches += 1;
    }
    return { item, matchedGroups, exactMatches };
  }).filter((entry) => entry.matchedGroups >= Math.max(1, Math.ceil(groups.length * 0.35)))
    .sort((a, b) => b.matchedGroups - a.matchedGroups || b.exactMatches - a.exactMatches || new Date(b.item.createdAt) - new Date(a.item.createdAt))
    .map((entry) => entry.item);
};

const descriptorHash = (text) => crypto.createHash('sha256').update(text).digest('hex');
const saveEmbedding = async (item) => {
  const text = buildItemText(item);
  const hash = descriptorHash(text);
  if (item.embeddingTextHash === hash && item.embeddingStatus === 'ready') return null;
  item.embeddingTextHash = hash;
  item.embeddingModel = EMBEDDING_MODEL;
  try {
    const embedding = await generateEmbedding(text);
    item.embedding = embedding;
    item.embeddingStatus = 'ready';
    return embedding;
  } catch (error) {
    item.embedding = undefined;
    item.embeddingStatus = 'failed';
    console.error('Gemini embedding unavailable:', error.message);
    return null;
  }
};

// ─── Get All Items ────────────────────────────────────────────────────────────
// GET /api/items?search=&category=&type=&status=
const getAllItems = async (req, res) => {
  try {
    const { search, category, type, status, location, dateFrom, dateTo } = req.query;

    // Build dynamic filter query
    const filter = {};

    // Search by title or description using case-insensitive regex
    if (search) {
      const clause = keywordClause(String(search).slice(0, 200));
      if (!clause) return res.status(200).json([]);
      Object.assign(filter, clause);
    }

    // Filter by category
    if (category) filter.category = category;

    // Filter by type (lost/found)
    if (type) filter.type = type;

    // Filter by status
    if (status) filter.status = status;
    if (location) filter.location = { $regex: String(location).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (dateFrom || dateTo) {
      filter.date = {};
      if (dateFrom && !Number.isNaN(Date.parse(dateFrom))) filter.date.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo && !Number.isNaN(Date.parse(dateTo))) {
        const end = new Date(`${dateTo}T00:00:00.000Z`);
        end.setUTCDate(end.getUTCDate() + 1);
        filter.date.$lt = end;
      }
    }

    // Fetch items and populate reporter info
    let items = await Item.find(filter)
      .populate('reportedBy', publicReporterFields)
      .sort({ createdAt: -1 }); // Newest first

    if (search) items = rankKeywordItems(items, String(search).slice(0, 200));

    res.status(200).json(items);
  } catch (error) {
    console.error('❌ Get all items error:', error.message);
    res.status(500).json({ message: 'Failed to fetch items.' });
  }
};

const semanticSearchItems = async (req, res) => {
  const query = String(req.query.q || '').trim();
  if (query.length < 3 || query.length > 500) {
    return res.status(400).json({ message: 'Search text must be between 3 and 500 characters.' });
  }
  const { type, category, status, dateFrom, dateTo } = req.query;
  if (type && !['lost', 'found'].includes(type)) return res.status(400).json({ message: 'Invalid item type.' });
  if (category && !CATEGORIES.includes(category)) return res.status(400).json({ message: 'Invalid category.' });
  if (status && !['open', 'matched', 'claimed', 'closed'].includes(status)) return res.status(400).json({ message: 'Invalid status.' });
  const validDate = (value) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return false;
    return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  };
  if (!validDate(dateFrom) || !validDate(dateTo)) return res.status(400).json({ message: 'Dates must use YYYY-MM-DD.' });
  if (dateFrom && dateTo && dateFrom > dateTo) return res.status(400).json({ message: 'Start date must be on or before end date.' });
  try {
    const queryVector = await generateEmbedding(query, 'RETRIEVAL_QUERY');
    const vectorFilter = {};
    if (type) vectorFilter.type = { $eq: type };
    if (category) vectorFilter.category = { $eq: category };
    if (status) vectorFilter.status = { $eq: status };
    if (dateFrom || dateTo) {
      vectorFilter.date = {};
      if (dateFrom) vectorFilter.date.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo) {
        const exclusiveEnd = new Date(`${dateTo}T00:00:00.000Z`);
        exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
        vectorFilter.date.$lt = exclusiveEnd;
      }
    }
    const location = String(req.query.location || '').trim().slice(0, 120);
    const pipeline = [
      { $vectorSearch: {
        index: process.env.MONGODB_VECTOR_INDEX || 'item_embedding_index',
        path: 'embedding', queryVector, numCandidates: 200, limit: 100,
        ...(Object.keys(vectorFilter).length ? { filter: vectorFilter } : {}),
      } },
      { $project: { _id: 1, title: 1, description: 1, category: 1, color: 1, type: 1, location: 1, date: 1, status: 1, image: 1, createdAt: 1, reportedBy: 1, similarityScore: { $meta: 'vectorSearchScore' } } },
    ];
    let items = await Item.aggregate(pipeline);
    if (location) {
      const needle = location.toLocaleLowerCase();
      items = items.filter((item) => item.location?.toLocaleLowerCase().includes(needle));
    }
    const semanticItems = items.slice(0, 30);
    const fallbackClause = keywordClause(query);
    let keywordItems = [];
    if (fallbackClause) {
      const fallbackFilter = { ...vectorFilter, ...fallbackClause };
      if (location) fallbackFilter.location = { $regex: regexEscape(location), $options: 'i' };
      keywordItems = await Item.find(fallbackFilter)
        .populate('reportedBy', publicReporterFields)
        .sort({ createdAt: -1 })
        .limit(100);
      keywordItems = rankKeywordItems(keywordItems, query);
    }
    const semanticIds = new Set(semanticItems.map((item) => item._id.toString()));
    const keywordOnly = keywordItems.filter((item) => !semanticIds.has(item._id.toString())).slice(0, 10)
      .map((item) => ({ ...item.toObject(), searchMatchType: 'keyword' }));
    items = [...keywordOnly, ...semanticItems.slice(0, Math.max(0, 30 - keywordOnly.length))];
    await Item.populate(items, { path: 'reportedBy', select: publicReporterFields });
    const searchMode = keywordOnly.length ? (semanticItems.length ? 'hybrid' : 'keyword_fallback') : 'semantic';
    return res.json({ items, searchMode });
  } catch (error) {
    console.error('Semantic search error:', error.message);
    const notConfigured = error.code === 'GEMINI_NOT_CONFIGURED';
    const indexUnavailable = error.name === 'MongoServerError';
    return res.status(503).json({
      message: notConfigured
        ? 'AI search is not configured on the server.'
        : indexUnavailable
          ? 'The Atlas vector search index is unavailable.'
          : 'Semantic search is temporarily unavailable.',
      code: notConfigured ? 'AI_NOT_CONFIGURED' : indexUnavailable ? 'VECTOR_INDEX_UNAVAILABLE' : 'SEMANTIC_SEARCH_UNAVAILABLE',
    });
  }
};

const categorizeItem = async (req, res) => {
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  if (title.length < 2 || title.length > 160 || description.length > 3000) {
    return res.status(400).json({ message: 'Provide a title (2–160 characters) and description (up to 3000 characters).' });
  }
  try {
    const suggestion = await suggestCategory({ title, description });
    return res.json({ ...suggestion, source: 'gemini' });
  } catch (error) {
    console.error('AI category suggestion error:', error.message);
    const statusCode = error.code === 'GEMINI_NOT_CONFIGURED' ? 503 : (error.status === 429 ? 429 : 502);
    return res.status(statusCode).json({ message: 'AI category suggestions are unavailable. Choose a category manually.' });
  }
};

// ─── Get Item By ID ───────────────────────────────────────────────────────────
// GET /api/items/:id
const getItemById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid item ID.' });
    }

    const item = await Item.findById(req.params.id).populate('reportedBy', publicReporterFields);

    if (!item) {
      return res.status(404).json({ message: 'Item not found.' });
    }

    res.status(200).json(item);
  } catch (error) {
    console.error('❌ Get item by ID error:', error.message);
    res.status(500).json({ message: 'Failed to fetch item.' });
  }
};

// GET /api/items/mine (protected)
const getMyItems = async (req, res) => {
  try {
    const items = await Item.find({ reportedBy: req.user.id }).sort({ createdAt: -1 });
    res.status(200).json(items);
  } catch (error) {
    console.error('Get my items error:', error.message);
    res.status(500).json({ message: 'Failed to fetch your reports.' });
  }
};

// ─── Create Item ──────────────────────────────────────────────────────────────
// POST /api/items (protected)
const createItem = async (req, res) => {
  try {
    const { title, description, category, color, type, location, date, image } = req.body;

    // Validate required fields
    if (!title || !type || !location) {
      return res.status(400).json({ message: 'Title, type, and location are required.' });
    }
    if (!['lost', 'found'].includes(type)) return res.status(400).json({ message: 'Type must be lost or found.' });
    if (category && !CATEGORIES.includes(category)) return res.status(400).json({ message: 'Invalid report category.' });
    if (date && Number.isNaN(Date.parse(date))) return res.status(400).json({ message: 'Report date is invalid.' });

    if (String(title).length > 160 || String(description || '').length > 3000 || String(location).length > 200) {
      return res.status(400).json({ message: 'Title, description, or location exceeds its allowed length.' });
    }

    const item = new Item({
      title,
      description,
      category,
      color,
      type,
      location,
      date: date || Date.now(),
      image: req.file ? req.file.path : (image || null),
      reportedBy: req.user.id, // From auth middleware
    });
    const embedding = await saveEmbedding(item);
    await item.save();
    await refreshItemMatches(item, embedding);

    console.log(`📦 New item created: "${item.title}" (${item.type}) by user ${req.user.email}`);

    // Return populated item
    const populated = await Item.findById(item._id).populate('reportedBy', publicReporterFields);

    res.status(201).json(populated);
  } catch (error) {
    console.error('❌ Create item error:', error.message);
    res.status(500).json({ message: 'Failed to create item.' });
  }
};

// ─── Update Item ──────────────────────────────────────────────────────────────
// PUT /api/items/:id (protected — owner or admin only)
const updateItem = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid item ID.' });
    }

    const item = await Item.findById(req.params.id).select('+embeddingTextHash +embeddingStatus');

    if (!item) {
      return res.status(404).json({ message: 'Item not found.' });
    }

    // Authorization: only the item owner or admin can update
    const isOwner = item.reportedBy.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to update this item.' });
    }

    // Never accept ownership or workflow fields from the client.
    const updates = Object.fromEntries(
      Object.entries(req.body).filter(([field]) => editableItemFields.includes(field))
    );

    // Handle image file upload
    if (req.file) {
      updates.image = req.file.path;
    }

    if (updates.category && !CATEGORIES.includes(updates.category)) return res.status(400).json({ message: 'Invalid report category.' });
    if (updates.title && (updates.title.length > 160 || updates.title.trim().length < 1)) return res.status(400).json({ message: 'Title must be 1–160 characters.' });
    if (updates.description && updates.description.length > 3000) return res.status(400).json({ message: 'Description must be no more than 3000 characters.' });
    if (updates.location && (updates.location.length > 200 || updates.location.trim().length < 1)) return res.status(400).json({ message: 'Location must be 1–200 characters.' });
    if (updates.color && updates.color.length > 80) return res.status(400).json({ message: 'Color must be no more than 80 characters.' });
    if (updates.date && Number.isNaN(Date.parse(updates.date))) return res.status(400).json({ message: 'Report date is invalid.' });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'No permitted item fields were provided.' });
    }

    for (const [field, value] of Object.entries(updates)) item[field] = value;
    const descriptor = buildItemText(item);
    let embedding = null;
    if (descriptorHash(descriptor) !== item.embeddingTextHash || item.embeddingStatus !== 'ready') {
      embedding = await saveEmbedding(item);
    }
    await item.save();
    if (embedding) await refreshItemMatches(item, embedding);
    const updatedItem = await Item.findById(item._id).populate('reportedBy', publicReporterFields);

    console.log(`✏️ Item updated: "${updatedItem.title}" by ${req.user.email}`);

    res.status(200).json(updatedItem);
  } catch (error) {
    console.error('❌ Update item error:', error.message);
    res.status(500).json({ message: 'Failed to update item.' });
  }
};

// ─── Delete Item ──────────────────────────────────────────────────────────────
// DELETE /api/items/:id (protected — owner or admin only)
const deleteItem = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid item ID.' });
    }

    const item = await Item.findById(req.params.id);

    if (!item) {
      return res.status(404).json({ message: 'Item not found.' });
    }

    // Authorization: only the item owner or admin can delete
    const isOwner = item.reportedBy.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to delete this item.' });
    }

    // Keep claims and the item consistent even if an operation fails.
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await Claim.deleteMany({ item: item._id }, { session });
        await ItemMatch.deleteMany({ $or: [{ lostItem: item._id }, { foundItem: item._id }] }, { session });
        await Item.findByIdAndDelete(req.params.id, { session });
      });
    } finally {
      await session.endSession();
    }

    console.log(`🗑️ Item deleted: "${item.title}" by ${req.user.email}`);

    res.status(200).json({ message: 'Item deleted successfully.' });
  } catch (error) {
    console.error('❌ Delete item error:', error.message);
    res.status(500).json({ message: 'Failed to delete item.' });
  }
};

// ─── Update Item Status ───────────────────────────────────────────────────────
// PATCH /api/items/:id/status (protected — owner or admin only)
const updateItemStatus = async (req, res) => {
  try {
    const { status } = req.body;

    const allowedStatuses = ['open', 'closed', 'claimed', 'matched'];
    if (!status || !allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Allowed values are: ${allowedStatuses.join(', ')}`,
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid item ID.' });
    }

    const item = await Item.findById(req.params.id).select('+embedding +embeddingStatus');

    if (!item) {
      return res.status(404).json({ message: 'Item not found.' });
    }

    // Authorization: only the item owner or admin can update status
    const isOwner = item.reportedBy.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to change status for this item.' });
    }

    const previousStatus = item.status;
    item.status = status;
    await item.save();
    if (['open', 'matched'].includes(status) && item.embeddingStatus === 'ready') {
      await refreshItemMatches(item, item.embedding);
    } else if (!['open', 'matched'].includes(status)) {
      await ItemMatch.updateMany(
        { $or: [{ lostItem: item._id }, { foundItem: item._id }], status: 'suggested' },
        { $set: { status: 'stale' } }
      );
    }

    if (previousStatus !== status) {
      await notify(item.reportedBy, {
        type: 'report_status', title: 'Report status updated',
        message: `“${item.title}” changed from ${previousStatus} to ${status}.`, item: item._id,
      });
    }

    const populated = await Item.findById(item._id).populate('reportedBy', publicReporterFields);

    console.log(`🔄 Item status updated to "${status}": "${item.title}" by ${req.user.email}`);

    res.status(200).json(populated);
  } catch (error) {
    console.error('❌ Update item status error:', error.message);
    res.status(500).json({ message: 'Failed to update item status.' });
  }
};

module.exports = { getAllItems, semanticSearchItems, categorizeItem, getItemById, getMyItems, createItem, updateItem, deleteItem, updateItemStatus };
