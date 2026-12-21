'use strict';
// Server-only Supabase client. Never import this module from browser code.
const { createClient } = require('@supabase/supabase-js');
const publicConfig = require('./config');

function firstNonEmpty(values) {
  for (const value of values) {
    const text = String(value == null ? '' : value).trim();
    if (text) return text;
  }
  return '';
}

const SUPABASE_URL = firstNonEmpty([
  process.env.SUPABASE_URL,
  publicConfig.SUPABASE_URL
]).replace(/\/+$/, '');

const SUPABASE_PUBLISHABLE_KEY = firstNonEmpty([
  process.env.SUPABASE_PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  publicConfig.SUPABASE_PUBLISHABLE_KEY
]);

// The secret key (sb_secret_...) is preferred. The old service_role JWT is
// retained as a compatibility fallback for projects that have not migrated.
const SUPABASE_SECRET_KEY = firstNonEmpty([
  process.env.SUPABASE_SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  publicConfig.SUPABASE_SECRET_KEY,
  publicConfig.SUPABASE_SERVICE_ROLE_KEY
]);

const hasProjectUrl = /^https:\/\/[^/]+\.supabase\.co$/i.test(SUPABASE_URL);
const SUPABASE_CONFIGURED = Boolean(
  hasProjectUrl && SUPABASE_PUBLISHABLE_KEY && SUPABASE_SECRET_KEY
);
const SUPABASE_CONFIG_SOURCE =
  (process.env.SUPABASE_URL || process.env.SUPABASE_SECRET_KEY ||
   process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY)
    ? 'environment'
    : (publicConfig.SUPABASE_URL && publicConfig.SUPABASE_SECRET_KEY ? 'config.js' : 'missing');

function createSupabaseClient() {
  if (!SUPABASE_CONFIGURED) return null;
  // Use only the secret key for privileged server-side persistence.
  // The publishable key is intentionally never used to bypass RLS.
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'x-application-name': 'KINGHENZ-V4' } }
  });
}

module.exports = {
  createSupabaseClient,
  SUPABASE_CONFIGURED,
  SUPABASE_CONFIG_SOURCE,
  SUPABASE_URL
};
