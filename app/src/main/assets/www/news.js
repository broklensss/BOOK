/* ---------- الأخبار: posts of a public Telegram channel (library/news.json, filled by a GitHub Action) ---------- */
var NEWS = { posts: [], title: '', link: '', updated: '' };
var newsViewSeen = 0;   // "new" marker used while the news tab is open

function nId(p) { return parseInt(p.id, 10) || 0; }
function newsMax(list) { var m = 0; (list || NEWS.posts).forEach(function (p) { if (nId(p) > m) m = nId(p); }); return m; }
function newsBase() { return parseInt(ls('news:base'), 10) || 0; }
function newsSeen() { var s = parseInt(ls('news:seen'), 10); return isNaN(s) ? newsBase() : s; }

/* ---------- load ---------- */
function chkNews(r) {
  if (r.status === 404) return { posts: [] };
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text().then(function (t) {
    var j = JSON.parse(t);
    if (!j || !Array.isArray(j.posts)) throw new Error('bad news file');
    return j;
  });
}
function getNews(src) {
  if (src === 'raw') return tfetch(BASE + 'news.json?t=' + Date.now(), {}, 15000).then(chkNews);
  var h = { 'Accept': 'application/vnd.github.raw+json' };
  if (TOKEN) h['Authorization'] = 'Bearer ' + TOKEN;
  return tfetch(API + '/contents/library/news.json?ref=' + CFG.branch + '&t=' + Date.now(), { headers: h, cache: 'no-store' }, 9000).then(chkNews);
}
function loadNews() {
  getNews('api').catch(function () { return getNews('raw'); }).then(function (j) {
    NEWS = j; ls('news:idx', JSON.stringify(j));
  }).catch(function () {
    try { NEWS = JSON.parse(ls('news:idx') || '') || { posts: [] }; } catch (x) { NEWS = { posts: [] }; }
    if (!NEWS.posts) NEWS = { posts: [] };
  }).then(function () {
    // first run: everything that already exists counts as read, only later posts are "new"
    if (ls('news:base') === null || ls('news:base') === undefined || ls('news:base') === '') ls('news:base', String(newsMax()));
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
function shSeen(sh) { var s = parseInt(ls('news:s:' + sh.id), 10); return isNaN(s) ? newsBase() : s; }
function shNewCount(sh) { var s = shSeen(sh); return newsFor(sh).filter(function (p) { return nId(p) > s; }).length; }
function markShSeen(sh) { var m = newsMax(newsFor(sh)); if (m > shSeen(sh)) ls('news:s:' + sh.id, String(m)); updDots(); }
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
    return d.toLocaleString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return String(iso || '').slice(0, 10); }
}
function summarize(t, n) {
  t = String(t || '').replace(/\n{2,}/g, '\n');
  if (t.length <= n) return t;
  var cut = t.slice(0, n), sp = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s،,.:؛]+$/, '') + '…';
}
var MEDIA_LABEL = { photo: '\uD83D\uDDBC صورة', video: '\uD83C\uDFAC فيديو', audio: '\uD83C\uDFA7 رسالة صوتية', file: '\uD83D\uDCCE ملف', poll: '\uD83D\uDCCA استطلاع' };
function postCard(p, isNew) {
  var c = document.createElement('div'); c.className = 'npost' + (isNew ? ' nw' : '');
  var hd = document.createElement('div'); hd.className = 'nh';
  var dt = document.createElement('span'); dt.textContent = fmtDate(p.d); hd.appendChild(dt);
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
function renderNews() {
  var el = $('nlist'); el.innerHTML = '';
  var head = document.createElement('div'); head.className = 'nhead';
  var ti = document.createElement('div'); ti.className = 'nti'; ti.textContent = NEWS.title || 'أخبار القناة'; head.appendChild(ti);
  if (NEWS.link) {
    var lb = document.createElement('button'); lb.className = 'sec'; lb.textContent = 'فتح القناة';
    lb.onclick = function () { openExt(NEWS.link); }; head.appendChild(lb);
  }
  el.appendChild(head);
  if (!NEWS.posts.length) {
    var m = document.createElement('div'); m.id = 'amsg';
    m.textContent = admin
      ? 'لا توجد منشورات بعد. في GitHub: افتح Actions ← Fetch channel news ← Run workflow. وإن بقيت فارغة فالقناة بلا معاينة عامة.'
      : 'لا توجد أخبار بعد.';
    el.appendChild(m); return;
  }
  NEWS.posts.forEach(function (p) { el.appendChild(postCard(p, nId(p) > newsViewSeen)); });
  var src = document.createElement('div'); src.className = 'mu nsrc';
  src.textContent = 'المصدر: قناة تيليغرام «' + (NEWS.title || NEWS.ch || '') + '»' + (NEWS.updated ? ' — آخر تحديث: ' + fmtDate(NEWS.updated) : '');
  el.appendChild(src);
}
window.newsOpened = function () {
  newsViewSeen = newsSeen();
  renderNews();
  var m = newsMax(); if (m > newsSeen()) ls('news:seen', String(m));
  updDots();
};

/* ---------- start ---------- */
$('tNews').onclick = function () { setTab('news'); };
(function () { try { var c = JSON.parse(ls('news:idx') || 'null'); if (c && Array.isArray(c.posts)) NEWS = c; } catch (e) { } })();
if (aTab === 'news') newsOpened();
loadNews();
