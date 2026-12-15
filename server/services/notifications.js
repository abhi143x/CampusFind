const Notification = require('../models/Notification');

const notify = async (recipient, details) => {
  if (!recipient) return null;
  try {
    return await Notification.create({ recipient, ...details });
  } catch (error) {
    // Keep the primary report/claim action available if an inbox write fails.
    console.error('Notification creation error:', error.message);
    return null;
  }
};

module.exports = { notify };
