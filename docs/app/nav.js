/* ---------- bottom navigation (5 tabs) + the "more" menu ---------- */
(function () {
  function svg(p, s) { return '<svg viewBox="0 0 24 24" width="' + (s || 22) + '" height="' + (s || 22) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var tabs = document.querySelector('.tabs'), tB = $('tBooks'), tA = $('tAud');

  function mk(id, label, icon) {
    var b = document.createElement('button'); b.id = id; b.innerHTML = svg(icon, 22) + '<span>' + label + '</span>'; return b;
  }
  var tQ = mk('tQuran', 'القرآن', '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2zM12 6.5v13"/>');
  var tZ = mk('tAdhkar', 'الأذكار', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>');
  var tW = mk('tDawah', T('الدعوة', 'دعوت'), '<path d="M4 10v4l11 5V5zM15 9a3 3 0 0 1 0 6M7 15v5h3v-4"/>');
  tabs.insertBefore(tQ, tA); tabs.insertBefore(tZ, tA); tabs.insertBefore(tW, tA);

  var TABS = ['books', 'quran', 'adhkar', 'dawah', 'aud', 'news'];
  var ID = { books: 'tBooks', quran: 'tQuran', adhkar: 'tAdhkar', dawah: 'tDawah', aud: 'tAud', news: 'tNews' };
  var BOX = { books: 'bkwrap', quran: 'qlist', adhkar: 'zlist', dawah: 'wlist', aud: 'alist', news: 'nlist' };
  window.setTab = function (t) {
    if (TABS.indexOf(t) < 0) t = 'books';
    aTab = t; ls('tab', t);
    TABS.forEach(function (k) { $(ID[k]).classList.toggle('on', k === t); $(BOX[k]).hidden = k !== t; });
    if (t === 'news' && window.newsOpened) newsOpened();
    if (t === 'quran' && window.quranOpened) quranOpened();
    if (t === 'adhkar' && window.adhkarOpened) adhkarOpened();
    if (t === 'dawah' && window.dawahOpened) dawahOpened();
    if (window.updDots) updDots();
    syncUI();
    try { window.scrollTo(0, 0); } catch (e) { }
  };
  tB.onclick = function () { setTab('books'); };
  tQ.onclick = function () { setTab('quran'); };
  tZ.onclick = function () { setTab('adhkar'); };
  tW.onclick = function () { setTab('dawah'); };
  tA.onclick = function () { setTab('aud'); };
  $('tNews').onclick = function () { setTab('news'); };
  $('bkwrap').insertBefore($('q'), $('bkwrap').firstChild);   // search first: it is what people look for
  setTab(ls('tab') || 'books');

  /* ----- the "more" menu: every rarely used action in one clear list ----- */
  var ICO = {
    bSet: '<span class="ico">Aa</span>',
    bTr: svg('<path d="M7 7h13m0 0l-4-4m4 4l-4 4M17 17H4m0 0l4-4m-4 4l4 4"/>', 24),
    bShare: svg('<path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M12 15V3m0 0L8 7m4-4l4 4"/>', 24),
    bDl: svg('<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/>', 24),
    bOff: svg('<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/>', 24),
    bPdf: '<span class="ico">PDF</span>',
    bRef: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', 24),
    bAdm: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', 24)
  };
  function openMore() {
    var inReader = !!cur && !inSum && !inD, deep = !!cur || inSum || inD || inAud || !!window.inQ || !!window.inZ || !!window.inW || !!window.inP;
    var native = typeof Native !== 'undefined' && !document.body.classList.contains('web');
    var L = [];
    L.push(['bSet', 'الإعدادات', 'المظهر وحجم الخط واللغة']);
    if (inReader) {
      L.push(['bOff', 'حفظ الكتاب للقراءة دون إنترنت', 'يُفتح لاحقاً دون اتصال']);
    } else if (!deep) {
      if (native && Native.pickFiles) {
        L.push(['bTr', 'نقل الملفات', 'أرسل واستقبل ملفات بين الهواتف دون إنترنت']);
        L.push(['bShare', 'إرسال التطبيق للآخرين', 'لعدة هواتف في الوقت نفسه']);
      }
      if (native && $('bPdf')) L.push(['bPdf', T('قراءة ملف PDF', 'خواندن فایل PDF'), T('من ملفات الهاتف', 'از فایل‌های گوشی')]);
      if (native && Native.dlAudio) L.push(['bDl', 'تنزيل للقراءة دون إنترنت', 'الكتب والدروس الصوتية']);
      L.push(['bRef', 'تحديث القائمة', 'جلب آخر الكتب والأخبار']);
      L.push(['bAdm', admin ? 'وضع المشرف' : 'دخول المشرف', 'إضافة وحذف الكتب والصوتيات والقنوات']);
    }
    var h = '<h3>المزيد</h3>';
    L.forEach(function (x, i) {
      h += '<button class="mi" data-i="' + i + '">' + ICO[x[0]] + '<span><b>' + x[1] + '</b><small>' + x[2] + '</small></span></button>';
    });
    h += '<button class="sec" id="mx" style="width:100%;margin-top:10px">إغلاق</button>';
    modal(h);
    $('mx').onclick = closeModal;
    [].forEach.call(document.querySelectorAll('#mbox .mi'), function (b) {
      b.onclick = function () {
        var id = L[+b.getAttribute('data-i')][0];
        closeModal();
        setTimeout(function () { $(id).click(); }, 30);
      };
    });
  }
  $('bMore').onclick = openMore;
})();
