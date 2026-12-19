/* ---------- offline downloads: whole library, one sheikh, one book, one track ---------- */
var DL = { run: false, cancel: false };
var AW = {};
function nat() { return typeof Native !== 'undefined' && Native.dlAudio; }
function sz(n) {
  if (!n || n < 0) return '';
  if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
  return Math.max(1, Math.round(n / 1048576)) + ' MB';
}
(function () {
  var st = document.createElement('style');
  st.textContent = '.tdl{background:none;border:1px solid var(--bd);border-radius:50%;width:34px;height:34px;min-width:34px;color:var(--fg);font-size:15px;padding:0;margin:0}' +
    '.dlw{background:rgba(220,150,0,.12);border-radius:10px;padding:8px 10px;margin:8px 0;font-size:14px;line-height:1.8}';
  document.head.appendChild(st);
})();

window.onAudioDl = function (url, s, n) {
  var w = AW[url];
  if (s === 'p') { if (w && w.p) w.p(n); return; }
  if (w) { delete AW[url]; w.r({ st: s, n: n }); }
};
function dlTrackUrl(url, onProg) {
  return new Promise(function (res) { AW[url] = { r: res, p: onProg }; Native.dlAudio(url); });
}

/* size estimate from the repo file list (one API call; may fail without VPN - then no size is shown) */
var EST = null, estP = null;
function estimate() {
  if (estP) return estP;
  estP = new Promise(function (res) {
    var done = false, t = setTimeout(function () { if (!done) { done = true; res(null); } }, 8000);
    var h = { 'Accept': 'application/vnd.github+json' }; if (TOKEN) h['Authorization'] = 'Bearer ' + TOKEN;
    fetch(API + '/git/trees/' + CFG.branch + '?recursive=1', { headers: h, cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw 0; return r.json();
    }).then(function (j) {
      var b = 0, a = 0;
      (j.tree || []).forEach(function (e) {
        if (e.type !== 'blob' || e.path.indexOf('library/') !== 0) return;
        if (e.path.indexOf('library/audio/') === 0) { if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|amr|mp4)$/i.test(e.path)) a += e.size || 0; }
        else if (/\.(jpe?g|png|webp|txt)$/i.test(e.path)) b += e.size || 0;
      });
      EST = { book: b, audio: a };
    }).catch(function () { EST = null; }).then(function () { if (!done) { done = true; clearTimeout(t); res(EST); } });
  });
  return estP;
}

/* load many images (they land in the app's private cache through the proxy) */
function preload(urls, cb) {
  return new Promise(function (res) {
    var i = 0, act = 0, fin = false;
    function pump() {
      while (act < 3 && i < urls.length && !DL.cancel) {
        (function (u) {
          act++; var im = new Image(), d = false;
          function end(ok) { if (d) return; d = true; act--; cb(ok); pump(); }
          im.onload = function () { end(true); }; im.onerror = function () { end(false); };
          im.src = u;
        })(urls[i++]);
      }
      if (act === 0 && (i >= urls.length || DL.cancel) && !fin) { fin = true; res(); }
    }
    pump();
  });
}
function summaryImgs(b) {
  if (!b.summary) return Promise.resolve([]);
  return fetch(bookBase(b) + b.summary + '?t=' + Date.now()).then(function (x) { return x.ok ? x.text() : ''; }).then(function (t) {
    return (t.match(/^@img .+$/gm) || []).map(function (l) { return bookBase(b) + l.slice(5).trim(); });
  }).catch(function () { return []; });
}
function bookUrls(b) {
  var u = []; if (b.cover) u.push(bookBase(b) + b.cover);
  for (var k = 1; k <= (b.count || 0); k++) u.push(pageUrl(b, k));
  return u;
}

