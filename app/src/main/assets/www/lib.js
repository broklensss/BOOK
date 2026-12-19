/* ---------- big-library features: continue reading, list view, bookmarks, contents, full-text search ---------- */
(function () {
  var st = document.createElement('style');
  st.textContent =
    '.chips{flex-wrap:wrap;overflow-x:visible}' +
    '.srow{display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap}.srow button{flex:1;min-width:90px;margin:0;font-size:13px;padding:8px 6px}' +
    '#cont{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--acc);border-radius:12px;padding:10px 12px;margin:0 0 10px}' +
    '#cont b{flex:1;font-size:14px;line-height:1.5}#cont small{display:block;color:var(--mut);font-weight:normal}' +
    'body.lv #grid{display:block}body.lv .card{display:flex;align-items:stretch;margin-bottom:8px;min-height:70px}' +
    'body.lv .cover{width:56px;min-width:56px;padding-bottom:0;height:auto}body.lv .cx{flex:1;min-width:0;padding:6px 0}' +
    'body.lv .ct{min-height:0;padding:4px 10px 2px}body.lv .ca{margin-top:0;padding:0 10px 2px;font-size:13px}' +
    'body.lv .cm{display:block;font-size:12px;color:var(--mut);padding:0 10px}body.lv .gh{margin:10px 2px 6px}' +
    'body.lv .bar{position:absolute;bottom:0;left:0;right:0}body.lv .sbtn{position:static;margin:6px}' +
    '.bmi{display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--bd);padding:7px 0;font-size:14px}.bmi span{flex:1;line-height:1.6}' +
    '.bmi button{margin:0;padding:5px 10px;font-size:13px}.toci{padding:6px 0;border-bottom:1px solid var(--bd);font-size:14px;line-height:1.6}' +
    '.gres{padding:8px 0;border-bottom:1px solid var(--bd)}.gres h4{margin:0 0 4px;font-size:15px}.gres h4 small{font-weight:normal;color:var(--mut)}' +
    '.gsn{font-size:13px;line-height:1.8;padding:4px 0;color:var(--fg)}.gsn mark{background:rgba(255,200,0,.45);color:inherit;border-radius:3px}.gsn a{color:var(--acc);font-weight:bold}';
  document.head.appendChild(st);
})();

function openBookAt(b, p) { window.__goPage = p; openBook(b); }
function goPage(n) {
  if (!cur) return; closeModal();
  var r = $('reader'); r.scrollTop = (Math.max(1, Math.min(cur.count, n)) - 1) * boxH(); upd();
}
function lastBook() { var id = ls('last'); for (var i = 0; i < books.length; i++) if (books[i].id === id) return books[i]; return null; }

/* ---- continue card, search row, list-view toggle ---- */
function setupHome() {
  var q = $('q'); if (!q || $('srow')) return;
  var cont = document.createElement('div'); cont.id = 'cont'; cont.hidden = true; q.parentNode.insertBefore(cont, q);
  var row = document.createElement('div'); row.id = 'srow'; row.className = 'srow';
  function mk(t, fn) { var b = document.createElement('button'); b.className = 'sec'; b.textContent = t; b.onclick = fn; row.appendChild(b); return b; }
  mk('\uD83D\uDD0E جست‌وجو در متن', openGS);
  mk('\uD83D\uDD16 نشانه‌ها', openAllBm);
  var vb = mk(ls('view') === 'list' ? '\u25A6 کارتی' : '\u2630 فهرست', function () {
    var on = !document.body.classList.contains('lv'); document.body.classList.toggle('lv', on); ls('view', on ? 'list' : 'grid');
    vb.textContent = on ? '\u25A6 کارتی' : '\u2630 فهرست';
  });
  q.parentNode.insertBefore(row, q);
  document.body.classList.toggle('lv', ls('view') === 'list');
}
window.afterRender = function () {
  setupHome();
  var c = $('cont'), b = lastBook(), p = b ? parseFloat(ls('pos:' + b.id) || 0) : 0;
  if (!c) return;
  if (!b || p < 0.01 || $('q').value.trim()) { c.hidden = true; return; }
  c.hidden = false; c.innerHTML = '';
  var t = document.createElement('b'); t.textContent = '\u25B6 ادامه‌ی مطالعه: ' + b.title;
  var sm = document.createElement('small'); sm.textContent = Math.round(p * 100) + '٪ خوانده شده'; t.appendChild(sm);
  var go = document.createElement('button'); go.className = 'pri'; go.textContent = 'ادامه'; go.onclick = function () { openBook(b); };
  c.appendChild(t); c.appendChild(go);
};

