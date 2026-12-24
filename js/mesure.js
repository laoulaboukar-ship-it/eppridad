/* Mesure d'audience EPPRIDAD (Google Analytics 4, propriété www.eppridad.com).
   Compte les visites et les actions utiles : voir un programme, commencer et envoyer une inscription,
   cliquer vers WhatsApp ou vers les formations en ligne. Aucune donnée personnelle n'est envoyée. */
(function () {
  var ID = 'G-6TRKRBK2H0';
  var s = document.createElement('script');
  s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', ID);
  window.mesure = function (nom, params) { try { gtag('event', nom, params || {}); } catch (e) {} };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (/wa\.me|whatsapp\.com/i.test(h)) {
      window.mesure('clic_whatsapp', { page: location.pathname });
    } else if (/formations-en-ligne\.html/.test(h) && !/formations-en-ligne\.html/.test(location.pathname)) {
      window.mesure('clic_formations_en_ligne', { depuis: location.pathname, emplacement: (a.className || 'lien').toString().slice(0, 40) });
    }
  }, true);
})();
