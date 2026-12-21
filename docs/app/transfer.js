/* ---------- نقل الملفات: send / receive any files phone to phone, no internet ---------- */
(function () {
  var TR = { on: false, hot: false, recv: false, t: null };

  function fmtKb(kb) { kb = +kb || 0; return kb < 1024 ? kb + ' KB' : (kb / 1024).toFixed(1) + ' MB'; }
  function stopTr() {
    clearInterval(TR.t); TR.t = null;
    if (TR.on) { TR.on = false; TR.hot = false; if (window.Native) { try { Native.stopTransfer(); Native.keepOn(false); } catch (e) { } } }
  }
  function closeAll() { stopTr(); closeModal(); }

  function openTransfer() {
    if (!window.Native || typeof Native.pickFiles !== 'function') { toast('يعمل داخل التطبيق فقط'); return; }
    stopTr();
    modal('<h3>نقل الملفات</h3><p class="mu">أرسل أي ملفات (صور، فيديو، كتب، تطبيقات...) إلى هاتف آخر دون إنترنت. الهاتف الآخر يفتح رابطاً في المتصفح فقط — لا يحتاج إلى تثبيت شيء، سواء كان أندرويد أو آيفون.</p>' +
      '<button class="pri" id="tSend" style="width:100%">إرسال ملفات</button>' +
      '<button class="pri" id="tRecv" style="width:100%">استقبال ملفات</button>' +
      '<button class="sec" id="tApp" style="width:100%">إرسال التطبيق نفسه</button>' +
      '<button class="sec" id="mx" style="width:100%">إغلاق</button>');
    $('mx').onclick = closeModal;
    $('tSend').onclick = function () { Native.pickFiles(); };
    $('tRecv').onclick = function () {
      if (typeof Native.storageReady === 'function' && !Native.storageReady()) { toast('امنح إذن التخزين ثم اضغط «استقبال ملفات» مرة أخرى'); return; }
      chooseNet(true, 0, 0);
    };
    $('tApp').onclick = function () { closeModal(); var b = $('bShare'); if (b) b.onclick(); };
  }

  window.onFilesPicked = function (n, kb) {
    if (!n) { toast('لم يُختر أي ملف'); return; }
    chooseNet(false, n, kb);
  };

  function chooseNet(recv, n, kb) {
    TR.recv = recv;
    modal('<h3>' + (recv ? 'استقبال ملفات' : 'إرسال ' + n + ' ملف (' + fmtKb(kb) + ')') + '</h3>' +
      '<p class="mu">اختر طريقة الاتصال بين الهاتفين:</p>' +
      '<button class="pri" id="nHot" style="width:100%">إنشاء شبكة تلقائياً (دون إنترنت)</button>' +
      '<p class="mu" style="margin-top:0">الأسهل: يُنشئ هذا الهاتف شبكة خاصة ويمسح الهاتف الآخر رمزاً للاتصال بها.</p>' +
      '<button class="sec" id="nLan" style="width:100%">عبر نفس الواي فاي / نقطة اتصال</button>' +
      '<p class="mu" style="margin-top:0">إذا كان الهاتفان متصلين بالشبكة نفسها (أو شغّلت نقطة اتصال بنفسك).</p>' +
      '<button class="sec" id="mx" style="width:100%">إلغاء</button>');
    $('mx').onclick = function () { stopTr(); closeModal(); };
    $('nHot').onclick = function () {
      TR.on = true; TR.hot = true; Native.keepOn(true);
      modal('<h3>جارٍ إنشاء الشبكة...</h3><p class="mu">إذا طلب الهاتف إذن «الموقع» أو «الأجهزة القريبة» فاضغط «السماح».</p><button class="sec" id="mx" style="width:100%">إلغاء</button>');
      $('mx').onclick = closeAll;
      Native.startTransferHotspot(recv);
    };
    $('nLan').onclick = function () {
      var r = Native.startTransfer(recv);
      if (!r) {
        modal('<h3>لم يتم العثور على الشبكة</h3><p class="mu">صِل الهاتف بالواي فاي أو فعّل نقطة اتصال ثم حاول مرة أخرى.</p><button class="sec" id="mx" style="width:100%">إغلاق</button>');
        $('mx').onclick = closeAll; return;
      }
      TR.on = true; TR.hot = false; Native.keepOn(true);
      var a = r.split('|'); show({ port: a[0], ips: a[1], token: a[2] });
    };
  }

  // the hotspot result arrives in window.onHotspot, which the "send the app" feature also uses
  var oldHot = window.onHotspot;
  window.onHotspot = function (j) {
    if (TR.on && TR.hot) {
      if (j && j.ok && j.token) return show(j);
      var why = { old: 'لا يستطيع هذا الهاتف إنشاء شبكة بنفسه.', perm: 'لم تُمنح الصلاحية اللازمة أو أن الموقع مغلق في الهاتف.', noip: 'تعذّر العثور على عنوان الشبكة.' }[j && j.reason] || 'تعذّر إنشاء الشبكة تلقائياً (ربما نقطة الاتصال في هذا الهاتف مفعّلة).';
      modal('<h3>تعذّر إنشاء الشبكة</h3><p class="mu"></p><p class="mu">جرّب «عبر نفس الواي فاي / نقطة اتصال» بعد أن تشغّل نقطة اتصال هذا الهاتف بنفسك.</p><button class="sec" id="mx" style="width:100%">إغلاق</button>');
      document.querySelector('#mbox .mu').textContent = why;
      $('mx').onclick = closeAll; return;
    }
    if (oldHot) oldHot(j);
  };

  function show(j) {
    var ips = String(j.ips).split(','), url = 'http://' + ips[0] + ':' + j.port + '/' + j.token + '/';
    var step1 = TR.hot ? '<p class="mu">١) في الهاتف الثاني: افتح الكاميرا وامسح هذا الرمز ليتصل بالشبكة.</p><div id="q1" style="text-align:center;background:#fff;padding:8px;border-radius:12px"></div><div class="mu" dir="ltr" style="text-align:center" id="nm"></div>' : '';
    var step2 = '<p class="mu">' + (TR.hot ? '٢) بعد الاتصال، امسح هذا الرمز' : 'في الهاتف الثاني (على الشبكة نفسها): امسح هذا الرمز') + ' أو اكتب العنوان في المتصفح:</p>';
    modal('<h3>' + (TR.recv ? 'استقبال ملفات' : 'إرسال ملفات') + '</h3>' + step1 + step2 +
      '<div id="q2" style="text-align:center;background:#fff;padding:8px;border-radius:12px"></div>' +
      '<div id="ur" dir="ltr" style="font-size:16px;font-weight:bold;text-align:center;margin:10px 0;word-break:break-all"></div>' +
      '<div id="ou" dir="ltr" class="mu" style="text-align:center;word-break:break-all"></div>' +
      '<p class="mu">' + (TR.recv ? 'في الهاتف الثاني اضغط «إرسال» واختر الملفات.' : 'في الهاتف الثاني اضغط «تنزيل» (أو «تنزيل الكل»).') + ' تُحفظ الملفات المستلمة في مجلد Download/BookApp.</p>' +
      '<div class="mu" id="trs" style="text-align:center;font-weight:bold"></div>' +
      '<button class="dng" id="mx" style="width:100%">إيقاف وإغلاق</button>');
    if (TR.hot) {
      var wq = j.pass ? ('WIFI:T:WPA;S:' + wifiEsc(j.ssid) + ';P:' + wifiEsc(j.pass) + ';;') : ('WIFI:T:nopass;S:' + wifiEsc(j.ssid) + ';;');
      $('q1').appendChild(qrSvg(wq, 190));
      $('nm').textContent = 'Wi-Fi: ' + j.ssid + (j.pass ? '   |   Password: ' + j.pass : '');
    }
    $('q2').appendChild(qrSvg(url, 190));
    $('ur').textContent = url;
    if (ips.length > 1) $('ou').textContent = 'or: ' + ips.slice(1).map(function (x) { return 'http://' + x + ':' + j.port + '/' + j.token + '/'; }).join('  ');
    $('mx').onclick = closeAll;
    poll();
  }

  function poll() {
    clearInterval(TR.t);
    function tick() {
      var el = $('trs'); if (!el || !window.Native) { clearInterval(TR.t); return; }
      var s; try { s = JSON.parse(Native.transferStatus()); } catch (e) { s = {}; }
      var t;
      if (!s.hits) t = 'في انتظار الهاتف الآخر...';
      else if (TR.recv) {
        t = s.cur ? 'جارٍ الاستقبال: ' + s.cur : 'تم الاتصال بالهاتف الآخر.';
        if (s.recv) t = 'استُلم ' + s.recv + ' ملف (' + fmtKb(s.recvKb) + ')' + (s.cur ? ' — ' + s.cur : '');
      } else {
        t = s.cur ? 'جارٍ الإرسال: ' + s.cur : 'تم الاتصال بالهاتف الآخر.';
        if (s.sent) t = 'أُرسل ' + s.sent + ' من ' + (s.total || '') + ' ملف (' + fmtKb(s.sentKb) + ')' + (s.cur ? ' — ' + s.cur : '');
      }
      if (s.err) t += ' | خطأ: ' + s.err;
      el.textContent = t;
      el.style.color = ((TR.recv && s.recv && !s.cur) || (!TR.recv && s.sent && s.sent >= s.total && !s.cur)) ? '#1f6f54' : '';
    }
    tick(); TR.t = setInterval(tick, 1000);
  }

  $('bTr').onclick = openTransfer;
})();
