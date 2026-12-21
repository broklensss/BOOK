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
  if (DL.run) { toast('هناك تنزيل آخر قيد التنفيذ'); return; }
  DL.run = true; DL.cancel = false;
  var urls = bookUrls(b), done = 0, bad = 0;
  toast('جارٍ الحفظ للقراءة دون إنترنت...');
  summaryImgs(b).then(function (si) {
    urls = urls.concat(si);
    return preload(urls, function (ok) { done++; if (!ok) bad++; if (done % 10 === 0) toast('تم الحفظ: ' + done + ' / ' + urls.length); });
  }).then(function () {
    DL.run = false;
    if (!bad) { ls('dl:b:' + b.id, '1'); toast('تم حفظ الكتاب ويُفتح دون إنترنت'); }
    else toast(bad + ' ملف لم يُنزَّل؛ تحقّق من الإنترنت/VPN ثم أعد المحاولة');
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
    if (has) { toast('محفوظ على الهاتف'); return; }
    if (DL.run) { toast('هناك تنزيل آخر قيد التنفيذ'); return; }
    DL.run = true; DL.cancel = false; b.textContent = '\u2026';
    dlTrackUrl(url, function (n) { b.textContent = Math.round(n / 1048576) + 'M'; }).then(function (r) {
      DL.run = false;
      if (r.st === 'ok' || r.st === 'skip') { toast('تم الحفظ'); has = true; }
      else toast('تعذّر التنزيل: ' + String(r.st).replace(/^err:/, ''));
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
  if (!left.length) { b.textContent = '\u2713 جميع صوتيات هذا الشيخ محفوظة على الهاتف'; b.onclick = function () { toast('تُشغَّل دون إنترنت'); }; row.appendChild(b); return row; }
  b.textContent = '\u2B07 تنزيل جميع صوتيات هذا الشيخ (' + left.length + ' ملف)';
  b.onclick = function () { runDownload({ books: false, audio: true, only: urls }); };
  row.appendChild(b); return row;
}

/* ---- the big download (progress dialog) ---- */
function runDownload(o) {
  if (DL.run) { toast('هناك تنزيل آخر قيد التنفيذ'); return; }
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
  modal('<h3>جارٍ التنزيل...</h3><div class="pb"><i id="dlb"></i></div><div class="mu" id="dl1"></div><div class="mu" id="dl2"></div><div class="mu">أبقِ التطبيق مفتوحاً ولا تقطع الإنترنت أو VPN.</div><div class="er" id="dle"></div><button class="dng" id="dlx">إلغاء</button>');
  try { Native.keepOn(true); } catch (e) { }
  function upd(extra) {
    var tot = bookN + audN, d = bookDone + audDone;
    $('dlb').style.width = (tot ? Math.min(100, d / tot * 100) : 0) + '%';
    $('dl1').textContent = bl.length ? 'الكتب: ' + bookDone + ' / ' + bookN + ' صفحة' : '';
    $('dl2').textContent = audN ? 'الصوتيات: ' + audDone + ' / ' + audN + ' ملف' + (extra ? ' (' + extra + ')' : '') : '';
  }
  $('dlx').onclick = function () { DL.cancel = true; try { Native.dlCancel(); } catch (e) { } $('dlx').textContent = 'جارٍ الإيقاف...'; };
  function hit(ok) { if (ok) { okAny = true; streak = 0; } else { bad++; if (++streak >= 8 && !okAny) { abortMsg = 'تعذّر الاتصال. تحقّق من الإنترنت أو VPN.'; DL.cancel = true; try { Native.dlCancel(); } catch (e) { } } } }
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
        if (r.st === 'ok' || r.st === 'skip') hit(true); else if (r.st !== 'cancel') { hit(false); if (/كافي|کافی/.test(r.st)) { abortMsg = 'مساحة الهاتف غير كافية.'; DL.cancel = true; } }
        upd();
      });
    });
  });
  p.then(function () {
    DL.run = false; try { Native.keepOn(false); } catch (e) { }
    if (DL.cancel) {
      modal('<h3>توقّف التنزيل</h3><p class="mu">' + (abortMsg || 'ما تم تنزيله بقي على الهاتف، وسيُكمَل في المرة القادمة من حيث توقف.') + '</p><button class="pri" id="dlc">إغلاق</button>');
    } else if (bad) {
      modal('<h3>انتهى التنزيل (مع ' + bad + ' خطأ)</h3><p class="mu">لم تُنزَّل بعض الملفات. شغّل VPN ثم اضغط «تنزيل الكل» مرة أخرى؛ سيُنزَّل غير المكتمل فقط.</p><button class="pri" id="dlc">إغلاق</button>');
    } else {
      if (o.books && o.audio && !o.only) ls('dl:all', String(Date.now()));
      modal('<h3>\u2713 اكتمل التنزيل</h3><p class="mu">تم حفظ كل شيء على الهاتف ويُفتح دون إنترنت. عند حذف التطبيق تُحذف هذه الملفات أيضاً.</p><button class="pri" id="dlc">إغلاق</button>');
    }
    $('dlc').onclick = function () { closeModal(); if (typeof renderSheikh === 'function' && curSh) renderSheikh(); };
  });
}

