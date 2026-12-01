// ============================================================
//  EPPRIDAD — Supabase Client v4 + EmailJS Integration
// ============================================================

// Constantes depuis config.js (source unique de vérité)
var SUPABASE_URL      = window.CFG ? window.CFG.SUPABASE_URL      : 'https://iethhoddmztmjdhhmgsb.supabase.co';
var SUPABASE_ANON_KEY = window.CFG ? window.CFG.SUPABASE_ANON_KEY : 'sb_publishable_PnJERdL-4gumDe-wHQNLfg_HborRshv';

// EmailJS Configuration
var EMAILJS_PUBLIC_KEY  = window.CFG ? window.CFG.EMAILJS.PUBLIC_KEY  : 'S_LQPUgqU6988zXny';
var EMAILJS_SERVICE_ID  = window.CFG ? window.CFG.EMAILJS.SERVICE_ID  : 'service_5sapdz7';
var EMAILJS_TEMPLATE_ID = window.CFG ? window.CFG.EMAILJS.TEMPLATE_ID : 'template_6iuy2mm';

function initEmailJS() {
  if (typeof emailjs !== 'undefined') {
    emailjs.init(EMAILJS_PUBLIC_KEY);
    return true;
  }
  return false;
}
// Retry EmailJS init avec backoff si le script n'est pas encore chargé
(function retryInit(attempts){
  if(!initEmailJS() && attempts > 0){
    setTimeout(()=>retryInit(attempts-1), 300);
  }
})(10);

async function sendEmailJS(to_email, to_name, subject, message_body, extra_params = {}) {
  if (typeof emailjs === 'undefined') { console.warn('EmailJS non chargé'); return false; }
  try {
    initEmailJS();
    const params = { to_email, to_name: to_name||'Apprenant', subject, message: message_body, from_name:'EPPRIDAD', reply_to:'contact@eppridad.edu.ne', ...extra_params };
    await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, params);
    return true;
  } catch(err) { console.warn('EmailJS:', err); return false; }
}

async function emailAccesAccorde(to_email, to_name, matricule, formation_titre, mot_de_passe, date_fin) {
  if(!to_email) return false;
  const expiry = date_fin
    ? `Votre accès est valable jusqu'au ${new Date(date_fin).toLocaleDateString('fr-FR', {day:'numeric',month:'long',year:'numeric'})}.`
    : 'Votre accès est illimité — apprenez à votre rythme.';
  const prenom = to_name.split(' ')[0];
  return sendEmailJS(to_email, to_name,
    `🎓 Votre accès EPPRIDAD est activé — ${formation_titre}`,
    `Bonjour ${prenom},\n\n` +
    `Félicitations ! Votre accès à la formation EPPRIDAD est maintenant ouvert.\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `📚 FORMATION : ${formation_titre}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `🔑 VOS IDENTIFIANTS DE CONNEXION\n` +
    `   Identifiant : ${matricule}\n` +
    `   Mot de passe : ${mot_de_passe}\n\n` +
    `🔗 ACCÉDER À VOS COURS\n` +
    `   https://www.eppridad.com/espace-etudiant.html\n\n` +
    `${expiry}\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `EPPRIDAD — École Professionnelle de Pratiques et de Recherche\n` +
    `en Innovation pour le Développement Agricole et Durable\n` +
    `📞 +227 99 85 15 32 | ✉️ eppridad@gmail.com\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    { matricule, formation: formation_titre });
}

