/* ---------- الدعوة: verses about tawhid, supplication and intercession (text comes from data/quran.json) ---------- */
(function () {
  // each entry: [surah, first ayah, last ayah]
  var TOPICS = [
    { t: ['الدعاء لله وحده', 'دعا فقط از الله'], v: [[1, 5, 5], [2, 186, 186], [40, 60, 60], [72, 18, 18], [27, 62, 62], [7, 55, 55], [40, 14, 14], [6, 40, 41]] },
    { t: ['من يُدعى من دون الله لا يستجيب', 'کسانی که جز الله خوانده می‌شوند اجابت نمی‌کنند'], v: [[35, 13, 14], [46, 5, 6], [13, 14, 14], [22, 73, 73], [7, 194, 194], [7, 197, 197], [34, 22, 22], [17, 56, 57]] },
    { t: ['الأموات وسماع الدعاء', 'مردگان و شنیدن صدا زدن'], v: [[35, 22, 22], [27, 80, 80], [30, 52, 52], [16, 20, 21]] },
    { t: ['الشفاعة لله وحده', 'شفاعت فقط از آنِ الله است'], v: [[39, 43, 44], [10, 18, 18], [39, 3, 3], [2, 255, 255], [34, 23, 23], [21, 28, 28], [53, 26, 26], [20, 109, 109], [32, 4, 4]] },
    { t: ['النفع والضر بيد الله', 'سود و زیان به دست الله است'], v: [[6, 17, 17], [10, 106, 107], [39, 38, 38], [7, 188, 188], [72, 21, 21]] },
    { t: ['دعوة الرسل: عبادة الله وحده', 'دعوت پیامبران: پرستش فقط الله'], v: [[51, 56, 56], [16, 36, 36], [21, 25, 25], [7, 59, 59], [98, 5, 5]] },
    { t: ['الإقرار بالخالق يقتضي إفراده بالعبادة', 'اقرار به آفریدگار، عبادت فقط او را می‌طلبد'], v: [[10, 31, 31], [23, 84, 89], [29, 61, 61], [29, 63, 63], [31, 25, 25], [43, 87, 87]] },
    { t: ['الذبح والنسك لله وحده', 'قربانی و عبادت فقط برای الله'], v: [[6, 162, 163], [108, 2, 2], [22, 34, 34]] },
    { t: ['علم الغيب لله', 'علم غیب از آنِ الله است'], v: [[27, 65, 65], [6, 59, 59], [6, 50, 50], [72, 26, 27]] },
    { t: ['تبرؤ المعبودين يوم القيامة', 'بیزاری معبودان در روز قیامت'], v: [[5, 116, 117], [10, 28, 29], [19, 81, 82], [16, 86, 86], [25, 17, 18]] },
    { t: ['النهي عن الغلو وتقليد الآباء في الباطل', 'نهی از غلو و پیروی کورکورانه از پدران'], v: [[4, 171, 171], [5, 77, 77], [9, 31, 31], [2, 170, 170], [43, 22, 23]] },
    { t: ['التوبة والرجوع إلى التوحيد', 'توبه و بازگشت به توحید'], v: [[39, 53, 53], [4, 48, 48], [3, 64, 64]] }
  ];
  var cur2 = null, au = null, playing = null;
  window.inW = false;

  function nd(n) { try { return Number(n).toLocaleString(LANG === 'fa' ? 'fa-IR' : 'ar-EG', { useGrouping: false }); } catch (e) { return String(n); } }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function title(x) { return T(x.t[0], x.t[1]); }
  function pad3(n) { return ('00' + n).slice(-3); }
  function refText(r) { return T('سورة ', 'سوره ') + qSurahName(r[0]) + ' — ' + T('الآية ', 'آیه ') + nd(r[1]) + (r[2] > r[1] ? '–' + nd(r[2]) : ''); }
  function ayahText(q, r, forCopy) {
    var out = [], s = q[r[0] - 1];
    for (var a = r[1]; a <= r[2]; a++) out.push(forCopy ? (s.c || s.v)[a - 1] + (r[2] > r[1] ? ' ﴿' + nd(a) + '﴾' : '') : s.v[a - 1] + qMark(a));
    return out.join(' ');
  }
  function copy(s) {
    try { navigator.clipboard.writeText(s).then(function () { toast('تم النسخ'); }, function () { toast('تعذّر النسخ'); }); } catch (e) { toast('تعذّر النسخ'); }
  }

  window.dawahOpened = function () {
    var box = $('wlist'); box.innerHTML = '';
    var head = el('div', 'qcard'); head.style.cursor = 'default';
    var v = el('div', 'qbism notr'); v.style.cssText = 'color:#fff;font-size:21px;line-height:2.1;margin:0'; head.appendChild(v);
    head.appendChild(el('small', null, T('سورة النحل — الآية ١٢٥', 'سوره نحل — آیه ۱۲۵')));
    box.appendChild(head);
    qData().then(function (q) { v.textContent = q[15].v[124]; }).catch(function () { });
    TOPICS.forEach(function (x, i) {
      var r = el('button', 'qrow'); r.appendChild(el('span', 'qnum', nd(i + 1)));
      var tt = el('span', 'qt'); tt.appendChild(el('b', null, title(x)));
      tt.appendChild(el('small', null, nd(x.v.length) + ' ' + T('مواضع من القرآن', 'مورد از قرآن')));
      r.appendChild(tt); r.onclick = function () { openW(i); }; box.appendChild(r);
    });
  };

  window.openW = function (i) {
    qData().then(function (q) {
      var x = TOPICS[i]; cur2 = x; window.inW = true;
      var v = $('wview'); v.hidden = false; v.innerHTML = ''; v.scrollTop = 0;
      $('title').textContent = title(x);
      var body = el('div', 'qbody'); v.appendChild(body);
      var all = el('button', 'sec', T('نسخ كل آيات هذا الباب', 'کپی همهٔ آیه‌های این بخش')); all.style.cssText = 'width:100%;margin:0 0 12px';
      all.onclick = function () { copy(title(x) + '\n\n' + x.v.map(function (r) { return ayahText(q, r, true) + '\n[' + refText(r) + ']'; }).join('\n\n')); };
      body.appendChild(all);
      x.v.forEach(function (r) {
        var c = el('div', 'dcard wcard');
        c.appendChild(el('div', 'dtext kf notr', ayahText(q, r)));
        c.appendChild(el('div', 'mu', refText(r)));
        var f = el('div', 'dfoot');
        var p = el('button', 'dsm wplay', '▶ ' + T('تلاوة', 'تلاوت')); p.onclick = function () { play(r, p); }; f.appendChild(p);
        var m = el('button', 'dsm', T('في المصحف', 'در مصحف')); m.onclick = function () { closeW(); openQuran(r[0], r[1]); }; f.appendChild(m);
        f.appendChild(el('span', 'sp'));
        var cp = el('button', 'dsm', T('نسخ', 'کپی')); cp.onclick = function () { copy(ayahText(q, r, true) + '\n[' + refText(r) + ']'); }; f.appendChild(cp);
        c.appendChild(f); body.appendChild(c);
      });
      syncUI();
    }).catch(function () { toast('تعذّر تحميل المصحف'); });
  };
  function stop() {
    if (au) { try { au.pause(); } catch (e) { } au = null; }
    if (playing) { playing.textContent = '▶ ' + T('تلاوة', 'تلاوت'); playing = null; }
  }
  function play(r, btn) {
    if (playing === btn) return stop();
    stop(); playing = btn; btn.textContent = '■';
    var a = r[1];
    au = new Audio();
    function next() {
      if (a > r[2]) return stop();
      au.src = 'https://everyayah.com/data/Alafasy_128kbps/' + pad3(r[0]) + pad3(a++) + '.mp3';
      var pr = au.play(); if (pr && pr.catch) pr.catch(function () { });
    }
    au.onended = next; au.onerror = function () { toast('تعذّر تشغيل التلاوة — تحقّق من الإنترنت'); stop(); };
    next();
  }
  window.closeW = function () {
    stop(); cur2 = null; window.inW = false; $('wview').hidden = true; $('wview').innerHTML = '';
    $('title').textContent = 'المكتبة'; syncUI();
  };
})();
