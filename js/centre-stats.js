/* EPPRIDAD — Centre de contrôle : page « Statistiques ».
   Inscriptions en ligne, revenus validés, suivi des formations (accès, modules validés, certificats),
   offre des Fêtes, formations offertes, demandes d'accompagnement, et accès direct à Google Analytics.
   Lecture seule. Données lues avec la session de la Direction (getDBv30 / adminTable / adminApi d'eppridad-app.js). */
(function () {
  'use strict';

  var GA = 'https://analytics.google.com/analytics/web/#/p566564495/';
  var _periode = 30;
  var _cache = null;

  function e(s) { return (typeof escH === 'function') ? escH(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n(v) { return Math.round(v || 0).toLocaleString('fr-FR'); }
  function jour(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function prixInscription(i) {
    var m = (i.note_admin || '').match(/Prix[^:]*:\s*([\d\s\u202f\u00a0]+)\s*FCFA/);
    return m ? parseInt(m[1].replace(/\D/g, ''), 10) || 0 : null;   // null = prix non noté
  }
  function estEnLigne(i) { return i.type_inscription === 'enligne' || /^ENL-/.test(i.reference || '') || /ID formation/.test(i.note_admin || ''); }
  async function lire(p) { try { var r = await p; return (r && r.data) || []; } catch (_) { return []; } }

  async function charger() {
    var db = getDBv30();
    var res = await Promise.all([
      lire(adminTable('inscriptions').select('id,prenom,nom,telephone,filiere,type_inscription,statut,reference,note_admin,created_at').order('created_at', { ascending: false }).limit(2000)),
      lire(db.from('acces_formations').select('*').limit(5000)),
      lire(db.from('certificats').select('matricule,formation_id,date_emission,valide').limit(5000)),
      lire(db.from('resultats_quiz').select('matricule,module_id,reussi,created_at').limit(10000)),
      lire(db.from('progression_apprenant').select('matricule,formation_id,module_id,complete,date_completion,created_at').limit(20000)),
      lire(db.from('formations_enligne').select('id,titre,emoji,prix_fcfa')),
      lire(db.from('soumissions_exercices').select('id,statut,date_soumission').limit(2000)),
      lire(db.from('modules_cours').select('id,formation_id').limit(5000)),
      (typeof adminApi === 'function' ? adminApi('lister_comptes', {}).then(function (r) { return (r && r.data) || []; }).catch(function () { return []; }) : Promise.resolve([]))
    ]);
    var compteTest = function (m) { return /MAMANI/i.test(m || ''); };   // compte apprenant de test, exclu des chiffres
    res[1] = res[1].filter(function (a) { return !compteTest(a.matricule); });
    res[2] = res[2].filter(function (c) { return !compteTest(c.matricule); });
    res[3] = res[3].filter(function (q) { return !compteTest(q.matricule); });
    res[4] = res[4].filter(function (r) { return !compteTest(r.matricule); });
    var devis = res[0].filter(function (i) { return i.type_inscription === 'accompagnement'; }).map(function (i) { return { id: i.id, service: i.filiere, statut: i.statut, created_at: i.created_at }; });
    return { devis: devis, insc: res[0], acces: res[1], certs: res[2], quiz: res[3], prog: res[4], formations: res[5], soums: res[6], modules: res[7], comptes: res[8], le: new Date() };
  }

  function carte(ico, lbl, val, sub, coul) {
    return '<div class="cs-kpi"><div class="cs-kpi-i" style="color:' + coul + '">' + ico + '</div><div class="cs-kpi-v">' + val + '</div><div class="cs-kpi-l">' + lbl + '</div>' + (sub ? '<div class="cs-kpi-s">' + sub + '</div>' : '') + '</div>';
  }
  function barres(rows, maxv, coul) {
    return rows.map(function (r) {
      var w = maxv ? Math.max(2, Math.round(r.v / maxv * 100)) : 0;
      return '<div class="cs-bar"><div class="cs-bar-l" title="' + e(r.l) + '">' + e(r.l) + '</div><div class="cs-bar-t"><div class="cs-bar-f" style="width:' + w + '%;background:' + (coul || 'var(--or)') + '"></div></div><div class="cs-bar-v">' + r.txt + '</div></div>';
    }).join('');
  }

  function rendre() {
    var el = document.getElementById('page-adm-stats'); if (!el || !_cache) return;
    var d = _cache;
    var depuis = _periode ? new Date(Date.now() - _periode * 86400000) : new Date(0);
    var dansP = function (x) { return x && new Date(x) >= depuis; };

    // ── Inscriptions en ligne ──
    var enl = d.insc.filter(estEnLigne);
    var enlP = enl.filter(function (i) { return dansP(i.created_at); });
    var actives = enlP.filter(function (i) { return i.statut === 'traite'; });
    var attente = enlP.filter(function (i) { return i.statut === 'nouveau' || i.statut === 'en_attente'; });
    var annulees = enlP.filter(function (i) { return i.statut === 'annule'; });
    var payantes = actives.filter(function (i) { return (prixInscription(i) || 0) > 0; });
    var revenuValide = actives.reduce(function (s, i) { return s + (prixInscription(i) || 0); }, 0);
    var revenuAttente = attente.reduce(function (s, i) { return s + (prixInscription(i) || 0); }, 0);
    var sansPrix = actives.filter(function (i) { return prixInscription(i) === null; }).length;
    var fetes = enlP.filter(function (i) { return /Fêtes/.test(i.note_admin || ''); });
    var offertes = enlP.filter(function (i) { return /OFFERTE/.test(i.note_admin || ''); });
    var taux = enlP.length - annulees.length ? Math.round(actives.length / (enlP.length - annulees.length) * 100) : 0;

    // doublons possibles (même téléphone + même formation)
    var vus = {}, doublons = 0;
    enl.forEach(function (i) { var k = (i.telephone || '').replace(/\D/g, '').slice(-8) + '|' + (i.filiere || ''); if (k.length > 9) { vus[k] = (vus[k] || 0) + 1; } });
    Object.keys(vus).forEach(function (k) { if (vus[k] > 1) doublons++; });

    // ── Courbe par jour ──
    var nbJours = _periode ? Math.min(_periode, 90) : 90;
    var jours = [], cpt = {};
    for (var k = nbJours - 1; k >= 0; k--) { var dj = jour(Date.now() - k * 86400000); jours.push(dj); cpt[dj.getTime()] = 0; }
    enl.forEach(function (i) { var t = jour(i.created_at).getTime(); if (t in cpt) cpt[t]++; });
    var maxJ = Math.max.apply(null, jours.map(function (j) { return cpt[j.getTime()]; }).concat([1]));
    var courbe = jours.map(function (j) {
      var v = cpt[j.getTime()];
      return '<div class="cs-col" title="' + j.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' : ' + v + ' inscription' + (v > 1 ? 's' : '') + '"><div class="cs-col-f" style="height:' + Math.round(v / maxJ * 100) + '%"></div></div>';
    }).join('');

    // ── Top formations (période) ──
    var parF = {};
    enlP.forEach(function (i) { var f = i.filiere || '—'; parF[f] = parF[f] || { n: 0, r: 0 }; parF[f].n++; if (i.statut === 'traite') parF[f].r += prixInscription(i) || 0; });
    var topF = Object.keys(parF).map(function (f) { return { l: f, v: parF[f].n, r: parF[f].r }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 10);
    var maxF = topF.length ? topF[0].v : 1;

    // ── Suivi des formations ──
    var fMap = {}; d.formations.forEach(function (f) { fMap[f.id] = f; });
    var nbMod = {}; d.modules.forEach(function (m) { nbMod[m.formation_id] = (nbMod[m.formation_id] || 0) + 1; });
    var modForm = {}; d.modules.forEach(function (m) { modForm[m.id] = m.formation_id; });
    var accesActifs = d.acces.filter(function (a) { return a.actif !== false; });
    var valides = {}; // matricule|formation -> modules validés (progression terminée ou quiz réussi)
    var commence = {}; // matricule|formation -> a ouvert au moins un module
    var actifsP = {};
    d.prog.forEach(function (r) {
      var key = r.matricule + '|' + r.formation_id; commence[key] = 1;
      if (dansP(r.date_completion || r.created_at)) actifsP[r.matricule] = 1;
      if (r.complete) (valides[key] = valides[key] || {})[r.module_id] = 1;
    });
    d.quiz.forEach(function (q) {
      if (dansP(q.created_at)) actifsP[q.matricule] = 1;
      if (q.reussi === false) return;
      var f = modForm[q.module_id]; if (f == null) return;
      var key = q.matricule + '|' + f; commence[key] = 1; (valides[key] = valides[key] || {})[q.module_id] = 1;
    });
    var certSet = {}; d.certs.forEach(function (c) { if (c.valide !== false) certSet[c.matricule + '|' + c.formation_id] = 1; });
    var certsP = d.certs.filter(function (c) { return c.valide !== false && dansP(c.date_emission); }).length;
    var parForm = {}, jamais = 0, enCours = 0, termines = 0, aRelancer = [];
    accesActifs.forEach(function (a) {
      var key = a.matricule + '|' + a.formation_id;
      var nv = valides[key] ? Object.keys(valides[key]).length : 0;
      var tot = nbMod[a.formation_id] || 0;
      var fini = !!certSet[key];
      var pf = parForm[a.formation_id] = parForm[a.formation_id] || { acces: 0, demarre: 0, certif: 0, pct: 0 };
      var dem = nv > 0 || !!commence[key] || fini;
      pf.acces++; if (dem) pf.demarre++; if (fini) pf.certif++;
      pf.pct += fini ? 1 : (tot ? Math.min(1, nv / tot) : 0);
      if (fini) termines++; else if (dem) enCours++; else { jamais++; aRelancer.push(a); }
    });
    var cMap = {}; d.comptes.forEach(function (c) { cMap[c.matricule] = c; });
    var relance = aRelancer
      .sort(function (a, b) { return new Date(a.created_at || 0) - new Date(b.created_at || 0); });
    var exoAttente = d.soums.filter(function (x) { return x.statut === 'en_attente'; });
    var exoPlusVieux = exoAttente.reduce(function (m, x) { var t = new Date(x.date_soumission || 0); return (!m || t < m) ? t : m; }, null);
    var lignesF = Object.keys(parForm).map(function (id) {
      var p = parForm[id], f = fMap[id] || {};
      return { t: (f.emoji ? f.emoji + ' ' : '') + (f.titre || ('Formation ' + id)), a: p.acces, dem: p.demarre, c: p.certif, moy: p.acces ? Math.round(p.pct / p.acces * 100) : 0 };
    }).sort(function (a, b) { return b.a - a.a; });
    var tauxCertif = accesActifs.length ? Math.round(termines / accesActifs.length * 100) : 0;

    // ── Accompagnement ──
    var devisP = d.devis.filter(function (x) { return dansP(x.created_at); });
    var parS = {}; devisP.forEach(function (x) { var s = x.service || 'Non précisé'; parS[s] = (parS[s] || 0) + 1; });
    var lignesS = Object.keys(parS).map(function (s) { return { l: s, v: parS[s], txt: parS[s] }; }).sort(function (a, b) { return b.v - a.v; });

    var lblP = _periode ? ('les ' + _periode + ' derniers jours') : 'depuis le début';
    var btnP = [7, 30, 90, 0].map(function (p) { return '<button class="cs-per' + (p === _periode ? ' on' : '') + '" onclick="statsPeriode(' + p + ')">' + (p ? p + ' jours' : 'Tout') + '</button>'; }).join('');

    el.innerHTML =
      '<div class="cs-head"><div><div class="cs-title">📈 Statistiques</div><div class="cs-sub">Chiffres de ' + lblP + ' · mis à jour à ' + d.le.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</div></div>' +
      '<div class="cs-actions">' + btnP + '<button class="cs-per" onclick="loadAdmStats(true)">🔄 Actualiser</button></div></div>' +

      '<div class="cs-sec">🌐 Inscriptions aux formations en ligne</div>' +
      '<div class="cs-kpis">' +
        carte('📥', 'Inscriptions reçues', n(enlP.length), annulees.length ? annulees.length + ' annulée' + (annulees.length > 1 ? 's' : '') : '', '#64b5f6') +
        carte('✅', 'Accès activés', n(actives.length), taux + ' % des demandes', '#81c784') +
        carte('⏳', 'En attente de paiement / d’activation', n(attente.length), attente.length ? n(revenuAttente) + ' F à vérifier' : '', '#ffb74d') +
        carte('💰', 'Revenus validés', n(revenuValide) + ' F', payantes.length + ' formation' + (payantes.length > 1 ? 's' : '') + ' payante' + (payantes.length > 1 ? 's' : '') + ' activée' + (payantes.length > 1 ? 's' : ''), 'var(--or)') +
        carte('🎄', 'Avec l’offre des Fêtes', n(fetes.length), '-39 % jusqu’au 10 janvier', '#ef9a9a') +
        carte('🎁', 'Formations offertes', n(offertes.length), 'payées pour un proche', '#ce93d8') +
      '</div>' +
      (sansPrix ? '<div class="cs-note">ℹ️ ' + sansPrix + ' inscription' + (sansPrix > 1 ? 's' : '') + ' activée' + (sansPrix > 1 ? 's' : '') + ' sans prix noté (anciennes fiches) : elles ne sont pas comptées dans les revenus validés.</div>' : '') +
      (doublons ? '<div class="cs-note">⚠️ ' + doublons + ' doublon' + (doublons > 1 ? 's' : '') + ' possible' + (doublons > 1 ? 's' : '') + ' (même téléphone, même formation) dans les demandes. À vérifier dans « Demandes & Inscriptions ».</div>' : '') +

      '<div class="cs-box"><div class="cs-box-t">Inscriptions en ligne par jour <span>(' + nbJours + ' derniers jours)</span></div><div class="cs-courbe">' + courbe + '</div></div>' +

      '<div class="cs-grid2">' +
        '<div class="cs-box"><div class="cs-box-t">Formations les plus demandées <span>(' + lblP + ')</span></div>' +
          (topF.length ? barres(topF.map(function (f) { return { l: f.l, v: f.v, txt: f.v + (f.r ? ' · ' + n(f.r) + ' F' : '') }; }), maxF) : '<div class="cs-vide">Aucune inscription sur la période.</div>') + '</div>' +
        '<div class="cs-box"><div class="cs-box-t">Demandes d’accompagnement technique <span>(' + lblP + ')</span></div>' +
          (lignesS.length ? barres(lignesS, lignesS[0].v, '#81c784') : '<div class="cs-vide">Aucune demande sur la période.</div>') + '</div>' +
      '</div>' +

      '<div class="cs-sec">🎓 Suivi des formations</div>' +
      '<div class="cs-kpis">' +
        carte('🔑', 'Accès actifs', n(accesActifs.length), n(d.comptes.filter(function (c) { return c.role === 'enligne' && c.statut === 'actif'; }).length) + ' apprenants en ligne', '#64b5f6') +
        carte('🟢', 'Apprenants actifs', n(Object.keys(actifsP).length), 'ont travaillé un module (' + lblP + ')', '#81c784') +
        carte('📘', 'En cours', n(enCours), 'formation commencée, pas encore certifiée', '#ffd54f') +
        carte('💤', 'Pas encore commencé', n(jamais), 'aucun module ouvert : à relancer', '#ffb74d') +
        carte('🏅', 'Certificats délivrés', n(certsP), n(termines) + ' au total · ' + tauxCertif + ' % des accès', 'var(--or)') +
      '</div>' +
      (exoAttente.length ? '<div class="cs-note">📝 <b>' + exoAttente.length + ' exercice' + (exoAttente.length > 1 ? 's' : '') + ' en attente de correction</b>' + (exoPlusVieux ? ', le plus ancien depuis le ' + exoPlusVieux.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '') + '. <a href="#" onclick="goto(\'page-adm-exercices\');return false" style="color:var(--or);font-weight:700">Corriger →</a></div>' : '') +
      '<div class="cs-box"><div class="cs-box-t">Progression par formation</div>' +
        (lignesF.length ? '<div class="cs-table-w"><table class="cs-table"><thead><tr><th>Formation</th><th>Accès</th><th>Ont commencé</th><th>Progression moyenne</th><th>Certifiés</th></tr></thead><tbody>' +
          lignesF.map(function (l) { return '<tr><td>' + e(l.t) + '</td><td>' + l.a + '</td><td>' + l.dem + '</td><td><div class="cs-mini"><div style="width:' + l.moy + '%"></div></div>' + l.moy + ' %</td><td>' + l.c + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<div class="cs-vide">Aucun accès actif.</div>') + '</div>' +

      '<div class="cs-box"><div class="cs-box-t">Apprenants à relancer <span>(accès actif, aucun module ouvert · ' + relance.length + ')</span></div>' +
        (relance.length ? '<div class="cs-table-w"><table class="cs-table"><thead><tr><th>Apprenant</th><th>Formation</th><th>Accès depuis</th><th></th></tr></thead><tbody>' +
          relance.slice(0, 60).map(function (a) {
            var c = cMap[a.matricule] || {}, f = fMap[a.formation_id] || {};
            var nom = c.nom_complet || a.matricule;
            var msg = 'Bonjour ' + nom.split(' ')[0] + ', c’est l’EPPRIDAD. Votre formation « ' + (f.titre || '') + ' » vous attend dans votre espace : https://www.eppridad.com/espace-etudiant.html (matricule ' + a.matricule + '). Commencez par le module 1, il ne prend que quelques minutes. Besoin d’aide ? Répondez à ce message.';
            return '<tr><td>' + e(nom) + '<br><small style="color:var(--w3)">' + e(a.matricule) + '</small></td><td>' + e((f.emoji ? f.emoji + ' ' : '') + (f.titre || '')) + '</td><td>' + (a.created_at ? new Date(a.created_at).toLocaleDateString('fr-FR') : '—') + '</td><td><button class="cs-per" onclick="navigator.clipboard&&navigator.clipboard.writeText(this.dataset.m).then(function(){alert(\'Message de relance copié : collez-le dans WhatsApp.\')})" data-m="' + e(msg) + '">📋 Message</button></td></tr>';
          }).join('') + '</tbody></table></div>' + (relance.length > 60 ? '<div class="cs-vide" style="margin-top:8px">… et ' + (relance.length - 60) + ' autres.</div>' : '') : '<div class="cs-vide">Tout le monde a commencé sa formation. 👏</div>') + '</div>' +

      '<div class="cs-sec">📊 Visites du site (Google Analytics)</div>' +
      '<div class="cs-box cs-ga"><p>Visiteurs, pays, pages vues, clics WhatsApp, fiches ouvertes, offre des Fêtes vue, origine des visites (Google, Facebook, TikTok, WhatsApp) : ces chiffres sont dans Google Analytics, avec le compte eppridad@gmail.com.</p>' +
        '<div class="cs-ga-b"><a href="' + GA + 'realtime/overview" target="_blank" rel="noopener">🟢 Visiteurs en ce moment</a>' +
        '<a href="' + GA + 'reports/intelligenthome" target="_blank" rel="noopener">📊 Tableau de bord des visites</a>' +
        '<a href="https://search.google.com/search-console?resource_id=sc-domain%3Aeppridad.com" target="_blank" rel="noopener">🔎 Search Console (recherches Google)</a></div>' +
        '<p class="cs-ga-n">Événements suivis : voir_programme, debut_inscription, inscription_formation, clic_whatsapp, promo_fetes_vue, envoyer_lien_proche, choix_offre_accompagnement (menu Rapports › Engagement › Événements).</p></div>';
  }

  var CSS = '#page-adm-stats{padding-bottom:40px}' +
    '.cs-head{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:18px}' +
    '.cs-title{font-family:"Playfair Display",serif;font-size:24px;font-weight:700;color:var(--w)}.cs-sub{font-size:13px;color:var(--w3);margin-top:3px}' +
    '.cs-actions{display:flex;gap:6px;flex-wrap:wrap}.cs-per{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:8px 13px;font:700 12.5px inherit;font-family:inherit;color:var(--w2);cursor:pointer}.cs-per.on{background:var(--or);color:#07120e;border-color:var(--or)}' +
    '.cs-sec{font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--or);margin:26px 0 12px}' +
    '.cs-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px}' +
    '.cs-kpi{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:14px}.cs-kpi-i{font-size:20px}.cs-kpi-v{font-size:22px;font-weight:800;color:var(--w);margin-top:6px}.cs-kpi-l{font-size:12px;font-weight:700;color:var(--w2);margin-top:2px}.cs-kpi-s{font-size:11px;color:var(--w3);margin-top:3px}' +
    '.cs-note{font-size:12.5px;color:var(--w2);background:rgba(201,168,76,.08);border:1px solid rgba(201,168,76,.2);border-radius:10px;padding:9px 12px;margin-bottom:10px}' +
    '.cs-box{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:16px;margin-bottom:12px;min-width:0}.cs-box-t{font-size:14px;font-weight:800;color:var(--w);margin-bottom:12px}.cs-box-t span{font-weight:500;color:var(--w3);font-size:12px}' +
    '.cs-courbe{display:flex;align-items:flex-end;gap:2px;height:120px}.cs-col{flex:1;height:100%;display:flex;align-items:flex-end;min-width:2px}.cs-col-f{width:100%;background:linear-gradient(180deg,var(--or3,#e4c06a),var(--or));border-radius:3px 3px 0 0;min-height:1px}' +
    '.cs-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}' +
    '.cs-bar{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;gap:8px;align-items:center;margin-bottom:7px;font-size:12.5px}.cs-bar-l{color:var(--w2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cs-bar-t{height:8px;background:rgba(255,255,255,.07);border-radius:5px;overflow:hidden}.cs-bar-f{height:100%;border-radius:5px}.cs-bar-v{color:var(--w);font-weight:700;white-space:nowrap}' +
    '.cs-vide{font-size:13px;color:var(--w3)}' +
    '.cs-table-w{overflow-x:auto}.cs-table{width:100%;border-collapse:collapse;font-size:12.5px;min-width:520px}.cs-table th{text-align:left;color:var(--w3);font-weight:700;padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.1)}.cs-table td{color:var(--w2);padding:8px;border-bottom:1px solid rgba(255,255,255,.05)}.cs-mini{display:inline-block;vertical-align:middle;width:70px;height:6px;background:rgba(255,255,255,.08);border-radius:4px;overflow:hidden;margin-right:6px}.cs-mini div{height:100%;background:var(--or)}' +
    '.cs-ga p{font-size:13px;color:var(--w2);line-height:1.6;margin:0 0 12px}.cs-ga-b{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.cs-ga-b a{background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--w);text-decoration:none;border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:10px 14px;font-size:13px;font-weight:700}.cs-ga .cs-ga-n{font-size:11.5px;color:var(--w3);margin:0}' +
    '@media (max-width:760px){.cs-grid2{grid-template-columns:minmax(0,1fr)}.cs-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}';

  window.statsPeriode = function (p) { _periode = p; rendre(); };

  window.loadAdmStats = async function (forcer) {
    if (typeof setTitle === 'function') setTitle('Statistiques', 'Centre de contrôle');
    var el = document.getElementById('page-adm-stats');
    if (!el) { el = document.createElement('div'); el.className = 'content-area'; el.id = 'page-adm-stats'; document.getElementById('main-content').appendChild(el); }
    if (!document.getElementById('cs-css')) { var s = document.createElement('style'); s.id = 'cs-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (typeof showPage === 'function') showPage('page-adm-stats');
    if (_cache && !forcer) { rendre(); return; }
    el.innerHTML = '<div style="text-align:center;padding:50px;color:var(--w3)">⏳ Calcul des statistiques…</div>';
    try { _cache = await charger(); rendre(); }
    catch (err) { el.innerHTML = '<div style="padding:30px;color:#ffab91">Les statistiques n’ont pas pu être chargées : ' + e(err && err.message) + '</div>'; }
  };

  // ════════════════════════════════════════════════════════════
  //  ACCUEIL DU CENTRE DE CONTRÔLE : les actions du jour et les chiffres justes
  // ════════════════════════════════════════════════════════════
  window.ouvrirDemandes = function (type, statut) {
    goto('page-adm-inscriptions');
    var essai = 0;
    (function poser() {
      var t = document.getElementById('insc-filter-type'), st = document.getElementById('insc-filter-statut');
      if (!t || !st) { if (essai++ < 20) setTimeout(poser, 150); return; }
      t.value = type || ''; st.value = statut || '';
      if (typeof loadInscriptions === 'function') loadInscriptions();
    })();
  };
  window.ouvrirRelances = function () {
    _periode = 0; goto('page-adm-stats');
    setTimeout(function () { var b = [].slice.call(document.querySelectorAll('#page-adm-stats .cs-box-t')).filter(function (x) { return /relancer/.test(x.textContent); })[0]; if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 900);
  };

  function badge(id, n) { var b = document.getElementById(id); if (b) { b.textContent = n; b.style.display = n > 0 ? '' : 'none'; } }

  function rendreAccueil() {
    var el = document.getElementById('page-dashboard'); if (!el || !_cache) return;
    var d = _cache, now = new Date();
    var debutMois = new Date(now.getFullYear(), now.getMonth(), 1);
    var il30 = new Date(Date.now() - 30 * 86400000);
    var enl = d.insc.filter(estEnLigne);
    var aActiver = enl.filter(function (i) { return i.statut === 'nouveau' || i.statut === 'en_attente'; });
    var autresNouv = d.insc.filter(function (i) { return !estEnLigne(i) && i.type_inscription !== 'accompagnement' && i.statut === 'nouveau'; });
    var accNouv = d.insc.filter(function (i) { return i.type_inscription === 'accompagnement' && (i.statut === 'nouveau' || i.statut === 'en_cours'); });
    var exo = d.soums.filter(function (x) { return x.statut === 'en_attente'; });
    var fMod = {}; d.modules.forEach(function (m) { fMod[m.id] = m.formation_id; });
    var commence = {};
    d.prog.forEach(function (r) { commence[r.matricule + '|' + r.formation_id] = 1; });
    d.quiz.forEach(function (q) { var f = fMod[q.module_id]; if (f != null) commence[q.matricule + '|' + f] = 1; });
    var certSet = {}; d.certs.forEach(function (c) { if (c.valide !== false) certSet[c.matricule + '|' + c.formation_id] = 1; });
    var relance = d.acces.filter(function (a) { var k = a.matricule + '|' + a.formation_id; return a.actif !== false && !commence[k] && !certSet[k]; });
    var vus = {}, doublons = 0;
    enl.forEach(function (i) { var k = (i.telephone || '').replace(/\D/g, '').slice(-8) + '|' + (i.filiere || ''); if (k.length > 9) vus[k] = (vus[k] || 0) + 1; });
    Object.keys(vus).forEach(function (k) { if (vus[k] > 1) doublons++; });

    var revMois = enl.filter(function (i) { return i.statut === 'traite' && new Date(i.created_at) >= debutMois; }).reduce(function (s, i) { return s + (prixInscription(i) || 0); }, 0);
    var insc30 = enl.filter(function (i) { return new Date(i.created_at) >= il30; }).length;
    var certMois = d.certs.filter(function (c) { return c.valide !== false && new Date(c.date_emission) >= debutMois; }).length;
    var actifs30 = {};
    d.prog.forEach(function (r) { if (new Date(r.date_completion || r.created_at) >= il30) actifs30[r.matricule] = 1; });
    d.quiz.forEach(function (q) { if (new Date(q.created_at) >= il30) actifs30[q.matricule] = 1; });

    badge('inscBadge', aActiver.length + autresNouv.length + accNouv.length);
    badge('exercBadge', exo.length);
    badge('enligneBadge', aActiver.length);

    function action(ico, n, titre, aide, onclick, coul) {
      var vide = !n;
      return '<button class="ca-act' + (vide ? ' ca-ok' : '') + '" onclick="' + onclick + '" style="--c:' + coul + '"><span class="ca-ico">' + ico + '</span><span class="ca-n">' + (vide ? '✓' : n) + '</span><span class="ca-t">' + titre + '</span><span class="ca-a">' + (vide ? 'Rien à faire' : aide) + '</span></button>';
    }
    var h = now.getHours();
    var salut = h < 12 ? 'Bonjour' : (h < 18 ? 'Bon après-midi' : 'Bonsoir');
    var dern = d.insc.slice(0, 8);
    var typeL = { enligne: '💻 En ligne', diplomante: '🎓 Diplômante', courte: '📜 Courte', accompagnement: '🤝 Accompagnement', presentiel: '🏫 Présentiel' };
    var statL = { nouveau: '🔴 Nouveau', en_attente: '🟠 En attente de paiement', en_cours: '🟡 En cours', traite: '🟢 Traité', annule: '⚫ Annulé' };

    el.innerHTML =
      '<div class="ca-head"><div><div class="ca-title">' + salut + ' 👋</div><div class="ca-sub">' + now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · voici ce qui demande votre attention</div></div>' +
      '<button class="cs-per" onclick="loadAdmAccueil(true)">🔄 Actualiser</button></div>' +

      '<div class="ca-acts">' +
        action('🔑', aActiver.length, 'Inscriptions en ligne à activer', 'Paiement à vérifier · annulées seules après ' + DELAI_EXPIRATION + ' jours sans paiement', "ouvrirDemandes('enligne','')", '#c9a84c') +
        action('📝', exo.length, 'Exercices à corriger', 'Les apprenants attendent votre retour', "goto('page-adm-exercices')", '#64b5f6') +
        action('📥', autresNouv.length, 'Nouvelles demandes (diplômantes, courtes)', 'À rappeler', "ouvrirDemandes('','nouveau')", '#ef9a9a') +
        action('🤝', accNouv.length, 'Demandes d’accompagnement', 'Visite, plan d’affaires, financement', "ouvrirDemandes('accompagnement','')", '#81c784') +
        action('💤', relance.length, 'Apprenants à relancer', 'Accès actif, formation pas commencée', 'ouvrirRelances()', '#ffb74d') +
        action('⚠️', doublons, 'Doublons possibles', 'Même téléphone, même formation', "ouvrirDemandes('enligne','')", '#ce93d8') +
      '</div>' +

      '<div class="cs-sec">📈 En bref</div>' +
      '<div class="cs-kpis">' +
        carte('💰', 'Revenus validés ce mois', n(revMois) + ' F', 'inscriptions en ligne activées', 'var(--or)') +
        carte('📥', 'Inscriptions en ligne (30 j)', n(insc30), '', '#64b5f6') +
        carte('🟢', 'Apprenants actifs (30 j)', n(Object.keys(actifs30).length), 'ont travaillé un module', '#81c784') +
        carte('🏅', 'Certificats ce mois', n(certMois), '', '#ffd54f') +
      '</div>' +
      '<div style="text-align:right;margin:-4px 0 6px"><a href="#" onclick="goto(\'page-adm-stats\');return false" style="color:var(--or);font-size:13px;font-weight:700;text-decoration:none">Toutes les statistiques →</a></div>' +

      '<div class="cs-grid2">' +
        '<div class="cs-box"><div class="cs-box-t">Dernières demandes</div>' +
          (dern.length ? dern.map(function (i) {
            return '<div class="ca-dem" onclick="ouvrirDemandes(\'' + e(i.type_inscription || '') + '\',\'\')"><div><b>' + e((i.prenom || '') + ' ' + (i.nom || '')) + '</b><br><small>' + e(typeL[i.type_inscription] || i.type_inscription || '') + ' · ' + e(i.filiere || '') + '</small></div><div class="ca-dem-r"><small>' + e(statL[i.statut] || i.statut || '') + '</small><br><small>' + (i.created_at ? new Date(i.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '') + '</small></div></div>';
          }).join('') : '<div class="cs-vide">Aucune demande.</div>') +
          '<div style="margin-top:10px"><a href="#" onclick="goto(\'page-adm-inscriptions\');return false" style="color:var(--or);font-size:13px;font-weight:700;text-decoration:none">Toutes les demandes →</a></div></div>' +
        '<div class="cs-box"><div class="cs-box-t">Actions rapides</div><div class="ca-rapides">' +
          '<button onclick="ouvrirNouvelApprenant()">➕ Nouvel apprenant en ligne</button>' +
          '<button onclick="goto(\'page-adm-certificats\')">🏅 Certificats</button>' +
          '<button onclick="goto(\'page-adm-galerie\')">🖼️ Ajouter une photo ou une vidéo</button>' +
          '<button onclick="goto(\'page-adm-docs\')">📚 Ajouter un document</button>' +
          '<button onclick="ouvrirOutil(\'infos.html#admin\')">📢 Publier une actualité ↗</button>' +
          '<button onclick="goto(\'page-adm-rapport\')">📋 Rapport de la semaine</button>' +
          '<button onclick="window.open(\'formations-en-ligne.html\',\'_blank\',\'noopener\')">🎓 Voir le catalogue ↗</button>' +
          '<button onclick="window.open(\'https://analytics.google.com/analytics/web/#/p566564495/realtime/overview\',\'_blank\',\'noopener\')">🟢 Visiteurs en ce moment ↗</button>' +
        '</div></div>' +
      '</div>';
  }

  var CSS_ACC = '.ca-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:18px}.ca-title{font-family:"Playfair Display",serif;font-size:26px;font-weight:700;color:var(--w)}.ca-sub{font-size:13px;color:var(--w3);margin-top:3px}' +
    '.ca-acts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}' +
    '.ca-act{position:relative;text-align:left;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-left:4px solid var(--c);border-radius:14px;padding:16px 16px 14px 18px;cursor:pointer;font-family:inherit;color:var(--w);display:grid;grid-template-columns:auto 1fr;grid-template-areas:"i n" "t t" "a a";gap:2px 10px;transition:transform .15s,background .15s}' +
    '.ca-act:hover{transform:translateY(-2px);background:rgba(255,255,255,.08)}.ca-ico{grid-area:i;font-size:22px}.ca-n{grid-area:n;font-size:26px;font-weight:800;color:var(--c);line-height:1}.ca-t{grid-area:t;font-size:13.5px;font-weight:700;margin-top:6px}.ca-a{grid-area:a;font-size:11.5px;color:var(--w3)}' +
    '.ca-ok{opacity:.55;border-left-color:rgba(129,199,132,.6)}.ca-ok .ca-n{color:#81c784}' +
    '.ca-dem{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.06);cursor:pointer;font-size:13px;color:var(--w2)}.ca-dem small{color:var(--w3);font-size:11.5px}.ca-dem-r{text-align:right;flex-shrink:0}' +
    '.ca-rapides{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ca-rapides button{text-align:left;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:11px 12px;font:600 12.5px inherit;font-family:inherit;color:var(--w2);cursor:pointer}.ca-rapides button:hover{border-color:var(--or);color:var(--w)}' +
    '@media (max-width:900px){.ca-acts{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:520px){.ca-rapides{grid-template-columns:1fr}}';

  // Inscriptions en ligne jamais payées : annulées automatiquement après DELAI_EXPIRATION jours
  // (statut « Annulé », avec la mention dans la note). La personne peut se réinscrire quand elle veut.
  var DELAI_EXPIRATION = 7;
  async function expirerInscriptions(d) {
    var limite = Date.now() - DELAI_EXPIRATION * 86400000;
    var vieilles = d.insc.filter(function (i) { return estEnLigne(i) && (i.statut === 'nouveau' || i.statut === 'en_attente') && new Date(i.created_at).getTime() < limite; });
    var faites = 0;
    for (var k = 0; k < vieilles.length; k++) {
      var i = vieilles[k];
      var note = ((i.note_admin || '') + ' · Expirée automatiquement le ' + new Date().toLocaleDateString('fr-FR') + ' : paiement non reçu sous ' + DELAI_EXPIRATION + ' jours').replace(/^ · /, '');
      try {
        var r = await adminTable('inscriptions').update({ statut: 'annule', note_admin: note }).eq('id', i.id);
        if (r && r.error) throw r.error;
        i.statut = 'annule'; i.note_admin = note; faites++;
      } catch (_) {
        try { var r2 = await adminTable('inscriptions').update({ statut: 'annule' }).eq('id', i.id); if (!(r2 && r2.error)) { i.statut = 'annule'; faites++; } } catch (__) {}
      }
    }
    if (faites && typeof toast === 'function') toast('🧹 ' + faites + ' inscription' + (faites > 1 ? 's' : '') + ' en ligne non payée' + (faites > 1 ? 's' : '') + ' depuis plus de ' + DELAI_EXPIRATION + ' jours : annulée' + (faites > 1 ? 's' : '') + ' automatiquement.', 6000);
    return faites;
  }
  window.expirerInscriptionsEnLigne = async function () { if (!_cache) _cache = await charger(); return expirerInscriptions(_cache); };

  window.loadAdmAccueil = async function (forcer) {
    if (typeof setTitle === 'function') setTitle('Centre de contrôle', 'Administration EPPRIDAD');
    if (typeof showPage === 'function') showPage('page-dashboard');
    var el = document.getElementById('page-dashboard'); if (!el) return;
    if (!document.getElementById('cs-css')) { var s1 = document.createElement('style'); s1.id = 'cs-css'; s1.textContent = CSS; document.head.appendChild(s1); }
    if (!document.getElementById('ca-css')) { var s2 = document.createElement('style'); s2.id = 'ca-css'; s2.textContent = CSS_ACC; document.head.appendChild(s2); }
    if (_cache && !forcer) { rendreAccueil(); return; }
    el.innerHTML = '<div style="text-align:center;padding:50px;color:var(--w3)">⏳ Chargement du centre de contrôle…</div>';
    try { _cache = await charger(); await expirerInscriptions(_cache); rendreAccueil(); }
    catch (err) { el.innerHTML = '<div style="padding:30px;color:#ffab91">Le tableau de bord n’a pas pu être chargé : ' + e(err && err.message) + ' <a href="#" onclick="loadAdmAccueil(true);return false" style="color:var(--or)">Réessayer</a></div>'; }
  };
})();
