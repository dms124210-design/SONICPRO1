/* M-Pesa payments (Kenya). One sheet used by Premium, coins and anything else:
   the buyer sends the exact amount to the number in config.js, types the M-Pesa
   transaction code from the SMS and waits for the owner to confirm it. */
(function () {
  var EH = window.EH;
  if (!EH) return;
  var $ = EH.$, $$ = EH.$$, ic = EH.ic, esc = EH.esc;

  EH.MPESA_CURRENCY = 'KSh';
  EH.money = function (amount, symbol) { return (symbol || 'KSh ') + Number(amount || 0).toLocaleString('en-US'); };
  var stepsHtml = function (steps) {
    return '<div class="card" style="font-size:13px;line-height:1.6">' + (steps || []).map(function (t, i) {
      return '<div style="display:flex;gap:9px;margin:6px 0"><b style="color:#f5b417">' + (i + 1) + '.</b><span>' + esc(t) + '</span></div>';
    }).join('') + '</div>';
  };

  /* p = { amount, symbol, item, reference, mpesa, onPaid, title } */
  EH.openMpesaPay = function (p) {
    p = p || {};
    var m = p.mpesa || {}, ref = p.reference || m.reference || '', symbol = p.symbol || m.symbol || 'KSh ';
    var amount = Number(p.amount || m.amount || 0), payTo = m.payTo || m.number || '';
    var s = EH.sheet({ title: p.title || 'Pay with M-Pesa', html:
      '<div class="card" style="text-align:center;margin-bottom:14px"><div class="note" style="margin:0">' + esc(p.item || 'Your payment') + '</div>' +
      '<div style="font-size:32px;font-weight:900;margin:6px 0 2px">' + esc(EH.money(amount, symbol)) + '</div>' +
      '<div class="note" style="margin:0">Reference ' + esc(ref) + '</div></div>' +
      (m.stk ? '<div class="card" style="border-color:rgba(52,211,153,.45);margin-bottom:14px;font-size:13px;line-height:1.5">An M-Pesa prompt was sent to your phone. Enter your PIN there, or follow the steps below.</div>' : '') +
      '<div class="card" style="margin-bottom:14px"><div class="note" style="margin:0 0 6px">Send to this M-Pesa number</div>' +
      '<div class="row tap" data-cp-txt style="margin:0;padding:10px 0"><div class="rt"><b style="font-size:20px;letter-spacing:.02em">' + esc(payTo) + '</b><small>' + esc(m.account || 'SONIC PRO') + ' · ' + esc(m.method || 'M-Pesa') + '</small></div>' + ic('copy') + '</div>' +
      '<div class="note" style="margin:0">Tap the number to copy it.</div></div>' +
      stepsHtml(m.steps) +
      '<label class="fld" style="margin-top:14px"><span>M-Pesa transaction code</span><input class="inp" data-code autocapitalize="characters" autocomplete="off" placeholder="e.g. SJK4X8Y2Z1"></label>' +
      '<div class="note" style="margin:-4px 4px 14px">' + esc(m.codeHint || 'The 10-character code in the M-Pesa SMS, not your PIN.') + '</div>' +
      '<div data-out></div>' +
      '<button class="btn gold block tap" data-sent>' + ic('check') + ' I have paid</button>' +
      '<button class="btn ghost block tap" style="margin-top:8px" data-later>Pay later</button>' });
    var box = s.el, code = $('[data-code]', box), out = $('[data-out]', box), btn = $('[data-sent]', box), timer = null;
    var stop = function () { if (timer) { clearInterval(timer); timer = null; } };
    var done = function (payment) {
      stop();
      box.innerHTML = '<div style="text-align:center;padding:8px 4px 6px"><div style="font-size:46px">✅</div><h2 style="margin:8px 0 6px">Payment confirmed</h2>' +
        '<div class="sub">' + esc(EH.money(payment.amount || amount, payment.symbol || symbol)) + ' · ' + esc(payment.item || p.item || '') + (payment.receipt ? ' · ' + esc(payment.receipt) : '') + '</div>' +
        '<button class="btn gold block tap" style="margin-top:16px" data-close>Done</button></div>';
      $('[data-close]', box).onclick = function () { s.close(); };
      EH.buzz && EH.buzz(30);
      if (EH.refreshUser) EH.refreshUser();
      if (p.onPaid) p.onPaid(payment);
    };
    var poll = function () {
      stop();
      timer = setInterval(function () {
        if (!ref) return stop();
        EH.api('/api/payments/status/' + encodeURIComponent(ref)).then(function (r) {
          var pay = (r.d || {}).payment; if (!pay) return;
          if (pay.status === 'paid') done(pay);
          else if (pay.status === 'failed') {
            stop();
            out.innerHTML = '<div class="card err" style="margin-bottom:12px">' + esc(pay.reason || 'That payment was not confirmed.') + '</div>';
            btn.disabled = false;
          }
        });
      }, 6000);
    };
    if (ref) poll();
    $('[data-later]', box).onclick = function () { stop(); s.close(); EH.toast('You can finish this payment from Profile → Coins whenever you are ready.', ''); };
    btn.onclick = function () {
      var c = (code.value || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{8,16}$/.test(c)) return EH.toast('Type the M-Pesa transaction code from the SMS (not your PIN).', 'er');
      btn.classList.add('busy'); btn.disabled = true;
      EH.api('/api/mpesa/pay-with-pin', { method: 'POST', body: { checkoutId: ref, reference: ref, receiptCode: c } }).then(function (r) {
        var x = r.d || {}; btn.classList.remove('busy');
        if (x.success && x.status === 'completed' && x.payment) return done(x.payment);
        if (!x.success) { btn.disabled = false; out.innerHTML = '<div class="card err" style="margin-bottom:12px">' + esc(x.error || 'Could not send the code') + '</div>'; return; }
        btn.hidden = true; code.disabled = true;
        out.innerHTML = '<div class="card" style="margin-bottom:12px;border-color:rgba(52,211,153,.45);font-size:13px;line-height:1.55"><b>Code received — thank you.</b><br>' +
          'Coins or Premium are added as soon as the owner confirms the payment (usually within a few minutes). This screen updates by itself.</div>';
        poll();
      });
    };
    return s;
  };

  /* ───── Premium: KSh 69 for 1 month, KSh 140 for 2 months ───── */
  EH.openPremPay = function (o) {
    o = o || {};
    var botNum = o.bot ? String(o.number || '').replace(/\D/g, '') : '';
    if (EH.needLogin('Sign in to get Premium.')) return;
    var s = EH.sheet({ title: botNum ? 'Upgrade +' + botNum : 'Get Premium', html: '<div class="spinner"></div>' }), box = s.el;
    EH.api('/api/premium/pay-info').then(function (r) {
      var d = r.d || {};
      if (!r.ok || !d.success) { s.close(); EH.toast('Could not open payment — try again', 'er'); return; }
      var month = Number(d.price || 69), prices = d.prices || { 1: month, 2: 140 }, max = Number(d.maxMonths || 2), symbol = d.symbol || 'KSh ';
      var st = { months: 1, gift: !!botNum || !!o.another };
      var renew = function () { return !st.gift && !!d.premiumUntil && Date.parse(d.premiumUntil) > Date.now(); };
      box.innerHTML =
        '<div class="sub" data-sub style="margin-bottom:14px"></div>' +
        (d.paymentsOff ? '<div class="card" style="border-color:rgba(245,158,11,.45);margin-bottom:14px;font-size:13px;color:#fbbf24">Payments are switched off for a moment. Please try again later.</div>' : '') +
        (botNum ? '<div class="card" style="display:flex;align-items:center;gap:12px;margin-bottom:14px"><div class="ri" style="--a:#34d399;--b:#059669">' + ic('robot') + '</div><div class="rt"><small style="display:block;font-size:11px;font-weight:800;letter-spacing:.1em;color:var(--t2)">UPGRADING THIS BOT</small><b style="font-size:17px">+' + esc(botNum) + '</b></div></div>' : '') +
        '<label class="fld"' + (botNum ? ' hidden' : '') + '><span data-lbl>WhatsApp number to make Premium</span><input class="inp" data-num inputmode="numeric" placeholder="e.g. 254726476468" autocomplete="off"></label>' +
        '<label class="fld"><span>Country</span><select class="inp" data-cty>' + (d.options || []).map(function (c) {
          return '<option value="' + esc(c.id) + '"' + '>' + c.flag + ' ' + esc(c.country) + (c.live ? ' — M-Pesa' : ' — Coming soon') + '</option>';
        }).join('') + '</select></label>' +
        '<div class="fld"><span>For how long</span><div class="seg" data-months>' + [1, 2].filter(function (n) { return n <= max; }).map(function (n) {
          return '<button type="button" data-n="' + n + '" class="' + (n === 1 ? 'on' : '') + '">' + n + ' month' + (n === 1 ? '' : 's') + ' · ' + esc(symbol) + Number(prices[n] || (month * n)).toLocaleString() + '</button>';
        }).join('') + '</div></div>' +
        '<div class="card" data-renew hidden style="margin-bottom:14px;font-size:13px;line-height:1.5"></div>' +
        '<div class="card" data-already hidden style="margin-bottom:14px;font-size:13px;line-height:1.5;border-color:rgba(245,180,23,.45)"></div>' +
        '<div class="card" style="text-align:center;margin-bottom:14px"><div style="font-size:30px;font-weight:800" data-total></div><div class="sub" data-for></div><div class="note" data-methods>Pay with M-Pesa to ' + esc(d.mpesaNumber || '') + '</div></div>' +
        '<button class="btn gold block tap" data-go-pay>' + ic('lock') + ' <span data-paytxt>Pay with M-Pesa</span></button>' +
        '<button class="btn ghost block tap" data-gift style="margin-top:8px"></button><div class="note" style="text-align:center" data-giftsub></div>' +
        '<div class="note" style="text-align:center">Other countries are coming soon.</div>';
      var num = $('[data-num]', box), cty = $('[data-cty]', box);
      var countryOpt = function () { return (d.options || []).filter(function (c) { return c.id === cty.value; })[0] || (d.options || [])[0] || { id: 'KE', symbol: 'KSh ', month: month, live: true }; };
      var localPremiumPrice = function (n) { var c = countryOpt(); return Math.ceil(Number(prices[n] || month * n) * Number(c.month || month) / month); };
      num.value = botNum || String(o.prefill || '').replace(/\D/g, '') || (o.another ? '' : d.number || '');
      if (botNum) num.readOnly = true;
      var firstLive = (d.options || []).filter(function (c) { return c.live; })[0];
      cty.value = (d.options || []).some(function (c) { return c.id === (EH.payGuess ? EH.payGuess() : 'KE'); }) ? EH.payGuess() : ((firstLive && firstLive.id) || 'KE');
      function ui() {
        var g = st.gift, rn = renew(), n = st.months, total = localPremiumPrice(n), localSymbol = countryOpt().symbol || symbol;
        $('[data-sub]', box).textContent = botNum ? 'Only +' + botNum + ' gets Premium. Your own account stays exactly as it is.'
          : g ? 'Their number gets Premium. Nothing changes on your account.'
            : rn ? 'You are Premium. Renewing adds more time after your current Premium ends.'
              : 'Pay with M-Pesa and your Premium turns on by itself once the payment is confirmed.';
        $('[data-lbl]', box).textContent = g ? 'Their WhatsApp number (with country code)' : rn ? 'Your Premium number' : 'WhatsApp number to make Premium';
        num.readOnly = !!botNum || (rn && !!d.number);
        num.placeholder = g ? 'Their number, e.g. 254712345678' : 'e.g. 254726476468';
        $('[data-paytxt]', box).textContent = (botNum ? 'Pay to upgrade +' + botNum : g ? 'Pay for their Premium' : rn ? 'Renew with M-Pesa' : 'Pay with M-Pesa');
        $('[data-gift]', box).textContent = g ? 'Buying for yourself instead?' : 'Buying for someone else?';
        $('[data-giftsub]', box).textContent = g ? 'Go back to paying for your own number.' : 'Pay for another person\'s number — it won\'t be linked to your account.';
        $('[data-gift]', box).hidden = !!botNum; $('[data-giftsub]', box).hidden = !!botNum;
        $('[data-total]', box).textContent = EH.money(total, localSymbol);
        $$('[data-months] button', box).forEach(function (mb) { var mn = Number(mb.dataset.n); mb.textContent = mn + ' month' + (mn === 1 ? '' : 's') + ' · ' + localSymbol + localPremiumPrice(mn).toLocaleString(); });
        $('[data-methods]', box).textContent = countryOpt().live ? 'Pay with M-Pesa to ' + (d.mpesaNumber || '') : 'Payments for ' + countryOpt().country + ' are coming soon.';
        $('[data-for]', box).textContent = 'for ' + n + ' month' + (n === 1 ? '' : 's') + ' of Premium';
        var rb = $('[data-renew]', box); rb.hidden = !rn;
        if (rn) {
          var from = new Date(d.premiumUntil), to = new Date(from.getTime() + n * 30 * 86400000);
          rb.innerHTML = '<b>Your Premium is active until ' + EH.date(from) + '.</b> Renewing now does not cut it short — the new time starts when this one ends.<div class="note">Renewal ends ' + EH.date(to) + '. It does not renew by itself after that.</div>';
        }
      }
      $$('[data-months] button', box).forEach(function (b) { b.onclick = function () { st.months = Number(b.dataset.n); $$('[data-months] button', box).forEach(function (x) { x.classList.toggle('on', x === b); }); ui(); }; });
      cty.onchange = function () { ui(); var pbtn = $('[data-go-pay]', box); if (pbtn) pbtn.disabled = !!d.paymentsOff || !countryOpt().live || countryOpt().id !== 'KE'; };
      var chkT = null, already = $('[data-already]', box);
      var chk = function () {
        clearTimeout(chkT); var n0 = (num.value || '').replace(/\D/g, '');
        if (n0.length < 8 || renew() || !EH.token) { already.hidden = true; return; }
        chkT = setTimeout(function () {
          EH.api('/api/premium/check?number=' + encodeURIComponent(n0)).then(function (r) {
            if ((num.value || '').replace(/\D/g, '') !== n0) return; var x = r.d || {};
            if (x.premium) { already.innerHTML = ic('crown') + ' <b>This number is already Premium</b>' + (x.until ? ' (until ' + EH.date(x.until) + ')' : '') + '. Paying again will <b>renew</b> it — the new time is added after the current Premium ends.'; already.hidden = false; }
            else already.hidden = true;
          });
        }, 500);
      };
      num.addEventListener('input', chk); chk();
      $('[data-gift]', box).onclick = function () {
        if (botNum) return;
        st.gift = !st.gift;
        if (st.gift && d.number && num.value.replace(/\D/g, '') === d.number) num.value = '';
        if (!st.gift && d.number) num.value = d.number;
        ui(); if (st.gift) setTimeout(function () { num.focus(); }, 200);
      };
      var pay = $('[data-go-pay]', box); if (d.paymentsOff || !countryOpt().live || countryOpt().id !== 'KE') pay.disabled = true;
      pay.onclick = function () {
        if (countryOpt().id !== 'KE' || !countryOpt().live) return EH.toast('Payments in ' + countryOpt().country + ' are not enabled yet.', 'er');
        var number = (num.value || '').replace(/\D/g, '');
        if (!number) return EH.toast(st.gift ? 'Enter their WhatsApp number with the country code' : 'Enter the WhatsApp number with the country code', 'er');
        if (number.charAt(0) === '0') return EH.toast(number.length === 10 ? 'Start with the country code instead of 0 — ' + number + ' becomes 254' + number.slice(1) : 'Start with the country code, not 0 (for example 254712345678)', 'er');
        if (!/^254\d{9}$/.test(number)) return EH.toast('M-Pesa is live for Kenyan numbers only (2547XXXXXXXX). Other countries are coming soon.', 'er');
        pay.classList.add('busy'); pay.disabled = true;
        EH.api('/api/premium/pay/initiate', { method: 'POST', body: { country: 'KE', months: st.months, number: number, bind: !st.gift, app: true } }).then(function (r) {
          var x = r.d || {}; pay.classList.remove('busy'); pay.disabled = false;
          if (!x.success) return EH.toast(x.error || 'Could not start the payment', 'er');
          if (!x.mpesa) return EH.toast('Could not start the payment', 'er');
          s.close();
          EH.openMpesaPay({ amount: x.amount, symbol: x.symbol, item: x.payment && x.payment.item, reference: x.reference || x.checkoutId, mpesa: x.mpesa, onPaid: function () { EH.premCache = null; } });
        });
      };
      ui();
    });
    return s;
  };

  /* ───── Coins: KSh packages, paid with M-Pesa ───── */
  EH.openBuyCoins = function () {
    if (EH.needLogin('Sign in to buy coins.')) return;
    var s = EH.sheet({ title: 'Buy KH coins', html: '<div class="spinner"></div>' }), box = s.el;
    EH.api('/api/coins/packages').then(function (r) {
      var d = r.d || {};
      if (!r.ok || !d.success) { s.close(); EH.toast('Could not load coin packages', 'er'); return; }
      var packs = d.packages || [], options = d.options || [], rate = Number((d.custom && d.custom.ratePerCoin) || 2), min = Number((d.custom && d.custom.minCoins) || 5);
      var country = EH.payGuess ? EH.payGuess() : 'KE';
      if (!options.some(function (o) { return o.id === country; })) country = 'KE';
      var chosen = function () { return options.filter(function (o) { return o.id === country; })[0] || options[0] || { id: 'KE', country: 'Kenya', symbol: 'KSh ', month: 69, base: 69, live: true }; };
      var symbol = chosen().symbol || 'KSh ', sel = null;
      var localPrice = function (ksh) { var o = chosen(); return Math.ceil(Number(ksh || 0) * Number(o.month || 69) / Number(o.base || 69)); };
      box.innerHTML =
        '<div class="sub" style="margin-bottom:14px">Coins pay for extra reacts, votes, bot slots and more.</div>' +
        '<label class="fld"><span>Country and currency</span><select class="inp" data-country>' + options.map(function (o) { return '<option value="' + esc(o.id) + '">' + o.flag + ' ' + esc(o.country) + ' — ' + esc(o.currency || '') + '</option>'; }).join('') + '</select></label>' +
        '<div class="note" data-country-note style="margin:-5px 4px 12px"></div>' +
        '<div class="pkgs" data-pk>' + packs.map(function (p, i) {
          return '<button type="button" class="pkg tap" data-i="' + i + '"><b><span class="coin">KH</span>' + Number(p.coins).toLocaleString() + '</b><small data-ksh="' + Number(p.price || p.nairaPrice || 0) + '">' + esc(symbol) + localPrice(p.price || p.nairaPrice || 0).toLocaleString() + '</small></button>';
        }).join('') + '</div>' +
        '<label class="fld" style="margin-top:14px"><span>Or a custom amount</span><input class="inp" data-custom type="number" inputmode="numeric" placeholder="Number of coins (min ' + min + ')"></label>' +
        '<div class="note" data-cprice style="margin:-6px 4px 14px;text-align:right"></div>' +
        '<div class="card" style="text-align:center;margin-bottom:14px"><div style="font-size:26px;font-weight:800" data-total>—</div><div class="sub" data-for>Choose a package</div></div>' +
        (d.paymentsOff ? '<div class="card" style="border-color:rgba(245,158,11,.45);margin-bottom:12px;font-size:13px;color:#fbbf24;text-align:center">Payments are turned off right now. Please check back later.</div>' : '') +
        '<button class="btn gold block tap" data-pay disabled>' + ic('lock') + ' Pay with M-Pesa</button>';
      var pay = $('[data-pay]', box), cust = $('[data-custom]', box), total = $('[data-total]', box), forEl = $('[data-for]', box), pr = $('[data-cprice]', box), countryIn = $('[data-country]', box);
      countryIn.value = country;
      function paintCountry() {
        var o = chosen(); symbol = o.symbol || 'KSh ';
        $$('[data-ksh]', box).forEach(function (el) { el.textContent = symbol + localPrice(el.dataset.ksh).toLocaleString(); });
        $('[data-country-note]', box).textContent = o.live && o.id === 'KE' ? 'Payments available in Kenya. Pay with M-Pesa to ' + (d.mpesaNumber || '') + '.' : 'Prices are shown in ' + (o.currency || 'local currency') + '. Payments for ' + o.country + ' are not enabled yet.';
      }
      countryIn.onchange = function () { country = countryIn.value; sel = null; cust.value = ''; pr.textContent = ''; paintCountry(); paint(); };
      function paint() {
        $$('.pkg', box).forEach(function (b) { b.classList.toggle('on', !!sel && sel.type === 'package' && Number(b.dataset.i) === sel.index); });
        total.textContent = sel ? EH.money(localPrice(sel.price), symbol) : '—';
        forEl.textContent = sel ? Number(sel.coins).toLocaleString() + ' KH coins' : 'Choose a package';
        pay.disabled = !sel || !!d.paymentsOff || !chosen().live || chosen().id !== 'KE';
      }
      $$('.pkg', box).forEach(function (b) {
        b.onclick = function () {
          var i = Number(b.dataset.i), p = packs[i];
          cust.value = ''; pr.textContent = '';
          sel = { type: 'package', index: i, coins: Number(p.coins) + Number(p.bonus || 0), price: Number(p.price || p.nairaPrice || 0) };
          paint();
        };
      });
      cust.oninput = function () {
        var n = parseInt(cust.value, 10);
        if (!n) { pr.textContent = ''; sel = null; paint(); return; }
        if (n < min) { pr.textContent = 'Min ' + min + ' coins'; sel = null; paint(); return; }
        var price = Math.ceil(n * rate);
        pr.textContent = '≈ ' + EH.money(localPrice(price), symbol);
        sel = { type: 'custom', coins: n, price: price };
        paint();
      };
      pay.onclick = function () {
        if (!sel) return;
        if (chosen().id !== 'KE' || !chosen().live) return EH.toast('Payments in ' + chosen().country + ' are not enabled yet.', 'er');
        pay.classList.add('busy'); pay.disabled = true;
        EH.api('/api/coins/topup/initiate', { method: 'POST', body: { coins: sel.coins, country: country, app: true } }).then(function (r) {
          var x = r.d || {}; pay.classList.remove('busy'); pay.disabled = false;
          if (!x.success) return EH.toast(x.error || 'Could not start the payment', 'er');
          if (!x.mpesa) return EH.toast('Could not start the payment', 'er');
          s.close();
          EH.openMpesaPay({ amount: x.amount, symbol: x.symbol, item: x.payment && x.payment.item, reference: x.reference || x.checkoutId, mpesa: x.mpesa });
        });
      };
      paintCountry(); paint();
    });
    return s;
  };
})();
