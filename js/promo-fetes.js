/* EPPRIDAD — Offre des Fêtes sur les formations en ligne.
   -39 % sur toutes les formations en ligne, du 24 décembre 2026 au 10 janvier 2027 (heure de Niamey).
   - window.EPPR_PROMO : période, taux et calcul du prix à payer, utilisés par le catalogue,
     le formulaire d'inscription et les fiches : le prix annoncé est toujours celui demandé au paiement.
   - Fenêtre d'accueil (une fois par visite), pastille « -39 % » en bas à gauche,
     blocs [data-promo-fetes-bloc] et prix barrés sur les fiches (.fo-prix) et les [data-prix-fetes].
   - Hors période, rien ne s'affiche et les prix normaux reviennent tout seuls.
   Construit sans innerHTML pour les textes. */
(function () {
  'use strict';
  if (window.EPPR_PROMO) return;

  var P = window.EPPR_PROMO = {
    taux: 39,
    libelle: '-39 % Fêtes',
    debut: Date.parse('2026-12-24T00:00:00+01:00'),
    fin: Date.parse('2027-01-10T23:59:59+01:00'),
    finTexte: '10 janvier',
    active: function (t) { t = t || Date.now(); return t >= this.debut && t <= this.fin; },
    prix: function (p) { p = Number(p) || 0; return (p > 0 && this.active()) ? Math.round(p * (100 - this.taux) / 100) : p; },
    joursRestants: function () { return Math.max(1, Math.ceil((this.fin - Date.now()) / 86400000)); }
  };

  // Lien « offrir » : ?offrir=1 ouvre l'inscription directement en mode cadeau.
  try { if (/[?&]offrir=1/.test(location.search)) sessionStorage.setItem('eppr_offrir', '1'); } catch (_) {}

  if (!P.active()) return;

  var src = (document.currentScript && document.currentScript.src) || '';
  var BASE = src ? src.replace(/js\/promo-fetes\.js.*$/, '') : '';
  var PAGE_FEL = /formations-en-ligne\.html/.test(location.pathname);
  var LIEN_CAT = PAGE_FEL ? '#catalogue' : BASE + 'formations-en-ligne.html#catalogue';
  var LIEN_OFFRIR = BASE + 'formations-en-ligne.html?offrir=1#catalogue';

  function fcfa(n) { return Number(n).toLocaleString('fr-FR'); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function lien(cls, txt, href) { var a = el('a', cls, txt); a.href = href; return a; }

  var CSS = '' +
    '.pf-ov{position:fixed;inset:0;z-index:100050;background:rgba(5,12,5,.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:18px;opacity:0;transition:opacity .25s}' +
    '.pf-ov.pf-on{opacity:1}' +
    '.pf-box{position:relative;width:100%;max-width:460px;box-sizing:border-box;background:linear-gradient(160deg,#0f2a14 0%,#0a1a0c 60%,#1c1405 100%);border:1.5px solid rgba(212,175,55,.55);border-radius:22px;padding:30px 26px 24px;color:#fff;font-family:Outfit,system-ui,sans-serif;text-align:center;box-shadow:0 30px 80px rgba(0,0,0,.55);transform:translateY(14px) scale(.97);transition:transform .3s}' +
    '.pf-on .pf-box{transform:none}' +
    '.pf-x{position:absolute;top:10px;right:12px;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.08);color:#fff;font-size:20px;line-height:36px;cursor:pointer}' +
    '.pf-tag{display:inline-block;background:rgba(212,175,55,.15);border:1px solid rgba(212,175,55,.45);color:#E8C766;border-radius:30px;padding:5px 14px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:14px}' +
    '.pf-big{font-family:"Cormorant Garamond",Georgia,serif;font-size:64px;font-weight:700;line-height:1;color:#E8C766;margin:2px 0 6px;text-shadow:0 4px 30px rgba(212,175,55,.35)}' +
    '.pf-h{font-size:20px;font-weight:800;line-height:1.3;margin:0 0 10px}' +
    '.pf-p{font-size:14px;line-height:1.6;color:rgba(255,255,255,.78);margin:0 0 14px}' +
    '.pf-jours{display:inline-block;background:#C9A84C;color:#14200f;border-radius:8px;padding:5px 12px;font-size:13px;font-weight:800;margin-bottom:16px}' +
    '.pf-gift{background:rgba(255,255,255,.06);border:1px dashed rgba(212,175,55,.45);border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.55;color:rgba(255,255,255,.85);margin:0 0 18px;text-align:left}' +
    '.pf-gift b{color:#E8C766}' +
    '.pf-btns{display:flex;flex-direction:column;gap:10px}' +
    '.pf-b1,.pf-b2{display:block;border-radius:13px;padding:14px 16px;font-size:15px;font-weight:800;text-decoration:none;cursor:pointer}' +
    '.pf-b1{background:linear-gradient(135deg,#E8C766,#C9A84C);color:#14200f}' +
    '.pf-b2{background:transparent;border:1.5px solid rgba(212,175,55,.6);color:#E8C766}' +
    '.pf-pill{position:fixed;left:14px;bottom:18px;z-index:9990;display:flex;align-items:center;gap:7px;background:linear-gradient(135deg,#E8C766,#C9A84C);color:#14200f;border:0;border-radius:40px;padding:10px 16px 10px 12px;font:800 13px Outfit,system-ui,sans-serif;box-shadow:0 8px 26px rgba(0,0,0,.35);cursor:pointer;animation:pfPulse 2.4s ease-in-out infinite}' +
    '.pf-pill span{font-size:18px}' +
    '@keyframes pfPulse{0%,100%{box-shadow:0 8px 26px rgba(0,0,0,.35),0 0 0 0 rgba(232,199,102,.55)}50%{box-shadow:0 8px 26px rgba(0,0,0,.35),0 0 0 10px rgba(232,199,102,0)}}' +
    '@media (prefers-reduced-motion:reduce){.pf-pill{animation:none}}' +
    '@media (max-width:480px){.pf-pill{padding:8px 13px 8px 10px;font-size:12px;bottom:14px;left:10px}.pf-big{font-size:54px}.pf-box{padding:26px 18px 20px}}' +
    '.pf-bloc{display:flex;align-items:center;gap:18px;flex-wrap:wrap;justify-content:space-between;background:linear-gradient(120deg,rgba(212,175,55,.18),rgba(212,175,55,.06));border:1.5px solid rgba(212,175,55,.5);border-radius:18px;padding:18px 22px;margin:0 auto 22px;max-width:1100px;box-sizing:border-box;color:#fff;font-family:Outfit,system-ui,sans-serif;text-align:left}' +
    '.pf-bloc-g{display:flex;align-items:center;gap:16px;min-width:0;flex:1 1 320px}' +
    '.pf-bloc-n{font-family:"Cormorant Garamond",Georgia,serif;font-size:46px;font-weight:700;color:#E8C766;line-height:1;flex-shrink:0}' +
    '.pf-bloc-t{font-size:16px;font-weight:800;line-height:1.3}' +
    '.pf-bloc-s{font-size:13px;color:rgba(255,255,255,.72);line-height:1.5;margin-top:3px}' +
    '.pf-bloc-a{display:flex;gap:10px;flex-wrap:wrap}' +
    '.pf-bloc-a a{border-radius:11px;padding:11px 16px;font-size:13.5px;font-weight:800;text-decoration:none;white-space:nowrap}' +
    '.pf-bloc-a a.pf-b1{color:#14200f}' +
    '.pf-bloc-a a.pf-b2{color:#E8C766}' +
    '.pf-old{display:block;font-size:.5em;font-weight:600;color:#6b6b6b;line-height:1.3;font-family:Outfit,system-ui,sans-serif}.pf-old s{color:#C0392B;text-decoration-thickness:2px;font-weight:700}' +
    '.pf-tagp{display:inline-block;vertical-align:middle;margin-left:8px;background:#C0392B;color:#fff;border-radius:6px;padding:3px 8px;font:800 12px Outfit,system-ui,sans-serif;letter-spacing:.02em}' +
    '.pf-note{display:block;font-size:12px;font-weight:600;color:#B8860B;margin-top:4px}';

  function injecterCSS() { var s = el('style'); s.id = 'pf-css'; s.textContent = CSS; document.head.appendChild(s); }

  // ── Fenêtre d'accueil ──
  function fermer(ov) { ov.classList.remove('pf-on'); setTimeout(function () { ov.remove(); }, 250); document.removeEventListener('keydown', ov._esc); }
  function ouvrirFenetre() {
    if (document.getElementById('pf-ov')) return;
    var ov = el('div', 'pf-ov'); ov.id = 'pf-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'pf-h');
    var box = el('div', 'pf-box');
    var x = el('button', 'pf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Fermer'); x.onclick = function () { fermer(ov); };
    box.appendChild(x);
    box.appendChild(el('div', 'pf-tag', '🎄 Offre des Fêtes'));
    box.appendChild(el('div', 'pf-big', '-' + P.taux + ' %'));
    var h = el('h2', 'pf-h', 'sur toutes nos formations en ligne'); h.id = 'pf-h'; box.appendChild(h);
    box.appendChild(el('p', 'pf-p', 'Du 24 décembre au ' + P.finTexte + ', profitez des congés pour vous former depuis votre téléphone, obtenir votre certificat EPPRIDAD et préparer le lancement de votre activité agricole.'));
    var j = P.joursRestants();
    box.appendChild(el('div', 'pf-jours', j <= 1 ? '⏳ Dernier jour !' : '⏳ Plus que ' + j + ' jours'));
    var g = el('div', 'pf-gift');
    g.appendChild(el('b', null, '🎁 Offrez une formation à un proche. '));
    g.appendChild(document.createTextNode('Vous payez, il reçoit ses accès et son certificat à son nom. Vous pouvez aussi lui envoyer le lien de la formation pour qu’il s’inscrive lui-même.'));
    box.appendChild(g);
    var btns = el('div', 'pf-btns');
    var b1 = lien('pf-b1', 'Voir les formations à -' + P.taux + ' % →', LIEN_CAT);
    b1.onclick = function () { fermer(ov); if (PAGE_FEL) { var c = document.getElementById('catalogue'); if (c) { c.scrollIntoView({ behavior: 'smooth' }); return false; } } };
    var b2 = lien('pf-b2', '🎁 Offrir une formation', LIEN_OFFRIR);
    b2.onclick = function () { try { sessionStorage.setItem('eppr_offrir', '1'); } catch (_) {} if (PAGE_FEL) { fermer(ov); var c = document.getElementById('catalogue'); if (c) { c.scrollIntoView({ behavior: 'smooth' }); return false; } } };
    btns.appendChild(b1); btns.appendChild(b2); box.appendChild(btns);
    ov.appendChild(box);
    ov.addEventListener('click', function (e) { if (e.target === ov) fermer(ov); });
    ov._esc = function (e) { if (e.key === 'Escape') fermer(ov); };
    document.addEventListener('keydown', ov._esc);
    document.body.appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('pf-on'); });
    if (window.mesure) try { window.mesure('promo_fetes_vue'); } catch (_) {}
  }

  function pastille() {
    if (document.getElementById('pf-pill')) return;
    var b = el('button', 'pf-pill'); b.id = 'pf-pill'; b.type = 'button'; b.setAttribute('aria-label', 'Offre des Fêtes : -' + P.taux + ' % sur les formations en ligne');
    b.appendChild(el('span', null, '🎄')); b.appendChild(document.createTextNode('-' + P.taux + ' % Fêtes'));
    b.onclick = ouvrirFenetre;
    document.body.appendChild(b);
  }

  // ── Bloc dans la page (là où un emplacement [data-promo-fetes-bloc] est prévu) ──
  function blocs() {
    document.querySelectorAll('[data-promo-fetes-bloc]').forEach(function (z) {
      if (z.firstChild) return;
      var b = el('div', 'pf-bloc');
      var g = el('div', 'pf-bloc-g');
      g.appendChild(el('div', 'pf-bloc-n', '-' + P.taux + ' %'));
      var t = el('div');
      t.appendChild(el('div', 'pf-bloc-t', '🎄 Offre des Fêtes sur toutes les formations en ligne'));
      var j = P.joursRestants();
      t.appendChild(el('div', 'pf-bloc-s', 'Jusqu’au ' + P.finTexte + (j <= 1 ? ' : dernier jour !' : ' (plus que ' + j + ' jours). ') + 'Prix réduits affichés partout. Offrez aussi une formation à un proche.'));
      g.appendChild(t); b.appendChild(g);
      var a = el('div', 'pf-bloc-a');
      var a1 = lien('pf-b1', 'Choisir ma formation →', LIEN_CAT);
      if (PAGE_FEL) a1.onclick = function () { var c = document.getElementById('cat-search') || document.getElementById('catalogue'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; };
      var a2 = lien('pf-b2', '🎁 Offrir à un proche', LIEN_OFFRIR);
      a2.onclick = function () { try { sessionStorage.setItem('eppr_offrir', '1'); } catch (_) {} if (PAGE_FEL) { var c = document.getElementById('cat-search') || document.getElementById('catalogue'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; } };
      a.appendChild(a1); a.appendChild(a2); b.appendChild(a);
      z.appendChild(b);
    });
  }

  // ── Prix barrés : fiches des formations (.fo-prix) et éléments [data-prix-fetes="12000"] ──
  function lirePrix(txt) { var n = Number(String(txt).replace(/[^\d]/g, '')); return n > 0 ? n : 0; }
  function prixBarres() {
    document.querySelectorAll('.fo-prix:not([data-pf])').forEach(function (e) {
      var p = lirePrix(e.textContent); if (!p) return;
      e.setAttribute('data-pf', '1');
      while (e.firstChild) e.removeChild(e.firstChild);
      var o = el('span', 'pf-old'); o.appendChild(document.createTextNode('Prix normal ')); o.appendChild(el('s', null, fcfa(p) + ' FCFA')); e.appendChild(o);
      e.appendChild(document.createTextNode(fcfa(P.prix(p)) + ' '));
      e.appendChild(el('small', null, 'FCFA'));
      e.appendChild(el('span', 'pf-tagp', '-' + P.taux + ' %'));
      e.appendChild(el('span', 'pf-note', '🎄 Prix Fêtes : vous économisez ' + fcfa(p - P.prix(p)) + ' FCFA, jusqu’au ' + P.finTexte));
    });
    document.querySelectorAll('[data-prix-fetes]:not([data-pf])').forEach(function (e) {
      var p = lirePrix(e.getAttribute('data-prix-fetes')); if (!p) return;
      e.setAttribute('data-pf', '1');
      e.textContent = fcfa(P.prix(p));
    });
  }

  function demarrer() {
    document.documentElement.classList.add('pf-actif');
    injecterCSS();
    blocs();
    prixBarres();
    if (/espace-etudiant|espace-eleve|admin|fiche-inscription|inscription-confirmee|pub-visuels/.test(location.pathname)) return;
    pastille();
    // Fenêtre d'accueil une fois par visite (pas quand on arrive directement sur une fiche de formation).
    var deja = false; try { deja = sessionStorage.getItem('eppr_pf_vu') === '1'; } catch (_) {}
    if (!deja && !/^#(formation-|inscrire-)/.test(location.hash)) {
      try { sessionStorage.setItem('eppr_pf_vu', '1'); } catch (_) {}
      setTimeout(ouvrirFenetre, 900);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