/* ---- bookmarks + notes (stored only inside the app) ---- */
function bmGet(b) { try { return JSON.parse(ls('bm:' + b.id) || '[]'); } catch (e) { return []; } }
function bmSet(b, a) { ls('bm:' + b.id, a.length ? JSON.stringify(a) : null); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function openBm() {
  if (!cur) return; var b = cur, p = pageNow();
  var hasToc = !!b.toc;
  modal('<h3>' + esc(b.title) + '</h3>' +
    '<div class="mu">نشانه‌ی صفحه‌ی ' + p + '</div><input id="bn" maxlength="200" placeholder="یادداشت (اختیاری)">' +
    '<button class="pri" id="bad">\uD83D\uDD16 افزودن نشانه</button> ' + (hasToc ? '<button class="sec" id="btc">\uD83D\uDCD1 فهرست کتاب</button> ' : '') + '<button class="sec" id="mx">بستن</button>' +
    '<div id="bl"></div><div id="tc"></div>');
  $('mx').onclick = closeModal;
  function list() {
    var a = bmGet(b).sort(function (x, y) { return x.p - y.p; }), el = $('bl'); el.innerHTML = '';
    if (!a.length) { el.innerHTML = '<p class="mu">هنوز نشانه‌ای نگذاشته‌ای.</p>'; return; }
    a.forEach(function (m) {
      var d = document.createElement('div'); d.className = 'bmi';
      var s = document.createElement('span'); s.textContent = 'صفحه ' + m.p + (m.n ? ' — ' + m.n : ''); d.appendChild(s);
      var g = document.createElement('button'); g.className = 'pri'; g.textContent = 'برو'; g.onclick = function () { goPage(m.p); }; d.appendChild(g);
      var x = document.createElement('button'); x.className = 'dng'; x.textContent = '\uD83D\uDDD1'; x.onclick = function () { bmSet(b, bmGet(b).filter(function (k) { return !(k.p === m.p && k.t === m.t); })); list(); }; d.appendChild(x);
      el.appendChild(d);
    });
  }
  list();
  $('bad').onclick = function () {
    var a = bmGet(b); a.push({ p: p, n: $('bn').value.trim(), t: Date.now() }); bmSet(b, a); $('bn').value = ''; list(); toast('نشانه گذاشته شد');
  };
  if (hasToc) $('btc').onclick = function () {
    var el = $('tc'); el.innerHTML = '<p class="mu">در حال بارگذاری...</p>';
    fetch(bookBase(b) + 'toc.dat').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (t) {
      el.innerHTML = '';
      t.forEach(function (e) {
        var d = document.createElement('div'); d.className = 'toci'; d.style.paddingRight = (Math.max(0, e[0] - 1) * 14) + 'px';
        var a = document.createElement('a'); a.href = '#'; a.textContent = e[1] + '  \u00b7  ' + e[2]; a.onclick = function (ev) { ev.preventDefault(); goPage(e[2]); };
        d.appendChild(a); el.appendChild(d);
      });
      if (!t.length) el.innerHTML = '<p class="mu">فهرستی ثبت نشده.</p>';
    }).catch(function () { el.innerHTML = '<p class="er">فهرست بارگذاری نشد (اینترنت/فیلترشکن).</p>'; });
  };
}
document.getElementById('bBm').onclick = openBm;

function openAllBm() {
  var items = [];
  books.forEach(function (b) { bmGet(b).forEach(function (m) { items.push({ b: b, m: m }); }); });
  items.sort(function (x, y) { return y.m.t - x.m.t; });
  modal('<h3>نشانه‌های من</h3><div id="bl"></div><button class="sec" id="mx">بستن</button>');
  $('mx').onclick = closeModal;
  var el = $('bl');
  if (!items.length) { el.innerHTML = '<p class="mu">هنوز نشانه‌ای نداری. داخل کتاب، منو را باز کن و دکمه‌ی \uD83D\uDD16 را بزن.</p>'; return; }
  items.forEach(function (it) {
    var d = document.createElement('div'); d.className = 'bmi';
    var s = document.createElement('span'); s.textContent = it.b.title + ' — صفحه ' + it.m.p + (it.m.n ? ' — ' + it.m.n : ''); d.appendChild(s);
    var g = document.createElement('button'); g.className = 'pri'; g.textContent = 'برو'; g.onclick = function () { closeModal(); openBookAt(it.b, it.m.p); }; d.appendChild(g);
    el.appendChild(d);
  });
}

