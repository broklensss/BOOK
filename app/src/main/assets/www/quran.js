/* ---------- القرآن الكريم: list of surahs / juz / bookmarks and a reader ---------- */
(function () {
  var FA_NAMES = ['فاتحه', 'بقره', 'آل‌عمران', 'نساء', 'مائده', 'انعام', 'اعراف', 'انفال', 'توبه', 'یونس', 'هود', 'یوسف', 'رعد', 'ابراهیم', 'حجر', 'نحل', 'اسراء', 'کهف', 'مریم', 'طه', 'انبیاء', 'حج', 'مؤمنون', 'نور', 'فرقان', 'شعراء', 'نمل', 'قصص', 'عنکبوت', 'روم', 'لقمان', 'سجده', 'احزاب', 'سبأ', 'فاطر', 'یس', 'صافات', 'ص', 'زمر', 'غافر', 'فصلت', 'شوری', 'زخرف', 'دخان', 'جاثیه', 'احقاف', 'محمد', 'فتح', 'حجرات', 'ق', 'ذاریات', 'طور', 'نجم', 'قمر', 'الرحمن', 'واقعه', 'حدید', 'مجادله', 'حشر', 'ممتحنه', 'صف', 'جمعه', 'منافقون', 'تغابن', 'طلاق', 'تحریم', 'ملک', 'قلم', 'حاقه', 'معارج', 'نوح', 'جن', 'مزمل', 'مدثر', 'قیامت', 'انسان', 'مرسلات', 'نبأ', 'نازعات', 'عبس', 'تکویر', 'انفطار', 'مطففین', 'انشقاق', 'بروج', 'طارق', 'اعلی', 'غاشیه', 'فجر', 'بلد', 'شمس', 'لیل', 'ضحی', 'انشراح', 'تین', 'علق', 'قدر', 'بینه', 'زلزله', 'عادیات', 'قارعه', 'تکاثر', 'عصر', 'همزه', 'فیل', 'قریش', 'ماعون', 'کوثر', 'کافرون', 'نصر', 'مسد', 'اخلاص', 'فلق', 'ناس'];
  // first verse of each juz: [surah, ayah]
  var JUZ = [[1, 1], [2, 142], [2, 253], [3, 92], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41], [9, 94], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56], [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1]];
  var BISM = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';

  var QD = null, QL = null, view = 'surah', qs = 0, FS = parseFloat(ls('q:fs')) || 26;
  var MODE = ls('q:mode') || 'mushaf';
  var QA = null, playing = null, obs = null, saveT = null, vis = {};
  window.inQ = false;

  function nd(n) { try { return Number(n).toLocaleString(LANG === 'fa' ? 'fa-IR' : 'ar-EG', { useGrouping: false }); } catch (e) { return String(n); } }
  function pad3(n) { return ('00' + n).slice(-3); }
  function norm(s) { return String(s).replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ی/g, 'ي').replace(/ک/g, 'ك').toLowerCase(); }
  function sname(s) { return LANG === 'fa' ? FA_NAMES[s.n - 1] : s.a; }
  function qLoad() {
    if (QD) return Promise.resolve(QD);
    if (QL) return QL;
    QL = fetch('data/quran.json').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) { QD = j; return j; });
    QL.catch(function () { QL = null; });
    return QL;
  }
  function lastPos() { try { var l = JSON.parse(ls('q:last') || 'null'); return l && l.s ? l : null; } catch (e) { return null; } }
  function bms() { try { return JSON.parse(ls('q:bm') || '[]'); } catch (e) { return []; } }
  function hasBm(s, a) { return bms().indexOf(s + ':' + a) >= 0; }
  function toggleBm(s, a) {
    var l = bms(), k = s + ':' + a, i = l.indexOf(k);
    if (i >= 0) l.splice(i, 1); else l.unshift(k);
    ls('q:bm', l.length ? JSON.stringify(l.slice(0, 200)) : null); return i < 0;
  }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function ayaCount(n) { return nd(n) + ' ' + (n >= 3 && n <= 10 ? 'آيات' : 'آية'); }

  /* ----- search inside the verses ----- */
  var IDX = null;
  function plain(t) { return t.replace(/[\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u0640\u200f]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/ی/g, 'ي').replace(/ى/g, 'ي').replace(/ک/g, 'ك').replace(/ة/g, 'ه'); }
  // Uthmani spelling writes many long vowels as a small "dagger" alef: match both with and without it
  function forms(t) { return [plain(t.replace(/و\u0670/g, 'ا').replace(/ى\u0670/g, 'ى').replace(/\u0670/g, 'ا')), plain(t.replace(/\u0670/g, '')), plain(t.replace(/(و\u064E)\u0670/g, '$1ا').replace(/\u0670/g, ''))]; }
  function searchVerses(query) {
    if (!IDX) {
      IDX = [];
      QD.forEach(function (s) { (s.c || s.v).forEach(function (txt, i) { var f = forms(txt); IDX.push([s.n, i + 1, ' ' + f.join(' | ') + ' ']); }); });
    }
    var q = plain(query.replace(/\u0670/g, '')).replace(/\s+/g, ' ').trim();
    return q.replace(/ /g, '').length < 3 ? [] : IDX.filter(function (r) { return r[2].indexOf(q) >= 0; });
  }
  function verseResults(list, query) {
    var hits = searchVerses(query);
    if (!hits.length) return;
    var h = el('div', 'zhead', 'في الآيات: ' + nd(hits.length)); h.id = 'vcount'; h.style.marginTop = '10px'; list.appendChild(h);
    hits.slice(0, 60).forEach(function (r) {
      var s = QD[r[0] - 1], c = el('button', 'dcard vhit'); c.style.cssText = 'display:block;width:100%;text-align:start;color:var(--fg)';
      var tx = el('div', 'dtext kf notr', s.v[r[1] - 1] + window.qMark(r[1])); tx.style.fontSize = '21px'; c.appendChild(tx);
      c.appendChild(el('div', 'mu', (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(s) + ' — ' + 'الآية ' + nd(r[1])));
      c.onclick = function () { openQuran(r[0], r[1]); }; list.appendChild(c);
    });
    if (hits.length > 60) list.appendChild(el('div', 'qsrc', 'تظهر أول ٦٠ نتيجة، اكتب كلمات أكثر لتحديد البحث'));
  }

  /* ----- list (the Quran tab) ----- */
  window.quranOpened = function () {
    var box = $('qlist');
    if (!QD) { box.innerHTML = ''; box.appendChild(el('div', 'mu', 'جارٍ التحميل...')); box.lastChild.style.cssText = 'text-align:center;padding:30px'; }
    qLoad().then(drawList).catch(function () {
      box.innerHTML = ''; var m = el('div', 'mu', 'تعذّر تحميل المصحف'); m.style.cssText = 'text-align:center;padding:30px'; box.appendChild(m);
      var b = el('button', 'pri', 'إعادة المحاولة'); b.onclick = quranOpened; box.appendChild(b);
    });
  };
  function drawList() {
    var box = $('qlist'); box.innerHTML = '';
    var last = lastPos();
    if (last && QD[last.s - 1]) {
      var c = el('div', 'qcard');
      c.appendChild(el('small', null, 'متابعة القراءة'));
      c.appendChild(el('b', null, (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(QD[last.s - 1])));
      c.appendChild(el('small', null, 'الآية ' + nd(last.a)));
      c.onclick = function () { openQuran(last.s, last.a); };
      box.appendChild(c);
    }
    var chips = el('div', 'chips');
    [['surah', 'السور'], ['juz', 'الأجزاء'], ['bm', 'العلامات']].forEach(function (x) {
      var b = el('button', 'chip' + (view === x[0] ? ' on' : ''), x[1]); b.onclick = function () { view = x[0]; drawList(); }; chips.appendChild(b);
    });
    box.appendChild(chips);
    if (view === 'surah') {
      var q = el('input'); q.id = 'qq'; q.setAttribute('placeholder', 'ابحث باسم السورة أو رقمها أو بكلمة من آية...'); q.value = window.__qq || '';
      box.appendChild(q);
      var list = el('div'); box.appendChild(list);
      var draw = function () {
        window.__qq = q.value; var t = norm(q.value.trim()), n = parseInt(t, 10); list.innerHTML = '';
        QD.forEach(function (s) {
          if (t && !(n === s.n || norm(s.a).indexOf(t) >= 0 || norm(FA_NAMES[s.n - 1]).indexOf(t) >= 0 || s.e.toLowerCase().indexOf(t) >= 0)) return;
          var r = el('button', 'qrow'); r.appendChild(el('span', 'qnum', nd(s.n)));
          var tt = el('span', 'qt'); tt.appendChild(el('b', null, sname(s)));
          tt.appendChild(el('small', null, (s.t === 'm' ? 'مكية' : 'مدنية') + ' · ' + ayaCount(s.v.length)));
          r.appendChild(tt); var ar = el('span', 'qar notr', s.a); if (LANG === 'fa') r.appendChild(ar);
          r.onclick = function () { openQuran(s.n, 1); }; list.appendChild(r);
        });
        if (t && isNaN(n)) verseResults(list, q.value);
        if (!list.children.length) { var m = el('div', 'mu', 'لا توجد نتائج'); m.style.cssText = 'text-align:center;padding:20px'; list.appendChild(m); }
      };
      q.oninput = draw; draw();
    } else if (view === 'juz') {
      JUZ.forEach(function (j, i) {
        var s = QD[j[0] - 1], r = el('button', 'qrow'); r.appendChild(el('span', 'qnum', nd(i + 1)));
        var tt = el('span', 'qt'); tt.appendChild(el('b', null, 'الجزء ' + nd(i + 1)));
        tt.appendChild(el('small', null, (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(s) + ' — ' + nd(j[1])));
        r.appendChild(tt); r.appendChild(el('span', 'qar kf notr', s.v[j[1] - 1].split(' ').slice(0, 3).join(' ')));
        r.onclick = function () { openQuran(j[0], j[1]); }; box.appendChild(r);
      });
    } else {
      var l = bms();
      if (!l.length) { var m = el('div', 'mu', 'لا توجد علامات بعد. اضغط على أي آية ثم «علامة».'); m.style.cssText = 'text-align:center;padding:24px'; box.appendChild(m); }
      l.forEach(function (k) {
        var p = k.split(':'), s = QD[p[0] - 1]; if (!s) return;
        var r = el('button', 'qrow'); r.appendChild(el('span', 'qnum', nd(p[1])));
        var tt = el('span', 'qt'); tt.appendChild(el('b', null, (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(s)));
        tt.appendChild(el('small', null, 'الآية ' + nd(p[1])));
        r.appendChild(tt); r.appendChild(el('span', 'qar kf notr', s.v[p[1] - 1].split(' ').slice(0, 3).join(' ')));
        r.onclick = function () { openQuran(+p[0], +p[1]); }; box.appendChild(r);
      });
    }
  }

  window.qData = qLoad;
  window.qMark = function (n) { return '\u00a0' + String(n).replace(/\d/g, function (c) { return String.fromCharCode(0x660 + +c); }); };   // the KFGQPC font draws these digits as the verse-end sign
  window.qSurahName = function (n) { return sname(QD[n - 1]); };

  /* ----- reader ----- */
  window.openQuran = function (s, a) {
    qLoad().then(function () {
      qs = s; window.inQ = true;
      var v = $('qview'); v.hidden = false; v.scrollTop = 0;
      $('title').textContent = (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(QD[s - 1]);
      drawReader(a || 1); syncUI();
    }).catch(function () { toast('تعذّر تحميل المصحف'); });
  };
  window.closeQ = function () {
    stopQA(); if (obs) { obs.disconnect(); obs = null; } vis = {};
    window.inQ = false; $('qview').hidden = true; $('qview').innerHTML = '';
    $('title').textContent = 'المكتبة'; syncUI();
    if (window.quranOpened && !$('qlist').hidden) drawList();
  };

  function drawReader(startAya) {
    var v = $('qview'), s = QD[qs - 1], n = s.v.length; v.innerHTML = ''; v.style.setProperty('--qfs', FS + 'px');
    var bar = el('div', 'qbar'); v.appendChild(bar);
    function btn(label, fn, cls) { var b = el('button', cls || 'sec', label); b.onclick = fn; bar.appendChild(b); return b; }
    btn('A−', function () { FS = Math.max(18, FS - 2); ls('q:fs', String(FS)); v.style.setProperty('--qfs', FS + 'px'); });
    btn('A+', function () { FS = Math.min(46, FS + 2); ls('q:fs', String(FS)); v.style.setProperty('--qfs', FS + 'px'); });
    btn(MODE === 'ayah' ? 'مصحف' : 'آية آية', function () { MODE = MODE === 'ayah' ? 'mushaf' : 'ayah'; ls('q:mode', MODE); drawReader(topAya()); });
    bar.appendChild(el('span', 'sp'));
    btn(playing ? '■' : '▶ تلاوة', function () { if (playing) stopQA(); else playAya(qs, topAya()); }, 'pri').id = 'qplay';
    var body = el('div', 'qbody'); v.appendChild(body);
    if (qs !== 1 && qs !== 9) body.appendChild(el('div', 'qbism notr', BISM));
    if (MODE === 'mushaf') {
      var t = el('div', 'qtext notr'); t.dir = 'rtl';
      s.v.forEach(function (txt, i) {
        var sp = el('span', 'qv'); sp.id = 'qa' + (i + 1); sp.setAttribute('data-a', i + 1);
        sp.appendChild(document.createTextNode(txt + ' ')); sp.appendChild(el('span', 'qn', qMark(i + 1)));
        sp.onclick = function () { ayaSheet(i + 1); }; t.appendChild(sp); t.appendChild(document.createTextNode(' '));
        if (hasBm(qs, i + 1)) sp.classList.add('bk');
      });
      body.appendChild(t);
    } else {
      s.v.forEach(function (txt, i) {
        var c = el('div', 'qcardA'); c.id = 'qa' + (i + 1); c.setAttribute('data-a', i + 1); c.className += ' qv';
        var m = el('div', 'qmeta'); m.appendChild(el('span', 'qnum', nd(i + 1))); m.appendChild(el('span', 'sp'));
        var pb = el('button', null, '▶'); pb.onclick = function () { playAya(qs, i + 1); }; m.appendChild(pb);
        var bb = el('button', null, hasBm(qs, i + 1) ? '★' : '☆'); bb.onclick = function () { var on = toggleBm(qs, i + 1); bb.textContent = on ? '★' : '☆'; toast(on ? 'تمت إضافة العلامة' : 'أُزيلت العلامة'); }; m.appendChild(bb);
        var mb = el('button', null, '⋯'); mb.onclick = function () { ayaSheet(i + 1); }; m.appendChild(mb);
        c.appendChild(m); c.appendChild(el('div', 'qaya notr', txt + qMark(i + 1)));
        body.appendChild(c);
      });
    }
    var src = el('div', 'qsrc'); src.appendChild(document.createTextNode('نص القرآن: مجمع الملك فهد (رسم عثماني، رواية حفص)'));
    body.appendChild(src);
    watch(); markPlaying();
    if (startAya > 1) setTimeout(function () { var t = $('qa' + startAya); if (t) t.scrollIntoView({ block: 'start' }); }, 60);
  }
  function topAya() {
    var best = 0;
    Object.keys(vis).forEach(function (k) { if (vis[k] && (!best || +k < best)) best = +k; });
    return best || (lastPos() && lastPos().s === qs ? lastPos().a : 1);
  }
  function watch() {
    if (obs) obs.disconnect(); vis = {};
    if (!window.IntersectionObserver) return;
    obs = new IntersectionObserver(function (es) {
      es.forEach(function (e) { vis[e.target.getAttribute('data-a')] = e.isIntersecting; });
      clearTimeout(saveT); saveT = setTimeout(function () { var a = topAya(); if (a) ls('q:last', JSON.stringify({ s: qs, a: a })); }, 800);
    }, { root: $('qview'), rootMargin: '-50px 0px -70% 0px' });
    [].forEach.call(document.querySelectorAll('#qview .qv'), function (e) { obs.observe(e); });
  }

  /* ----- one ayah: play, bookmark, copy ----- */
  function ayaSheet(a) {
    var s = QD[qs - 1];
    var h = '<h3>' + (LANG === 'fa' ? 'سوره ' : 'سورة ') + sname(s) + ' — ' + 'الآية ' + nd(a) + '</h3><div class="qaya notr" style="font-size:22px;line-height:2.2;text-align:justify">' + '</div>';
    h += '<button class="mi" id="sPl"><span class="ico">▶</span><span><b>تشغيل التلاوة من هنا</b></span></button>' +
      '<button class="mi" id="sBm"><span class="ico">' + (hasBm(qs, a) ? '★' : '☆') + '</span><span><b>' + (hasBm(qs, a) ? 'إزالة العلامة' : 'إضافة علامة') + '</b></span></button>' +
      '<button class="mi" id="sCp"><span class="ico">⧉</span><span><b>نسخ الآية</b></span></button>' +
      '<button class="sec" id="mx" style="width:100%;margin-top:10px">إغلاق</button>';
    modal(h);
    var q = document.querySelector('#mbox .qaya'); q.textContent = s.v[a - 1];
    $('mx').onclick = closeModal;
    $('sPl').onclick = function () { closeModal(); playAya(qs, a); };
    $('sBm').onclick = function () { var on = toggleBm(qs, a); closeModal(); toast(on ? 'تمت إضافة العلامة' : 'أُزيلت العلامة'); var e = $('qa' + a); if (e && MODE === 'mushaf') e.classList.toggle('bk', on); };
    $('sCp').onclick = function () {
      var txt = (s.c || s.v)[a - 1] + '\n[' + s.a + ' : ' + a + ']';
      closeModal();
      try { navigator.clipboard.writeText(txt).then(function () { toast('تم النسخ'); }, function () { toast('تعذّر النسخ'); }); } catch (e) { toast('تعذّر النسخ'); }
    };
  }

  /* ----- recitation (online, Mishary Alafasy via everyayah.com) ----- */
  function url(s, a) { return 'https://everyayah.com/data/Alafasy_128kbps/' + pad3(s) + pad3(a) + '.mp3'; }
  function playAya(s, a) {
    try { if (window.AP) AP.pause(); } catch (e) { }
    if (!QA) {
      QA = new Audio();
      QA.onended = function () { if (!playing) return; var n = playing.a + 1; if (n > QD[playing.s - 1].v.length) stopQA(); else playAya(playing.s, n); };
      QA.onerror = function () { if (playing) { toast('تعذّر تشغيل التلاوة — تحقّق من الإنترنت'); stopQA(); } };
    }
    playing = { s: s, a: a }; QA.src = url(s, a); var pr = QA.play(); if (pr && pr.catch) pr.catch(function () { });
    markPlaying(true);
  }
  function stopQA() { playing = null; if (QA) { try { QA.pause(); } catch (e) { } QA.removeAttribute('src'); } markPlaying(); }
  function markPlaying(scroll) {
    [].forEach.call(document.querySelectorAll('#qview .pl'), function (e) { e.classList.remove('pl'); });
    var b = $('qplay'); if (b) b.textContent = playing ? '■' : '▶ تلاوة';
    if (playing && playing.s === qs) {
      var e = $('qa' + playing.a); if (e) { e.classList.add('pl'); if (scroll) { try { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) { } } }
    }
  }
})();
