// src/pages/ReportItem.jsx
// Protected page for reporting a lost or found item

import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';

const CATEGORIES = ['Electronics', 'Books', 'ID Card', 'Keys', 'Bag', 'Clothing', 'Accessories', 'Personal Belongings', 'Education', 'Other'];

const ReportItem = () => {
  const navigate = useNavigate();
  const { isAuth } = useAuth();
  const fileInputRef = useRef(null);

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    color: '',
    category: 'Other',
    type: ['lost', 'found'].includes(new URLSearchParams(window.location.search).get('type'))
      ? new URLSearchParams(window.location.search).get('type')
      : 'lost',
    location: '',
    date: new Date().toISOString().split('T')[0], // Today's date as default
  });
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [suggestingCategory, setSuggestingCategory] = useState(false);
  const [categorySuggestion, setCategorySuggestion] = useState('');

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (e.target.name === 'category') setCategorySuggestion('');
    if (error) setError('');
  };

  const handleSuggestCategory = async () => {
    if (!formData.title.trim()) {
      setError('Enter an item title before asking AI to suggest a category.');
      return;
    }
    setSuggestingCategory(true);
    setError('');
    try {
      const { data } = await api.post('/items/suggest-category', {
        title: formData.title,
        description: formData.description,
      });
      setFormData((current) => ({ ...current, category: data.category, color: data.color || current.color }));
      setCategorySuggestion(`Gemini suggests ${data.category}. You can change it below.`);
    } catch (err) {
      setError(err.response?.data?.message || 'AI suggestions are unavailable. Choose a category manually.');
    } finally {
      setSuggestingCategory(false);
    }
  };

  // ─── Image Handlers ──────────────────────────────────────────────────────────
  const handleImageSelect = (file) => {
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (JPG, PNG, GIF, or WebP).');
      return;
    }

    // Validate file size (5 MB)
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }

    setImageFile(file);
    setError('');

    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target.result);
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (e) => {
    handleImageSelect(e.target.files[0]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    handleImageSelect(e.dataTransfer.files[0]);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = () => {
    setDragActive(false);
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Use FormData for multipart upload
      const payload = new FormData();
      payload.append('title', formData.title);
      payload.append('description', formData.description);
      payload.append('color', formData.color);
      payload.append('category', formData.category);
      payload.append('type', formData.type);
      payload.append('location', formData.location);
      payload.append('date', formData.date);

      if (imageFile) {
        payload.append('image', imageFile);
      }

      const response = await api.post('/items', payload);
      console.log(`✅ Item reported: "${response.data.title}"`);

      setSuccess(true);

      // Redirect to item detail page after short delay
      setTimeout(() => {
        navigate(`/items/${response.data._id}`);
      }, 1500);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to report item.';
      setError(msg);
      console.error('❌ Report item error:', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-10">
      <div className="container-main max-w-2xl">
        {/* ─── Page Header ────────────────────────────────────────────────── */}
        <div className="mb-8">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </button>
          <h1 className="page-title">Report an Item</h1>
          <p className="text-gray-500">Fill in the details about the item you lost or found on campus.</p>
        </div>

        {/* ─── Success State ───────────────────────────────────────────────── */}
        {success && (
          <div className="bg-green-50 border border-green-200 rounded-2xl p-6 mb-6 flex items-center gap-4 animate-scaleIn">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-green-800">Item reported successfully!</p>
              <p className="text-green-600 text-sm">Redirecting to item page...</p>
            </div>
          </div>
        )}

        {/* ─── Form Card ──────────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-8">
          {/* Error alert */}
          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3 rounded-xl mb-6">
              <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" id="report-item-form">
            {/* Type Toggle — Lost or Found */}
            <div>
              <label className="label">Item Type *</label>
              <div className="flex gap-3">
                {[
                  { value: 'lost', label: '🔴 I Lost This', desc: 'You are looking for this item' },
                  { value: 'found', label: '🟢 I Found This', desc: 'You found this and want to return it' },
                ].map(({ value, label, desc }) => (
                  <button
                    key={value}
                    type="button"
                    id={`type-${value}`}
                    onClick={() => setFormData({ ...formData, type: value })}
                    className={`flex-1 py-3 px-4 rounded-xl border-2 text-left transition-all duration-200 ${
                      formData.type === value
                        ? value === 'lost'
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : 'border-green-500 bg-green-50 text-green-700'
                        : 'border-gray-200 hover:border-gray-300 text-gray-600'
                    }`}
                  >
                    <div className="font-semibold text-sm">{label}</div>
                    <div className="text-xs mt-0.5 opacity-70">{desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <div>
              <label htmlFor="item-title" className="label">Item Title *</label>
              <input
                id="item-title"
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="e.g. Black Dell Laptop, Blue Backpack..."
                className="input"
                required
              />
            </div>

            {/* Category */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="item-category" className="label">Category</label>
                <button type="button" onClick={handleSuggestCategory} disabled={suggestingCategory} className="text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50">
                  {suggestingCategory ? 'Suggesting…' : '✨ Suggest with AI'}
                </button>
              </div>
              <select
                id="item-category"
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="input"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              {categorySuggestion && <p className="text-xs text-green-700 mt-1">{categorySuggestion}</p>}
            </div>

            <div>
              <label htmlFor="item-color" className="label">Color <span className="font-normal text-gray-400">(optional)</span></label>
              <input id="item-color" name="color" value={formData.color} onChange={handleChange} maxLength={80} placeholder="e.g. black, navy blue, silver" className="input" />
            </div>

            {/* Description */}
            <div>
              <label htmlFor="item-description" className="label">Description</label>
              <textarea
                id="item-description"
                name="description"
                rows={3}
                value={formData.description}
                onChange={handleChange}
                placeholder="Describe the item — color, brand, distinguishing features..."
                className="input resize-none"
              />
            </div>

            {/* Location */}
            <div>
              <label htmlFor="item-location" className="label">Location *</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none">
                  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <input
                  id="item-location"
                  type="text"
                  name="location"
                  value={formData.location}
                  onChange={handleChange}
                  placeholder="e.g. Library 2nd Floor, Cafeteria, Block B Room 205..."
                  className="input pl-10"
                  required
                />
              </div>
            </div>

            {/* Date */}
            <div>
              <label htmlFor="item-date" className="label">Date Lost/Found *</label>
              <input
                id="item-date"
                type="date"
                name="date"
                value={formData.date}
                onChange={handleChange}
                className="input"
                max={new Date().toISOString().split('T')[0]}
              />
            </div>

            {/* ─── Image Upload ───────────────────────────────────────────────── */}
            <div>
              <label className="label">
                Item Photo <span className="text-gray-400 font-normal">(optional)</span>
              </label>

              {!imagePreview ? (
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all duration-200 ${
                    dragActive
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-blue-400 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex flex-col items-center gap-3">
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-colors ${
                      dragActive ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-400'
                    }`}>
                      <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-700">
                        {dragActive ? 'Drop your image here' : 'Click to upload or drag and drop'}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">JPG, PNG, GIF or WebP • Max 5 MB</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden border border-gray-200 group">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="w-full h-48 object-cover"
                  />
                  {/* Overlay with file info and remove button */}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                    <button
                      type="button"
                      onClick={removeImage}
                      className="opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 backdrop-blur-sm text-red-600 px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-lg hover:bg-white"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Remove
                    </button>
                  </div>
                  {/* File name bar */}
                  <div className="absolute bottom-0 left-0 right-0 bg-white/90 backdrop-blur-sm px-4 py-2 flex items-center gap-2">
                    <svg className="w-4 h-4 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="text-xs font-medium text-gray-700 truncate">{imageFile?.name}</span>
                    <span className="text-xs text-gray-400 ml-auto flex-shrink-0">
                      {(imageFile?.size / 1024 / 1024).toFixed(1)} MB
                    </span>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileInputChange}
                className="hidden"
                id="item-image-upload"
              />
              <p className="text-xs text-gray-400 mt-1.5">A photo helps others identify the item faster.</p>
            </div>

            {/* Submit Button */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="btn-secondary flex-1 justify-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="submit-report"
                disabled={loading || success}
                className="btn-primary flex-1 justify-center"
              >
                {loading ? (
                  <>
                    <div className="spinner w-5 h-5"></div>
                    Submitting...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Report Item
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ReportItem;
