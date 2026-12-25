/* Profile tab, other people's profiles, find users, wallet (coins, gifts, redeem), API keys */
(function () {
  var EH = window.EH, $ = EH.$, $$ = EH.$$, ic = EH.ic, esc = EH.esc;
  var nameOf = function (u) { return u.firstName ? (u.firstName + ' ' + (u.lastName || '')).trim() : u.username; };
  EH.bal = function (n) { return (EH.user && EH.user.hideBalance) ? '••••' : EH.fmt(n); };
  EH.toggleBal = function () {
    if (!EH.user) return; var next = !EH.user.hideBalance; EH.user.hideBalance = next; EH.setUser(EH.user);
    EH.api('/api/profile/privacy', { method: 'POST', body: { hideBalance: next } });
  };

  /* ───── coins: buy sheet (same packages and Korapay checkout as the site) ───── */
  var pkgData = null;
  var guess = function () { return EH.payGuess(); }, _oldGuess = function () { var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {} return { 'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Nairobi': 'KE', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Abidjan': 'CI', 'Africa/Dakar': 'CI', 'Africa/Douala': 'CM', 'Africa/Cairo': 'EG' }[tz] || 'XX'; };
  EH.openBuyCoins = function () { /* the M-Pesa coin shop lives in /app/mpesa.js */ };

  /* ───── the payment window: paid (green ✓) · processing (amber, checks again by itself) · failed / cancelled (red ✕) ─────
     Opened when the person comes back from the payment page (?pay=REF), from a payment note or receipt in Notifications, and from
     a phone notification. Every status shows the details; Contact support opens the chats with the admins. */
  var PS_CSS = '.pst-hero{position:relative;text-align:center;padding:10px 0 18px}' +
    '.pst-ic{position:relative;font-style:normal;width:96px;height:96px;margin:4px auto 14px;border-radius:50%!important;display:flex;align-items:center;justify-content:center;color:#fff;animation:pstPop .5s cubic-bezier(.2,1.4,.4,1)}' +
    '.pst-ic svg{width:46px;height:46px;stroke-width:3}' +
    '.pst-ic:before{content:"";position:absolute;inset:-12px;border-radius:50%;background:currentColor;opacity:.0}' +
    '.pst-ok .pst-ic{background:linear-gradient(135deg,#34d399,#059669);box-shadow:0 0 0 10px rgba(34,197,94,.12),0 14px 40px rgba(34,197,94,.45)}' +
    '.pst-bad .pst-ic{background:linear-gradient(135deg,#f87171,#dc2626);box-shadow:0 0 0 10px rgba(239,68,68,.12),0 14px 40px rgba(239,68,68,.45)}' +
    '.pst-wait .pst-ic{background:linear-gradient(135deg,#fbbf24,#d97706);box-shadow:0 0 0 10px rgba(245,158,11,.12),0 14px 40px rgba(245,158,11,.4)}' +
    '.pst-ring{position:absolute;inset:-9px;border-radius:50%!important;border:3px solid rgba(251,191,36,.25);border-top-color:#fbbf24;animation:pstSpin 1s linear infinite}' +
    '.pst-h{font-size:24px;font-weight:800;letter-spacing:-.01em}' +
    '.pst-amt{font-size:34px;font-weight:800;margin-top:6px;letter-spacing:-.02em}' +
    '.pst-sub{color:var(--t2);font-size:14px;margin-top:2px}' +
    '.pst-pill{display:inline-flex;align-items:center;gap:6px;font-weight:800;font-size:12.5px;padding:4px 10px;border-radius:999px!important}' +
    '.pst-pill.ok{color:#22c55e;background:rgba(34,197,94,.14)}.pst-pill.bad{color:#f87171;background:rgba(239,68,68,.14)}.pst-pill.wait{color:#fbbf24;background:rgba(245,158,11,.14)}' +
    '.pst-note{margin:14px 0 4px;padding:13px 14px;border-radius:16px;font-size:13.5px;line-height:1.5}' +
    '.pst-note.ok{background:rgba(34,197,94,.08);border:1px solid rgba(34,197,94,.25)}.pst-note.bad{background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.25)}.pst-note.wait{background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.25)}' +
    '.pst-btns{display:grid;gap:10px;margin-top:14px}' +
    '.pst-ref{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;display:inline-flex;align-items:center;gap:6px}' +
    '@keyframes pstPop{0%{transform:scale(.4);opacity:0}100%{transform:none;opacity:1}}@keyframes pstSpin{to{transform:rotate(360deg)}}';
  var METHOD = { card: 'Card', bank_transfer: 'Bank transfer', banktransfer: 'Bank transfer', pay_with_bank: 'Pay with bank', mobile_money: 'Mobile money', mpesa: 'M-Pesa', ussd: 'USSD', account: 'Bank account', paypal: 'PayPal', applepay: 'Apple Pay', googlepay: 'Google Pay', opay: 'OPay' };
  EH.openPayStatus = function (ref, hint, fresh) {
    if (!EH.token || !ref) return;
    if (!document.getElementById('pst-css')) { var st0 = document.createElement('style'); st0.id = 'pst-css'; st0.textContent = PS_CSS; document.head.appendChild(st0); }
    var s = EH.sheet({ title: 'Payment', onClose: function () { stop(); }, html: '<div class="pst-wait"><div class="pst-hero"><i class="pst-ic"><i class="pst-ring"></i>' + ic('clock') + '</i><div class="pst-h">Checking your payment…</div><div class="pst-sub">Just a moment</div></div></div>' });
    var alive = true, tries = 0, last = null, timer = null, wasPending = false; EH._psOpen = true;
    var stop = function () { alive = false; clearTimeout(timer); EH._psOpen = false; };
    function paint(x) {
      var ok = x.status === 'paid', wait = x.status === 'pending', bad = !ok && !wait, cls = ok ? 'ok' : wait ? 'wait' : 'bad';
      var when = function (d) { return d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
      var row = function (k, v) { return '<div class="row"><div class="rt"><small>' + k + '</small></div><div class="rv" style="font-size:14px;text-align:right;max-width:62%">' + v + '</div></div>'; };
      var how = (METHOD[x.method] || x.method || '') + (x.method ? ' · ' : '') + x.provider;
      var title = ok ? (x.forOther && x.number ? 'Premium successful' : 'Payment successful') : wait ? 'Payment processing' : x.status === 'cancelled' ? 'Payment cancelled' : 'Payment failed';
      var pill = ok ? '<span class="pst-pill ok">● Paid</span>' : wait ? '<span class="pst-pill wait">● Processing</span>' : '<span class="pst-pill bad">● ' + (x.status === 'cancelled' ? 'Cancelled' : 'Failed') + '</span>';
      var note = ok ? (x.kind === 'premium' ? 'Your Premium is on' + (x.number ? ' for +' + esc(x.number) : '') + '. 🎉' : x.kind === 'coins' ? Number(x.coins || 0).toLocaleString() + ' coins were added to your balance. 🎉' : x.kind === 'refill' ? 'Your Premium uses are full again for today. 🎉' : 'Thank you! 🎉') + ' This receipt stays in your Notifications.'
        : wait ? '<b>We are confirming it with ' + esc(x.provider) + '.</b> This page updates by itself. You can close it: we will notify you the moment it is done, and the status stays in your Notifications.'
        : x.status === 'cancelled' ? 'No money was taken. You can try again whenever you are ready.'
        : esc(x.reason || 'The payment did not go through.') + ' If money left your account, do not worry: contact support with your order number and we will sort it out.';
      s.el.innerHTML = '<div class="pst-' + cls + '"><div class="pst-hero"><i class="pst-ic">' + (wait ? '<i class="pst-ring"></i>' + ic('clock') : ok ? ic('check') : ic('x')) + '</i>' +
        '<div class="pst-h">' + title + '</div>' + (ok && x.forOther && x.number ? '<div class="pst-sub">for +' + esc(x.number) + '</div>' : '') +
        '<div class="pst-amt">' + esc(x.symbol) + Number(x.amount || 0).toLocaleString(undefined, { maximumFractionDigits: 2 }) + '</div><div class="pst-sub">' + esc(x.item) + '</div></div>' +
        '<div class="grp">' + row('Status', pill) + row('Order number', '<span class="pst-ref" data-cp>' + esc(x.reference) + ' ' + ic('copy') + '</span>') +
        row('Started', esc(when(x.createdAt))) + (ok && x.paidAt ? row('Paid', esc(when(x.paidAt))) : '') + (bad && x.failedAt ? row(x.status === 'cancelled' ? 'Cancelled' : 'Failed', esc(when(x.failedAt))) : '') +
        row(ok ? 'Paid with' : 'Paying with', esc(how)) +
        (x.kind === 'premium' && x.number ? row('Premium for', '+' + esc(x.number)) : '') + (ok && x.kind === 'premium' && x.until ? row('Premium until', esc(EH.date(x.until))) : '') +
        (x.kind === 'coins' ? row('Coins', Number(x.coins || 0).toLocaleString()) : '') + '</div>' +
        '<div class="pst-note ' + cls + '">' + note + '</div>' +
        '<div class="pst-btns">' + (wait ? '<button class="btn gold block tap" data-again>' + ic('refresh') + ' Check again</button>' : '') +
        (bad ? '<button class="btn gold block tap" data-retry>' + ic('refresh') + ' Try again</button>' : '') +
        (!ok ? '<button class="btn alt block tap" data-sup>' + ic('send') + ' Contact support</button>' : '<button class="btn alt block tap" data-cp2>' + ic('copy') + ' Copy order number</button>') +
        '<button class="btn alt block tap" data-receipt>📄 Download receipt</button>' +
        (ok ? '<button class="btn ghost block tap" data-sup>' + ic('send') + ' Something wrong? Contact support</button>' : '') + '</div></div>';
      $$('[data-cp],[data-cp2]', s.el).forEach(function (b) { b.onclick = function () { EH.copy(x.reference, 'Order number copied'); }; });
      var rcbtn = $('[data-receipt]', s.el); if (rcbtn) rcbtn.onclick = function () { EH.downloadReceipt(x.reference, rcbtn); };
      $$('[data-sup]', s.el).forEach(function (b) { b.onclick = function () { s.close(); EH.go('messages'); }; });
      var ag = $('[data-again]', s.el); if (ag) ag.onclick = function () { ag.classList.add('busy'); tries = 0; load(); };
      var rt = $('[data-retry]', s.el); if (rt) rt.onclick = function () { s.close(); setTimeout(function () { if (x.kind === 'premium' && EH.openPremPay) EH.openPremPay(); else if (x.kind === 'refill' && EH.openRefill) EH.openRefill(); else if (EH.openBuyCoins) EH.openBuyCoins(); }, 300); };
    }
    function load() {
      if (!alive || !s.sheet.isConnected) return;
      EH.api('/api/payments/status/' + encodeURIComponent(ref) + (hint && tries === 0 ? '?hint=' + encodeURIComponent(hint) : '')).then(function (r) {
        if (!alive || !s.sheet.isConnected) return; var d = r.d || {};
        if (!d.success) { if (!last) s.el.innerHTML = '<div class="empty"><b>' + esc(d.error || 'Could not load the payment') + '</b><p>Pull down or try again in a moment.</p></div>'; return; }
        var x = d.payment;
        if (x.status === 'paid' && (fresh || wasPending) && (!last || last.status !== 'paid')) EH.refreshUser();
        if (x.status === 'pending') wasPending = true;
        if (!last || last.status !== x.status || !tries) paint(x); last = x;
        if (x.status === 'pending' && ++tries < 40) timer = setTimeout(load, tries < 12 ? 5000 : 15000);
      });
    }
    load();
    return s;
  };
  /* back from the payment page: the app opens with ?pay=<reference> (Flutterwave adds &status=cancelled when it was cancelled) */
  EH.handlePayReturn = function (ref, hint) { if (!EH.token) { EH.toast('Sign in to see your payment'); return; } EH.openPayStatus(ref, hint, true); };
  /* came back without finishing (left the payment page, closed it, pressed back): the newest payment that was never looked at
     opens by itself, with its status (Flutterwave tells us there was no payment at all; it then shows as not completed) */
  EH.checkOpenPayment = function () {
    if (!EH.token || EH._psOpen || Date.now() - (EH._openChk || 0) < 8000) return; EH._openChk = Date.now();
    EH.api('/api/payments/open').then(function (r) { var ref = r.d && r.d.reference; if (ref && !EH._psOpen) EH.openPayStatus(ref, 'left', true); });
  };
  /* a receipt / payment note: the same window */
  EH.openReceipt = function (ref) { return EH.openPayStatus(ref); };

  /* ───── coin history: every coin spent (and given back) in the last 7 days ───── */
  var CH_ICON = { 'Channel React': ['⚡', '#f472b6', '#be185d'], 'Poll Votes': ['🗳️', '#a78bfa', '#6d28d9'], 'Gift sent': ['🎁', '#fbbf24', '#d97706'], 'Gift returned': ['↩️', '#34d399', '#059669'], 'Bot space': ['🤖', '#60a5fa', '#2563eb'], 'Refund': ['↩️', '#34d399', '#059669'] };
  EH.openCoinHistory = function () {
    if (EH.needLogin('Sign in to see your coin history.')) return;
    var s = EH.sheet({ title: 'Coin history', html: '<div class="spinner"></div>' });
    EH.api('/api/coins/history').then(function (r) {
      var d = r.d || {};
      if (!d.success) { s.el.innerHTML = '<div class="empty"><b>' + esc(d.error || 'Could not load your coin history') + '</b></div>'; return; }
      var items = d.items || [];
      var head = '<div class="card" style="display:flex;align-items:center;gap:14px;margin-bottom:14px"><div style="flex:1"><small style="color:var(--t2);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">Spent · last ' + d.days + ' days</small>' +
        '<div style="font-size:28px;font-weight:800;display:flex;align-items:center;gap:8px;margin-top:2px"><span class="coin">KH</span>' + Number(d.spent || 0).toLocaleString() + '</div></div>' +
        (d.returned ? '<div style="text-align:right"><small style="color:var(--t2);font-size:12px">Given back</small><div style="font-weight:800;color:#34d399;font-size:17px">+' + Number(d.returned).toLocaleString() + '</div></div>' : '') + '</div>';
      if (!items.length) { s.el.innerHTML = head + '<div class="empty"><div class="ei">' + ic('clock') + '</div><b>No coins spent in the last ' + d.days + ' days</b><p>Reacts, poll votes, gifts and bot spaces paid with coins show up here.</p></div>'; return; }
      s.el.innerHTML = head + '<div class="grp">' + items.map(function (x) {
        var k = CH_ICON[x.what] || ['🪙', '#fbbf24', '#d97706'], neg = x.amount < 0;
        return '<div class="row"><div class="ri" style="--a:' + k[1] + ';--b:' + k[2] + ';font-size:19px">' + k[0] + '</div><div class="rt"><b>' + esc(x.what) + '</b><small>' + esc(x.detail || '') + (x.detail ? ' · ' : '') + EH.ago(x.at) + '</small></div>' +
          '<span class="rv" style="font-weight:800;color:' + (neg ? '#f87171' : '#34d399') + '">' + (neg ? '−' : '+') + Math.abs(x.amount).toLocaleString() + '</span>' +
          (x.id ? '<button class="ibtn tap sm" data-rc="' + esc(x.id) + '" title="Download receipt" aria-label="Download receipt">' + ic('download') + '</button>' : '') + '</div>';
      }).join('') + '</div><div class="note" style="text-align:center">History is kept for ' + d.days + ' days, then cleared.</div>';
      $$('[data-rc]', s.el).forEach(function (btn) { btn.onclick = function () { EH.downloadCoinReceipt(btn.dataset.rc, btn); }; });
    });
    return s;
  };

  /* gifts + redeem */
  EH.openGift = function (to) {
    if (EH.needLogin('Sign in to send a gift.')) return;
    // coins now move as animated gifts (the receiver gets the gift's worth minus 1 coin per gift)
    if (window.EHGift) return EHGift.openPanel({ to: to || undefined, context: 'direct' });
    var sel = null, s = EH.sheet({ title: 'Send a gift', html: '<label class="fld"><span>Recipient username</span><input class="inp" data-to placeholder="username" autocapitalize="none" autocomplete="off"></label>' +
      '<div class="fld"><span>Amount</span><div class="chips" data-amts>' + [5, 10, 20, 50, 100].map(function (n) { return '<button type="button" class="chip tap" data-a="' + n + '"><span class="coin" style="width:18px;height:18px;font-size:7px">KH</span>' + n + '</button>'; }).join('') + '</div><input class="inp" data-amt type="number" inputmode="numeric" placeholder="Or type an amount" style="margin-top:10px"></div>' +
      '<label class="fld"><span>Message (optional)</span><input class="inp" data-msg maxlength="120" placeholder="Say something nice"></label><button class="btn block tap" data-send>' + ic('gift') + ' Send gift</button><div class="note" style="text-align:center">They have to accept it. Your balance: ' + EH.bal((EH.user && EH.user.coins) || 0) + ' coins.</div>' });
    var b = s.el; if (to) $('[data-to]', b).value = to;
    $$('[data-a]', b).forEach(function (c) { c.onclick = function () { sel = Number(c.dataset.a); $('[data-amt]', b).value = ''; $$('[data-a]', b).forEach(function (x) { x.classList.toggle('on', x === c); }); }; });
    $('[data-amt]', b).oninput = function () { sel = null; $$('[data-a]', b).forEach(function (x) { x.classList.remove('on'); }); };
    $('[data-send]', b).onclick = function (e) {
      var btn = e.currentTarget, toU = $('[data-to]', b).value.trim().replace(/^@/, ''), amt = sel || parseInt($('[data-amt]', b).value, 10);
      if (!toU) return EH.toast('Enter recipient username', 'er'); if (!amt || amt < 1) return EH.toast('Select or enter gift amount', 'er');
      btn.classList.add('busy'); EH.api('/api/gifts/send', { method: 'POST', body: { toUsername: toU, amount: amt, message: $('[data-msg]', b).value.trim() } }).then(function (r) {
        btn.classList.remove('busy'); if (r.d.success) { s.close(); EH.toast('🎁 Sent ' + amt + ' coin' + (amt > 1 ? 's' : '') + ' to @' + toU + '! Waiting for them to accept.', 'ok'); EH.refreshUser(); } else EH.toast(r.d.error || 'Gift failed', 'er'); });
    };
  };
  EH.openRedeem = function () {
    if (EH.needLogin('Sign in to redeem a code.')) return;
    var s = EH.sheet({ title: 'Redeem a code', html: '<label class="fld"><span>Code</span><input class="inp big" data-code placeholder="ENTER CODE" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase"></label><button class="btn block tap" data-go>' + ic('gift') + ' Redeem</button>' + '<div data-step></div>' });
    $('[data-go]', s.el).onclick = function (e) { var code = $('[data-code]', s.el).value.trim(); if (!code) return EH.toast('Enter a code', 'er'); var b = e.currentTarget; b.classList.add('busy');
      var redeem = function (body, btn) { btn.classList.add('busy'); EH.api('/api/redeem', { method: 'POST', body: body }).then(function (r) { btn.classList.remove('busy'); if (r.d.success) { s.close(); EH.toast(r.d.message || 'Redeemed!', 'ok'); EH.refreshUser(); } else EH.toast(r.d.error || 'Invalid code', 'er'); }); };
      /* a code for extra Premium days asks which Premium number gets them: the linked one, or another (Change) */
      EH.api('/api/redeem/peek?code=' + encodeURIComponent(code)).then(function (r) {
        var pk = r.d || {};
        if (!pk.success || !pk.needsNumber) { b.classList.remove('busy'); return redeem({ code: code }, b); }
        b.classList.remove('busy');
        var other = !pk.number;
        var paint = function () {
          $('[data-step]', s.el).innerHTML = '<p class="sub" style="margin:4px 2px 12px">This code adds <b>' + esc(pk.value) + ' extra Premium day' + (pk.value == 1 ? '' : 's') + '</b>. Which Premium number should get them?</p>' +
            (other ? '<label class="fld"><span>Premium number (with country code)</span><input class="inp" data-num inputmode="numeric" placeholder="e.g. 2548012345678"></label>'
              : '<div class="card" style="display:flex;align-items:center;gap:10px"><div style="flex:1"><small class="sub">Your linked number</small><div style="font-weight:800">+' + esc(pk.number) + '</div><small style="color:' + (pk.numberPremium ? '#f5b417' : '#f87171') + '">' + (pk.numberPremium ? 'Premium' : 'Not Premium') + '</small></div><button type="button" class="btn alt sm tap" data-chg>Change</button></div>') +
            '<button class="btn block tap" data-add style="margin-top:12px">' + ic('gift') + ' Add the days</button>';
          var chg = $('[data-chg]', s.el); if (chg) chg.onclick = function () { other = true; paint(); var n = $('[data-num]', s.el); if (n) n.focus(); };
          $('[data-add]', s.el).onclick = function (ev) { var num = other ? (($('[data-num]', s.el) || {}).value || '').replace(/\D/g, '') : String(pk.number); if (!num) return EH.toast('Type the Premium number', 'er'); redeem({ code: code, number: num }, ev.currentTarget); };
        };
        $('[data-go]', s.el).hidden = true; paint();
      }); };
  };

  /* follow lists, edit profile, API keys, bot number */
  function followList(username, kind) {
    var title = kind === 'followers' ? 'Followers' : 'Following', s = EH.sheet({ title: title, html: '<div class="spinner"></div>' });
    EH.api('/api/users/' + encodeURIComponent(username) + '/' + kind, { auth: false }).then(function (r) {
      var d = r.d || {}; if (!d.success) { s.el.innerHTML = '<div class="empty"><b>Failed to load</b></div>'; return; }
      if (d.restricted) { s.el.innerHTML = '<div class="empty"><div class="ei">' + ic('lock') + '</div><b>Private</b><p>This user does not allow viewing who they follow.</p></div>'; return; }
      if (!d.users.length) { s.el.innerHTML = '<div class="empty"><b>No ' + title.toLowerCase() + ' yet</b></div>'; return; }
      s.el.innerHTML = '<div class="grp">' + d.users.map(function (u) { return '<div class="row tap" data-u="' + esc(u.username) + '">' + EH.avatar(u, 'sm') + '<div class="rt"><b>' + esc(nameOf(u)) + ' ' + EH.badges(u, 14) + '</b><small>@' + esc(u.username) + '</small></div>' + ic('chevR', 'chev') + '</div>'; }).join('') + '</div>' + (d.total > 5 ? '<div class="note" style="text-align:center">+' + (d.total - 5) + ' more — only the 5 most recent are shown here.</div>' : '');
      $$('[data-u]', s.el).forEach(function (e) { e.onclick = function () { s.close(); EH.go('user/' + e.dataset.u); }; });
    });
  }
  var UN_OK = function (v) { return /^[a-zA-Z0-9_]{3,20}$/.test(v) && /[a-zA-Z]/.test(v); }, UN_RULE = '3-20 characters: letters, numbers or _, with at least one letter';
  function editProfile() {
    var u = EH.user, valid = true, tm;
    var nx = u.usernameNextChangeAt ? new Date(u.usernameNextChangeAt) : null, locked = !!(nx && nx > new Date() && !u.needsUsername);
    var s = EH.sheet({ title: 'Edit profile', html: '<p class="note" style="margin:0 4px 12px">Your <b>name</b> is what people see — change it any time. Your <b>username</b> is your @handle and profile link — it can be changed once every 30 days.</p><div class="btns"><label class="fld"><span>First name</span><input class="inp" data-f value="' + esc(u.firstName || '') + '"></label><label class="fld"><span>Last name</span><input class="inp" data-l value="' + esc(u.lastName || '') + '"></label></div>' +
      '<label class="fld"><span>Username</span><input class="inp" data-un value="' + esc(u.username) + '" autocapitalize="none" autocomplete="off"' + (locked ? ' disabled' : '') + '></label><div class="note" data-st style="margin:-6px 4px 4px"></div><div class="note" style="margin:0 4px 12px">' + (locked ? ic('lock') + ' You can change your username again on <b>' + esc(nx.toDateString()) + '</b>.' : 'Your link: ' + esc(location.host) + '/user/<b>' + esc(u.username) + '</b>') + '</div>' +
      '<label class="fld"><span>Phone number (with country code)</span><input class="inp" data-phone type="tel" inputmode="numeric" value="' + esc(u.phone || '') + '" placeholder="254726476468"></label>' +
      '<label class="fld"><span>Bio</span><textarea class="inp" data-bio maxlength="200" placeholder="Tell the community about yourself...">' + esc(u.bio || '') + '</textarea></label><button class="btn block tap" data-save>' + ic('check') + ' Save changes</button>' });
    var b = s.el, un = $('[data-un]', b), st = $('[data-st]', b);
    un.oninput = function () { clearTimeout(tm); var v = un.value.trim(); if (v === u.username) { st.textContent = ''; valid = true; return; } valid = false;
      if (!UN_OK(v)) { st.className = 'note err'; st.textContent = UN_RULE; return; }
      st.className = 'note'; st.textContent = 'Checking…'; tm = setTimeout(function () { EH.api('/api/onboarding/check-username?u=' + encodeURIComponent(v)).then(function (r) { var d = r.d; if (d.available) { st.className = 'note okc'; st.textContent = '✓ Available'; valid = true; } else { st.className = 'note err'; st.textContent = d.reason || 'Username taken'; } }); }, 380); };
    $('[data-save]', b).onclick = function (e) {
      var f = $('[data-f]', b).value.trim(), l = $('[data-l]', b).value.trim(), nm = un.value.trim(), bio = $('[data-bio]', b).value;
      if (!f || !l) return EH.toast('Enter your first and last name', 'er'); if (!valid) return EH.toast('Choose an available username', 'er');
      var btn = e.currentTarget;
      var ask = nm !== u.username && nm.toLowerCase() !== String(u.username || '').toLowerCase() ? EH.confirm({ title: 'Change your username to @' + nm + '?', text: 'You will not be able to change your username again for 30 days.', ok: 'Change it' }) : Promise.resolve(true);
      ask.then(function (yes) { if (!yes) return; btn.classList.add('busy');
      EH.api('/api/profile/edit', { method: 'POST', body: { firstName: f, lastName: l, username: nm, phone: $('[data-phone]', b).value.trim() } }).then(function (r) {
        if (!r.d.success) { btn.classList.remove('busy'); return EH.toast(r.d.error || 'Update failed', 'er'); }
        return (bio !== (u.bio || '') ? EH.api('/api/profile/update', { method: 'POST', body: { bio: bio } }) : Promise.resolve()).then(function () { s.close(); EH.toast('Profile updated!', 'ok'); EH.refreshUser(); });
      }); });
    };
  }
  /* An account whose username is not valid (only numbers, like "99") must choose a new one before going on: shown over everything, no close. */
  EH.askUsername = function () {
    var u = EH.user; if (!u || !u.needsUsername || document.getElementById('unameFix')) return;
    var needName = !(u.firstName && u.lastName), ok = false, tm;
    var ov = document.createElement('div'); ov.id = 'unameFix';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = '<div class="card" style="max-width:420px;width:100%;background:var(--bg2,#151922)"><b style="font-size:17px">Choose your username</b><p class="note" style="margin:6px 0 12px;line-height:1.5">Your username <b>@' + esc(u.username) + '</b> is not allowed any more: a username needs at least one letter. It is your @handle, your profile link and how people tag you. Your name stays as it is.</p>' +
      (needName ? '<div class="btns"><input class="inp" data-f placeholder="First name" value="' + esc(u.firstName || '') + '"><input class="inp" data-l placeholder="Last name" value="' + esc(u.lastName || '') + '"></div>' : '') +
      '<input class="inp" data-un placeholder="e.g. emmy_dev" autocapitalize="none" autocomplete="off"><div class="note" data-st style="margin:6px 2px 12px">' + UN_RULE + '</div><button class="btn block tap" data-save>' + ic('check') + ' Save username</button></div>';
    (document.getElementById('app') || document.body).appendChild(ov);
    var un = $('[data-un]', ov), st = $('[data-st]', ov);
    un.oninput = function () { clearTimeout(tm); ok = false; var v = un.value.trim().replace(/^@/, '');
      if (!UN_OK(v)) { st.className = 'note err'; st.textContent = UN_RULE; return; }
      st.className = 'note'; st.textContent = 'Checking…';
      tm = setTimeout(function () { EH.api('/api/onboarding/check-username?u=' + encodeURIComponent(v)).then(function (r) { var d = r.d || {}; ok = !!d.available; st.className = ok ? 'note okc' : 'note err'; st.textContent = ok ? '✓ Available' : (d.reason || 'Username taken') + (d.suggestions && d.suggestions.length ? ' — try ' + d.suggestions.join(', ') : ''); }); }, 380); };
    $('[data-save]', ov).onclick = function (e) {
      var v = un.value.trim().replace(/^@/, ''), f = needName ? $('[data-f]', ov).value.trim() : u.firstName, l = needName ? $('[data-l]', ov).value.trim() : u.lastName;
      if (!ok) return EH.toast('Choose an available username', 'er'); if (!f || !l) return EH.toast('Enter your first and last name', 'er');
      var btn = e.currentTarget; btn.classList.add('busy');
      EH.api('/api/profile/edit', { method: 'POST', body: { firstName: f, lastName: l, username: v } }).then(function (r) {
        btn.classList.remove('busy'); if (!r.d || !r.d.success) return EH.toast((r.d && r.d.error) || 'Could not save', 'er');
        ov.remove(); EH.toast('Username saved: @' + v, 'ok'); EH.refreshUser();
      });
    };
  };
  EH.openApiKeys = function () { apiKeys(); };
  function apiKeys() {
    var s = EH.sheet({ title: 'API keys', full: true, html: '<div class="spinner"></div>' }), store = 'eh_ak_' + ((EH.user && EH.user.username) || 'x');
    var fresh = null;   // the key just made: stays on screen until it is dismissed, however many times the list reloads
    function load() {
      EH.api('/api/me/apikeys').then(function (r) {
        var d = r.d || {}; if (!d.success) { s.el.innerHTML = '<div class="empty"><b>' + esc(d.error || 'Could not load your keys') + '</b></div>'; return; }
        s.el.innerHTML = '<div class="sub" style="margin-bottom:12px">' + d.keys.length + ' of ' + d.max + ' keys. Use them with our APIs. <a href="/api-docs" target="_blank" rel="noopener" style="color:var(--p);font-weight:700">API docs</a></div>' +
          '<div data-new>' + (fresh ? '<div class="card" style="border-color:rgba(34,197,94,.45);margin-bottom:14px"><b class="okc">' + ic('check') + ' Your new key</b><div class="sub" style="margin-top:4px;font-size:12.5px">Copy it now and keep it safe — it is only shown once. It stays here until you close this.</div><div style="font-family:ui-monospace,Menlo,monospace;font-size:13px;word-break:break-all;margin:10px 0;padding:10px;border-radius:10px;background:rgba(0,0,0,.3);-webkit-user-select:text;user-select:text">' + esc(fresh) + '</div><div class="btns"><button class="btn sm tap" data-ck>' + ic('copy') + ' Copy key</button><button class="btn alt sm tap" data-ckdone>I have copied it</button></div></div>' : '') + '</div>' + (d.keys.length < d.max ? '<div class="btns"><input class="inp" data-name placeholder="Key name (optional)" maxlength="40" style="flex:2"><button class="btn tap" data-mk style="flex:1">' + ic('plus') + ' Create</button></div>' : '') +
          '<div class="sec" style="margin-top:18px"><h3>My keys</h3></div>' + (d.keys.length ? '<div class="grp">' + d.keys.map(function (k) { return '<div class="row"><div class="rt"><b>' + esc(k.name) + '</b><small style="font-family:ui-monospace,Menlo,monospace">' + esc(k.prefix) + '</small><small>Made ' + new Date(k.createdAt).toLocaleDateString() + ' · ' + (k.lastUsedAt ? 'last used ' + new Date(k.lastUsedAt).toLocaleDateString() : 'never used') + ' · ' + k.uses + ' request' + (k.uses === 1 ? '' : 's') + '</small></div><button class="btn danger sm tap" data-rv="' + esc(k.id) + '">Revoke</button></div>'; }).join('') + '</div>' : '<div class="empty"><b>No keys yet</b></div>');
        var ck = $('[data-ck]', s.el); if (ck) ck.onclick = function () { EH.copy(fresh, 'Key copied!'); };
        var cd = $('[data-ckdone]', s.el); if (cd) cd.onclick = function () { fresh = null; load(); };
        var mk = $('[data-mk]', s.el); if (mk) mk.onclick = function () { mk.classList.add('busy'); EH.api('/api/me/apikeys', { method: 'POST', body: { name: $('[data-name]', s.el).value.trim() } }).then(function (r) { if (!r.d.success) { mk.classList.remove('busy'); return EH.toast(r.d.error || 'Could not create the key', 'er'); }
          fresh = r.d.key; try { var m = EH.akLocal(); m[(r.d.info && r.d.info.id) || String(Date.now())] = r.d.key; EH.akSave(m); } catch (e) {}
          EH.toast('API key created', 'ok'); load(); }); };
        $$('[data-rv]', s.el).forEach(function (b) { b.onclick = function () { EH.confirm({ title: 'Revoke this key?', text: 'Anything using it stops working right away. This cannot be undone.', ok: 'Revoke', danger: true }).then(function (y) { if (!y) return; EH.api('/api/me/apikeys/' + encodeURIComponent(b.dataset.rv), { method: 'DELETE' }).then(function (r) { if (r.d.success) { EH.toast('Key revoked', 'ok'); load(); } else EH.toast(r.d.error || 'Could not revoke', 'er'); }); }); }; });
      });
    }
    load();
  }
  function numberCard(box) {
    var u = EH.user || {}, list = Array.isArray(u.boundNumbers) ? u.boundNumbers : (u.boundNumber ? [{ number: u.boundNumber, premium: !!u.isPremium }] : []), max = u.maxBoundNumbers || 5;
    var gold = 'color:#f5b417;border-color:rgba(245,180,23,.5);background:rgba(245,180,23,.1)';
    var rows = list.map(function (x) {
      return '<div class="row" style="padding:6px 0"><div class="rt"><b>+' + esc(x.number) + ' ' + (x.premium ? '<span class="chip on" style="' + gold + '">Premium</span>' : '') + '</b><small>' + (x.premium && x.until ? 'Premium until ' + new Date(x.until).toLocaleDateString() : 'Linked to this account') + '</small></div><button class="btn danger sm tap" data-unbind="' + esc(x.number) + '">Unlink</button></div>';
    }).join('');
    var add = list.length < max ? '<div class="btns" style="margin-top:' + (list.length ? '10px' : '0') + '"><input class="inp" data-n type="tel" inputmode="numeric" placeholder="e.g. 254726476468" style="flex:2"><button class="btn tap" data-link style="flex:1">' + (list.length ? 'Link another' : 'Link') + '</button></div>' : '';
    box.innerHTML = rows + add + '<div class="note">' + (list.length ? 'You can link up to ' + max + ' numbers (' + list.length + ' linked). While any of them is Premium your account is Premium; when one ends it switches to the next Premium number, and with none left your account becomes free.' : 'Link your bot numbers to this account (up to ' + max + '). If one is Premium, Premium works here too.') + '</div>';
    $$('[data-unbind]', box).forEach(function (b) { b.onclick = function () { var n = b.dataset.unbind; EH.confirm({ title: 'Unlink +' + n + '?', text: 'If this number gave your account Premium, it switches to your next Premium number — or your account becomes free if none is left. You can link it again later.', ok: 'Unlink', danger: true }).then(function (y) { if (!y) return; EH.api('/api/number/unbind', { method: 'POST', body: { number: n } }).then(function (r) { if (!r.d.success) return EH.toast(r.d.error || 'Failed', 'er'); EH.toast('+' + n + ' unlinked', 'ok'); EH.refreshUser(); }); }); }; });
    var lk = $('[data-link]', box); if (lk) lk.onclick = function (e) {
      var number = ($('[data-n]', box).value || '').replace(/\D/g, ''); if (!number) return EH.toast('Enter your bot number', 'er'); var btn = e.currentTarget; btn.classList.add('busy');
      EH.api('/api/number/bind', { method: 'POST', body: { number: number } }).then(function (r) {
        btn.classList.remove('busy'); if (!r.d.success) return EH.toast(r.d.error || 'Failed', 'er'); EH.toast(r.d.premium ? 'Number linked — Premium is active on your account 👑' : 'Number linked ✓', 'ok'); EH.refreshUser(); });
    };
  }

  /* ───── cover photo: crop to a wide banner, upload / remove (same API as the site) ───── */
  function coverBlob(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(url); var W = 960, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H;
        var r = Math.max(W / img.width, H / img.height), w = img.width * r, h = img.height * r;
        c.getContext('2d').drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('x')); }, 'image/jpeg', 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('x')); };
      img.src = url;
    });
  }
  /* The front picture: square, 512px JPEG. Keeps uploads fast on mobile data and works with any phone camera. */
  function photoBlob(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(url);
        try {
          var S = 512, c = document.createElement('canvas'); c.width = S; c.height = S;
          var r = Math.max(S / img.width, S / img.height), w = img.width * r, h = img.height * r;
          c.getContext('2d').drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
          c.toBlob(function (b) { b ? resolve(b) : reject(new Error('x')); }, 'image/jpeg', 0.85);
        } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('x')); };
      img.src = url;
    });
  }
  EH.photoBlob = photoBlob;
  function coverSheet() {
    var u = EH.user; if (!u) return;
    var s = EH.sheet({ title: 'Cover photo', html: '<div class="sub" style="margin-bottom:12px">The wide picture at the top of your profile. Any photo works — it is cropped to a banner for you.</div><div class="grp">' +
      '<label class="row tap"><div class="ri" style="--a:#60a5fa;--b:#2563eb">' + ic('image') + '</div><div class="rt"><b>' + (u.hasCover ? 'Change cover photo' : 'Upload cover photo') + '</b><small>Choose a picture from your phone</small></div>' + ic('chevR', 'chev') + '<input type="file" accept="image/*" data-cf hidden></label>' +
      (u.hasCover ? '<div class="row tap" data-rm><div class="ri" style="--a:#f87171;--b:#dc2626">' + ic('trash') + '</div><div class="rt"><b class="err">Remove cover photo</b><small>Go back to the colour banner</small></div></div>' : '') + '</div>' });
    var inp = $('[data-cf]', s.el);
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return; s.close(); EH.toast('Uploading cover…');
      coverBlob(f).then(function (blob) {
        var fd = new FormData(); fd.append('cover', blob, 'cover.jpg');
        return EH.api('/api/profile/cover', { method: 'POST', body: fd, timeout: 60000 }).then(function (r) {
          if (!r.d.success) return EH.toast(r.d.error || 'Upload failed', 'er');
          u.hasCover = true; u.coverAt = r.d.coverAt; EH.setUser(u); EH.toast('Cover updated!', 'ok');
        });
      }, function () { EH.toast('That picture could not be read — try a JPG or PNG', 'er'); });
    };
    var rm = $('[data-rm]', s.el); if (rm) rm.onclick = function () {
      s.close(); EH.confirm({ title: 'Remove your cover photo?', text: 'Your profile goes back to the colour banner.', ok: 'Remove', danger: true }).then(function (y) {
        if (!y) return; EH.api('/api/profile/cover/remove', { method: 'POST', body: {} }).then(function (r) { if (!r.d.success) return EH.toast(r.d.error || 'Failed', 'er'); u.hasCover = false; u.coverAt = 0; EH.setUser(u); EH.toast('Cover removed', 'ok'); });
      });
    };
  }

  /* full-width profile header: cover, round photo, then the name UNDER the cover */
  function head(u, o) {
    var cv = u.hasCover ? ' style="background-image:url(\'/api/users/' + encodeURIComponent(u.username) + '/cover?v=' + (u.coverAt || 0) + '\')"' : '';
    return '<div class="pf-cover' + (u.hasCover ? ' has' : '') + '"' + cv + '>' + (o.ctl || '') + '</div>' +
      '<div class="pf-idrow">' + (o.self ? '<div class="pf-av tap" data-pv>' + EH.avatar(u, 'lg') + '<label class="pf-cam tap" data-nopv>' + ic('camera') + '<input type="file" accept="image/*" data-photo hidden></label></div>' : '<div class="pf-av tap" data-pv>' + EH.avatar(u, 'lg') + '</div>') + (o.side || '') + '</div>' +
      '<div class="pf-info"><div class="pf-nm"><span>' + esc(nameOf(u)) + '</span>' + EH.badges(Object.assign({}, u, { isPremium: u.isPremium || !!u.proPlan }), 18) + '</div><div class="sub">@' + esc(u.username) + (o.sub || '') + '</div>' +
      (u.bio ? '<div class="pf-bio">' + esc(u.bio) + '</div>' : (o.self ? '<div class="pf-bio" style="color:var(--t2)">No bio yet. Tap Edit profile to add one.</div>' : '')) +
      (u.username && u.username !== 'KINGHENZ_AI' ? '<div data-ehg-user="' + esc(u.username) + '" data-ehg-self="' + (o.self ? '1' : '0') + '"></div>' : '') + '</div>';   // gifter level + leaderboard crowns (gifts.js fills it)
  }
  function sig(u) {
    if (!u) return 'guest'; var b = EH.botSpaces ? EH.botSpaces() : {};
    return [u.username, u.firstName, u.lastName, u.photo && u.photo.length, u.bio, u.coins, u.hideBalance, u.isPremium, u.verified, u.isAdmin, u.accentColor, u.hasCover, u.coverAt, b.total, b.used, u.referralCount, u.unreadNotifs, u.boundNumber, u.hideLbBadge, u.hideFollowing, u.hideLastActive, u.hideReadReceipts, u.scheduledDeletionAt, u.canSpin, EH.theme()].join('|');
  }

  /* ───── Profile tab (full screen, no card around it) ───── */
  EH.screen('profile', { tab: true, mount: function (scr) {
    scr.innerHTML = '<div class="body pfb tabpad"></div>'; var body = $('.body', scr), first = true, last = '';
    function guest() {
      body.innerHTML = '<div class="pf-guest"><h1 class="h1" style="font-size:28px">Profile</h1></div><div class="pf-pad"><div class="card" style="text-align:center;padding:26px 18px"><img src="/img/logo/logo.png" alt="" style="width:84px;height:84px;border-radius:50%;margin:0 auto 14px"><div class="h1" style="font-size:24px">Join SONIC PRO</div><div class="sub" style="margin:8px 0 18px">Sign in to get more bot spaces, KH coins, daily spins, the community chat and your own profile.</div><button class="btn block tap" data-login>' + ic('user') + ' Sign in or create account</button></div>' +
        '<div class="sec"><h3>Appearance</h3></div>' + appearance(null) + '<div class="sec"><h3>More</h3></div><div class="grp">' + links() + '</div></div>';
      wireTheme();
    }
    function links() {
      var r = function (go, icn, a, b, t, s) { return '<div class="row tap" data-go="' + go + '"><div class="ri" style="--a:' + a + ';--b:' + b + '">' + ic(icn) + '</div><div class="rt"><b>' + t + '</b><small>' + s + '</small></div>' + ic('chevR', 'chev') + '</div>'; };
      return r('terms', 'doc', '#94a3b8', '#475569', 'Terms & Conditions', 'How SONIC PRO works') + r('privacy', 'shield', '#94a3b8', '#475569', 'Privacy Policy', 'What we collect and why') + r('faq', 'help', '#94a3b8', '#475569', 'FAQ', 'Answers to common questions') + r('changelog', 'clock', '#94a3b8', '#475569', 'Change Log', 'Every update to SONIC PRO');
    }
    function appearance(u) {
      var sw = u ? Object.keys(EH.ACCENTS).map(function (k) { var prem = k === 'gold' || k === 'aurora', bg = k === 'aurora' ? 'linear-gradient(135deg,#7c3aed,#db2777 55%,#f59e0b)' : k === 'gold' ? 'linear-gradient(135deg,#b8860b,#ffe27a 50%,#f0b429)' : EH.ACCENTS[k];
        return '<button type="button" class="swatch tap' + (EH.accent() === k ? ' on' : '') + (prem && !u.isPremium ? ' lock' : '') + '" data-ac="' + k + '" style="background:' + bg + '" aria-label="' + k + '">' + (prem && !u.isPremium ? ic('lock') : ic('check')) + '</button>'; }).join('') : '';
      return '<div class="card"><div class="seg" data-theme><button data-th="dark" class="' + (EH.theme() === 'dark' ? 'on' : '') + '">Dark</button><button data-th="light" class="' + (EH.theme() === 'light' ? 'on' : '') + '">Light</button></div>' + (u ? '<div class="pf-t" style="margin:16px 0 4px">' + ic('sparkles') + ' App colour</div><div class="swatches">' + sw + '</div>' : '') + '<div class="row" style="margin-top:16px;padding:0"><div class="rt"><b>Liquid glass look</b><small>Frosted blur and glow. Off by default to keep the app smooth.</small></div><label class="sw"><input type="checkbox" data-glass' + (document.documentElement.classList.contains('lite') ? '' : ' checked') + '><i></i></label></div></div>';
    }
    function wireTheme() { $$('[data-ac]', body).forEach(function (b) { b.onclick = function () {
      var accent = b.dataset.ac;
      if ((accent === 'gold' || accent === 'aurora') && !(EH.user && EH.user.isPremium)) return EH.toast('This colour is for Premium users', 'er');
      EH.api('/api/profile/accent', { method: 'POST', body: { accentColor: accent } }).then(function (d) {
        if (!d || !d.success) return EH.toast((d && d.error) || 'Could not change colour', 'er');
        if (EH.user) EH.user.accentColor = accent;
        EH.ls.set('eh_accent', accent); EH.accent();
        $$('[data-ac]', body).forEach(function (x) { x.classList.toggle('on', x === b); });
        EH.toast('App colour updated', 'ok');
      }).catch(function () { EH.toast('Could not change colour. Please try again.', 'er'); });
    }; }); var gl = $('[data-glass]', body); if (gl) gl.onchange = function () { EH.ls.set('eh_glass', gl.checked ? '1' : '0'); document.documentElement.classList.toggle('lite', !gl.checked); EH.toast(gl.checked ? 'Liquid glass on' : 'Liquid glass off', 'ok'); }; $$('[data-th]', body).forEach(function (b) { b.onclick = function () { EH.setTheme(b.dataset.th); $$('[data-th]', body).forEach(function (x) { x.classList.toggle('on', x === b); }); }; }); }

    /* who looked at my profile: their pictures on the cover (the first in full, the others half hidden behind it); tap to see the list */
    function viewers() {
      EH.api('/api/profile/viewers', { timeout: 8000 }).then(function (r) {
        var d = r.d; if (!d || !d.success || !d.count) return; var cv = $('.pf-cover', body); if (!cv) return;
        var prev = $('.pv-st', cv); if (prev) prev.parentNode.removeChild(prev);
        var b = document.createElement('button'); b.type = 'button'; b.className = 'pv-st tap'; b.setAttribute('aria-label', 'Profile views');
        b.innerHTML = d.viewers.slice(0, 3).map(function (v, i) { return '<span class="pv-a" style="z-index:' + (10 - i) + '">' + esc(String(v.username || '?')[0].toUpperCase()) + '<img src="' + esc(v.photo) + '" alt="" onerror="this.parentNode.removeChild(this)"></span>'; }).join('') + (d.count > 3 ? '<em>+' + (d.count - 3) + '</em>' : '');
        b.onclick = function (e) {
          e.stopPropagation();
          var s = EH.sheet({ title: 'Profile views', html: '<div class="sub" style="margin:0 2px 10px">' + d.count + ' ' + (d.count === 1 ? 'person' : 'people') + ' looked at your profile</div><div class="grp">' + d.viewers.map(function (v) { return '<div class="row tap" data-u="' + esc(v.username) + '">' + EH.avatar({ username: v.username, photo: v.photo }, '') + '<div class="rt"><b>' + esc(v.username) + ' ' + EH.badges(v, 13) + '</b></div></div>'; }).join('') + '</div>' });
          $$('[data-u]', s.el).forEach(function (e2) { e2.onclick = function () { s.close(); EH.go('user/' + e2.dataset.u); }; });
        };
        cv.appendChild(b);
      });
    }
    function paint() {
      var u = EH.user; last = sig(u); if (!u) { guest(); first = false; return; }
      var keep = body.scrollTop, b = EH.botSpaces ? EH.botSpaces() : { total: u.botSpaces, used: u.usedSpaces }, an = first ? ' rise' : '';
      var prog = Math.min(1, (u.referralCount || 0) / 2) * 100, refLink = location.origin + '?ref=' + u.referralId, pending = u.scheduledDeletionAt ? Date.parse(u.scheduledDeletionAt) : 0;
      body.innerHTML =
        head(u, { self: true, ctl: '<div class="pf-ctl"><button class="pf-cb tap" data-go="users" aria-label="Find users">' + ic('search') + '</button><button class="pf-cb tap" data-go="notifs" aria-label="Notifications">' + ic('bell') + (u.unreadNotifs > 0 ? '<i class="dot"></i>' : '') + '</button></div><button class="pf-cedit tap" data-cover>' + ic('camera') + ' ' + (u.hasCover ? 'Edit cover' : 'Add cover') + '</button>',
          side: '<button class="btn alt sm tap" data-edit>' + ic('edit') + ' Edit profile</button>' }) +
        '<div class="pf-stats"><div class="tap" data-fl="followers"><b data-fo>–</b><span>Followers</span></div><div class="tap" data-fl="following"><b data-fg>–</b><span>Following</span></div><div><b data-lk>–</b><span>Likes</span></div></div>' +
        '<div class="pf-pad"><div class="grp" style="margin-top:12px"><div class="row"><div class="ri" style="--a:#c084fc;--b:#7c3aed">' + ic('cal') + '</div><div class="rt"><small>Joined</small><b>' + EH.date(u.createdAt) + '</b></div></div></div></div>' +
        '<div class="pf-pad">' +
        '<div class="card pf-coins' + an + '" style="--i:1"><div class="pc-top"><span class="coin lg">SN</span><div><small>SN COINS</small><b data-bal>' + EH.bal(u.coins) + '</b></div><button class="ibtn tap" data-chist aria-label="Coin history">' + ic('clock') + '</button><button class="ibtn tap" data-eye aria-label="Hide balance">' + ic(u.hideBalance ? 'eyeoff' : 'eye') + '</button></div>' +
          '<div class="btns" style="margin-top:14px"><button class="btn sm tap" data-buy>' + ic('plus') + ' Buy</button><button class="btn sm alt tap" data-gift>' + ic('gift') + ' Gift</button><button class="btn sm alt tap" data-redeem>' + ic('hash') + ' Redeem</button></div></div>' +
        '<div class="grp' + an + '" style="--i:2;margin-top:14px">' +
          '<div class="row tap" data-go="deploy"><div class="ri" style="--a:#34d399;--b:#059669">' + ic('robot') + '</div><div class="rt"><b>My bots</b><small>' + b.used + ' of ' + b.total + ' bot spaces used · ' + (u.referralCount || 0) + ' referrals</small></div>' + ic('chevR', 'chev') + '</div>' +
          '<div class="row tap" data-go="spin"><div class="ri" style="--a:#fbbf24;--b:#d97706">' + ic('gift') + '</div><div class="rt"><b>Daily Spin &amp; Tasks</b><small>' + (u.canSpin ? 'Your daily spin is ready!' : 'Earn free coins every day') + '</small></div>' + ic('chevR', 'chev') + '</div>' +
          '<div class="row tap" data-premium><div class="ri" style="--a:#ffe9a3;--b:#d99a00;color:#3a2600">' + ic('crown') + '</div><div class="rt"><b>' + (u.isPremium ? 'My Premium' : 'Upgrade to Premium') + '</b><small>' + (u.isPremium ? 'Membership card, usage and renewal' : 'No ads, 6 bot spaces, your own bot name') + '</small></div>' + ic('chevR', 'chev') + '</div>' +
          '<div class="row tap" data-go="notifs"><div class="ri" style="--a:#60a5fa;--b:#2563eb">' + ic('bell') + '</div><div class="rt"><b>Notifications</b><small>' + (u.unreadNotifs > 0 ? u.unreadNotifs + ' unread' : 'You are all caught up') + '</small></div>' + ic('chevR', 'chev') + '</div>' +
          '<div class="row tap" data-aks><div class="ri" style="--a:#c084fc;--b:#7c3aed">' + ic('key') + '</div><div class="rt"><b>API keys</b><small>Create and manage your keys</small></div>' + ic('chevR', 'chev') + '</div>' +
          '<div class="row tap" data-go="api"><div class="ri" style="--a:#a78bfa;--b:#6d28d9">' + ic('code') + '</div><div class="rt"><b>Developers</b><small>API docs and a live test</small></div>' + ic('chevR', 'chev') + '</div>' +
          (u.isAdmin || u.adminRole === 'monitor' ? '<div class="row tap" data-admin><div class="ri" style="--a:#fbbf24;--b:#d97706">' + ic('shield') + '</div><div class="rt"><b>Admin panel</b><small>Users, servers, payments and settings</small></div>' + ic('chevR', 'chev') + '</div>' : '') + '</div>' +
        '<div class="card' + an + '" style="--i:3;margin-top:14px"><div class="pf-t">' + ic('link') + ' Bot number</div><div data-num></div></div>' +
        '<div class="card' + an + '" style="--i:4;margin-top:14px"><div class="pf-t">' + ic('gift') + ' Invite friends</div><div class="sub" style="margin-bottom:10px">When a friend creates an account with your link, it counts as your referral. Referral tasks in Tasks give you KH coins. <b>' + (u.referralCount || 0) + '</b> joined so far.</div><div class="pbar"><i style="width:' + prog + '%;background:linear-gradient(90deg,var(--p),var(--p2))"></i></div><div class="pf-ref" data-ref>' + esc(refLink) + '</div><button class="btn alt block tap" data-copyref>' + ic('share') + ' Share invite link</button></div>' +
        '<div class="sec"><h3>Appearance</h3></div>' + appearance(u) +
        '<div class="grp" style="margin-top:14px"><div class="row"><div class="rt"><b>Hide who I follow</b><small>Other users can\'t see your Following list</small></div><label class="sw"><input type="checkbox" data-pv="hideFollowing"' + (u.hideFollowing ? ' checked' : '') + '><i></i></label></div>' +
          '<div class="row"><div class="rt"><b>Hide my last active status</b><small>Others can\'t see when you were online — and you can\'t see theirs</small></div><label class="sw"><input type="checkbox" data-pv="hideLastActive"' + (u.hideLastActive ? ' checked' : '') + '><i></i></label></div>' +
          '<div class="row"><div class="rt"><b>Hide read receipts</b><small>No blue ticks when you read private messages — and you don\'t see when others read yours. Your views don\'t count in the community chat.</small></div><label class="sw"><input type="checkbox" data-pv="hideReadReceipts"' + (u.hideReadReceipts ? ' checked' : '') + '><i></i></label></div>' +
          '<div class="row"><div class="rt"><b>Hide my leaderboard badge</b><small>When you are in the top 10 of the gift leaderboard, the badge on your picture and the one by your name are not shown. You stay on the list.</small></div><label class="sw"><input type="checkbox" data-pv="hideLbBadge"' + (u.hideLbBadge ? ' checked' : '') + '><i></i></label></div></div>' +
        '<div class="sec"><h3>More</h3></div><div class="grp">' + links() + '</div>' +
        EH.adCard() +
        '<div class="btns" style="margin-top:22px"><button class="btn alt tap" data-logout>' + ic('logout') + ' Log out</button></div>' +
        '<div class="grp" style="margin-top:22px;border-color:rgba(239,68,68,.3)"><div class="row"><div class="rt"><b class="err">Delete my account</b><small data-delsub>' + (pending ? 'Your account will be permanently deleted on ' + EH.date(pending) + '.' : 'Permanently delete your account and all its data (7-day grace period).') + '</small></div><button class="btn danger sm tap" data-del>' + (pending ? 'Cancel deletion' : 'Delete') + '</button></div></div></div>';
      body.scrollTop = keep; first = false; wire(u); EH.mountAds(scr); viewers();
      EH.api('/api/users/' + encodeURIComponent(u.username), { auth: false }).then(function (r) { var d = r.d; if (d && d.success) { var q = function (s, v) { var e = $(s, body); if (e) e.textContent = EH.fmt(v); }; q('[data-fo]', d.user.followersCount); q('[data-fg]', d.user.followingCount); q('[data-lk]', d.user.likesCount); } });
    }
    function wire(u) {
      var on = function (s, fn) { var e = $(s, body); if (e) e.addEventListener('click', fn); };
      on('[data-pv]', function (e) { if (e.target.closest('[data-nopv]')) return; if (u.photo) EH.viewImg(u.photo); else if (u.self !== false && $('[data-photo]', body)) $('[data-photo]', body).click(); });
      on('.pf-cover', function (e) { if (e.target.closest('button,a,.pf-ctl')) return; if (u.hasCover) EH.viewImg('/api/users/' + encodeURIComponent(u.username) + '/cover?v=' + (u.coverAt || 0)); });
      on('[data-edit]', editProfile); on('[data-cover]', coverSheet); on('[data-buy]', EH.openBuyCoins); on('[data-gift]', function () { EH.openGift(); }); on('[data-redeem]', EH.openRedeem); on('[data-chist]', function () { EH.openCoinHistory(); }); on('[data-aks]', apiKeys);
      on('[data-copyref]', function () { var l = location.origin + '?ref=' + u.referralId; if (window.EHGift && EHGift.shareLink) EHGift.shareLink(l); else EH.copy(l, 'Invite link copied!'); });
      on('[data-logout]', function () { EH.confirm({ title: 'Log out?', text: 'You can sign back in any time.', ok: 'Log out' }).then(function (y) { if (y) EH.logout(); }); });
      $$('[data-fl]', body).forEach(function (e) { e.onclick = function () { followList(u.username, e.dataset.fl); }; });
      numberCard($('[data-num]', body)); wireTheme();
      var ph = $('[data-photo]', body); if (ph) ph.onchange = function () {
        var f = ph.files && ph.files[0]; ph.value = ''; if (!f) return;
        EH.toast('Uploading photo…');
        photoBlob(f).then(function (blob) {
          var fd = new FormData(); fd.append('photo', blob, 'photo.jpg');
          return EH.api('/api/profile/photo', { method: 'POST', body: fd, timeout: 60000 }).then(function (r) {
            var x = (r && r.d) || {};
            if (!x.success) return EH.toast(x.error || 'Upload failed — try a JPG or PNG picture', 'er');
            u.photo = x.photo || x.avatar; u.avatar = u.photo; u.photoAt = x.photoAt;
            if (EH.user) { EH.user.photo = u.photo; EH.user.avatar = u.photo; }
            EH.setUser(u); EH.toast('Photo updated!', 'ok');
          });
        }, function () { EH.toast('That picture could not be read — try a JPG or PNG', 'er'); });
      };
      $$('[data-ac]', body).forEach(function (b) { b.onclick = function () { var k = b.dataset.ac; if ((k === 'gold' || k === 'aurora') && !u.isPremium) return EH.openPremium();
        EH.ls.set('eh_accent', k); u.accentColor = k; EH.setUser(u); EH.api('/api/profile/accent', { method: 'POST', body: { accentColor: k } }).then(function (r) { if (!r.d.success) EH.toast(r.d.error || 'Failed to save colour', 'er'); }); }; });
      $$('[data-pv]', body).forEach(function (c) { c.onchange = function () { var key = c.dataset.pv; EH.swSave(c, 'pv:' + key, function (v) { var o = {}; o[key] = v; return EH.api('/api/profile/privacy', { method: 'POST', body: o }).then(function (r) { if (!r.d || !r.d.success) throw new Error((r.d && r.d.error) || 'Failed'); u[key] = v; EH.setUser(u); if (key === 'hideLbBadge' && window.EHGift && EHGift.refreshRanks) EHGift.refreshRanks(); }); }, function (v) { return v ? 'Hidden' : 'Visible to everyone'; }); }; });
      on('[data-del]', function () {
        if (u.scheduledDeletionAt) return EH.confirm({ title: 'Cancel the deletion?', text: 'Your account will be kept.', ok: 'Keep my account' }).then(function (y) { if (y) EH.api('/api/profile/delete-cancel', { method: 'POST', body: {} }).then(function (r) { if (r.d.success) { EH.toast('Account deletion cancelled', 'ok'); EH.refreshUser(); } else EH.toast(r.d.error || 'Failed', 'er'); }); });
        var want = 'DELETE ' + u.username + ' ACCOUNT', s = EH.sheet({ title: 'Delete my account', html: '<div class="sub" style="margin-bottom:12px">Your account and all its data will be permanently deleted after 7 days. You can cancel any time before then.</div><label class="fld"><span>Type <b style="color:var(--tx)">' + esc(want) + '</b> to confirm</span><input class="inp" data-c placeholder="' + esc(want) + '" autocapitalize="characters" autocomplete="off"></label><button class="btn danger block tap" data-go>' + ic('trash') + ' Delete my account</button>' });
        $('[data-go]', s.el).onclick = function (e) { var b = e.currentTarget; b.classList.add('busy'); EH.api('/api/profile/delete-request', { method: 'POST', body: { confirm: $('[data-c]', s.el).value.trim() } }).then(function (r) { b.classList.remove('busy'); if (r.d.success) { s.close(); EH.toast('Account deletion scheduled. You can cancel within 7 days.', 'ok'); EH.refreshUser(); } else EH.toast(r.d.error || 'Failed', 'er'); }); };
      });
    }
    /* repaint only when something this page shows really changed (no flash, no replayed animation) */
    function again() { if (document.activeElement && body.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; if (sig(EH.user) !== last) paint(); }
    paint(); var off = EH.on('user', again), off2 = EH.on('logout', paint);
    EH.ptr(scr, body, function () { return EH.refreshUser(); });
    return { show: function () { if (EH.token) EH.refreshUser(); EH.syncBots && EH.syncBots().then(again); }, destroy: function () { off(); off2(); } };
  } });

  /* ───── find users + someone else's profile ───── */
  EH.screen('users', { mount: function (scr) {
    var f = EH.frame(scr, { bar: 'push', title: 'Find users' }), body = f.body, tm;
    body.innerHTML = '<div class="inwrap"><span class="pre">' + ic('search') + '</span><input class="inp" data-q placeholder="Search by username" autocapitalize="none" autocomplete="off"></div><div data-res style="margin-top:14px"><div class="empty"><div class="ei">' + ic('search') + '</div><b>Find people</b><p>Type at least 2 letters of a username.</p></div></div>';
    var q = $('[data-q]', body), res = $('[data-res]', body);
    q.oninput = function () { clearTimeout(tm); var v = q.value.trim(); if (v.length < 2) return; res.innerHTML = '<div class="spinner"></div>';
      tm = setTimeout(function () { EH.api('/api/users/search?q=' + encodeURIComponent(v), { auth: false }).then(function (r) { var d = r.d; if (!d.success) { res.innerHTML = '<div class="empty"><b>' + esc(d.error || 'Search failed') + '</b></div>'; return; } if (!d.users || !d.users.length) { res.innerHTML = '<div class="empty"><b>No users found</b></div>'; return; }
        res.innerHTML = '<div class="grp">' + d.users.map(function (u) { return '<div class="row tap" data-u="' + esc(u.username) + '">' + EH.avatar(u, '') + '<div class="rt"><b>' + esc(nameOf(u)) + ' ' + EH.badges(u, 14) + '</b><small>@' + esc(u.username) + '</small></div>' + ic('chevR', 'chev') + '</div>'; }).join('') + '</div>';
        $$('[data-u]', res).forEach(function (e) { e.onclick = function () { EH.go('user/' + e.dataset.u); }; }); }); }, 380); };
    setTimeout(function () { q.focus(); }, 380); return {};
  } });
  EH.screen('user', { mount: function (scr, name) {
    var f = EH.frame(scr, { bar: 'push', title: '@' + name }), body = f.body; body.classList.add('pfb'); body.innerHTML = '<div class="skb" style="height:150px;border-radius:0"></div><div class="skb" style="height:80px;margin:14px 16px"></div>';
    function load() {
      EH.api('/api/users/' + encodeURIComponent(name), { auth: !!EH.token }).then(function (r) {
        var d = r.d; if (!d.success) { body.innerHTML = '<div class="empty"><div class="ei">' + ic('user') + '</div><b>' + esc(d.error || 'User not found') + '</b></div>'; return; } var u = d.user;
        var stat = function (n, l, k, st) { return '<div' + (k ? ' class="tap" data-fl="' + k + '"' : '') + (st ? ' data-st="' + st + '"' : '') + '><b>' + EH.fmt(n) + '</b><span>' + l + '</span></div>'; };
        body.innerHTML = head(u, { self: false, sub: u.isAI ? ' · <span class="okc">Online</span>' : u.active ? ' · <span class="okc">Active now</span>' : '' }) +
          (u.isAI ? '<div class="pf-pad"><div class="btns" style="margin:14px 0 4px"><button class="btn tap" data-msgai>' + ic('robot') + ' Ask AI</button></div></div>' : u.isSelf ? '' : '<div class="pf-pad"><div class="btns pf-btns" style="margin:14px 0 4px"><button class="btn tap ' + (u.isFollowing ? 'alt' : '') + '" data-follow style="flex:2">' + ic(u.isFollowing ? 'check' : 'plus') + ' ' + (u.isFollowing ? 'Following' : 'Follow') + '</button>' + (u.dmable ? '<button class="btn alt tap" data-dm aria-label="Message">' + ic('send') + ' Message</button>' : '') + '<button class="btn alt tap pf-like' + (u.likedByMe ? ' on' : '') + '" data-like aria-label="Like">' + ic('heart') + '</button><button class="btn alt tap" data-gift aria-label="Gift">' + ic('gift') + '</button></div></div>') +
          (u.isAI ? '' : '<div class="pf-stats">' + stat(u.followersCount, 'Followers', 'followers', 'followers') + (u.hideFollowing && !u.isSelf ? '' : stat(u.followingCount, 'Following', 'following')) + stat(u.likesCount, 'Likes', null, 'likes') + stat(u.botCount, u.botCount === 1 ? 'Bot' : 'Bots') + '</div>') +
          (u.isAI ? '' : '<div class="pf-pad"><div class="grp" style="margin-top:14px">' + (u.lastActiveText ? '<div class="row"><div class="ri" style="--a:#60a5fa;--b:#2563eb">' + ic('clock') + '</div><div class="rt"><small>Last seen</small><b>' + (u.active ? 'Active now' : esc(u.lastActiveText)) + '</b></div></div>' : '') +
            '<div class="row tap" data-reposts><div class="ri" style="--a:#4ade80;--b:#16a34a"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></div><div class="rt"><small>Reposts</small><b>' + EH.fmt(u.repostsCount || 0) + ' from Announcements</b></div><span style="color:var(--t2)">' + ic('chevR') + '</span></div>' +
            '<div class="row"><div class="ri" style="--a:#c084fc;--b:#7c3aed">' + ic('cal') + '</div><div class="rt"><small>Joined</small><b>' + EH.date(u.createdAt) + '</b></div></div></div></div>');
        $$('[data-fl]', body).forEach(function (e) { e.onclick = function () { followList(u.username, e.dataset.fl); }; });
        var rpo = $('[data-reposts]', body); if (rpo) rpo.onclick = function () { EH.go('ann-reposts/' + encodeURIComponent(u.username)); };
        var dm = $('[data-dm]', body); if (dm) dm.onclick = function () { if (EH.needLogin('Sign in to send a message.')) return; EH.go(EH.user && EH.user.isAdmin ? 'dm/' + u.uid : 'dm/me' + (u.adminId ? '-' + u.adminId : '')); };
        var ma = $('[data-msgai]', body); if (ma) ma.onclick = function () { EH.go('ai'); };
        /* Follow / Like change at once and are saved in the background; when saving fails it goes back and says why */
        var bump = function (st, by) { var b = $('[data-st="' + st + '"] b', body); if (b) { var n = (st === 'likes' ? u.likesCount : u.followersCount) + by; if (st === 'likes') u.likesCount = n; else u.followersCount = n; b.textContent = EH.fmt(Math.max(0, n)); } };
        var paintF = function (fo) { fo.classList.toggle('alt', !!u.isFollowing); fo.innerHTML = ic(u.isFollowing ? 'check' : 'plus') + ' ' + (u.isFollowing ? 'Following' : 'Follow'); };
        var paintL = function (lk) { lk.classList.toggle('on', !!u.likedByMe); if (u.likedByMe) { lk.classList.remove('pop'); void lk.offsetWidth; lk.classList.add('pop'); } };
        var syncer = function (kind, key, paint, st, verb) {
          var busy = false, want = null;
          return function (btn) {
            if (EH.needLogin(kind === 'follow' ? 'Sign in to follow people.' : 'Sign in to like profiles.')) return;
            u[key] = !u[key]; paint(btn); bump(st, u[key] ? 1 : -1); want = u[key];
            if (busy) return;   // the newest choice is sent when the one on its way is back
            (function send() {
              busy = true; var asked = want;
              EH.api('/api/users/' + encodeURIComponent(u.username) + '/' + kind, { method: 'POST', body: { want: asked } }).then(function (r) {
                var d = r.d || {}; busy = false;
                if (!d.success) { if (u[key] === asked) { u[key] = !asked; paint(btn); bump(st, asked ? -1 : 1); } want = null; EH.toast('Couldn\'t ' + (asked ? verb : 'un' + verb) + ': ' + (d.error || 'no connection — try again'), 'er'); return; }
                if (want !== null && want !== asked) send(); else want = null;
              });
            })();
          };
        };
        var fo = $('[data-follow]', body); if (fo) { var tf = syncer('follow', 'isFollowing', paintF, 'followers', 'follow'); fo.onclick = function () { tf(fo); }; }
        var lk = $('[data-like]', body); if (lk) { var tl = syncer('like', 'likedByMe', paintL, 'likes', 'like'); lk.onclick = function () { tl(lk); }; }
        var gf = $('[data-gift]', body); if (gf) gf.onclick = function () { EH.openGift(u.username); };
        var pv = $('[data-pv]', body); if (pv) pv.addEventListener('click', function () { if (u.photo) EH.viewImg(u.photo); });
        var cv = $('.pf-cover', body); if (cv) cv.addEventListener('click', function () { if (u.hasCover) EH.viewImg('/api/users/' + encodeURIComponent(u.username) + '/cover?v=' + (u.coverAt || 0)); });
      });
    }
    load(); return {};
  } });
})();