async function emailConfirmationInscription(to_email, to_name, reference, type_form, filiere) {
  if(!to_email) return false;
  const prenom = to_name.split(' ')[0];
  const typeLabel = {diplomante:'Formation diplômante', courte:'Formation courte', enligne:'Formation en ligne'}[type_form] || type_form;
  return sendEmailJS(to_email, to_name,
    `📋 Demande reçue — EPPRIDAD (Réf: ${reference})`,
    `Bonjour ${prenom},\n\n` +
    `Nous accusons réception de votre demande d'inscription à EPPRIDAD.\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `RÉCAPITULATIF DE VOTRE DEMANDE\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `Type         : ${typeLabel}\n` +
    `Formation    : ${filiere||'—'}\n` +
    `Référence    : ${reference}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `Notre équipe pédagogique examinera votre dossier et vous contactera sous 48 heures.\n\n` +
    `📞 Pour toute question urgente : +227 99 85 15 32\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `EPPRIDAD — École Professionnelle de Pratiques et de Recherche\n` +
    `en Innovation pour le Développement Agricole et Durable\n` +
    `📞 +227 99 85 15 32 | ✉️ eppridad@gmail.com\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
}

async function emailCorrectionExercice(to_email, to_name, statut, note_admin, formation_titre) {
  if(!to_email) return false;
  const prenom = to_name.split(' ')[0];
  const valide = statut === 'valide';
  return sendEmailJS(to_email, to_name,
    `${valide?'✅':'🔄'} Retour exercice — ${formation_titre} | EPPRIDAD`,
    `Bonjour ${prenom},\n\n` +
    `${valide
      ? 'Excellente nouvelle ! Votre exercice a été validé avec succès. Félicitations !'
      : 'Votre exercice a été examiné et vous est retourné pour quelques ajustements.'
    }\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `FORMATION : ${formation_titre}\n` +
    `RÉSULTAT  : ${valide ? '✅ VALIDÉ' : '🔄 À CORRIGER'}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `${note_admin ? `\n💬 COMMENTAIRE DU FORMATEUR\n"${note_admin}"\n` : ''}\n` +
    `🔗 Accédez à votre espace pour voir le détail :\n` +
    `   https://www.eppridad.com/espace-etudiant.html\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `EPPRIDAD — 📞 +227 99 85 15 32 | ✉️ eppridad@gmail.com\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
}

async function emailValidationPreInscription(to_email, to_name, reference, filiere) {
  if(!to_email) return false;
  const prenom = (to_name||'').split(' ')[0] || to_name;
  return sendEmailJS(to_email, to_name,
    `✅ Pré-inscription reçue — EPPRIDAD (Réf: ${reference})`,
    `Bonjour ${prenom},\n\n` +
    `Nous avons bien reçu votre pré-inscription à EPPRIDAD et nous vous en remercions.\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `VOTRE DOSSIER\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `Référence    : ${reference}\n` +
    `Formation    : ${filiere||'—'}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `PROCHAINES ÉTAPES\n\n` +
    `Pour finaliser votre inscription, veuillez nous faire parvenir les éléments suivants :\n\n` +
    `📄 DOCUMENTS REQUIS\n` +
    `   • Acte de naissance\n` +
    `   • Certificat de nationalité\n` +
    `   • Dernier diplôme obtenu (si applicable)\n\n` +
    `💳 FRAIS D'INSCRIPTION\n` +
    `   Montant : 25 000 FCFA (non remboursables)\n\n` +
    `Vous pouvez nous transmettre vos documents scannés et votre justificatif de paiement\n` +
    `par email à : eppridad@gmail.com\n\n` +
    `Ou les déposer directement dans nos locaux :\n` +
    `📍 EPPRIDAD — Niamey, Niger\n` +
    `📞 +227 99 85 15 32\n\n` +
    `Dès réception de votre dossier complet, nous vous confirmerons votre inscription définitive.\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `EPPRIDAD — École Polytechnique Privée d'Agriculture,\n` +
    `Développement Rural, Irrigation, Développement\n` +
    `Agropastoral et Diversification\n` +
    `📞 +227 99 85 15 32 | ✉️ eppridad@gmail.com\n` +
    `🌐 www.eppridad.com\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
}

// ── CLIENT SUPABASE ──
var sb = {
  async query(table, options = {}) {
    const { method='GET', body, select='*', filters=[], order, limit } = options;
    // Sécurité (lot 2) : quand la Direction est connectée, ses lectures et modifications de ces tables
    // passent par les fonctions serveur qui vérifient sa session (voir js/eppridad-app.js, window.EPPR_ADMIN).
    if (window.EPPR_ADMIN && window.EPPR_ADMIN.gere(table, method)) {
      return method === 'GET' ? window.EPPR_ADMIN.lire(table, { select, filters, order, limit })
                              : window.EPPR_ADMIN.modifier(table, filters, body);
    }
    // Sécurité (lot 3B) : créations, modifications et suppressions des contenus par la Direction.
    if (window.EPPR_ADMIN && window.EPPR_ADMIN.ecrit && window.EPPR_ADMIN.ecrit(table, method)) {
      await window.EPPR_ADMIN.ecrire(table, method, filters, body);
      return null;
    }
    let url = `${SUPABASE_URL}/rest/v1/${table}`;
    const params = new URLSearchParams();
    // select uniquement pour les GET (PATCH/DELETE n'ont pas besoin de select)
    if (select && method === 'GET') params.set('select', select);
    if (order)  params.set('order', order);
    if (limit && method === 'GET')  params.set('limit', String(limit));
    filters.forEach(f => params.set(f.col, f.val));
    if ([...params].length) url += '?' + params.toString();
    const headers = {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    };
    if (method === 'POST')   headers['Prefer'] = 'return=minimal';
    if (method === 'PATCH')  headers['Prefer'] = 'return=minimal';
    if (method === 'DELETE') headers['Prefer'] = 'return=minimal';
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) {
      let errMsg = `Erreur ${res.status}`;
      try { const e = await res.json(); errMsg = e.message || e.error || errMsg; } catch(x) {}
      throw new Error(errMsg);
    }
    if (method === 'GET') return res.json();
    return null;
  },
  async select(table, opts={})  { return this.query(table, {method:'GET', ...opts}); },
  async insert(table, data)     { return this.query(table, {method:'POST', body:data}); },
  async update(table, data, f)  { return this.query(table, {method:'PATCH', body:data, filters:[f]}); },
  async del(table, f)           { return this.query(table, {method:'DELETE', filters:[f]}); },
  async upsert(table, data, conflict) {
    const url = `${SUPABASE_URL}/rest/v1/${table}${conflict?'?on_conflict='+conflict:''}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json', 'Prefer': 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      let errMsg = `Upsert ${res.status}`;
      try { const e = await res.json(); errMsg = e.message || errMsg; } catch(x) {}
      throw new Error(errMsg);
    }
    return null;
  },
};

