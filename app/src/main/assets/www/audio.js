/* ---------- الصوتيات: sheikhs, ordered tracks, player ---------- */
/* Data lives in library/audio.json  {"sheikhs":[{"id","name","tracks":[{"id","t":title,"u":path-or-url,"s":bytes}]}]}
   "u" is either a full http(s) link or a path under library/audio/ (e.g. "s1abc/t9x.mp3"). */
var AUD = { sheikhs: [] }, aTab = (ls('tab') === 'aud' || ls('tab') === 'news') ? ls('tab') : 'books', curSh = null;
var AP = new Audio();
AP.preload = 'none';
var ap = { sh: null, i: -1, tid: null, rate: parseFloat(ls('aud:rate')) || 1, sleepT: null, sleepMin: 0, lastSave: 0, wantPos: 0 };
var RATES = [1, 1.25, 1.5, 1.75, 2, 0.75];
var MAXA = 50 * 1024 * 1024;           // in-app upload limit (GitHub contents API)
var AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|amr|mp4)$/i;

function fmtT(s) {
  s = Math.max(0, Math.floor(s || 0));
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2);
}
function fmtSize(b) { return b ? (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB' : ''; }
function trackUrl(t) {
  if (/^https?:\/\//i.test(t.u)) return t.u;
  return BASE + 'audio/' + t.u.split('/').map(encodeURIComponent).join('/');
}
function findSh(id) { for (var i = 0; i < AUD.sheikhs.length; i++) if (AUD.sheikhs[i].id === id) return AUD.sheikhs[i]; return null; }
function findTr(sh, id) { for (var i = 0; i < sh.tracks.length; i++) if (sh.tracks[i].id === id) return i; return -1; }
function isDone(t) { return ls('aud:d:' + t.id) === '1'; }
function posOf(t) { return parseFloat(ls('aud:p:' + t.id)) || 0; }
function shTracks(sh) { return sh.tracks || (sh.tracks = []); }

/* ---------- load ---------- */
function chkAud(r) {
  if (r.status === 404) return { sheikhs: [] };
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text().then(function (t) {
    var j = JSON.parse(t);
    if (!j || !Array.isArray(j.sheikhs)) throw new Error('bad audio index');
    return j;
  });
}
function getAud(src) {
  if (src === 'raw') return tfetch(BASE + 'audio.json?t=' + Date.now(), {}, 15000).then(chkAud);
  var h = { 'Accept': 'application/vnd.github.raw+json' };
  if (TOKEN) h['Authorization'] = 'Bearer ' + TOKEN;
  return tfetch(API + '/contents/library/audio.json?ref=' + CFG.branch + '&t=' + Date.now(), { headers: h, cache: 'no-store' }, 9000).then(chkAud);
}
function loadAudio() {
  if (!AUD.sheikhs.length) { try { var c0 = JSON.parse(ls('aud:idx') || ''); if (c0 && c0.sheikhs && c0.sheikhs.length) { AUD = c0; afterAudioChange(); } } catch (e) { } }
  getAud('api').catch(function () { return getAud('raw'); }).then(function (j) {
    AUD = j; ls('aud:idx', JSON.stringify(j));
  }).catch(function () {
    try { AUD = JSON.parse(ls('aud:idx') || '') || { sheikhs: [] }; } catch (x) { AUD = { sheikhs: [] }; }
    if (!AUD.sheikhs) AUD = { sheikhs: [] };
  }).then(afterAudioChange);
}
function afterAudioChange() {
  if (curSh) { curSh = findSh(curSh.id); if (!curSh) closeAud(); }
  renderAudio(); if (curSh) renderSheikh();
  primeLast();
}

/* ---------- tabs ---------- */
function setTab(t) {
  aTab = t; ls('tab', t);
  $('tBooks').classList.toggle('on', t === 'books');
  $('tAud').classList.toggle('on', t === 'aud');
  $('tNews').classList.toggle('on', t === 'news');
  $('bkwrap').hidden = t !== 'books';
  $('alist').hidden = t !== 'aud';
  $('nlist').hidden = t !== 'news';
  if (t === 'news' && window.newsOpened) newsOpened();
  if (window.updDots) updDots();
  syncUI();
}
$('tBooks').onclick = function () { setTab('books'); };
$('tAud').onclick = function () { setTab('aud'); };

/* ---------- sheikh list ---------- */
function renderAudio() {
  var el = $('alist'); el.innerHTML = '';
  if (!AUD.sheikhs.length) {
    var m = document.createElement('div'); m.id = 'amsg';
    m.textContent = admin ? 'هنوز شیخی اضافه نشده. با دکمه‌ی + پایین صفحه یک شیخ بساز.' : 'هنوز صوتی‌ای اضافه نشده.';
    el.appendChild(m); return;
  }
  AUD.sheikhs.forEach(function (sh) {
    var tr = shTracks(sh), done = 0;
    tr.forEach(function (t) { if (isDone(t)) done++; });
    var c = document.createElement('div'); c.className = 'shc';
    var ic = document.createElement('div'); ic.className = 'shi'; ic.textContent = '\uD83C\uDFA7';
    var bd = document.createElement('div'); bd.className = 'shb';
    var n = document.createElement('div'); n.className = 'shn'; n.textContent = sh.name;
    var s = document.createElement('div'); s.className = 'shs';
    s.textContent = tr.length + ' صوتية' + (done ? '  ·  ' + done + ' شنیده شد' : '');
    var nn = window.newsBadge ? newsBadge(sh) : 0;
    if (nn) { var nb = document.createElement('span'); nb.className = 'shnew'; nb.textContent = 'خبر جدید'; n.appendChild(nb); }
    bd.appendChild(n); bd.appendChild(s); c.appendChild(ic); c.appendChild(bd);
    c.onclick = function () { openSheikh(sh.id); };
    el.appendChild(c);
  });
}

/* ---------- sheikh page ---------- */
function openSheikh(id) {
  var sh = findSh(id); if (!sh) return;
  curSh = sh; inAud = true;
  $('aview').hidden = false; $('pn').hidden = true;
  $('title').textContent = sh.name;
  syncUI(); renderSheikh(); $('aview').scrollTop = 0;
  if (window.newsMarkSheikh) setTimeout(function () { if (curSh === sh) newsMarkSheikh(sh); }, 1500);
}
function closeAud() {
  inAud = false; curSh = null; $('aview').hidden = true;
  $('title').textContent = 'کتابخانه'; syncUI(); renderAudio();
}
function mkBtn(label, cls, fn) {
  var b = document.createElement('button'); b.className = cls || 'sec'; b.textContent = label; b.onclick = fn; return b;
}
function renderSheikh() {
  var sh = curSh; if (!sh) return;
  var box = $('abox'); box.innerHTML = '';
  var tr = shTracks(sh);
  var h = document.createElement('h2'); h.textContent = sh.name; box.appendChild(h);
  var sub = document.createElement('div'); sub.className = 'mu'; sub.textContent = tr.length + ' صوتية'; box.appendChild(sub);

  if (tr.length) {
    var first = 0; for (var i = 0; i < tr.length; i++) { if (!isDone(tr[i])) { first = i; break; } if (i === tr.length - 1) first = 0; }
    var started = tr.some(function (t) { return isDone(t) || posOf(t) > 3; });
    var row = document.createElement('div'); row.className = 'arow';
    row.appendChild(mkBtn(started ? '\u25B6  متابعة' : '\u25B6  تشغيل من البداية', 'pri', function () { playIdx(sh, first); }));
    if (started) row.appendChild(mkBtn('من الأول', 'sec', function () { playIdx(sh, 0, 0); }));
    box.appendChild(row);
  }

  if (window.sheikhDlBtn && tr.length) { var sdb = sheikhDlBtn(sh); if (sdb) box.appendChild(sdb); }

  if (admin) {
    var ad = document.createElement('div'); ad.className = 'arow adm';
    ad.appendChild(mkBtn('+ از گوشی', 'sec', function () { addFromPhone(sh); }));
    ad.appendChild(mkBtn('+ لینک', 'sec', function () { askLink(sh); }));
    ad.appendChild(mkBtn('همگام‌سازی پوشه', 'sec', function () { syncFolder(sh); }));
    ad.appendChild(mkBtn('مرتب‌سازی با نام', 'sec', function () { sortTracks(sh); }));
    ad.appendChild(mkBtn('\u270E نام شیخ', 'sec', function () { askSheikh(sh); }));
    ad.appendChild(mkBtn('\uD83D\uDDD1 حذف شیخ', 'dng', function () { askDelSheikh(sh); }));
    box.appendChild(ad);
    var hint = document.createElement('div'); hint.className = 'mu hint';
    hint.textContent = 'پوشه‌ی گیتهاب این شیخ: library/audio/' + sh.id + '  (فایل‌ها را آنجا بریز و «همگام‌سازی پوشه» را بزن)';
    box.appendChild(hint);
  }

  if (window.newsBlock) { var nbk = newsBlock(sh); if (nbk) box.appendChild(nbk); }

  if (!tr.length) {
    var e = document.createElement('div'); e.id = 'amsg'; e.textContent = 'هنوز صوتی‌ای برای این شیخ نیست.'; box.appendChild(e); return;
  }
  var list = document.createElement('div'); list.className = 'tlist';
  tr.forEach(function (t, idx) {
    var r = document.createElement('div');
    var active = ap.sh === sh.id && ap.tid === t.id;
    r.className = 'trk' + (active ? ' on' : '');
    var num = document.createElement('div'); num.className = 'tn';
    num.textContent = active && !AP.paused ? '\u25B6' : String(idx + 1);
    var bd = document.createElement('div'); bd.className = 'tb';
    var tt2 = document.createElement('div'); tt2.className = 'tt'; tt2.textContent = t.t;
    var st = document.createElement('div'); st.className = 'ts';
    var p = posOf(t);
    st.textContent = isDone(t) ? '\u2713 شنیده شد' : (p > 3 ? 'ادامه از ' + fmtT(p) : fmtSize(t.s));
    bd.appendChild(tt2); if (st.textContent) bd.appendChild(st);
    r.appendChild(num); r.appendChild(bd);
    r.onclick = function () { playIdx(sh, idx); };
    if (window.trackDlBtn) { var tdb = trackDlBtn(t, function () { renderSheikh(); }); if (tdb) r.appendChild(tdb); }
    if (admin) {
      var ctl = document.createElement('div'); ctl.className = 'tc';
      function cb(label, fn) { var b = document.createElement('button'); b.textContent = label; b.onclick = function (ev) { ev.stopPropagation(); fn(); }; ctl.appendChild(b); }
      if (idx > 0) cb('\u2191', function () { moveTrack(sh, t, -1); });
      if (idx < tr.length - 1) cb('\u2193', function () { moveTrack(sh, t, 1); });
      cb('\u270E', function () { askTrack(sh, t); });
      cb('\uD83D\uDDD1', function () { askDelTrack(sh, t); });
      r.appendChild(ctl);
    }
    list.appendChild(r);
  });
  box.appendChild(list);
}

/* ---------- player ---------- */
function playIdx(sh, i, pos) {
  var t = shTracks(sh)[i]; if (!t) return;
  ap.sh = sh.id; ap.i = i; ap.tid = t.id;
  AP.src = trackUrl(t);
  AP.defaultPlaybackRate = ap.rate; AP.playbackRate = ap.rate;
  ap.wantPos = pos != null ? pos : posOf(t);
  ls('aud:last', JSON.stringify({ s: sh.id, t: t.id }));
  updMP(); setMedia(sh, t);
  var pr = AP.play(); if (pr && pr.catch) pr.catch(function (e) { toast('پخش نشد: ' + String((e && e.message) || e)); updMP(); });
  if (curSh) renderSheikh();
}
function curTrack() {
  var sh = ap.sh && findSh(ap.sh); if (!sh) return null;
  var i = findTr(sh, ap.tid); if (i < 0) return null;
  ap.i = i; return { sh: sh, t: sh.tracks[i], i: i };
}
function saveAt() { if (ap.tid && AP.currentTime > 0) ls('aud:p:' + ap.tid, String(Math.floor(AP.currentTime))); ap.lastSave = Date.now(); }
function togglePlay() {
  var c = curTrack(); if (!c) return;
  if (!AP.src) { playIdx(c.sh, c.i); return; }
  if (AP.paused) { var pr = AP.play(); if (pr && pr.catch) pr.catch(function (e) { toast('پخش نشد'); }); } else AP.pause();
}
function stepTrack(d) {
  var c = curTrack(); if (!c) return;
  if (d < 0 && AP.currentTime > 5) { AP.currentTime = 0; return; }
  var j = c.i + d; if (j < 0 || j >= c.sh.tracks.length) return;
  playIdx(c.sh, j, 0);
}
function seekBy(s) { if (AP.src) try { AP.currentTime = Math.max(0, Math.min((AP.duration || 1e9), AP.currentTime + s)); } catch (e) { } }
function setMedia(sh, t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.t, artist: sh.name, album: 'المكتبة' });
    var m = navigator.mediaSession;
    m.setActionHandler('play', function () { togglePlay(); });
    m.setActionHandler('pause', function () { AP.pause(); });
    m.setActionHandler('previoustrack', function () { stepTrack(-1); });
    m.setActionHandler('nexttrack', function () { stepTrack(1); });
    m.setActionHandler('seekbackward', function () { seekBy(-15); });
    m.setActionHandler('seekforward', function () { seekBy(15); });
  } catch (e) { }
}
function updMP() {
  var c = curTrack(), mp = $('mp');
  mp.hidden = !c; document.body.classList.toggle('hasmp', !!c);
  if (!c) return;
  $('mpTitle').textContent = c.t.t; $('mpSub').textContent = c.sh.name;
  $('mpPlay').textContent = AP.paused ? '\u25B6' : '\u23F8';
  $('mpRate').textContent = ap.rate + '\u00D7';
  $('mpSleep').textContent = '\u23F2' + (ap.sleepMin ? ap.sleepMin + 'د' : '');
  $('mpPrev').disabled = false; $('mpNext').disabled = c.i >= c.sh.tracks.length - 1;
  updTime();
}
function updTime() {
  var d = AP.duration;
  $('mpCur').textContent = fmtT(AP.currentTime);
  $('mpDur').textContent = isFinite(d) && d > 0 ? fmtT(d) : '--:--';
  if (!ap.drag) $('mpSeek').value = isFinite(d) && d > 0 ? Math.round(AP.currentTime / d * 1000) : 0;
}
function primeLast() {
  if (AP.src || ap.sh) { updMP(); return; }
  try {
    var l = JSON.parse(ls('aud:last') || 'null'); if (!l) return;
    var sh = findSh(l.s); if (!sh) return;
    var i = findTr(sh, l.t); if (i < 0) return;
    ap.sh = sh.id; ap.i = i; ap.tid = l.t; updMP();
  } catch (e) { }
}
AP.addEventListener('loadedmetadata', function () {
  AP.playbackRate = ap.rate;
  if (ap.wantPos > 3 && isFinite(AP.duration) && ap.wantPos < AP.duration - 3) { try { AP.currentTime = ap.wantPos; } catch (e) { } }
  ap.wantPos = 0; updMP();
});
AP.addEventListener('timeupdate', function () { updTime(); if (Date.now() - ap.lastSave > 5000) saveAt(); });
AP.addEventListener('play', function () { updMP(); if (curSh) renderSheikh(); });
AP.addEventListener('pause', function () { if (!AP.ended) saveAt(); updMP(); if (curSh) renderSheikh(); });
AP.addEventListener('ended', function () {
  var c = curTrack(); if (!c) return;
  ls('aud:d:' + c.t.id, '1'); ls('aud:p:' + c.t.id, null);
  if (c.i + 1 < c.sh.tracks.length) playIdx(c.sh, c.i + 1, 0);
  else { updMP(); renderAudio(); if (curSh) renderSheikh(); }
});
AP.addEventListener('error', function () {
  if (!AP.src) return;
  var code = AP.error ? AP.error.code : 0;
  toast('تعذر تشغيل الصوت' + (code ? ' (' + code + ')' : '') + ' - اینترنت یا لینک را بررسی کن');
  updMP();
});
$('mpPlay').onclick = togglePlay;
$('mpPrev').onclick = function () { stepTrack(-1); };
$('mpNext').onclick = function () { stepTrack(1); };
$('mpBack').onclick = function () { seekBy(-15); };
$('mpFwd').onclick = function () { seekBy(15); };
$('mpRate').onclick = function () {
  var i = RATES.indexOf(ap.rate); ap.rate = RATES[(i + 1) % RATES.length]; ls('aud:rate', String(ap.rate));
  AP.defaultPlaybackRate = ap.rate; AP.playbackRate = ap.rate; updMP();
};
$('mpSleep').onclick = function () {
  var o = [0, 15, 30, 60], i = o.indexOf(ap.sleepMin); ap.sleepMin = o[(i + 1) % o.length];
  clearTimeout(ap.sleepT);
  if (ap.sleepMin) ap.sleepT = setTimeout(function () { AP.pause(); ap.sleepMin = 0; updMP(); toast('تایمر خواب: صدا متوقف شد'); }, ap.sleepMin * 60000);
  updMP(); toast(ap.sleepMin ? 'توقف بعد از ' + ap.sleepMin + ' دقیقه' : 'تایمر خواب خاموش شد');
};
$('mpSeek').addEventListener('input', function () { ap.drag = true; var d = AP.duration; if (isFinite(d) && d > 0) $('mpCur').textContent = fmtT(this.value / 1000 * d); });
$('mpSeek').addEventListener('change', function () {
  var d = AP.duration; ap.drag = false;
  if (AP.src && isFinite(d) && d > 0) try { AP.currentTime = this.value / 1000 * d; } catch (e) { }
});

