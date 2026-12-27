/* Deploy Bot screen: number -> pairing code -> online. Same server calls as the site's pairing card. */
(function () {
  var EH = window.EH, $ = EH.$, $$ = EH.$$, ic = EH.ic, esc = EH.esc, GUEST_SPACES = 3;

  var digits = function (v) { return String(v || '').replace(/\D/g, ''); };
  var sess = function () { return EH.ls.json('eh_sess', []); };
  var saveSess = function (l) { EH.ls.set('eh_sess', JSON.stringify(l)); };
  var online = {};   // number -> 'online' | 'offline' | 'pairing'
  var limOpen = {};   // the bots whose limits drop-down is open
  var movies = {};   // number -> { left, limit } movies this bot can still download today

  /* the account's bots, listed from the server (so a bot paired on another phone shows up too) */
  EH.syncBots = function () {
    if (!EH.token) return Promise.resolve();
    return EH.api('/api/my-bots').then(function (r) {
      var d = r.d; if (!r.ok || !d.success) return;
      var mine = {}; (d.bots || []).forEach(function (b) { mine[b.number] = 1; if (b.state) online[b.number] = b.state; if (b.movies || b.vv) movies[b.number] = Object.assign({}, b.movies || {}, { vv: b.vv || null, premium: !!b.premium }); });
      var keep = sess().filter(function (s) { return !s.synced || mine[digits(s.phoneNumber)]; }), have = {}; keep.forEach(function (s) { have[digits(s.phoneNumber)] = 1; });
      Object.keys(mine).forEach(function (n) { if (!have[n]) keep.push({ phoneNumber: n, timestamp: Date.now(), status: 'active', deviceId: EH.devId(), synced: true }); });
      saveSess(keep);
    });
  };
  var statusRequest = null;
  function pollStates() {
    if (statusRequest) return statusRequest;
    var nums = sess().map(function (s) { return digits(s.phoneNumber); }).filter(Boolean).slice(0, 12); if (!nums.length) return Promise.resolve(false);
    statusRequest = EH.api('/api/bots/status', { method: 'POST', body: { numbers: nums, deviceId: EH.devId() }, timeout: 14000 }).then(function (r) {
      if (r.ok && r.d.success) { Object.keys(r.d.bots || {}).forEach(function (n) { var x = r.d.bots[n]; online[n] = typeof x === 'string' ? x : (x && x.state) || (x && x.connected ? 'online' : 'checking'); }); return true; } return false;
    }).catch(function () { return false; }).then(function (v) { statusRequest = null; return v; });
    return statusRequest;
  }
  EH.botSpaces = function () { var u = EH.user, list = sess(); return { total: (u && u.botSpaces) || GUEST_SPACES, used: Math.max(list.length, (u && u.usedSpaces) || 0), list: list }; };

  /* Cloudflare "verify" box (only when the admin switched the check on) */
  var cfScript = null;
  function cfLoad() {
    if (window.turnstile) return Promise.resolve(window.turnstile); if (cfScript) return cfScript;
    return cfScript = new Promise(function (res) { var s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = function () { res(window.turnstile || null); }; s.onerror = function () { cfScript = null; res(null); }; document.head.appendChild(s); });
  }

  /* a number an admin banned from deploying: why (if the admin wrote a reason) and who to contact */
  EH.frozenSheet = function (reason) {
    EH.sheet({ title: 'Number banned by admin', html: '<div style="text-align:center"><div style="font-size:2.2rem;margin:.1rem 0 .4rem">🚫</div><p style="line-height:1.6;margin:0 0 .5rem"><b>Your number has been banned by an admin from deploying this bot.</b> You cannot deploy it again until the ban is removed.</p>' +
      (reason ? '<p style="line-height:1.55;margin:0 0 .6rem;padding:.6rem .7rem;border-radius:12px;background:rgba(248,113,113,.1);color:#fca5a5;text-align:left"><b>Reason:</b> ' + esc(reason) + '</p>' : '') +
      '<p style="color:var(--muted,#8892a6);font-size:.88rem;line-height:1.55;margin:0 0 .8rem">To resolve this, contact the admin on Telegram: <b>@real_emmyhenz</b></p><a class="btn block tap" href="https://t.me/real_emmyhenz" target="_blank" rel="noopener">' + ic('chat') + ' Contact admin</a></div>' });
  };

  /* space-full / buy a space with coins */
  EH.spaceFull = function () {
    var b = EH.botSpaces(), u = EH.user, over = b.used > b.total;
    var s = EH.sheet({ title: over ? 'More bots than spaces' : 'Bot spaces are full', html:
      '<div class="empty" style="padding:6px 0 16px"><div class="ei">' + ic('robot') + '</div><b>' + b.used + ' of ' + b.total + ' spaces in use</b><p>' + (over ? 'Your bots keep working. To pair a new one, delete ' + (b.used - b.total + 1) + ' bot' + (b.used - b.total + 1 === 1 ? '' : 's') + ' you no longer use.' : 'Delete a bot you no longer use, or get more space.') + '</p></div>' +
      (!u ? '<button class="btn block tap" data-login>' + ic('user') + ' Sign in for more spaces</button>' : (!u.isPremium ? '<button class="btn gold block tap" data-premium>' + ic('crown') + ' Upgrade to Premium (6 spaces)</button>' : '')) +
      (u ? '<button class="btn alt block tap" style="margin-top:10px" data-buy>' + ic('wallet') + ' Buy 1 space · 15 coins</button>' : '') +
      '<button class="btn ghost block tap" style="margin-top:6px" data-close>Delete an old bot instead</button>' });
    $$('[data-premium],[data-login]', s.el).forEach(function (e) { e.addEventListener('click', function () { s.close(); }); });
    $('[data-close]', s.el).onclick = s.close;
    var buy = $('[data-buy]', s.el); if (buy) buy.onclick = function () { s.close(); EH.buySpace(); };
  };
  EH.buySpace = function () {
    var have = (EH.user && EH.user.coins) || 0, COST = 15;
    if (have < COST) { EH.shortage(have, COST, 'unlock 1 more bot space'); return; }
    EH.confirm({ title: 'Buy a bot space?', text: 'Buy 1 bot space for ' + COST + ' coins. Balance: ' + have + ' → ' + (have - COST) + ' coins.', ok: 'Yes, buy' }).then(function (y) {
      if (!y) return; EH.api('/api/spaces/buy', { method: 'POST', body: {} }).then(function (r) {
        if (!r.d.success) return EH.toast(r.d.error || 'Failed', 'er'); EH.toast('Bot space unlocked! ' + r.d.coinsLeft + ' coins left.', 'ok'); EH.refreshUser().then(function () { EH.emit('bots'); });
      });
    });
  };
  EH.shortage = function (have, need, action) {
    var short = need - have;
    var s = EH.sheet({ title: 'Not enough coins', html: '<div class="empty" style="padding:4px 0 14px"><div class="ei" style="color:#f5b417">' + ic('wallet') + '</div><b>You need ' + short + ' more coin' + (short > 1 ? 's' : '') + '</b><p>to ' + esc(action) + '. Balance: ' + have + ' / ' + need + ' needed.</p></div>' +
      '<button class="btn block tap" data-coins>' + ic('wallet') + ' Buy coins</button><button class="btn alt block tap" style="margin-top:10px" data-spin>' + ic('gift') + ' Get free coins with Tasks</button>' });
    $('[data-coins]', s.el).onclick = function () { s.close(); EH.openBuyCoins(); }; $('[data-spin]', s.el).onclick = function () { s.close(); EH.go('spin'); };
  };
  EH.serversFull = function () {
    var s = EH.sheet({ title: 'All servers are full', html: '<div class="empty" style="padding:4px 0 14px"><div class="ei">' + ic('server') + '</div><b>Every server is at capacity right now</b><p>A new bot can\'t be added. Report it and the admin will add more space.</p></div><button class="btn block tap" data-rep>' + ic('send') + ' Report this issue</button><div class="note" style="text-align:center" data-msg></div>' });
    $('[data-rep]', s.el).onclick = function (e) { var b = e.currentTarget; b.classList.add('busy'); EH.api('/api/servers-full/report', { method: 'POST', body: {}, auth: false }).then(function (r) { b.classList.remove('busy'); if (r.d.success) { b.disabled = true; $('[data-msg]', s.el).innerHTML = '<b class="okc">Reported to admin ✓</b>'; } else $('[data-msg]', s.el).textContent = r.d.error || 'Could not send the report, please try again later.'; }); };
  };
  EH.dbFull = function () {
    var s = EH.sheet({ title: 'Servers are filling up', html: '<div class="empty" style="padding:4px 0 14px"><div class="ei">' + ic('server') + '</div><b>We could not save a new bot right now</b><p>The storage for new bots is full. Tell the admin and it will be fixed as soon as possible.</p></div><button class="btn block tap" data-rep>' + ic('send') + ' Report to admin</button><div class="note" style="text-align:center" data-msg></div>' });
    $('[data-rep]', s.el).onclick = function (e) { var b = e.currentTarget; b.classList.add('busy'); EH.api('/api/db-full/report', { method: 'POST', body: {} }).then(function (r) { b.classList.remove('busy'); if (r.d.success) { b.disabled = true; $('[data-msg]', s.el).innerHTML = '<b class="okc">Report sent to the admin.</b><br>Please check again in 1 to 2 hours.'; } else $('[data-msg]', s.el).textContent = r.d.error || 'Could not send the report, please try again later.'; }); };
  };

  EH.screen('deploy', { mount: function (scr) {
    var f = EH.frame(scr, { bar: 'push', title: 'Deploy Bot', sub: 'Link your WhatsApp number', icon: 'rocket', ia: '#ff2e93', ib: '#7c2bff' }), body = f.body, alive = true, pairToken = null, cfSite = null, cfId = null, cfTok = null, cfWaiters = [], busy = false, watch = null;
    body.innerHTML =
      '<div class="dp-hero rise"><div class="dp-hl"><div class="svc-logo"><img src="/img/logo/logo.png" alt=""></div><div><h2>Deploy your bot</h2><p>Enter your number, get a pairing code and link it in WhatsApp. Live in about a minute.</p></div></div>' +
        '<div class="dp-st"><div><b data-st="bots"><i class="sk"></i></b><span>Bots paired</span></div><div><b data-st="srv"><i class="sk"></i></b><span>Servers</span></div><div><b data-st="slots"><i class="sk"></i></b><span>Free slots</span></div></div>' +
        '<button class="svc-how tap" data-yt="https://youtube.com/shorts/o5dfnjKEiq8?si=AMXR_eaov5B4hf2s" type="button" style="--g2:var(--p)">' + ic('play') + ' Watch the tutorial</button></div>' +
      EH.adCard() +
      '<form class="card rise" data-form style="--i:1;margin-top:14px" autocomplete="off" novalidate>' +
        '<div style="padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid rgba(255,255,255,.1)"><div class="note" style="text-align:center;margin:0 0 8px">Choose how to link your bot</div><div class="btns"><button type="button" class="btn sm tap" data-pm="code">' + ic('bolt') + ' Pair code</button><button type="button" class="btn sm alt tap" data-pm="qr">' + ic('qr') + ' QR code</button></div></div>' +
        '<label class="fld"><span>Your WhatsApp number</span><div class="inwrap"><span class="pre">' + ic('phone') + '</span><input class="inp big" data-phone type="tel" inputmode="numeric" placeholder="254726476468" autocomplete="off"></div></label>' +
        '<div class="note" style="margin:-6px 4px 14px">Start with the country code, no + and no leading 0. Example for Kenya: <b>254726476468</b>.</div>' +
        '<div data-qalt hidden>' + EH.altchaBox('[data-go-btn]') + '</div>' +
        '<div data-cf style="margin-bottom:14px;display:none;justify-content:center"></div>' +
        '<div class="dp-bar" data-bar hidden><i data-fill></i></div>' +
        '<button class="btn block tap" type="button" data-go-btn>' + ic('bolt') + ' Generate pairing code</button>' +
        '<div class="note" style="text-align:center">By continuing you accept our <a data-terms style="color:var(--p);font-weight:700">Terms</a> and <a data-privacy style="color:var(--p);font-weight:700">Privacy Policy</a>.</div>' +
        '<button type="button" class="bc-link tap" data-cmds>' + ic('code') + ' All bot commands</button>' +
      '</form>' +
      '<div data-result class="hide"></div>' +
      '<div class="sec"><h3>Your bot spaces</h3><span data-spaces></span></div><div class="card" data-slots></div>' +
      '<div class="sec"><h3>My bots</h3></div><div data-bots></div>';
    $('[data-terms]', body).onclick = function () { EH.go('terms'); }; $('[data-cmds]', body).onclick = function () { EH.go('commands'); }; $('[data-privacy]', body).onclick = function () { EH.go('privacy'); }; 

    /* security check + pair token */
    function getToken(n) { n = n || 1; return EH.api('/api/pair-token', { auth: false }).then(function (r) { if (r.d && r.d.success) { pairToken = r.d.token; return; } if (n < 3) return new Promise(function (ok) { setTimeout(ok, n * 800); }).then(function () { return getToken(n + 1); }); }); }
    getToken();
    EH.api('/api/pages/status', { auth: false }).then(function (r) {
      cfSite = r.d && r.d.success ? (r.d.turnstileSiteKey || null) : null; if (!cfSite || !alive) return;
      var box = $('[data-cf]', body); box.style.display = 'flex'; box.innerHTML = '<div class="note">Loading security check…</div>';
      cfLoad().then(function (ts) {
        if (!ts || !alive) return; box.innerHTML = '';
        try { cfId = ts.render(box, { sitekey: cfSite, theme: 'dark', callback: function (t) { cfTok = t; var w = cfWaiters; cfWaiters = []; w.forEach(function (f) { f(t); }); }, 'expired-callback': function () { cfTok = null; }, 'error-callback': function () { cfTok = null; } }); } catch (e) { box.innerHTML = ''; }
      });
    });
    function cfEnsure() {
      if (!cfSite) return Promise.resolve(null); if (cfTok) return Promise.resolve(cfTok);
      return new Promise(function (res) { var t = setTimeout(function () { res(null); }, 12000); cfWaiters.push(function (v) { clearTimeout(t); res(v); }); }).then(function (t) { if (!t) EH.toast('Please tick the verify box first', 'er'); return t; });
    }

    /* my bots list */
    var chip = function (st) { return st === 'online' ? '<span class="chip ok">Online</span>' : st === 'offline' ? '<span class="chip er">Offline</span>' : st === 'gone' ? '<span class="chip er" title="Not linked any more: remove it and pair again">Not linked</span>' : st === 'pairing' ? '<span class="chip warn">Waiting for link</span>' : '<span class="chip">Checking</span>'; };
    function paintBots() {
      if (!alive) return; var b = EH.botSpaces(), list = b.list, dots = '';
      for (var i = 0; i < Math.min(b.total, 10); i++) dots += '<i class="' + (i < b.used ? 'u' : '') + '"></i>';
      $('[data-spaces]', body).innerHTML = b.used + ' of ' + b.total + ' used';
      var sl = ''; for (var k = 0; k < Math.min(Math.max(b.total, b.used), 12); k++) {
        var it = list[k]; sl += it ? '<div class="slot used"><span>' + ic('robot') + '</span><small>…' + esc(digits(it.phoneNumber).slice(-4)) + '</small></div>' : '<button type="button" class="slot free tap" data-free>' + ic('plus') + '<small>Free</small></button>'; }
      if (EH.user) sl += '<button type="button" class="slot buy tap" data-buyslot>' + ic('wallet') + '<small>15 coins</small></button>';
      $('[data-slots]', body).innerHTML = '<div class="slots">' + sl + '</div><div class="note" style="margin:10px 2px 0">' + (EH.user ? (EH.user.isPremium ? 'Premium: 6 bot spaces.' : 'Free: 3 bot spaces. Premium gets 6, or buy more with coins.') : 'Sign in to get more bot spaces.') + '</div>';
      $$('[data-free]', body).forEach(function (x) { x.onclick = function () { var i = $('[data-phone]', body); EH.reveal(i, 'center'); setTimeout(function () { i.focus({ preventScroll: true }); }, 350); }; });
      var bs = $('[data-buyslot]', body); if (bs) bs.onclick = EH.buySpace;
      var box = $('[data-bots]', body);
      if (!list.length) { box.innerHTML = '<div class="empty"><div class="ei">' + ic('robot') + '</div><b>No bots yet</b><p>Pair your first bot above. It will show up here.</p></div>'; return; }
      box.innerHTML = '<div class="grp">' + list.map(function (s) {
        var n = digits(s.phoneNumber), st = online[n];
        return '<div class="row"><div class="ri" style="--a:' + (st === 'online' ? '#34d399' : '#64748b') + ';--b:' + (st === 'online' ? '#059669' : '#334155') + '">' + ic('robot') + '</div><div class="rt"><b>+' + esc(n) + '</b><small>' + (s.synced ? 'On your account' : 'Paired on this phone') + '</small>' + (movies[n] ? (movies[n].premium
            ? '<button class="tap" data-lim="' + esc(n) + '" style="display:inline-flex;margin-top:5px;padding:1px 9px;border:0;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:.06em;color:#3b2a00;background:linear-gradient(135deg,#ffe27a,#f5b417 55%,#d4900b);box-shadow:0 0 0 1px rgba(245,180,23,.5),0 2px 8px rgba(245,180,23,.35)">PRO</button>'
            : '<button class="tap" data-lim="' + esc(n) + '" style="display:inline-flex;margin-top:5px;padding:1px 8px;border:1px solid var(--line, rgba(255,255,255,.14));border-radius:999px;background:transparent;color:var(--t2);font-size:10.5px;font-weight:600">Limits ' + (limOpen[n] ? '▴' : '▾') + '</button>') : '') + '</div>' + chip(st) + '<button class="ibtn tap" data-term="' + esc(n) + '" aria-label="Terminal" title="Terminal" style="margin-left:6px;color:#22d3ee">' + ic('code') + '</button><button class="ibtn tap" data-del="' + esc(s.phoneNumber) + '" aria-label="Delete" style="margin-left:4px;color:#f87171">' + ic('trash') + '</button></div>' +
          (movies[n] ? (function (L) {
            var vv = L.vv ? (L.vv.premium ? 'Unlimited' : L.vv.left + '/' + L.vv.limit + ' left') : '—', mv = L.limit != null ? L.left + '/' + L.limit + ' left' : '—';
            return '<div data-limbox="' + esc(n) + '"' + (limOpen[n] ? '' : ' hidden') + ' style="margin:-2px 12px 10px 58px;padding:10px 12px;border-radius:12px;' + (L.premium ? 'background:linear-gradient(135deg,rgba(245,180,23,.12),rgba(245,180,23,.03));border:1px solid rgba(245,180,23,.45)' : 'background:var(--card2, rgba(255,255,255,.04));border:1px solid var(--line, rgba(255,255,255,.08))') + ';font-size:12.5px;line-height:1.8;color:var(--t2)">' +
              (L.premium ? '<div style="display:flex;align-items:center;gap:7px;margin-bottom:4px;color:var(--t1);font-weight:700">' + EH.badges({ isPremium: true }, 20) + ' Premium bot</div>' : '') +
              '🎬 Movies today: <b style="color:var(--t1)">' + mv + '</b><br>👁️ View-once today: <b style="color:var(--t1)">' + vv + '</b>' + (L.premium ? '' : '<br><span style="font-size:11px">Back every day at 1:00 AM (Kenya time).</span>') + '</div>';
          })(movies[n]) : '');
      }).join('') + '</div>';
      $$('[data-del]', box).forEach(function (bt) { bt.onclick = function () { del(bt.dataset.del); }; });
      $$('[data-term]', box).forEach(function (bt) { bt.onclick = function () { EH.buzz && EH.buzz(6); EH.go('term/' + bt.dataset.term); }; });
      $$('[data-lim]', box).forEach(function (bt) { bt.onclick = function (e) { e.stopPropagation(); var k = bt.dataset.lim, el = $('[data-limbox="' + k + '"]', box); limOpen[k] = !limOpen[k]; if (el) el.hidden = !limOpen[k]; if (!(movies[k] && movies[k].premium)) bt.textContent = 'Limits ' + (limOpen[k] ? '▴' : '▾'); }; });
    }
    function del(phone) {
      EH.confirm({ title: 'Delete this bot?', text: '+' + digits(phone) + ' will be removed from all servers. You can pair it again later.', ok: 'Delete', danger: true }).then(function (y) {
        if (!y) return; EH.toast('Deleting…');
        EH.api('/session/' + phone, { method: 'DELETE', headers: { 'X-Force-Delete': 'true' }, body: { deviceId: EH.devId() }, timeout: 20000 }).then(function (r) {
          var d = r.d || {};
          if (r.ok && d.success) {
            saveSess(sess().filter(function (s) { return digits(s.phoneNumber) !== digits(phone); }));
            paintBots();
            EH.toast(d.serversDeleted && d.serversDeleted.length ? 'Bot deleted ✓' : 'Bot removed from your account', 'ok');
            if (EH.user) EH.refreshUser().then(paintBots);
          } else {
            paintBots();
            EH.toast(d.error || 'The server could not delete this session. It is still listed; please try again.', 'er');
          }
        }).catch(function () { paintBots(); EH.toast('Could not reach the server. The bot was not removed.', 'er'); });
      });
    }

    /* pair code (default) or QR code */
    var pairMode = 'qr';
    function setMode(m) {
      pairMode = m === 'qr' ? 'qr' : 'code';
      $$('[data-pm]', body).forEach(function (b) { b.classList.toggle('alt', b.dataset.pm !== pairMode); });
      $('[data-go-btn]', body).innerHTML = pairMode === 'qr' ? ic('qr') + ' Generate QR code' : ic('bolt') + ' Generate pairing code';
      $('[data-qalt]', body).hidden = pairMode !== 'qr';   // the verification box: QR code only
      var fld = $('[data-phone]', body).closest('.fld'), nt = fld && fld.nextElementSibling;   // a QR code needs no number
      if (fld) fld.style.display = pairMode === 'qr' ? 'none' : ''; if (nt && nt.classList.contains('note')) nt.style.display = pairMode === 'qr' ? 'none' : '';
    }
    $$('[data-pm]', body).forEach(function (b) { b.onclick = function (e) { if (e) e.preventDefault(); setMode(b.dataset.pm); }; });
    // Run the selected flow directly. In QR mode this never reads or validates the phone field.
    $('[data-go-btn]', body).onclick = function (e) {
      if (e) e.preventDefault();
      if (pairMode === 'qr') { pair(''); return; }
      var entered = $('[data-phone]', body).value.trim().replace(/\s+/g, '');
      if (!entered) return EH.toast('Enter your phone number', 'er');
      var normalized = digits(entered);
      if (!/^[1-9][0-9]{7,14}$/.test(normalized)) return EH.toast('Enter digits only, starting with your country code (Kenya: 254726476468).', 'er');
      pair(normalized);
    };
    // Start with QR linking: verification first, then generate the scanner without asking for a number.
    setMode('qr');
    // the QR, refreshed every 3 s (WhatsApp changes it about every 20 s); after 3 minutes it is gone (the server deletes it)
    var qrLoop = null;
    function showQr(d, phone) {
      var box = $('[data-result]', body); box.classList.remove('hide'); clearTimeout(qrLoop); clearInterval(watch);
      var end = Date.now() + Math.min(30000, d.expiresInMs || 30000), stop = false;
      box.innerHTML = '<div class="card dp-code" style="text-align:center"><small>SCAN THIS QR CODE</small><img data-qr alt="QR code" style="display:block;margin:10px auto;width:240px;max-width:100%;background:#fff;border-radius:12px;padding:6px" src="' + esc(d.qr) + '">' +
        '<div class="dp-live" data-live><i class="live off"></i><span data-qn></span></div>' +
        '<div class="btns" style="margin-top:12px"><button class="btn sm alt tap" data-hide>' + ic('x') + ' Close</button></div></div>' +
        '<div class="card" style="margin-top:12px"><div class="dp-steps"><div><i>1</i><span>Open <b>WhatsApp</b> on the phone you want as the bot</span></div><div><i>2</i><span>Tap <b>Menu, Linked devices, Link a device</b></span></div><div><i>3</i><span>Scan the QR code above. No number needed.</span></div></div></div>';
      var img = $('[data-qr]', box), qn = $('[data-qn]', box), live = $('[data-live]', box);
      var end2 = function (html) { stop = true; clearTimeout(qrLoop); img.style.opacity = '.3'; live.innerHTML = html; };
      $('[data-hide]', box).onclick = function () { stop = true; clearTimeout(qrLoop); box.classList.add('hide'); };
      EH.reveal(box, 'center');
      (function tick() { if (stop || !alive) return; var left = Math.max(0, Math.round((end - Date.now()) / 1000)); qn.textContent = left ? 'Expires in ' + left + 's' : 'Checking…'; setTimeout(tick, 1000); })();
      (function poll() {
        qrLoop = setTimeout(function () {
          if (stop || !alive) return;
          EH.api('/request-qr-status?qrToken=' + encodeURIComponent(d.qrToken || ''), { method: 'GET', auth: false, timeout: 12000 }).then(function (r) {
            if (stop) return; var x = r.d || {};
            if (x.frozen) { EH.frozenSheet(x.reason); return end2('<span style="color:#f87171"><b>Your number has been banned by an admin from deploying this bot.</b></span>'); }
            if (x.connected) {
              end2('<i class="live"></i><span class="okc"><b>Linked' + (x.number ? ' +' + esc(x.number) : '') + '!</b> Your bot is coming online. You can now type <b>.menu</b> in DM.</span>'); EH.buzz(20);
              if (x.number) { var list = sess(), y = { phoneNumber: x.number, timestamp: Date.now(), status: 'active', deviceId: EH.devId() }, k = -1; list.forEach(function (s0, j) { if (digits(s0.phoneNumber) === x.number) k = j; }); if (k >= 0) list[k] = y; else list.push(y); saveSess(list); online[x.number] = 'pairing'; paintBots(); if (EH.user) EH.refreshUser().then(paintBots); }
              (function () { var kq = 0, wq = setInterval(function () { if (!alive || ++kq > 30) { clearInterval(wq); return; } pollStates().then(function () { paintBots(); if (x.number && online[x.number] === 'online') clearInterval(wq); }); }, 4000); })(); return;
            }
            if (x.expired || Date.now() > end + 3000) return end2('<span style="color:#f59e0b"><b>QR code expired.</b> Please generate a new one.</span>');
            if (x.qrImage || x.qr) { img.src = x.qrImage || x.qr; end = Date.now() + Math.min(30000, x.expiresInMs || 30000); }
            poll();
          }).catch(function () { poll(); });
        }, 3000);
      })();
    }

    /* pairing */
    var expT = null;
    function showCode(code, phone, life) {
      var box = $('[data-result]', body); box.classList.remove('hide');
      var clean = String(code).replace(/[^A-Za-z0-9]/g, '');
      box.innerHTML = '<div class="card dp-code"><small>YOUR PAIRING CODE</small><div class="code" data-code>' + esc(code) + '</div>' +
        '<div class="btns" style="margin-top:14px"><button class="btn sm tap" data-copy>' + ic('copy') + ' Copy</button><button class="btn sm alt tap" data-hide>' + ic('x') + ' Close</button></div>' +
        '<div class="dp-exp" data-exp></div>' +
        '<div class="dp-live" data-live><i class="live off"></i><span>Waiting for you to link it in WhatsApp…</span></div></div>' +
        '<div class="card" style="margin-top:12px"><div class="dp-steps"><div><i>1</i><span>Open <b>WhatsApp</b> on the phone with <b>+' + esc(digits(phone)) + '</b></span></div><div><i>2</i><span>Tap <b>⋮ Menu → Linked devices → Link a device</b></span></div><div><i>3</i><span>Tap <b>Link with phone number instead</b></span></div><div><i>4</i><span>Type the code above</span></div></div></div>';
      $('[data-copy]', box).onclick = function () { EH.copy(clean, 'Code copied!'); };
      $('[data-hide]', box).onclick = function () { box.classList.add('hide'); clearInterval(watch); clearInterval(expT); };
      /* "Expires in 2:30", counting down; at 0 the code is shown as expired (stops once the bot is linked) */
      clearInterval(expT);
      var end = Date.now() + (life || 150000), expEl = $('[data-exp]', box), codeEl = $('[data-code]', box);
      var tickExp = function () {
        if (!alive || !expEl.isConnected) { clearInterval(expT); return; }
        var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (left <= 0) { clearInterval(expT); codeEl.style.opacity = '.35'; expEl.className = 'dp-exp er'; expEl.innerHTML = '⌛ This code has expired. Tap <b>Generate pairing code</b> for a new one.'; return; }
        expEl.className = 'dp-exp' + (left <= 30 ? ' er' : left <= 60 ? ' wa' : '');
        expEl.innerHTML = '⏱ Expires in <b>' + Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2) + '</b>';
      };
      tickExp(); expT = setInterval(tickExp, 1000);
      EH.reveal(box, 'center');   // in the middle of the screen (it used to scroll too far, under the header and the ad)
      var n = digits(phone), tries = 0; clearInterval(watch);
      watch = setInterval(function () {   /* every 3 s for 5 minutes (also after the timer ends: the moment it links, it shows) */
        if (!alive || ++tries > 100) { clearInterval(watch); return; }
        if (document.hidden) return;
        pollStates().then(function () {
          var st = online[n], live = $('[data-live]', box); if (!live) return;
          if (st === 'online') { live.innerHTML = '<i class="live"></i><span class="okc"><b>✅ Bot connected!</b> You can now type <b>.menu</b> in DM.</span>'; clearInterval(watch); clearInterval(expT); var ex = $('[data-exp]', box); if (ex) ex.remove(); var cd = $('[data-code]', box); if (cd) cd.style.opacity = ''; EH.toast('✅ Bot connected!', 'ok'); EH.buzz(20); }
          paintBots();
        });
      }, 3000);
    }
    function asyncPair(phone) {
      if (busy) return;
      var u = EH.user, b = EH.botSpaces(), btn = $('[data-go-btn]', body), bar = $('[data-bar]', body), fill = $('[data-fill]', body), statusEl = $('[data-deploy-status]', body);
      var activeLocal = sess().filter(function (x) { return x.status === 'active'; }).length;
      if (!u && activeLocal >= GUEST_SPACES) { EH.login('You have used your free spaces. Sign in for more space.'); return; }
      if (u && b.used >= b.total) { EH.spaceFull(); return; }
      busy = true; btn.classList.add('busy'); bar.hidden = false; fill.style.width = '8%';
      if (!statusEl) { statusEl = document.createElement('div'); statusEl.dataset.deployStatus = '1'; statusEl.className = 'note'; statusEl.style.cssText = 'text-align:center;margin:8px 2px 10px;color:var(--t1)'; bar.parentNode.insertBefore(statusEl, bar); }
      var key = 'eh_deploy_job_' + digits(phone), saved = EH.ls.get(key), started = Date.now(), pollTimer = null, jobId = saved || null;
      var progress = function (d) {
        var msg = d && d.message || 'Starting server...';
        if (d && d.step === 'pairing') msg = 'Generating pair code...';
        if (d && d.step === 'waiting_for_connection') msg = 'Waiting for connection...';
        if (d && d.step === 'retrying') msg = 'Server is waking up, retrying...';
        statusEl.textContent = msg;
        var pct = d && d.status === 'ready' ? 100 : Math.min(92, 12 + Math.round((Date.now() - started) / 1100));
        fill.style.width = pct + '%';
      };
      var finish = function () { busy = false; btn.classList.remove('busy'); clearTimeout(pollTimer); fill.style.width = '100%'; setTimeout(function () { bar.hidden = true; fill.style.width = '0'; if (statusEl) statusEl.remove(); }, 650); };
      var friendlyError = function (d) {
        if (d && d.code === 'NO_BOT_SPACE') return EH.spaceFull();
        if (d && d.code === 'FROZEN') return EH.frozenSheet(d.reason);
        if (d && d.errorCode === 'PAIR_EXPIRED') return EH.toast('Pair code expired, tap to get new code', 'er');
        if (d && d.alreadyConnected) return EH.toast('Number already has active bot', 'ok');
        if (d && (d.code === 'SERVERS_FULL' || d.code === 'SLOTS_FULL' || d.errorCode === 'SLOTS_FULL' || d.errorCode === 'SERVERS_FULL')) return EH.serversFull();
        if (d && (d.code === 'SERVERS_UNAVAILABLE' || d.code === 'SERVER_UNAVAILABLE')) return EH.toast('Bot server is currently unavailable. Please try again shortly.', 'er');
        EH.toast('Could not generate a pair code. Please try again.', 'er');
      };
      var handle = function (d) {
        if (!d) return;
        progress(d);
        if (d.status === 'ready' && d.pairingCode) {
          EH.ls.del(key); finish();
          var list = sess(), x = { phoneNumber: phone, timestamp: Date.now(), status: 'active', deviceId: EH.devId() }, i = -1;
          list.forEach(function (v, k) { if (digits(v.phoneNumber) === phone) i = k; });
          if (i >= 0) list[i] = x; else list.push(x); saveSess(list); online[phone] = 'pairing';
          showCode(d.pairingCode, phone, d.expiresInMs); paintBots(); EH.buzz(25); EH.toast('Pairing code ready!', 'ok');
          if (EH.user) EH.refreshUser().then(paintBots);
          $('[data-phone]', body).value = '';
          return;
        }
        if (d.status === 'already_connected' || d.alreadyConnected) { EH.ls.del(key); finish(); paintBots(); EH.toast('Number already has active bot', 'ok'); if (EH.user) EH.refreshUser().then(paintBots); return; }
        if (d.status === 'failed') { EH.ls.del(key); finish(); friendlyError(d); return; }
        pollTimer = setTimeout(poll, 2000);
      };
      var poll = function () {
        if (!alive) return finish();
        if (Date.now() - started > 90000) { finish(); EH.toast('Server is waking up, retrying...', 'warn'); return; }
        if (!jobId) {
          var go = pairToken ? Promise.resolve() : getToken();
          go.then(function () { return cfEnsure(); }).then(function (cf) {
            if (cfSite && !cf) { finish(); return; }
            return EH.api('/deploy', { method: 'POST', timeout: 10000, body: { phoneNumber: phone, deviceId: EH.devId(), username: u ? u.username : null, pairToken: pairToken, cfToken: cf } });
          }).then(function (r) {
            if (!r) return;
            pairToken = null; getToken(); if (cfId != null && window.turnstile) { try { window.turnstile.reset(cfId); } catch (e) {} } cfTok = null;
            var d = r.d || {};
            if (!r.ok && !d.jobId) { finish(); friendlyError(d); return; }
            jobId = d.jobId; EH.ls.set(key, jobId); handle(d);
          }).catch(function () { finish(); EH.toast('Could not reach the server. Please try again.', 'er'); });
          return;
        }
        EH.api('/deploy/status/' + encodeURIComponent(jobId), { timeout: 90000 }).then(function (r) {
          var d = r.d || {};
          if (!r.ok && r.status === 404) { EH.ls.del(key); jobId = null; return poll(); }
          handle(d);
        }).catch(function () { pollTimer = setTimeout(poll, 2000); });
      };
      progress({ message: saved ? 'Resuming deployment...' : 'Starting server...' }); poll();
    }
    function pair(phone, confirmReplace) {
      if (pairMode !== 'qr') return asyncPair(phone);
      if (busy) return; var u = EH.user, b = EH.botSpaces();
      var activeLocal = sess().filter(function (s) { return s.status === 'active'; }).length;
      if (!u && activeLocal >= GUEST_SPACES) { EH.login('You have used your free spaces. Sign in for more space.'); return; }
      if (u && b.used >= b.total) { EH.spaceFull(); return; }
      busy = true; var btn = $('[data-go-btn]', body); btn.classList.add('busy');
      var go = pairToken ? Promise.resolve() : getToken(), alt;
      go.then(function () { return pairMode === 'qr' ? EH.altchaPayload($('[data-qalt]', body)).then(function (p) { alt = p; }) : null; }).then(cfEnsure).then(function (cf) {
        if (pairMode === 'qr' && !alt) { busy = false; btn.classList.remove('busy'); EH.toast('Tick “I’m not a robot” first', 'er'); return null; }
        if (cfSite && !cf) { busy = false; btn.classList.remove('busy'); return null; }
        var bar = $('[data-bar]', body), fill = $('[data-fill]', body); bar.hidden = false; var prog = 0; fill.style.width = '0';
        var iv = setInterval(function () { prog = Math.min(90, prog + Math.random() * 15); fill.style.width = prog + '%'; }, 200);
        return EH.api(pairMode === 'qr' ? '/request-qr' : '/request-pairing', { method: 'POST', timeout: 55000, body: pairMode === 'qr' ? { mode: 'qr', deviceId: EH.devId(), pairToken: pairToken } : { mode: 'code', confirmReplace: confirmReplace ? true : undefined, phoneNumber: phone, deviceId: EH.devId(), username: u ? u.username : null, pairToken: pairToken, cfToken: cf } }).then(function (r) {
          clearInterval(iv); fill.style.width = '100%'; pairToken = null; getToken(); if (cfId != null && window.turnstile) { try { window.turnstile.reset(cfId); } catch (e) {} } cfTok = null;
          setTimeout(function () { bar.hidden = true; fill.style.width = '0'; }, 450);
          var d = r.d || {}; busy = false; btn.classList.remove('busy');
          if (d.success) {
            // the site removed a 0 typed after the country code: the code is for the real number
            var fixedNum = d.number && d.number !== digits(phone); if (fixedNum) phone = d.number;
            if (d.mode !== 'qr') {   // a QR link is added once it is scanned and its number known
              var list = sess(), x = { phoneNumber: phone, timestamp: Date.now(), status: 'active', deviceId: EH.devId() }, i = -1; list.forEach(function (s, k) { if (s.phoneNumber === phone) i = k; });
              if (i >= 0) list[i] = x; else list.push(x); saveSess(list); online[digits(phone)] = 'pairing';
            }
            if (d.mode === 'qr' && (d.qrImage || d.qr)) { d.deviceId = EH.devId(); d.qr = d.qrImage || d.qr; showQr(d, phone); } else showCode(d.pairingCode, phone, d.expiresInMs); paintBots(); EH.buzz(25);
            EH.toast(fixedNum ? 'Number corrected to +' + phone + ' (no 0 after the country code). Pairing code ready!' : (d.mode === 'qr' ? 'QR code ready!' : 'Pairing code ready!') + (d.serverInfo && d.serverInfo.serverUsed ? ' Server: ' + d.serverInfo.serverUsed : ''), 'ok');
            if (EH.user) EH.refreshUser().then(paintBots); $('[data-phone]', body).value = '';
          } else if (d.code === 'NEED_ALTCHA') EH.toast('Please complete the verification check first.', 'er');
          else if (d.code === 'CONFIRM_REPLACE') EH.confirm({ title: 'This bot is already online', text: 'Do you want to delete the old bot and link a new one?', ok: 'Yes, delete the old bot', danger: true }).then(function (y) { if (y) pair(phone, true); });
          else if (d.code === 'ALREADY_ONLINE') {
            var so = EH.sheet({ title: 'This number already has a bot', html: '<div style="text-align:center;padding:2px 4px 0"><img src="/img/logo/logo.png" alt="" style="width:68px;height:68px;border-radius:19px;box-shadow:0 8px 26px rgba(var(--p-rgb),.4)"><p class="sub" style="margin:14px 0 2px;line-height:1.55;font-size:14.5px;color:var(--t1)">' + EH.esc('Oops! This bot was deployed on another device or account.' + (EH.user ? '' : ' Please sign in to the account that deployed it to be able to link it again.')) + '</p></div><div style="text-align:left;margin-top:14px"><div style="font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--t2);margin-bottom:8px">Or unlink it from WhatsApp</div><ol style="list-style:none;margin:0;padding:0;counter-reset:st">' + ['Open <b>WhatsApp</b> on the phone that has this number.', 'Tap the <b>three dots</b>, then <b>Linked devices</b>.', 'Tap the old bot, then tap <b>Log out</b>.', 'Come back here and link it again.'].map(function (t, i) { return '<li style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;margin-bottom:8px;border-radius:14px;background:var(--s3);border:1px solid var(--line);font-size:13.5px;line-height:1.5;color:var(--t1)"><span style="flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11.5px;font-weight:800;color:#fff;background:linear-gradient(135deg,var(--p),var(--p2))">' + (i + 1) + '</span><span>' + t + '</span></li>'; }).join('') + '</ol></div><div class="btns" style="margin-top:16px">' + (EH.user ? '<button class="btn tap" data-del1>Delete the bot first</button>' : '<button class="btn tap" data-si>Sign in</button>') + '</div>' });
            var sb = so.el.querySelector('[data-si]'); if (sb) sb.onclick = function () { so.close(); EH.login('Sign in to the account that deployed this bot.'); };
            var db1 = so.el.querySelector('[data-del1]'); if (db1) db1.onclick = function () { so.close(); setTimeout(function () { var bx = $('[data-bots]', body); if (bx) { EH.reveal(bx, 'start'); EH.toast('Delete the old bot here, then link again'); } }, 250); };
          }
          else if (d.code === 'NO_BOT_SPACE') EH.spaceFull();
          else if (d.code === 'DB_FULL') EH.dbFull();
          else if (d.code === 'SERVERS_FULL' || d.code === 'SLOTS_FULL' || d.errorCode === 'SLOTS_FULL' || d.errorCode === 'SERVERS_FULL') EH.serversFull();
          else if (d.code === 'FROZEN' || d.frozen) EH.frozenSheet(d.reason);
          else if (d.code === 'BANNED') EH.sheet({ title: 'Banned from deploying', html: '<div style="text-align:center"><div style="font-size:2.2rem;margin:.1rem 0 .4rem">🚫</div><p style="line-height:1.6;margin:0 0 .4rem">You have been banned from using this bot by an admin.</p><p style="color:var(--muted,#8892a6);font-size:.88rem;line-height:1.55;margin:0 0 .8rem">If this was a mistake, contact support.</p><a class="btn block tap" href="https://t.me/real_emmyhenz" target="_blank" rel="noopener">' + ic('chat') + ' Contact support</a></div>' });
          else if (d.code === 'SERVERS_UNAVAILABLE' || d.code === 'SERVER_UNAVAILABLE') EH.toast('Bot server is currently unavailable. Please try again shortly.', 'er');
          else EH.toast('Could not complete pairing. Please try again.', 'er');
        });
      }).catch(function () { busy = false; btn.classList.remove('busy'); EH.toast('Network error. Try again.', 'er'); });
    }
    $('[data-form]', body).addEventListener('submit', function (e) {
      e.preventDefault(); var phone = $('[data-phone]', body).value.trim().replace(/\s+/g, '');
      if (pairMode === 'qr') return pair('');   // a QR code needs no number
      if (!phone) return EH.toast('Enter your phone number', 'er');
      var n = digits(phone); if (n.charAt(0) === '0') return EH.toast('Start with the country code instead of the leading 0 (for Kenya: 254…)', 'er');
      pair(n);
    });

    var cs = EH.ls.json('eh_app_stats', {});
    function paintStats(o) { ['bots', 'srv', 'slots'].forEach(function (k) { var e = $('[data-st="' + k + '"]', body); if (e && o[k] != null) e.textContent = EH.fmt(o[k]); }); }
    paintStats(cs);
    EH.api('/sessions', { auth: false, timeout: 12000 }).then(function (r) { var a = r.d && r.d.success ? r.d : null; if (!a || !alive) return; var st = a.serverStats || {}; var o = { bots: a.total || 0, srv: st.detectedServers || 0, slots: st.serversLeft == null ? 0 : st.serversLeft }; for (var k in o) cs[k] = o[k]; EH.ls.set('eh_app_stats', JSON.stringify(cs)); paintStats(o); });
    paintBots(); EH.syncBots().then(function () { return pollStates(); }).then(paintBots);
    var lastPoll = Date.now(), iv2 = setInterval(function () {
      if (document.hidden) return;
      var waiting = Object.keys(online).some(function (k) { return online[k] === 'pairing'; });
      if (!waiting && Date.now() - lastPoll < 45000) return;   // nothing waiting for its link: every 45 s as before
      lastPoll = Date.now(); pollStates().then(paintBots);
    }, 6000);
    var off = EH.on('bots', paintBots), off2 = EH.on('user', paintBots);
    EH.mountAds(scr);
    return { destroy: function () { alive = false; clearInterval(watch); clearInterval(expT); clearInterval(iv2); off(); off2(); } };
  } });
})();