async function sbUpload(bucket, path, file) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
    method: 'POST',
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': file.type },
    body: file,
  });
  if (!res.ok) throw new Error('Upload échoué — vérifiez que le bucket "media" existe dans Supabase Storage');
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

function showSuccess(msg) { _toast(msg,'#1a6644','✅'); }
function showError(msg)   { _toast(msg,'#7a1a1a','❌'); }
function showToast(msg,color){ _toast(msg, color||'#1a5d1a', 'ℹ️'); }
function _toast(msg,bg,icon) {
  const t=document.createElement('div');
  t.style.cssText=`position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:${bg};color:white;padding:14px 22px;border-radius:12px;font-family:inherit;font-size:14px;font-weight:600;z-index:999999;box-shadow:0 8px 30px rgba(0,0,0,.4);max-width:90vw;text-align:center`;
  t.textContent=`${icon} ${msg}`;
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),4000);
}

// ── HASH SÉCURISÉ — SHA-256 via Web Crypto API ───────────────
async function sha256Async(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

// simpleHash conservé UNIQUEMENT pour compatibilité avec espace-etudiant.js (lecture seule)
function simpleHash(s){let h=0;for(let i=0;i<s.length;i++){h=Math.imul(31,h)+s.charCodeAt(i)|0}return h.toString(36);}

// Vérifie un mot de passe contre un hash stocké — supporte SHA-256 (64 chars) et simpleHash legacy
async function verifyPassword(plainText, storedHash) {
  if(!storedHash || !plainText) return false;
  if(storedHash.length === 64) {
    const computed = await sha256Async(plainText);
    return computed === storedHash;
  }
  return simpleHash(plainText) === storedHash;
}

var ADMIN_DEFAULT_HASH = window.CFG ? window.CFG.ADMIN_HASH : null;
function getAdminHash(){return localStorage.getItem('eppr_admin_hash_v2')||ADMIN_DEFAULT_HASH;}
var SESSION_KEY = window.CFG ? window.CFG.SESSION_KEY : 'eppr_session_v30';
function getSession(){try{const v=localStorage.getItem(SESSION_KEY);return v?JSON.parse(v):null;}catch(e){return null;}}
function setSession(u){try{localStorage.setItem(SESSION_KEY,JSON.stringify(u));}catch(e){}}
function clearSession(){try{localStorage.removeItem(SESSION_KEY);}catch(e){}}

// ── RATE LIMITING — protection brute-force ──────────────────
var _loginAttempts = {};
function checkRateLimit(matricule) {
  var key = (matricule||'').toUpperCase();
  var now = Date.now();
  var WINDOW_MS = 15 * 60 * 1000;
  var MAX_ATTEMPTS = 5;
  if (!_loginAttempts[key]) _loginAttempts[key] = { count: 0, first: now };
  var rec = _loginAttempts[key];
  if (now - rec.first > WINDOW_MS) {
    _loginAttempts[key] = { count: 0, first: now };
    rec = _loginAttempts[key];
  }
  rec.count++;
  if (rec.count > MAX_ATTEMPTS) {
    var waitMin = Math.ceil((WINDOW_MS - (now - rec.first)) / 60000);
    throw new Error('Trop de tentatives de connexion. Réessayez dans ' + waitMin + ' minute(s) ou contactez EPPRIDAD au +227 99 85 15 32.');
  }
}
function resetRateLimit(matricule){
  var key = (matricule||'').toUpperCase();
  delete _loginAttempts[key];
}

async function sbLogin(matricule, password) {
  checkRateLimit(matricule);

  // ── NOUVELLE VERSION SÉCURISÉE (passe par l'Edge Function) ──
  // Le mot de passe / hash ne transite plus jamais en clair entre
  // le navigateur et la table portail_comptes : c'est la fonction
  // login-securise, côté serveur, qui fait toute la vérification.
  const res = await fetch(`${SUPABASE_URL}/functions/v1/login-securise`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur de connexion.');
  resetRateLimit(matricule);
  return data;
}

async function sbRegister(matricule, password) {
  // ── NOUVELLE VERSION SÉCURISÉE (passe par l'Edge Function) ──
  const res = await fetch(`${SUPABASE_URL}/functions/v1/inscription-securisee`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erreur lors de l'inscription.");
  return data;
}

async function sbChangePassword(matricule, oldPwd, newPwd) {
  // ── NOUVELLE VERSION SÉCURISÉE (passe par l'Edge Function) ──
  const res = await fetch(`${SUPABASE_URL}/functions/v1/changer-mot-de-passe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matricule, oldPassword: oldPwd, newPassword: newPwd })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur lors du changement de mot de passe.');
  return data;
}

// initEmailJS appelé via retryInit ci-dessus
