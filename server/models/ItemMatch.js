const mongoose = require('mongoose');

const itemMatchSchema = new mongoose.Schema({
  lostItem: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  foundItem: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  score: { type: Number, min: 0, max: 1, required: true },
  factors: {
    semantic: { type: Number, min: 0, max: 1 },
    category: { type: Number, min: 0, max: 1 },
    color: { type: Number, min: 0, max: 1 },
    location: { type: Number, min: 0, max: 1 },
    date: { type: Number, min: 0, max: 1 },
  },
  status: { type: String, enum: ['suggested', 'dismissed', 'confirmed', 'stale'], default: 'suggested' },
}, { timestamps: true });

itemMatchSchema.index({ lostItem: 1, foundItem: 1 }, { unique: true });
itemMatchSchema.index({ status: 1, score: -1, updatedAt: -1 });

module.exports = mongoose.model('ItemMatch', itemMatchSchema);