/* ---------- admin: manifest ---------- */
function updateAudio(fn, n) {
  n = n || 0;
  return gh('GET', '/contents/library/audio.json?ref=' + CFG.branch).then(function (f) {
    var obj; try { obj = JSON.parse(dec(f.content.replace(/\n/g, ''))); } catch (x) { obj = null; }
    return { sha: f.sha, obj: obj };
  }, function (e) { if (e.status === 404) return { sha: null, obj: null }; throw e; }).then(function (o) {
    var obj = o.obj; if (!obj || !Array.isArray(obj.sheikhs)) obj = { sheikhs: [] };
    var res = fn(obj) || obj;
    var body = { message: 'update audio', content: enc(JSON.stringify(res, null, 1)), branch: CFG.branch };
    if (o.sha) body.sha = o.sha;
    return gh('PUT', '/contents/library/audio.json', body).then(function () { return res; });
  }).catch(function (e) {
    if ((e.status === 409 || e.status === 422) && n < 4) return wait(1500 * (n + 1)).then(function () { return updateAudio(fn, n + 1); });
    throw e;
  });
}
function saveAudio(fn, okMsg) {
  busy = true;
  return updateAudio(fn).then(function (res) {
    busy = false; AUD = res; ls('aud:idx', JSON.stringify(res)); closeModal(); afterAudioChange(); if (okMsg) toast(okMsg);
    return true;
  }).catch(function (e) {
    busy = false; var er = $('er');
    var msg = 'ذخیره نشد: ' + String((e && e.message) || e).replace(/</g, '');
    if (er) { er.textContent = msg; var g = $('go'); if (g) g.disabled = false; } else toast(msg);
    return false;
  });
}
function newId(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
function shOf(o, id) { for (var i = 0; i < o.sheikhs.length; i++) if (o.sheikhs[i].id === id) return o.sheikhs[i]; return null; }

function askSheikh(sh) {
  modal('<h3>' + (sh ? 'ویرایش شیخ' : 'شیخ جدید') + '</h3><input id="sn" maxlength="120" placeholder="نام شیخ (هر اسمی که می‌خواهی)"><input id="sk" maxlength="200" placeholder="کلمات کلیدی برای پیدا کردن پست‌های کانال (اختیاری، با ویرگول)"><div class="er" id="er"></div><button class="pri" id="go">ذخیره</button> <button class="sec" id="mx">لغو</button>');
  $('sn').value = sh ? sh.name : ''; $('sk').value = sh && sh.kw ? sh.kw : ''; $('mx').onclick = closeModal;
  $('go').onclick = function () {
    var n = $('sn').value.replace(/\s+/g, ' ').trim(); if (!n) { $('er').textContent = 'نام را بنویس'; return; }
    $('go').disabled = true; $('er').textContent = 'در حال ذخیره...';
    var kw = $('sk').value.replace(/\s+/g, ' ').trim();
    if (sh) { var id = sh.id; saveAudio(function (o) { var s = shOf(o, id); if (s) { s.name = n; if (kw) s.kw = kw; else delete s.kw; } return o; }, 'ذخیره شد').then(function (ok) { if (ok && curSh) $('title').textContent = curSh.name; }); }
    else { var nid = newId('s'); saveAudio(function (o) { var ns = { id: nid, name: n, tracks: [] }; if (kw) ns.kw = kw; o.sheikhs.push(ns); return o; }, 'شیخ اضافه شد').then(function (ok) { if (ok && findSh(nid)) openSheikh(nid); }); }
  };
}
function askDelSheikh(sh) {
  modal('<h3>حذف شیخ</h3><p class="mu" id="dm"></p><div class="er" id="er"></div><button class="dng" id="go">حذف</button> <button class="sec" id="mx">لغو</button>');
  $('dm').textContent = '«' + sh.name + '» و فهرست ' + shTracks(sh).length + ' صوتیه‌اش از برنامه حذف شود؟ (خود فایل‌ها در گیتهاب می‌مانند)';
  $('mx').onclick = closeModal;
  $('go').onclick = function () {
    $('go').disabled = true; var id = sh.id;
    saveAudio(function (o) { o.sheikhs = o.sheikhs.filter(function (s) { return s.id !== id; }); return o; }, 'حذف شد').then(function (ok) { if (ok && inAud && !findSh(id)) closeAud(); });
  };
}
function askLink(sh) {
  modal('<h3>افزودن با لینک</h3><p class="mu">لینک مستقیم فایل صوتی (mp3 و ...) را بنویس. اگر چند لینک داری، هر کدام را در یک خط بگذار؛ عنوان‌ها از نام فایل ساخته می‌شود.</p><input id="lt" maxlength="150" placeholder="عنوان (فقط برای یک لینک)"><textarea id="lu" rows="4" dir="ltr" placeholder="https://..."></textarea><div class="er" id="er"></div><button class="pri" id="go">افزودن</button> <button class="sec" id="mx">لغو</button>');
  $('mx').onclick = closeModal;
  $('go').onclick = function () {
    var us = $('lu').value.split(/\s+/).filter(function (x) { return x; });
    if (!us.length) { $('er').textContent = 'لینک را بنویس'; return; }
    for (var i = 0; i < us.length; i++) if (!/^https:\/\/\S+$/i.test(us[i])) { $('er').textContent = 'لینک باید با https:// شروع شود'; return; }
    var one = us.length === 1 && $('lt').value.trim();
    $('go').disabled = true; $('er').textContent = 'در حال ذخیره...';
    var id = sh.id, add = us.map(function (u, k) {
      var nm = decodeURIComponent((u.split('?')[0].split('/').pop() || 'audio')).replace(/\.[^.]+$/, '');
      return { id: newId('t') + k, t: one || titleFrom(nm), u: u };
    });
    saveAudio(function (o) { var s = shOf(o, id); if (s) { shTracks(s); add.forEach(function (t) { s.tracks.push(t); }); } return o; }, 'اضافه شد');
  };
}
function titleFrom(name) {
  return name.replace(AUDIO_EXT, '').replace(/[_]+/g, ' ').replace(/^\s*\d+\s*[-_.)\u2013]\s*/, '').trim() || name;
}
function askTrack(sh, t) {
  modal('<h3>ویرایش عنوان</h3><input id="tt" maxlength="150" placeholder="عنوان"><div class="er" id="er"></div><button class="pri" id="go">ذخیره</button> <button class="sec" id="mx">لغو</button>');
  $('tt').value = t.t; $('mx').onclick = closeModal;
  $('go').onclick = function () {
    var v = $('tt').value.replace(/\s+/g, ' ').trim(); if (!v) { $('er').textContent = 'عنوان را بنویس'; return; }
    $('go').disabled = true; var sid = sh.id, tid = t.id;
    saveAudio(function (o) { var s = shOf(o, sid); if (s) { var i = findTr(s, tid); if (i >= 0) s.tracks[i].t = v; } return o; }, 'ذخیره شد');
  };
}
function askDelTrack(sh, t) {
  modal('<h3>حذف صوتی</h3><p class="mu" id="dm"></p><div class="er" id="er"></div><button class="dng" id="go">حذف</button> <button class="sec" id="mx">لغو</button>');
  $('dm').textContent = '«' + t.t + '» حذف شود؟';
  $('mx').onclick = closeModal;
  $('go').onclick = function () {
    $('go').disabled = true; var sid = sh.id, tid = t.id, u = t.u;
    if (ap.tid === tid) { AP.pause(); AP.removeAttribute('src'); AP.load(); ap.sh = null; ap.tid = null; }
    saveAudio(function (o) { var s = shOf(o, sid); if (s) s.tracks = s.tracks.filter(function (x) { return x.id !== tid; }); return o; }, 'حذف شد').then(function (ok) {
      if (!ok) return;
      updMP();
      if (!/^https?:/i.test(u)) {   // best effort: also remove the file from the repo
        var p = 'library/audio/' + u.split('/').map(encodeURIComponent).join('/');
        gh('GET', '/contents/' + p + '?ref=' + CFG.branch).then(function (f) { return gh('DELETE', '/contents/' + p, { message: 'remove audio', sha: f.sha, branch: CFG.branch }); }).catch(function () { });
      }
    });
  };
}
function moveTrack(sh, t, d) {
  var sid = sh.id, tid = t.id;
  saveAudio(function (o) {
    var s = shOf(o, sid); if (!s) return o; var i = findTr(s, tid), j = i + d;
    if (i >= 0 && j >= 0 && j < s.tracks.length) { var x = s.tracks[i]; s.tracks[i] = s.tracks[j]; s.tracks[j] = x; }
    return o;
  });
}
function natCmp(a, b) { return String(a).localeCompare(String(b), 'ar', { numeric: true, sensitivity: 'base' }); }
function sortTracks(sh) {
  var sid = sh.id;
  saveAudio(function (o) { var s = shOf(o, sid); if (s) s.tracks.sort(function (a, b) { return natCmp(a.t, b.t); }); return o; }, 'بر اساس نام مرتب شد');
}