/* ---- one book (reader button) ---- */
function dlBookUI(b) {
  if (DL.run) { toast('یک دانلود دیگر در حال انجام است'); return; }
  DL.run = true; DL.cancel = false;
  var urls = bookUrls(b), done = 0, bad = 0;
  toast('در حال ذخیره برای خواندن آفلاین...');
  summaryImgs(b).then(function (si) {
    urls = urls.concat(si);
    return preload(urls, function (ok) { done++; if (!ok) bad++; if (done % 10 === 0) toast('ذخیره شد: ' + done + ' / ' + urls.length); });
  }).then(function () {
    DL.run = false;
    if (!bad) { ls('dl:b:' + b.id, '1'); toast('کتاب ذخیره شد و آفلاین باز می‌شود'); }
    else toast(bad + ' فایل دانلود نشد؛ اینترنت/فیلترشکن را بررسی کن و دوباره بزن');
  });
}

/* ---- tracks ---- */
function trackDlBtn(t, after) {
  if (!nat()) return null;
  var url = trackUrl(t), has = false;
  try { has = Native.hasAudio(url); } catch (e) { }
  var b = document.createElement('button'); b.className = 'tdl'; b.textContent = has ? '\u2713' : '\u2B07';
  b.onclick = function (ev) {
    ev.stopPropagation();
    if (has) { toast('روی گوشی ذخیره است'); return; }
    if (DL.run) { toast('یک دانلود دیگر در حال انجام است'); return; }
    DL.run = true; DL.cancel = false; b.textContent = '\u2026';
    dlTrackUrl(url, function (n) { b.textContent = Math.round(n / 1048576) + 'M'; }).then(function (r) {
      DL.run = false;
      if (r.st === 'ok' || r.st === 'skip') { toast('ذخیره شد'); has = true; }
      else toast('دانلود نشد: ' + String(r.st).replace(/^err:/, ''));
      if (after) after();
    });
  };
  return b;
}
function sheikhDlBtn(sh) {
  if (!nat()) return null;
  var tr = shTracks(sh), urls = [], seen = {};
  tr.forEach(function (t) { var u = trackUrl(t); if (!seen[u]) { seen[u] = 1; urls.push(u); } });
  var left = urls.filter(function (u) { try { return !Native.hasAudio(u); } catch (e) { return true; } });
  var row = document.createElement('div'); row.className = 'arow';
  var b = document.createElement('button'); b.className = 'sec';
  if (!left.length) { b.textContent = '\u2713 همه‌ی صوتی‌های این شیخ روی گوشی ذخیره است'; b.onclick = function () { toast('آفلاین پخش می‌شود'); }; row.appendChild(b); return row; }
  b.textContent = '\u2B07 دانلود همه‌ی صوتی‌های این شیخ (' + left.length + ' فایل)';
  b.onclick = function () { runDownload({ books: false, audio: true, only: urls }); };
  row.appendChild(b); return row;
}

