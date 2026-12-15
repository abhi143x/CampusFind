const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: {
    type: String,
    enum: ['claim_submitted', 'claim_approved', 'claim_rejected', 'item_match', 'report_status', 'sighting'],
    required: true,
  },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', default: null },
  claim: { type: mongoose.Schema.Types.ObjectId, ref: 'Claim', default: null },
  readAt: { type: Date, default: null },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