var WARN = '<div class="dlw">\u26A0 التنزيل الكامل يستهلك كثيراً من بيانات الإنترنت وقد يكون ثقيلاً وطويلاً. يُفضَّل لتنزيل الكتب والدروس الصوتية <b>تشغيل VPN</b> والاتصال بالواي فاي.</div>';
function estLine(e) {
  if (!e) return 'الحجم الدقيق غير متاح (قد يبلغ مئات الميغابايت أو أكثر).';
  return 'الحجم التقريبي: الكتب ' + sz(e.book) + ' + الصوتيات ' + sz(e.audio) + ' = ' + sz(e.book + e.audio);
}

/* ---- manager (the ⬇ button in the header) ---- */
function dlManager() {
  var info = {}; try { info = JSON.parse(Native.storageInfo()); } catch (e) { }
  modal('<h3>التنزيل والحفظ على الهاتف</h3>' +
    '<p class="mu">المساحة المستخدمة: ' + (sz((info.audio || 0) + (info.cache || 0)) || '0') + ' (الكتب ' + (sz(info.cache) || '0') + '، الصوتيات ' + (sz(info.audio) || '0') + ')' + (info.free ? '<br>المساحة الحرة في الهاتف: ' + sz(info.free) : '') + '</p>' +
    '<p class="mu" id="dles">جارٍ حساب الحجم...</p>' + WARN +
    '<button class="pri" id="dA">\u2B07 تنزيل الكل (الكتب + الصوتيات)</button><br>' +
    '<button class="sec" id="dB">الكتب فقط</button> <button class="sec" id="dC">الصوتيات فقط</button><br>' +
    '<button class="dng" id="dD">\uD83D\uDDD1 حذف كل التنزيلات</button> <button class="sec" id="mx">إغلاق</button>');
  estimate().then(function (e) { var el = $('dles'); if (el) el.textContent = estLine(e); });
  $('mx').onclick = closeModal;
  $('dA').onclick = function () { closeModal(); runDownload({ books: true, audio: true }); };
  $('dB').onclick = function () { closeModal(); runDownload({ books: true, audio: false }); };
  $('dC').onclick = function () { closeModal(); runDownload({ books: false, audio: true }); };
  var armed = false;
  $('dD').onclick = function () {
    if (!armed) { armed = true; this.textContent = 'متأكد؟ اضغط مرة أخرى'; return; }
    try { Native.clearDownloads(); } catch (e) { }
    ['dl:all'].forEach(function (k) { ls(k, null); }); books.forEach(function (b) { ls('dl:b:' + b.id, null); });
    closeModal(); toast('تم حذف التنزيلات'); if (curSh) renderSheikh();
  };
}

/* ---- first launch question ---- */
function firstRunAsk() {
  estimate().then(function (e) {
    if ($('modal').hidden === false || ls('dl:asked')) return;
    modal('<h3>حفظ كل التطبيق على الهاتف؟</h3>' +
      '<p class="mu">هل تريد تنزيل جميع الكتب والدروس الصوتية دفعة واحدة وحفظها في التطبيق لتُفتح لاحقاً دون إنترنت؟ أم تفضّل تنزيل ما تريده بنفسك؟</p>' +
      '<p class="mu">' + estLine(e) + '</p>' + WARN +
      '<p class="mu">عند حذف التطبيق تُحذف الملفات المحفوظة أيضاً. ويمكنك التنزيل في أي وقت من زر \u2B07 أعلى الصفحة.</p>' +
      '<button class="pri" id="fy">\u2B07 نعم، نزّل الكل</button><br><button class="sec" id="fn">لا، سأنزّل ما أريده بنفسي</button>');
    $('fy').onclick = function () { ls('dl:asked', '1'); closeModal(); runDownload({ books: true, audio: true }); };
    $('fn').onclick = function () { ls('dl:asked', '1'); closeModal(); toast('متى شئت نزّل من زر \u2B07 في الأعلى'); };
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