/* ---- the big download (progress dialog) ---- */
function runDownload(o) {
  if (DL.run) { toast('یک دانلود دیگر در حال انجام است'); return; }
  DL.run = true; DL.cancel = false;
  var jobs = [], bookN = 0, audN = 0, audDone = 0, bookDone = 0, bad = 0, okAny = false, streak = 0, abortMsg = '';
  var bl = o.books ? books.slice() : [];
  var audUrls = [];
  if (o.audio && nat()) {
    var seen = {};
    (o.only || (function () { var a = []; (AUD.sheikhs || []).forEach(function (sh) { shTracks(sh).forEach(function (t) { a.push(trackUrl(t)); }); }); return a; })()).forEach(function (u) { if (!seen[u]) { seen[u] = 1; audUrls.push(u); } });
  }
  bl.forEach(function (b) { bookN += bookUrls(b).length; });
  audN = audUrls.length;
  modal('<h3>در حال دانلود...</h3><div class="pb"><i id="dlb"></i></div><div class="mu" id="dl1"></div><div class="mu" id="dl2"></div><div class="mu">برنامه را باز نگه دار و اینترنت/فیلترشکن را قطع نکن.</div><div class="er" id="dle"></div><button class="dng" id="dlx">لغو</button>');
  try { Native.keepOn(true); } catch (e) { }
  function upd(extra) {
    var tot = bookN + audN, d = bookDone + audDone;
    $('dlb').style.width = (tot ? Math.min(100, d / tot * 100) : 0) + '%';
    $('dl1').textContent = bl.length ? 'کتاب‌ها: ' + bookDone + ' / ' + bookN + ' صفحه' : '';
    $('dl2').textContent = audN ? 'صوتی‌ها: ' + audDone + ' / ' + audN + ' فایل' + (extra ? ' (' + extra + ')' : '') : '';
  }
  $('dlx').onclick = function () { DL.cancel = true; try { Native.dlCancel(); } catch (e) { } $('dlx').textContent = 'در حال توقف...'; };
  function hit(ok) { if (ok) { okAny = true; streak = 0; } else { bad++; if (++streak >= 8 && !okAny) { abortMsg = 'اتصال برقرار نشد. اینترنت یا فیلترشکن را بررسی کن.'; DL.cancel = true; try { Native.dlCancel(); } catch (e) { } } } }
  upd();
  var p = Promise.resolve();
  bl.forEach(function (b) {
    p = p.then(function () {
      if (DL.cancel) return;
      if (b.tx) fetch(bookBase(b) + 'text.dat').catch(function () { });
      if (b.toc) fetch(bookBase(b) + 'toc.dat').catch(function () { });
      return summaryImgs(b).then(function (si) {
        bookN += si.length; upd();
        return preload(bookUrls(b).concat(si), function (ok) { bookDone++; hit(ok); upd(); });
      }).then(function () { if (!DL.cancel) ls('dl:b:' + b.id, '1'); });
    });
  });
  audUrls.forEach(function (u) {
    p = p.then(function () {
      if (DL.cancel) return;
      return dlTrackUrl(u, function (n) { upd(sz(n)); }).then(function (r) {
        audDone++;
        if (r.st === 'ok' || r.st === 'skip') hit(true); else if (r.st !== 'cancel') { hit(false); if (/كافي|کافی/.test(r.st)) { abortMsg = 'فضای گوشی کافی نیست.'; DL.cancel = true; } }
        upd();
      });
    });
  });
  p.then(function () {
    DL.run = false; try { Native.keepOn(false); } catch (e) { }
    if (DL.cancel) {
      modal('<h3>دانلود متوقف شد</h3><p class="mu">' + (abortMsg || 'هر چه دانلود شده روی گوشی مانده است و دفعه‌ی بعد از همان‌جا ادامه می‌دهد.') + '</p><button class="pri" id="dlc">بستن</button>');
    } else if (bad) {
      modal('<h3>دانلود تمام شد (با ' + bad + ' خطا)</h3><p class="mu">چند فایل دانلود نشد. فیلترشکن را روشن کن و دوباره «دانلود همه» را بزن؛ فقط موارد ناقص دانلود می‌شوند.</p><button class="pri" id="dlc">بستن</button>');
    } else {
      if (o.books && o.audio && !o.only) ls('dl:all', String(Date.now()));
      modal('<h3>\u2713 دانلود کامل شد</h3><p class="mu">همه‌چیز روی گوشی ذخیره شد و بدون اینترنت هم باز می‌شود. با پاک‌کردن برنامه همه‌ی این فایل‌ها هم پاک می‌شود.</p><button class="pri" id="dlc">بستن</button>');
    }
    $('dlc').onclick = function () { closeModal(); if (typeof renderSheikh === 'function' && curSh) renderSheikh(); };
  });
}

var WARN = '<div class="dlw">\u26A0 دانلود کامل اینترنت زیادی مصرف می‌کند و ممکن است سنگین و طولانی باشد. برای دانلود کتاب‌ها و دروس صوتی بهتر است <b>فیلترشکن را روشن کنی</b> و ترجیحاً به وای‌فای وصل باشی.</div>';
function estLine(e) {
  if (!e) return 'حجم دقیق در دسترس نیست (ممکن است چند صد مگابایت یا بیشتر باشد).';
  return 'حجم تقریبی: کتاب‌ها ' + sz(e.book) + ' + صوتی‌ها ' + sz(e.audio) + ' = ' + sz(e.book + e.audio);
}

