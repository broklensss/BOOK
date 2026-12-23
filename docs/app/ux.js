/* ---------- settings (theme, text size), favorites, sorting ---------- */
(function () {
  var st = document.createElement('style');
  st.textContent = '.fv{position:absolute;top:6px;right:6px;background:rgba(0,0,0,.55);color:#ffd54a;border:0;border-radius:16px;width:34px;height:34px;font-size:17px;padding:0;z-index:2}' +
    'body.lv .fv{top:auto;bottom:6px;right:8px}.opt{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}.opt button{flex:1;min-width:70px;margin:0}.opt button.on{background:var(--acc);color:#fff;border-color:var(--acc)}';
  document.head.appendChild(st);
})();

/* favorites */
function favGet() { try { return JSON.parse(ls('fav') || '[]'); } catch (e) { return []; } }
function isFav(b) { return favGet().indexOf(b.id) >= 0; }
function favToggle(b) {
  var a = favGet(), i = a.indexOf(b.id);
  if (i >= 0) a.splice(i, 1); else a.push(b.id);
  ls('fav', a.length ? JSON.stringify(a) : null); return i < 0;
}
var FAVON = false, SORT = ls('sort') || 'def';
var _mkCard = mkCard;
mkCard = function (b) {
  var c = _mkCard(b);
  var f = document.createElement('button'); f.className = 'fv'; f.textContent = isFav(b) ? '\u2605' : '\u2606';
  f.onclick = function (e) { e.stopPropagation(); var on = favToggle(b); f.textContent = on ? '\u2605' : '\u2606'; toast(on ? 'أُضيف إلى المفضلة' : 'أُزيل من المفضلة'); if (FAVON) render(); };
  c.appendChild(f); return c;
};
/* sort + favorites filter work on top of render(): re-order the cards already built */
var _render = render;
render = function () {
  var keep = books; 
  if (FAVON) { var fv = favGet(); books = books.filter(function (b) { return fv.indexOf(b.id) >= 0; }); }
  try { if (SORT !== 'def') books = books.slice().sort(sorter()); _render(); } finally { books = keep; }
  if (FAVON) { var m = $('msg'); if (m && !$('grid').children.length) m.textContent = 'لم تُضِف أي كتاب إلى المفضلة (☆) بعد.'; }
};
function sorter() {
  if (SORT === 'new') return function (a, b) { return (b.added || 0) - (a.added || 0); };
  if (SORT === 'alpha') return function (a, b) { return String(a.title).localeCompare(String(b.title), 'ar'); };
  if (SORT === 'prog') return function (a, b) { return (parseFloat(ls('pos:' + b.id) || 0)) - (parseFloat(ls('pos:' + a.id) || 0)); };
  return function () { return 0; };
}

/* extra buttons in the home search row (added once the row exists) */
(function () {
  var t = setInterval(function () {
    var row = document.getElementById('srow'); if (!row) return; clearInterval(t);
    var fb = document.createElement('button'); fb.className = 'sec'; fb.textContent = '\u2606 المفضلة';
    fb.onclick = function () { FAVON = !FAVON; fb.textContent = FAVON ? '\u2605 المفضلة' : '\u2606 المفضلة'; fb.classList.toggle('on', FAVON); render(); };
    row.appendChild(fb);
    var names = { def: 'الترتيب: التصنيف', 'new': 'الترتيب: الأحدث', alpha: 'الترتيب: أبجدي', prog: 'الترتيب: المقروءة' }, order = ['def', 'new', 'alpha', 'prog'];
    var sb = document.createElement('button'); sb.className = 'sec'; sb.textContent = names[SORT] || names.def;
    sb.onclick = function () { SORT = order[(order.indexOf(SORT) + 1) % order.length]; ls('sort', SORT); sb.textContent = names[SORT]; render(); };
    row.appendChild(sb);
  }, 300);
})();

/* settings dialog */
function openSettings() {
  var th = ls('theme') || 'auto', z = parseFloat(ls('zoom') || '1') || 1;
  modal('<h3>الإعدادات</h3><div class="mu">السمة</div><div class="opt" id="oth"></div><div class="mu">حجم الخط والصفحات</div><div class="opt" id="ozm"></div><div class="mu">اللغة</div><div class="opt notr" id="olg"></div><button class="sec" id="mx">إغلاق</button>');
  $('mx').onclick = closeModal;
  function row(id, items, cur, fn) {
    var el = $(id); el.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button'); b.className = 'sec' + (String(it[0]) === String(cur) ? ' on' : ''); b.textContent = it[1];
      b.onclick = function () { fn(it[0]); }; el.appendChild(b);
    });
  }
  function drawT() { row('oth', [['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']], th, function (v) { th = v; ls('theme', v === 'auto' ? null : v); var d = document.documentElement; if (v === 'auto') d.removeAttribute('data-theme'); else d.setAttribute('data-theme', v); drawT(); }); }
  function drawZ() { row('ozm', [[0.9, 'صغير'], [1, 'عادي'], [1.15, 'كبير'], [1.3, 'كبير جداً']], z, function (v) { z = v; ls('zoom', v === 1 ? null : String(v)); document.documentElement.style.zoom = v; drawZ(); }); }
  function drawL() { row('olg', [['ar', 'العربية'], ['fa', 'فارسی']], LANG, function (v) { if (v !== LANG) setLang(v); }); }
  drawT(); drawZ(); drawL();
}
document.getElementById('bSet').onclick = openSettings;
document.getElementById('q').oninput = function () { render(); };
