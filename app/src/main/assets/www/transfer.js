/* ---------- نقل الملفات: send / receive any files phone to phone, no internet ---------- */
(function () {
  var TR = { on: false, hot: false, recv: false, app: false, wa: false, t: null, w: null, port: '', token: '', ip0: '', ips: [] };

  function fmtKb(kb) { kb = +kb || 0; return kb < 1024 ? kb + ' KB' : (kb / 1024).toFixed(1) + ' MB'; }
  function stopWait() { clearInterval(TR.w); TR.w = null; }
  function stopTr() {
    clearInterval(TR.t); TR.t = null; stopWait();
    if (TR.on) { TR.on = false; TR.hot = false; if (window.Native) { try { Native.stopTransfer(); Native.keepOn(false); } catch (e) { } } }
  }
  function closeAll() { stopTr(); closeModal(); }
  var baseClose = window.closeModal;
  window.closeModal = function () { stopTr(); baseClose(); };
  // run `then` as soon as `cond()` becomes true (the person flips a switch in the phone settings and comes back)
  function waitFor(cond, then) {
    stopWait();
    TR.w = setInterval(function () {
      if (!TR.on) { stopWait(); return; }
      var ok = false; try { ok = cond(); } catch (e) { }
      if (ok) { stopWait(); then(); }
    }, 1000);
  }
  var BTN = ' style="width:100%"';

  /* ----- main menu ----- */
  function openTransfer() {
    if (!window.Native || typeof Native.pickFiles !== 'function') { toast('يعمل داخل التطبيق فقط'); return; }
    stopTr(); Native.clearFiles();
    modal('<h3>نقل الملفات</h3><p class="mu">أرسل أي ملفات أو التطبيق نفسه إلى هاتف واحد أو إلى عدة هواتف في الوقت نفسه (حتى 20 جهازاً وأكثر) دون إنترنت. الهواتف الأخرى تفتح رابطاً في المتصفح فقط — لا تحتاج إلى تثبيت شيء، سواء كانت أندرويد أو آيفون.</p>' +
      '<button class="pri" id="tSend"' + BTN + '>إرسال ملفات</button>' +
      '<button class="pri" id="tRecv"' + BTN + '>استقبال ملفات</button>' +
      '<button class="pri" id="tApp"' + BTN + '>إرسال التطبيق نفسه</button>' +
      '<button class="sec" id="mx"' + BTN + '>إغلاق</button>');
    $('mx').onclick = closeModal;
    $('tSend').onclick = function () { TR.app = false; Native.pickFiles(); };
    $('tRecv').onclick = function () {
      if (typeof Native.storageReady === 'function' && !Native.storageReady()) { toast('امنح إذن التخزين ثم اضغط «استقبال ملفات» مرة أخرى'); return; }
      chooseNet(true, 0, 0, false);
    };
    $('tApp').onclick = function () { chooseNet(false, 0, 0, true); };
  }

  window.onFilesPicked = function (n, kb) {
    if (!n) { toast('لم يُختر أي ملف'); return; }
    chooseNet(false, n, kb, false);
  };

  /* ----- choose how the phones connect ----- */
  function chooseNet(recv, n, kb, appOnly) {
    TR.recv = recv; TR.app = !!appOnly;
    modal('<h3>' + (recv ? 'استقبال ملفات' : (appOnly ? 'إرسال التطبيق للجميع' : 'إرسال ' + n + ' ملف (' + fmtKb(kb) + ')')) + '</h3>' +
      (recv || appOnly ? '' : '<label style="display:block;margin:0 0 10px"><input type="checkbox" id="wApp"> أضف التطبيق نفسه إلى القائمة</label>') +
      '<p class="mu">يمكن لعدة هواتف الاتصال في الوقت نفسه وتنزيل الملفات معاً.</p>' +
      '<label style="display:block;margin:0 0 6px"><input type="checkbox" id="wFast"' + (ls('tr:fast') === '0' ? '' : ' checked') + '> ' + T('سرعة عالية (5GHz)', 'سرعت بالا (5GHz)') + '</label>' +
      '<p class="mu" style="margin-top:0">' + T('إذا لم يرَ أحد الهواتف القديمة الشبكة، ألغِ هذا الخيار.', 'اگر یک گوشی قدیمی شبکه را ندید، این گزینه را بردارید.') + '</p>' +
      '<button class="pri" id="nAuto"' + BTN + '>ابدأ تلقائياً</button>' +
      '<p class="mu" style="margin-top:0">يحاول التطبيق إنشاء الشبكة بنفسه. إن لم يستطع هذا الهاتف ذلك، يرشدك خطوة واحدة (تشغيل الموقع أو الواي فاي أو نقطة الاتصال) ويكمل تلقائياً بعدها.</p>' +
      '<button class="sec" id="nLan"' + BTN + '>لعدد كبير (20+): واي فاي مشترك / نقطة اتصال الهاتف</button>' +
      '<p class="mu" style="margin-top:0">الشبكة التلقائية تقبل عادة 5–10 أجهزة فقط. لعدد أكبر اجعل الجميع على واي فاي واحد، أو شغّل «نقطة اتصال» هذا الهاتف — يكتشفها التطبيق ويبدأ وحده.</p>' +
      '<button class="sec" id="mx"' + BTN + '>إلغاء</button>');
    $('mx').onclick = function () { stopTr(); closeModal(); };
    function want() { TR.wa = TR.app || !!($('wApp') && $('wApp').checked); }
    $('nAuto').onclick = function () { want(); var f = !$('wFast') || $('wFast').checked; ls('tr:fast', f ? '1' : '0'); try { Native.setFast(f); } catch (e) { } TR.on = true; Native.keepOn(true); startAuto(); };
    $('nLan').onclick = function () { want(); TR.on = true; Native.keepOn(true); startLan(); };
  }

  /* ----- automatic network (private hotspot, then Wi-Fi Direct group) ----- */
  function startAuto() {
    TR.hot = true;
    try { Native.enableWifi(); } catch (e) { }     // silent only on Android 9 and older
    modal('<h3>جارٍ إنشاء الشبكة...</h3><p class="mu">إذا طلب الهاتف إذن «الموقع» أو «الأجهزة القريبة» فاضغط «السماح».</p><button class="sec" id="mx"' + BTN + '>إلغاء</button>');
    $('mx').onclick = closeAll;
    Native.startTransferHotspot(TR.recv, TR.wa);
  }

  // the result arrives in window.onHotspot (the old "send the app" flow used it too)
  var oldHot = window.onHotspot;
  window.onHotspot = function (j) {
    if (TR.on && TR.hot) {
      if (j && j.ok && j.token) return show(j);
      return recover(String((j && j.reason) || 'error'));
    }
    if (oldHot) oldHot(j);
  };

  function screen(title, text, buttons, onReady) {
    modal('<h3>' + title + '</h3><p class="mu">' + text + '</p>' + buttons + '<div class="mu" id="rst" style="text-align:center;margin:8px 0"></div><button class="sec" id="mx"' + BTN + '>إلغاء</button>');
    $('mx').onclick = closeAll;
    if (onReady) onReady();
  }

  function recover(r) {
    TR.hot = false;
    if (r === 'noloc') {
      screen('شغّل خدمة الموقع', 'يشترط أندرويد تشغيل «الموقع» (GPS) لإنشاء الشبكة. شغّله وارجع — يكمل التطبيق تلقائياً.',
        '<button class="pri" id="rLoc"' + BTN + '>تشغيل الموقع</button>', function () {
          $('rLoc').onclick = function () { Native.openLocationSettings(); };
          $('rst').textContent = 'في انتظار تشغيل الموقع...';
          waitFor(function () { return Native.locationOn(); }, function () { TR.hot = true; startAuto(); });
        });
    } else if (r === 'wifioff') {
      screen('شغّل الواي فاي', 'يحتاج إنشاء الشبكة إلى تشغيل الواي فاي (لا يسمح أندرويد الحديث للتطبيقات بتشغيله وحدها). شغّله وارجع — يكمل التطبيق تلقائياً.',
        '<button class="pri" id="rWf"' + BTN + '>تشغيل الواي فاي</button>', function () {
          $('rWf').onclick = function () { Native.openWifiPanel(); };
          $('rst').textContent = 'في انتظار تشغيل الواي فاي...';
          waitFor(function () { return Native.wifiOn(); }, function () { TR.hot = true; startAuto(); });
        });
    } else if (r === 'perm') {
      screen('الصلاحية مطلوبة', 'اسمح للتطبيق بالوصول إلى «الموقع» أو «الأجهزة القريبة» ثم أعد المحاولة.',
        '<button class="pri" id="rRe"' + BTN + '>إعادة المحاولة</button>', function () { $('rRe').onclick = function () { TR.hot = true; startAuto(); }; });
    } else {
      manual('تعذّر إنشاء الشبكة تلقائياً على هذا الهاتف (قيد من نظام أندرويد في بعض الهواتف).');
    }
  }

  /* ----- manual network: the person switches Wi-Fi / hotspot on, the app notices and carries on ----- */
  function manual(why) {
    TR.hot = false;
    try { Native.enableWifi(); } catch (e) { }
    screen('شغّل نقطة الاتصال أو الواي فاي', (why ? why + ' ' : '') + 'شغّل «نقطة اتصال» هذا الهاتف (Hotspot) أو صِله بواي فاي — يكتشف التطبيق الشبكة ويبدأ تلقائياً خلال ثوانٍ. سيحتاج الآخرون الاتصال بالشبكة نفسها.',
      '<button class="pri" id="rHs"' + BTN + '>فتح إعدادات نقطة الاتصال</button><button class="sec" id="rWf"' + BTN + '>فتح الواي فاي</button>', function () {
        $('rHs').onclick = function () { Native.openHotspotSettings(); };
        $('rWf').onclick = function () { Native.openWifiPanel(); };
        $('rst').textContent = 'في انتظار الشبكة...';
        waitFor(function () { return !!Native.localIps(); }, startLanNow);
      });
  }

  function startLan() {
    TR.hot = false;
    if (Native.localIps()) return startLanNow();
    manual('');
  }
  function startLanNow() {
    var r = Native.startTransfer(TR.recv, TR.wa);
    if (!r) return manual('');
    var a = r.split('|'); show({ port: a[0], ips: a[1], token: a[2] });
  }

  /* ----- links, QR codes, live status ----- */
  function urlsOf() {
    var ips = TR.ips, u = 'http://' + ips[0] + ':' + TR.port + '/' + TR.token + '/';
    return { main: u, other: ips.slice(1).map(function (x) { return 'http://' + x + ':' + TR.port + '/' + TR.token + '/'; }) };
  }
  function drawUrl() {
    var u = urlsOf(), q = $('q2'); if (!q) return;
    q.innerHTML = ''; q.appendChild(qrSvg(u.main, 190)); bigQr(q, u.main);
    $('ur').textContent = u.main;
    $('ou').textContent = u.other.length ? 'or: ' + u.other.join('  ') : '';
  }

  function show(j) {
    TR.port = j.port; TR.token = j.token; TR.ips = String(j.ips).split(','); TR.ip0 = TR.ips[0];
    var step1 = TR.hot ? '<p class="mu">١) في الهاتف الثاني: افتح الكاميرا وامسح هذا الرمز ليتصل بالشبكة.</p><div id="q1" style="text-align:center;background:#fff;padding:8px;border-radius:12px"></div><div class="mu" dir="ltr" style="text-align:center" id="nm"></div>' : '';
    var step2 = '<p class="mu">' + (TR.hot ? '٢) بعد الاتصال، امسح هذا الرمز' : 'بعد أن يتصل الآخرون بالشبكة نفسها: امسحوا هذا الرمز') + ' أو اكتبوا العنوان في المتصفح:</p>';
    modal('<h3>' + (TR.recv ? 'استقبال ملفات' : 'إرسال ملفات') + '</h3>' + step1 + step2 +
      '<div id="q2" style="text-align:center;background:#fff;padding:8px;border-radius:12px"></div>' +
      '<div id="ur" dir="ltr" style="font-size:16px;font-weight:bold;text-align:center;margin:10px 0;word-break:break-all"></div>' +
      '<div id="ou" dir="ltr" class="mu" style="text-align:center;word-break:break-all"></div>' +
      '<p class="mu">' + (TR.recv ? 'في الهاتف الثاني اضغط «إرسال» واختر الملفات.' : 'في الهاتف الثاني اضغط «تنزيل» (أو «تنزيل الكل»).') + ' تُحفظ الملفات المستلمة في مجلد Download/BookApp. اترك هذه الشاشة مفتوحة أثناء النقل.</p>' +
      '<div class="mu" id="trs" style="text-align:center;font-weight:bold"></div>' +
      (j.band ? '<div class="mu" id="bnd" style="text-align:center">' + T('الشبكة: ', 'شبکه: ') + j.band + ' GHz</div>' : '') +
      '<div class="mu" id="spd" dir="ltr" style="text-align:center;font-weight:bold"></div>' +
      '<button class="dng" id="mx"' + BTN + '>إيقاف وإغلاق</button>');
    if (TR.hot) {
      var wq = j.pass ? ('WIFI:T:WPA;S:' + wifiEsc(j.ssid) + ';P:' + wifiEsc(j.pass) + ';;') : ('WIFI:T:nopass;S:' + wifiEsc(j.ssid) + ';;');
      $('q1').appendChild(qrSvg(wq, 190)); bigQr($('q1'), wq);
      $('nm').textContent = 'Wi-Fi: ' + j.ssid + (j.pass ? '   |   Password: ' + j.pass : '');
    }
    drawUrl();
    $('mx').onclick = closeAll;
    poll();
  }

  // tap a QR code to show it very large so a whole group can scan it from a distance
  function bigQr(box, text) {
    box.style.cursor = 'zoom-in';
    box.onclick = function () {
      var o = document.createElement('div');
      o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px';
      var w = Math.min(window.innerWidth, window.innerHeight) - 40;
      var q = qrSvg(text, Math.max(220, w)); q.style.background = '#fff'; o.appendChild(q);
      var t = document.createElement('div'); t.dir = 'ltr'; t.style.cssText = 'color:#000;margin-top:12px;font-size:15px;text-align:center;word-break:break-all'; t.textContent = text.indexOf('WIFI:') === 0 ? '' : text; o.appendChild(t);
      o.onclick = function () { document.body.removeChild(o); };
      document.body.appendChild(o);
    };
  }

  function poll() {
    clearInterval(TR.t);
    var last = null;
    function tick() {
      var el = $('trs'); if (!el || !window.Native) { stopTr(); return; }
      // the phone's address changed (e.g. the hotspot was switched on after the page opened): refresh the links
      if (!TR.hot) {
        var ips = String(Native.localIps() || '').split(',').filter(Boolean);
        if (ips.length && ips[0] !== TR.ip0) { TR.ips = ips; TR.ip0 = ips[0]; drawUrl(); }
      }
      var s; try { s = JSON.parse(Native.transferStatus()); } catch (e) { s = {}; }
      var t;
      if (!s.hits) t = 'في انتظار الهواتف الأخرى...';
      else if (TR.recv) {
        t = 'متصل: ' + (s.online || 0) + ' جهاز — جارٍ الاستقبال من ' + (s.active || 0) + ' — استُلم ' + (s.recv || 0) + ' ملف (' + fmtKb(s.recvKb) + ')';
      } else {
        t = 'متصل: ' + (s.online || 0) + ' جهاز (من ' + (s.clients || 0) + ') — يُنزّل الآن: ' + (s.active || 0) + ' — اكتمل: ' + (s.finished || 0) + ' جهاز';
      }
      if (s.err) t += ' | خطأ: ' + s.err;
      var kb = (+s.sentKb || 0) + (+s.recvKb || 0), now = Date.now(), sp = $('spd');
      if (sp) sp.textContent = last && now > last.t && kb > last.kb ? ((kb - last.kb) / 1024 / ((now - last.t) / 1000)).toFixed(1) + ' MB/s' : '';
      last = { kb: kb, t: now };
      el.textContent = t;
      el.style.color = (!TR.recv && s.finished && s.finished >= s.clients && !s.active) ? '#1f6f54' : '';
    }
    tick(); TR.t = setInterval(tick, 1000);
  }

  $('bTr').onclick = openTransfer;
  $('bShare').onclick = function () {   // the old "send the app" button now uses the multi-phone server
    if (!window.Native || typeof Native.pickFiles !== 'function') { toast('يعمل داخل التطبيق فقط'); return; }
    stopTr(); Native.clearFiles(); chooseNet(false, 0, 0, true);
  };
})();
