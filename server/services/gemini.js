const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite';
const EMBEDDING_DIMENSIONS = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 768);
const CATEGORIES = ['Electronics', 'Books', 'ID Card', 'Keys', 'Bag', 'Clothing', 'Accessories', 'Personal Belongings', 'Education', 'Other'];

const apiKey = () => {
  if (!process.env.GEMINI_API_KEY) {
    const error = new Error('Gemini is not configured. Set GEMINI_API_KEY on the server.');
    error.code = 'GEMINI_NOT_CONFIGURED';
    throw error;
  }
  return process.env.GEMINI_API_KEY;
};

const geminiRequest = async (model, operation, body) => {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${operation}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const error = new Error(details.error?.message || `Gemini API returned ${response.status}.`);
    error.status = response.status;
    error.code = response.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_REQUEST_FAILED';
    throw error;
  }
  return response.json();
};

const buildItemText = ({ title, description, category, color, location, date, type }) => [
  `title: ${title || 'none'} | text: ${[
    `Report type: ${type || 'unknown'}`,
    `Description: ${description || ''}`,
    `Category: ${category || ''}`,
    `Color: ${color || 'not specified'}`,
    `Campus location: ${location || ''}`,
    `Date reported lost or found: ${date ? new Date(date).toISOString().slice(0, 10) : ''}`,
  ].join('\n')}`,
].join('');

const generateEmbedding = async (text, taskType = 'RETRIEVAL_DOCUMENT') => {
  if (!Number.isInteger(EMBEDDING_DIMENSIONS) || EMBEDDING_DIMENSIONS < 1 || EMBEDDING_DIMENSIONS > 3072) {
    throw new Error('GEMINI_EMBEDDING_DIMENSIONS must be an integer from 1 to 3072.');
  }
  const data = await geminiRequest(EMBEDDING_MODEL, 'embedContent', {
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: EMBEDDING_DIMENSIONS,
  });
  const values = data.embedding?.values || data.embeddings?.[0]?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS || values.some((value) => !Number.isFinite(value))) {
    throw new Error(`Gemini returned an invalid embedding. Expected ${EMBEDDING_DIMENSIONS} finite values.`);
  }
  if (EMBEDDING_MODEL === 'gemini-embedding-001' && EMBEDDING_DIMENSIONS !== 3072) {
    const magnitude = Math.sqrt(values.reduce((sum, value) => sum + (value * value), 0));
    if (!magnitude) throw new Error('Gemini returned a zero magnitude embedding.');
    return values.map((value) => value / magnitude);
  }
  return values;
};

const suggestCategory = async ({ title, description }) => {
  const data = await geminiRequest(TEXT_MODEL, 'generateContent', {
    contents: [{ role: 'user', parts: [{ text: `Choose the best category for this campus lost and found report. Examples: laptop -> Electronics, watch -> Accessories, wallet -> Personal Belongings, books -> Education. Infer item color only when the text explicitly says one.\nTitle: ${title}\nDescription: ${description || '(none)'}` }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          category: { type: 'STRING', enum: CATEGORIES },
          color: { type: 'STRING', description: 'Explicitly stated item color, or empty string' },
        },
        required: ['category', 'color'],
      },
    },
  });
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
  if (!text) throw new Error('Gemini returned no category suggestion.');
  const parsed = JSON.parse(text);
  if (!CATEGORIES.includes(parsed.category)) throw new Error('Gemini returned an unsupported category.');
  return { category: parsed.category, color: typeof parsed.color === 'string' ? parsed.color.slice(0, 80) : '' };
};

module.exports = { CATEGORIES, EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, buildItemText, generateEmbedding, suggestCategory };
