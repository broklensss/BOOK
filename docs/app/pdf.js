/* ---------- PDF reader: any PDF on the phone, rendered offline by Android (PdfRenderer) ---------- */
(function () {
  window.inP = false;
  if (!window.Native || typeof Native.viewPdfPick !== 'function') return;   // web / iPhone: not available
  var doc = null, zoom = 1, io = null, saveT = null;

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function recent() { try { return JSON.parse(ls('pdf:recent') || '[]'); } catch (e) { return []; } }
  function remember(page) {
    if (!doc) return;
    var l = recent().filter(function (r) { return r.u !== doc.uri; });
    l.unshift({ u: doc.uri, n: doc.name, p: page, t: doc.pages });
    ls('pdf:recent', JSON.stringify(l.slice(0, 10)));
  }
  function menu() {
    var h = '<h3>' + T('قراءة ملف PDF', 'خواندن فایل PDF') + '</h3><button class="pri" id="pOpen" style="width:100%">' + T('فتح ملف من الهاتف', 'باز کردن فایل از گوشی') + '</button><div id="pRec"></div><button class="sec" id="mx" style="width:100%">' + T('إغلاق', 'بستن') + '</button>';
    modal(h);
    $('mx').onclick = closeModal;
    $('pOpen').onclick = function () { closeModal(); Native.viewPdfPick(); };
    recent().forEach(function (r) {
      var b = el('button', 'mi'); var s = el('span');
      s.appendChild(el('b', 'notr', r.n)); s.appendChild(el('small', null, T('صفحة ', 'صفحه ') + r.p + ' / ' + r.t));
      b.appendChild(el('span', 'ico', 'PDF')); b.appendChild(s);
      b.onclick = function () { closeModal(); Native.openPdfUri(r.u); };
      $('pRec').appendChild(b);
    });
  }
  // one more small button in the row of book tools
  var entry = el('button', 'sec', T('ملف PDF', 'فایل PDF')); entry.id = 'bPdf'; entry.onclick = menu;
  // the tool row is built by lib.js a moment later: wait for it
  (function place(tries) {
    var row = $('srow');
    if (row) row.insertBefore(entry, row.firstChild);
    else if (tries < 50) setTimeout(function () { place(tries + 1); }, 100);
    else $('bkwrap').appendChild(entry);
  })(0);

  window.onPdfOpened = function (j) {
    if (!j || !j.ok) {
      var why = j && j.reason;
      toast(why === 'locked' ? T('هذا الملف محمي بكلمة مرور', 'این فایل رمز دارد') : why === 'gone' ? T('لم يعد الملف متاحاً، افتحه من جديد', 'فایل دیگر در دسترس نیست؛ دوباره بازش کنید') : T('تعذّر فتح الملف', 'فایل باز نشد'));
      if (why === 'gone' && j.uri) ls('pdf:recent', JSON.stringify(recent().filter(function (r) { return r.u !== j.uri; })));
      return;
    }
    if ($('trs') && !$('modal').hidden) {   // a transfer is running: closing its window would cut it off
      toast(T('أوقف نقل الملفات أولاً ثم افتح ملف PDF', 'اول انتقال فایل را متوقف کنید، بعد PDF را باز کنید'));
      try { Native.closePdf(); } catch (e) { }
      return;
    }
    if (window.inP) closeP(true);
    if (!$('modal').hidden) closeModal();
    var before = $('title').textContent;
    var old = recent().filter(function (r) { return r.u === j.uri; })[0];
    doc = j; doc.before = before; window.inP = true; zoom = 1;
    $('pview').hidden = false; $('title').textContent = String(j.name).replace(/\.pdf$/i, '');
    build(old ? old.p : 1); remember(old ? old.p : 1); syncUI();
  };

  function pages() { return [].slice.call(document.querySelectorAll('#pview .pg')); }
  function widthPx() { var v = $('pview'); return Math.round(Math.min(2200, (v.clientWidth || 390) * zoom * (window.devicePixelRatio || 1))); }
  function load(pg) {
    var img = pg.firstChild, src = '/_pdf/' + doc.gen + '/' + pg.getAttribute('data-n') + '/' + widthPx();
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  }
  function current() {
    var v = $('pview'), list = pages(), top = v.getBoundingClientRect().top + 60;
    for (var i = 0; i < list.length; i++) if (list[i].getBoundingClientRect().bottom > top) return i + 1;
    return list.length || 1;
  }
  function go(n) {
    var list = pages(); n = Math.max(1, Math.min(list.length, n | 0));
    var v = $('pview'); v.scrollTop += list[n - 1].getBoundingClientRect().top - v.getBoundingClientRect().top - 56; update(n);
  }
  function update(n) { var b = $('pNum'); if (b) b.textContent = n + ' / ' + doc.pages; }
  function setZoom(z) {
    var at = current(); zoom = Math.max(1, Math.min(4, z));
    var box = $('pPages'); box.style.width = (zoom * 100) + '%';
    pages().forEach(function (p) { if (p.firstChild.getAttribute('src')) load(p); });
    go(at);
  }
  function build(start) {
    var v = $('pview'); v.innerHTML = ''; v.className = ls('pdf:night') === '1' ? 'night' : '';
    var bar = el('div', 'qbar'); v.appendChild(bar);
    function btn(label, fn) { var b = el('button', 'sec', label); b.onclick = fn; bar.appendChild(b); return b; }
    btn('−', function () { setZoom(zoom - 0.5); });
    btn('+', function () { setZoom(zoom + 0.5); });
    var num = btn('', function () {
      modal('<h3>' + T('الانتقال إلى صفحة', 'رفتن به صفحه') + '</h3><input id="pg" type="number" min="1" max="' + doc.pages + '" style="width:100%"><button class="pri" id="go">' + T('اذهب', 'برو') + '</button> <button class="sec" id="mx">' + T('إغلاق', 'بستن') + '</button>');
      $('mx').onclick = closeModal; $('go').onclick = function () { var n = parseInt($('pg').value, 10); closeModal(); if (n) go(n); };
    }); num.id = 'pNum'; num.dir = 'ltr';
    bar.appendChild(el('span', 'sp'));
    btn(T('ليلي', 'شب'), function () { var on = v.className !== 'night'; v.className = on ? 'night' : ''; ls('pdf:night', on ? '1' : null); });
    var box = el('div'); box.id = 'pPages'; v.appendChild(box);
    for (var i = 0; i < doc.pages; i++) {
      var p = el('div', 'pg'); p.setAttribute('data-n', i);
      var img = el('img'); img.alt = ''; img.style.aspectRatio = '1 / ' + doc.ratio; img.style.minHeight = Math.round(((v.clientWidth || 390) - 8) * doc.ratio) + 'px';
      img.onload = function () { this.style.minHeight = ''; this.style.aspectRatio = ''; };
      p.appendChild(img); box.appendChild(p);
    }
    if (io) io.disconnect();
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) load(e.target);
          else if (e.target.firstChild.getAttribute('src')) {            // free the memory of far-away pages
            var im = e.target.firstChild; if (im.clientHeight) im.style.minHeight = im.clientHeight + 'px'; im.removeAttribute('src');
          }
        });
      }, { root: v, rootMargin: '150% 0px' });
      pages().forEach(function (p) { io.observe(p); });
    } else pages().forEach(load);
    v.onscroll = function () { var n = current(); update(n); clearTimeout(saveT); saveT = setTimeout(function () { remember(current()); }, 700); };
    update(start); if (start > 1) setTimeout(function () { go(start); }, 80);
  }
  window.closeP = function (keepNative) {
    var before = doc ? doc.before : 'المكتبة';
    if (doc) remember(current());
    if (io) { io.disconnect(); io = null; }
    window.inP = false; doc = null; $('pview').hidden = true; $('pview').innerHTML = '';
    if (keepNative !== true) { try { Native.closePdf(); } catch (e) { } }
    $('title').textContent = before; syncUI();
  };
  if (typeof Native.takePendingPdf === 'function') Native.takePendingPdf();
})();
