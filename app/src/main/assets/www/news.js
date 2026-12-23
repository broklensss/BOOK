/* ---------- الأخبار: posts of a public Telegram channel (library/news.json, filled by a GitHub Action) ---------- */
var NEWS = { posts: [], title: '', link: '', updated: '', channels: [] };
var newsFilter = '';   // '' = all channels
var newsViewSeen = 0;   // "new" marker used while the news tab is open

function nId(p) { if (!p._t) { var t = Date.parse(p.d); p._t = isNaN(t) ? (parseInt(p.id, 10) || 0) : t; } return p._t; }
function newsMax(list) { var m = 0; (list || NEWS.posts).forEach(function (p) { if (nId(p) > m) m = nId(p); }); return m; }
function newsBase() { return parseInt(ls('news:base2'), 10) || 0; }
function newsSeen() { var s = parseInt(ls('news:seen2'), 10); return isNaN(s) ? newsBase() : s; }

/* ---------- load ---------- */
// library/channels.json = {"channels":[{"ch":"name","title":"..."}]}  (edited by the admin in the app)
// library/news/<ch>.json = posts of one channel (written by the GitHub Action); library/news.json = legacy single channel
function newsJson(path, src) {
  if (src === 'raw') return tfetch(BASE + path + '?t=' + Date.now(), {}, 15000).then(chkNews);
  var h = { 'Accept': 'application/vnd.github.raw+json' };
  if (TOKEN) h['Authorization'] = 'Bearer ' + TOKEN;
  return tfetch(API + '/contents/library/' + path + '?ref=' + CFG.branch + '&t=' + Date.now(), { headers: h, cache: 'no-store' }, 9000).then(chkNews);
}
function chkNews(r) {
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text().then(function (t) { return JSON.parse(t); });
}
function getJson(path) { return newsJson(path, 'api').catch(function () { return newsJson(path, 'raw'); }); }
function getChannels() {
  return getJson('channels.json').then(function (j) { return j && Array.isArray(j.channels) ? j.channels.filter(function (c) { return c && c.ch; }) : null; });
}
function getNews() {
  return getChannels().then(function (chs) {
    if (!chs || !chs.length) {   // legacy: one channel in news.json
      return getJson('news.json').then(function (j) {
        j = j && Array.isArray(j.posts) ? j : { posts: [] };
        var ch = j.ch || '', t = j.title || ch;
        j.posts.forEach(function (p) { p.c = ch; p.ct = t; });
        return { posts: j.posts, channels: ch ? [{ ch: ch, title: t, link: j.link || ('https://t.me/' + ch), updated: j.updated || '' }] : [], title: j.title || '', link: j.link || '', updated: j.updated || '', ch: ch, legacy: true };
      });
    }
    return Promise.all(chs.map(function (c) {
      return getJson('news/' + c.ch + '.json').catch(function () { return null; }).then(function (j) {
        var t = (j && j.title) || c.title || c.ch;
        var posts = j && Array.isArray(j.posts) ? j.posts : [];
        posts.forEach(function (p) { p.c = c.ch; p.ct = t; });
        return { ch: c.ch, title: t, link: (j && j.link) || ('https://t.me/' + c.ch), updated: (j && j.updated) || '', posts: posts, loaded: !!j };
      });
    })).then(function (rs) {
      var all = []; rs.forEach(function (r) { all = all.concat(r.posts); });
      all.sort(function (a, b) { return nId(b) - nId(a); });
      var up = ''; rs.forEach(function (r) { if (r.updated > up) up = r.updated; });
      return { posts: all, channels: rs.map(function (r) { return { ch: r.ch, title: r.title, link: r.link, updated: r.updated, loaded: r.loaded }; }), title: '', link: '', updated: up };
    });
  });
}
function loadNews() {
  getNews().then(function (j) {
    NEWS = j; ls('news:idx', JSON.stringify(j));
  }).catch(function () {
    try { NEWS = JSON.parse(ls('news:idx') || '') || { posts: [] }; } catch (x) { NEWS = { posts: [] }; }
    if (!NEWS.posts) NEWS = { posts: [] };
    if (!NEWS.channels) NEWS.channels = [];
  }).then(function () {
    // first run: everything that already exists counts as read, only later posts are "new"
    if (ls('news:base2') === null || ls('news:base2') === undefined || ls('news:base2') === '') ls('news:base2', String(newsMax()));
    afterNews();
  });
}
function afterNews() {
  if (aTab === 'news') renderNews();
  updDots();
  if (typeof renderAudio === 'function') renderAudio();
  if (typeof curSh !== 'undefined' && curSh && typeof renderSheikh === 'function') renderSheikh();
}

