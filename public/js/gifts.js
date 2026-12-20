/**
 * gifts.js — the shared gift engine for the site AND the app (window.EHGift). One file, same look everywhere.
 *
 *   EHGift.load() / precache()                 catalog (memory + localStorage) / download every asset once (kept across updates)
 *   EHGift.play(giftOrId, {count, caption, sub}) play an animation over the page (queued; never blocks the page underneath)
 *   EHGift.openPanel({to, postId, context, onSent})  the gift panel (pick a gift, ×count, send). context: announcement|community|direct
 *   EHGift.checkInbox()                        the receiver's new gifts: each plays once, then a card says what they got
 *   EHGift.playAnnQueue(isActive)              announcement gifts this viewer has not watched yet (once per account / device)
 *   EHGift.openLeaderboard(kind)               Daily / Weekly leaderboard with the live countdown to the reset
 *   EHGift.rankStrip(el)                       the small "Daily ranking · top 5 · 13h left" bar (opens the leaderboard)
 *   EHGift.profileBadges(el, username)         gifter level card (diamond Lv.N) + crowns for leaderboard places
 *   EHGift.chatHtml(msg) / chatLive(list, openedAt)   community chat: how a gift message looks / play newly arrived ones live
 *   EHGift.showEvent(id)                       the card for one gift (notifications; no animation)
 *
 * The animations are black-background videos shown with mix-blend-mode:screen: the black drops out, so the gift looks painted
 * on the page instead of a video box, and the layer lets every tap through. Files come from a cache the service worker keeps
 * across app updates: each gift downloads once and then plays with no lag.
 */
