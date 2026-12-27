'use strict';

function truthy(value, fallback = false) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value == null) return false;
  const text = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on', 'enabled', 'active', 'online', 'live'].includes(text)) return true;
  if (['false', '0', 'no', 'off', 'disabled', 'inactive', 'offline'].includes(text)) return false;
  return fallback;
}

function number(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function isPremiumUser(user) {
  return !!(user && (truthy(user.isPremium) || truthy(user.proPlan) || truthy(user.isAdmin) || truthy(user.isOwner)));
}

function isAdminUser(user) {
  return !!(user && (truthy(user.isAdmin) || truthy(user.isOwner)));
}

function policyEligible(server, user) {
  if (!server || truthy(server.enabled, true) === false) return false;
  if (truthy(server.adminOnly) && !isAdminUser(user)) return false;
  if (truthy(server.premiumOnly) && !isPremiumUser(user)) return false;
  return true;
}

function normalizeServer(server, live) {
  const capacity = Math.max(0, number(server && server.capacity, 25));
  const used = Math.max(0, number(server && (server.used ?? server.liveSessions ?? server.bots), 0));
  const confirmedLive = live === undefined ? truthy(server && (server.live ?? server.healthy ?? server.status), false) : !!live;
  return { server, capacity, used, live: confirmedLive, free: confirmedLive && used < capacity };
}

function classifyServers(servers, user) {
  const all = (Array.isArray(servers) ? servers : []).map((entry) => {
    const server = entry.server || entry;
    const measured = entry.server ? { ...server, ...entry } : server;
    const row = normalizeServer(measured, entry.server ? entry.live : undefined);
    return { ...row, eligible: policyEligible(server, user) };
  });
  const eligible = all.filter(x => x.eligible);
  const liveEligible = eligible.filter(x => x.live);
  const available = liveEligible.filter(x => x.free);
  return {
    all,
    eligible,
    liveEligible,
    available,
    policyBlocked: all.filter(x => !x.eligible),
    offline: liveEligible.length < eligible.length,
    allEligibleFull: eligible.length > 0 && liveEligible.length === eligible.length && liveEligible.every(x => !x.free)
  };
}

function orderAvailable(servers, cursor = 0) {
  const list = Array.isArray(servers) ? servers.slice() : [];
  if (!list.length) return list;
  const start = ((Number(cursor) || 0) % list.length + list.length) % list.length;
  return list.slice(start).concat(list.slice(0, start));
}

module.exports = { truthy, number, isPremiumUser, isAdminUser, policyEligible, normalizeServer, classifyServers, orderAvailable };
