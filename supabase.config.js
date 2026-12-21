'use strict';
// Server-only Supabase client. Never import this module from browser code.
const { createClient } = require('@supabase/supabase-js');
const publicConfig = require('./config');

function firstNonEmpty(values) {
  for (const value of values) {
    let text = String(value == null ? '' : value).trim();
    text = text.replace(/^['"]|['"]$/g, '');
    if (!text || /^(undefined|null|none)$/i.test(text) ||
        /^PASTE_/i.test(text) || /^replace-with/i.test(text)) continue;
    return text;
  }
  return '';
}

const SUPABASE_URL = firstNonEmpty([
  process.env.SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.VITE_SUPABASE_URL, publicConfig.SUPABASE_URL
]).replace(/\/+$/, '');

const SUPABASE_PUBLISHABLE_KEY = firstNonEmpty([
  process.env.SUPABASE_PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.SUPABASE_ANON_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  publicConfig.SUPABASE_PUBLISHABLE_KEY
]);

const SUPABASE_SECRET_KEY = firstNonEmpty([
  process.env.SUPABASE_SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  publicConfig.SUPABASE_SECRET_KEY,
  publicConfig.SUPABASE_SERVICE_ROLE_KEY
]);

let hasProjectUrl = false;
try {
  const parsed = new URL(SUPABASE_URL);
  hasProjectUrl = parsed.protocol === 'https:' &&
    (parsed.hostname.endsWith('.supabase.co') || parsed.hostname.endsWith('.supabase.in'));
} catch (_) {}

const SUPABASE_CONFIGURED = Boolean(hasProjectUrl && SUPABASE_SECRET_KEY);
const SUPABASE_CONFIG_SOURCE =
  (process.env.SUPABASE_URL || process.env.SUPABASE_SECRET_KEY ||
   process.env.SUPABASE_SERVICE_ROLE_KEY) ? 'environment' :
  (publicConfig.SUPABASE_URL && publicConfig.SUPABASE_SECRET_KEY ? 'config.js' : 'missing');

function createSupabaseClient() {
  if (!SUPABASE_CONFIGURED) return null;
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'x-application-name': 'SONIC-PRO' } }
  });
}

module.exports = {
  createSupabaseClient,
  SUPABASE_CONFIGURED,
  SUPABASE_CONFIG_SOURCE,
  SUPABASE_URL
};