/* ---- manager (the ⬇ button in the header) ---- */
function dlManager() {
  var info = {}; try { info = JSON.parse(Native.storageInfo()); } catch (e) { }
  modal('<h3>دانلود و ذخیره روی گوشی</h3>' +
    '<p class="mu">فضای اشغال‌شده: ' + (sz((info.audio || 0) + (info.cache || 0)) || '0') + ' (کتاب‌ها ' + (sz(info.cache) || '0') + '، صوتی‌ها ' + (sz(info.audio) || '0') + ')' + (info.free ? '<br>فضای آزاد گوشی: ' + sz(info.free) : '') + '</p>' +
    '<p class="mu" id="dles">در حال محاسبه‌ی حجم...</p>' + WARN +
    '<button class="pri" id="dA">\u2B07 دانلود همه (کتاب‌ها + صوتی‌ها)</button><br>' +
    '<button class="sec" id="dB">فقط کتاب‌ها</button> <button class="sec" id="dC">فقط صوتی‌ها</button><br>' +
    '<button class="dng" id="dD">\uD83D\uDDD1 پاک کردن همه‌ی دانلودها</button> <button class="sec" id="mx">بستن</button>');
  estimate().then(function (e) { var el = $('dles'); if (el) el.textContent = estLine(e); });
  $('mx').onclick = closeModal;
  $('dA').onclick = function () { closeModal(); runDownload({ books: true, audio: true }); };
  $('dB').onclick = function () { closeModal(); runDownload({ books: true, audio: false }); };
  $('dC').onclick = function () { closeModal(); runDownload({ books: false, audio: true }); };
  var armed = false;
  $('dD').onclick = function () {
    if (!armed) { armed = true; this.textContent = 'مطمئنی؟ دوباره بزن'; return; }
    try { Native.clearDownloads(); } catch (e) { }
    ['dl:all'].forEach(function (k) { ls(k, null); }); books.forEach(function (b) { ls('dl:b:' + b.id, null); });
    closeModal(); toast('دانلودها پاک شد'); if (curSh) renderSheikh();
  };
}

/* ---- first launch question ---- */
function firstRunAsk() {
  estimate().then(function (e) {
    if ($('modal').hidden === false || ls('dl:asked')) return;
    modal('<h3>کل برنامه روی گوشی ذخیره شود؟</h3>' +
      '<p class="mu">می‌خواهی همه‌ی کتاب‌ها و دروس صوتی یک‌جا دانلود و در برنامه حفظ شود تا بعداً بدون اینترنت هم باز شوند؟ یا ترجیح می‌دهی خودت هر کدام را خواستی دانلود کنی؟</p>' +
      '<p class="mu">' + estLine(e) + '</p>' + WARN +
      '<p class="mu">با پاک‌کردن برنامه همه‌ی فایل‌های ذخیره‌شده هم پاک می‌شوند. هر وقت خواستی از دکمه‌ی \u2B07 بالای صفحه هم می‌توانی دانلود کنی.</p>' +
      '<button class="pri" id="fy">\u2B07 بله، همه را دانلود کن</button><br><button class="sec" id="fn">نه، خودم هرکدام را خواستم دانلود می‌کنم</button>');
    $('fy').onclick = function () { ls('dl:asked', '1'); closeModal(); runDownload({ books: true, audio: true }); };
    $('fn').onclick = function () { ls('dl:asked', '1'); closeModal(); toast('هر وقت خواستی از دکمه‌ی \u2B07 بالا دانلود کن'); };
  });
}
(function () {
  if (!nat()) return;
  var b = document.getElementById('bDl'); if (b) b.onclick = dlManager;
  if (ls('dl:asked')) return;
  var tries = 0, iv = setInterval(function () {
    tries++;
    var ready = (books && books.length) || (AUD && AUD.sheikhs && AUD.sheikhs.length);
    if (ls('dl:asked') || tries > 40) { clearInterval(iv); return; }
    if (ready && $('modal').hidden && !cur) { clearInterval(iv); firstRunAsk(); }
  }, 1000);
})();