/* ---- full-text search over every book that has text (text.dat) ---- */
var GS = 0;
function openGS() {
  var tb = books.filter(function (b) { return b.tx; });
  modal('<h3>جست‌وجو در متن کتاب‌ها</h3><input id="gq" placeholder="کلمه یا عبارت... (برای عبارت دقیق، داخل \" \" بنویس)">' +
    '<button class="pri" id="gg">جست‌وجو</button> <button class="sec" id="mx">بستن</button>' +
    '<div class="mu" id="gst">' + (tb.length ? 'جست‌وجو در متن ' + tb.length + ' کتاب (از ' + books.length + ' کتاب)' : 'هنوز هیچ کتابی متن جست‌وجوپذیر ندارد. با ابزار واردکردن (tools/import_books.py) کتاب‌ها را همراه متن آماده کن. فعلاً فقط نام کتاب و مؤلف جست‌وجو می‌شود.') + '</div><div id="gr"></div>');
  $('mx').onclick = function () { GS++; closeModal(); };
  var inp = $('gq'); inp.focus();
  inp.onkeydown = function (e) { if (e.key === 'Enter') $('gg').click(); };
  $('gg').onclick = function () { runGS(inp.value); };
}
function runGS(raw) {
  var id = ++GS, q = String(raw || '').trim(); if (!q) return;
  var phrase = /^["\u00ab].+["\u00bb]$/.test(q), nq = nz(q.replace(/["\u00ab\u00bb]/g, ''));
  var toks = phrase ? [nq] : nq.split(' ').filter(Boolean);
  if (!toks.length) return;
  var res = $('gr'), st = $('gst'); res.innerHTML = '';
  // titles/authors first
  var meta = books.filter(function (b) { return nz(b.title + ' ' + (b.au || '')).indexOf(nq) >= 0; });
  if (meta.length) {
    var h = document.createElement('div'); h.className = 'gres'; h.innerHTML = '<h4>در نام کتاب‌ها / مؤلف</h4>';
    meta.slice(0, 20).forEach(function (b) {
      var a = document.createElement('div'); a.className = 'gsn'; var l = document.createElement('a'); l.href = '#'; l.textContent = b.title + (b.au ? ' — ' + b.au : '');
      l.onclick = function (e) { e.preventDefault(); closeModal(); openBook(b); }; a.appendChild(l); h.appendChild(a);
    }); res.appendChild(h);
  }
  var tb = books.filter(function (b) { return b.tx; }), i = 0, total = 0, MAXR = 300;
  function done(msg) { if (id === GS && st) st.textContent = msg; }
  function next() {
    if (id !== GS || !$('gr')) return;
    if (i >= tb.length || total >= MAXR) { done(total ? (total + (total >= MAXR ? '+' : '') + ' نتیجه در ' + tb.length + ' کتاب') : (tb.length ? 'در متن کتاب‌ها چیزی پیدا نشد.' : 'متنی برای جست‌وجو نیست.')); return; }
    var b = tb[i++]; st.textContent = 'در حال جست‌وجو: ' + i + ' از ' + tb.length + ' کتاب — ' + total + ' نتیجه';
    fetch(bookBase(b) + 'text.dat').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      if (id !== GS) return;
      var pages = j.pages || [], hits = [];
      for (var p = 0; p < pages.length && total + hits.length < MAXR; p++) {
        var t = nz(pages[p]), ok = true, at = -1;
        for (var k = 0; k < toks.length; k++) { var x = t.indexOf(toks[k]); if (x < 0) { ok = false; break; } if (at < 0) at = x; }
        if (ok) hits.push({ p: p + 1, t: t, at: at, len: toks[0].length });
      }
      if (hits.length) {
        total += hits.length;
        var box = document.createElement('div'); box.className = 'gres';
        var hd = document.createElement('h4'); hd.textContent = b.title; if (b.au) { var sm = document.createElement('small'); sm.textContent = '  — ' + b.au; hd.appendChild(sm); }
        box.appendChild(hd);
        hits.slice(0, 5).forEach(function (h) {
          var d = document.createElement('div'); d.className = 'gsn';
          var a = document.createElement('a'); a.href = '#'; a.textContent = 'ص ' + h.p + ': '; a.onclick = function (e) { e.preventDefault(); closeModal(); openBookAt(b, h.p); };
          d.appendChild(a);
          var s0 = Math.max(0, h.at - 40), pre = h.t.slice(s0, h.at), mid = h.t.slice(h.at, h.at + h.len), post = h.t.slice(h.at + h.len, h.at + h.len + 80);
          d.appendChild(document.createTextNode((s0 > 0 ? '\u2026' : '') + pre));
          var m = document.createElement('mark'); m.textContent = mid; d.appendChild(m);
          d.appendChild(document.createTextNode(post + '\u2026')); box.appendChild(d);
        });
        if (hits.length > 5) { var mo = document.createElement('div'); mo.className = 'mu'; mo.textContent = '+ ' + (hits.length - 5) + ' صفحه‌ی دیگر در همین کتاب'; box.appendChild(mo); }
        res.appendChild(box);
      }
    }).catch(function () { }).then(function () { setTimeout(next, 0); });
  }
  next();
}
