/* language: 'ar' (default) or 'fa'. Persian is applied by fa-dict.js, which translates the interface text. */
(function () {
  var L = 'ar';
  try { L = localStorage.getItem('lang') || 'ar'; } catch (e) { }
  if (L !== 'fa') L = 'ar';
  window.LANG = L;
  window.LOCALE = L === 'fa' ? 'fa-IR' : 'ar-EG';
  document.documentElement.lang = L;
  window.T = function (ar, fa) { return L === 'fa' && fa != null ? fa : ar; };   // for strings built in new code
  window.setLang = function (l) { try { localStorage.setItem('lang', l); } catch (e) { } location.reload(); };
  if (L === 'fa') document.write('<script src="fa-dict.js"><\/script>');
})();
