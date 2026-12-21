'use strict';
const crypto = require('crypto');
const APP_CONFIG = require('./config');

// Values come from config.js (config.local.js and environment variables can override it).
// PAIR_BRIDGE_KEY must match the KING MD bot server exactly.
const PAIR_BRIDGE_KEY = String(APP_CONFIG.PAIR_BRIDGE_KEY || '').trim();
// Stable, high-entropy JWT_SECRET so sessions survive restarts.
const configuredJwtSecret = String(APP_CONFIG.JWT_SECRET || '').trim();
const JWT_SECRET = configuredJwtSecret || crypto.randomBytes(32).toString('hex');
if (!configuredJwtSecret) console.warn('[Auth] JWT_SECRET is not configured; sessions will not survive a server restart.');
if (!PAIR_BRIDGE_KEY) console.warn('[Pairing] PAIR_BRIDGE_KEY is not configured; bot bridge requests may be unavailable.');

const PRIMARY_SERVER_URL = '';
const CONFIGURED_SERVER_URLS = String(APP_CONFIG.ENGINE_URLS || '')
  .split(',')
  .map(value => String(value || '').trim())
  .filter(Boolean)
  .map(value => (/^https?:\/\//i.test(value) ? value : 'https://' + value).replace(/\/+$/, ''));
// Always try the primary bot server first, then any explicitly configured fallbacks.
const ENGINE_URLS = [...new Set([PRIMARY_SERVER_URL, ...CONFIGURED_SERVER_URLS].filter(Boolean).map(value => value.replace(/\/+$/, '')))];
const ENGINE_URL = process.env.SERVER_ID === 'SERVER-2' ? ENGINE_URLS[1] : ENGINE_URLS[0];
module.exports = { PAIR_BRIDGE_KEY, JWT_SECRET, ENGINE_URL, ENGINE_URLS };
