'use strict';
const { createClient } = require('@libsql/client');
const config = require('./config');
const url = String(process.env.TURSO_DATABASE_URL || config.TURSO_DATABASE_URL || '').trim();
const authToken = String(process.env.TURSO_AUTH_TOKEN || config.TURSO_AUTH_TOKEN || '').trim();
const TURSO_CONFIGURED = /^libsql:\/\//i.test(url) && !!authToken;
let client = null;
function createTursoClient() {
  if (!TURSO_CONFIGURED) return null;
  if (!client) client = createClient({ url, authToken });
  return client;
}
module.exports = { createTursoClient, TURSO_CONFIGURED, TURSO_CONFIG_SOURCE: process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN ? 'environment' : (config.TURSO_DATABASE_URL && config.TURSO_AUTH_TOKEN ? 'config.js' : 'missing') };