/* ---------- admin: sync repo folder ---------- */
function syncFolder(sh) {
  busy = true; toast('در حال بررسی پوشه...');
  gh('GET', '/contents/library/audio/' + encodeURIComponent(sh.id) + '?ref=' + CFG.branch).then(function (list) {
    busy = false;
    var have = {}; shTracks(sh).forEach(function (t) { have[t.u] = 1; });
    var files = (Array.isArray(list) ? list : []).filter(function (f) { return f.type === 'file' && AUDIO_EXT.test(f.name) && !have[sh.id + '/' + f.name]; });
    files.sort(function (a, b) { return natCmp(a.name, b.name); });
    if (!files.length) { toast('فایل جدیدی در پوشه نیست'); return; }
    var sid = sh.id, add = files.map(function (f, k) { return { id: newId('t') + k, t: titleFrom(f.name), u: sid + '/' + f.name, s: f.size }; });
    saveAudio(function (o) { var s = shOf(o, sid); if (s) { shTracks(s); add.forEach(function (t) { s.tracks.push(t); }); } return o; }, add.length + ' صوتی اضافه شد');
  }).catch(function (e) {
    busy = false; toast(e.status === 404 ? 'پوشه‌ای برای این شیخ در گیتهاب نیست: library/audio/' + sh.id : 'خطا: ' + String(e.message || e));
  });
}

