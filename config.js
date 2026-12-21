'use strict';
/*
 * SONIC PRO - CENTRAL CONFIGURATION
 * ---------------------------------------------------------------------------
 * Supabase production credentials are read from hosting environment variables.
 * Do not hardcode or commit real Supabase keys in this file.
 * config.local.js is supported for private local development and is git-ignored.
 *
 * After editing this file, restart the server (Railway/Render do it for you
 * when you deploy the new code).
 */

let local = {};
try { local = require('./config.local'); } catch (_) { local = {}; }
local = local && typeof local === 'object' ? local : {};

function firstText() {
  for (let i = 0; i < arguments.length; i++) {
    const value = arguments[i];
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text && !/^(?:undefined|null|none)$/i.test(text) &&
        !/^PASTE_/i.test(text) && !/^replace-with/i.test(text)) return text.replace(/^['\"]|['\"]$/g, '');
  }
  return '';
}
function firstNumber() {
  for (let i = 0; i < arguments.length; i++) {
    const value = Number(arguments[i]);
    if (Number.isFinite(value) && value !== 0) return value;
  }
  return 0;
}

const PREMIUM_PRICE_PER_MONTH = firstNumber(process.env.PREMIUM_PRICE_KSH, local.PREMIUM_PRICE_KSH, 69);
const PREMIUM_PRICE_TWO_MONTHS = firstNumber(process.env.PREMIUM_PRICE_TWO_MONTHS_KSH, local.PREMIUM_PRICE_TWO_MONTHS_KSH, 140);
const COIN_RATE_PER_COIN = firstNumber(process.env.COIN_RATE_KSH, local.COIN_RATE_KSH, 2);

// Supabase credentials. Set all three values in Vercel Environment Variables.
// The secret key is server-only and is the credential used for database writes.
// Never place the secret key in browser code or commit it to the repository.
const supabaseUrl = firstText(
  process.env.SUPABASE_URL,
  local.supabaseUrl, local.SUPABASE_URL,
  ''
);
const supabasePublishableKey = firstText(
  process.env.SUPABASE_PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  local.supabasePublishableKey, local.SUPABASE_PUBLISHABLE_KEY,
  ''
);
const supabaseKey = firstText(
  process.env.SUPABASE_SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY, // legacy Supabase service_role key
  local.supabaseSecretKey, local.SUPABASE_SECRET_KEY,
  local.supabaseKey, local.SUPABASE_SERVICE_ROLE_KEY,
  ''
);

const MPESA = Object.assign({
  // 'manual'  -> the buyer sends the money with M-Pesa and submits the M-Pesa
  //              transaction code; an admin approves it (works with any phone,
  //              no Daraja account needed).
  // 'daraja'  -> Safaricom Daraja STK Push: the buyer gets the M-Pesa prompt on
  //              the phone and the payment is confirmed automatically.
  mode: 'manual',
  consumerKey: '',
  consumerSecret: '',
  passkey: '',
  shortcode: '',            // Paybill / Till number used for STK Push
  shortcodeType: 'paybill', // 'paybill' or 'till'
  transactionType: 'CustomerPayBillOnline',
  callbackUrl: '',          // https://your-app-domain/api/mpesa/callback
  paybill: '',              // shown to the buyer in manual mode (optional)
  till: '',                 // shown to the buyer in manual mode (optional)
  accountName: 'KINGHENZ'
}, (local.MPESA && typeof local.MPESA === 'object') ? local.MPESA : {});

const AI = Object.assign({
  // Any OpenAI-compatible endpoint works: Groq, OpenAI, OpenRouter, Together...
  // Leave apiKey empty to use the built-in FAQ answers (always available).
  provider: 'groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  apiKey: '',
  model: 'llama-3.3-70b-versatile',
  maxTokens: 700,
  temperature: 0.7,
  timeoutMs: 20000
}, (local.AI && typeof local.AI === 'object') ? local.AI : {});

const OAUTH = Object.assign({
  appUrl: '',
  google: { clientId: '', clientSecret: '' },
  github: { clientId: '', clientSecret: '' }
}, (local.OAUTH && typeof local.OAUTH === 'object') ? local.OAUTH : {});

module.exports = Object.freeze({
  APP_NAME: 'SONIC PRO',
  // Public address of this app (used for OAuth callbacks). Leave empty to use
  // the hosting provider's URL automatically.
  APP_URL: firstText(process.env.APP_URL, local.APP_URL),

  // -------------------------------------------------------------------------
  // SUPABASE (persistent database - keeps users, coins, payments, settings)
  // -------------------------------------------------------------------------
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: supabasePublishableKey,
  // Secret key is server-only. Never expose it to browser code.
  SUPABASE_SECRET_KEY: supabaseKey,
  SUPABASE_SERVICE_ROLE_KEY: supabaseKey, // legacy compatibility

  // -------------------------------------------------------------------------
  // SESSIONS + BOT BRIDGE
  // -------------------------------------------------------------------------
  // Stable secret so people stay signed in after a restart/redeploy.
  JWT_SECRET: firstText(process.env.JWT_SECRET, local.JWT_SECRET,
    'KINGMD-WEBSITE-SESSION-SECRET-2026-7d87fd1b740f3cc5f7be31b5253852c5'),
  // Must be EXACTLY the same value as PAIR_BRIDGE_KEY on the KING MD bot
  // server (copy this same line there). A random key is already set here.
  PAIR_BRIDGE_KEY: firstText(process.env.PAIR_BRIDGE_KEY, local.PAIR_BRIDGE_KEY, 'xuAR_z5HdEeQWdwgItBQMa8FNMVNMpHJ_S0OUZeG2rnhO5ckpsuxf3pdCyo51G5t'),

  // -------------------------------------------------------------------------
  // OWNER / ADMIN
  // -------------------------------------------------------------------------
  // This number is the owner (admin, Premium, blue tick) of the platform.
  OWNER_PHONES: ['254726476468'],
  OWNER_EMAILS: ['kingredbot73@gmail.com', 'kred61601@gmail.com'],
  OWNER_GITHUB_USERNAMES: ['dms124210-design'],
  // Coins the owner account always has (it is topped back up to this amount).
  ADMIN_START_COINS: firstNumber(process.env.ADMIN_START_COINS, local.ADMIN_START_COINS, 20000),
  ADMIN_DOB: firstText(process.env.ADMIN_DOB, local.ADMIN_DOB, '2006-06-10'),
  ADMIN_PIN: firstText(process.env.ADMIN_PIN, local.ADMIN_PIN, '482917'),

  // -------------------------------------------------------------------------
  // PREMIUM + COINS (displayed and charged in Kenyan Shillings)
  // -------------------------------------------------------------------------
  PREMIUM_PRICE_KSH: PREMIUM_PRICE_PER_MONTH,   // 1 month = KSh 69
  PREMIUM_PRICE_TWO_MONTHS_KSH: PREMIUM_PRICE_TWO_MONTHS, // 2 months = KSh 140
  PREMIUM_MAX_MONTHS: 2,                        // 2 months = KSh 200
  PREMIUM_CURRENCY: 'KES',
  PREMIUM_SYMBOL: 'KSh ',
  COIN_RATE_KSH: COIN_RATE_PER_COIN,            // Custom coin amount rate
  COIN_MIN: 5,
  COIN_PACKS: {
    '100': { coins: 100, ksh: 40 },
    '220': { coins: 220, ksh: 69 },
    '365': { coins: 365, ksh: 140 },
    '550': { coins: 550, ksh: 230 }
  },

  // -------------------------------------------------------------------------
  // PAYMENTS - M-PESA (live). Other countries: coming soon.
  // -------------------------------------------------------------------------
  // Money is received on this M-Pesa number. This is the owner's number.
  OWNER_MPESA_NUMBER: firstText(process.env.OWNER_MPESA_NUMBER, local.OWNER_MPESA_NUMBER, '254726476468'),
  MPESA: MPESA,
  PAYMENTS_LIVE_COUNTRIES: ['KE'],

  // -------------------------------------------------------------------------
  // AI ASSISTANT (community @AI, support chat, admin chats)
  // -------------------------------------------------------------------------
  AI: AI,
  AI_USERNAME: 'KINGHENZ_AI',
  AI_DISPLAY_NAME: 'SONIC PRO AI',

  // -------------------------------------------------------------------------
  // OPTIONAL INTEGRATIONS
  // -------------------------------------------------------------------------
  TELEGRAM_BOT_TOKEN: firstText(process.env.TELEGRAM_BOT_TOKEN, local.TELEGRAM_BOT_TOKEN, ''),
  TELEGRAM_CHAT_ID: firstText(process.env.TELEGRAM_CHAT_ID, local.TELEGRAM_CHAT_ID, ''),
  OAUTH: OAUTH,

  // Bot engine servers. Merge environment, local-file and built-in URLs so
  // a single legacy SERVER_URL cannot hide the other configured engines.
  ENGINE_URLS: (() => {
    const values = [
      ...[process.env.SERVERS, process.env.SERVER_URLS, process.env.SERVER_URL,
         process.env.ENGINE_URLS, process.env.ENGINE_URL, local.ENGINE_URLS]
        .flatMap(value => String(value || '').split(',')),
      'https://kingmd-v4-production-1e87d594.up.railway.app',
      'kingmd-v4-254.up.railway.app',
      'zippy-wonder-production-ac76d924.up.railway.app',
      'kingmd-v4-production.up.railway.app',
      'https://kingmd-v2.up.railway.app',
      'kingmd-v4-2-production.up.railway.app'
    ];
    const seen = new Set();
    return values.map(value => String(value || '').trim()).filter(Boolean)
      .map(value => (/^https?:\/\//i.test(value) ? value : 'https://' + value).replace(/\/+$/, ''))
      .filter(url => { const key = url.replace(/^https?:\/\//i, '').toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  })()
});