(function () {
  'use strict';
  if (window.EHGift) return;

  var CAT = null, catPromise = null, FEE = 1;
  var CACHE = 'eh-gifts-v1', MAX_REPLAY = 10, Z = 2147482000;

  // ---------- small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { n = Number(n) || 0; return n.toLocaleString('en'); }
  function token() {
    try { if (window.EH && EH.token) return EH.token; } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.token) return A.token; } catch (e) {}
    try { return localStorage.getItem('eh_tok') || ''; } catch (e) { return ''; }
  }
  function me() {
    try { if (window.EH && EH.user) return EH.user; } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.user) return A.user; } catch (e) {}
    return null;
  }
  function api(path, opts) {
    opts = opts || {};
    var h = { 'accept': 'application/json' }, t = token();
    if (t) h['x-auth-token'] = t;
    if (opts.body) h['content-type'] = 'application/json';
    return fetch(path, { method: opts.method || 'GET', headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return { success: false, error: 'Server error ' + r.status }; }); })
      .catch(function () { return { success: false, error: 'Network error — check your connection' }; });
  }
  function toast(msg, kind) {
    try { if (window.EH && EH.toast) return EH.toast(msg, kind); } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.toast) return A.toast(msg, kind); } catch (e) {}
    try { alert(msg); } catch (e) {}
  }
  function buyCoins() {
    try { if (window.EH && EH.openBuyCoins) return EH.openBuyCoins(); } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.openBuyCoins) return A.openBuyCoins(); } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.go) return A.go('buycoins'); } catch (e) {}
  }
  function setBalance(bal) {
    if (bal == null) return;
    try { if (window.EH && EH.user) { EH.user.coins = bal; try { EH.ls && EH.ls.set && EH.ls.set('eh_usr', JSON.stringify(EH.user)); } catch (e) {} if (EH.emit) EH.emit('user', EH.user); } } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.user) { A.user.coins = bal; try { localStorage.setItem('eh_usr', JSON.stringify(A.user)); } catch (e) {} if (A._renderCoinBar) A._renderCoinBar(); } } catch (e) {}
  }
  function signIn() {
    try { if (window.EH && EH.go) return EH.go('login'); } catch (e) {}
    try { if (typeof A !== 'undefined' && A && A.openM) return A.openM('login'); } catch (e) {}
  }
  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function hrs(ms) {
    ms = Math.max(0, ms); var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h + 'h ' + (m < 10 ? '0' : '') + m + 'm ' + (x < 10 ? '0' : '') + x + 's';
  }

  // ---------- catalog ----------
  function load() {
    if (catPromise) return catPromise;
    var cached = ls('eh_gift_cat');
    catPromise = api('/api/gifts/catalog').then(function (d) {
      if (d && d.success && Array.isArray(d.gifts) && d.gifts.length) {
        CAT = d.gifts;
        FEE = Number(d.fee) || 1;
        ls('eh_gift_cat', { gifts: CAT, fee: FEE });
      } else if (!CAT && cached && Array.isArray(cached.gifts)) {
        CAT = cached.gifts; FEE = Number(cached.fee) || 1;
      }
      return CAT || [];
    }).catch(function () {
      if (!CAT && cached && Array.isArray(cached.gifts)) {
        CAT = cached.gifts; FEE = Number(cached.fee) || 1;
      }
      return CAT || [];
    });
    return catPromise;
  }
  function get(id) { return (CAT || []).filter(function (g) { return g.id === String(id); })[0] || null; }
  function thumb(id) { var g = get(id); return g ? g.thumb : '/gifts/thumb/' + id + '.webp'; }
  function fee() { return FEE; }

  // How a gift reaches the screen without lag:
  //  1. nothing plays in the first 3 seconds after someone opens the site / app (the page settles first);
  //  2. the gift that is about to play is downloaded FIRST (only that one — not the whole catalog);
  //  3. it plays from the phone's memory (a blob), never streamed: no stutter, and no failure on phones whose browser
  //     cannot stream a video through the offline helper (that is what made a new browser show only the receipt);
  //  4. the rest of the gifts download quietly afterwards, so later gifts are already there.
  var ENTERED = Date.now(), readyP = null, readyAt = 0, inflight = {}, blobs = {}, blobOrder = [];
  function settle() { var w = ENTERED + 3000 - Date.now(); return w > 0 ? new Promise(function (r) { setTimeout(r, w); }) : Promise.resolve(); }
  function getFile(u, urgent) {   // one file, with a time limit so a stuck download never blocks the gifts for good
    var ctl = ('AbortController' in window) ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 120000);
    // low priority: the page's own requests (posts, chat, pictures) always go first
    return fetch(u, { cache: 'reload', priority: urgent ? 'auto' : 'low', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r || !r.ok) { clearTimeout(t); return r; }
      // read it to the end here, so the next gift starts only when this one is fully down
      return r.blob().then(function (b) { clearTimeout(t); return new Response(b, { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }); });
    }, function (e) { clearTimeout(t); throw e; });
  }
  // The download line: ONE gift file at a time (never several big videos at once, which made the page's own requests wait
  // — the announcements stayed grey until every gift was down). A gift that is about to play jumps to the front.
  var dq = [], dBusy = false;
  function queued(u, urgent) {
    return new Promise(function (res, rej) { var job = { u: u, urgent: !!urgent, res: res, rej: rej }; if (urgent) dq.unshift(job); else dq.push(job); pumpDl(); });
  }
  function bumpDl(u) {
    for (var i = 1; i < dq.length; i++) if (dq[i].u === u) { var j = dq.splice(i, 1)[0]; j.urgent = true; dq.unshift(j); return; }
  }
  function pumpDl() {
    if (dBusy || !dq.length) return;
    var j = dq.shift(); dBusy = true;
    getFile(j.u, j.urgent).then(j.res, j.rej).then(function () { dBusy = false; setTimeout(pumpDl, 60); }, function () { dBusy = false; setTimeout(pumpDl, 60); });
  }
  // make sure one file is in the gift cache (shared by everything, so a file is never downloaded twice at once)
  function ensureCached(u, urgent) {
    if (inflight[u]) { if (urgent) bumpDl(u); return inflight[u]; }
    var p = ('caches' in window ? caches.open(CACHE).then(function (c) {
      return c.match(u).then(function (hit) {
        if (hit) return hit;
        return queued(u, urgent).then(function (r) { if (!r || !r.ok) return null; return c.put(u, r.clone()).catch(function () {}).then(function () { return r; }); });
      });
    }) : queued(u, urgent).then(function (r) { return r && r.ok ? r : null; })).catch(function () { return null; });
    inflight[u] = p; p.then(function () { delete inflight[u]; });
    return p;
  }
  // the gift's animation as a file in memory (an object URL), ready to play; null when it could not be downloaded
  function prepare(g) {
    if (!g || !g.anim) return Promise.resolve(null);
    if (WITH_SOUND && g.sound && !soundCache[g.sound]) {   // its sound too (app only, ~100 KB), so it starts with the first frame
      soundCache[g.sound] = g.sound;
      ensureCached(g.sound, true).then(function (r) { return r ? (r.bodyUsed ? null : r.clone().blob()) : null; }).then(function (b) { if (b && b.size) soundCache[g.sound] = URL.createObjectURL(b); }).catch(function () {});
    }
    if (blobs[g.anim]) return blobs[g.anim];
    var u = g.anim;
    var p = ensureCached(u, true).then(function (r) {
      if (!r) return null;
      return (r.bodyUsed ? ('caches' in window ? caches.open(CACHE).then(function (c) { return c.match(u); }) : getFile(u)) : Promise.resolve(r.clone()))
        .then(function (x) { return x ? x.blob() : null; });
    }).then(function (b) { return b && b.size ? URL.createObjectURL(b) : null; }).catch(function () { return null; });
    blobs[u] = p; blobOrder.push(u);
    p.then(function (x) { if (!x) { delete blobs[u]; blobOrder = blobOrder.filter(function (y) { return y !== u; }); } });
    while (blobOrder.length > 4) {   // keep the last few in memory; older ones are let go (after any play using them is over)
      var old = blobOrder.shift(), op = blobs[old]; delete blobs[old];
      if (op) op.then(function (x) { if (x) setTimeout(function () { try { URL.revokeObjectURL(x); } catch (e) {} }, 180000); });
    }
    return p;
  }
  // every gift, quietly in the background (after the first ones were shown)
  function precache() {
    if (readyP) return readyP;
    readyP = load().then(function (list) {
      if (!list || !list.length) return;
      var want = list.reduce(function (a, g) { return a.concat([g.thumb, g.anim].filter(Boolean)); }, []);
      if (!('caches' in window)) return Promise.all(want.map(ensureCached));   // no Cache API: the browser's own cache keeps them
      return caches.open(CACHE).then(function (c) {
        // a replaced gift file has a new ?v= — the old copy is removed so the cache never grows with dead files
        var keep = {}; want.forEach(function (u) { keep[new URL(u, location.href).href] = 1; });
        c.keys().then(function (ks) { ks.forEach(function (rq) { if (rq.url.indexOf('/gifts/') >= 0 && !keep[rq.url]) c.delete(rq); }); }).catch(function () {});
        return Promise.all(want.map(ensureCached));
      }).catch(function () {});
    }).catch(function () {}).then(function () { readyAt = Date.now(); });
    return readyP;
  }
  // resolves once every gift is downloaded AND 2 seconds have passed since then
  function whenReady() { return precache().then(function () { var w = readyAt + 2000 - Date.now(); return w > 0 ? new Promise(function (r) { setTimeout(r, w); }) : null; }); }

  // ---------- styles (one block, used by every piece) ----------
  function css() {
    if (document.getElementById('eh-gift-css')) return;
    var st = document.createElement('style'); st.id = 'eh-gift-css';
    st.textContent = [
      '#eh-gift-layer{position:fixed;inset:0;z-index:' + (Z + 1000) + ';pointer-events:none;display:none;overflow:hidden}',
      '#eh-gift-layer canvas.eh-gift-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}',
      '#eh-gift-layer video.eh-gift-src{position:absolute;left:0;bottom:0;width:100%;height:50%;object-fit:contain;opacity:.01;pointer-events:none;z-index:-1}',
      '#eh-gift-layer video.eh-gift-plain{position:absolute;left:0;bottom:0;height:100%;width:auto;max-width:none;aspect-ratio:auto;mix-blend-mode:screen;object-fit:cover;object-position:left bottom;clip-path:inset(0 50% 0 0)}',
      '#eh-gift-layer img.eh-gift-still{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:transparent}',
      '#eh-gift-layer img.eh-gift-still{animation:ehg-pop 2.4s ease-out forwards}',
      '@keyframes ehg-pop{0%{opacity:0;transform:scale(.5)}18%{opacity:1;transform:scale(1.05)}70%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.02)}}',
      // the caption sits INSIDE the animation, just above the gift (top-middle). Every gift video is 9:16, contained and
      // standing on the bottom edge, so it is min(screen height, 16/9 of the width) tall; --at = where the gift starts in
      // it (the catalog's `top`), so the caption's top = bottom - (1 - at) x video height, + 10px (just inside the gift's top edge).
      '#eh-gift-cap{position:absolute;left:50%;top:max(calc(env(safe-area-inset-top) + 12px),calc(100% - (1 - var(--at,0)) * min(100%,177.78vw) + 10px));transform:translateX(-50%);max-width:min(calc(100% - 84px),calc(56.25vh - 24px));max-width:min(calc(100% - 84px),calc(56.25dvh - 24px));display:none;align-items:center;gap:8px;height:40px;padding:0 14px 0 5px;border-radius:999px;box-sizing:border-box;color:#fff;font:700 14px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;white-space:nowrap;opacity:0;transition:opacity .3s;' +
        'background:linear-gradient(rgba(28,18,4,.88),rgba(28,18,4,.88)) padding-box,linear-gradient(110deg,#a86b00,#ffd76a 30%,#fff6c8 45%,#ffcc33 60%,#a86b00) border-box;border:2px solid transparent;box-shadow:0 0 14px rgba(255,200,60,.45),0 6px 20px rgba(0,0,0,.35);overflow:hidden}',
      '#eh-gift-cap.show{opacity:1}#eh-gift-cap::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:35%;background:linear-gradient(100deg,transparent,rgba(255,240,180,.38),transparent);animation:ehg-shine 2.2s ease-in-out infinite;pointer-events:none}',
      '@keyframes ehg-shine{0%{left:-40%}60%,100%{left:115%}}',
      '#eh-gift-cap img{width:30px;height:30px;object-fit:contain;flex:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))}',
      '#eh-gift-cap b{font-weight:700;overflow:hidden;text-overflow:ellipsis;min-width:0;color:#fff6d6;text-shadow:0 1px 2px rgba(0,0,0,.5)}',
      '#eh-gift-cap .x{font:italic 800 18px/1 system-ui,sans-serif;color:#ffd76a;flex:none}',
      // the × sits on the same line as the caption (2px lower: it is 36px tall, the caption 40px), at the right
      '#eh-gift-stop{position:absolute;right:max(12px,env(safe-area-inset-right));top:max(calc(env(safe-area-inset-top) + 14px),calc(100% - (1 - var(--at,0)) * min(100%,177.78vw) + 12px));width:36px;height:36px;border-radius:50%;border:1.5px solid rgba(255,215,106,.7);background:rgba(0,0,0,.55);color:#fff;font:400 22px/1 system-ui,sans-serif;pointer-events:auto;cursor:pointer;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}',
      /* ranking circles (top gifters of the day, like the top viewers on a LIVE) */
      '.ehg-rc{display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:0;cursor:pointer;color:inherit;font:inherit;vertical-align:middle;flex:none}',
      '.ehg-rc .stk{position:relative;display:block;height:34px;flex:none}.ehg-rc .stk.n1{width:30px}.ehg-rc .stk.n2{width:44px}.ehg-rc .stk.n3{width:54px}',
      '.ehg-rc .a{position:absolute;top:50%;border-radius:50%;transform:translateY(-50%)}',
      '.ehg-rc .a img,.ehg-rc .a.e{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;background:#2a2a32;box-sizing:border-box}',
      '.ehg-rc .a1{left:0;width:30px;height:30px;z-index:3}.ehg-rc .a2{left:18px;width:24px;height:24px;z-index:2;opacity:.92}.ehg-rc .a3{left:32px;width:20px;height:20px;z-index:1;opacity:.85}',
      '.ehg-rc .a1 img{border:2px solid #fbbf24}.ehg-rc .a2 img{border:2px solid #cbd5e1}.ehg-rc .a3 img{border:2px solid #d97706}.ehg-rc .a.e{border:2px dashed rgba(255,255,255,.25)}',
      '.ehg-rc .a1 i{position:absolute;left:50%;bottom:-6px;transform:translateX(-50%);font:800 8.5px/1 system-ui,sans-serif;font-style:normal;padding:2px 3px;border-radius:5px;background:#fbbf24;color:#3a2600;white-space:nowrap}',
      '.ehg-rc .n{display:inline-flex;align-items:center;gap:2px;height:22px;padding:0 7px;border-radius:11px;background:rgba(127,127,127,.2);font-weight:700;font-size:11.5px;white-space:nowrap}',
      /* sheets */
      '.ehg-ov{position:fixed;inset:0;z-index:' + Z + ';background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .2s}',
      '.ehg-ov.on{opacity:1}.ehg-ov.mid{align-items:center;padding:18px}',
      '.ehg-sh{width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;background:#141418;color:#fff;border-radius:22px 22px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));font:400 14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;transform:translateY(30px);transition:transform .25s;box-shadow:0 -10px 40px rgba(0,0,0,.4)}',
      '.ehg-ov.on .ehg-sh{transform:none}.ehg-ov.mid .ehg-sh{border-radius:22px;max-width:400px}',
      '.ehg-hd{display:flex;align-items:center;gap:10px;margin-bottom:12px}.ehg-hd b{font-size:17px;flex:1}.ehg-hd small{display:block;color:#a1a1aa;font-size:12.5px;font-weight:400}',
      '.ehg-x{width:34px;height:34px;border:0;border-radius:50%;background:#26262c;color:#ddd;font-size:18px;line-height:1;cursor:pointer;flex:none}',
      '.ehg-to{width:100%;box-sizing:border-box;height:44px;border:1px solid #2e2e36;border-radius:12px;background:#1d1d23;color:#fff;padding:0 12px;font-size:15px;outline:none;margin-bottom:12px}.ehg-to:focus{border-color:#fe2c55}',
      '.ehg-tow{position:relative;margin-bottom:12px}.ehg-tow .ehg-to{margin-bottom:0}',
      '.ehg-sug{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:5;max-height:260px;overflow-y:auto;background:#1d1d23;border:1px solid #2e2e36;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.45);padding:4px}',
      '.ehg-su{display:flex;align-items:center;gap:10px;width:100%;padding:7px 8px;border:0;border-radius:10px;background:none;color:#fff;font:inherit;text-align:left;cursor:pointer}.ehg-su:hover,.ehg-su:active{background:#26262c}',
      '.ehg-su img,.ehg-chosen img{width:36px;height:36px;border-radius:50%;object-fit:cover;background:#26262c;flex:none}',
      '.ehg-su span,.ehg-chosen span{min-width:0;flex:1}.ehg-su b,.ehg-chosen b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ehg-su small,.ehg-chosen small{display:block;color:#8b8b95;font-size:12px}',
      '.ehg-vt{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:#3b82f6;color:#fff;font-size:9px;vertical-align:1px}',
      '.ehg-sn{padding:12px;color:#8b8b95;font-size:13px;text-align:center}',
      '.ehg-chosen{display:flex;align-items:center;gap:10px;padding:6px 8px;border:1.5px solid #fe2c55;border-radius:12px;background:rgba(254,44,85,.1)}.ehg-chosen button{width:30px;height:30px;border:0;border-radius:50%;background:#26262c;color:#ddd;font-size:18px;cursor:pointer;flex:none}',
      '.ehg-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;overflow-y:auto;overflow-x:hidden;padding:2px;min-height:0}',
      '.ehg-g{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 4px 7px;border:1.5px solid transparent;border-radius:14px;background:#1d1d23;color:#fff;cursor:pointer;font:inherit}',
      '.ehg-g img{width:56px;height:56px;object-fit:contain}.ehg-g span{font-size:11.5px;color:#d4d4d8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.ehg-g i{font-style:normal;font-size:11.5px;color:#fbbf24;font-weight:700}',
      '.ehg-g.on{border-color:#fe2c55;background:rgba(254,44,85,.13)}',
      '.ehg-ft{display:flex;align-items:center;gap:10px;margin-top:12px}.ehg-bal{flex:1;font-size:13px;color:#a1a1aa}.ehg-bal b{color:#fbbf24}',
      '.ehg-cnt{display:flex;align-items:center;background:#1d1d23;border-radius:12px}.ehg-cnt button{width:34px;height:40px;border:0;background:none;color:#fff;font-size:18px;cursor:pointer}.ehg-cnt span{min-width:30px;text-align:center;font-weight:700}',
      '.ehg-send{height:42px;padding:0 18px;border:0;border-radius:12px;background:#fe2c55;color:#fff;font-weight:700;font-size:15px;cursor:pointer;white-space:nowrap}.ehg-send:disabled{opacity:.5}',
      '.ehg-note{margin-top:8px;font-size:12px;color:#8b8b95;text-align:center}',
      /* card */
      '.ehg-card{text-align:center}.ehg-card img.big{width:120px;height:120px;object-fit:contain;margin:4px auto 6px;display:block;filter:drop-shadow(0 6px 14px rgba(254,44,85,.35))}',
      '.ehg-card h3{margin:0 0 4px;font-size:18px}.ehg-card p{margin:0 0 4px;color:#c4c4cc}.ehg-rows{margin:12px 0 14px;background:#1d1d23;border-radius:14px;padding:4px 12px;text-align:left}',
      '.ehg-rows div{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #26262c}.ehg-rows div:last-child{border:0}.ehg-rows b{color:#fff}.ehg-rows .ok{color:#22c55e}.ehg-rows .er{color:#f87171}',
      '.ehg-ok{width:100%;height:46px;border:0;border-radius:14px;background:#fe2c55;color:#fff;font-weight:700;font-size:15px;cursor:pointer}',
      /* leaderboard */
      '.ehg-tabs{display:flex;gap:4px;background:#1d1d23;border-radius:12px;padding:4px;margin-bottom:10px}.ehg-tabs button{flex:1;height:36px;border:0;border-radius:9px;background:none;color:#a1a1aa;font-weight:700;cursor:pointer;font-size:14px}.ehg-tabs button.on{background:#fe2c55;color:#fff}',
      '.ehg-timer{display:flex;align-items:center;justify-content:center;gap:6px;color:#fbbf24;font-weight:700;font-size:13px;margin-bottom:10px;font-variant-numeric:tabular-nums}',
      '.ehg-list{overflow-y:auto;min-height:120px}.ehg-row{display:flex;align-items:center;gap:8px;padding:9px 6px;border-bottom:1px solid #1f1f25}',
      '.ehg-tie{display:block;margin:2px auto 0;width:max-content;padding:1px 4px;border-radius:5px;background:rgba(236,72,153,.18);color:#f472b6;font:800 7.5px/1.3 system-ui,sans-serif;font-style:normal;letter-spacing:.3px}',
      '.ehg-more{display:block;width:calc(100% - 24px);margin:10px auto 14px;padding:11px;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:rgba(255,255,255,.05);color:inherit;font:700 13px system-ui,sans-serif;cursor:pointer}.ehg-more:disabled{opacity:.6}',
      '.ehg-rk{width:28px;text-align:center;font-weight:800;color:#a1a1aa;flex:none}.ehg-row.r1 .ehg-rk{color:#fbbf24}.ehg-row.r2 .ehg-rk{color:#d4d4d8}.ehg-row.r3 .ehg-rk{color:#d97706}',
      '.ehg-av{width:38px;height:38px;border-radius:50%;object-fit:cover;background:#26262c;flex:none}.ehg-row.r1 .ehg-av{box-shadow:0 0 0 2px #fbbf24}.ehg-row.r2 .ehg-av{box-shadow:0 0 0 2px #d4d4d8}.ehg-row.r3 .ehg-av{box-shadow:0 0 0 2px #d97706}',
      '.ehg-hc{display:flex;align-items:center;gap:12px;padding:12px 14px;cursor:pointer;-webkit-tap-highlight-color:transparent}.ehg-hc:active{opacity:.85}',
      '.ehg-hc-ic{position:relative;flex:none;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:22px;background:linear-gradient(145deg,rgba(251,191,36,.25),rgba(217,119,6,.18));border:1px solid rgba(251,191,36,.35)}',
      '.ehg-hc-n{position:absolute;top:-7px;right:-9px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#ef4444;color:#fff;font:800 11px/20px system-ui,sans-serif;font-style:normal;text-align:center;box-shadow:0 0 0 2px var(--bg,#000)}',
      '.ehg-hc-t{flex:1;min-width:0}.ehg-hc-t b{display:block;font-size:15px}.ehg-hc-t small{display:block;font-size:12px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ehg-hc-av{display:flex;flex:none}.ehg-hc-av img{width:30px;height:30px;border-radius:50%;object-fit:cover;border:2px solid #fbbf24;background:#26262c;margin-left:-9px}.ehg-hc-av img.a1{margin-left:0;z-index:3;position:relative}.ehg-hc-av img.a2{border-color:#cbd5e1;z-index:2;position:relative}.ehg-hc-av img.a3{border-color:#d97706}',
      '.ehg-hc-go{flex:none;font-size:22px;opacity:.5}',
      '.ehg-err{display:flex;align-items:center;gap:10px;margin:10px 0 0;padding:9px 12px;border-radius:12px;background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.35);color:#fca5a5;font-size:13px;font-weight:600;line-height:1.35}.ehg-err span{flex:1}.ehg-err[hidden]{display:none}',
      '.ehg-err button{flex:none;height:32px;padding:0 12px;border:0;border-radius:10px;background:#fbbf24;color:#3a2600;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer}',
      '.ehg-chat small{display:block;font-size:10.5px;opacity:.7;font-weight:600;margin-top:1px}.ehg-chat i{font-style:normal;font-weight:800}.ehg-chat .ehg-un{color:inherit;text-decoration:underline;text-underline-offset:2px}',
      '.ehg-un{color:#fe2c55;font-weight:800;cursor:pointer;text-decoration:none}.ehg-un:active{opacity:.7}',
      '.ehg-nm{flex:1;min-width:0}.ehg-nm b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ehg-nm b.ehg-nb{display:flex;align-items:center;gap:3px;flex-wrap:nowrap;white-space:nowrap;overflow:hidden}.ehg-nt{min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ehg-nm b>:not(.ehg-nt){flex:none;display:inline-flex;align-items:center;gap:3px}.ehg-nm small{color:#8b8b95}.ehg-co{color:#fbbf24;font-weight:700;white-space:nowrap}',
      '.ehg-empty{text-align:center;color:#8b8b95;padding:30px 10px}',
      /* profile: gifter level + a crown when on a leaderboard */
      '.ehg-badges{display:flex;flex-wrap:nowrap;align-items:stretch;gap:8px;margin:10px 0;max-width:100%}',
      '.ehg-lv{display:flex;align-items:center;gap:7px;flex:0 1 auto;min-width:0;padding:7px 12px 7px 7px;border-radius:14px;background:rgba(148,163,184,.14);border:1px solid rgba(148,163,184,.22);font-weight:800;font-size:14px;line-height:1.15;color:inherit}.ehg-lv>span:last-child{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ehg-lv svg{width:24px;height:24px;flex:none}.ehg-lv small{display:block;font-size:10.5px;font-weight:500;opacity:.7}',
      'button.ehg-lv{cursor:pointer;font-family:inherit;text-align:left}button.ehg-lv:active{transform:scale(.97)}',
      '.ehg-lvbig{display:flex;flex-direction:column;align-items:center;gap:4px;margin:4px 0 14px}.ehg-lvbig svg{width:64px;height:64px;filter:drop-shadow(0 6px 16px rgba(148,163,184,.45))}.ehg-lvbig b{font-size:26px;font-weight:800}',
      '.ehg-bar{height:10px;border-radius:5px;background:#26262c;overflow:hidden}.ehg-bar i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#94a3b8,#e2e8f0,#fbbf24)}',
      '.ehg-barl{display:flex;justify-content:space-between;margin-top:6px;font-size:12px;color:#a1a1aa;font-variant-numeric:tabular-nums}.ehg-barl span:nth-child(2){color:#fff;font-weight:700}',
      '.ehg-lvl{text-align:center;margin:14px 0 0;font-size:15px;color:#e4e4e7}.ehg-lvl b{color:#fbbf24}',
      '.ehg-topg{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:800;line-height:16px;vertical-align:middle;white-space:nowrap;color:#3a2600;background:linear-gradient(90deg,#ffd76a,#fbbf24,#ffe9a8);box-shadow:0 0 8px rgba(251,191,36,.45)}',
      '.ehg-fr{position:relative;overflow:visible!important}.ehg-fr>img{border-radius:50%}',
      '.ehd-on{position:relative;overflow:visible!important}.ehd-on>img,.ehd-w>img{border-radius:50%}.ehd{position:absolute;left:-10%;top:-10%;width:120%;height:120%;pointer-events:none;z-index:2;display:block}.ehd>img{position:absolute!important;left:0!important;top:0!important;display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;object-fit:contain!important;filter:none!important;opacity:1!important;transform:none!important;-webkit-user-drag:none;user-select:none}',
      '.ehd-pick{display:flex;flex-direction:column;min-height:0;flex:1 1 auto;gap:12px;padding:2px 0 0}.ehd-load{padding:40px 0;text-align:center;opacity:.7}',
      '.ehd-stage{position:relative;flex:none;display:flex;align-items:center;gap:6px;padding:8px 16px 8px 4px;border-radius:20px;overflow:hidden;border:1px solid rgba(255,255,255,.08);background:radial-gradient(120% 120% at 18% 30%,rgba(168,85,247,.32),transparent 55%),radial-gradient(90% 120% at 95% 100%,rgba(236,72,153,.22),transparent 60%),#18181f}',
      '.ehd-stage:before{content:"";position:absolute;inset:0;background-image:radial-gradient(1.2px 1.2px at 20% 30%,rgba(255,255,255,.5),transparent),radial-gradient(1px 1px at 70% 20%,rgba(255,255,255,.4),transparent),radial-gradient(1.4px 1.4px at 85% 65%,rgba(255,255,255,.35),transparent),radial-gradient(1px 1px at 40% 80%,rgba(255,255,255,.3),transparent);pointer-events:none}',
      '.ehd-stv{position:relative;flex:none;width:140px;height:140px;display:grid;place-items:center}@media (max-width:380px){.ehd-stv{width:120px;height:124px}.ehd-stv .ehd-av{width:74px!important;height:74px!important}.ehd-info>b{font-size:16px}.ehd-go{padding:9px 13px;font-size:13.5px}}.ehd-stv .ehd-av{width:88px;height:88px;margin:0}.ehd-stv .ehd-av>b{font-size:32px}',
      '.ehd-info{position:relative;min-width:0;flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:7px}.ehd-info>b{font-size:18px;font-weight:800;line-height:1.2}',
      '.ehd-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:800;letter-spacing:.2px;background:rgba(255,255,255,.08);color:#d4d4d8}.ehd-chip.lk{background:rgba(251,191,36,.14);color:#fbbf24}.ehd-chip.ow{background:rgba(34,197,94,.14);color:#4ade80}.ehd-chip.on{background:rgba(236,72,153,.18);color:#f9a8d4}.ehd-chip svg{width:12px;height:12px;flex:none}',
      '.ehd-go{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;max-width:100%;margin-top:3px;border:0;border-radius:12px;padding:10px 16px;font:inherit;font-weight:800;font-size:14px;cursor:pointer;color:#fff;background:linear-gradient(135deg,#ff2e93,#a855f7);box-shadow:0 6px 18px rgba(236,72,153,.3)}',
      '.ehd-go.buy{color:#2a1a00;background:linear-gradient(135deg,#fde047,#f59e0b);box-shadow:0 6px 18px rgba(245,158,11,.3)}.ehd-go[disabled]{opacity:.6;cursor:default;box-shadow:none;color:#e4e4e7;background:rgba(255,255,255,.1)}.ehd-go svg{width:16px;height:16px;flex:none}',
      '.ehd-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px}.ehd-tabs{display:inline-flex;padding:3px;border-radius:12px;background:rgba(255,255,255,.06)}',
      '.ehd-tabs button{border:0;background:none;color:#a1a1aa;font:inherit;font-size:13px;font-weight:700;padding:7px 13px;border-radius:9px;cursor:pointer}.ehd-tabs button.on{background:rgba(255,255,255,.12);color:#fff}.ehd-tabs i{font-style:normal;opacity:.6;margin-left:3px}',
      '.ehc.ehc{display:inline-block;flex:none;width:1.3em;height:1.3em;margin:0;padding:0;border:0;vertical-align:-.3em;background:url(/img/coin.webp?v=1) center/contain no-repeat;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}.ehd-bal .ehc{width:20px;height:20px}.ehd-go .ehc{width:17px;height:17px}.ehd-tp .ehc{width:13px;height:13px}',
      '.ehd-bal{display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 6px;border-radius:99px;font-size:13.5px;font-weight:800;color:#fde68a;background:rgba(251,191,36,.1);border:1px solid rgba(251,191,36,.25)}.ehd-bal svg{width:20px;height:20px}',
      '.ehd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:10px;overflow-y:auto;overflow-x:hidden;min-height:0;padding:2px 2px 12px;-webkit-overflow-scrolling:touch}',
      '.ehd-t{position:relative;display:flex;flex-direction:column;align-items:center;gap:5px;padding:8px 4px 10px;border-radius:16px;border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.035);color:inherit;cursor:pointer;font:inherit;transition:transform .15s,border-color .15s,background .15s}.ehd-t:active{transform:scale(.96)}',
      '.ehd-t.sel{border-color:#ec4899;background:rgba(236,72,153,.09);box-shadow:0 0 0 1px #ec4899,0 8px 22px rgba(236,72,153,.22)}.ehd-tv{width:80px;height:80px;display:grid;place-items:center}.ehd-tv .ehd-av{width:46px;height:46px;margin:0}',
      '.ehd-tn{max-width:100%;padding:0 4px;font-size:12px;font-weight:700;line-height:1.2;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ehd-tp{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:99px;font-size:11px;font-weight:800;background:rgba(255,255,255,.07);color:#a1a1aa}.ehd-tp svg{width:12px;height:12px;flex:none}.ehd-t.lock .ehd-tp{background:rgba(251,191,36,.13);color:#fbbf24}.ehd-t.on .ehd-tp{background:#ec4899;color:#fff}',
      '.ehd-lk{position:absolute;top:7px;right:7px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:rgba(0,0,0,.45);color:#fde68a;z-index:4}.ehd-lk svg{width:11px;height:11px}',
      '.ehd-av{position:relative;width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#334155}.ehd-av>img{width:100%;height:100%;border-radius:50%;object-fit:cover}.ehd-av>b{font-size:20px;color:#fff}.ehd-t.lock .ehd-av>img,.ehd-t.lock .ehd-av>b{filter:saturate(.7) brightness(.85)}',
      '.ehd-empty{grid-column:1/-1;padding:26px 10px;text-align:center;opacity:.7;font-size:13px}',
      '.ehd-btn .ehd-ic{display:grid;place-items:center;width:22px;height:22px;color:#f9a8d4}.ehd-btn .ehd-ic svg{width:20px;height:20px}',
      '.ehg-framed{position:relative;overflow:visible!important}',
      /* the leaderboard badge (places 1-10): a small numbered badge at the bottom of the picture, a coloured one after the name */
      '.ehg-st[data-ehr]{cursor:pointer}.ehg-framed>.ehg-frame{pointer-events:auto;cursor:pointer}',
      '[data-ehp]>.ehd::after{content:"";position:absolute;inset:0;pointer-events:auto;cursor:pointer;clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 50%,14.5% 50.0%,15.2% 43.1%,17.2% 36.4%,20.5% 30.3%,24.9% 24.9%,30.3% 20.5%,36.4% 17.2%,43.1% 15.2%,50.0% 14.5%,56.9% 15.2%,63.6% 17.2%,69.7% 20.5%,75.1% 24.9%,79.5% 30.3%,82.8% 36.4%,84.8% 43.1%,85.5% 50.0%,84.8% 56.9%,82.8% 63.6%,79.5% 69.7%,75.1% 75.1%,69.7% 79.5%,63.6% 82.8%,56.9% 84.8%,50.0% 85.5%,43.1% 84.8%,36.4% 82.8%,30.3% 79.5%,24.9% 75.1%,20.5% 69.7%,17.2% 63.6%,15.2% 56.9%,14.5% 50.0%,0 50%)}[data-ehp]>.pf-cam,[data-ehp]>.av-cam,[data-ehp]>label,[data-ehp]>button{z-index:7}',
      '.ehg-rkb{display:flex;justify-content:center;margin:6px 0 2px}.ehg-rkb img{width:86px;height:86px;object-fit:contain;animation:ehg-rkpop .6s cubic-bezier(.2,1.4,.4,1) both}@keyframes ehg-rkpop{0%{transform:scale(.3) rotate(-25deg);opacity:0}100%{transform:none;opacity:1}}',
      '.ehg-frame{position:absolute;left:50%;bottom:-11%;width:38%;height:38%;transform:translateX(-50%);pointer-events:none;z-index:6;display:block}.ehg-frame>img{display:block;width:100%!important;height:100%!important;border-radius:0!important;object-fit:contain!important;margin:0!important;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}',
      '.ehg-frame.sm{width:46%;height:46%;bottom:-14%}',
      '.ehg-st{display:inline-flex;align-items:center;flex:none;vertical-align:middle;line-height:0}.ehg-st>img{width:var(--bs,16px);height:var(--bs,16px);display:block;object-fit:contain;border-radius:0}',
      /* share sheet */
      '.ehs-box{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;border-radius:14px;background:#1f1f26;border:1px solid rgba(255,255,255,.08);margin:2px 0 16px}',
      '.ehs-url{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;color:#e4e4e7;user-select:all;-webkit-user-select:all}',
      '.ehs-cp{flex:none;display:inline-flex;align-items:center;gap:6px;border:0;border-radius:10px;padding:9px 13px;background:#fe2c55;color:#fff;font:700 13px system-ui,sans-serif;cursor:pointer}.ehs-cp svg{width:16px;height:16px}.ehs-cp.ok{background:#16a34a}',
      '.ehs-row{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding-bottom:4px}',
      '.ehs-b{display:flex;flex-direction:column;align-items:center;gap:7px;border:0;background:none;color:#d4d4d8;font:600 11.5px system-ui,sans-serif;cursor:pointer;padding:4px 0;min-width:0}.ehs-b span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ehs-i{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;transition:transform .15s}.ehs-b:active .ehs-i{transform:scale(.92)}.ehs-i svg{width:24px;height:24px}',
      '.ehs-i.wa{background:#25d366}.ehs-i.x{background:#000;border:1px solid #3f3f46}.ehs-i.tg{background:#229ed9}.ehs-i.fb{background:#1877f2}.ehs-i.more{background:#3f3f46}',
      '@media (max-width:340px){.ehs-i{width:42px;height:42px}.ehs-i svg{width:20px;height:20px}.ehs-b{font-size:10.5px}}',
      '.ehg-crown{font-size:26px;line-height:1;filter:drop-shadow(0 2px 6px rgba(251,191,36,.55));cursor:default;user-select:none}',
      /* chat */
      '.ehg-chat{display:flex;align-items:center;gap:8px;margin:4px auto;padding:6px 14px 6px 6px;max-width:94%;width:fit-content;border-radius:999px;background:linear-gradient(90deg,rgba(254,44,85,.18),rgba(251,191,36,.14));border:1px solid rgba(254,44,85,.25);font-size:13px}',
      '.ehg-chat img{width:30px;height:30px;object-fit:contain;flex:none}.ehg-chat b{font-weight:700}.ehg-chat i{font-style:normal;color:#fbbf24;font-weight:800}',
      /* the app: the gift sheets sit in the app's own sheet, so they follow its colours, accent and light / dark theme */
      '.ehg-app>.sheet-x{display:none}.ehg-app .sheet-b{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:2px 18px 18px}',
      '.ehg-app .ehg-hd{margin:2px 0 14px}.ehg-app .ehg-hd b{font-size:20px;font-weight:800;color:var(--tx)}.ehg-app .ehg-hd small{color:var(--t2);font-size:13px;font-weight:500;margin-top:2px}',
      '.ehg-app .ehg-x{width:38px;height:38px;padding:0;display:flex;align-items:center;justify-content:center;background:var(--fill);border:1px solid var(--line);color:var(--t1)}.ehg-app .ehg-x svg{width:18px;height:18px}',
      '.ehg-app .ehg-to,.ehg-app .ehg-sug,.ehg-app .ehg-g,.ehg-app .ehg-cnt,.ehg-app .ehg-rows,.ehg-app .ehg-tabs,.ehg-app .ehs-box,.ehg-app .ehd-tabs,.ehg-app .ehd-t{background:var(--s2);border:1px solid var(--line);color:var(--tx)}',
      '.ehg-app .ehg-to::placeholder{color:var(--ph)}.ehg-app .ehg-to:focus{border-color:var(--p)}.ehg-app .ehg-su{color:var(--tx)}.ehg-app .ehg-su:hover,.ehg-app .ehg-su:active{background:var(--fill)}',
      '.ehg-app .ehg-g.on,.ehg-app .ehd-t.sel{border-color:var(--p);background:rgba(var(--p-rgb),.12);box-shadow:0 0 0 1px var(--p)}.ehg-app .ehg-chosen{border-color:var(--p);background:rgba(var(--p-rgb),.1)}',
      '.ehg-app .ehg-chosen button,.ehg-app .ehg-av,.ehg-app .ehg-su img,.ehg-app .ehg-chosen img{background:var(--s3);color:var(--t1)}.ehg-app .ehg-g span{color:var(--t1)}',
      '.ehg-app .ehg-bal,.ehg-app .ehg-note,.ehg-app .ehg-sn,.ehg-app .ehg-empty,.ehg-app .ehg-barl,.ehg-app .ehg-nm small,.ehg-app .ehg-su small,.ehg-app .ehg-chosen small,.ehg-app .ehg-rk,.ehg-app .ehg-tabs button,.ehg-app .ehd-tabs button,.ehg-app .ehd-tp{color:var(--t2)}',
      '.ehg-app .ehg-lvl,.ehg-app .ehg-card p,.ehg-app .ehs-url,.ehg-app .ehs-b,.ehg-app .ehd-chip{color:var(--t1)}.ehg-app .ehg-rows b,.ehg-app .ehg-barl span:nth-child(2),.ehg-app .ehg-cnt button,.ehg-app .ehd-tabs button.on{color:var(--tx)}',
      '.ehg-app .ehg-rows div,.ehg-app .ehg-row{border-color:var(--line)}.ehg-app .ehg-bar,.ehg-app .ehd-chip,.ehg-app .ehd-tp{background:var(--fill)}.ehg-app .ehd-tabs button.on{background:var(--s3)}.ehg-app .ehg-more{border-color:var(--line);background:var(--fill)}.ehg-app .ehg-un{color:var(--p)}',
      '.ehg-app .ehg-send,.ehg-app .ehg-ok,.ehg-app .ehs-cp:not(.ok),.ehg-app .ehg-tabs button.on,.ehg-app .ehd-go:not(.buy):not([disabled]),.ehg-app .ehd-t.on .ehd-tp{background:linear-gradient(135deg,var(--p),var(--p2));color:#fff;box-shadow:0 12px 24px -10px rgba(var(--p-rgb),.8),inset 0 1px 0 rgba(255,255,255,.25)}',
      '.ehg-app .ehg-send,.ehg-app .ehg-ok{font-weight:800}.ehg-app .ehg-ok{height:54px;font-size:16px}.ehg-app .ehg-tabs button.on,.ehg-app .ehd-t.on .ehd-tp{box-shadow:none}.ehg-app .ehd-go[disabled]{color:var(--t2);background:var(--fill)}',
      '.ehg-app .ehd-stage{border-color:var(--line);background:radial-gradient(120% 120% at 18% 30%,rgba(168,85,247,.28),transparent 55%),radial-gradient(90% 120% at 95% 100%,rgba(var(--p-rgb),.2),transparent 60%),var(--s2)}',
      ':root[data-theme=light] .ehg-app .ehd-stage:before{display:none}:root[data-theme=light] .ehg-app .ehg-bal b,:root[data-theme=light] .ehg-app .ehg-timer,:root[data-theme=light] .ehg-app .ehg-co,:root[data-theme=light] .ehg-app .ehg-lvl b,:root[data-theme=light] .ehg-app .ehg-g i,:root[data-theme=light] .ehg-app .ehd-chip.lk,:root[data-theme=light] .ehg-app .ehd-bal,:root[data-theme=light] .ehg-app .ehd-t.lock .ehd-tp{color:#b45309}',
      ':root[data-theme=light] .ehg-app .ehd-chip.ow{color:#15803d}:root[data-theme=light] .ehg-app .ehd-chip.on{color:#be185d}:root[data-theme=light] .ehg-app .ehg-err{color:#b91c1c}',
      '@media (prefers-reduced-motion:reduce){.ehg-ov,.ehg-sh{transition:none}}'
    ].join('');
    document.head.appendChild(st);
  }

  // ---------- the animation layer ----------
  var layer = null, queue = [], playing = false, curCancel = null;
  // the × on the animation: stop the one playing and skip everything still waiting (cards that follow still show)
  function stopAll() {
    var waiting = queue.splice(0);
    waiting.forEach(function (j) { try { j.done(); } catch (e) {} });
    if (curCancel) curCancel();
  }
  function ensureLayer() {
    css();
    if (layer && layer.isConnected) return layer;
    layer = document.createElement('div'); layer.id = 'eh-gift-layer'; layer.setAttribute('aria-hidden', 'true');
    var stop = document.createElement('button'); stop.id = 'eh-gift-stop'; stop.type = 'button'; stop.setAttribute('aria-label', 'Close the gift animation'); stop.textContent = '×';
    stop.onclick = function (e) { e.preventDefault(); e.stopPropagation(); stopAll(); };
    layer.appendChild(stop);
    (document.body || document.documentElement).appendChild(layer);
    return layer;
  }
  function play(giftOrId, opts) {
    opts = opts || {};
    return (typeof giftOrId === 'object' || CAT ? Promise.resolve() : load()).then(function () {
      var g = typeof giftOrId === 'object' ? giftOrId : get(giftOrId);
      if (!g) return;
      // this gift is downloaded first (and the page has had its 3 seconds), then it joins the queue
      return Promise.all([prepare(g), settle()]).then(function (r) {
        return new Promise(function (resolve) { queue.push({ g: g, src: r[0], opts: opts, done: resolve }); pump(); });
      });
    }).catch(function () {});
  }
  function pump() {
    if (playing || !queue.length) return;
    playing = true;
    var job = queue.shift();
    runOne(job.g, job.opts, function () { playing = false; try { job.done(); } catch (e) {} setTimeout(pump, 150); }, job.src);
  }
  function caption(g, opts) {
    var cap = document.getElementById('eh-gift-cap');
    if (!cap) { cap = document.createElement('div'); cap.id = 'eh-gift-cap'; layer.appendChild(cap); }
    layer.style.setProperty('--at', g.anim ? String(+g.top || 0) : '0.3');   // where the gift starts (no animation: the picture pops in the middle); the caption and the × use it
    if (!opts.caption) { cap.style.display = 'none'; return; }
    cap.style.display = 'flex';
    cap.innerHTML = '<img src="' + esc(g.thumb) + '" alt=""><b></b>' + ((opts.count || 1) > 1 ? '<span class="x">×' + (opts.count | 0) + '</span>' : '');
    cap.querySelector('b').textContent = opts.caption + (opts.sub ? ' ' + opts.sub : '');   // always ONE line
    requestAnimationFrame(function () { cap.classList.add('show'); });
  }
  // ---------- side-by-side compositor (WebGL) ----------
  // Every gift mp4 holds two pictures next to each other: the gift on the left, a black/white transparency mask on the
  // right. This shader takes the colour from the left half and the transparency from the right half, so only the gift is
  // drawn over the page (premultiplied alpha). The canvas lets every tap through.
  var sbs = (function () {
    var cv = null, gl = null, failed = false, uTx = null, texW = 0, texH = 0;
    var VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*0.5+0.5,0.5-p.y*0.5);gl_Position=vec4(p,0.0,1.0);}';
    var FS = 'precision mediump float;varying vec2 uv;uniform sampler2D t;uniform vec2 tx;' +
      'void main(){float x=clamp(uv.x*0.5,tx.x*0.5,0.5-tx.x*0.5);' +
      'vec3 rgb=texture2D(t,vec2(x,uv.y)).rgb;float a=texture2D(t,vec2(x+0.5,uv.y)).r;' +
      'gl_FragColor=vec4(rgb*a,a);}';
    function sh(type, src) { var x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('shader'); return x; }
    function init() {
      if (gl) return true; if (failed) return false;
      try {
        cv = document.createElement('canvas'); cv.className = 'eh-gift-canvas';
        var o = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
        gl = cv.getContext('webgl', o) || cv.getContext('experimental-webgl', o);
        if (!gl) throw new Error('no webgl');
        var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(pr);
        var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.uniform1i(gl.getUniformLocation(pr, 't'), 0); uTx = gl.getUniformLocation(pr, 'tx');
        cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); gl = null; failed = true; texW = texH = 0; });
        return true;
      } catch (e) { gl = null; failed = true; return false; }
    }
    function fit() {
      var dpr = Math.min(1.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(window.innerWidth * dpr)), h = Math.max(1, Math.round(window.innerHeight * dpr));
      var k = Math.min(1, 1280 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);   // never a giant canvas: less work per frame, no lag
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    }
    function clear() { if (!gl) return; gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    function draw(v) {
      if (!gl || !v || v.readyState < 2 || !v.videoWidth) return;
      // the texture is allocated once per video size; after that only its pixels are replaced (much lighter on phones)
      if (texW !== v.videoWidth || texH !== v.videoHeight) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); texW = v.videoWidth; texH = v.videoHeight; }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, v);
      var W = cv.width, H = cv.height, ar = (v.videoWidth / 2) / v.videoHeight, w = W, h = Math.round(W / ar);
      if (h > H) { h = H; w = Math.round(H * ar); }
      clear();
      gl.viewport(Math.round((W - w) / 2), 0, w, h);   // contained, centred, standing on the bottom edge (like TikTok)
      gl.uniform2f(uTx, 1 / v.videoWidth, 1 / v.videoHeight);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return { init: init, canvas: function () { return cv; }, fit: fit, draw: draw, clear: clear, ok: function () { return !!gl; } };
  })();

  // Sound (app only; the site is always silent): the gift VIDEO is always muted — a video playing with its sound turned the whole
  // screen black on Android — and the sound comes from its own small audio file (the catalog's `sound`), started with the video.
  // The one audio element is "unlocked" by the person's first tap, so later gifts may play their sound without a tap.
  // Gift sound is OFF everywhere (site and app): the separate sound file made gifts lag. The video stays muted as before.
  var WITH_SOUND = true;
  var snd = null;
  function sndEl() {
    if (snd || !WITH_SOUND) return snd;
    try { snd = new Audio(); snd.preload = 'auto'; } catch (e) { snd = null; }
    return snd;
  }
  if (WITH_SOUND) {
    var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    // iPhone only lets a page play sound from a full tap (the finger lifted: touchend / click), so those count too; the listeners
    // stay until it has really worked once
    var UNLOCK_ON = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown'];
    var unlock = function () {
      var a = sndEl(); if (!a) return;
      if (a.__ok || !a.paused) { a.__ok = true; UNLOCK_ON.forEach(function (t) { document.removeEventListener(t, unlock, true); }); return; }   // already allowed (a gift sound is playing): never cut it
      try {
        if (!a.src || a.src.indexOf('data:') !== 0) a.src = SILENT;
        var p = a.play();
        if (p && p.then) p.then(function () { a.__ok = true; a.pause(); UNLOCK_ON.forEach(function (t) { document.removeEventListener(t, unlock, true); }); }, function () {});
      } catch (e) {}
    };
    UNLOCK_ON.forEach(function (t) { document.addEventListener(t, unlock, true); });
  }
  function soundStart(g) {
    if (!WITH_SOUND || !g) return;
    var a = sndEl(); if (!a) return;
    try {
      var soundUrl = g.sound || '/sounds/success.mp3';
      var u = (soundCache[soundUrl]) || soundUrl;
      if (a.src !== u) a.src = u;
      a.currentTime = 0; a.muted = false;
      var p = a.play(); if (p && p.then) p.then(function () { a.__ok = true; }, function () {});
    } catch (e) {}
  }
  function soundStop() { try { if (snd && !snd.paused) snd.pause(); } catch (e) {} }
  var soundCache = {};   // sound file -> its downloaded copy (blob address), so it starts with the first frame
  function makeVideo(src) {
    var v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    ['muted', 'playsinline', 'webkit-playsinline'].forEach(function (a) { v.setAttribute(a, ''); });
    v.src = src;
    return v;
  }

  function runOne(g, opts, done, src) {
    ensureLayer(); layer.style.display = 'block'; caption(g, opts);
    var count = Math.max(1, Math.min(MAX_REPLAY, opts.count || 1)), n = 0, node = null, loopTok = 0, timer = null, over = false;
    curCancel = function () { if (over) return; n = count; clearTimeout(timer); next(); };   // the × button
    function cleanup() {
      loopTok++; soundStop();
      try { if (node) { if (node.tagName === 'VIDEO') { try { node.pause(); } catch (e) {} node.removeAttribute('src'); try { node.load(); } catch (e) {} } node.remove(); } } catch (e) {}
      node = null;
    }
    function finish() {
      if (over) return; over = true; curCancel = null;
      cleanup();
      try { sbs.clear(); var c = sbs.canvas(); if (c && c.parentNode) c.remove(); } catch (e) {}
      var cap = document.getElementById('eh-gift-cap'); if (cap) cap.classList.remove('show');
      setTimeout(function () { if (!playing && cap) cap.style.display = 'none'; }, 320);   // only when nothing new started meanwhile
      if (!queue.length) layer.style.display = 'none';
      setTimeout(repairLogos, 400);
      done();
    }
    function next() { if (over) return; clearTimeout(timer); cleanup(); (n < count) ? once() : finish(); }
    function still() {   // no animation file (or no WebGL): the gift picture pops
      node = document.createElement('img'); node.className = 'eh-gift-still'; node.src = g.thumb; layer.appendChild(node);
      timer = setTimeout(next, 2500);
    }
    function once() {
      n++;
      if (!g.anim) return still();
      var v = makeVideo(src || g.anim), useGl = g.layout === 'sbs' && sbs.init();
      node = v;
      timer = setTimeout(next, 16000);   // a stalled video never holds up the queue
      var end = function () { next(); };
      v.addEventListener('ended', end, { once: true });
      v.addEventListener('error', function () { clearTimeout(timer); if (over) return; if (useGl) { cleanup(); still(); } else end(); }, { once: true });
      if (useGl) {
        // the source video stays tiny and invisible; the canvas shows the gift
        v.className = 'eh-gift-src';
        var cv = sbs.canvas(); if (cv.parentNode !== layer) layer.insertBefore(cv, layer.firstChild);
        sbs.fit(); sbs.clear();
        var mine = ++loopTok, lastT = -1, lastN = -1, byCount = typeof v.getVideoPlaybackQuality === 'function';
        var frame;
        if (typeof v.requestVideoFrameCallback === 'function') {
          // the browser calls this once for every new frame of the video, in step with the screen: smooth, and no wasted work
          frame = function () { if (mine !== loopTok) return; try { sbs.draw(v); } catch (e) {} v.requestVideoFrameCallback(frame); };
          v.requestVideoFrameCallback(frame);
          v.addEventListener('playing', function () { soundStart(g); }, { once: true });
        } else {
          frame = function () {
            if (mine !== loopTok) return;
            var t = v.currentTime, fresh = t !== lastT;
            if (byCount) { var k = v.getVideoPlaybackQuality().totalVideoFrames; if (k !== lastN) { lastN = k; fresh = true; } else if (Math.abs(t - lastT) > 0.15) byCount = false; else fresh = false; }
            if (fresh) { lastT = t; try { sbs.draw(v); } catch (e) {} }
            requestAnimationFrame(frame);
          };
          v.addEventListener('playing', function () { requestAnimationFrame(frame); soundStart(g); }, { once: true });
        }
      } else {
        // no WebGL: show only the gift half, black made see-through (good enough on the rare phone without WebGL)
        v.className = 'eh-gift-plain';
        v.addEventListener('playing', function () { soundStart(g); }, { once: true });
      }
      layer.appendChild(v);
      var p = v.play(); if (p && p.catch) p.catch(function () { clearTimeout(timer); if (over) return; cleanup(); still(); });
    }
    once();
  }

  // ---------- sheets ----------
  function sheet(html, opts) {
    css(); opts = opts || {};
    // The app: the app's own sheet (its colours, handle, corners, theme and swipe-down), the gift content inside it.
    // Whatever opens FROM a gift sheet (a badge's details, Buy coins, a confirm, a toast) shows on top of it.
    if (window.EH && EH.sheet && document.getElementById('app')) {
      var done = false, api = EH.sheet({ html: html, onClose: function () { if (done) return; done = true; document.removeEventListener('keydown', akey); if (opts.onClose) opts.onClose(); } });
      api.sheet.classList.add('ehg-app');
      function akey(e) { if (e.key === 'Escape') api.close(); }
      document.addEventListener('keydown', akey);
      var ax = api.el.querySelector('.ehg-x'); if (ax) { ax.onclick = api.close; if (EH.ic) ax.innerHTML = EH.ic('x'); }
      return { el: api.el, close: api.close };
    }
    var ov = document.createElement('div'); ov.className = 'ehg-ov' + (opts.mid ? ' mid' : '');
    ov.innerHTML = '<div class="ehg-sh" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(ov);   // the site (see A.openM)
    requestAnimationFrame(function () { ov.classList.add('on'); });
    var closed = false;
    function close() { if (closed) return; closed = true; ov.classList.remove('on'); setTimeout(function () { ov.remove(); }, 220); document.removeEventListener('keydown', key); if (opts.onClose) opts.onClose(); }
    function key(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', key);
    ov.addEventListener('click', function (e) { if (e.target === ov && !opts.sticky) close(); });
    var x = ov.querySelector('.ehg-x'); if (x) x.onclick = close;
    return { el: ov.querySelector('.ehg-sh'), close: close };
  }

  // ---------- share sheet (the invite link): the link with Copy, then WhatsApp, X, Telegram, Facebook and More ----------
  var SHI = {
    wa: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z"/></svg>',
    tg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M21.9 4.6 18.8 19.3c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.2.2-.4.4-.9.4l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L7.1 13.2 2.5 11.8c-1-.3-1-1 .2-1.5l18-6.9c.8-.3 1.5.2 1.2 1.2z"/></svg>',
    fb: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.3v3.2h2.8V22h3.4z"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="#fff"/><circle cx="12" cy="12" r="2" fill="#fff"/><circle cx="19" cy="12" r="2" fill="#fff"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };
  function copyText(t) {
    return new Promise(function (ok, no) {
      try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(ok, function () { fb(); }); } catch (e) {}
      fb();
      function fb() { try { var a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(a); a.select(); var r = document.execCommand('copy'); a.remove(); r ? ok() : no(); } catch (e) { no(); } }
    });
  }
  function openUrl(u) { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
  function shareLink(url, o) {
    o = o || {}; css();
    var title = o.title || 'Share your invite link', text = o.text || 'Join me on SONIC PRO — create your account with my link:';
    var s = sheet('<div class="ehg-hd"><span style="font-size:22px">🎁</span><b>' + esc(title) + '<small>' + esc(o.sub || 'Friends who sign up with it count as your referrals') + '</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehs-box"><span class="ehs-url">' + esc(url) + '</span><button type="button" class="ehs-cp" data-c aria-label="Copy link">' + SHI.copy + '<span>Copy</span></button></div>' +
      '<div class="ehs-row">' + [['wa', 'WhatsApp'], ['x', 'X'], ['tg', 'Telegram'], ['fb', 'Facebook'], ['more', 'More']].map(function (b) {
        return '<button type="button" class="ehs-b" data-s="' + b[0] + '"><i class="ehs-i ' + b[0] + '">' + SHI[b[0]] + '</i><span>' + b[1] + '</span></button>';
      }).join('') + '</div>');
    var el = s.el, cp = el.querySelector('[data-c]'), cpT = null;
    cp.onclick = function () {
      copyText(url).then(function () {
        cp.classList.add('ok'); cp.innerHTML = SHI.ok + '<span>Copied</span>'; clearTimeout(cpT);
        cpT = setTimeout(function () { if (cp.isConnected) { cp.classList.remove('ok'); cp.innerHTML = SHI.copy + '<span>Copy</span>'; } }, 1800);
      }, function () { toast('Could not copy — hold the link to copy it', 'er'); });
    };
    var u = encodeURIComponent(url), t = encodeURIComponent(text);
    var go = {
      wa: function () { openUrl('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url)); },
      x: function () { openUrl('https://twitter.com/intent/tweet?text=' + t + '&url=' + u); },
      tg: function () { openUrl('https://t.me/share/url?url=' + u + '&text=' + t); },
      fb: function () { openUrl('https://www.facebook.com/sharer/sharer.php?u=' + u); },
      more: function () {
        if (navigator.share) return navigator.share({ title: 'SONIC PRO', text: text, url: url }).catch(function () {});
        copyText(url).then(function () { toast('Link copied — paste it anywhere', 'ok'); }, function () {});
      }
    };
    [].forEach.call(el.querySelectorAll('[data-s]'), function (b) { b.onclick = function () { go[b.getAttribute('data-s')](); }; });
    return s;
  }

  // ---------- gift panel ----------
  function openPanel(o) {
    o = o || {};
    if (!token()) { toast('Sign in to send gifts', 'er'); signIn(); return; }
    var mine = me(), ctx = o.context || 'direct', needTo = ctx !== 'announcement' && !o.to;
    load().then(function (list) {
      if (!list || !list.length) return toast('Gifts are not available right now', 'er');
      var sel = list[0], count = 1, picked = '';
      var s = sheet(
        '<div class="ehg-hd"><span style="font-size:24px">🎁</span><b>Send a gift<small>' + (o.to ? 'to @' + esc(o.to) : ctx === 'announcement' ? 'to the admin who posted this' : 'pick who it\'s for') + '</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
        (needTo ? '<div class="ehg-tow"><input class="ehg-to" placeholder="Search a name or @username" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="search"><div class="ehg-sug" hidden></div></div>' : '') +
        '<div class="ehg-grid">' + list.map(function (g) { return '<button class="ehg-g" data-id="' + esc(g.id) + '"><img src="' + esc(g.thumb) + '" alt="" loading="lazy"><span>' + esc(g.name) + '</span><i><span class="ehc"></span> ' + fmt(g.price) + '</i></button>'; }).join('') + '</div>' +
        '<div class="ehg-ft"><div class="ehg-bal">Balance<br><b><span class="ehc"></span> <span data-bal>' + fmt(mine && mine.coins) + '</span></b></div>' +
        '<div class="ehg-cnt"><button data-m aria-label="Fewer">−</button><span data-c>1</span><button data-p aria-label="More">+</button></div>' +
        '<button class="ehg-send" data-send>Send</button></div><div class="ehg-err" data-err hidden></div><div class="ehg-note" data-note></div>');
      var el = s.el;
      function paint() {
        [].forEach.call(el.querySelectorAll('.ehg-g'), function (b) { b.classList.toggle('on', b.getAttribute('data-id') === sel.id); });
        var total = sel.price * count, f = FEE * count;
        el.querySelector('[data-c]').textContent = count;
        el.querySelector('[data-send]').innerHTML = 'Send · <span class="ehc"></span> ' + fmt(total);
        el.querySelector('[data-note]').textContent = ctx === 'announcement' ? 'Your gift goes to this post' + (o.postNo ? ' (#' + o.postNo + ')' : '') + ' and counts on its Top gifters board'
          : (o.to ? 'They get ' : 'The receiver gets ') + fmt(total - f) + ' coin' + (total - f === 1 ? '' : 's') + ' · ' + f + ' coin' + (f === 1 ? '' : 's') + ' fee (1 per gift)';
        var bal = (me() || {}).coins, short = typeof bal === 'number' && bal < total;
        if (short) err('Not enough coins — this needs ' + fmt(total) + ', you have ' + fmt(bal) + '.', true); else err('');
      }
      // a message inside the panel (above everything, so it is never hidden behind the panel or shown only after closing)
      function err(msg, needCoins) {
        var box = el.querySelector('[data-err]'); if (!box) return;
        if (!msg) { box.hidden = true; box.innerHTML = ''; return; }
        box.hidden = false;
        box.innerHTML = '<span>' + esc(msg) + '</span>' + (needCoins ? '<button type="button" data-buy>Get coins</button>' : '');
        var bb = box.querySelector('[data-buy]'); if (bb) bb.onclick = function () { s.close(); buyCoins(); };
      }
      [].forEach.call(el.querySelectorAll('.ehg-g'), function (b) { b.onclick = function () { sel = get(b.getAttribute('data-id')) || sel; paint(); }; });
      el.querySelector('[data-m]').onclick = function () { count = Math.max(1, count - 1); paint(); };
      el.querySelector('[data-p]').onclick = function () { count = Math.min(99, count + 1); paint(); };
      var sendBtn = el.querySelector('[data-send]');
      sendBtn.onclick = function () {
        var to = o.to || picked || (el.querySelector('.ehg-to') ? el.querySelector('.ehg-to').value.trim().replace(/^@/, '') : '');
        if (needTo && !to) { err('Type who the gift is for'); var ti = el.querySelector('.ehg-to'); if (ti) ti.focus(); return; }
        sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
        api('/api/gifts/give', { method: 'POST', body: { giftId: sel.id, count: count, context: ctx, to: to || undefined, postId: o.postId || undefined } }).then(function (d) {
          if (!d || !d.success) {
            sendBtn.disabled = false; paint();
            if (d && typeof d.balance === 'number') setBalance(d.balance);
            return err((d && d.error) || 'Gift failed — try again', !!(d && d.need));
          }
          setBalance(d.balance);
          markPlayed(d.event.id);
          s.close();
          play(sel, { count: count, caption: 'You sent ' + sel.name + ' to ' + toWhom(d.event) });
          toast('🎁 ' + sel.name + (count > 1 ? ' ×' + count : '') + ' sent to ' + toWhom(d.event), 'ok');
          if (o.onSent) try { o.onSent(d.event, d.balance); } catch (e) {}
        });
      };
      paint();
      var inp = el.querySelector('.ehg-to'); if (inp) { setTimeout(function () { inp.focus(); }, 250); people(inp, el.querySelector('.ehg-sug'), function (u) { picked = u ? u.username : ''; }); }
    });
  }

  // Suggestions under the "To" box: type part of a name or a username (with or without @) and the matching accounts show
  // with their profile picture, so two people with the same name can be told apart. Tap one to choose it.
  function people(inp, box, onPick) {
    if (!inp || !box) return;
    var t = null, seq = 0, rows = [], mine = me(), myName = mine && mine.username ? String(mine.username).toLowerCase() : '';
    function hide() { box.hidden = true; box.innerHTML = ''; rows = []; }
    function pick(u) {
      inp.value = '@' + u.username; onPick(u); hide();
      var w = inp.parentNode; var c = w.querySelector('.ehg-chosen'); if (c) c.remove();
      w.insertAdjacentHTML('beforeend', '<div class="ehg-chosen"><img src="' + esc(u.photo || ('/api/avatar/' + u._id)) + '" alt=""' + NOPIC + '><span><b>' + esc(u.name || u.username) + '</b><small>@' + esc(u.username) + '</small></span><button type="button" aria-label="Change">×</button></div>');
      inp.style.display = 'none';
      w.querySelector('.ehg-chosen button').onclick = function () { onPick(null); inp.value = ''; inp.style.display = ''; w.querySelector('.ehg-chosen').remove(); inp.focus(); };
    }
    function search() {
      var q = inp.value.trim().replace(/^@+/, ''), mine2 = ++seq;
      onPick(null);
      if (q.length < 2) { if (inp.value.trim()) { box.hidden = false; box.innerHTML = '<div class="ehg-sn">Type at least 2 letters…</div>'; } else hide(); return; }
      box.hidden = false; if (!rows.length) box.innerHTML = '<div class="ehg-sn">Searching…</div>';
      api('/api/users/search?q=' + encodeURIComponent(q)).then(function (d) {
        if (mine2 !== seq) return;   // a newer search is on its way
        var ql = q.toLowerCase();
        rows = ((d && d.success && d.users) || []).filter(function (u) { return u && u.username && String(u.username).toLowerCase() !== myName && u.username !== 'KINGHENZ_AI'; })
          .map(function (u) { u.name = [u.firstName, u.lastName].filter(Boolean).join(' '); return u; })
          .sort(function (a, b) {   // usernames that start with what was typed first, then names that start with it, then the rest
            var sa = String(a.username).toLowerCase().indexOf(ql) === 0 ? 0 : String(a.name).toLowerCase().indexOf(ql) === 0 ? 1 : 2;
            var sb = String(b.username).toLowerCase().indexOf(ql) === 0 ? 0 : String(b.name).toLowerCase().indexOf(ql) === 0 ? 1 : 2;
            return sa - sb;
          }).slice(0, 6);
        if (!rows.length) { box.innerHTML = '<div class="ehg-sn">Nobody found for “' + esc(q) + '”</div>'; return; }
        box.innerHTML = rows.map(function (u, i) {
          return '<button type="button" class="ehg-su" data-i="' + i + '"><img src="' + esc(u.photo || ('/api/avatar/' + u._id)) + '" alt="" loading="lazy"' + NOPIC + '><span><b>' + esc(u.name || u.username) + (u.verified ? ' <i class="ehg-vt">✓</i>' : '') + '</b><small>@' + esc(u.username) + '</small></span></button>';
        }).join('');
        [].forEach.call(box.querySelectorAll('.ehg-su'), function (b) { b.onclick = function () { pick(rows[+b.getAttribute('data-i')]); }; });
      });
    }
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(search, 220); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && rows.length) { e.preventDefault(); pick(rows[0]); } });
  }

  function toWhom(e) { return e && e.to && e.to.username ? '@' + e.to.username : 'post #' + ((e && e.postNo) || ''); }

  // ---------- "played" memory (so one gift never plays twice on this device) ----------
  function playedSet() { var a = ls('eh_gift_played'); return Array.isArray(a) ? a : []; }
  function markPlayed(id) { if (!id) return; var a = playedSet(); if (a.indexOf(id) < 0) { a.push(id); if (a.length > 600) a = a.slice(-600); ls('eh_gift_played', a); } }
  function wasPlayed(id) { return playedSet().indexOf(id) >= 0; }

  // ---------- the received card ----------
  function cardHtml(e, isSender) {
    var g = get(e.giftId) || { thumb: thumb(e.giftId), name: e.giftName };
    var name = e.giftName + (e.count > 1 ? ' ×' + e.count : '');
    return '<div class="ehg-hd"><b>' + (isSender ? 'Gift sent' : 'You received a gift!') + '</b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehg-card"><img class="big" src="' + esc(g.thumb) + '" alt="">' +
      '<h3>' + esc(name) + '</h3><p>' + (isSender ? 'to ' + (e.to ? '<a class="ehg-un" data-un="' + esc(e.to.username) + '">@' + esc(e.to.username) + '</a>' : '<b>post #' + esc(e.postNo || '') + '</b>')
                                                   : 'from <a class="ehg-un" data-un="' + esc(e.from.username) + '">@' + esc(e.from.username) + '</a>') + '</p>' +
      '<div class="ehg-rows">' +
      '<div><span>Gift worth</span><b><span class="ehc"></span> ' + fmt(e.total) + '</b></div>' +
      (e.to ? '<div><span>Fee (1 coin per gift)</span><b class="er">−' + fmt(e.fee) + '</b></div>' +
              '<div><span>' + (isSender ? 'They received' : 'Added to your balance') + '</span><b class="ok">+' + fmt(e.credited) + '</b></div>'
            : '<div><span>Went to</span><b>Post #' + esc(e.postNo || '') + '</b></div>') +
      '</div><button class="ehg-ok">OK</button></div>';
  }
  function showCard(e, isSender) {
    return new Promise(function (resolve) {
      var s = sheet(cardHtml(e, isSender), { mid: true, onClose: resolve });
      s.el.querySelector('.ehg-ok').onclick = s.close;
      [].forEach.call(s.el.querySelectorAll('[data-un]'), function (a) { a.onclick = function () { var u = a.getAttribute('data-un'); s.close(); setTimeout(function () { openUser(u); }, 60); }; });
    });
  }
  function showEvent(id) {
    return load().then(function () { return api('/api/gifts/event/' + encodeURIComponent(id)); }).then(function (d) {
      if (!d || !d.success) return toast((d && d.error) || 'Could not open this gift', 'er');
      return showCard(d.gift, d.isSender);
    });
  }

  // ---------- the receiver's inbox ----------
  var inboxBusy = false, inboxAgain = false;
  function checkInbox() {
    if (!token()) return Promise.resolve();
    if (inboxBusy) { inboxAgain = true; return Promise.resolve(); }   // asked while one is still playing: look again right after it
    inboxBusy = true;
    // The inbox is read at once and only ITS gifts start downloading; they play once downloaded AND the person has been on
    // the site / app for 3 s. Each is marked seen only when it is about to play (never seen unplayed). The receipt card
    // comes AFTER the animation.
    return api('/api/gifts/inbox').then(function (d) {
      var list = (d && d.success && d.gifts) || [];
      if (!list.length) return;
      return (CAT ? Promise.resolve() : load()).then(function () {
        list.forEach(function (e) { if (!wasPlayed(e.id)) prepare(get(e.giftId)); });   // all of them start downloading now, in order
        var chain = Promise.resolve();
        list.forEach(function (e) {
          chain = chain.then(function () {
            if (wasPlayed(e.id)) { api('/api/gifts/seen', { method: 'POST', body: { kind: 'inbox', ids: [e.id] } }); return; }
            return Promise.all([prepare(get(e.giftId)), settle()]).then(function () {
              markPlayed(e.id);
              api('/api/gifts/seen', { method: 'POST', body: { kind: 'inbox', ids: [e.id] } });
              return play(e.giftId, { count: e.count, caption: '@' + e.from.username + ' sent you ' + e.giftName + ' · +' + fmt(e.credited) + ' 🪙' });
            }).then(function () { return showCard(e, false); });
          });
        });
        return chain.then(function () { try { if (window.EH && EH.refreshUser) EH.refreshUser(); } catch (x) {} });
      });
    }).catch(function () {}).then(function () { inboxBusy = false; if (inboxAgain) { inboxAgain = false; setTimeout(checkInbox, 300); } });
  }

  // ---------- announcement queue ----------
  var annBusy = false;
  function devSeen() { var a = ls('eh_gift_annseen'); return Array.isArray(a) ? a : []; }
  function addDevSeen(id) { var a = devSeen(); if (a.indexOf(id) < 0) { a.push(id); if (a.length > 600) a = a.slice(-600); ls('eh_gift_annseen', a); } }
  function playAnnQueue(isActive) {
    if (annBusy) return Promise.resolve();
    annBusy = true;
    var signed = !!token(), active = typeof isActive === 'function' ? isActive : function () { return true; };
    return load().then(function () { return active() ? api('/api/gifts/ann-queue') : null; }).then(function (d) {
      var list = ((d && d.success && d.gifts) || []).filter(function (e) {
        if (wasPlayed(e.id)) return false;
        if (!signed && devSeen().indexOf(e.id) >= 0) return false;   // visitors: once per device
        return true;
      });
      list.forEach(function (e) { prepare(get(e.giftId)); });   // only the gifts that are going to play, downloaded first
      var chain = Promise.resolve();
      list.forEach(function (e) {
        chain = chain.then(function () { return prepare(get(e.giftId)); }).then(function () {
          if (!active()) return;
          markPlayed(e.id); addDevSeen(e.id);
          if (signed) api('/api/gifts/seen', { method: 'POST', body: { kind: 'ann', ids: [e.id] } });
          return play(e.giftId, { count: e.count, caption: '@' + e.from.username + ' sent ' + e.giftName + ' to ' + toWhom(e) });
        });
      });
      return chain;
    }).catch(function () {}).then(function () { annBusy = false; });
  }

  // While the announcements are open, new gifts from others play as they come (checked every 8 s), like the chat does.
  var liveTok = 0;
  function annLive(isActive, isReady) {
    var mine = ++liveTok, active = typeof isActive === 'function' ? isActive : function () { return true; };
    var ready = typeof isReady === 'function' ? isReady : function () { return true; };
    var opened = Date.now();
    var tick = function () {
      if (mine !== liveTok) return;
      if (!active()) { if (!document.hidden) liveTok++; else setTimeout(tick, 8000); return; }   // left the page: stop (hidden tab: wait)
      playAnnQueue(active).then(function () { if (mine === liveTok) setTimeout(tick, 8000); });
    };
    // the page comes first: the posts must be on screen (isReady), then gifts begin (at least 2 s after opening). Their
    // downloads wait in the line above, one at a time, so they never hold the page up.
    var waitReady = function () {
      if (mine !== liveTok) return;
      if (ready() || Date.now() - opened > 20000) setTimeout(tick, Math.max(600, opened + 2000 - Date.now()));
      else setTimeout(waitReady, 300);
    };
    load().then(waitReady);
  }

  // ---------- leaderboard ----------
  function fetchBoard(kind, offset, limit) {
    var t0 = Date.now();
    return api('/api/gifts/leaderboard?period=' + kind + (offset ? '&offset=' + offset : '') + (limit ? '&limit=' + limit : '')).then(function (d) {
      if (!d || !d.success) return null;
      var skew = new Date(d.now).getTime() - (t0 + Date.now()) / 2;   // server clock minus ours
      d.resetsAtLocal = new Date(d.resetsAt).getTime() - skew;
      return d;
    });
  }
  function rankCell(p) {
    return '<span class="ehg-rk">' + (p.rank <= 3 ? ['', '🥇', '🥈', '🥉'][p.rank] : p.rank) + (p.tie ? '<i class="ehg-tie" title="Same coins as someone else: same place">DRAW</i>' : '') + '</span>';
  }
  // the person's badges on a leaderboard row: blue seal / Premium / admin (the site's or the app's own drawing) and the
  // leaderboard badge for places 1-10 (unless they turned their leaderboard badge off)
  function rowBadges(p, kind) {
    var u = { verified: p.verified, isPremium: p.isPremium, isAdmin: p.isAdmin }, h = '';
    try { if (window.EH && EH.badges) h = EH.badges(u, 14); else if (typeof A !== 'undefined' && A && A._badgesHtml) h = A._badgesHtml(u, 'sm'); } catch (e) {}
    if (p.rank >= 1 && p.rank <= 10 && !p.nb) h += '<span class="ehg-st" title="No.' + p.rank + ' gifter" data-ehr="' + p.rank + '" data-ehs="' + esc(p.username || '') + '" data-ehk="' + 'weekly' + '">' + starHtml(p.rank, 19) + '</span>';
    return h;
  }
  function avatar(p) { return p.photo || (p.userId ? '/api/avatar/' + p.userId : '/img/default_avatar.jpg'); }
  var NOPIC = ' onerror="this.onerror=null;this.src=\'/img/default_avatar.jpg\'"';   // no profile picture: the default one
  function openUser(u) {
    u = String(u || '').replace(/^@+/, ''); if (!u) return;
    try { if (window.EH && EH.go) return EH.go('user/' + u); } catch (e) {}                           // the app
    try { if (typeof A !== 'undefined' && A && A.viewUser) return A.viewUser(u); } catch (e) {}       // the site
  }
  var lbOpen = 0;   // how many leaderboard sheets are open (a badge tapped inside one does not open another)
  function openLeaderboard() {
    var kind = 'weekly';   // only the weekly leaderboard is kept (13 Dec 2026)
    var timer = null; lbOpen++;
    var s = sheet('<div class="ehg-hd"><span style="font-size:22px">🏆</span><b>Gift leaderboard<small>Top gifters by coins sent</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehg-tabs"><button data-k="weekly" class="on" style="flex:1;cursor:default">Weekly ranking</button></div>' +
      '<div class="ehg-timer" data-t>…</div><div class="ehg-list" data-l><div class="ehg-empty">Loading…</div></div>', { onClose: function () { clearInterval(timer); lbOpen = Math.max(0, lbOpen - 1); } });
    var el = s.el;
    function show(k) {
      kind = k; clearInterval(timer);
      [].forEach.call(el.querySelectorAll('[data-k]'), function (b) { b.classList.toggle('on', b.getAttribute('data-k') === k); });
      el.querySelector('[data-l]').innerHTML = '<div class="ehg-empty">Loading…</div>';
      fetchBoard(k).then(function (d) {
        if (kind !== k) return;
        if (!d) { el.querySelector('[data-l]').innerHTML = '<div class="ehg-empty">Could not load the leaderboard</div>'; return; }
        var tick = function () { el.querySelector('[data-t]').textContent = '⏱ Resets in ' + hrs(d.resetsAtLocal - Date.now()); if (d.resetsAtLocal - Date.now() <= 0) { clearInterval(timer); setTimeout(function () { show(kind); }, 1500); } };
        tick(); timer = setInterval(tick, 1000);
        var box = el.querySelector('[data-l]');
        var rows = function (list) {
          return list.map(function (p) {
            return '<div class="ehg-row r' + Math.min(p.rank, 11) + '" data-u="' + esc(p.username) + '">' + rankCell(p) + '<img class="ehg-av" src="' + esc(avatar(p)) + '" alt="" loading="lazy"' + NOPIC + '><span class="ehg-nm"><b class="ehg-nb"><span class="ehg-nt">' + esc(p.name || p.username) + '</span>' + rowBadges(p, k) + '</b><small>@' + esc(p.username) + '</small></span><span class="ehg-co"><span class="ehc"></span> ' + fmt(p.coins) + '</span></div>';
          }).join('');
        };
        var wire = function () { [].forEach.call(box.querySelectorAll('[data-u]'), function (r) { if (r.__ehg) return; r.__ehg = 1; r.style.cursor = 'pointer'; r.onclick = function () { s.close(); openUser(r.getAttribute('data-u')); }; }); };
        // "Show more": the next 50 places (a board can have thousands of people)
        var more = function (shown, total) {
          var old = box.querySelector('.ehg-more'); if (old) old.parentNode.removeChild(old);
          if (shown >= total) return;
          var b = document.createElement('button'); b.className = 'ehg-more'; b.textContent = 'Show more (' + fmt(total - shown) + ' more)';
          b.onclick = function () {
            b.disabled = true; b.textContent = 'Loading…';
            fetchBoard(k, shown, 50).then(function (n) {
              if (kind !== k || !box.isConnected) return;
              if (!n || !n.list) { b.disabled = false; b.textContent = 'Try again'; return; }
              b.insertAdjacentHTML('beforebegin', rows(n.list)); wire();
              more(shown + n.list.length, n.list.length ? (n.total || total) : shown);
            });
          };
          box.appendChild(b);
        };
        box.innerHTML = d.list.length ? rows(d.list) : '<div class="ehg-empty">No gifts yet ' + (k === 'daily' ? 'today' : 'this week') + '.<br>Send one to take No. 1!</div>';
        wire(); more(d.list.length, d.total || d.list.length);
      });
    }
    [].forEach.call(el.querySelectorAll('[data-k]'), function (b) { b.onclick = function () { show(b.getAttribute('data-k')); }; });
    show(kind);
  }

  // how many people are on this week's leaderboard (the red number on the home 🏆)
  function boardCount() { return fetchBoard('weekly').then(function (d) { return d ? (d.total != null ? d.total : (d.list || []).length) : 0; }, function () { return 0; }); }
  // The leaderboard on the HOME page: a 🏆 with a red +N (people on this week's board), this week's top 3 pictures, tap = the full board.
  function homeCard(host) {
    if (!host) return;
    css();
    var paint = function (d) {
      var list = (d && d.list) || [], n = d && d.total != null ? d.total : list.length;
      var avs = list.slice(0, 3).map(function (p, i) { return '<img class="a' + (i + 1) + '" src="' + esc(avatar(p)) + '" alt="" loading="lazy"' + NOPIC + '>'; }).join('');
      host.innerHTML = '<div class="ehg-hc" role="button" tabindex="0" aria-label="Gift leaderboard">' +
        '<span class="ehg-hc-ic">🏆' + (n ? '<i class="ehg-hc-n">+' + fmt(n) + '</i>' : '') + '</span>' +
        '<span class="ehg-hc-t"><b>Gift leaderboard</b><small>' + (n ? fmt(n) + ' gifter' + (n === 1 ? '' : 's') + ' this week · tap to see all' : 'No gifts yet this week · send one to be No. 1') + '</small></span>' +
        (avs ? '<span class="ehg-hc-av">' + avs + '</span>' : '') + '<span class="ehg-hc-go">›</span></div>';
      var c = host.querySelector('.ehg-hc');
      c.onclick = function () { openLeaderboard('weekly'); };
      c.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLeaderboard('weekly'); } };
    };
    paint(null);
    fetchBoard('weekly').then(paint);
    if (!host.__ehgHc) { host.__ehgHc = setInterval(function () { if (!host.isConnected) { clearInterval(host.__ehgHc); host.__ehgHc = null; return; } if (!document.hidden) fetchBoard('weekly').then(paint); }, 60000); }
  }

  // Ranking circles (like the top viewers on a TikTok LIVE): the top 3 gifters of this week, their picture in a gold / silver /
  // bronze ring with the coins they sent under it, then how many people gifted this week. Tapping opens the full leaderboard.
  function rankCircles(host) {
    if (!host) return;
    css();
    var refresh = null;
    function paint(d) {
      var top = ((d && d.list) || []).slice(0, 3), stack = '';
      if (!top.length) stack = '<span class="a a1 e"></span>';
      // drawn back to front: No.3 (smallest, at the back), No.2, then No.1 in front at full size with its coins under it
      for (var i = top.length - 1; i >= 0; i--) {
        var p = top[i];
        stack += '<span class="a a' + (i + 1) + '" title="No.' + (p.rank || i + 1) + ' @' + esc(p.username) + ' · ' + fmt(p.coins) + ' coins"><img src="' + esc(avatar(p)) + '" alt=""' + NOPIC + '>' + (i === 0 ? '<i>' + short(p.coins) + '</i>' : '') + '</span>';
      }
      host.innerHTML = '<button class="ehg-rc" type="button" aria-label="Gift leaderboard"><span class="stk n' + Math.max(1, top.length) + '">' + stack + '</span><span class="n">🏆' + (top.length ? fmt(d.total != null ? d.total : (d.list || []).length) : '') + '</span></button>';
      host.querySelector('.ehg-rc').onclick = function () { openLeaderboard('weekly'); };
    }
    function loadIt() {
      if (!host.isConnected) { clearInterval(refresh); return; }
      fetchBoard('weekly').then(function (d) { if (host.isConnected) paint(d); });
    }
    paint(null); loadIt(); refresh = setInterval(loadIt, 60000);
  }
  function short(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n); }

  // ---------- profile badges ----------
  var _gid = 0;   // every drawing gets its own gradient id: a shared id pointed at a copy in a hidden screen (the app keeps tabs in the background) and the diamond showed as a bare outline
  function diamond() { var id = 'ehgd' + (++_gid); return '<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2e8f0"/><stop offset=".5" stop-color="#94a3b8"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient></defs><path d="M8 4h16l6 8-14 17L2 12z" fill="url(#' + id + ')"/><path d="M2 12h28M8 4l4 8 4-8 4 8 4-8M12 12l4 17 4-17" fill="none" stroke="#64748b" stroke-width="1" stroke-linejoin="round" opacity=".55"/></svg>'; }
  function profileBadges(host, username) {
    if (!host || !username) return;
    css();
    if (host.getAttribute('data-ehg-user') !== username) { host.setAttribute('data-ehg-user', username); host.setAttribute('data-ehg-done', '1'); }   // so the profile picture next to it wears the decoration
    api('/api/gifts/profile/' + encodeURIComponent(username)).then(function (d) {
      if (!host.isConnected) return;
      if (!d || !d.success) {
        host.removeAttribute('data-ehg-done');
        if (!host.__ehgRetry) host.__ehgRetry = setTimeout(function () { host.__ehgRetry = null; fillHosts(host.parentNode || document); }, 5000);
        return;
      }
      var h = '<button type="button" class="ehg-lv" title="Gifter level" aria-label="Gifter level ' + (d.level || 1) + '">' + diamond() + '<span>Lv.' + (d.level || 1) + '<small>Gifter level</small></span></button>';
      var mine = me(), self = host.getAttribute('data-ehg-self') === '1' || !!(mine && mine.username && String(mine.username).toLowerCase() === String(username).toLowerCase());
      if (self) h += '<button type="button" class="ehg-lv ehd-btn" title="Avatar decorations" aria-label="Avatar decorations"><span class="ehd-ic">' + DI.spark + '</span><span>Decor<small>Pick a frame</small></span></button>';
      host.innerHTML = '<div class="ehg-badges">' + h + '</div>';
      frameAvatar(host, d);   // places 1-10 of the daily / weekly board: the numbered badge on the profile picture
      host.querySelector('.ehg-lv').onclick = function () { openLevel(d, username); };
      var db = host.querySelector('.ehd-btn'); if (db) db.onclick = openDecor;
      if (DEC.at) refreshProfileDecor(); else loadDecor();
    });
  }

  // ---------- the leaderboard badge (places 1-10 of the daily / weekly board) ----------
  // A small numbered badge laid over the bottom of the profile picture (it never covers the face) and a coloured badge
  // after the name. Further down the board: no badge (they are on the list only). Anyone can turn theirs off in settings.
  function frameSvg(rank) { return '<img src="/img/lb/o' + rank + '.webp" alt="" decoding="async" draggable="false">'; }
  function frameSmall(rank) { return frameSvg(rank); }
  function starHtml(rank, px) { return '<img src="/img/lb/n' + rank + '.webp" alt="No.' + rank + '" decoding="async" draggable="false"' + (px ? ' style="width:' + px + 'px;height:' + px + 'px"' : '') + '>'; }
  function frameAvatar(host, d) {
    var av = null;
    for (var n = host, i = 0; n && i < 6 && !av; n = n.parentNode, i++) av = n.querySelector ? n.querySelector('.pf-av, .av-wrap') : null;
    if (!av) return;
    var old = av.querySelector('.ehg-frame'); if (old) old.parentNode.removeChild(old);
    var day = 0, week = d.weekly || 0, rank = week;   // weekly only
    av.classList.toggle('ehg-framed', !!rank);
    if (!rank) return;
    var f = document.createElement('span');
    f.className = 'ehg-frame r' + rank;
    f.title = 'No.' + rank + ' gifter ' + (rank === day ? 'today' : 'this week');
    f.setAttribute('data-ehk', rank === day ? 'daily' : 'weekly'); f.setAttribute('data-ehr', rank); f.setAttribute('data-ehs', host.getAttribute('data-ehg-user') || '');
    f.innerHTML = frameSvg(rank);
    av.appendChild(f);
  }

  // ---------- tapping a leaderboard badge: what it means (like the other badges) ----------
  function openRankBadge(rank, username, kind) {
    rank = +rank || 0; if (!rank) return;
    kind = 'weekly';
    var mine = me(), self = !!(mine && username && String(mine.username || '').toLowerCase() === String(username).toLowerCase());
    // the same popup as the verified / Premium / admin badges: the site's (A.showBadgeInfo) or the app's (EH.showBadge)
    var o = { rank: rank, username: username, kind: kind, self: self, inBoard: lbOpen > 0 };
    try { if (typeof A === 'object' && A && typeof A.showBadgeInfo === 'function' && document.getElementById('badgeInfoBody')) return A.showBadgeInfo('rank', o); } catch (e) {}
    try { if (window.EH && typeof EH.showBadge === 'function' && EH.sheet) return EH.showBadge('rank', o); } catch (e) {}
    var when = kind === 'daily' ? 'today' : 'this week', who = self ? 'You are' : username ? '@' + esc(username) + ' is' : 'This person is';
    var s = sheet('<div class="ehg-hd"><span style="font-size:22px">🏆</span><b>Leaderboard badge<small>No.' + rank + ' gifter ' + when + '</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehg-rkb">' + starHtml(rank) + '</div>' +
      '<p class="ehg-lvl">' + who + ' <b>No.' + rank + '</b> on the <b>' + (kind === 'daily' ? 'daily' : 'weekly') + '</b> gift leaderboard.</p>' +
      '<p class="ehg-note" style="margin-top:4px">The top 10 people who sent the most coins in gifts ' + when + ' wear this badge next to their name and on their profile picture. It changes as the ranking moves and goes away when they leave the top 10. Anyone can hide theirs in their privacy settings.</p>' +
      '<button class="ehg-ok" data-lb style="margin-top:12px">🏆 Open the leaderboard</button>', { mid: true });
    s.el.querySelector('[data-lb]').onclick = function () { s.close(); openLeaderboard(kind); };
  }
  // capture phase: a badge (or a profile decoration) inside a tappable row opens its own sheet instead of the row's action
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var st = t.closest('.ehg-st[data-ehr],.ehg-framed>.ehg-frame[data-ehr]');
    if (st && +st.getAttribute('data-ehr')) {
      e.stopPropagation(); e.preventDefault();
      var un = st.getAttribute('data-ehs') || '';
      return openRankBadge(st.getAttribute('data-ehr'), un, st.getAttribute('data-ehk') || 'weekly');
    }
    // a profile page: tapping the decoration around the picture opens the decorations, with that one shown first
    var dc = t.closest('[data-ehp]>.ehd');
    if (dc) {
      e.stopPropagation(); e.preventDefault();
      openDecor(String(dc.parentNode.getAttribute('data-ehd') || '').replace('+', ''));
    }
  }, true);

  // ---------- crown frames on avatars everywhere (chat, comments, lists…) ----------
  // The weekly board is read once a minute (the daily one was removed on 13 Dec 2026); any avatar of someone in a top 10 gets the frame. An avatar is
  // recognised by its picture address (/api/avatar/<id>) or by the username on it (data-u / data-ehu).
  var RANK = { id: {}, un: {}, kd: {}, at: 0 }, rankBusy = false;
  function loadRanks() {
    if (rankBusy) return Promise.resolve(); rankBusy = true;
    return Promise.all([api('/api/gifts/leaderboard?period=weekly&limit=100')]).then(function (r) {
      var id = {}, un = {}, kd = {};
      r.forEach(function (d, i) {
        var top = (d && d.badgePlaces) || 10;
        ((d && d.success && d.list) || []).filter(function (p) { return p.rank >= 1 && p.rank <= top && !p.nb; }).forEach(function (p) {
          if (!id[p.userId] || p.rank < id[p.userId]) id[p.userId] = p.rank;
          var k = String(p.username || '').toLowerCase(); if (k && (!un[k] || p.rank < un[k])) { un[k] = p.rank; kd[k] = 'weekly'; }
        });
      });
      RANK = { id: id, un: un, kd: kd, at: Date.now() };
      decorate(true);
    }).catch(function () {}).then(function () { rankBusy = false; });
  }
  var AVCLS = /(^|\s)(cm-av|msg-av|av|an-av|an-cav|ann-av|typ-av|ad-av|adm-uav|ehg-av|search-av|u-av|n-av|dm-av|sm-av|header-av|pin-av)(\s|$)/;
  function rankOf(el) {
    var u = el.getAttribute('data-ehu') || el.getAttribute('data-u');
    if (u && RANK.un[String(u).toLowerCase()]) return RANK.un[String(u).toLowerCase()];
    var im = el.tagName === 'IMG' ? el : el.querySelector('img[src*="/api/avatar/"]');
    var m = im && /\/api\/avatar\/([a-f0-9]{24})/i.exec(im.getAttribute('src') || '');
    return m && RANK.id[m[1]] || 0;
  }
  var decT = null;
  var DSKIP = '#eh-gift-layer,.ehd-pick,.ehg-rc';   // no decorations: the gift animation, the decoration picker (draws its own), the stacked home trophy
  function isAvBox(el) { return AVCLS.test(String(el.className || '')) || el.hasAttribute('data-ehu') || el.classList.contains('ehg-fr') || el.classList.contains('ehd-on') || el.classList.contains('ehd-w'); }
  // put a round <img> into a same-size box (the decoration needs a box around the picture); the layout does not move
  function wrapImg(img, w, h, margin) {
    var b = document.createElement('span');
    b.className = 'ehd-w';
    b.style.cssText = 'position:relative;display:inline-block;flex:none;vertical-align:middle;width:' + w + 'px;height:' + h + 'px;margin:' + (margin || '0');
    img.parentNode.insertBefore(b, img); b.appendChild(img); img.style.margin = '0';
    return b;
  }
  function decorate(now) {
    if (!now) { clearTimeout(decT); decT = setTimeout(function () { decorate(true); }, 50); return; }
    if (!RANK.at && !DEC.at) return;
    css();
    try { refreshProfileDecor(); } catch (e) {}   // profile pictures first, at their own size (never a small one inside first)
    var cands = document.querySelectorAll('[data-ehu],[data-u],img[src*="/api/avatar/"],.ehg-fr,.ehd-on'), jobs = [], stars = [];
    if (RANK.at) [].forEach.call(document.querySelectorAll('.ehg-st[data-ehs]'), function (el) {   // the star after a name
      var r = RANK.un[String(el.getAttribute('data-ehs')).toLowerCase()] || 0;
      if (r !== +(el.getAttribute('data-ehr') || 0)) stars.push([el, r]);
    });
    // 1) READ only (attributes and sizes): the page is laid out once, not once per picture (that froze long chats on phones)
    [].forEach.call(cands, function (el) {
      var img = null;
      if (el.tagName === 'IMG') {
        var par = el.parentNode; if (!par || par.nodeType !== 1) return;
        if (isAvBox(par)) el = par;
        else {
          if (!DEC.at || el.closest(DSKIP) || !decorOf(el)) return;
          var pw = par.offsetWidth, iw = el.offsetWidth;
          if (pw && Math.abs(pw - iw) <= 4 && Math.abs(par.offsetHeight - pw) <= 4 && pw <= 200) el = par;   // the picture fills a round box of its own: that box wears it
          else img = el;   // a bare round picture (gift search, leaderboard rows…): it gets a box
        }
      } else if (!isAvBox(el)) return;
      var j = { el: el, img: img };
      if (DEC.at && !el.closest(DSKIP) && !el.closest('[data-ehp]') && !(el.parentElement && el.parentElement.closest('[data-ehd]'))) {
        var dk = decorOf(el), curK = img ? '' : (el.getAttribute('data-ehd') || '');
        if (dk || curK) {
          var same = curK && curK.replace('+', '') === dk && el.querySelector(':scope > .ehd');
          if (!same) {
            j.deco = true; j.dk = dk;
            if (dk) { j.w = el.offsetWidth; if (img) { j.h = el.offsetHeight; j.mg = getComputedStyle(el).margin; } }
          }
        }
      }
      if (!img && !el.closest('.pf-av,.av-wrap,.ehg-ov,.ehg-app,.ehg-rc,.ehg-board,#eh-gift-layer')) {   // leaderboard marks: profile pictures have the big one; the gift sheets show places already
        var rank = rankOf(el), cur = +(el.getAttribute('data-ehr') || 0);
        if (rank !== cur) { j.rk = true; j.rank = rank; if (rank) j.rw = j.w != null ? j.w : el.offsetWidth; }
      }
      if (j.deco || j.rk) jobs.push(j);
    });
    // 2) WRITE
    stars.forEach(function (x) {
      var el = x[0], r = x[1];
      el.setAttribute('data-ehr', r);
      el.innerHTML = r ? starHtml(r) : '';
      el.style.display = r ? '' : 'none';
      el.title = r ? 'No.' + r + ' gifter' : '';
    });
    jobs.forEach(function (j) {
      var el = j.el;
      if (j.deco) {
        if (j.img) { if (!j.w || j.w > 200 || Math.abs(j.w - j.h) > 4) return; el = wrapImg(j.img, j.w, j.h, j.mg); }
        if (!j.dk) wearDeco(el, '', false); else if (j.w) wearDeco(el, j.dk, j.w >= 64);   // width 0 = hidden right now: done when it shows
      }
      if (!j.rk) return;
      var old = el.querySelector(':scope > .ehg-frame'); if (old) old.parentNode.removeChild(old);
      el.classList.toggle('ehg-fr', !!j.rank);
      if (!j.rank) { el.removeAttribute('data-ehr'); return; }
      var w = j.rw; if (!w) return;
      el.setAttribute('data-ehr', j.rank);
      var f = document.createElement('span');
      f.className = 'ehg-frame ' + (w >= 64 ? 'big' : 'sm') + ' r' + j.rank;
      f.title = 'No.' + j.rank + ' gifter';
      f.innerHTML = frameSvg(j.rank);
      el.appendChild(f);
    });
  }

  // the gifter level sheet: where this person is now and what the next level still needs (each level has its own cost;
  // coins beyond a level's cost already count towards the next one)
  function openLevel(d, username) {
    var mine = me(), self = !!(mine && mine.username && String(mine.username).toLowerCase() === String(username).toLowerCase());
    var lv = d.level || 1, need = d.need || 0, into = d.into || 0, left = d.left || 0, pct = need ? Math.min(100, Math.round(into / need * 100)) : 100;
    var line = !need ? (self ? 'You reached the top level. 👑' : '@' + esc(username) + ' reached the top level. 👑')
      : self ? 'Spend <b>' + fmt(left) + ' coin' + (left === 1 ? '' : 's') + '</b> on gifts to reach <b>Lv.' + (lv + 1) + '</b>'
             : '@' + esc(username) + ' needs <b>' + fmt(left) + ' coin' + (left === 1 ? '' : 's') + '</b> of gifts to reach <b>Lv.' + (lv + 1) + '</b>';
    var s = sheet('<div class="ehg-hd"><b>Gifter level<small>' + (self ? 'Your progress' : '@' + esc(username)) + '</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehg-lvbig">' + diamond() + '<b>Lv.' + lv + '</b></div>' +
      (need ? '<div class="ehg-bar"><i style="width:' + pct + '%"></i></div><div class="ehg-barl"><span>Lv.' + lv + '</span><span>' + fmt(into) + ' / ' + fmt(need) + '</span><span>Lv.' + (lv + 1) + '</span></div>' : '') +
      '<p class="ehg-lvl">' + line + '</p>' +
      '<p class="ehg-note" style="margin-top:4px">Every coin sent as a gift counts. Each level costs a bit more than the last, and extra coins carry over to the next level.</p>' +
      (self && need ? '<button class="ehg-ok" data-g style="margin-top:12px">🎁 Send a gift</button>' : ''), { mid: true });
    var g = s.el.querySelector('[data-g]'); if (g) g.onclick = function () { s.close(); openPanel({ context: 'direct' }); };
  }

  // one announcement post's gifters (permanent; the top 10). The No.1 wears the "Top gifter" badge on their comments there.
  function openPostGifters(postId) {
    var s = sheet('<div class="ehg-hd"><span style="font-size:22px">🏆</span><b>Top gifters<small>On this post · the No.1 is its Top gifter</small></b><button class="ehg-x" aria-label="Close">×</button></div>' +
      '<div class="ehg-list" data-l><div class="ehg-empty">Loading…</div></div><button class="ehg-ok" data-g style="margin-top:12px">🎁 Send a gift on this post</button>');
    s.el.querySelector('[data-g]').onclick = function () { s.close(); openPanel({ context: 'announcement', postId: postId }); };
    function fill() {
      api('/api/gifts/post/' + encodeURIComponent(postId)).then(function (d) {
        var l = s.el.querySelector('[data-l]'); if (!l) return;
        if (!d || !d.success) { l.innerHTML = '<div class="ehg-empty">Could not load the gifters</div>'; return; }
        l.innerHTML = d.list.length ? d.list.map(function (p) {
          return '<div class="ehg-row r' + Math.min(p.rank, 11) + '" data-u="' + esc(p.username) + '">' + rankCell(p) + '<img class="ehg-av" src="' + esc(avatar(p)) + '" alt="" loading="lazy"' + NOPIC + '>' +
            '<span class="ehg-nm"><b>' + esc(p.name || p.username) + (p.rank === 1 ? ' ' + topBadge() : '') + '</b><small>@' + esc(p.username) + ' · ' + fmt(p.gifts) + ' gift' + (p.gifts === 1 ? '' : 's') + '</small></span><span class="ehg-co"><span class="ehc"></span> ' + fmt(p.coins) + '</span>' +
            '</div>';
        }).join('') : '<div class="ehg-empty">No gifts on this post yet.<br>Send the first one and become its Top gifter!</div>';
        [].forEach.call(l.querySelectorAll('[data-u]'), function (r) { r.style.cursor = 'pointer'; r.onclick = function () { s.close(); openUser(r.getAttribute('data-u')); }; });
      });
    }
    fill();
  }
  // the badge the No.1 gifter of a post shows next to their name on that post's comments
  function topBadge() { css(); return '<span class="ehg-topg" title="Top gifter on this post">🏆 Top gifter</span>'; }

  // ---------- community chat ----------
  function chatHtml(m) {
    var g = m && m.gift; if (!g) return '';
    var t = thumb(g.id), un = function (u) { return '<a class="ehg-un" data-un="' + esc(u) + '">@' + esc(u) + '</a>'; };
    var where = g.kind === 'direct' ? 'Private gift' : g.kind === 'announcement' ? 'Announcement' : 'In the chat';
    return '<div class="ehg-chat"><img src="' + esc(t) + '" alt=""><span>' + un(m.username) + ' sent ' + esc(g.name) + (g.count > 1 ? ' <i>×' + (g.count | 0) + '</i>' : '') +
      ' to ' + (g.to ? un(g.to) : '<b>post #' + esc(g.postNo || '') + '</b>') + '<small>' + where + ' · <span class="ehc"></span> ' + fmt(g.total || 0) + '</small></span></div>';
  }
  // play the gift messages that arrived while the person is on the chat page (never old ones, never twice)
  function chatLive(list, openedAt) {
    if (!list || !list.length) return;
    var mine = me(), myName = mine && mine.username ? String(mine.username).toLowerCase() : '';
    load().then(function () {
      list.forEach(function (m) {
        var g = m && m.gift; if (!g || !g.eventId) return;
        if (g.kind && g.kind !== 'community') return;   // a private / announcement gift: only its line shows in the chat
        if (new Date(m.createdAt).getTime() < openedAt - 2000) return;
        if (wasPlayed(g.eventId)) return;
        markPlayed(g.eventId);
        var toMe = myName && String(g.to).toLowerCase() === myName;
        if (myName && String(m.username).toLowerCase() === myName) return;   // the sender already watched it
        if (toMe) {
          api('/api/gifts/seen', { method: 'POST', body: { kind: 'inbox', ids: [g.eventId] } });
          play(g.id, { count: g.count, caption: '@' + m.username + ' sent you ' + g.name + ' · +' + fmt(g.total - FEE * (g.count || 1)) + ' 🪙' })
            .then(function () { return showEvent(g.eventId); })
            .then(function () { try { if (window.EH && EH.refreshUser) EH.refreshUser(); } catch (x) {} });
        } else {
          play(g.id, { count: g.count, caption: '@' + m.username + ' sent ' + g.name + ' to @' + g.to });
        }
      });
    });
  }


  // ---------- avatar decorations (bought with coins in the profile, worn around the picture everywhere) ----------
  // Each one is a picture in /decor (site/lib/decor.js has the list), animated everywhere: <id>.png is the full one for big
  // pictures (profile, the picker's preview), <id>-a.png a light 96px animated copy (APNG: shows right on every phone; animated WebP got painted white on some) for small ones (chat, lists, search),
  // <id>.webp a still (only for people who turned animations off in their phone). Same file = downloaded and decoded once,
  // however many times it is on the page. The picture is 1.2x the avatar, centred on it (the avatar sits in its middle).
  var DV = 1, BIGOK = {};
  // how big each decoration is drawn compared with the picture: rings start just outside the photo's edge
  // (measured from each animation; the ones made to play over the face keep doing that)
  var DSC = { arbor: 1.38, blades: 1.35, blueberry: 1.45, catears: 1.22, embers: 1.4, energy: 1.5, frycook: 1.4, ghosts: 1.55, glitch: 1.62, gyro: 1.55,
    imagine: 1.42, implant: 1.42, lantern: 1.45, leer: 1.5, poison: 1.7, saw: 1.68, stardust: 1.7, thorns: 1.47, unicorn: 1.4, water: 1.47,
    a_hint_of_clove: 1.2, air: 1.25, angry: 1.3, autumn_crown: 1.3, balance: 1.2, bloodthirsty: 1.25, bloodthirsty_gold: 1.25, butterflies: 1.3, chewbert: 1.2, chillet: 1.25, chromawave: 1.32, chrysanthemums_twilight: 1.5, chun_li: 1.35, confetti_ice: 1.45, dancing_fairies: 1.3, deaths_edge: 1.5, depresso: 1.3, dice_violet: 1.5, dismay: 1.2, donut: 1.25, doodling: 1.3, dusk_and_dawn: 1.45, earth: 1.5, eldritch_ring: 1.47, faces_of_the_moon: 1.32, fairy_sprites: 1.45, fire: 1.2, flaming_sword: 1.5, frag_out: 1.65, fried_egg: 1.25, hood_crimson: 1.25, hood_dark: 1.25, hugh_the_rainbow: 1.3, in_love: 1.25, in_tears: 1.2, ki_energy: 1.35, koi_pond: 1.2, mermaid_serenade: 1.42, midnight_sorceress: 1.3, new_year: 1.3, pancakes: 1.3, sakura_ink: 1.47, selyne: 1.25, snowglobe: 1.25, solar_orbit: 1.55, soul_leaving_body: 1.3, victory_crown: 1.3, winkle: 1.2, yoru_dimensional_drift: 1.35 };
  function dStyle(id) { var k = DSC[id] || 1.2, o = ((k - 1) / 2 * 100).toFixed(1) + '%', w = (k * 100).toFixed(1) + '%'; return 'left:-' + o + ';top:-' + o + ';width:' + w + ';height:' + w; }
  function isDeco(id) { return /^[a-z0-9_]{2,32}$/.test(String(id || '')) && id !== 'none'; }
  var RMOTION = false; try { RMOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function decoHtml(id, big) {
    if (!isDeco(id)) return '';
    return '<img src="/decor/' + id + (RMOTION ? '.webp' : big ? '.png' : '-a.png') + '?v=' + DV + '" alt="" decoding="async" loading="lazy" draggable="false" onerror="this.style.display=\'none\'">';
  }
  // the decoration layer on one avatar box (the box holds the round picture)
  function wearDeco(el, id, big) {
    if (!el) return;
    var want = isDeco(id) ? id + (big ? '+' : '') : '';
    if ((el.getAttribute('data-ehd') || '') === want && (!want || el.querySelector(':scope > .ehd'))) return;   // the picture was redrawn (new photo): put it back
    var old = el.querySelector(':scope > .ehd'); if (old) old.parentNode.removeChild(old);
    if (!want) { el.removeAttribute('data-ehd'); el.classList.remove('ehd-on'); return; }
    el.setAttribute('data-ehd', want); el.classList.add('ehd-on');
    var s = document.createElement('span');
    s.className = 'ehd'; s.style.cssText = dStyle(id);
    if (big && !RMOTION && !BIGOK[id]) {
      s.innerHTML = decoHtml(id, false);
      var hi = new Image(), im = s.firstChild;
      hi.onload = function () { BIGOK[id] = 1; if (im && im.isConnected) im.src = hi.src; };
      hi.src = '/decor/' + id + '.png?v=' + DV;
    } else s.innerHTML = decoHtml(id, big);
    el.insertBefore(s, el.firstChild ? el.firstChild.nextSibling : null);
  }
  var DEC = { u: {}, i: {}, at: 0 }, decBusy = false;
  // the list from last time, so decorations are on the pictures from the first moment (the fresh list is asked for right after)
  try { var _dm = JSON.parse(localStorage.getItem('eh_decmap') || 'null'); if (_dm && _dm.u && _dm.i) DEC = { u: _dm.u, i: _dm.i, v: _dm.v || '', at: Date.now() }; } catch (e) {}
  function loadDecor() {
    if (decBusy) return Promise.resolve(); decBusy = true;
    return api('/api/decor/map' + (DEC.v ? '?v=' + DEC.v : '')).then(function (d) {
      if (!d || !d.success) return;
      if (d.same) { DEC.at = Date.now(); return; }   // nobody changed anything
      DEC = { u: d.u || {}, i: d.i || {}, v: d.v || '', at: Date.now() }; decorate(true); try { refreshProfileDecor(); } catch (e) {}
      try { localStorage.setItem('eh_decmap', JSON.stringify({ u: DEC.u, i: DEC.i, v: DEC.v })); } catch (e) {}   // the next time the app opens, decorations show at once
    }).catch(function () {}).then(function () { decBusy = false; });
  }
  function decorOf(el) {
    var u = el.getAttribute('data-ehu') || el.getAttribute('data-u');
    if (u && DEC.u[String(u).toLowerCase()]) return DEC.u[String(u).toLowerCase()];
    var im = el.tagName === 'IMG' ? el : el.querySelector('img[src*="/api/avatar/"]');
    var m = im && /\/api\/avatar\/([a-f0-9]{24})/i.exec(im.getAttribute('src') || '');
    return (m && DEC.i[m[1]]) || '';
  }
  // profile pictures (.pf-av / .av-wrap with data-ehg-user near it) wear the person's decoration, animated
  function refreshProfileDecor() {
    [].forEach.call(document.querySelectorAll('[data-ehg-user]'), function (h) {
      var un = String(h.getAttribute('data-ehg-user') || '').toLowerCase(), av = null;
      for (var n = h, i = 0; n && i < 6 && !av; n = n.parentNode, i++) av = n.querySelector ? n.querySelector('.pf-av, .av-wrap') : null;
      if (!av) return;
      av.setAttribute('data-ehp', '1');
      wearDeco(av, DEC.u[un] || '', true);
      [].forEach.call(av.querySelectorAll('[data-ehd]'), function (x) { wearDeco(x, '', false); });
    });
  }

  // the picker's icons (drawn, so they look the same on the site and in the app)
  var DI = {
    lock: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9zm3 4a2 2 0 0 1 1 3.7V19h-2v-1.3A2 2 0 0 1 12 14z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.3L20.5 10.5l-6.3 2.2L12 19l-2.2-6.3L3.5 10.5l6.3-2.2zM19 15l.9 2.6 2.6.9-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9z"/></svg>',
    coin: '<span class="ehc"></span>',
  };
  function coins(n) { return n + ' coin' + (n === 1 ? '' : 's'); }
  // the picker: your picture wearing the one you tapped (animated) on top, the collection below
  function openDecor(first) {
    var mine = me();
    if (!mine || !token()) { toast('Sign in to use decorations', 'er'); return signIn && signIn(); }
    var photo = mine.photo || (mine._id ? '/api/avatar/' + mine._id : '');
    var pic = function () { return photo ? '<img src="' + esc(photo) + '" alt="">' : '<b>' + esc(String(mine.username || '?').charAt(0).toUpperCase()) + '</b>'; };
    var s = sheet('<div class="ehg-hd"><b>Avatar decorations<small>Make your picture stand out everywhere</small></b><button class="ehg-x" aria-label="Close">×</button></div><div class="ehd-pick"><div class="ehd-load">Loading…</div></div>', {});
    var box = s.el.querySelector('.ehd-pick');
    var state = null, sel = typeof first === 'string' && first ? first : null, busy = false, filter = 'all';
    function owned() { return (state.mine && state.mine.owned) || []; }
    function wearing() { return (state.mine && state.mine.wearing) || 'none'; }
    function item(id) { return state.list.filter(function (x) { return x.id === id; })[0]; }
    function paintStage() {
      var st = box.querySelector('.ehd-stage'); if (!st) return;
      var it = item(sel), have = owned().indexOf(sel) >= 0, on = wearing() === sel, chip, btn, dis = false, cls = '';
      if (sel === 'none') { chip = '<span class="ehd-chip">Just your picture</span>'; if (wearing() === 'none') { btn = 'Not wearing one'; dis = true; } else btn = 'Take it off'; }
      else if (on) { chip = '<span class="ehd-chip on">' + DI.check + ' Wearing now</span>'; btn = DI.check + ' Wearing'; dis = true; }
      else if (have) { chip = '<span class="ehd-chip ow">' + DI.check + ' Yours</span>'; btn = DI.spark + ' Wear it'; }
      else { chip = '<span class="ehd-chip lk">' + DI.lock + ' Locked</span>'; btn = DI.lock + ' Unlock · ' + DI.coin + ' ' + it.price; cls = ' buy'; }
      st.innerHTML = '<div class="ehd-stv"><span class="ehd-av ehd-on">' + pic() + (sel !== 'none' ? '<span class="ehd" style="' + dStyle(sel) + '">' + decoHtml(sel, true) + '</span>' : '') + '</span></div>' +
        '<div class="ehd-info"><b>' + esc(sel === 'none' ? 'No decoration' : it.name) + '</b>' + chip + '<button type="button" class="ehd-go' + cls + '"' + (dis || busy ? ' disabled' : '') + '>' + (busy ? 'Please wait…' : btn) + '</button></div>';
      var go = st.querySelector('.ehd-go'); if (go && !dis) go.onclick = function () { act(sel); };
      [].forEach.call(box.querySelectorAll('.ehd-t'), function (t) { t.classList.toggle('sel', t.getAttribute('data-id') === sel); });
    }
    function tile(id, name, lock, on, have, price) {
      var tag = on ? DI.check + ' Wearing' : id === 'none' ? 'Plain' : have ? 'Owned' : DI.coin + ' ' + coins(price);
      return '<button type="button" class="ehd-t' + (on ? ' on' : '') + (lock ? ' lock' : '') + (id === sel ? ' sel' : '') + '" data-id="' + esc(id) + '">' + (lock ? '<span class="ehd-lk">' + DI.lock + '</span>' : '') +
        '<span class="ehd-tv"><span class="ehd-av ehd-on">' + pic() + (id !== 'none' ? '<span class="ehd" style="' + dStyle(id) + '">' + decoHtml(id, false) + '</span>' : '') + '</span></span>' +
        '<span class="ehd-tn">' + esc(name) + '</span><span class="ehd-tp">' + tag + '</span></button>';
    }
    function paint() {
      var own = owned(), w = wearing();
      if (sel && sel !== 'none' && !item(sel)) sel = null;   // a decoration that is no longer in the collection
      if (!sel) sel = w !== 'none' ? w : (state.list[0] && state.list[0].id) || 'none';
      var shown = state.list.filter(function (it) { return filter === 'all' || own.indexOf(it.id) >= 0; });
      var g = tile('none', 'None', false, w === 'none', true, 0) + shown.map(function (it) { var have = own.indexOf(it.id) >= 0; return tile(it.id, it.name, !have, w === it.id, have, it.price); }).join('');
      if (filter === 'mine' && !shown.length) g += '<div class="ehd-empty">You have not unlocked any yet. Tap one in <b>All</b> to unlock it for ' + coins(1) + '.</div>';
      box.innerHTML = '<div class="ehd-stage"></div>' +
        '<div class="ehd-bar"><div class="ehd-tabs"><button type="button" data-f="all"' + (filter === 'all' ? ' class="on"' : '') + '>All<i>' + state.list.length + '</i></button><button type="button" data-f="mine"' + (filter === 'mine' ? ' class="on"' : '') + '>Owned<i>' + own.length + '</i></button></div>' +
        '<span class="ehd-bal" title="Your coins">' + DI.coin + fmt(state.mine ? state.mine.coins : 0) + '</span></div>' +
        '<div class="ehd-grid">' + g + '</div>';
      [].forEach.call(box.querySelectorAll('.ehd-t'), function (b) { b.onclick = function () { sel = b.getAttribute('data-id'); paintStage(); }; });
      [].forEach.call(box.querySelectorAll('.ehd-tabs button'), function (b) { b.onclick = function () { filter = b.getAttribute('data-f'); paint(); }; });
      paintStage();
    }
    function done(id) {
      state.mine.wearing = id; paint();
      var un = String(mine.username || '').toLowerCase();
      if (un) { if (id === 'none') delete DEC.u[un]; else DEC.u[un] = id; }
      if (mine._id) { if (id === 'none') delete DEC.i[mine._id]; else DEC.i[mine._id] = id; }
      [].forEach.call(document.querySelectorAll('[data-ehd]'), function (el) { if (!el.closest('.ehg-ov,.ehg-app')) el.removeAttribute('data-ehd'); });
      decorate(true); refreshProfileDecor();
    }
    function act(id) {
      if (busy) return;
      if (id === 'none' || owned().indexOf(id) >= 0) {
        busy = true; paintStage();
        api('/api/decor/wear', { method: 'POST', body: { id: id } }).then(function (r) {
          busy = false;
          if (!r || !r.success) { paintStage(); return toast((r && r.error) || 'Could not change it', 'er'); }
          done(r.wearing); toast(id === 'none' ? 'Decoration taken off' : 'Decoration on ✓', 'ok');
        });
        return;
      }
      var it = item(id); if (!it) return;
      if ((state.mine.coins || 0) < it.price) { toast('You need ' + coins(it.price) + ' to unlock ' + it.name + '. Buy coins first.', 'er'); return buyCoins(); }
      busy = true; paintStage();
      api('/api/decor/buy', { method: 'POST', body: { id: id } }).then(function (r) {
        busy = false;
        if (!r || !r.success) { paintStage(); toast((r && r.error) || 'Could not unlock it', 'er'); if (r && r.need) buyCoins(); return; }
        if (Array.isArray(r.owned)) state.mine.owned = r.owned; else if (owned().indexOf(id) < 0) state.mine.owned = owned().concat(id);
        if (r.coins != null) { state.mine.coins = r.coins; setBalance(r.coins); }
        done(r.wearing || id); toast(it.name + ' unlocked ✓', 'ok');
      });
    }
    api('/api/decor').then(function (d) {
      if (!d || !d.success) { box.innerHTML = '<div class="ehd-load">Could not load the decorations. Try again.</div>'; return; }
      state = d; if (!state.mine) state.mine = { owned: [], wearing: 'none', coins: 0 };
      if (!Array.isArray(state.mine.owned)) state.mine.owned = [];
      paint();
    });
  }

  window.EHGift = {
    load: load, precache: precache, play: play, get: get, thumb: thumb, fee: fee,
    openPanel: openPanel, checkInbox: checkInbox, playAnnQueue: playAnnQueue, showEvent: showEvent,
    whenReady: whenReady, openLevel: openLevel, openPostGifters: openPostGifters, topBadge: topBadge,
    openLeaderboard: openLeaderboard, rankCircles: rankCircles, homeCard: homeCard, boardCount: boardCount, rankStrip: rankCircles, profileBadges: profileBadges, annLive: annLive, stopAll: stopAll,
    chatHtml: chatHtml, chatLive: chatLive, markPlayed: markPlayed, openDecor: openDecor, decoHtml: decoHtml,
    refreshRanks: function () { return loadRanks(); }, shareLink: shareLink
  };
  // The legacy website still calls KHGift throughout index.html. The app uses
  // EHGift. Export both names to the same instance so neither frontend silently
  // loses the leaderboard, gift panel, profile badges, or gift notifications.
  window.KHGift = window.EHGift;

  // ---------- start: download the gifts once, then look for gifts this account received ----------
  function start() {
    load();
    loadRanks(); loadDecor(); setInterval(function () { if (document.visibilityState === 'visible') loadRanks(); }, 60000);
    // somebody changed their decoration: everyone sees it within ~15 s, no refresh (a tiny 'nothing changed' answer otherwise)
    setInterval(function () { if (document.visibilityState === 'visible') loadDecor(); }, 15000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') loadDecor(); });
    checkInbox();   // waits for the 3 s itself
    // signing in or creating an account without the page reloading: look 3 s after that too
    var lastTok = token();
    setInterval(function () { var t = token(); if (t && t !== lastTok) setTimeout(checkInbox, 3000); lastTok = t || ''; }, 1500);
    // every other gift downloads quietly afterwards (so it does not slow down the first one shown)
    setTimeout(function () { try { var run = function () { precache(); }; if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 }); else run(); } catch (e) {} }, 7000);
    // again whenever the page comes back to the front, and every 45 s while it is open (a gift sent to you while you are here)
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkInbox(); });
    // a push alert arrived while the site / app is open: look for new gifts at once (it plays now, no need to close and reopen)
    try {
      if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (ev) {
        var m = ev && ev.data; if (!m || m.type !== 'eh-push') return;
        setTimeout(checkInbox, 600); setTimeout(checkInbox, 4000);   // a second look in case the gift was saved a moment after the alert
      });
    } catch (e) {}
    // back on screen after a while (an iPhone home-screen app is often frozen, not closed, in the background)
    window.addEventListener('pageshow', function () { setTimeout(checkInbox, 800); });
    window.addEventListener('focus', function () { setTimeout(checkInbox, 800); });
    setInterval(function () { if (document.visibilityState === 'visible') checkInbox(); }, 45000);
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });

  // a name in a gift line (chat) or on a receipt opens that profile
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('.ehg-chat [data-un]') : null; if (!a) return;
    e.preventDefault(); e.stopPropagation(); openUser(a.getAttribute('data-un'));
  }, true);

  // A logo that failed to load (a weak or switching connection) is loaded again instead of staying missing until a
  // refresh: when the connection comes back, when the page comes to the front, and after every gift animation.
  function repairLogos() {
    try {
      [].forEach.call(document.querySelectorAll('img[src*="/logo"]'), function (im) {
        if (im.complete && !im.naturalWidth) { var src = im.getAttribute('src').replace(/[?&]r=\d+$/, ''); im.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'r=' + Date.now(); }
      });
    } catch (e) {}
  }
  window.addEventListener('online', function () { setTimeout(repairLogos, 800); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(repairLogos, 500); });
  document.addEventListener('error', function (e) {   // a logo that fails: one quiet retry 2 s later
    var t = e.target; if (!t || t.tagName !== 'IMG' || !/\/logo/.test(t.getAttribute('src') || '') || t._ehRetry) return;
    t._ehRetry = 1; setTimeout(function () { var src = t.getAttribute('src').replace(/[?&]r=\d+$/, ''); t.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'r=' + Date.now(); }, 2000);
  }, true);

  // any <div data-ehg-user="name"> that appears on a page (profiles) gets the gifter level + crowns filled in
  function fillHosts(root) {
    [].forEach.call((root || document).querySelectorAll('[data-ehg-user]:not([data-ehg-done])'), function (h) { h.setAttribute('data-ehg-done', '1'); profileBadges(h, h.getAttribute('data-ehg-user')); });
  }
  try {
    var mo = new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) if (list[i].addedNodes.length) { fillHosts(); if (DEC.at) { try { refreshProfileDecor(); } catch (e) {} } decorate(); break; } });
    var watch = function () { mo.observe(document.body, { childList: true, subtree: true }); fillHosts(); };
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch, { once: true });
  } catch (e) {}
})();