/* ---------- text helpers ---------- */
function nrm(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200c]/g, '')
    .replace(/[\u064A\u0649]/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/\u0629/g, '\u0647')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/[_\-#]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
var TITLES = { 'الشيخ': 1, 'شيخ': 1, 'الدكتور': 1, 'دكتور': 1, 'استاذ': 1, 'الأستاذ': 1, 'فضيلة': 1, 'العلامة': 1, 'علامة': 1, 'الشیخ': 1, 'شیخ': 1, 'الدکتور': 1, 'دکتور': 1, 'استاد': 1, 'الاستاذ': 1, 'فضيلة': 1, 'العلامه': 1, 'علامه': 1 };
function shKeywords(sh) {
  var ks = [], seen = {};
  function add(k) { k = nrm(k); if (k.length >= 3 && !seen[k]) { seen[k] = 1; ks.push(k); } }
  var parts = nrm(sh.name).split(' ');
  while (parts.length > 1 && TITLES[parts[0]]) parts.shift();
  add(parts.join(' '));
  String(sh.kw || '').split(/[,\u060C;\n]+/).forEach(add);
  return ks;
}
function postMatches(p, ks) {
  var t = ' ' + nrm(p.x) + ' ';
  for (var i = 0; i < ks.length; i++) if (t.indexOf(' ' + ks[i] + ' ') >= 0) return true;
  return false;
}
function newsFor(sh) {
  var ks = shKeywords(sh); if (!ks.length) return [];
  return NEWS.posts.filter(function (p) { return postMatches(p, ks); });
}
function shSeen(sh) { var s = parseInt(ls('news:s2:' + sh.id), 10); return isNaN(s) ? newsBase() : s; }
function shNewCount(sh) { var s = shSeen(sh); return newsFor(sh).filter(function (p) { return nId(p) > s; }).length; }
function markShSeen(sh) { var m = newsMax(newsFor(sh)); if (m > shSeen(sh)) ls('news:s2:' + sh.id, String(m)); updDots(); }
window.newsBadge = function (sh) { return shNewCount(sh); };
window.newsMarkSheikh = markShSeen;

/* ---------- dots on the tabs ---------- */
function setDot(btn, on) {
  var d = btn.querySelector('.dot');
  if (on && !d) { d = document.createElement('i'); d.className = 'dot'; btn.appendChild(d); }
  else if (!on && d) btn.removeChild(d);
}
function updDots() {
  var unread = NEWS.posts.some(function (p) { return nId(p) > newsSeen(); }) && aTab !== 'news';
  setDot($('tNews'), unread);
  var audNew = false;
  if (typeof AUD !== 'undefined') AUD.sheikhs.forEach(function (sh) { if (shNewCount(sh) > 0) audNew = true; });
  setDot($('tAud'), audNew && aTab !== 'aud');
}

/* ---------- post card ---------- */
function openExt(url) {
  if (window.Native && typeof Native.openUrl === 'function') Native.openUrl(url);
  else toast('يعمل داخل التطبيق فقط');
}
function fmtDate(iso) {
  try {
    var d = new Date(iso); if (isNaN(d.getTime())) return '';
    return d.toLocaleString((window.LOCALE || 'ar-EG'), { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return String(iso || '').slice(0, 10); }
}
function summarize(t, n) {
  t = String(t || '').replace(/\n{2,}/g, '\n');
  if (t.length <= n) return t;
  var cut = t.slice(0, n), sp = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s،,.:؛]+$/, '') + '…';
}
var MEDIA_LABEL = { photo: '\uD83D\uDDBC صورة', video: '\uD83C\uDFAC فيديو', audio: '\uD83C\uDFA7 رسالة صوتية', file: '\uD83D\uDCCE ملف', poll: '\uD83D\uDCCA استطلاع' };
function postCard(p, isNew, showCh) {
  var c = document.createElement('div'); c.className = 'npost' + (isNew ? ' nw' : '');
  var hd = document.createElement('div'); hd.className = 'nh';
  var dt = document.createElement('span'); dt.textContent = (showCh && p.ct ? p.ct + ' · ' : '') + fmtDate(p.d); hd.appendChild(dt);
  if (isNew) { var nb = document.createElement('b'); nb.className = 'nbadge'; nb.textContent = 'جديد'; hd.appendChild(nb); }
  c.appendChild(hd);
  if (p.i) {
    var im = document.createElement('img'); im.className = 'nimg'; im.alt = ''; im.loading = 'lazy'; im.src = p.i;
    im.onerror = function () { if (im.parentNode) im.parentNode.removeChild(im); };
    c.appendChild(im);
  }
  var full = String(p.x || ''), short = summarize(full, 220);
  var tx = document.createElement('div'); tx.className = 'nt'; tx.setAttribute('dir', 'auto');
  tx.textContent = short || ((p.m || []).map(function (m) { return MEDIA_LABEL[m] || ''; }).join('  ') || 'منشور جديد');
  c.appendChild(tx);
  var more = null;
  if (full.length > short.length && short !== full) {
    more = document.createElement('button'); more.className = 'nmore'; more.textContent = 'المزيد';
    var open = false;
    more.onclick = function () { open = !open; tx.textContent = open ? full : short; more.textContent = open ? 'أقل' : 'المزيد'; };
    c.appendChild(more);
  }
  var meta = document.createElement('div'); meta.className = 'nm';
  var tags = (p.m || []).map(function (m) { return MEDIA_LABEL[m] || ''; }).filter(function (x) { return x; });
  if (p.fw) tags.push('\u21AA ' + 'إعادة نشر');
  if (full && tags.length) meta.textContent = tags.join('   ');
  if (meta.textContent) c.appendChild(meta);
  var go = document.createElement('button'); go.className = 'sec ngo'; go.textContent = 'فتح في تيليغرام';
  go.onclick = function () { openExt(p.l); };
  c.appendChild(go);
  return c;
}
window.newsBlock = function (sh) {
  var list = newsFor(sh).slice(0, 3); if (!list.length) return null;
  var s = shSeen(sh);
  var w = document.createElement('div'); w.className = 'nblock';
  var h = document.createElement('h3'); h.textContent = '\uD83D\uDCE3 آخر منشورات القناة عن هذا الشيخ'; w.appendChild(h);
  list.forEach(function (p) { w.appendChild(postCard(p, nId(p) > s)); });
  return w;
};

/* ---------- news tab ---------- */
function chanTitle(c) { return c.title || c.ch; }
function renderNews() {
  var el = $('nlist'); el.innerHTML = '';
  var chs = NEWS.channels || [];
  if (newsFilter && !chs.some(function (c) { return c.ch === newsFilter; })) newsFilter = '';
  var head = document.createElement('div'); head.className = 'nhead';
  var ti = document.createElement('div'); ti.className = 'nti';
  var cur = chs.filter(function (c) { return c.ch === newsFilter; })[0];
  ti.textContent = cur ? chanTitle(cur) : (chs.length > 1 ? 'كل القنوات' : (chs[0] ? chanTitle(chs[0]) : 'أخبار القناة'));
  head.appendChild(ti);
  var tgt = cur || (chs.length === 1 ? chs[0] : null);
  if (tgt) {
    var lb = document.createElement('button'); lb.className = 'sec'; lb.textContent = 'فتح القناة';
    lb.onclick = function () { openExt(tgt.link || ('https://t.me/' + tgt.ch)); }; head.appendChild(lb);
  }
  if (admin) {
    var ab = document.createElement('button'); ab.className = 'pri'; ab.textContent = '+ قناة'; ab.onclick = function () { askChannel(); }; head.appendChild(ab);
    if (cur) { var rb = document.createElement('button'); rb.className = 'dng'; rb.textContent = 'حذف'; rb.onclick = function () { askDelChannel(cur); }; head.appendChild(rb); }
  }
  el.appendChild(head);
  if (chs.length > 1) {
    var row = document.createElement('div'); row.className = 'chips';
    [{ ch: '', title: 'الكل' }].concat(chs).forEach(function (c) {
      var b = document.createElement('button'); b.className = 'chip' + (c.ch === newsFilter ? ' on' : ''); b.textContent = c.ch ? chanTitle(c) : c.title;
      b.onclick = function () { newsFilter = c.ch; renderNews(); }; row.appendChild(b);
    });
    el.appendChild(row);
  }
  var posts = NEWS.posts.filter(function (p) { return !newsFilter || p.c === newsFilter; });
  if (!posts.length) {
    var m = document.createElement('div'); m.id = 'amsg';
    m.textContent = admin
      ? (chs.length ? 'لا توجد منشورات بعد. تُحدَّث القنوات كل 15 دقيقة تقريباً، أو شغّل Actions ← Fetch channel news يدوياً. وإن بقيت فارغة فالقناة بلا معاينة عامة.' : 'لم تُضَف قناة بعد. اضغط «+ قناة».')
      : 'لا توجد أخبار بعد.';
    el.appendChild(m); return;
  }
  var multi = chs.length > 1;
  posts.forEach(function (p) { el.appendChild(postCard(p, nId(p) > newsViewSeen, multi)); });
  var src = document.createElement('div'); src.className = 'mu nsrc';
  var names = (cur ? [cur] : chs).map(chanTitle).join('، ');
  src.textContent = 'المصدر: ' + (chs.length > 1 && !cur ? 'قنوات تيليغرام «' : 'قناة تيليغرام «') + names + '»' + (NEWS.updated ? ' — آخر تحديث: ' + fmtDate(NEWS.updated) : '');
  el.appendChild(src);
}

/* ---------- admin: add / remove channels ---------- */
function chanFromInput(s) {
  s = String(s || '').trim();
  if (/joinchat|\/\+/.test(s)) return null;
  var m = s.match(/(?:t\.me\/(?:s\/)?|telegram\.me\/|@)([A-Za-z][A-Za-z0-9_]{3,31})/) || s.match(/^([A-Za-z][A-Za-z0-9_]{3,31})$/);
  return m ? m[1] : null;
}
function updateChannels(fn, n) {
  n = n || 0;
  return gh('GET', '/contents/library/channels.json?ref=' + CFG.branch).then(function (f) {
    var o; try { o = JSON.parse(dec(f.content.replace(/\n/g, ''))); } catch (x) { o = null; }
    return { sha: f.sha, obj: o };
  }, function (e) { if (e.status === 404) return { sha: null, obj: null }; throw e; }).then(function (o) {
    var obj = o.obj; if (!obj || !Array.isArray(obj.channels)) obj = { channels: (NEWS.channels || []).map(function (c) { return { ch: c.ch, title: c.title }; }) };
    var res = fn(obj) || obj;
    var body = { message: 'update channels', content: enc(JSON.stringify(res, null, 1)), branch: CFG.branch };
    if (o.sha) body.sha = o.sha;
    return gh('PUT', '/contents/library/channels.json', body).then(function () { return res; });
  }).catch(function (e) {
    if ((e.status === 409 || e.status === 422) && n < 3) return wait(1500 * (n + 1)).then(function () { return updateChannels(fn, n + 1); });
    throw e;
  });
}
function runNewsAction() {   // best effort: fetch the new channel right away instead of waiting for the 15-minute schedule
  return gh('POST', '/actions/workflows/news.yml/dispatches', { ref: CFG.branch }).then(function () { return true; }, function () { return false; });
}
function askChannel() {
  modal('<h3>إضافة قناة</h3><p class="mu">اكتب اسم القناة العامة في تيليغرام أو رابطها.</p><input id="cn" dir="ltr" placeholder="@channel_name  أو  t.me/channel_name"><div class="er" id="er"></div><button class="pri" id="go">إضافة</button> <button class="sec" id="mx">إلغاء</button>');
  $('mx').onclick = closeModal;
  $('go').onclick = function () {
    var ch = chanFromInput($('cn').value);
    if (!ch) { $('er').textContent = 'اكتب اسم قناة عامة صحيحاً (القنوات الخاصة غير مدعومة).'; return; }
    if ((NEWS.channels || []).some(function (c) { return c.ch.toLowerCase() === ch.toLowerCase(); })) { $('er').textContent = 'هذه القناة مضافة بالفعل.'; return; }
    $('go').disabled = true; $('er').textContent = 'جارٍ الحفظ...'; busy = true;
    updateChannels(function (o) { o.channels.push({ ch: ch, title: ch }); return o; }).then(function () {
      busy = false; closeModal();
      NEWS.channels = (NEWS.channels || []).concat([{ ch: ch, title: ch }]); renderNews();
      return runNewsAction().then(function (ok) { toast(ok ? 'تمت إضافة القناة، ستظهر منشوراتها بعد دقائق' : 'تمت إضافة القناة، ستظهر منشوراتها في التحديث القادم (حتى 15 دقيقة)'); });
    }).catch(function (e) { busy = false; $('go').disabled = false; $('er').textContent = 'تعذّر الحفظ: ' + String((e && e.message) || e).replace(/</g, ''); });
  };
}
function askDelChannel(c) {
  modal('<h3>حذف قناة</h3><p class="mu" id="dm"></p><div class="er" id="er"></div><button class="dng" id="go">حذف</button> <button class="sec" id="mx">إلغاء</button>');
  $('dm').textContent = 'هل تريد حذف «' + chanTitle(c) + '» من الأخبار؟';
  $('mx').onclick = closeModal;
  $('go').onclick = function () {
    $('go').disabled = true; busy = true;
    updateChannels(function (o) { o.channels = o.channels.filter(function (x) { return x.ch !== c.ch; }); return o; }).then(function () {
      busy = false; closeModal(); newsFilter = '';
      NEWS.channels = (NEWS.channels || []).filter(function (x) { return x.ch !== c.ch; });
      NEWS.posts = NEWS.posts.filter(function (p) { return p.c !== c.ch; });
      ls('news:idx', JSON.stringify(NEWS)); renderNews(); toast('تم الحذف');
    }).catch(function (e) { busy = false; $('go').disabled = false; $('er').textContent = 'خطأ: ' + String((e && e.message) || e).replace(/</g, ''); });
  };
}
window.newsOpened = function () {
  newsViewSeen = newsSeen();
  renderNews();
  var m = newsMax(); if (m > newsSeen()) ls('news:seen2', String(m));
  updDots();
};

/* ---------- start ---------- */
$('tNews').onclick = function () { setTab('news'); };
(function () { try { var c = JSON.parse(ls('news:idx') || 'null'); if (c && Array.isArray(c.posts)) NEWS = c; } catch (e) { } })();
if (aTab === 'news') newsOpened();
loadNews();
