// src/components/Navbar.jsx
// Top navigation bar with user profile dropdown menu

import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

const Navbar = () => {
  const { user, isAuth, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState(() => new Set());
  const [markAllReadLoading, setMarkAllReadLoading] = useState(false);
  const dropdownRef = useRef(null);
  const notificationRef = useRef(null);
  const mobileNotificationRef = useRef(null);
  const notificationRequestRef = useRef(0);
  const dismissedNotificationIdsRef = useRef(new Set());
  const dismissedNotificationsStorageKey = `campusfind:dismissed-notifications:${user?.id || user?._id || 'guest'}`;

  useEffect(() => {
    if (!isAuth) {
      dismissedNotificationIdsRef.current = new Set();
      setDismissedNotificationIds(new Set());
      return;
    }
    try {
      const savedIds = JSON.parse(window.localStorage.getItem(dismissedNotificationsStorageKey) || '[]');
      const dismissedIds = new Set(Array.isArray(savedIds) ? savedIds : []);
      dismissedNotificationIdsRef.current = dismissedIds;
      setDismissedNotificationIds(dismissedIds);
    } catch {
      dismissedNotificationIdsRef.current = new Set();
      setDismissedNotificationIds(dismissedNotificationIdsRef.current);
    }
  }, [isAuth, dismissedNotificationsStorageKey]);

  const loadNotifications = async ({ showLoading = false } = {}) => {
    if (!isAuth) return;
    const requestId = ++notificationRequestRef.current;
    if (showLoading) setNotificationLoading(true);
    setNotificationError('');
    try {
      const { data } = await api.get('/notifications?limit=8');
      if (requestId !== notificationRequestRef.current) return null;
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount) || 0);
      return data;
    } catch (error) {
      if (requestId !== notificationRequestRef.current) return null;
      console.error('Notification load error:', error.message);
      setNotificationError(error.response?.data?.message || 'Notifications could not be loaded. Please try again.');
      return null;
    } finally {
      if (requestId === notificationRequestRef.current) setNotificationLoading(false);
    }
  };

  const handleNotificationRead = async (notification) => {
    if (!notification.readAt) {
      try {
        const { data } = await api.patch(`/notifications/${notification._id}/read`);
        const readAt = new Date().toISOString();
        setNotifications((current) => current.map((item) => item._id === notification._id ? { ...item, readAt } : item));
        setUnreadCount(Number.isFinite(Number(data.unreadCount)) ? Number(data.unreadCount) : (count) => Math.max(0, count - 1));
      } catch (error) {
        setNotificationError(error.response?.data?.message || 'This notification could not be marked as read.');
        return;
      }
    }
    setNotificationOpen(false);
    if (notification.item?._id) navigate(`/items/${notification.item._id}`);
  };

  const handleMarkAllRead = async () => {
    if (markAllReadLoading) return;
    setMarkAllReadLoading(true);
    try {
      const { data } = await api.patch('/notifications/read-all');
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || readAt })));
      setUnreadCount(Number.isFinite(Number(data.unreadCount)) ? Number(data.unreadCount) : 0);
      setNotificationError('');
    } catch (error) {
      setNotificationError(error.response?.data?.message || 'Notifications could not be marked as read. Please try again.');
    } finally {
      setMarkAllReadLoading(false);
    }
  };

  const handleDismissNotification = async (event, notification) => {
    event.preventDefault();
    event.stopPropagation();
    if (!notification.readAt) {
      try {
        const { data } = await api.patch(`/notifications/${notification._id}/read`);
        const readAt = data.notification?.readAt || new Date().toISOString();
        setNotifications((current) => current.map((item) => item._id === notification._id ? { ...item, readAt } : item));
        setUnreadCount(Number.isFinite(Number(data.unreadCount)) ? Number(data.unreadCount) : (count) => Math.max(0, count - 1));
      } catch (error) {
        setNotificationError(error.response?.data?.message || 'This notification could not be dismissed. Please try again.');
        return;
      }
    }
    const next = new Set(dismissedNotificationIdsRef.current);
    next.add(notification._id);
    dismissedNotificationIdsRef.current = next;
    setDismissedNotificationIds(next);
    try {
      window.localStorage.setItem(dismissedNotificationsStorageKey, JSON.stringify([...next]));
    } catch { /* The notification stays dismissed for this session if storage is unavailable. */ }
  };

  const toggleNotifications = () => {
    const willOpen = !notificationOpen;
    setNotificationOpen(willOpen);
    if (willOpen) loadNotifications({ showLoading: true });
  };

  const renderNotificationPanel = (compact = false) => (
    <div className={`notification-panel absolute ${compact ? 'right-0 top-12' : 'right-0 mt-2'} w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-gray-100 shadow-xl z-50 overflow-hidden`} role="dialog" aria-label="Notifications">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
        <div>
          <p className="font-bold text-gray-900">Notifications</p>
          <p className="text-xs text-gray-500">{unreadCount} unread</p>
        </div>
        <div className="flex items-center gap-3">
          {unreadCount > 0 && <button type="button" onClick={handleMarkAllRead} disabled={markAllReadLoading} className="text-xs text-blue-600 font-semibold hover:underline whitespace-nowrap disabled:opacity-60">{markAllReadLoading ? 'Marking…' : 'Mark all read'}</button>}
        </div>
      </div>
      {notificationError && <div className="px-4 py-3 text-sm text-red-300 bg-red-950/40 flex items-center justify-between gap-3" role="alert"><span>{notificationError}</span><button type="button" onClick={() => loadNotifications({ showLoading: true })} className="underline font-semibold whitespace-nowrap">Retry</button></div>}
      <div className="max-h-96 overflow-y-auto">
        {notificationLoading ? <p className="p-6 text-sm text-gray-400 text-center">Loading notifications…</p>
          : notifications.some((notification) => !dismissedNotificationIds.has(notification._id)) ? notifications.filter((notification) => !dismissedNotificationIds.has(notification._id)).map((notification) => (
            <div key={notification._id} className={`notification-row ${notification.readAt ? 'is-read' : 'is-unread'}`}>
              <button type="button" onClick={() => handleNotificationRead(notification)} className="notification-content" aria-label={`Open notification: ${notification.title}`}>
                <span className={`notification-dot ${notification.readAt ? 'is-read' : 'is-unread'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-800">{notification.title}</span>
                  <span className="notification-message block text-xs text-gray-500 mt-0.5">{notification.message}</span>
                  <span className="block text-[11px] text-gray-400 mt-1">{new Date(notification.createdAt).toLocaleString()}</span>
                </span>
              </button>
              <button type="button" onMouseDown={(event) => event.stopPropagation()} onClick={(event) => handleDismissNotification(event, notification)} aria-label={`Dismiss notification: ${notification.title}`} title="Dismiss notification" className="notification-dismiss">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </div>
          ))
            : <p className="p-6 text-sm text-gray-400 text-center">You’re all caught up.</p>}
      </div>
    </div>
  );

  useEffect(() => {
    if (!isAuth) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }
    loadNotifications();
    const interval = window.setInterval(loadNotifications, 60000);
    return () => window.clearInterval(interval);
  }, [isAuth, user?.id]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
      if (notificationRef.current && !notificationRef.current.contains(event.target)) setNotificationOpen(false);
      if (mobileNotificationRef.current && !mobileNotificationRef.current.contains(event.target)) setNotificationOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown and mobile menu on route change
  useEffect(() => {
    setDropdownOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  // Handle user logout and redirect to home
  const handleLogout = () => {
    logout();
    navigate('/');
    setDropdownOpen(false);
    setMobileOpen(false);
  };

  return (
    <nav className="bg-white/90 backdrop-blur-md border-b border-gray-100 sticky top-0 z-50 shadow-sm">
      <div className="container-main">
        <div className="flex items-center justify-between h-16">
          {/* ─── Logo ─────────────────────────────────────────────────────── */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="brand-mark w-9 h-9 rounded-xl flex items-center justify-center shadow-md group-hover:scale-105 transition-transform duration-200">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 21s7-5.2 7-12a7 7 0 1 0-14 0c0 6.8 7 12 7 12Z" /><circle cx="12" cy="9" r="2.5" strokeWidth={1.8} /><path strokeLinecap="round" strokeWidth={1.8} d="m17.5 17.5 4 4" />
              </svg>
            </div>
            <span className="text-xl font-bold text-gradient">CampusFind</span>
          </Link>

          {/* ─── Right Side: Profile Dropdown or Auth Buttons ──────────────── */}
          <div className="hidden md:flex items-center gap-3">
            {isAuth ? (
              <>
              <div className="relative" ref={notificationRef}>
                <button type="button" onClick={toggleNotifications} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={notificationOpen} className="relative p-2.5 rounded-full border border-gray-200 hover:bg-gray-50 text-gray-600">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
                  {unreadCount > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{unreadCount > 99 ? '99+' : unreadCount}</span>}
                </button>
                {notificationOpen && renderNotificationPanel()}
              </div>
              <Link to="/report" className="report-cta" aria-label="Report an item">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 5v14m7-7H5" />
                </svg>
                <span>Report an item</span>
              </Link>
              <div className="relative" ref={dropdownRef}>
                {/* Profile Trigger Button */}
                <button
                  id="profile-menu-button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-full border transition-all ${
                    dropdownOpen
                      ? 'border-blue-500 bg-blue-50/50 shadow-sm ring-2 ring-blue-100'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                  aria-expanded={dropdownOpen}
                >
                  {/* Avatar */}
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm flex-shrink-0 overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-600">
                    {user?.profilePic ? (
                      <img src={user.profilePic} alt={user.name} className="w-full h-full object-cover" onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'block'; }} />
                    ) : null}
                    <span style={{ display: user?.profilePic ? 'none' : 'block' }}>
                      {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                    </span>
                  </div>

                  {/* Name */}
                  <span className="text-sm font-semibold text-gray-700 max-w-[120px] truncate">
                    {user?.name}
                  </span>

                  {/* Chevron Icon */}
                  <svg
                    className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${
                      dropdownOpen ? 'rotate-180 text-blue-600' : ''
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Dropdown Menu */}
                {dropdownOpen && (
                  <div
                    id="profile-dropdown-menu"
                    className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 animate-fadeIn z-50 overflow-hidden"
                  >
                    {/* User Header */}
                    <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Signed in as</p>
                      <p className="text-sm font-bold text-gray-900 truncate mt-0.5">{user?.name}</p>
                      <p className="text-xs text-gray-500 truncate">{user?.email}</p>
                    </div>

                    {/* Menu Links */}
                    <div className="py-1">
                      {/* Dashboard */}
                      <Link
                        to="/dashboard"
                        className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                      >
                        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                        </svg>
                        <span>Dashboard</span>
                      </Link>

                      {/* Report Item */}
                      <Link
                        to="/report"
                        className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                      >
                        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        <span>Report Item</span>
                      </Link>

                      {/* Edit Profile */}
                      <Link
                        to="/profile"
                        className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                      >
                        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        <span>Edit Profile</span>
                      </Link>
                    </div>

                    {/* Logout */}
                    <div className="border-t border-gray-100 pt-1">
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left font-medium"
                      >
                        <svg className="w-4 h-4 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        <span>Logout</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="btn-secondary text-sm py-2 px-4">
                  Login
                </Link>
                <Link to="/register" className="btn-primary text-sm py-2 px-4">
                  Sign Up
                </Link>
              </div>
            )}
          </div>

          {/* ─── Mobile Menu Toggle ────────────────────────────────────────── */}
          {isAuth && <div className="md:hidden relative" ref={mobileNotificationRef}>
            <button type="button" onClick={toggleNotifications} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={notificationOpen} className="relative p-2 rounded-lg text-gray-600 hover:bg-gray-100">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
              {unreadCount > 0 && <span className="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </button>
            {notificationOpen && renderNotificationPanel(true)}
          </div>}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Toggle mobile menu"
          >
            {mobileOpen ? (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>

        {/* ─── Mobile Menu ──────────────────────────────────────────────────── */}
        {mobileOpen && (
          <div className="md:hidden pb-4 pt-2 border-t border-gray-100 animate-fadeIn">
            <div className="flex flex-col gap-1">
              {isAuth ? (
                <>
                  <div className="px-4 py-3 bg-gray-50 rounded-xl mb-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Signed in as</p>
                    <p className="text-sm font-bold text-gray-900 truncate mt-0.5">{user?.name}</p>
                    <p className="text-xs text-gray-500 truncate">{user?.email}</p>
                  </div>

                  <Link
                    to="/dashboard"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 rounded-lg text-gray-700 hover:bg-gray-50 font-medium"
                  >
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                    </svg>
                    <span>Dashboard</span>
                  </Link>

                  <Link
                    to="/report"
                    onClick={() => setMobileOpen(false)}
                    className="report-cta mobile-report-cta flex items-center gap-3 px-4 py-2.5 rounded-lg font-medium"
                  >
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Report Item</span>
                  </Link>

                  <Link
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 rounded-lg text-gray-700 hover:bg-gray-50 font-medium"
                  >
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <span>Edit Profile</span>
                  </Link>

                  <div className="pt-2 mt-1 border-t border-gray-100 px-4">
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-sm font-semibold text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
                    >
                      <svg className="w-4 h-4 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>Logout</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-2 px-4 pt-2">
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="btn-secondary text-sm text-center"
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="btn-primary text-sm text-center"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