/* ---------- admin: upload from the phone ---------- */
var pendingSh = null;
function addFromPhone(sh) {
  if (!window.Native || typeof Native.pickAudio !== 'function') { toast('فقط داخل اپ کار می‌کند'); return; }
  pendingSh = sh; toast('در حال خواندن فایل...'); Native.pickAudio();
}
window.onAudioPicked = function (name, size) {
  var sh = pendingSh;
  if (!name || !sh) { toast('فایلی انتخاب نشد'); return; }
  if (size > MAXA) {
    modal('<h3>فایل بزرگ است</h3><p class="mu">حجم این فایل ' + fmtSize(size) + ' است. آپلود از داخل برنامه تا ' + fmtSize(MAXA) + ' ممکن است. برای فایل‌های بزرگ‌تر آن را در پوشه‌ی گیتهاب بگذار و «همگام‌سازی پوشه» را بزن، یا از «+ لینک» استفاده کن.</p><button class="sec" id="mx">باشه</button>');
    $('mx').onclick = closeModal; return;
  }
  var ext = (name.match(/\.([A-Za-z0-9]{1,5})$/) || [0, 'mp3'])[1].toLowerCase();
  modal('<h3 id="mh"></h3><p class="mu" id="mi"></p><input id="at" maxlength="150" placeholder="عنوان"><div class="er" id="er"></div><button class="pri" id="go">آپلود</button> <button class="sec" id="mx">لغو</button>');
  $('mh').textContent = 'افزودن به «' + sh.name + '»';
  $('mi').textContent = name + '  (' + fmtSize(size) + ')';
  $('at').value = titleFrom(name); $('mx').onclick = closeModal;
  $('go').onclick = function () {
    var t = $('at').value.replace(/\s+/g, ' ').trim(); if (!t) { $('er').textContent = 'عنوان را بنویس'; return; }
    uploadAudio(sh, t, ext, size);
  };
};
function uploadAudio(sh, title, ext, size) {
  var tid = newId('t'), sid = sh.id, path = 'library/audio/' + sid + '/' + tid + '.' + ext, CH = 3 * 1024 * 1024, off = 0, parts = [], cancel = false;
  busy = true; if (window.Native) Native.keepOn(true);
  modal('<h3>در حال آپلود</h3><p class="mu">برنامه را نبند و از صفحه خارج نشو.</p><div class="pb"><i id="pf"></i></div><div class="mu" id="pt">خواندن فایل...</div><div class="er" id="er"></div><button class="sec" id="mx">لغو</button>');
  $('mx').onclick = function () { cancel = true; };
  function end() { busy = false; if (window.Native) Native.keepOn(false); }
  function fail(e) {
    end(); parts = null;
    modal('<h3>آپلود کامل نشد</h3><p class="er" id="em"></p><button class="sec" id="mx">بستن</button>');
    $('em').textContent = cancel ? 'لغو شد' : String((e && e.message) || e);
    $('mx').onclick = closeModal;
  }
  function step() {
    if (cancel) return fail('لغو شد');
    if (off >= size) return send();
    var r = Native.audioChunk(off, Math.min(CH, size - off));
    if (!r) return fail('خواندن فایل ممکن نشد');
    parts.push(r); off += CH;
    $('pf').style.width = Math.min(50, Math.round(off / size * 50)) + '%';
    setTimeout(step, 0);
  }
  function send() {
    $('pt').textContent = 'در حال ارسال به گیتهاب... (ممکن است چند دقیقه طول بکشد)'; $('pf').style.width = '60%';
    var b64 = parts.join(''); parts = null; var fileSent = false;
    var iv = setInterval(function () { var w = parseFloat($('pf') ? $('pf').style.width : 100) || 100; if ($('pf') && w < 95) $('pf').style.width = (w + 1) + '%'; }, Math.max(1000, size / 1048576 * 400));
    putFile(path, b64, 'add audio', 0).then(function () {
      fileSent = true; clearInterval(iv); $('pt').textContent = 'در حال ثبت در فهرست...'; $('pf').style.width = '98%';
      var tr = { id: tid, t: title, u: sid + '/' + tid + '.' + ext, s: size };
      return updateAudio(function (o) { var s = shOf(o, sid); if (s) { shTracks(s); s.tracks.push(tr); } return o; });
    }).then(function (res) {
      end(); AUD = res; ls('aud:idx', JSON.stringify(res)); closeModal(); afterAudioChange(); toast('صوتی اضافه شد');
    }).catch(function (e) {
      clearInterval(iv);
      fail(fileSent ? new Error('فایل آپلود شد ولی در فهرست ثبت نشد (' + ((e && e.message) || e) + '). «همگام‌سازی پوشه» را بزن تا اضافه شود.') : e);
    });
  }
  step();
}

/* ---------- start ---------- */
setTab(aTab);
loadAudio();
