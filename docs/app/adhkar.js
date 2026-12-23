/* ---------- الأذكار (حصن المسلم): categories + a counter for every dhikr ---------- */
(function () {
  var ZD = null, ZL = null, done = {}, curC = null, FS = parseFloat(ls('z:fs')) || 24;
  window.inZ = false;
  var QUICK = [[1, 'أذكار الصباح'], [200, 'أذكار المساء'], [27, 'أذكار بعد الصلاة'], [2, 'أذكار النوم'], [3, 'أذكار الاستيقاظ'], [96, 'دعاء السفر']];

  function nd(n) { try { return Number(n).toLocaleString(LANG === 'fa' ? 'fa-IR' : 'ar-EG', { useGrouping: false }); } catch (e) { return String(n); } }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function norm(s) { return String(s).replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ی/g, 'ي').replace(/ک/g, 'ك'); }
  function cname(c) { return (LANG === 'fa' && (c.fa || (window.FA_CATS && FA_CATS[c.id]))) || c.c; }
  function plainText(x) { return x.p.map(function (s) { return s[0] === 'q' ? '﴿' + s[2] + '﴾' : s[1]; }).join(' '); }
  function zLoad() {
    if (ZD) return Promise.resolve(ZD);
    if (ZL) return ZL;
    ZL = fetch('data/adhkar.json').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) { ZD = j; return j; });
    ZL.catch(function () { ZL = null; });
    return ZL;
  }
  function byId(id) { for (var i = 0; i < ZD.length; i++) if (ZD[i].id === id) return ZD[i]; return null; }

  window.adhkarOpened = function () {
    var box = $('zlist');
    if (!ZD) { box.innerHTML = ''; var l = el('div', 'mu', 'جارٍ التحميل...'); l.style.cssText = 'text-align:center;padding:30px'; box.appendChild(l); }
    zLoad().then(drawList).catch(function () {
      box.innerHTML = ''; var m = el('div', 'mu', 'تعذّر تحميل الأذكار'); m.style.cssText = 'text-align:center;padding:30px'; box.appendChild(m);
      var b = el('button', 'pri', 'إعادة المحاولة'); b.onclick = adhkarOpened; box.appendChild(b);
    });
  };

  function drawList() {
    var box = $('zlist'); box.innerHTML = '';
    var h = new Date().getHours(), hot = h < 12 ? 'الصباح' : (h >= 15 ? 'المساء' : '');
    if (hot) { var tip = el('div', 'zhead', hot === 'الصباح' ? 'حان وقت أذكار الصباح' : 'حان وقت أذكار المساء'); box.appendChild(tip); }
    var q = el('div', 'zq');
    QUICK.forEach(function (x, i) {
      var c = byId(x[0]); if (!c) return;
      var b = el('button', (x[0] === 1 && hot === 'الصباح') || (x[0] === 200 && hot === 'المساء') ? 'hot' : '', x[1]); b.onclick = function () { openZ(x[0]); }; q.appendChild(b);
    });
    box.appendChild(q);
    var inp = el('input'); inp.id = 'zq'; inp.setAttribute('placeholder', 'ابحث في الأذكار...'); inp.value = window.__zq || ''; box.appendChild(inp);
    var list = el('div'); box.appendChild(list);
    var draw = function () {
      window.__zq = inp.value; var t = norm(inp.value.trim()); list.innerHTML = '';
      var num = 0;
      ZD.forEach(function (c) {
        num++; list.setAttribute('data-n', num);
        if (t && norm(c.c).indexOf(t) < 0 && norm(cname(c)).indexOf(t) < 0) return;
        var r = el('button', 'qrow'); r.appendChild(el('span', 'qnum', nd(list.getAttribute('data-n'))));
        var tt = el('span', 'qt'); tt.appendChild(el('b', null, cname(c)));
        tt.appendChild(el('small', null, nd(c.a.length) + ' ' + (c.a.length >= 3 && c.a.length <= 10 ? 'أذكار' : 'ذكر')));
        r.appendChild(tt); r.onclick = function () { openZ(c.id); }; list.appendChild(r);
      });
      if (!list.children.length) { var m = el('div', 'mu', 'لا توجد نتائج'); m.style.cssText = 'text-align:center;padding:20px'; list.appendChild(m); }
    };
    inp.oninput = draw; draw();
    var src = el('div', 'qsrc', 'المصدر: حصن المسلم — سعيد بن علي بن وهف القحطاني'); box.appendChild(src);
  }

  window.openZ = function (id) {
    zLoad().then(function () {
      var c = byId(id); if (!c) return;
      curC = c; done = {}; window.inZ = true;
      var v = $('zview'); v.hidden = false; v.scrollTop = 0; v.style.setProperty('--qfs', FS + 'px');
      $('title').textContent = cname(c); drawCat(); syncUI();
    }).catch(function () { toast('تعذّر تحميل الأذكار'); });
  };
  window.closeZ = function () {
    window.inZ = false; $('zview').hidden = true; $('zview').innerHTML = ''; curC = null;
    $('title').textContent = 'المكتبة'; syncUI();
  };

  function drawCat() {
    var v = $('zview'), c = curC; v.innerHTML = '';
    var total = c.a.length;
    var pr = el('div', 'zprog'); var lb = el('b', null, ''); lb.id = 'zlb'; pr.appendChild(lb);
    var bar = el('div', 'bar'); var fill = el('i'); fill.id = 'zfill'; bar.appendChild(fill); pr.appendChild(bar);
    [['A−', -2], ['A+', 2]].forEach(function (x) {
      var b = el('button', 'dsm', x[0]); b.onclick = function () { FS = Math.max(18, Math.min(44, FS + x[1])); ls('z:fs', String(FS)); v.style.setProperty('--qfs', FS + 'px'); }; pr.appendChild(b);
    });
    var rs = el('button', 'dsm', 'إعادة'); rs.onclick = function () { done = {}; drawCat(); }; pr.appendChild(rs);
    v.appendChild(pr);
    var body = el('div', 'qbody'); v.appendChild(body);
    c.a.forEach(function (x, i) {
      var card = el('div', 'dcard'); card.id = 'zc' + i;
      x.p.forEach(function (s) {
        card.appendChild(s[0] === 'q' ? el('div', 'dtext kf notr', s[1]) : el('div', 'dtext zt notr', s[1]));
      });
      if (x.s) card.appendChild(el('div', 'zsrc notr', x.s));
      var f = el('div', 'dfoot');
      var cp = el('button', 'dsm', 'نسخ'); cp.onclick = function () { try { navigator.clipboard.writeText(plainText(x)).then(function () { toast('تم النسخ'); }, function () { toast('تعذّر النسخ'); }); } catch (e) { toast('تعذّر النسخ'); } };
      f.appendChild(cp); f.appendChild(el('span', 'sp'));
      var b = el('button', 'dcnt'); b.id = 'zb' + i; f.appendChild(b);
      b.onclick = function () {
        var left = (done[i] === undefined ? x.n : done[i]);
        if (left <= 0) return;
        done[i] = left - 1; try { if (navigator.vibrate) navigator.vibrate(left - 1 ? 12 : 40); } catch (e) { }
        paint(i); progress();
      };
      card.appendChild(f); body.appendChild(card); paint(i);
    });
    body.appendChild(el('div', 'qsrc', 'المصدر: حصن المسلم'));
    progress();
  }
  function paint(i) {
    var x = curC.a[i], left = done[i] === undefined ? x.n : done[i], b = $('zb' + i), card = $('zc' + i);
    if (!b) return;
    b.textContent = left > 0 ? (x.n > 1 ? nd(left) + ' ×' : 'تم') : '✓';
    card.classList.toggle('done', left <= 0);
  }
  function progress() {
    var c = curC, n = 0; c.a.forEach(function (x, i) { var l = done[i] === undefined ? x.n : done[i]; if (l <= 0) n++; });
    var lb = $('zlb'); if (lb) lb.textContent = nd(n) + ' / ' + nd(c.a.length);
    var f = $('zfill'); if (f) f.style.width = (n / c.a.length * 100) + '%';
    if (n === c.a.length && c.a.length > 0 && !window.__zdone) { window.__zdone = true; toast('تقبّل الله منك — أتممت الأذكار'); setTimeout(function () { window.__zdone = false; }, 4000); }
  }
})();
