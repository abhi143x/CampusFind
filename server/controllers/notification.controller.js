const mongoose = require('mongoose');
const Notification = require('../models/Notification');

const listNotifications = async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: req.user.id }).populate('item', 'title').sort({ createdAt: -1 }).limit(limit).lean(),
      Notification.countDocuments({ recipient: req.user.id, readAt: null }),
    ]);
    res.json({ notifications, unreadCount });
  } catch (error) {
    console.error('Notification list error:', error.message);
    res.status(500).json({ message: 'Failed to fetch notifications.' });
  }
};

const markNotificationRead = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid notification ID.' });
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user.id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    );
    if (!notification) {
      const exists = await Notification.exists({ _id: req.params.id, recipient: req.user.id });
      if (!exists) return res.status(404).json({ message: 'Notification not found.' });
      const unreadCount = await Notification.countDocuments({ recipient: req.user.id, readAt: null });
      return res.json({ message: 'Notification already read.', unreadCount });
    }
    const unreadCount = await Notification.countDocuments({ recipient: req.user.id, readAt: null });
    res.json({ notification, unreadCount });
  } catch (error) {
    console.error('Mark notification read error:', error.message);
    res.status(500).json({ message: 'Failed to update notification.' });
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    const result = await Notification.updateMany({ recipient: req.user.id, readAt: null }, { $set: { readAt: new Date() } });
    const unreadCount = await Notification.countDocuments({ recipient: req.user.id, readAt: null });
    res.json({ modifiedCount: result.modifiedCount, unreadCount });
  } catch (error) {
    console.error('Mark all notifications read error:', error.message);
    res.status(500).json({ message: 'Failed to update notifications.' });
  }
};

module.exports = { listNotifications, markNotificationRead, markAllNotificationsRead };
