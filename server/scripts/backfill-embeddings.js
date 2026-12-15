require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Item = require('../models/Item');
const { EMBEDDING_MODEL, buildItemText, generateEmbedding } = require('../services/gemini');
const { refreshItemMatches } = require('../services/item-matching');
const crypto = require('crypto');

const run = async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error('Set GEMINI_API_KEY in server/.env before running this script.');
  await connectDB();
  const force = process.argv.includes('--force');
  const cursor = Item.find(force ? {} : { $or: [
    { embeddingStatus: { $ne: 'ready' } },
    { embedding: { $exists: false } },
    { embeddingModel: { $ne: EMBEDDING_MODEL } },
  ] })
    .select('+embedding +embeddingTextHash +embeddingModel +embeddingStatus')
    .cursor();
  let updated = 0;
  for await (const item of cursor) {
    try {
      const text = buildItemText(item);
      const embedding = await generateEmbedding(text);
      item.embedding = embedding;
      item.embeddingTextHash = crypto.createHash('sha256').update(text).digest('hex');
      item.embeddingModel = EMBEDDING_MODEL;
      item.embeddingStatus = 'ready';
      await item.save();
      await refreshItemMatches(item, embedding);
      updated += 1;
      console.log(`Embedded ${item._id} (${updated} reports)`);
      if (updated % 50 !== 0) await new Promise((resolve) => setTimeout(resolve, 700));
    } catch (error) {
      console.error(`Could not embed report ${item._id}: ${error.message}`);
      throw error;
    }
  }
  console.log(`Finished. Embedded ${updated} reports.`);
};

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
});
