const Item = require('../models/Item');
const Claim = require('../models/Claim');
const Insight = require('../models/Insight');
const mongoose = require('mongoose');
const ItemMatch = require('../models/ItemMatch');

const getDashboard = async (req, res) => {
  try {
    const userId = req.user.id;
    const [items, ownClaims, ownItemIds, allOwnItemIds] = await Promise.all([
      Item.find({ reportedBy: userId }).sort({ createdAt: -1 }).limit(6).lean(),
      Claim.find({ claimedBy: userId }).populate('item', 'title type status image location').sort({ createdAt: -1 }).limit(6).lean(),
      Item.find({ reportedBy: userId, type: 'found' }).distinct('_id'),
      Item.find({ reportedBy: userId }).distinct('_id'),
    ]);
    const ownLostIds = await Item.find({ reportedBy: userId, type: 'lost' }).distinct('_id');
    const [stats, incomingClaims, incomingSightings, suggestedMatches] = await Promise.all([
      Item.aggregate([
        { $match: { reportedBy: new mongoose.Types.ObjectId(userId) } },
        { $group: { _id: null,
          totalLost: { $sum: { $cond: [{ $eq: ['$type', 'lost'] }, 1, 0] } },
          totalFound: { $sum: { $cond: [{ $eq: ['$type', 'found'] }, 1, 0] } },
          active: { $sum: { $cond: [{ $in: ['$status', ['open', 'matched']] }, 1, 0] } },
          recoveries: { $sum: { $cond: [{ $in: ['$status', ['claimed', 'closed']] }, 1, 0] } },
        } },
      ]),
      Claim.find({ item: { $in: ownItemIds } }).populate('item', 'title').populate('claimedBy', 'name').sort({ createdAt: -1 }).limit(6).lean(),
      Insight.find({ item: { $in: ownLostIds } }).populate('item', 'title').populate('sharedBy', 'name').sort({ createdAt: -1 }).limit(6).lean(),
      ItemMatch.find({ status: 'suggested', $or: [{ lostItem: { $in: allOwnItemIds } }, { foundItem: { $in: allOwnItemIds } }] })
        .populate('lostItem', 'title category color location date image type status')
        .populate('foundItem', 'title category color location date image type status')
        .sort({ score: -1, updatedAt: -1 }).limit(8).lean(),
    ]);

    res.json({
      stats: { totalLost: 0, totalFound: 0, active: 0, recoveries: 0, pendingClaims: 0, ...stats[0], pendingClaims: ownClaims.filter((claim) => claim.status === 'pending').length },
      recentReports: items,
      recentClaims: [...ownClaims.map((claim) => ({ ...claim, activity: 'submitted' })), ...incomingClaims.map((claim) => ({ ...claim, activity: 'received' }))]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 6),
      recentSightings: incomingSightings,
      suggestedMatches,
    });
  } catch (error) {
    console.error('Dashboard error:', error.message);
    res.status(500).json({ message: 'Failed to load dashboard.' });
  }
};

module.exports = { getDashboard };
