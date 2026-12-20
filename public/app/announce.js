/* Announcements: our official channel. Only full admins post (text + an optional picture); everyone can read, like, repost,
   share and comment (comments are on unless the admin turns them off for a post). New posts show as a +N badge on the
   floating megaphone button (tab screens) until the channel is opened. */
(function () {
  var EH = window.EH, $ = EH.$, $$ = EH.$$, ic = EH.ic, esc = EH.esc;
  var N = function (x) { x = +x || 0; return x >= 1e6 ? (x / 1e6).toFixed(1).replace('.0', '') + 'M' : x >= 1e3 ? (x / 1e3).toFixed(1).replace('.0', '') + 'K' : String(x); };
  var SVG = {
    mega: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 15-6v14L3 13z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/><path d="M21 9v6"/></svg>',
    repost: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    share: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/></svg>',
    more: '<svg class="i" viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    heartF: '<svg class="i" viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>'
  };

  /* the text: links clickable, *bold*, `commands` (tap to copy), bullets — same look as the AI replies */
  /* a YouTube link in a post with no picture: its thumbnail, played right in the post (nothing is stored, the video stays on YouTube) */
  function ytOf(t) { var m = /(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i.exec(String(t || '')); return m ? { id: m[1], sh: /youtube\.com\/shorts\//i.test(m[0]) } : null; }
  function ytHtml(t) { var y = ytOf(t); return y ? '<div class="an-yt' + (y.sh ? ' sh' : '') + '" data-ytv="' + y.id + '" role="button" aria-label="Play the video"><img src="https://i.ytimg.com/vi/' + y.id + '/hqdefault.jpg" alt="" loading="lazy"><span class="an-ytp"><svg viewBox="0 0 68 48" aria-hidden="true"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.5 8.5 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.5 8.5 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.5 8.5 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3z" fill="#f00"/><path d="M27 34V14l18 10z" fill="#fff"/></svg></span></div>' : ''; }
  function ytPlay(box) { var id = box.getAttribute('data-ytv'); box.onclick = null; box.classList.add('on'); box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0" title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>'; }
  function fmt(raw) {
    raw = String(raw || ''); var re = /((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]])/gi, out = '', last = 0, m;
    var md = function (t) { return EH.aiMd ? EH.aiMd(esc(t)) : esc(t); };
    while ((m = re.exec(raw))) { var u = /^www\./i.test(m[1]) ? 'https://' + m[1] : m[1]; out += md(raw.slice(last, m.index)) + '<a class="lk" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(m[1]) + '</a>'; last = m.index + m[1].length; }
    return out + md(raw.slice(last));
  }

  /* ── unread count (badge on the floating button) ── */
  var unread = 0, fab = null;
  function seenKey() { return 'eh_ann_seen'; }
  EH.annUnread = function () {
    var since = +(EH.ls.get(seenKey()) || 0);
    return EH.api('/api/ann/unread?since=' + since).then(function (r) { var d = r.d || {}; if (d.success) { unread = +d.count || 0; paintFab(); } return unread; });
  };
  function markSeen() {
    unread = 0; paintFab(); EH.ls.set(seenKey(), String(Date.now()));
    if (EH.token) EH.api('/api/ann/seen', { method: 'POST', body: {} });
  }
  function paintFab() {
    if (!fab) return; var n = $('.an-fab-n', fab);
    n.textContent = unread > 99 ? '99+' : '+' + unread; n.hidden = !unread; fab.classList.toggle('has', !!unread);
  }
  function mountFab() {
    if (fab || !document.body) return;
    fab = document.createElement('button'); fab.className = 'an-fab tap'; fab.setAttribute('aria-label', 'Announcements');
    fab.innerHTML = SVG.mega + '<span class="an-fab-n" hidden></span>';
    fab.onclick = function () { EH.buzz && EH.buzz(6); EH.go('ann'); };
    (document.getElementById('app') || document.body).appendChild(fab);
    paintFab();
  }
  function boot() { mountFab(); EH.annUnread(); setInterval(function () { if (!document.hidden) EH.annUnread(); }, 60000); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && fab) EH.annUnread(); });
  if (EH.on) { EH.on('user', function () { setTimeout(EH.annUnread, 400); }); EH.on('logout', function () { setTimeout(EH.annUnread, 400); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 900); }); else setTimeout(boot, 900);

  /* ── a picture made smaller before it is sent ── */
  function shrink(file, cb) {
    var rd = new FileReader();
    rd.onload = function () { var im = new Image(); im.onload = function () { var k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', 0.82), c.width, c.height); }; im.onerror = function () { cb(null); }; im.src = rd.result; };
    rd.readAsDataURL(file);
  }

  function card(p, canPost) {
    var by = p.by || {}, av = by.photo ? '<img src="' + esc(by.photo) + '" alt="" onerror="this.src=\'/img/logo/logo.png\'">' : '<img src="/img/logo/logo.png" alt="">';
    var ratio = p.imgW && p.imgH ? ' style="aspect-ratio:' + p.imgW + '/' + p.imgH + '"' : '';
    return '<article class="an-post rise' + (p.pinned ? ' pin' : '') + '" data-id="' + esc(p.id) + '">' +
      (p.pinned ? '<div class="an-pin">' + ic('pin') + ' Pinned</div>' : '') +
      '<div class="an-h"><span class="an-av">' + av + '</span><div class="an-who"><b>' + esc(by.username || 'SONIC PRO') + ' ' + (EH.vBadge ? EH.vBadge(14) : '') + (by.isAdmin ? '<span class="an-tag">Admin</span>' : '<span class="an-tag">User</span>') + '</b><small>' + EH.ago(p.createdAt) + (p.editedAt ? ' · edited' : '') + (p.no ? ' · #' + p.no : '') + '</small></div>' +
      '<button class="ibtn tap an-more" data-share aria-label="Share">' + SVG.share + '</button>' +
      (canPost ? '<button class="ibtn tap an-more" data-more aria-label="Post options">' + SVG.more + '</button>' : '') + '</div>' +
      (p.text ? '<div class="an-tx">' + fmt(p.text) + '</div>' : '') +
      (p.image ? '<div class="an-imgw"' + ratio + '><img class="an-img" data-img src="' + esc(p.image) + '" alt="" loading="lazy"></div>' : ytHtml(p.text)) +
      '<div class="an-acts">' +
        '<button class="an-a tap' + (p.liked ? ' on' : '') + '" data-like aria-label="Like">' + (p.liked ? SVG.heartF : ic('heart')) + '<span>' + N(p.likes) + '</span></button>' +
        '<button class="an-a tap rp' + (p.reposted ? ' on' : '') + '" data-repost aria-label="Repost">' + SVG.repost + '<span>' + N(p.reposts) + '</span></button>' +
        '<button class="an-a tap" data-com aria-label="Comments">' + ic('chat') + '<span>' + (p.commentsOn ? N(p.comments) : 'Off') + '</span></button>' +
        '<button class="an-a tap gift" data-gift aria-label="Send a gift">' + ic('gift') + '<span>' + (p.gifts ? N(p.gifts) : 'Gift') + '</span></button>' +
        '<button class="an-a tap tg" data-tg aria-label="Top gifters on this post">🏆' + (p.gifters ? '<span>' + N(p.gifters) + '</span>' : '') + '</button>' +
        '<span class="an-views">' + ic('eye') + ' ' + N(p.views) + '</span>' +
      '</div></article>';
  }

  /* someone's reposts (from the Reposts row on a profile): tap one to open it in the channel, marked */
  EH.screen('ann-reposts', { mount: function (scr, name) {
    var f = EH.frame(scr, { bar: 'push', title: 'Reposts', sub: '@' + name }), b = f.body, alive = true;
    b.innerHTML = '<div class="skb" style="height:110px;margin-bottom:12px"></div><div class="skb" style="height:110px"></div>';
    EH.api('/api/ann/reposts/' + encodeURIComponent(name)).then(function (r) {
      if (!alive) return; var d = r.d || {};
      if (!d.success) { b.innerHTML = '<div class="empty"><b>' + esc(d.error || 'Could not load') + '</b></div>'; return; }
      b.innerHTML = d.posts.length ? d.posts.map(function (p) {
        return '<button class="an-rp tap" data-go="' + esc(p.id) + '"><div class="an-rph">' + SVG.repost + ' Reposted ' + EH.ago(p.repostedAt) + '</div><div class="an-rpb">' + (p.image ? '<img src="' + esc(p.image) + '" alt="" loading="lazy">' : ytOf(p.text) ? '<img src="https://i.ytimg.com/vi/' + ytOf(p.text).id + '/hqdefault.jpg" alt="" loading="lazy">' : '') + '<div class="an-rpt">' + (p.text ? fmt(p.text) : '<i>Picture</i>') + '</div></div>' +
          '<div class="an-rpf">' + ic('heart') + ' ' + N(p.likes) + ' · ' + SVG.repost + ' ' + N(p.reposts) + ' · ' + ic('chat') + ' ' + N(p.comments) + '<span>' + EH.ago(p.createdAt) + '</span></div></button>';
      }).join('') : '<div class="empty"><div class="ei">' + SVG.repost + '</div><b>No reposts yet</b><p>Posts @' + esc(name) + ' reposts from Announcements show here.</p></div>';
      $$('[data-go]', b).forEach(function (x) { x.onclick = function (e) { if (e.target.closest('a,[data-cp-txt]')) return; EH.go('ann/' + x.dataset.go); }; });
    });
    return { destroy: function () { alive = false; } };
  } });

  EH.screen('ann', { mount: function (scr, arg) {
    var f = EH.frame(scr, { bar: 'push', title: 'Announcements', logo: true, verified: true, sub: 'Official updates', acts: '' }), b = f.body, alive = true;
    var posts = [], more = false, canPost = false, loading = false, jump = arg || '', tries = 0;
    b.innerHTML = '<div data-compose></div><div data-feed><div class="skb" style="height:150px;margin-bottom:12px"></div><div class="skb" style="height:150px"></div></div><div data-moreb></div>';

    function composer() {
      var box = $('[data-compose]', b); if (!canPost) { box.innerHTML = ''; return; }
      var pic = null, pw = 0, ph = 0;
      box.innerHTML = '<div class="card an-comp"><textarea class="inp" data-t rows="3" maxlength="4000" placeholder="Post an update to everyone…"></textarea>' +
        '<img data-prev alt="" class="an-cprev" hidden><div class="an-crow"><label class="btn alt sm tap">' + ic('image') + ' Picture<input type="file" accept="image/*" data-file hidden></label>' +
        '<label class="an-chk"><input type="checkbox" data-cm checked> Allow comments</label><button class="btn sm tap" data-post>' + ic('send') + ' Post</button></div></div>';
      $('[data-file]', box).onchange = function () { var fl = this.files && this.files[0]; if (!fl) return; shrink(fl, function (d, w, h) { if (!d) return EH.toast('Could not read that picture', 'er'); pic = d; pw = w; ph = h; var pv = $('[data-prev]', box); pv.src = d; pv.hidden = false; }); };
      $('[data-prev]', box).onclick = function () { pic = null; this.hidden = true; };
      $('[data-post]', box).onclick = function () {
        var btn = this, t = $('[data-t]', box).value.trim(); if (!t && !pic) return EH.toast('Write something or add a picture', 'er');
        btn.classList.add('busy');
        EH.api('/api/admin/ann', { method: 'POST', body: { text: t, image: pic, imgW: pw, imgH: ph, commentsOn: $('[data-cm]', box).checked }, timeout: 45000 }).then(function (r) {
          btn.classList.remove('busy'); var d = r.d || {}; if (!d.success) return EH.toast(d.error || 'Could not post', 'er');
          EH.toast('Posted — everyone sees +1', 'ok'); composer(); posts.unshift(d.post); paint();
        });
      };
    }
    function paint() {
      var feed = $('[data-feed]', b); if (!feed) return;
      feed.innerHTML = posts.length ? posts.map(function (p) { return card(p, canPost); }).join('') : '<div class="empty"><b>No announcements yet</b><p>New updates from the team will show here.</p></div>';
      if (EH.token) posts.forEach(function (p) { try { var k = 'sonic_ann_viewed_v1', seen = JSON.parse(localStorage.getItem(k) || '{}'); if (!seen[p.id]) { seen[p.id] = 1; localStorage.setItem(k, JSON.stringify(seen)); EH.api('/api/ann/posts/' + encodeURIComponent(p.id) + '/view', { method: 'POST', body: {} }); } } catch (_) {} });
      $('[data-moreb]', b).innerHTML = more ? '<button class="btn alt block tap" data-older>Show older posts</button>' : '';
      var ob = $('[data-older]', b); if (ob) ob.onclick = function () { load(false); };
      bind(feed);
      if (jump) {
        var el = feed.querySelector('[data-id="' + jump + '"]');
        if (el) { setTimeout(function () { EH.reveal(el, 'center'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }, 60); jump = ''; tries = 0; }
        else if (more && tries < 15) { tries++; setTimeout(function () { load(false); }, 50); }
        else { jump = ''; tries = 0; EH.toast('That post was deleted', ''); }
      }
    }
    function find(id) { return posts.filter(function (p) { return p.id === id; })[0]; }
    function bind(feed) {
      $$('.an-post', feed).forEach(function (el) {
        var id = el.dataset.id, p = find(id); if (!p) return;
        var lk = $('[data-like]', el), rp = $('[data-repost]', el);
        lk.onclick = function () { react(p, 'like', lk); };
        rp.onclick = function () { react(p, 'repost', rp); };
        $('[data-com]', el).onclick = function () { comments(p); };
        $('[data-share]', el).onclick = function () { share(p); };
        // a gift on a post goes to the admin who posted it; everyone who opens Announcements later sees it once
        $('[data-tg]', el).onclick = function () { if (window.EHGift) EHGift.openPostGifters(p.id); };
        $('[data-gift]', el).onclick = function () {
          if (!window.EHGift) return;
          EHGift.openPanel({ context: 'announcement', postId: p.id, postNo: p.no, onSent: function (ev) { p.gifts = (p.gifts || 0) + (ev.count || 1); var sp = $('[data-gift] span', el); if (sp) sp.textContent = N(p.gifts);
            // the 🏆 number: how many people have gifted this post now
            EH.api('/api/gifts/post/' + p.id, { auth: false }).then(function (r) { var d = r.d || {}; if (!d.success) return; p.gifters = d.count || 0; var t = $('[data-tg]', el); if (t) t.innerHTML = '🏆' + (p.gifters ? '<span>' + N(p.gifters) + '</span>' : ''); }); } });
        };
        var im = $('[data-img]', el); if (im) { im.onclick = function () { EH.sheet({ full: true, html: '<img src="' + esc(p.image) + '" alt="" style="width:100%;border-radius:12px">' }); }; im.ondblclick = function () { if (!p.liked) react(p, 'like', lk); }; }
        var yv = $('[data-ytv]', el); if (yv) yv.onclick = function () { ytPlay(yv); };
        var mo = $('[data-more]', el); if (mo) mo.onclick = function () { adminMenu(p); };
      });
    }
    function react(p, kind, btn) {
      if (EH.needLogin('Sign in to ' + (kind === 'like' ? 'like' : 'repost') + ' posts.')) return;
      var key = kind === 'like' ? 'liked' : 'reposted', cnt = kind === 'like' ? 'likes' : 'reposts';
      p[key] = !p[key]; p[cnt] = Math.max(0, p[cnt] + (p[key] ? 1 : -1)); redraw(p, btn, kind); EH.buzz && EH.buzz(p[key] ? 8 : 4);
      if (p[key]) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
      EH.api('/api/ann/posts/' + p.id + '/' + kind, { method: 'POST', body: {} }).then(function (r) {
        var d = r.d || {}; if (!d.success) { p[key] = !p[key]; p[cnt] = Math.max(0, p[cnt] + (p[key] ? 1 : -1)); redraw(p, btn, kind); return EH.toast(d.error || 'Could not save', 'er'); }
        p[key] = d.on; p[cnt] = d.count; redraw(p, btn, kind); if (kind === 'repost' && d.on) EH.toast('Reposted', 'ok');
      });
    }
    function redraw(p, btn, kind) {
      var on = kind === 'like' ? p.liked : p.reposted;
      btn.classList.toggle('on', on); btn.innerHTML = (kind === 'like' ? (on ? SVG.heartF : ic('heart')) : SVG.repost) + '<span>' + N(kind === 'like' ? p.likes : p.reposts) + '</span>';
    }
    function share(p) {
      var url = location.origin + '/?ann=' + p.id, text = String(p.text || 'SONIC PRO update').slice(0, 140);
      if (navigator.share) navigator.share({ title: 'SONIC PRO — Announcement', text: text, url: url }).catch(function () {}); else EH.copy(url, 'Link copied');
    }
    /* comments: a sheet with the list and a box at the bottom */
    function comments(p) {
      var s = EH.sheet({ title: 'Comments', full: true, html: '<div class="an-cl" data-cl><div class="skb" style="height:60px"></div></div>' +
        (p.commentsOn || canPost ? '<div class="an-rbar" data-rbar hidden></div><div class="an-cin"><textarea class="inp" data-ct rows="1" maxlength="500" placeholder="' + (EH.token ? 'Write a comment…' : 'Sign in to comment') + '"></textarea><button class="btn sm tap" data-cs aria-label="Send">' + ic('send') + '</button></div>' : '<div class="an-off">' + ic('lock') + ' Comments are turned off for this post.</div>') });
      var list = $('[data-cl]', s.el);
      var replyTo = null, byId = {}, all = [], openTh = {};
      /* threads: each first comment, then "View N replies" opens its replies (smaller, underneath). A reply to a reply stays in that thread. */
      function topOf(c) { var r = c.rootId, n = 0; while (r && byId[r] && byId[r].rootId && n++ < 6) r = byId[r].rootId; return r && byId[r] ? r : null; }
      function row(c, small) {
        var at = small && c.replyTo && byId[c.replyTo.id] && topOf(byId[c.replyTo.id]) ? '<b class="an-at">@' + esc(c.replyTo.username) + '</b> ' : '';
        return '<div class="an-c' + (small ? ' sm' : '') + '" data-cid="' + esc(c.id) + '"><span class="an-cav tap" data-u="' + esc(c.username) + '">' + (c.photo ? '<img src="' + esc(c.photo) + '" alt="" onerror="this.style.display=\'none\'">' : esc(String(c.username || '?')[0].toUpperCase())) + '</span>' +
          '<div class="an-cb"><div class="an-cm"><b class="tap" data-u="' + esc(c.username) + '">' + esc(c.name || c.username) + '</b>' + (EH.badges ? EH.badges({ verified: c.verified, isPremium: c.isPremium, isAdmin: c.isAdmin }, 12) : '') + (c.topGifter && window.EHGift ? ' ' + EHGift.topBadge() : '') + '<small>' + EH.ago(c.createdAt) + '</small>' +
          (c.canDelete ? '<button class="an-cdel tap" data-cdel aria-label="Delete">' + ic('trash') + '</button>' : '') + '</div>' +
          '<div class="an-ctx">' + at + esc(c.text) + '</div>' +
          '<div class="an-cacts"><button class="an-cl2 tap' + (c.liked ? ' on' : '') + '" data-clike>' + (c.liked ? SVG.heartF : ic('heart')) + '<span>' + (c.likes ? N(c.likes) : '') + '</span></button>' + (p.commentsOn || canPost ? '<button class="an-crb tap" data-crep>Reply</button>' : '') + '</div></div></div>';
      }
      function render(focusId) {
        byId = {}; all.forEach(function (c) { byId[c.id] = c; });
        var roots = all.filter(function (c) { return !topOf(c); });
        list.innerHTML = roots.length ? roots.map(function (r) {
          var kids = all.filter(function (c) { return topOf(c) === r.id; }), op = !!openTh[r.id];
          return '<div class="an-th">' + row(r, false) + (kids.length ? '<button class="an-vr tap" data-vr="' + esc(r.id) + '"><i></i>' + (op ? 'Hide replies' : 'View ' + kids.length + ' repl' + (kids.length === 1 ? 'y' : 'ies')) + '</button><div class="an-kids"' + (op ? '' : ' hidden') + '>' + kids.map(function (k) { return row(k, true); }).join('') + '</div>' : '') + '</div>';
        }).join('') : '<div class="empty" data-none><b>No comments yet</b><p>' + (p.commentsOn ? 'Be the first to share your thoughts.' : '') + '</p></div>';
        bindC();
        if (focusId) { var el = list.querySelector('[data-cid="' + focusId + '"]'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); } }
      }
      function setReply(c) {
        replyTo = c; var bar = $('[data-rbar]', s.el); if (!bar) return;
        if (!c) { bar.hidden = true; bar.innerHTML = ''; return; }
        bar.hidden = false; bar.innerHTML = '<span>Replying to <b>@' + esc(c.username) + '</b></span><button class="tap" data-rx aria-label="Cancel">' + ic('x') + '</button>';
        $('[data-rx]', bar).onclick = function () { setReply(null); };
        var t = $('[data-ct]', s.el); if (t) setTimeout(function () { t.focus(); }, 50);
      }
      function load2() {
        EH.api('/api/ann/posts/' + p.id + '/comments').then(function (r) {
          var d = r.d || {}; if (!d.success) { list.innerHTML = '<div class="empty"><b>Could not load the comments</b></div>'; return; }
          all = d.comments; render();
        });
      }
      function bindC() {
        $$('[data-u]', list).forEach(function (x) { x.onclick = function () { s.close(); EH.go('user/' + x.dataset.u); }; });
        $$('[data-vr]', list).forEach(function (x) { x.onclick = function () { openTh[x.dataset.vr] = !openTh[x.dataset.vr]; render(); }; });
        $$('[data-crep]', list).forEach(function (x) { x.onclick = function () { if (EH.needLogin('Sign in to reply.')) { s.close(); return; } setReply(byId[x.closest('[data-cid]').dataset.cid]); }; });
        $$('[data-clike]', list).forEach(function (x) { x.onclick = function () {
          if (EH.needLogin('Sign in to like comments.')) { s.close(); return; }
          var c = byId[x.closest('[data-cid]').dataset.cid]; if (!c) return;
          var paintL = function () { x.classList.toggle('on', c.liked); x.innerHTML = (c.liked ? SVG.heartF : ic('heart')) + '<span>' + (c.likes ? N(c.likes) : '') + '</span>'; };
          c.liked = !c.liked; c.likes = Math.max(0, c.likes + (c.liked ? 1 : -1)); paintL(); if (c.liked) { x.classList.remove('pop'); void x.offsetWidth; x.classList.add('pop'); }
          EH.api('/api/ann/comments/' + c.id + '/like', { method: 'POST', body: {} }).then(function (r) { var d = r.d || {}; if (!d.success) { c.liked = !c.liked; c.likes = Math.max(0, c.likes + (c.liked ? 1 : -1)); paintL(); return EH.toast(d.error || 'Could not save', 'er'); } c.liked = d.on; c.likes = d.count; paintL(); });
        }; });
        $$('[data-cdel]', list).forEach(function (x) { x.onclick = function () {
          var rw = x.closest('[data-cid]'), c = byId[rw.dataset.cid], first = c && !topOf(c);
          EH.confirm({ title: 'Delete this comment?', text: first ? 'Its replies are deleted too.' : '', ok: 'Delete', danger: true }).then(function (y) { if (!y) return;
            EH.api('/api/ann/comments/' + rw.dataset.cid, { method: 'DELETE' }).then(function (r) { var d = r.d || {}; if (!d.success) return EH.toast(d.error || 'Could not delete', 'er'); p.comments = Math.max(0, p.comments - (d.removed || 1)); paint(); load2(); }); });
        }; });
      }
      var ta = $('[data-ct]', s.el), sb = $('[data-cs]', s.el);
      if (ta) {
        ta.oninput = function () { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; };
        ta.onfocus = function () { if (!EH.token) { ta.blur(); s.close(); EH.needLogin('Sign in to comment.'); } };
        sb.onclick = function () {
          var t = ta.value.trim(); if (!t) return; if (EH.needLogin('Sign in to comment.')) return;
          sb.classList.add('busy');
          EH.api('/api/ann/posts/' + p.id + '/comments', { method: 'POST', body: { text: t, replyTo: replyTo ? replyTo.id : null } }).then(function (r) {
            sb.classList.remove('busy'); var d = r.d || {}; if (!d.success) return EH.toast(d.error || 'Could not post', 'er');
            ta.value = ''; ta.style.height = ''; setReply(null);
            all.push(d.comment); byId[d.comment.id] = d.comment; var top = topOf(d.comment); if (top) openTh[top] = true;
            render(d.comment.id); p.comments++; paint();
          });
        };
      }
      load2();
    }
    /* admin: edit, pin, comments on/off, delete */
    function adminMenu(p) {
      var s = EH.sheet({ title: 'Post options', html: '<div class="an-menu">' +
        '<button class="row tap" data-o="edit">' + ic('edit') + '<span>Edit text</span></button>' +
        '<button class="row tap" data-o="pin">' + ic('pin') + '<span>' + (p.pinned ? 'Unpin' : 'Pin to the top') + '</span></button>' +
        '<button class="row tap" data-o="cm">' + ic('chat') + '<span>' + (p.commentsOn ? 'Turn comments off' : 'Turn comments on') + '</span></button>' +
        '<button class="row tap er" data-o="del">' + ic('trash') + '<span>Delete post</span></button></div>' });
      var save = function (body, msg) { EH.api('/api/admin/ann/' + p.id, { method: 'PUT', body: body }).then(function (r) { var d = r.d || {}; if (!d.success) return EH.toast(d.error || 'Could not save', 'er'); EH.toast(msg, 'ok'); load(true); }); };
      $$('[data-o]', s.el).forEach(function (x) { x.onclick = function () {
        var o = x.dataset.o; s.close();
        if (o === 'pin') save({ pinned: !p.pinned }, p.pinned ? 'Unpinned' : 'Pinned');
        else if (o === 'cm') save({ commentsOn: !p.commentsOn }, p.commentsOn ? 'Comments turned off' : 'Comments turned on');
        else if (o === 'del') EH.confirm({ title: 'Delete this post?', text: 'Its likes and comments are deleted too.', ok: 'Delete', danger: true }).then(function (y) { if (y) EH.api('/api/admin/ann/' + p.id, { method: 'DELETE' }).then(function (r) { if (!(r.d || {}).success) return EH.toast('Could not delete', 'er'); posts = posts.filter(function (q) { return q.id !== p.id; }); paint(); EH.toast('Deleted', 'ok'); }); });
        else {
          var e = EH.sheet({ title: 'Edit post', html: '<textarea class="inp" data-et rows="6" maxlength="4000">' + esc(p.text) + '</textarea><button class="btn block tap" data-es style="margin-top:10px">Save</button>' });
          $('[data-es]', e.el).onclick = function () { e.close(); save({ text: $('[data-et]', e.el).value }, 'Saved'); };
        }
      }; });
    }
    function load(fresh) {
      if (loading) return; loading = true;
      var cacheKey = 'sonic_announcements_cache_v2', cached = null;
      try { cached = JSON.parse(localStorage.getItem(cacheKey) || 'null'); } catch (_) {}
      if (fresh && !posts.length && cached && Array.isArray(cached.posts)) { posts = cached.posts; more = true; paint(); }
      var last = !fresh && posts.length ? posts[posts.length - 1].id : '';
      var latestId = cached && cached.latestId || (posts[0] && posts[0].id) || '';
      var latestVersion = cached && Number(cached.latestVersion || 0) || Number(posts[0] && posts[0].version || 0);
      var query = last ? '?before=' + encodeURIComponent(last) : (latestId ? '?sinceId=' + encodeURIComponent(latestId) + '&sinceVersion=' + latestVersion : '');
      EH.api('/api/ann/posts' + query).then(function (r) {
        loading = false; if (!alive) return; var d = r.d || {};
        if (!d.success) { if (fresh && !posts.length) $('[data-feed]', b).innerHTML = '<div class="empty"><b>Could not load</b><p>Check your connection and try again.</p></div>'; return; }
        canPost = !!d.canPost; more = !!d.more;
        if (d.changed !== false) posts = fresh ? (d.posts || []).concat(posts.filter(function (p) { return !(d.posts || []).some(function (q) { return q.id === p.id; }); })) : posts.concat((d.posts || []).filter(function (p) { return !find(p.id); }));
        if (fresh) composer();
        try { var top = posts[0] || null; localStorage.setItem(cacheKey, JSON.stringify({ posts: posts.slice(0,20), latestId: top && top.id || '', latestVersion: top && Number(top.version || 1) || 0, savedAt: Date.now() })); } catch (_) {}
        paint(); if (fresh) markSeen();
      }).catch(function () { loading = false; if (fresh && !posts.length) $('[data-feed]', b).innerHTML = '<div class="empty"><b>Could not load</b><p>Check your connection and try again.</p></div>'; });
    }
    load(true);
    // gifts: the Daily ranking bar, then the gifts on announcements this viewer has not watched yet (once per account / device)
    // while this screen is open, gifts others send now play as they come (checked every few seconds), like the chat
    var annGifts = function () { if (window.EHGift) setTimeout(function () { EHGift.annLive(function () { return alive && !document.hidden && scr.isConnected && scr.offsetParent !== null; }, function () { return !scr.querySelector('[data-feed] .skb'); }); }, 900); };
    annGifts();
    return { show: function (a) { if (a) { jump = a; paint(); } markSeen(); annGifts(); }, destroy: function () { alive = false; } };
  } });
})();
