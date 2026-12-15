const Item = require('../models/Item');
const ItemMatch = require('../models/ItemMatch');
const { notify } = require('./notifications');

const vectorIndex = process.env.MONGODB_VECTOR_INDEX || 'item_embedding_index';
const configuredMinimum = Number(process.env.AI_MATCH_MIN_SCORE || 0.55);
const minimumScore = Number.isFinite(configuredMinimum) && configuredMinimum >= 0 && configuredMinimum <= 1 ? configuredMinimum : 0.55;

const similarity = (left = '', right = '') => {
  const a = new Set(left.toLowerCase().split(/\W+/).filter((word) => word.length > 2));
  const b = new Set(right.toLowerCase().split(/\W+/).filter((word) => word.length > 2));
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const word of a) if (b.has(word)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
};

const scoreMatch = (current, candidate, semantic) => {
  const category = current.category === candidate.category ? 1 : 0;
  const color = current.color && candidate.color
    ? (current.color.toLowerCase() === candidate.color.toLowerCase() ? 1 : 0)
    : 0;
  const location = similarity(current.location, candidate.location);
  const daysApart = Math.abs(new Date(current.date) - new Date(candidate.date)) / 86400000;
  const date = Math.max(0, 1 - (daysApart / 60));
  const factors = { semantic, category, color, location, date };
  const score = (semantic * 0.65) + (category * 0.12) + (color * 0.05) + (location * 0.1) + (date * 0.08);
  return { score: Math.min(1, score), factors };
};

const refreshItemMatches = async (item, embedding) => {
  if (!embedding?.length || !process.env.GEMINI_API_KEY) return;
  try {
    const staleFilter = item.type === 'lost' ? { lostItem: item._id } : { foundItem: item._id };
    const candidates = await Item.aggregate([
      {
        $vectorSearch: {
          index: vectorIndex,
          path: 'embedding',
          queryVector: embedding,
          numCandidates: 100,
          limit: 30,
          filter: {
            $and: [
              { type: { $eq: item.type === 'lost' ? 'found' : 'lost' } },
              { status: { $in: ['open', 'matched'] } },
              { _id: { $ne: item._id } },
            ],
          },
        },
      },
      { $project: { _id: 1, title: 1, description: 1, category: 1, color: 1, location: 1, date: 1, type: 1, status: 1, reportedBy: 1, image: 1, semanticScore: { $meta: 'vectorSearchScore' } } },
    ]);

    const refreshedPairKeys = new Set();
    for (const candidate of candidates) {
      if (candidate.reportedBy?.toString() === item.reportedBy.toString()) continue;
      const { score, factors } = scoreMatch(item, candidate, candidate.semanticScore || 0);
      if (score < minimumScore) continue;
      const lostItem = item.type === 'lost' ? item._id : candidate._id;
      const foundItem = item.type === 'found' ? item._id : candidate._id;
      const pairKey = `${lostItem}:${foundItem}`;
      const previous = await ItemMatch.findOne({ lostItem, foundItem }).select('status');
      if (previous?.status === 'dismissed') continue;
      if (score >= minimumScore) refreshedPairKeys.add(pairKey);

      try {
        const result = await ItemMatch.updateOne(
          { lostItem, foundItem },
          { $set: { score, factors, status: score >= minimumScore ? 'suggested' : 'stale' }, $setOnInsert: { lostItem, foundItem } },
          { upsert: true, runValidators: true }
        );
        if (score >= minimumScore && result.upsertedCount === 1) {
          await Promise.all([
            notify(item.reportedBy, {
              type: 'item_match', title: 'A likely report match was found',
              message: `“${candidate.title}” may match your ${item.type} report. Match score: ${Math.round(score * 100)}%.`, item: candidate._id,
            }),
            notify(candidate.reportedBy, {
              type: 'item_match', title: 'A likely report match was found',
              message: `“${item.title}” may match your ${candidate.type} report. Match score: ${Math.round(score * 100)}%.`, item: item._id,
            }),
          ]);
        }
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    const previousMatches = await ItemMatch.find({ ...staleFilter, status: 'suggested' }).select('lostItem foundItem');
    const noLongerRelevant = previousMatches.filter((match) => !refreshedPairKeys.has(`${match.lostItem}:${match.foundItem}`)).map((match) => match._id);
    if (noLongerRelevant.length) await ItemMatch.updateMany({ _id: { $in: noLongerRelevant } }, { $set: { status: 'stale' } });
  } catch (error) {
    // Vector indexing is asynchronous and may not be ready during initial setup.
    // The report itself remains valid; matching retries on the next content update.
    console.error('AI match refresh unavailable:', error.message);
  }
};

module.exports = { refreshItemMatches };
