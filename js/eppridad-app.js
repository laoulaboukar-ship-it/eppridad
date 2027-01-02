
// ════════════════════════════════════════════════════════════
//  EPPRIDAD PORTAIL V30 — Orchestrateur principal
//  Fusion V27 (admin) + V28-autre (UX e-learning) + V30 (améliorations)
// ════════════════════════════════════════════════════════════

// ── CONFIG V30 (noms distincts pour éviter les conflits avec espace-etudiant.js) ──
// SUPA_URL/SUPA_KEY distincts de SUPABASE_URL/SUPABASE_ANON_KEY dans supabase.js
var SUPA_URL  = window.CFG ? window.CFG.SUPABASE_URL : 'https://iethhoddmztmjdhhmgsb.supabase.co';
var SUPA_KEY  = window.CFG ? window.CFG.SUPABASE_ANON_KEY : 'sb_publishable_PnJERdL-4gumDe-wHQNLfg_HborRshv';
// WA_NUM_V30 pour éviter le conflit avec WA_NUM_V30 dans espace-etudiant.js
var WA_NUM_V30 = window.CFG ? window.CFG.WA_NUM : '22799851532';
var PORTAIL   = window.CFG ? window.CFG.PORTAIL : 'https://www.eppridad.com/espace-etudiant.html';
var SITE      = window.CFG ? window.CFG.SITE : 'https://www.eppridad.com';
// SESSION_K distinct de SESSION_KEY dans supabase.js
var SESSION_K = window.CFG ? window.CFG.SESSION_KEY : 'eppr_session_v30';

// ── ÉTAT GLOBAL ───────────────────────────────────────────────
var _db   = null;
var _s = null; // session courante
var _cours = { formationId:null, modules:[], moduleIdx:0, onglet:'cours', quizRep:{}, quizDone:false };
var _adminData = { comptes:[], inscriptions:[], formations:[], commandes:[] };

// ── SUPABASE CLIENT (SDK officiel v2) ────────────────────────
// ── Helper Supabase SDK v2 — compatible avec Promise + fallback ──
async function sdb(queryFn, fallback){
  try{
    const result = await queryFn;
    return result?.data ?? fallback;
  }catch(e){
    console.warn('[EPPRIDAD] Query error:', e?.message);
    return fallback;
  }
}

function getDBv30(){
  if(!_db){
    _db = supabase.createClient(SUPA_URL, SUPA_KEY);
    // Sécurité (lot 3C) : les données des apprenants ne se lisent plus directement dans les tables.
    // La Direction passe par admin_lire / admin_ecrire, l'apprenant par apprenant_lire / apprenant_ecrire.
    const fromDirect = _db.from.bind(_db);
    _db.from = function(table){ return routerTable(table) || fromDirect(table); };
  }
  return _db;
}

// ── PASSERELLE ADMIN SÉCURISÉE ──────────────────────────────
// Toute action admin sensible sur portail_comptes passe par ici.
// _adminPwd est gardé en mémoire JS (jamais en localStorage),
// saisi une fois à la connexion admin, effacé à la déconnexion.
var _adminPwd = null;
async function adminApi(action, extra){
  if(!_s || _s.role!=='admin' || !_adminPwd){
    throw new Error('Session admin expirée. Reconnectez-vous.');
  }
  const res = await fetch(`${SUPABASE_URL}/functions/v1/passerelle-admin`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ adminMatricule:_s.matricule, adminPassword:_adminPwd, action, ...extra })
  });
  const data = await res.json();
  if(!res.ok) throw new Error(data.error || 'Erreur serveur.');
  return data;
}

// ── UTILS ────────────────────────────────────────────────────
function toast(msg, ms){ const t=document.getElementById('toast'); t.textContent=msg; t.style.opacity='1'; clearTimeout(t._tid); t._tid=setTimeout(()=>t.style.opacity='0', ms||3200); }
function hideLoading(){ const el=document.getElementById('loading-screen'); el.classList.add('fade'); setTimeout(()=>el.style.display='none',500); }
function showPage(id){ document.querySelectorAll('.content-area').forEach(p=>p.classList.remove('active')); const el=document.getElementById(id); if(el) el.classList.add('active'); }
function setTitle(t,s){ document.getElementById('tb-title').textContent=t; if(s) document.getElementById('tb-sub').textContent=s; }
function fmt(n){ return (n||0).toLocaleString('fr-FR'); }
function fmtD(d){ return d?new Date(d).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'—'; }
function escH(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/`/g,'&#96;').replace(/\$/g,'&#36;'); }
// normaliserTel — BUG FIX (août 2026) : normalise un numéro de téléphone pour wa.me/
// Retire espaces/tirets/parenthèses, gère +227 / 00227 / 227 déjà présents,
// et préfixe 227 (Niger) pour un numéro local à 8 chiffres. Fallback sur WA_NUM_V30 si vide.
function normaliserTel(tel){
  if(!tel) return WA_NUM_V30; // fallback sur numéro admin
  let t = String(tel).replace(/[\s\-\.\(\)]/g, '');
  if(t.startsWith('+')) return t.replace('+','');
  if(t.startsWith('00')) return t.slice(2);
  if(t.startsWith('227')) return t;
  if(t.length <= 8) return '227' + t; // numéro local nigérien
  return t;
}
// extraireOrdreFormation — lit le numéro d'ordre de la formation choisie à l'inscription.
// Cette info peut se trouver dans DEUX champs différents selon le formulaire d'origine :
// - inscriptions.resume (anciens formulaires / autres sources)
// - inscriptions.note_admin (formulaire actuel de formations-en-ligne.html)
// On vérifie les deux pour ne jamais rater l'info selon la provenance de l'inscription.
function extraireOrdreFormation(resume, noteAdmin){
  const texte = String(resume||'') + ' ' + String(noteAdmin||'');
  const m = texte.match(/id\s*formation\s*:?\s*(\d+)/i);
  return m ? m[1] : '';
}
function genererMotDePasseAleatoire(){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
  let pwd=''; for(let i=0;i<9;i++) pwd+=chars[Math.floor(Math.random()*chars.length)];
  return pwd;
}
// safeStr — échappe une chaîne pour insertion sûre dans un attribut onclick='...'
// Utilisée par espace-etudiant.js (legacy) — neutralise apostrophes, guillemets, retours ligne
function safeStr(s){
  // Sert à placer un texte DANS une chaîne JavaScript d'un attribut HTML (onclick="f('...')").
  // Le navigateur décode d'abord les entités HTML de l'attribut, puis exécute le JavaScript : & < > doivent donc être neutralisés EN PREMIER
  // (sinon « &#39; » redevient une apostrophe et permet d'injecter du code).
  return String(s==null?'':s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\\/g,'\\\\')
    .replace(/'/g,"\\'")
    .replace(/"/g,'&quot;')
    .replace(/`/g,"' + String.fromCharCode(96) + '")
    .replace(/\$\{/g,"' + String.fromCharCode(36,123) + '")
    .replace(/\n/g,' ')
    .replace(/\r/g,'');
}
function waLink(msg){ return `https://wa.me/${WA_NUM_V30}?text=${encodeURIComponent(msg)}`; }
function spawnConfettis(){ const colors=['#C9A84C','#16503f','#fff','#e4c06a']; for(let i=0;i<24;i++){ const el=document.createElement('div'); el.className='confetti'; el.style.cssText=`left:${Math.random()*100}vw;top:${40+Math.random()*20}vh;background:${colors[Math.floor(Math.random()*colors.length)]};transform:rotate(${Math.random()*360}deg);animation-delay:${Math.random()*.5}s;animation-duration:${.7+Math.random()*.6}s`; document.body.appendChild(el); setTimeout(()=>el.remove(),1600); } }

// ── SESSION ───────────────────────────────────────────────────
function saveSession(s){ localStorage.setItem(SESSION_K, JSON.stringify(s)); }
function loadSession(){ try{ return JSON.parse(localStorage.getItem(SESSION_K)||'null'); }catch(e){ return null; } }


// ── AUTH ─────────────────────────────────────────────────────
function switchTab(t){
  document.getElementById('form-cnx').style.display = t==='cnx'?'block':'none';
  document.getElementById('form-ins').style.display = t==='ins'?'block':'none';
  document.getElementById('tab-cnx').classList.toggle('active', t==='cnx');
  document.getElementById('tab-ins').classList.toggle('active', t==='ins');
}

async function doLogin(){
  const mat = (document.getElementById('inp-mat').value||'').trim().toUpperCase();
  const mdp  = document.getElementById('inp-mdp').value;
  const err  = document.getElementById('err-cnx');
  err.textContent = '';
  if(!mat||!mdp){ err.textContent='Remplissez tous les champs.'; return; }
  const btn = document.getElementById('btn-login');
  btn.disabled=true; btn.textContent='⏳ Connexion...';
  try{
    // ── Connexion sécurisée via Edge Function (le mot de passe/hash
    // ne transite plus jamais en clair entre le navigateur et la base) ──
    const res = await fetch(`${SUPABASE_URL}/functions/v1/login-securise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: mat, password: mdp })
    });
    const data = await res.json();
    if(!res.ok){
      err.textContent = data.error || 'Erreur de connexion.';
      btn.disabled=false; btn.innerHTML='🔐 Se connecter';
      // Afficher bouton mot de passe oublié après échec
      const idVal = document.getElementById('loginId')?.value?.trim()?.toUpperCase()||'';
      const waMsg = idVal
        ? `Bonjour EPPRIDAD, j'ai oublié mon mot de passe.%0AMon matricule : ${idVal}%0AMerci de m'aider à le réinitialiser.`
        : `Bonjour EPPRIDAD, j'ai oublié mon mot de passe. Merci de m'aider à le réinitialiser.`;
      let wpBtn = document.getElementById('wp-forgot-btn');
      if(!wpBtn){
        wpBtn = document.createElement('a');
        wpBtn.id = 'wp-forgot-btn';
        wpBtn.target = '_blank';
        wpBtn.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px;background:rgba(37,211,102,.12);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:12px;padding:11px 16px;font-size:13px;font-weight:700;text-decoration:none;font-family:inherit;transition:opacity .2s';
        wpBtn.innerHTML = '💬 Mot de passe oublié ? Contacter EPPRIDAD';
        err.parentNode.insertBefore(wpBtn, err.nextSibling);
      }
      wpBtn.href = `https://wa.me/${WA_NUM_V30}?text=${waMsg}`;
      wpBtn.style.display = 'flex';
      return;
    }
    if(data.session_token) localStorage.setItem('eppr_session_token_v30', data.session_token);
    _s = { matricule:data.matricule, nom:data.nom_complet||data.matricule, role:data.role||'etudiant', email:data.email||null };
    // Garde le mot de passe admin en mémoire (jamais stocké) pour la passerelle admin
    if(_s.role === 'admin'){ _adminPwd = mdp; _adminTok = null; }
    saveSession(_s);
    window._sessionUser = _s;
    afterLogin();
  }catch(e){
    err.textContent = 'Erreur de connexion. Réessayez ou contactez EPPRIDAD.';
    console.error('[V30] doLogin:', e);
    btn.disabled=false; btn.innerHTML='🔐 Se connecter';
  }
}

async function doInscription(){
  const mat  = (document.getElementById('ins-mat').value||'').trim().toUpperCase();
  const pwd  = document.getElementById('ins-pwd').value;
  const pwd2 = document.getElementById('ins-pwd2').value;
  const err  = document.getElementById('err-ins');
  const ok   = document.getElementById('ok-ins');
  err.textContent=''; ok.textContent='';
  if(!mat||!pwd||!pwd2){ err.textContent='Remplissez tous les champs.'; return; }
  if(pwd.length<6){ err.textContent='Mot de passe : minimum 6 caractères.'; return; }
  if(pwd!==pwd2){ err.textContent='Les mots de passe ne correspondent pas.'; return; }
  const btn = document.getElementById('btn-ins');
  btn.disabled=true; btn.textContent='⏳...';
  try{
    const res = await fetch(`${SUPABASE_URL}/functions/v1/activation-compte`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: mat, password: pwd })
    });
    const data = await res.json();
    if(!res.ok){ err.textContent = data.error || 'Erreur. Contactez EPPRIDAD au +227 99 85 15 32.'; btn.disabled=false; btn.textContent='✅ Créer mon compte'; return; }
    ok.textContent='✅ Compte activé ! Vous pouvez maintenant vous connecter.';
    setTimeout(()=>switchTab('cnx'), 2000);
  }catch(e){
    err.textContent='Erreur. Contactez EPPRIDAD au +227 99 85 15 32.';
  }
  btn.disabled=false; btn.textContent='✅ Créer mon compte';
}

// ── SESSION UNIQUE — sécurité anti-partage de code ────────────
// Le jeton est désormais fabriqué uniquement côté serveur (login-securise),
// avec une source aléatoire sécurisée. Cette ancienne fonction n'était plus
// utilisée nulle part ici (le site l'a toujours reçu de la fonction serveur) ;
// retirée pour ne pas laisser une fabrication de jeton devinable dans le code.

var _sessionCheckInterval = null;
function startSessionWatch(){
  if(_sessionCheckInterval) clearInterval(_sessionCheckInterval);
  _sessionCheckInterval = setInterval(async function(){
    if(!_s || _s.role==='admin') return;
    try{
      const localToken = localStorage.getItem('eppr_session_token_v30');
      if(!localToken) return;
      // Le site envoie désormais SON PROPRE jeton pour vérification ; le serveur
      // ne le renvoie plus jamais (avant, il suffisait de connaître un matricule
      // pour récupérer le jeton valide de n'importe quel apprenant).
      const res = await fetch(`${SUPABASE_URL}/functions/v1/verifier-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matricule: _s.matricule, token: localToken })
      });
      const data = await res.json();
      if(!data || !data.ok) return;
      if(data.statut==='suspendu' || data.statut==='supprime'){
        forceLogout('Votre compte a été suspendu. Contactez EPPRIDAD.');
        return;
      }
      if(data.expiry_date && new Date(data.expiry_date)<new Date()){
        forceLogout('Votre accès a expiré. Contactez EPPRIDAD pour le renouveler.');
        return;
      }
      if(data.session_valide === false){
        forceLogout('⚠️ Votre session a été ouverte sur un autre appareil. Par sécurité, vous avez été déconnecté.');
      }
    }catch(e){ /* silencieux */ }
  }, 3 * 60 * 1000);
}

function stopSessionWatch(){
  if(_sessionCheckInterval){ clearInterval(_sessionCheckInterval); _sessionCheckInterval=null; }
}

// Affiche l'écran de connexion après une déconnexion.
// Quand la page s'ouvre avec une session déjà enregistrée, le script de démarrage de
// espace-etudiant.html masque l'écran de connexion par un style « en direct »
// (style="display:none"). Ce style l'emporte sur la classe .active : la déconnexion
// laissait alors un écran vide, jusqu'à l'actualisation de la page. On l'enlève ici.
function afficherEcranConnexion(){
  document.getElementById('app')?.classList.remove('active');
  const auth = document.getElementById('page-auth');
  if(auth){ auth.style.display=''; auth.classList.add('active'); }
  // Petits compteurs posés à la racine de la page : invisibles d'habitude, mais le
  // tableau de bord les allume (c'était le « 2 » resté affiché seul à l'écran).
  ['bnavInscBadge','bnavBadge','pendingBadge','cmdBadge'].forEach(id=>{
    const b = document.getElementById(id);
    if(b) b.style.display='none';
  });
}

function forceLogout(msg){
  stopSessionWatch();
  clearSession();
  localStorage.removeItem('eppr_session_token_v30');
  _s=null; _db=null; _adminPwd=null; _adminTok=null;
  setTimeout(()=>{
    afficherEcranConnexion();
    const errEl = document.getElementById('err-cnx');
    if(errEl) errEl.textContent = msg;
    if(document.getElementById('inp-mat')) document.getElementById('inp-mat').value='';
    if(document.getElementById('inp-mdp')) document.getElementById('inp-mdp').value='';
    alert(msg);
  }, 100);
}

function afterLogin(){
  document.getElementById('page-auth').classList.remove('active');
  document.getElementById('app').classList.add('active');
  window._sessionUser = _s;
  if(typeof setSession==='function') setSession(_s);
  buildSidebar();
  loadDashboard();
  hideLoading();
  if(_s && _s.role !== 'admin') startSessionWatch();
}

function doLogout(){
  stopSessionWatch();
  clearSession();
  localStorage.removeItem('eppr_session_token_v30');
  _s=null; _db=null; _adminPwd=null; _adminTok=null;
  afficherEcranConnexion();
  document.getElementById('inp-mat').value='';
  document.getElementById('inp-mdp').value='';
  document.getElementById('err-cnx').textContent='';
}

// ── SIDEBAR & NAVIGATION ─────────────────────────────────────
var NAV_ETUD = [
  {id:'dashboard',ico:'🏠',label:'Tableau de bord'},
  {id:'notes',ico:'📊',label:'Mes notes'},
  {id:'scolarite',ico:'💳',label:'Scolarité'},
  {id:'docs',ico:'📚',label:'Documents'},
  {id:'formations',ico:'🎓',label:'Mes formations'},
];
var NAV_ENL = [
  {id:'dashboard',ico:'🏠',label:'Tableau de bord',court:'Accueil'},
  {id:'formations',ico:'🎓',label:'Mes formations',court:'Formations'},
  {id:'docs',ico:'📚',label:'Documents'},
];
var NAV_ADM = [
  {sec:'Pilotage'},
  {id:'dashboard',              ico:'🏠', label:'Accueil',                  court:'Accueil', mobile:1},
  {id:'page-adm-stats',         ico:'📈', label:'Statistiques & revenus',   court:'Stats',   mobile:5},
  {id:'page-adm-rapport',       ico:'📋', label:'Rapport hebdomadaire'},
  {sec:'Gestion'},
  {id:'page-adm-inscriptions',  ico:'📥', label:'Demandes & inscriptions',  court:'Demandes', badge:'inscBadge', mobile:2},
  {id:'page-adm-enligne',       ico:'🌐', label:'Apprenants en ligne',      court:'En ligne', badge:'enligneBadge', mobile:3},
  {id:'page-adm-exercices',     ico:'📝', label:'Exercices à corriger',     court:'Exercices', badge:'exercBadge', mobile:4},
  {id:'page-adm-certificats',   ico:'🏅', label:'Certificats'},
  {id:'page-adm-comptes',       ico:'🎓', label:'Étudiants diplômants'},
  {sec:'Contenu du site'},
  {id:'page-adm-formations',    ico:'💻', label:'Catalogue des formations'},
  {id:'page-adm-docs',          ico:'📚', label:'Bibliothèque'},
  {id:'page-adm-galerie',       ico:'🖼️', label:'Galerie & vidéos'},
  {id:'ext-infos',              ico:'📢', label:'Actualités du site ↗', href:'infos.html#admin'},
  // Outils de la Direction : ils s'ouvrent dans un NOUVEL onglet (chacun demande sa propre connexion) ; ce centre de contrôle reste ouvert.
  {sec:'Outils (nouvel onglet)'},
  {id:'ext-suivi-courtes',      ico:'📜', label:'Suivi formations courtes ↗', href:'suivi-courtes.html'},
  {id:'ext-admin-eleves',       ico:'🎓', label:'Espace élèves (administration) ↗', href:'admin-eleves.html'},
];

function buildSidebar(){
  if(!_s) return;
  const nav = _s.role==='admin' ? NAV_ADM : _s.role==='enligne' ? NAV_ENL : NAV_ETUD;
  const sbEl = document.getElementById('sb-nav');
  const prenom = (_s.nom||'').split(' ')[0]||'?';
  document.getElementById('sb-av').textContent = prenom[0].toUpperCase();
  document.getElementById('sb-name').textContent = _s.nom||_s.matricule;
  document.getElementById('sb-role').textContent = {admin:'Administrateur',enligne:'Apprenant en ligne',etudiant:'Étudiant diplômant'}[_s.role]||_s.role;
  sbEl.innerHTML = nav.map(n=> n.sec ? `<div class="sb-sec">${n.sec}</div>` : n.href ? `
    <div class="sb-item" id="nav-${n.id}" onclick="ouvrirOutil('${safeStr(n.href)}')">
      <span class="sb-item-ico">${n.ico}</span>
      <span>${n.label}</span>
    </div>` : `
    <div class="sb-item" id="nav-${n.id}" onclick="goto('${n.id}')">
      <span class="sb-item-ico">${n.ico}</span>
      <span>${n.label}</span>
      ${n.badge?`<span class="sb-badge" id="${n.badge}" style="display:none">0</span>`:''}
    </div>`).join('');
  // Mobile nav
  const mn = document.getElementById('mobile-nav');
  const navMob = nav.some(n=>n.mobile) ? nav.filter(n=>n.mobile).sort((a,b)=>a.mobile-b.mobile) : nav.filter(n=>!n.sec&&!n.href).slice(0,5);
  mn.innerHTML = `<div class="mnav-items">${navMob.map(n=>`
    <button class="mnav-item" id="mnav-${n.id}" onclick="goto('${n.id}')">
      <span class="mnav-icon">${n.ico}</span>
      <span class="mnav-label">${n.court||n.label.split(' ')[0]}</span>
    </button>`).join('')}</div>`;
}

// Ouvre un outil de la Direction (page séparée) dans un nouvel onglet, sans quitter le centre de contrôle.
function ouvrirOutil(url){ closeSB(); window.open(url, '_blank', 'noopener'); }

function goto(id){
  closeSB();
  // Mettre à jour sidebar actif
  document.querySelectorAll('.sb-item').forEach(el=>el.classList.remove('active'));
  const navEl = document.getElementById(`nav-${id}`);
  if(navEl) navEl.classList.add('active');
  document.querySelectorAll('.mnav-item').forEach(el=>el.classList.remove('active'));
  const mnavEl = document.getElementById(`mnav-${id}`);
  if(mnavEl) mnavEl.classList.add('active');

  // Router — appels différés pour compatibilité defer
  const pageMap = {
    'dashboard'              : () => loadDashboard(),
    'notes'                  : () => { if(typeof loadNotes==='function') loadNotes(); },
    'scolarite'              : () => { if(typeof loadScolarite==='function') loadScolarite(); },
    'docs'                   : () => { if(typeof loadDocs==='function') loadDocs(); },
    'formations'             : () => loadFormationsEnLigne(),
    'page-adm-enligne'       : () => loadAdmEnLigne(),
    'page-adm-inscriptions'  : () => loadAdmInscriptions(),
    'page-adm-comptes'       : () => loadAdmComptes(),
    'page-adm-formations'    : () => loadAdmFormations(),
    'page-adm-exercices'     : () => loadAdmExercices(),
    'page-adm-finances'      : () => goto('page-adm-stats'),   // ancienne page vide : les revenus sont dans Statistiques
    'page-adm-docs'          : () => loadAdmDocs(),
    'page-adm-galerie'       : () => loadAdmGalerie(),
    'page-adm-rapport'       : () => loadAdmRapport(),
    'page-adm-certificats'   : () => loadAdmCertificats(),
    'page-adm-stats'         : () => { if(typeof loadAdmStats==='function') loadAdmStats(); },
  };
  // Afficher la bonne page
  const pageId = id.startsWith('page-') ? id : `page-${id}`;
  showPage(['dashboard','notes','scolarite','docs','formations'].includes(id) ? `page-${id}` : id);
  // Créer la div si elle n'existe pas encore (pages dynamiques)
  if(id==='page-adm-certificats' && !document.getElementById('page-adm-certificats')){
    const d=document.createElement('div'); d.className='content-area'; d.id='page-adm-certificats';
    document.getElementById('main-content').appendChild(d);
  }
  if(pageMap[id]) pageMap[id]();
}

function toggleSB(){ document.getElementById('sidebar').classList.toggle('open'); document.getElementById('sb-overlay').style.display=document.getElementById('sidebar').classList.contains('open')?'block':'none'; }
function closeSB(){ document.getElementById('sidebar').classList.remove('open'); document.getElementById('sb-overlay').style.display='none'; }

// ── DASHBOARD ────────────────────────────────────────────────
async function loadDashboard(){
  // Sécurité (lot 2) : le mot de passe de la Direction n'est gardé qu'en mémoire. Après un rechargement
  // de la page, il faut se reconnecter : sinon les écrans protégés resteraient vides.
  if(_s && _s.role==='admin' && !_adminPwd){
    doLogout();
    const e = document.getElementById('err-cnx');
    if(e) e.textContent = 'Par sécurité, reconnectez-vous pour ouvrir le centre de contrôle.';
    return;
  }
  setTitle('Tableau de bord');
  if(_s.role==='admin') return loadAdmDashboard();
  if(_s.role==='enligne'){ showPage('page-dashboard'); return loadEnligneDashboard(); }
  loadEtudDashboard();
}

// ── TABLEAU DE BORD APPRENANT EN LIGNE : REPRISE ET PARCOURS (étape 11) ──────
// Lecture seule. Mêmes tables et mêmes filtres que le reste du portail. Aucune écriture.
function tdbStyle(){
  if(document.getElementById('tdb-style')) return;
  const st = document.createElement('style'); st.id = 'tdb-style';
  st.textContent = `
.tdb-salut{font-family:var(--font-disp);font-size:26px;font-weight:700;line-height:1.2;color:var(--w)}
.tdb-ou{font-size:14.5px;color:var(--w3);margin:6px 0 20px;line-height:1.5}
.tdb-reprise{border-radius:20px;padding:20px 18px 18px;background:linear-gradient(160deg,var(--v3) 0%,var(--v2) 70%);border:1px solid rgba(201,168,76,.45);box-shadow:0 14px 40px rgba(0,0,0,.45);max-width:640px}
.tdb-lbl{font-size:12.5px;color:var(--or3);font-weight:700}
.tdb-titre{font-family:var(--font-disp);font-size:20px;font-weight:700;line-height:1.25;margin:3px 0 14px;color:var(--w)}
.tdb-barre{height:9px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}
.tdb-barre i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--or),var(--or3));transform-origin:left;animation:tdbBarre .9s cubic-bezier(.2,.8,.2,1)}
@keyframes tdbBarre{from{transform:scaleX(0)}}
.tdb-barre-txt{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;color:var(--w2);margin-top:6px}
.tdb-suite{margin:16px 0 14px;padding:14px;border-radius:14px;background:rgba(0,0,0,.24)}
.tdb-suite small{display:block;font-size:12.5px;color:var(--w3)}
.tdb-suite strong{display:block;font-size:16px;line-height:1.35;margin-top:1px;color:var(--w)}
.tdb-suite em{display:block;font-style:normal;font-size:12.5px;color:var(--or3);margin-top:8px}
.tdb-btn{display:block;width:100%;text-align:center;font-family:var(--font-body);font-size:16px;font-weight:800;padding:15px;border-radius:14px;background:linear-gradient(180deg,var(--or3),var(--or));color:#1b1503;box-shadow:0 6px 22px rgba(201,168,76,.25);cursor:pointer}
.tdb-btn:active{transform:translateY(1px)}
.tdb-btn:focus-visible,.tdb-pas:focus-visible,.tdb-autre:focus-visible{outline:2px solid var(--or3);outline-offset:3px}
.tdb-note{font-size:12.5px;color:var(--w3);text-align:center;margin-top:10px}
.tdb-h{font-size:16px;font-weight:800;margin:30px 0 14px;color:var(--w)}
.tdb-parcours{list-style:none;margin:0;padding:0;max-width:640px}
.tdb-parcours li{position:relative;padding-bottom:18px}
.tdb-parcours li:not(:last-child)::after{content:"";position:absolute;left:14.5px;top:30px;bottom:0;width:1.5px;background:rgba(255,255,255,.12)}
.tdb-parcours li.tdb-ok:not(:last-child)::after{background:var(--or)}
.tdb-pas{display:flex;gap:14px;align-items:flex-start;width:100%;text-align:left;font-family:var(--font-body);color:inherit;border-radius:10px}
button.tdb-pas{cursor:pointer}
.tdb-pt{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:800;border:1.5px solid rgba(255,255,255,.12);color:var(--w3);background:var(--v0);position:relative;z-index:1}
.tdb-ok .tdb-pt{background:var(--or);border-color:var(--or);color:#1b1503}
.tdb-ici .tdb-pt{border-color:var(--or3);color:var(--or3);box-shadow:0 0 0 5px rgba(201,168,76,.16)}
.tdb-pas b{display:block;font-size:14.5px;font-weight:700;line-height:1.35;color:var(--w3)}
.tdb-ok .tdb-pas b,.tdb-ici .tdb-pas b{color:var(--w)}
.tdb-pas small{display:block;font-size:12.5px;color:var(--w3)}
.tdb-ici .tdb-pas small{color:var(--or3);font-weight:700}
.tdb-cert .tdb-pt{border-style:dashed}
.tdb-cert.tdb-ok .tdb-pt{border-style:solid}
.tdb-autres{display:grid;gap:12px;max-width:640px}
.tdb-autre{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;text-align:left;font-family:var(--font-body);color:inherit;border-radius:16px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:15px 16px;cursor:pointer}
.tdb-autre b{display:block;font-size:15px;line-height:1.35;color:var(--w)}
.tdb-autre small{display:block;font-size:12.5px;color:var(--w3);margin-top:2px}
.tdb-autre i{font-style:normal;font-size:13px;font-weight:700;color:var(--or3);white-space:nowrap}
.tdb-mot{border-radius:16px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:16px;max-width:640px}
.tdb-mot p{font-size:14.5px;color:var(--w2);margin:0 0 12px;line-height:1.5}
.tdb-mot a{font-size:14px;font-weight:700;color:#7be3a2;text-decoration:none}
@media(prefers-reduced-motion:reduce){.tdb-barre i{animation:none}}`;
  document.head.appendChild(st);
}

async function tdbOuvrir(formationId, moduleId){ await ouvrirFormation(formationId, '', moduleId||null); }
async function tdbCertificat(formationId){ await ouvrirFormation(formationId, ''); if(_cours && _cours.formationId===formationId) await afficherCertificat(); }

async function tdbRendre(o){
  const db = o.db, formations = o.formations||[], certs = o.certs;
  if(!formations.length) return null;
  tdbStyle();
  const ids = formations.map(f=>f.id);
  const lire = async (q)=>{ try{ const r = await q; return (r && r.data) || []; }catch(_){ return []; } };
  const [mods, prog, quiz] = await Promise.all([
    lire(db.from('modules_cours').select('id,formation_id,titre,ordre').in('formation_id',ids).order('ordre')),
    lire(db.from('progression_apprenant').select('formation_id,module_id,complete,date_completion,created_at').eq('matricule',_s.matricule)),
    lire(db.from('resultats_quiz').select('module_id,pourcentage,reussi,created_at').eq('matricule',_s.matricule))
  ]);
  const faits = new Set(prog.filter(p=>p.complete).map(p=>p.module_id));
  const meilleur = new Map(), dernier = new Map();
  quiz.forEach(q=>{
    const pc = Math.round(Number(q.pourcentage)||0);
    if(q.reussi && (!meilleur.has(q.module_id) || pc>meilleur.get(q.module_id))) meilleur.set(q.module_id, pc);
    const d = dernier.get(q.module_id);
    if(!d || String(q.created_at||'')>String(d.created_at||'')) dernier.set(q.module_id, { created_at:q.created_at, pc:pc, reussi:!!q.reussi });
  });
  const activite = new Map();
  prog.forEach(p=>{ const d = String(p.date_completion||p.created_at||''); if(d > (activite.get(p.formation_id)||'')) activite.set(p.formation_id, d); });

  const etats = formations.map(f=>{
    const ms = mods.filter(m=>m.formation_id===f.id);
    const n = ms.filter(m=>faits.has(m.id)).length, total = ms.length;
    const idx = ms.findIndex(m=>!faits.has(m.id));
    const cert = certs.get(f.id)||null;
    const etat = cert ? 'cert' : !total ? 'vide' : idx<0 ? 'fini' : n>0 ? 'encours' : 'debut';
    return { f:f, ms:ms, n:n, total:total, idx:idx, suivant: idx>=0 ? ms[idx] : null, cert:cert, etat:etat, act: activite.get(f.id)||'' };
  });
  const ouvertes = etats.filter(e=>e.etat!=='cert');
  const principal = ouvertes.slice().sort((a,b)=> a.act===b.act ? 0 : a.act>b.act ? -1 : 1)[0] || etats[0];
  const autres = etats.filter(e=>e!==principal);

  const pct = e => e.total ? Math.round(e.n/e.total*100) : (e.cert?100:0);
  const libelle = e => e.etat==='cert' ? 'Voir mon certificat' : e.etat==='fini' ? 'Obtenir mon certificat' : e.etat==='encours' ? 'Reprendre le module '+(e.idx+1) : e.etat==='debut' ? 'Commencer le module 1' : 'Ouvrir la formation';
  const action = e => (e.etat==='cert'||e.etat==='fini') ? `tdbCertificat('${escH(e.f.id)}')` : `tdbOuvrir('${escH(e.f.id)}','${e.suivant?escH(e.suivant.id):''}')`;

  const p = principal;
  const ou = p.etat==='cert' ? 'Votre formation est terminée. Félicitations.'
    : p.etat==='fini' ? 'Vous avez validé tous les modules. Il ne reste que votre certificat.'
    : p.etat==='encours' ? `Vous avez validé ${p.n} module${p.n>1?'s':''} sur ${p.total}. Reprenez là où vous en étiez.`
    : 'Votre formation vous attend. Commencez quand vous voulez.';
  let suite = '';
  if(p.suivant){
    const d = dernier.get(p.suivant.id);
    suite = `<div class="tdb-suite"><small>${p.etat==='debut'?'Pour commencer':'Vous en étiez ici'}</small><strong>Module ${p.idx+1} : ${escH(p.suivant.titre)}</strong>${d && !d.reussi ? `<em>Dernier essai au quiz : ${d.pc} %. Il faut 70 % pour valider.</em>` : ''}</div>`;
  } else if(p.etat==='fini'){
    suite = `<div class="tdb-suite"><small>Votre réussite</small><strong>Tous les modules sont validés</strong></div>`;
  } else if(p.etat==='cert'){
    suite = `<div class="tdb-suite"><small>Votre réussite</small><strong>Certificat EPPRIDAD obtenu${p.cert.mention?`, mention ${escH(p.cert.mention)}`:''}</strong></div>`;
  }
  const reprise = `
    <div class="tdb-reprise anim d1">
      <div class="tdb-lbl">${p.etat==='cert'||p.etat==='fini'?'Formation terminée':p.etat==='encours'?'Votre formation en cours':'Votre formation'}</div>
      <div class="tdb-titre">${escH(p.f.titre)}</div>
      ${p.total?`<div class="tdb-barre"><i style="width:${pct(p)}%"></i></div>
      <div class="tdb-barre-txt"><span>${p.n} sur ${p.total} modules validés</span><span>${pct(p)} %</span></div>`:''}
      ${suite}
      <button type="button" class="tdb-btn" onclick="${action(p)}">${libelle(p)}</button>
      ${p.suivant?'<div class="tdb-note">70 % au quiz pour valider. Autant d’essais que nécessaire.</div>':''}
    </div>`;

  const parcours = p.total ? `
    <div class="tdb-h">Votre parcours</div>
    <ol class="tdb-parcours anim d2">
      ${p.ms.map((m,i)=>{
        const ok = faits.has(m.id), ici = i===p.idx;
        const sous = ok ? (meilleur.has(m.id) ? `Validé, quiz à ${meilleur.get(m.id)} %` : 'Validé') : ici ? 'Vous êtes ici' : 'À venir';
        const dedans = `<span class="tdb-pt">${ok?'✓':(i+1)}</span><span><b>${escH(m.titre)}</b><small>${sous}</small></span>`;
        return `<li class="${ok?'tdb-ok':ici?'tdb-ici':''}">${(ok||ici) ? `<button type="button" class="tdb-pas" onclick="tdbOuvrir('${escH(p.f.id)}','${escH(m.id)}')">${dedans}</button>` : `<div class="tdb-pas">${dedans}</div>`}</li>`;
      }).join('')}
      <li class="tdb-cert ${p.cert?'tdb-ok':''}"><div class="tdb-pas"><span class="tdb-pt">★</span><span><b>Certificat EPPRIDAD</b><small>${p.cert?'Obtenu':`Après les ${p.total} modules`}</small></span></div></li>
    </ol>` : '';

  const liste = autres.length ? `
    <div class="tdb-h">Vos autres formations</div>
    <div class="tdb-autres anim d2">
      ${autres.map(e=>`<button type="button" class="tdb-autre" onclick="${action(e)}"><span><b>${escH(e.f.titre)}</b><small>${e.cert?`Certificat EPPRIDAD obtenu${e.cert.mention?`, mention ${escH(e.cert.mention)}`:''}`:e.total?`${e.n} sur ${e.total} modules validés`:'Formation en préparation'}</small></span><i>${libelle(e)}</i></button>`).join('')}
    </div>` : '';

  const aide = `
    <div class="tdb-h">L’équipe vous accompagne</div>
    <div class="tdb-mot anim d2">
      <p>Une question sur le cours ? Écrivez-nous, nous vous répondons.</p>
      <a href="${waLink(`Bonjour EPPRIDAD, j'ai une question sur ma formation « ${p.f.titre} ». Mon matricule est ${_s.matricule}.`)}" target="_blank" rel="noopener">Poser une question sur WhatsApp</a>
    </div>`;

  return `
    <div class="sec-head anim" style="margin-bottom:0">
      <div class="tdb-salut">${o.sal}, ${escH(o.prenom)}</div>
      <div class="tdb-ou">${ou}</div>
    </div>
    ${o.notifsHTML}
    ${reprise}
    ${parcours}
    ${liste}
    ${aide}`;
}

async function loadEnligneDashboard(){
  const el = document.getElementById('page-dashboard');
  el.innerHTML = '<div class="empty"><div class="empty-ico">⏳</div><div class="empty-txt">Chargement…</div></div>';
  try{
    const db = getDBv30();
    const { data:accesRows } = await db.from('acces_formations').select('formation_id,actif').eq('matricule',_s.matricule).eq('actif',true);
    const ids = (accesRows||[]).map(a=>a.formation_id);
    let formations = [];
    if(ids.length){
      const { data:fData } = await db.from('formations_enligne').select('id,titre,emoji,filiere,description,duree_heures,prix_fcfa,niveau').in('id',ids);
      formations = fData||[];
    }
    const { data:prog } = await db.from('progression_apprenant').select('formation_id,module_id,complete').eq('matricule',_s.matricule);
    const { data:certsData } = await db.from('certificats').select('formation_id,mention,score_final').eq('matricule',_s.matricule);
    const certs = new Map((certsData||[]).map(c=>[c.formation_id,c]));
    const prenom = (_s.nom||'').split(' ')[0];
    const h = new Date().getHours();
    const sal = h<12?'Bonjour':h<18?'Bon après-midi':'Bonsoir';
    const totalDone = (prog||[]).filter(p=>p.complete).length;

    // Charger les notifications non lues
    const { data:notifs } = await db.from('notifications_etudiant')
      .select('id,title,body,type,lu,created_at')
      .eq('matricule', _s.matricule)
      .eq('lu', false)
      .order('created_at', {ascending:false})
      .limit(5);
    const notifsBadge = (notifs||[]).length;
    const notifsHTML = notifsBadge ? `
    <div id="notifs-bandeau" style="background:rgba(201,168,76,.1);border:1px solid rgba(201,168,76,.3);border-radius:14px;padding:14px 18px;margin-bottom:18px">
      <div style="font-size:13px;font-weight:800;color:var(--or);margin-bottom:8px">🔔 ${notifsBadge} message${notifsBadge>1?'s':''} de l'équipe EPPRIDAD</div>
      ${(notifs||[]).map(n=>`
        <div style="background:rgba(255,255,255,.04);border-radius:10px;padding:10px 14px;margin-bottom:6px;display:flex;gap:10px;align-items:flex-start">
          <div style="font-size:18px;flex-shrink:0">${n.type==='exercice'?'✏️':n.type==='message'?'💬':n.type==='alerte'?'⚠️':'📢'}</div>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:700;color:var(--w);margin-bottom:2px">${escH(n.title||'Message EPPRIDAD')}</div>
            <div style="font-size:12px;color:var(--w3);line-height:1.5">${escH(n.body||'')}</div>
            <div style="font-size:11px;color:rgba(255,255,255,.3);margin-top:4px">${new Date(n.created_at).toLocaleDateString('fr-FR')}</div>
          </div>
          <button onclick="marquerNotifLue(${n.id})" style="background:none;border:none;color:rgba(255,255,255,.3);font-size:18px;cursor:pointer;flex-shrink:0;padding:0;line-height:1" title="Marquer comme lu">×</button>
        </div>`).join('')}
    </div>` : '';

    let tdbHtml = null;
    try{ tdbHtml = await tdbRendre({ db, formations, certs, sal, prenom, notifsHTML }); }catch(eTdb){ console.error('[TDB] reprise indisponible, ancien tableau de bord affiché :', eTdb); }
    el.innerHTML = tdbHtml || `
    <div class="sec-head anim">
      <div class="sec-title">${sal}, ${escH(prenom)} 👋</div>
      <div class="sec-sub">Vos formations en ligne EPPRIDAD</div>
    </div>
    ${notifsHTML}
    <div class="g4 anim d1" style="margin-bottom:24px">
      <div class="scard" style="--grad:linear-gradient(135deg,var(--v2),var(--v3))"><div class="scard-ico">🎓</div><div class="scard-lbl">Formations actives</div><div class="scard-val">${formations.length}</div></div>
      <div class="scard" style="--grad:linear-gradient(135deg,#1a3a5c,#1e5276)"><div class="scard-ico">✅</div><div class="scard-lbl">Modules complétés</div><div class="scard-val">${totalDone}</div></div>
      <div class="scard" style="--grad:linear-gradient(135deg,#3b1f5c,#5a2d82)"><div class="scard-ico">🏅</div><div class="scard-lbl">Certificats obtenus</div><div class="scard-val">${certs.size}</div></div>
    </div>
    ${formations.length?`
    <div class="sec-head"><div class="sec-title" style="font-size:20px">Mes formations</div></div>
    <div class="g3 anim d2">
      ${formations.map(f=>{
        const cert = certs.get(f.id);
        return `<div class="scard" style="cursor:pointer;--grad:linear-gradient(135deg,var(--v2),var(--v3))" onclick="ouvrirFormation('${f.id}','')">
          <div class="scard-ico" style="font-size:36px">${f.emoji||'📚'}</div>
          <div class="scard-lbl">${escH(f.filiere||'Formation')}</div>
          <div style="font-size:15px;font-weight:700;color:var(--w);margin:6px 0;line-height:1.3">${escH(f.titre)}</div>
          <div style="font-size:12px;color:var(--w3);margin-bottom:12px;line-height:1.6">${escH((f.description||'').slice(0,90))}…</div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:14px">
            <span class="badge b-green">⏱ ${f.duree_heures||'?'}h</span>
            ${f.niveau?`<span class="badge b-blue">${escH(f.niveau)}</span>`:''}
            ${cert?`<span class="badge b-gold">🏅 ${escH(cert.mention)}</span>`:''}
          </div>
          <div style="background:rgba(201,168,76,.15);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:10px 14px;font-size:13.5px;font-weight:700;color:var(--or);text-align:center">
            ${cert?'🏆 Voir mon certificat':'▶ Continuer la formation →'}
          </div>
        </div>`;
      }).join('')}
    </div>`:`
    <div class="empty anim d2">
      <div class="empty-ico">🎓</div>
      <div class="empty-txt">Aucune formation active.<br><br>Contactez EPPRIDAD pour vous inscrire :<br><br>
        <a href="${waLink('Bonjour EPPRIDAD, je voudrais m\'inscrire à une formation en ligne.')}" target="_blank" class="auth-wa" style="display:inline-flex;width:auto;margin:10px auto 0">💬 WhatsApp EPPRIDAD</a>
      </div>
    </div>`}`;
  }catch(e){ document.getElementById('page-dashboard').innerHTML=`<div class="empty"><div class="empty-ico">⚠️</div><div class="empty-txt">Erreur de chargement. <a onclick="loadDashboard()" style="color:var(--or);cursor:pointer;font-weight:700">Réessayer</a></div></div>`; console.error('[V30] loadEnligneDashboard:',e); }
  // Recommandations personnalisées
  setTimeout(()=>afficherRecommandations(), 400);
}

async function loadEtudDashboard(){
  const el = document.getElementById('page-dashboard');
  el.innerHTML='<div style="padding:40px;text-align:center;color:var(--w3)"><div style="font-size:32px;margin-bottom:12px">⏳</div>Chargement…</div>';
  try{
    // Sécurité (lot 3) : le serveur exige désormais le jeton de session de l'élève, pas seulement son matricule.
    const res = await fetch(`${SUPABASE_URL}/functions/v1/etudiant-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricule: _s.matricule, token: localStorage.getItem('eppr_session_token_v30') || '' })
    });
    if(res.status === 401){ forceLogout('Votre session a expiré. Reconnectez-vous pour voir vos notes et votre scolarité.'); return; }
    const data = await res.json();
    if(!res.ok) throw new Error(data.error || 'Erreur de chargement.');
    // Stocker dans _sessionData pour que Notes et Scolarite y accèdent
    window._sessionData = {
      notes:      data.notes     || [],
      scolarite:  data.scolarite || [],
      paiements:  data.paiements || [],
      absences:   data.absences  || [],
      documents:  data.documents || [],
      actualites: data.actualites|| [],
      etudiant:   data.etudiant  || null,
    };
    if(!window._adminData) window._adminData={comptes:[],etudiants:[],notes:[],inscriptions:[],commandes:[]};
    window._adminData.notes=data.notes||[];
    window._adminData.absences=data.absences||[];
    window._adminData.paiements=data.paiements||[];
    if(data.etudiant) window._adminData.etudiants=[data.etudiant];
    window._sessionUser={..._s,...(data.etudiant||{})};
    if(typeof renderAccueil==='function') renderAccueil(window._sessionUser);
    else el.innerHTML=buildWelcomeEtud();
  }catch(e){ console.error('[V31] loadEtudDashboard:',e); el.innerHTML=buildWelcomeEtud(); }
}

function buildWelcomeEtud(){
  const prenom = (_s.nom||'').split(' ')[0];
  return `<div class="sec-head anim"><div class="sec-title">Bonjour, ${escH(prenom)} 👋</div><div class="sec-sub">Bienvenue dans votre espace étudiant EPPRIDAD</div></div>
  <div class="g4 anim d1">
    <div class="scard" onclick="goto('notes')" style="cursor:pointer;--grad:linear-gradient(135deg,var(--v2),var(--v3))"><div class="scard-ico">📊</div><div class="scard-lbl">Mes notes</div><div class="scard-val">→</div><div class="scard-sub">Consulter mes résultats</div></div>
    <div class="scard" onclick="goto('scolarite')" style="cursor:pointer;--grad:linear-gradient(135deg,#1a3a5c,#1e5276)"><div class="scard-ico">💳</div><div class="scard-lbl">Scolarité</div><div class="scard-val">→</div><div class="scard-sub">Situation financière</div></div>
    <div class="scard" onclick="goto('docs')" style="cursor:pointer;--grad:linear-gradient(135deg,#3b1f5c,#5a2d82)"><div class="scard-ico">📚</div><div class="scard-lbl">Documents</div><div class="scard-val">→</div><div class="scard-sub">Cours et ressources</div></div>
    <div class="scard" onclick="goto('formations')" style="cursor:pointer;--grad:linear-gradient(135deg,#7d3a00,#b35a00)"><div class="scard-ico">🎓</div><div class="scard-lbl">Formations</div><div class="scard-val">→</div><div class="scard-sub">En ligne disponibles</div></div>
  </div>`;
}

async function loadAdmDashboard(){
  // Nouvel accueil (js/centre-stats.js) : actions du jour et chiffres justes, sans l'ancien tableau de bord.
  if(typeof loadAdmAccueil==='function') return loadAdmAccueil();
  setTitle('Centre de contrôle','Administration EPPRIDAD');
  showPage('page-dashboard');
  const el = document.getElementById('page-dashboard');

  // Injecter le squelette HTML avec tous les IDs requis par renderAdminDashboard (V27)
  el.innerHTML = `
  <div id="dashAlertZone" style="margin-bottom:8px"></div>
  <div class="admin-stats-grid" id="adminStats" style="margin-bottom:20px"></div>
  <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:16px;margin-bottom:16px">
    <div class="scard" style="margin-bottom:0;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)">
      <div id="revenusChartZone" style="color:var(--w3);font-size:13px;padding:8px 0">Chargement des revenus…</div>
    </div>
    <div class="scard" style="margin-bottom:0;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)">
      <div style="font-size:13px;font-weight:700;color:var(--w);margin-bottom:12px">Répartition par filière</div>
      <div id="filiereStats"></div>
    </div>
  </div>
  <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:16px;margin-bottom:16px">
    <div class="scard" style="margin-bottom:0;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)">
      <div id="formationsChartZone" style="color:var(--w3);font-size:13px;padding:8px 0">Chargement…</div>
    </div>
    <div class="scard" style="margin-bottom:0;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)">
      <div style="font-size:13px;font-weight:700;color:var(--w);margin-bottom:14px">Actions rapides</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button onclick="goto('page-adm-comptes')" style="background:rgba(22,80,63,.15);border:1px solid rgba(22,80,63,.3);border-radius:10px;padding:14px 10px;cursor:pointer;text-align:center;font-family:inherit;color:var(--w);transition:all .2s" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''"><div style="font-size:22px;margin-bottom:6px">👥</div><div style="font-size:11.5px;font-weight:700;color:var(--or)">Étudiants</div></button>
        <button onclick="goto('page-adm-inscriptions')" style="background:rgba(21,101,192,.15);border:1px solid rgba(21,101,192,.3);border-radius:10px;padding:14px 10px;cursor:pointer;text-align:center;font-family:inherit;color:var(--w);transition:all .2s" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''"><div style="font-size:22px;margin-bottom:6px">✍️</div><div style="font-size:11.5px;font-weight:700;color:#93c5fd">Inscriptions</div></button>
        <button onclick="goto('page-adm-formations')" style="background:rgba(22,80,63,.15);border:1px solid rgba(22,80,63,.3);border-radius:10px;padding:14px 10px;cursor:pointer;text-align:center;font-family:inherit;color:var(--w);transition:all .2s" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''"><div style="font-size:22px;margin-bottom:6px">💻</div><div style="font-size:11.5px;font-weight:700;color:var(--or)">Formations</div></button>
        <button onclick="exportRevenusCSV&&exportRevenusCSV()" style="background:linear-gradient(135deg,var(--v2),var(--v3));border:none;border-radius:10px;padding:14px 10px;cursor:pointer;text-align:center;font-family:inherit;transition:all .2s" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''"><div style="font-size:22px;margin-bottom:6px">⬇</div><div style="font-size:11.5px;font-weight:700;color:var(--or)">Export CSV</div></button>
        <button onclick="ouvrirNouvelApprenant()" style="background:rgba(201,168,76,.12);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:14px 10px;cursor:pointer;text-align:center;font-family:inherit;color:var(--w);transition:all .2s;grid-column:1/-1" onmouseover="this.style.background='rgba(201,168,76,.22)'" onmouseout="this.style.background='rgba(201,168,76,.12)'"><div style="font-size:22px;margin-bottom:6px">➕</div><div style="font-size:11.5px;font-weight:700;color:var(--or)">Nouvel apprenant en ligne</div></button>
      </div>
    </div>
  </div>
  <div class="scard" style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
      <div style="font-size:15px;font-weight:700;color:var(--w)">Dernières demandes</div>
      <button onclick="goto('page-adm-inscriptions')" style="background:rgba(22,80,63,.15);color:var(--or);border:1px solid rgba(22,80,63,.3);border-radius:8px;padding:6px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">Voir tout →</button>
    </div>
    <div id="recentInscriptions" style="color:var(--w3);font-size:13px">Chargement…</div>
  </div>`;

  // Ajouter les styles admin-stats-grid si pas encore définis
  if(!document.getElementById('admin-stats-style')){
    const style = document.createElement('style');
    style.id = 'admin-stats-style';
    style.textContent = '.admin-stats-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(185px,1fr));gap:14px}';
    document.head.appendChild(style);
  }

  // Charger _adminData AVANT d'appeler le code V27 (évite "Cannot set innerHTML of null")
  try{
    const db2 = getDBv30();
    // SDK Supabase v2 : chaque query retourne {data, error} — pas de .catch() chaîné
    // SDK v2 : requêtes séquentielles (Promise.all incompatible avec SDK Supabase v2)
    const cptData = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    const etudRes = await adminTable('etudiants').select('matricule,nom,prenom,filiere,niveau,classe,actif').limit(500);
    const inscRes = await adminTable('inscriptions').select('id,prenom,nom,telephone,email,filiere,type_inscription,statut,reference,note_admin,paiement,lu,ville,message,created_at').order('created_at',{ascending:false}).limit(300);
    const cmdRes  = await adminTable('commandes_marketplace').select('id,statut,total_fcfa,prenom,nom,created_at').order('created_at',{ascending:false}).limit(200);
    window._adminData = {
      comptes:    cptData||[],
      etudiants:  etudRes.data||[],
      notes:      [],
      inscriptions: inscRes.data||[],
      commandes:  cmdRes.data||[],
    };
    if(typeof renderAdminDashboard==='function') renderAdminDashboard(window._adminData);
  }catch(e){
    console.error('[V31] loadAdmDashboard:',e);
    const el=document.getElementById('page-dashboard');
    if(el) el.innerHTML='<div style="padding:40px;text-align:center;color:rgba(255,255,255,.5)"><div style="font-size:48px;margin-bottom:16px">⚠️</div>Erreur chargement. <a onclick="loadAdmDashboard()" style="color:var(--or);cursor:pointer;font-weight:700">Réessayer</a></div>';
  }
}

// ── FORMATIONS EN LIGNE (espace apprenant) ───────────────────
// ── ÉCRAN « MODULE VALIDÉ » ET PAGE « MES FORMATIONS » (étape 13) ────────────
// Lecture seule. Mêmes tables et mêmes filtres que le reste du portail. Aucune écriture.
function e13Style(){
  if(document.getElementById('e13-style')) return;
  const st = document.createElement('style'); st.id = 'e13-style';
  st.textContent = `
.mv-rond{width:112px;height:112px;margin:0 auto 16px;position:relative}
.mv-rond svg{width:100%;height:100%;transform:rotate(-90deg)}
.mv-rond circle{fill:none;stroke-width:7}
.mv-rond .mv-fond{stroke:#e5e7eb}
.mv-rond .mv-arc{stroke:#C9A84C;stroke-linecap:round;stroke-dasharray:314;animation:mvArc 1.1s .15s cubic-bezier(.2,.8,.2,1) backwards}
@keyframes mvArc{from{stroke-dashoffset:314}}
.mv-rond b{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--font-disp);font-size:28px;font-weight:800;color:#16503F}
.mv-titre{font-family:var(--font-disp);font-size:26px;font-weight:800;line-height:1.2;color:#0B2F25;margin:0}
.mv-sous{overflow-wrap:anywhere;font-size:15px;color:#33453C;margin:6px 0 4px;line-height:1.45}
.mv-score{font-size:13px;color:#4A5C53;margin-bottom:18px}
.mv-obj{text-align:left;border:1px solid #DCE3DA;background:#F5F7F2;border-radius:14px;padding:16px;margin:0 0 18px}
.mv-obj h3{font-size:14.5px;font-weight:800;color:#0B2F25;margin:0 0 8px}
.mv-obj ul{list-style:none;margin:0;padding:0}
.mv-obj li{overflow-wrap:anywhere;position:relative;padding:4px 0 4px 26px;font-size:14px;line-height:1.5;color:#33453C}
.mv-obj li::before{content:"";position:absolute;left:2px;top:10px;width:12px;height:6px;border-left:2.5px solid #16503F;border-bottom:2.5px solid #16503F;transform:rotate(-45deg)}
.mv-barre{height:9px;border-radius:99px;background:#e5e7eb;overflow:hidden}
.mv-barre i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#C9A84C,#e4c06a)}
.mv-reste{font-size:14px;color:#33453C;margin:10px 0 20px;line-height:1.5}
.mv-btn{display:block;width:100%;font-family:var(--font-body);font-size:16px;font-weight:800;padding:15px;border-radius:13px;border:none;cursor:pointer;background:linear-gradient(180deg,#e4c06a,#C9A84C);color:#1b1503}
.mv-btn2{display:block;width:100%;font-family:var(--font-body);font-size:15px;font-weight:700;padding:13px;border-radius:13px;border:1.5px solid #B9C7BD;background:#fff;color:#16503F;cursor:pointer;margin-top:10px}
.mv-btn:focus-visible,.mv-btn2:focus-visible,.mf-btn:focus-visible,.mf-lien:focus-visible{outline:2px solid #16503F;outline-offset:3px}
.mf-liste{display:grid;gap:14px;max-width:640px}
.mf-carte{border-radius:18px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:18px 16px 16px}
.mf-carte.mf-encours{border-color:rgba(201,168,76,.45);background:linear-gradient(160deg,var(--v3) 0%,var(--v2) 70%)}
.mf-etat{display:inline-block;font-size:12px;font-weight:800;border-radius:99px;padding:5px 11px;margin-bottom:10px;background:rgba(255,255,255,.1);color:var(--w2)}
.mf-etat.mf-or{background:var(--or);color:#1b1503}
.mf-etat.mf-vert{background:rgba(46,160,100,.25);color:#9be8b9}
.mf-etat.mf-gris{background:rgba(255,255,255,.08);color:var(--w3)}
.mf-nom{overflow-wrap:anywhere;font-family:var(--font-disp);font-size:19px;font-weight:700;line-height:1.25;color:var(--w);margin:0 0 10px}
.mf-barre{height:8px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}
.mf-barre i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--or),var(--or3))}
.mf-infos{display:grid;gap:4px;font-size:13px;color:var(--w2);margin:10px 0 14px;line-height:1.45}
.mf-infos b{color:var(--w)}
.mf-btn{display:block;width:100%;text-align:center;font-family:var(--font-body);font-size:15px;font-weight:800;padding:13px;border-radius:12px;border:none;cursor:pointer;background:linear-gradient(180deg,var(--or3),var(--or));color:#1b1503;text-decoration:none}
.mf-btn.mf-ligne{background:none;border:1.5px solid rgba(255,255,255,.3);color:var(--w)}
.mf-lien{display:inline-block;margin-top:22px;font-size:14.5px;font-weight:700;color:var(--or3);text-decoration:underline;text-underline-offset:3px;padding:8px 0}
.mf-resume{font-size:14.5px;color:var(--w3);margin:6px 0 20px;line-height:1.5}
.mf-vide{border-radius:18px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:22px 18px;max-width:640px;font-size:14.5px;color:var(--w2);line-height:1.55}
@media(prefers-reduced-motion:reduce){.mv-rond .mv-arc{animation:none}}`;
  document.head.appendChild(st);
}

// Écran affiché quand le serveur vient d'accepter le quiz. Renvoie null au moindre doute : l'ancien écran s'affiche alors.
async function mvRendre(moduleId, score, scoreMax, pct){
  const mods = (_cours && _cours.modules) || [], idx = _cours.moduleIdx, mod = mods[idx];
  if(!mod || mod.id !== moduleId || !mods.length) return null;
  e13Style();
  let faits = new Set();
  try{
    const r = await getDBv30().from('progression_apprenant').select('module_id,complete').eq('matricule',_s.matricule).eq('formation_id',_cours.formationId);
    faits = new Set(((r && r.data)||[]).filter(p=>p.complete).map(p=>p.module_id));
  }catch(_){}
  faits.add(moduleId);
  const total = mods.length, n = mods.filter(m=>faits.has(m.id)).length, reste = total - n;
  const dernier = idx >= total-1;
  const p = Math.max(0, Math.min(100, Math.round(Number(pct)||0)));
  const objectifs = String(mod.objectifs||'').split(/\r?\n|;|•/).map(s=>s.replace(/^[\s\-–*·\d.)]+/,'').trim()).filter(s=>s.length>3 && s.length<=160).slice(0,4);
  return `
    <div class="mv-rond"><svg viewBox="0 0 112 112" aria-hidden="true"><circle class="mv-fond" cx="56" cy="56" r="50"/><circle class="mv-arc" cx="56" cy="56" r="50" style="stroke-dashoffset:${Math.round(314*(1-p/100))}"/></svg><b>${p} %</b></div>
    <h2 class="mv-titre">Module ${idx+1} validé</h2>
    <div class="mv-sous">${escH(mod.titre||'')}</div>
    <div class="mv-score">${escH(String(score))} bonne${Number(score)>1?'s':''} réponse${Number(score)>1?'s':''} sur ${escH(String(scoreMax))}</div>
    ${objectifs.length?`<div class="mv-obj"><h3>Objectifs atteints</h3><ul>${objectifs.map(o=>`<li>${escH(o)}</li>`).join('')}</ul></div>`:''}
    <div class="mv-barre"><i style="width:${Math.round(n/total*100)}%"></i></div>
    <div class="mv-reste">${reste<=0?'Tous les modules sont validés. Il ne reste que votre certificat EPPRIDAD.':`${n} module${n>1?'s':''} validé${n>1?'s':''} sur ${total}. Encore ${reste} avant votre certificat EPPRIDAD.`}</div>
    <button type="button" class="mv-btn" onclick="marquerTermine('${escH(moduleId)}')">${dernier?'Obtenir mon certificat':`Passer au module ${idx+2}`}</button>
    <button type="button" class="mv-btn2" onclick="switchOnglet('cours',null);document.querySelectorAll('.onglet').forEach((o,i)=>o.classList.toggle('active',i===0))">Revoir le cours</button>`;
}

// Page « Mes formations » de l'apprenant en ligne : toutes ses formations, leur état, la fin d'accès, le certificat.
async function mfRendre(){
  const db = getDBv30();
  const lire = async (q)=>{ try{ const r = await q; return (r && r.data) || []; }catch(_){ return []; } };
  const rAcces = await db.from('acces_formations').select('formation_id,actif,date_fin').eq('matricule',_s.matricule);
  if(!rAcces || rAcces.error || !Array.isArray(rAcces.data)) return null; // lecture impossible : on ne prétend pas que l'apprenant n'a aucune formation
  const acces = rAcces.data;
  if(typeof tdbStyle==='function') tdbStyle();
  e13Style();
  const catalogue = `<a class="mf-lien" href="formations-en-ligne.html">Découvrir les autres formations</a>`;
  if(!acces.length){
    return `<div class="sec-head anim" style="margin-bottom:0"><div class="tdb-salut">Mes formations</div><div class="mf-resume">Vous n'avez pas encore de formation.</div></div>
      <div class="mf-vide anim d1">Choisissez une formation dans le catalogue, puis écrivez à l'EPPRIDAD sur WhatsApp pour l'activer.</div>${catalogue}`;
  }
  const ids = acces.map(a=>a.formation_id);
  const [formations, mods, prog, certs] = await Promise.all([
    lire(db.from('formations_enligne').select('id,titre,duree_heures').in('id',ids)),
    lire(db.from('modules_cours').select('id,formation_id,ordre').in('formation_id',ids).order('ordre')),
    lire(db.from('progression_apprenant').select('formation_id,module_id,complete').eq('matricule',_s.matricule)),
    lire(db.from('certificats').select('formation_id,numero,mention,date_emission,valide').eq('matricule',_s.matricule))
  ]);
  if(!formations.length) return null;
  const faits = new Set(prog.filter(p=>p.complete).map(p=>p.module_id));
  const certDe = new Map(certs.map(c=>[c.formation_id,c]));
  const accesDe = new Map(acces.map(a=>[a.formation_id,a]));
  const jour = d => { try{ const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('fr-FR'); }catch(_){ return ''; } };
  const lignes = formations.map(f=>{
    const ms = mods.filter(m=>m.formation_id===f.id), total = ms.length, n = ms.filter(m=>faits.has(m.id)).length;
    const idx = ms.findIndex(m=>!faits.has(m.id)), a = accesDe.get(f.id)||{}, c = certDe.get(f.id)||null;
    const ouvert = a.actif===true, certOk = !!c && c.valide!==false;
    const etat = certOk ? 'cert' : !ouvert ? 'ferme' : !total ? 'vide' : idx<0 ? 'fini' : n>0 ? 'encours' : 'debut';
    return { f, total, n, idx, suivant: idx>=0?ms[idx]:null, a, c, ouvert, certOk, etat, rang: {encours:0,fini:1,debut:2,vide:3,cert:4,ferme:5}[etat] };
  }).sort((x,y)=>x.rang-y.rang);
  const nbCert = lignes.filter(l=>l.certOk).length;
  const LIB = { cert:['Certificat EPPRIDAD obtenu','mf-or'], ferme:['Accès fermé','mf-gris'], vide:['En préparation','mf-gris'], fini:['Modules terminés','mf-vert'], encours:['En cours','mf-vert'], debut:['Pas encore commencée',''] };
  const cartes = lignes.map(l=>{
    const fid = escH(l.f.id), fin = l.a.date_fin ? jour(l.a.date_fin) : '';
    const infos = [];
    if(l.total) infos.push(`<span><b>${l.n} sur ${l.total}</b> modules validés</span>`);
    if(l.ouvert && fin) infos.push(`<span>Accès ouvert jusqu'au <b>${fin}</b></span>`);
    if(l.certOk){ infos.push(`<span>Certificat N° <b>${escH(l.c.numero||'-')}</b>${l.c.mention?`, mention ${escH(l.c.mention)}`:''}${l.c.date_emission&&jour(l.c.date_emission)?`, délivré le ${jour(l.c.date_emission)}`:''}</span>`); }
    if(l.c && !l.certOk) infos.push(`<span>Votre certificat n'est pas valide pour le moment. Contactez l'EPPRIDAD.</span>`);
    let bouton = '';
    if(!l.ouvert) bouton = `<a class="mf-btn mf-ligne" target="_blank" rel="noopener" href="${waLink(`Bonjour EPPRIDAD, je souhaite rouvrir mon accès à la formation « ${l.f.titre} ». Mon matricule est ${_s.matricule}.`)}">Demander la réouverture sur WhatsApp</a>`;
    else if(l.etat==='cert') bouton = `<button type="button" class="mf-btn" onclick="tdbCertificat('${fid}')">Voir mon certificat</button><button type="button" class="mf-btn mf-ligne" style="margin-top:10px" onclick="tdbOuvrir('${fid}','')">Revoir le cours</button>`;
    else if(l.etat==='fini') bouton = `<button type="button" class="mf-btn" onclick="tdbCertificat('${fid}')">Obtenir mon certificat</button>`;
    else if(l.etat==='encours') bouton = `<button type="button" class="mf-btn" onclick="tdbOuvrir('${fid}','${escH(l.suivant.id)}')">Reprendre le module ${l.idx+1}</button>`;
    else if(l.etat==='debut') bouton = `<button type="button" class="mf-btn" onclick="tdbOuvrir('${fid}','${escH(l.suivant.id)}')">Commencer le module 1</button>`;
    return `<div class="mf-carte ${l.etat==='encours'?'mf-encours':''}">
      <span class="mf-etat ${LIB[l.etat][1]}">${LIB[l.etat][0]}</span>
      <h3 class="mf-nom">${escH(l.f.titre)}</h3>
      ${l.total?`<div class="mf-barre"><i style="width:${Math.round(l.n/l.total*100)}%"></i></div>`:''}
      <div class="mf-infos">${infos.join('')}</div>
      ${bouton}
    </div>`;
  }).join('');
  return `
    <div class="sec-head anim" style="margin-bottom:0">
      <div class="tdb-salut">Mes formations</div>
      <div class="mf-resume">${lignes.length} formation${lignes.length>1?'s':''}${nbCert?`, ${nbCert} certificat${nbCert>1?'s':''} EPPRIDAD`:''}</div>
    </div>
    <div class="mf-liste anim d1">${cartes}</div>
    ${catalogue}`;
}

async function loadFormationsEnLigne(){
  setTitle('Formations en ligne');
  showPage('page-formations');
  const el = document.getElementById('page-formations');
  if(_s.role==='enligne'){
    setTitle('Mes formations');
    el.innerHTML = '<div class="empty"><div class="empty-ico">⏳</div></div>';
    let mfHtml = null;
    try{ mfHtml = await mfRendre(); }catch(eMf){ console.error('[MF] page indisponible, tableau de bord affiché :', eMf); }
    if(mfHtml){ el.innerHTML = mfHtml; return; }
    showPage('page-dashboard'); await loadEnligneDashboard(); return;
  }
  el.innerHTML = '<div class="empty"><div class="empty-ico">⏳</div></div>';
  const { data:formations } = await getDBv30().from('formations_enligne').select('*').eq('publie',true).order('ordre');
  el.innerHTML = `
  <div class="sec-head anim"><div class="sec-title">Formations en ligne</div><div class="sec-sub">Toutes les formations disponibles</div></div>
  <div class="g3 anim d1">
    ${(formations||[]).map(f=>`<div class="scard" style="cursor:pointer;--grad:linear-gradient(135deg,var(--v2),var(--v3))" onclick="ouvrirFormation('${f.id}','')">
      <div class="scard-ico" style="font-size:32px">${f.emoji||'📚'}</div>
      <div class="scard-lbl">${escH(f.filiere||'Formation')}</div>
      <div style="font-size:15px;font-weight:700;color:var(--w);margin:6px 0">${escH(f.titre)}</div>
      <div style="display:flex;gap:7px;margin-top:10px"><span class="badge b-gold">💳 ${fmt(f.prix_fcfa)} FCFA</span><span class="badge b-green">⏱ ${f.duree_heures||'?'}h</span></div>
    </div>`).join('')||'<div class="empty"><div class="empty-ico">🔜</div><div class="empty-txt">Formations en cours de préparation.</div></div>'}
  </div>`;
}

// ── LECTEUR COURS E-LEARNING ─────────────────────────────────
async function ouvrirFormation(formationId, titre, moduleDepart){
  const db = getDBv30();
  // Récupérer le titre si non fourni (évite le bug apostrophe dans onclick)
  if(!titre){
    try{ const {data:f}=await db.from('formations_enligne').select('titre').eq('id',formationId).single(); if(f) titre=f.titre; }catch(_){}
  }
  titre = titre||'Formation';
  // Vérifier accès
  if(_s.role!=='admin'){
    const { data:acces } = await db.from('acces_formations').select('id,actif').eq('matricule',_s.matricule).eq('formation_id',formationId).eq('actif',true).single();
    if(!acces){
      toast('⚠️ Vous n\'avez pas accès à cette formation.');
      const msg = `Bonjour EPPRIDAD, je souhaite m'inscrire à la formation "${titre}". Mon matricule est ${_s.matricule}.`;
      window.open(waLink(msg), '_blank');
      return;
    }
  }
  _cours = { formationId, moduleIdx:0, onglet:'cours', quizRep:{}, quizDone:false, modules:[] };
  const { data:modules } = await db.from('modules_cours').select('*').eq('formation_id',formationId).order('ordre');
  _cours.modules = modules||[];

  // F29 (formation enfants) : demander le nom de l'enfant si pas encore saisi
  if(_s.role!=='admin'){
    try{
      const { data:accesRow } = await db.from('acces_formations').select('id,nom_certificat').eq('matricule',_s.matricule).eq('formation_id',formationId).single();
      if(accesRow && !accesRow.nom_certificat){
        // Vérifier si c'est une formation pour enfants (slug contient 'enfant' ou 'jeune')
        const { data:fInfo } = await db.from('formations_enligne').select('slug').eq('id',formationId).single();
        const isEnfant = fInfo && (fInfo.slug||'').includes('enfant') || (fInfo?.slug||'').includes('jeune') || (fInfo?.slug||'').includes('maison');
        if(isEnfant){
          const nomEnfant = prompt('🎓 Cette formation est pour votre enfant.\n\nVeuillez saisir le prénom et nom complet de l\'enfant\n(il apparaîtra sur le certificat) :');
          if(nomEnfant && nomEnfant.trim().length > 1){
            const token = localStorage.getItem('eppr_session_token_v30');
            const { error: errNom } = await db.rpc('maj_nom_certificat', { p_matricule:_s.matricule, p_token:token, p_formation:formationId, p_nom:nomEnfant.trim() });
            if(errNom) toast('⚠️ '+(errNom.message||"Impossible d'enregistrer le nom."), 4000);
          }
        }
      }
    }catch(_){}
  }

  // Afficher le lecteur
  document.getElementById('cs-formation-titre').textContent = titre;
  document.getElementById('cs-formation-titre2').textContent = titre;
  const pageC = document.getElementById('page-cours');
  pageC.classList.add('open');

  let idxDepart = 0;
  if(moduleDepart){ const iDep = _cours.modules.findIndex(m=>m.id===moduleDepart); if(iDep>0) idxDepart = iDep; }
  await buildSidebarModules();
  await chargerModule(idxDepart);
}

function fermerCours(){
  document.getElementById('page-cours').classList.remove('open');
  document.getElementById('cours-sidebar').classList.remove('open');
}

function toggleCoursSidebar(){
  document.getElementById('cours-sidebar').classList.toggle('open');
}

async function buildSidebarModules(){
  const db = getDBv30();
  const { data:prog } = await db.from('progression_apprenant').select('module_id,complete').eq('matricule',_s.matricule).eq('formation_id',_cours.formationId);
  const done = new Set((prog||[]).filter(p=>p.complete).map(p=>p.module_id));
  const total = _cours.modules.length;
  const nDone = _cours.modules.filter(m=>done.has(m.id)).length;
  const pct = total ? Math.round(nDone/total*100) : 0;

  document.getElementById('cs-prog-fill').style.width = pct+'%';
  document.getElementById('cs-prog-fill2').style.width = pct+'%';
  document.getElementById('cs-prog-pct').textContent = pct+'%';
  document.getElementById('cs-prog-pct2').textContent = pct+'%';

  document.getElementById('cs-modules-list').innerHTML = _cours.modules.map((m,i)=>`
    <div class="cs-module ${done.has(m.id)?'done':''} ${i===_cours.moduleIdx?'active':''}" onclick="chargerModule(${i})">
      <span class="cs-status">${done.has(m.id)?'✓':'○'}</span>
      <span>${escH(m.titre)}</span>
      ${done.has(m.id)?'<span style="font-size:11px;color:var(--ok);margin-left:auto">✅</span>':''}
    </div>`).join('');
}

async function chargerModule(idx){
  _cours.moduleIdx = idx; _cours.quizRep = {}; _cours.quizDone = false;
  const m = _cours.modules[idx];
  if(!m) return;

  // Activer module dans sidebar
  document.querySelectorAll('.cs-module').forEach((el,i)=>el.classList.toggle('active',i===idx));

  // Navigation
  const prev = document.getElementById('btn-prev-mod');
  const next = document.getElementById('btn-next-mod');
  if(prev) prev.disabled = idx===0;
  if(next){ next.textContent = idx===_cours.modules.length-1?'🏆 Terminer':'Suivant →'; next.disabled=false; }
  document.getElementById('nav-pos').textContent = `Module ${idx+1} / ${_cours.modules.length}`;

  // Réinitialiser onglets
  document.querySelectorAll('.onglet').forEach((o,i)=>o.classList.toggle('active',i===0));
  _cours.onglet = 'cours';

  await afficherContenu(m, 'cours');
  await chargerRessources(m);
}

async function chargerRessources(module){
  const db = getDBv30();
  const { data:res } = await db.from('ressources_module').select('type,titre,contenu_url,url').eq('module_id',module.id).order('ordre');
  const liste = (res||[]).filter(r=>r.type==='video'||r.type==='pdf');
  const rDiv = document.getElementById('cs-ressources');
  const rContent = document.getElementById('cs-res-content');
  if(!liste.length){ rDiv.style.display='none'; return; }
  rDiv.style.display='block';
  rContent.innerHTML = liste.map(r=>{
    const url = r.contenu_url||r.url||'#';
    return r.type==='video'
      ?`<a href="${escH(url)}" target="_blank" class="btn-res btn-res-vid">▶ ${escH(r.titre)}</a>`
      :`<a href="${escH(url)}" target="_blank" class="btn-res btn-res-pdf">⬇ ${escH(r.titre)}</a>`;
  }).join('');
}

async function afficherContenu(module, onglet){
  const container = document.getElementById('module-content');
  container.innerHTML = '<div style="padding:40px;text-align:center;color:var(--gris)"><div style="font-size:28px;margin-bottom:10px">⏳</div>Chargement…</div>';
  const db = getDBv30();

  if(onglet==='cours'){
    const {data:mc}=await db.from('modules_cours').select('*').eq('id',module.id).single();
    const {data:ressources}=await db.from('ressources_module').select('*').eq('module_id',module.id).order('ordre');
    const videoRes=(ressources||[]).find(r=>r.type==='video');
    const pdfRes=(ressources||[]).find(r=>r.type==='pdf');

    let ch='';
    // 1. Vidéo YouTube
    const videoUrl=videoRes?.contenu_url||videoRes?.url||mc?.video_url||mc?.contenu_url;
    if(videoUrl){
      const ytId=videoUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
      // Vidéo verticale (lien youtube.com/shorts/...) : cadre 9:16 centré, sans bandes noires. Sinon : cadre 16:9 habituel.
      const vertical=/youtube\.com\/shorts\//.test(videoUrl);
      if(ytId) ch+=vertical
        ? '<div style="position:relative;width:100%;max-width:340px;aspect-ratio:9/16;margin:0 auto 24px;background:#000;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,.2)"><iframe src="https://www.youtube.com/embed/'+ytId+'?rel=0&modestbranding=1&playsinline=1" title="Vidéo du module" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:none"></iframe></div>'
        : '<div style="position:relative;padding-bottom:56.25%;background:#000;border-radius:12px;overflow:hidden;margin-bottom:24px;box-shadow:0 4px 20px rgba(0,0,0,.2)"><iframe src="https://www.youtube.com/embed/'+ytId+'?rel=0&modestbranding=1&color=white" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:none"></iframe></div>';
    }
    // 2. Contenu texte: contenu_html > contenu_texte > description
    const contenu=mc?.contenu_html||mc?.contenu_texte||mc?.description||module.description||"<p>Contenu en cours de préparation par l'équipe pédagogique EPPRIDAD.</p>";
    ch+='<div class="rich-content">'+contenu+'</div>';
    // 3. PDF
    const pdfUrl=pdfRes?.contenu_url||pdfRes?.url||mc?.pdf_url;
    if(pdfUrl) ch+='<div style="margin-top:20px;padding:16px 20px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;display:flex;align-items:center;gap:14px"><span style="font-size:28px">📄</span><div style="flex:1"><div style="font-weight:700;color:#166534;margin-bottom:3px">Guide PDF</div><div style="font-size:13px;color:#4d7c0f">Télécharger le guide complet</div></div><a href="'+escH(pdfUrl)+'" target="_blank" style="background:#16a34a;color:#fff;border-radius:9px;padding:9px 18px;font-weight:700;font-size:13px;text-decoration:none">⬇ Télécharger</a></div>';
    // 4. Exercices depuis exercices_modules
    const {data:exos}=await db.from('exercices_modules').select('titre,situation,contenu_html').eq('module_id',module.id).order('ordre');
    if(exos&&exos.length){
      ch+='<div style="margin-top:24px;padding:18px 20px;background:#fefce8;border:1px solid #fde68a;border-radius:12px">';
      ch+='<div style="font-size:14px;font-weight:800;color:#92400e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:12px">✏️ Exercice pratique</div>';
      exos.forEach(ex=>{
        if(ex.situation) ch+='<div style="background:#fff;border-radius:8px;padding:12px;margin-bottom:8px;border-left:4px solid #f59e0b"><strong style="color:#92400e">Mise en situation :</strong> '+escH(ex.situation)+'</div>';
        if(ex.contenu_html) ch+='<div class="rich-content" style="font-size:14px">'+ex.contenu_html+'</div>';
      });
      ch+='</div>';
    }
    container.innerHTML=ch;
    trackLecture(module.id);
  }

  if(onglet==='exercice'){
    const {data:exoMods}=await db.from('exercices_modules').select('*').eq('module_id',module.id).order('ordre');
    const {data:resExo}=(exoMods&&exoMods.length)?{data:[]}:await db.from('ressources_module').select('*').eq('module_id',module.id).eq('type','exercice').limit(1);
    const {data:soum}=await db.from('soumissions_exercices').select('statut,note_admin').eq('matricule',_s.matricule).eq('module_id',module.id).single();
    // Badge notification si exercice corrigé
    if(soum && ['corrige','valide','a_corriger','refuse'].includes(soum.statut)){
      const tabExo = document.querySelector('[onclick*="exercice"]');
      if(tabExo && !tabExo.querySelector('.exo-badge')){
        const badge = document.createElement('span');
        badge.className = 'exo-badge';
        badge.style.cssText = 'background:#E24B4A;color:#fff;border-radius:50%;width:16px;height:16px;font-size:10px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;margin-left:5px;vertical-align:middle';
        badge.textContent = '!';
        tabExo.appendChild(badge);
      }
    }
    let contenu="<p>Exercice en cours de préparation par l'équipe pédagogique.</p>";
    if(exoMods&&exoMods.length){
      contenu=exoMods.map(ex=>{
        let c='';
        if(ex.situation) c+='<div style="background:#fff8e1;border-left:4px solid #f59e0b;padding:14px 16px;border-radius:0 10px 10px 0;margin-bottom:16px"><strong style="color:#92400e">📍 Mise en situation :</strong><br>'+escH(ex.situation)+'</div>';
        c+=ex.contenu_html||('<p><strong>'+escH(ex.titre)+'</strong></p>');
        return c;
      }).join('');
    } else if(resExo&&resExo.length){
      contenu=resExo[0]?.contenu_html||resExo[0]?.contenu_texte||contenu;
    }
    let statusHTML = '';
    if(soum){
      const sc = {
        en_attente   :{cls:'b-gold', t:'⏳ Exercice soumis — en attente de correction'},
        en_correction:{cls:'b-gold', t:'🔍 Exercice en cours de correction par un formateur'},
        valide       :{cls:'b-green',t:'✅ Exercice validé par le formateur'},
        a_corriger   :{cls:'b-red',  t:'🔄 Exercice à corriger — relisez les commentaires'},
        refuse       :{cls:'b-red',  t:'❌ Exercice refusé — veuillez resoummettre'},
        complete     :{cls:'b-green',t:'🌟 Exercice complété avec succès'},
        soumis       :{cls:'b-gold', t:'⏳ Exercice soumis — en attente de correction'},
      };
      const st = sc[soum.statut]||{cls:'b-gold',t:soum.statut};
      statusHTML = `<div class="badge ${st.cls}" style="margin-bottom:16px;padding:10px 16px;border-radius:10px;display:block;font-size:13px">${st.t}${soum.note_admin?`<br><small style="font-weight:400;display:block;margin-top:4px">💬 ${escH(soum.note_admin)}</small>`:''}</div>`;
    }
    container.innerHTML = `<div class="rich-content">
      ${contenu}
      ${statusHTML}
      ${!soum?`
      <div style="margin-top:20px;padding:20px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:12px">
        <label style="display:block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--gris);margin-bottom:8px">Votre réponse</label>
        <textarea id="exReponse" style="width:100%;min-height:160px;padding:14px;border:1.5px solid #e5e7eb;border-radius:10px;font-family:var(--font-body);font-size:16px;resize:vertical;outline:none;line-height:1.7;box-sizing:border-box;-webkit-appearance:none" placeholder="Rédigez votre réponse ici…" onfocus="this.style.borderColor='var(--v3)'" onblur="this.style.borderColor='#e5e7eb'"></textarea>
        <button onclick="soumettreExercice('${module.id}')" style="margin-top:12px;width:100%;background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--w);border:none;border-radius:10px;padding:14px 22px;font-size:15px;font-weight:700;cursor:pointer;font-family:var(--font-body);transition:all .2s;-webkit-tap-highlight-color:transparent" onmouseover="this.style.opacity='.85'" onmouseout="this.style.opacity='1'">📤 Soumettre l'exercice</button>
      </div>`:''}
    </div>`;
  }

  if(onglet==='quiz'){
    // La bonne réponse et l'explication ne sont plus incluses ici : elles ne sont
    // connues qu'après correction par le serveur (fonction soumettre_quiz), pour
    // qu'on ne puisse plus les lire dans le navigateur avant d'avoir répondu.
    const { data:qs } = await db.from('quiz_questions').select('id,module_id,formation_id,question,option_a,option_b,option_c,option_d,ordre,points').eq('module_id',module.id).order('ordre');
    // Vérifier résultat existant
    const { data:prev } = await db.from('resultats_quiz').select('*').eq('matricule',_s.matricule).eq('module_id',module.id).order('created_at',{ascending:false}).limit(1);
    const prevRes = prev?.[0];
    afficherQuiz(qs||[], module.id, prevRes);
  }
}

async function soumettreExercice(moduleId){
  const rep = (document.getElementById('exReponse')?.value||'').trim();
  if(!rep){ toast('⚠️ Rédigez votre réponse avant de soumettre.'); return; }

  const btn = document.querySelector('[onclick*="soumettreExercice"]');
  if(btn){ btn.disabled=true; btn.textContent='⏳ Envoi en cours…'; btn.style.opacity='.7'; }

  try{
    const db = getDBv30();
    const module = _cours.modules[_cours.moduleIdx];

    // 0. Pas de doublon : si la même réponse attend déjà une correction, on ne la renvoie pas
    //    (une apprenante avait envoyé 34 fois la même réponse en octobre 2026).
    try{
      const { data:deja } = await db.from('soumissions_exercices').select('id,reponse_texte,statut').eq('matricule',_s.matricule).eq('module_id',moduleId);
      if((deja||[]).some(x=>(x.statut==='en_attente'||x.statut==='en_correction') && (x.reponse_texte||'').trim()===rep)){
        toast('✅ Cette réponse est déjà envoyée : elle attend la correction de l\'équipe EPPRIDAD.', 5000);
        if(btn){ btn.disabled=false; btn.textContent='📤 Soumettre l\'exercice'; btn.style.opacity='1'; }
        return;
      }
    }catch(_){}

    // 1. Enregistrer la soumission
    await db.from('soumissions_exercices').insert({
      matricule       : _s.matricule,
      formation_id    : _cours.formationId,
      module_id       : moduleId,
      reponse_texte   : rep,
      statut          : 'en_attente',
      date_soumission : new Date().toISOString()
    });

    // 2. Notifier l'admin par email (EmailJS)
    if(typeof emailjs !== 'undefined'){
      const nomApprenant = _s.nom_complet || _s.matricule;
      const titreModule  = module.titre || 'Module';
      emailjs.send('service_5sapdz7','template_6iuy2mm',{
        to_email    : 'eppridad@gmail.com',
        to_name     : 'Administration EPPRIDAD',
        subject     : `📝 Exercice soumis — ${nomApprenant} · ${titreModule}`,
        message_body: `Un exercice a été soumis sur la plateforme EPPRIDAD.\n\nApprenant : ${nomApprenant} (${_s.matricule})\nFormation  : ${_cours.formationId}\nModule     : ${titreModule}\nDate       : ${new Date().toLocaleString('fr-FR')}\n\nConnectez-vous à l'espace admin pour consulter et corriger cet exercice :\nhttps://www.eppridad.com/espace-etudiant.html`
      }).catch(()=>{});
    }

    // 3. Afficher confirmation apprenant
    afficherConfirmationSoumission(nomApprenant||_s.matricule, module.titre);

  }catch(e){
    console.error('soumettreExercice:', e);
    toast('❌ Erreur lors de la soumission. Réessayez.');
    if(btn){ btn.disabled=false; btn.textContent='📤 Soumettre l\'exercice'; btn.style.opacity='1'; }
  }
}

function afficherConfirmationSoumission(nom, titreModule){
  const container = document.getElementById('cours-content');
  if(!container) return;
  container.innerHTML = `<div class="rich-content">
    <div style="background:linear-gradient(135deg,#0b2f25,#16503f);border-radius:16px;padding:36px;text-align:center;color:#fff;border:1px solid rgba(201,168,76,.2)">
      <div style="font-size:56px;margin-bottom:16px">📤</div>
      <h2 style="font-family:'Playfair Display',serif;font-size:24px;color:#C9A84C;margin:0 0 12px">Exercice soumis avec succès !</h2>
      <p style="color:rgba(255,255,255,.8);font-size:15px;line-height:1.7;max-width:480px;margin:0 auto 20px">Votre réponse a été transmise à l'équipe pédagogique EPPRIDAD. Un formateur la corrigera et vous enverra un retour personnalisé.</p>
      <div style="background:rgba(255,255,255,.08);border-radius:12px;padding:16px 20px;margin-bottom:24px;text-align:left;max-width:400px;margin-left:auto;margin-right:auto">
        <div style="font-size:12px;color:rgba(255,255,255,.5);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Détails de la soumission</div>
        <div style="font-size:13px;color:rgba(255,255,255,.8);line-height:2">
          <div>👤 <strong>${escH(nom)}</strong></div>
          <div>📖 <strong>${escH(titreModule||'—')}</strong></div>
          <div>📅 <strong>${new Date().toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'})}</strong></div>
          <div>📊 Statut : <span style="background:rgba(201,168,76,.2);color:#C9A84C;padding:2px 10px;border-radius:6px;font-weight:700">En attente de correction</span></div>
        </div>
      </div>
      <p style="color:rgba(255,255,255,.55);font-size:13px;margin:0 0 20px">Vous serez notifié par email dès que votre exercice sera corrigé.</p>
      <button onclick="switchOnglet('quiz',null)" style="background:var(--or);color:var(--v0);border:none;border-radius:10px;padding:12px 28px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;transition:all .2s" onmouseover="this.style.opacity='.85'" onmouseout="this.style.opacity='1'">
        ➡️ Continuer vers le quiz
      </button>
    </div>
  </div>`;
}

// ── ARCHITECTURE ÉVOLUTIVE IA (désactivée — prête pour activation future) ──
// Pour activer la correction IA Claude, décommenter et implémenter :
// async function _evaluerExerciceIA(prompt){ ... appel Claude API ... }
// async function _afficherFeedbackIA(feedback){ ... rendu résultat ... }

function switchOnglet(ong, btn){
  _cours.onglet = ong;
  document.querySelectorAll('.onglet').forEach(o=>o.classList.remove('active'));
  if(btn) btn.classList.add('active');
  afficherContenu(_cours.modules[_cours.moduleIdx], ong);
}

function afficherQuiz(questions, moduleId, prevRes){
  const container = document.getElementById('module-content');
  if(!questions.length){ container.innerHTML='<div class="quiz-wrap"><div class="quiz-head"><div class="quiz-title">❓ Quiz de validation</div><div class="quiz-sub">Quiz en cours de préparation.</div></div></div>'; return; }
  
  // Si déjà réussi — afficher le résultat
  if(prevRes&&prevRes.reussi){
    container.innerHTML=`<div class="quiz-wrap">
      <div class="quiz-head"><div class="quiz-title">✅ Quiz déjà validé</div><div class="quiz-sub">Félicitations ! Vous avez validé ce module.</div></div>
      <div class="quiz-result" style="display:block">
        <div class="qr-score">${prevRes.score}/${prevRes.score_max}</div>
        <div class="qr-pct">${Math.round(prevRes.pourcentage)}%</div>
        <div class="qr-mention" style="color:var(--ok)">🎉 Module validé !</div>
        <div class="qr-acts">
          <button class="btn-qr btn-qr-next" onclick="marquerTermine('${moduleId}')">Continuer →</button>
        </div>
      </div>
    </div>`;
    return;
  }
  
  _cours.quizRep = {};
  container.innerHTML=`<div class="quiz-wrap">
    <div class="quiz-head"><div class="quiz-title">❓ Quiz de validation</div><div class="quiz-sub">${questions.length} question${questions.length>1?'s':''} · Score minimum 70% · ${prevRes?`Tentative ${(prevRes.tentative||1)+1}`:'Tentative 1'}</div></div>
    ${questions.map((q,i)=>`<div class="quiz-q">
      <div class="quiz-qnum">Question ${i+1} / ${questions.length}</div>
      <div class="quiz-qtext">${escH(q.question)}</div>
      <div class="quiz-opts">
        ${['a','b','c','d'].filter(l=>q['option_'+l]).map(l=>`
        <div class="quiz-opt" id="opt-${q.id}-${l}" onclick="selOpt('${q.id}','${l}')">
          <span class="opt-letter">${l.toUpperCase()}</span><span>${escH(q['option_'+l])}</span>
        </div>`).join('')}
      </div>
      <div class="quiz-expl" id="exp-${q.id}"></div>
    </div>`).join('')}
    <div class="quiz-actions">
      <button class="btn-quiz-val" onclick="validerQuiz(${escH(JSON.stringify(questions))},'${moduleId}')">Valider mes réponses ✅</button>
      <button class="btn-quiz-rev" onclick="chargerModule(${_cours.moduleIdx})">🔄 Revoir le cours</button>
    </div>
    <div class="quiz-result" id="quiz-result"></div>
  </div>`;
}

function selOpt(qId, lettre){
  if(_cours.quizDone) return;
  // Désélectionner autres options de la même question
  document.querySelectorAll(`[id^="opt-${qId}-"]`).forEach(el=>el.classList.remove('selected'));
  document.getElementById(`opt-${qId}-${lettre}`)?.classList.add('selected');
  _cours.quizRep[qId] = lettre;
}

async function validerQuiz(questions, moduleId){
  if(Object.keys(_cours.quizRep).length < questions.length){ toast('⚠️ Répondez à toutes les questions.'); return; }
  _cours.quizDone = true;

  // Le quiz est désormais corrigé PAR LE SERVEUR (fonction soumettre_quiz) : le
  // navigateur ne calcule plus le score lui-même et ne connaît la bonne réponse
  // qu'une fois la correction reçue. Aucune limite de tentatives : l'objectif
  // est de comprendre et réussir, pas de bloquer.
  const token = localStorage.getItem('eppr_session_token_v30');
  const { data, error } = await getDBv30().rpc('soumettre_quiz', {
    p_matricule: _s.matricule, p_token: token, p_module: moduleId, p_reponses: _cours.quizRep
  });
  if(error){
    toast('⚠️ '+(error.message||'Erreur lors de la correction du quiz.'), 5000);
    _cours.quizDone = false;
    return;
  }
  const { score, score_max, pourcentage:pct, reussi, corrections } = data;

  (corrections||[]).forEach(c=>{
    const rep = _cours.quizRep[c.question_id];
    const optEl = document.getElementById(`opt-${c.question_id}-${rep}`);
    const bonEl = document.getElementById(`opt-${c.question_id}-${c.bonne_reponse}`);
    document.querySelectorAll(`[id^="opt-${c.question_id}-"]`).forEach(e=>{ e.classList.add('disabled'); e.onclick=null; });
    if(c.correct){ optEl?.classList.add('correct'); }
    else { optEl?.classList.add('wrong'); bonEl?.classList.add('correct'); }
    const exp = document.getElementById(`exp-${c.question_id}`);
    if(exp&&c.explication){ exp.textContent = (c.correct?'✅ ':'❌ ')+c.explication; exp.classList.add('show'); if(!c.correct)exp.classList.add('wrong-expl'); }
  });

  const resEl = document.getElementById('quiz-result');
  if(resEl){
    resEl.style.display='block';
    let mvHtml = null;
    if(reussi){ try{ mvHtml = await mvRendre(moduleId, score, score_max, pct); }catch(eMv){ console.error('[MV] écran indisponible, ancien affichage :', eMv); } }
    resEl.innerHTML = mvHtml || `
      <div class="qr-score">${score}/${score_max}</div>
      <div class="qr-pct">${pct}%</div>
      <div class="qr-mention" style="color:${reussi?'var(--ok)':'var(--rd)'}">${reussi?'🎉 Module validé !':'❌ Score insuffisant (minimum 70%)'}</div>
      ${reussi?`<p style="color:var(--gris);font-size:13.5px;margin-bottom:16px">Félicitations ! Votre progression a été enregistrée.</p>`:`<p style="color:var(--gris);font-size:13.5px;margin-bottom:16px">Revoyez le cours et réessayez, autant de fois que nécessaire.</p>`}
      <div class="qr-acts">
        ${reussi?`<button class="btn-qr btn-qr-next" onclick="marquerTermine('${moduleId}')">✅ Valider & continuer</button>`:''}
        ${!reussi?`<button class="btn-qr btn-qr-redo" onclick="chargerModule(${_cours.moduleIdx})">🔄 Réessayer</button>`:''}
        <button class="btn-qr btn-qr-redo" onclick="switchOnglet('cours',null);document.querySelectorAll('.onglet').forEach((o,i)=>o.classList.toggle('active',i===0))">📖 Revoir le cours</button>
      </div>`;
    resEl.scrollIntoView({behavior:'smooth'});
    if(reussi) setTimeout(spawnConfettis, 300);
  }
}

async function marquerTermine(moduleId){
  const token = localStorage.getItem('eppr_session_token_v30');
  const { error } = await getDBv30().rpc('marquer_module', { p_matricule:_s.matricule, p_token:token, p_module:moduleId, p_complete:true });
  if(error){ toast('⚠️ '+(error.message||'Erreur lors de la validation du module.'), 5000); return; }
  toast('✅ Module complété !');
  await buildSidebarModules();
  verifierEtAttribuerBadge(_cours.formationId); // badges de progression
  const ni = _cours.moduleIdx+1;
  if(ni<_cours.modules.length) setTimeout(()=>chargerModule(ni), 800);
  else setTimeout(()=>afficherCertificat(), 800);
}


// ── BADGES DE PROGRESSION ────────────────────────────────────
// Déclenché après chaque module validé
// Badges : 1er module ✦ / 50% formation 🌟 / formation terminée 🏆
async function verifierEtAttribuerBadge(formationId){
  try{
    const db = getDBv30();
    const { data:mods } = await db.from('modules_cours').select('id').eq('formation_id', formationId);
    const total = (mods||[]).length;
    if(!total) return;

    const { data:prog } = await db.from('progression_apprenant')
      .select('module_id,complete').eq('matricule', _s.matricule).eq('formation_id', formationId).eq('complete', true);
    const nDone = (prog||[]).length;
    const pct = Math.round(nDone / total * 100);

    let badge = null;
    if(nDone === 1 && pct < 50)         badge = { type:'premier_module', ico:'✦', label:'Premier module complété !', couleur:'#C9A84C' };
    else if(pct >= 50 && pct < 100)     badge = { type:'mi_parcours',    ico:'🌟', label:'Mi-parcours atteint — continuez !', couleur:'#4CAF9A' };
    else if(pct === 100)                 badge = { type:'formation_terminee', ico:'🏆', label:'Formation complétée — félicitations !', couleur:'#FFD700' };

    if(!badge) return;

    afficherBadgeNotification(badge);

    const { data:formation } = await db.from('formations_enligne').select('titre').eq('id', formationId).single();
    try{ await db.from('notifications_etudiant').insert({
      matricule: _s.matricule,
      title: badge.ico + ' ' + badge.label,
      body: formation?.titre || 'Formation EPPRIDAD',
      type: 'badge',
      lu: false,
      date: new Date().toLocaleDateString('fr-FR'),
    }); }catch(_){}
  }catch(e){ console.warn('[badge]', e); } // jamais bloquant
}

function afficherBadgeNotification(badge){
  // Supprimer badge précédent si présent
  document.getElementById('badge-popup')?.remove();

  const pop = document.createElement('div');
  pop.id = 'badge-popup';
  pop.style.cssText = `
    position:fixed;bottom:80px;left:50%;transform:translateX(-50%) translateY(100px);
    z-index:9998;background:linear-gradient(135deg,#0F2818,#1B4D2E);
    border:2px solid ${badge.couleur};border-radius:20px;padding:20px 28px;
    display:flex;align-items:center;gap:16px;
    box-shadow:0 8px 32px rgba(0,0,0,.5);
    transition:transform .4s cubic-bezier(.34,1.56,.64,1),opacity .4s;opacity:0;
    max-width:90vw;
  `;
  pop.innerHTML = `
    <div style="font-size:42px;flex-shrink:0">${badge.ico}</div>
    <div>
      <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:${badge.couleur};margin-bottom:4px">Badge débloqué</div>
      <div style="font-size:15px;font-weight:700;color:#fff">${badge.label}</div>
    </div>
  `;
  document.body.appendChild(pop);
  // Animation entrée
  requestAnimationFrame(()=>{
    pop.style.transform = 'translateX(-50%) translateY(0)';
    pop.style.opacity = '1';
  });
  // Disparition après 4 secondes
  setTimeout(()=>{
    pop.style.transform = 'translateX(-50%) translateY(100px)';
    pop.style.opacity = '0';
    setTimeout(()=>pop.remove(), 400);
  }, 4000);
}

// ── RECOMMANDATIONS ──────────────────────────────────────────
// Affiché en bas du dashboard après les formations actives
// Basé sur : même filière + niveau suivant
async function afficherRecommandations(){
  try{
  const db = getDBv30();

  // 1. Formations déjà accessibles
  const { data:accesRows } = await db.from('acces_formations')
    .select('formation_id').eq('matricule', _s.matricule);
  const idsAcces = new Set((accesRows||[]).map(a => a.formation_id));
  if(!idsAcces.size) return; // pas de formation active → pas de recommandation

  // 2. Récupérer les formations actives avec filière et niveau
  const { data:formationsActives } = await db.from('formations_enligne')
    .select('id,titre,filiere,niveau').in('id', [...idsAcces]);

  // 3. Extraire filières et niveaux de l'apprenant
  const filieres = [...new Set((formationsActives||[]).map(f => f.filiere).filter(Boolean))];
  const niveauxMap = { 'Débutant':'Intermédiaire', 'Intermédiaire':'Avancé', 'Avancé':'Avancé' };
  const niveauxSuivants = [...new Set((formationsActives||[]).map(f => niveauxMap[f.niveau]||'Intermédiaire'))];

  // 4. Chercher des formations recommandées (même filière OU niveau suivant, pas déjà accessibles)
  const { data:toutes } = await db.from('formations_enligne')
    .select('id,titre,emoji,filiere,niveau,duree_heures,prix_fcfa,slug').eq('publie', true);

  const recommandees = (toutes||[]).filter(f =>
    !idsAcces.has(f.id) &&
    (filieres.includes(f.filiere) || niveauxSuivants.includes(f.niveau))
  ).slice(0, 3); // max 3 recommandations

  if(!recommandees.length) return;

  // 5. Afficher dans le dashboard
  const zone = document.getElementById('page-dashboard');
  if(!zone) return;

  const div = document.createElement('div');
  div.id = 'reco-section';
  div.style.cssText = 'margin-top:28px';
  div.innerHTML = `
    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:rgba(255,255,255,.4);margin-bottom:14px">
      🎯 Formations recommandées pour vous
    </div>
    ${recommandees.map(f => {
      const niveauColor = {'Débutant':'#81C784','Intermédiaire':'#FFB74D','Avancé':'#EF9A9A'}[f.niveau]||'#aaa';
      return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:14px 16px;margin-bottom:10px;display:flex;align-items:center;gap:14px">
        <div style="font-size:32px;flex-shrink:0">${f.emoji||'📚'}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:4px">${escH(f.titre)}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${f.filiere?`<span style="font-size:10px;background:rgba(201,168,76,.15);color:var(--or);padding:2px 8px;border-radius:20px">${escH(f.filiere)}</span>`:''}
            <span style="font-size:10px;background:rgba(255,255,255,.08);color:${niveauColor};padding:2px 8px;border-radius:20px">${escH(f.niveau||'')}</span>
            ${f.duree_heures?`<span style="font-size:10px;color:rgba(255,255,255,.4)">⏱ ${f.duree_heures}h</span>`:''}
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div style="font-size:13px;font-weight:800;color:var(--or);margin-bottom:6px">${f.prix_fcfa?fmt(f.prix_fcfa)+' F':'Gratuit'}</div>
          <a href="https://wa.me/${WA_NUM_V30}?text=Bonjour EPPRIDAD, je souhaite m%27inscrire à la formation : ${encodeURIComponent(f.titre)}" target="_blank"
            style="font-size:11px;font-weight:700;background:rgba(37,211,102,.12);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:8px;padding:5px 10px;text-decoration:none;white-space:nowrap">
            💬 S'inscrire
          </a>
        </div>
      </div>`;
    }).join('')}
  `;
  zone.appendChild(div);
  }catch(e){ console.warn('[recommandations]', e); } // jamais bloquant
}

async function trackLecture(moduleId){
  const token = localStorage.getItem('eppr_session_token_v30');
  await getDBv30().rpc('marquer_module', { p_matricule:_s.matricule, p_token:token, p_module:moduleId, p_complete:false }).catch(()=>{});
}

function goModule(dir){
  const ni = _cours.moduleIdx+dir;
  if(ni<0||ni>=_cours.modules.length){ if(dir===1&&ni>=_cours.modules.length) afficherCertificat(); return; }
  chargerModule(ni);
}

// ── CERTIFICAT ───────────────────────────────────────────────
async function afficherCertificat(){
  const container = document.getElementById('module-content');
  // Le certificat est désormais délivré PAR LE SERVEUR (fonction emettre_certificat) :
  // il vérifie lui-même que tous les modules sont réussis, calcule la moyenne, la
  // mention et le numéro. Si un module n'est pas encore réussi, le serveur refuse
  // et on l'affiche clairement au lieu de générer un certificat prématuré.
  const token = localStorage.getItem('eppr_session_token_v30');
  const { data:cert, error } = await getDBv30().rpc('emettre_certificat', {
    p_matricule: _s.matricule, p_token: token, p_formation: _cours.formationId
  });
  if(error){
    container.innerHTML = `<div style="padding:50px 24px;text-align:center">
      <div style="font-size:40px;margin-bottom:14px">🎓</div>
      <div style="font-size:15px;font-weight:700;color:var(--dark,#222);margin-bottom:8px">Certificat pas encore disponible</div>
      <div style="font-size:13px;color:var(--gris)">${escH(error.message||'Terminez tous les modules avec un quiz réussi (70% minimum) pour obtenir votre certificat.')}</div>
    </div>`;
    container.scrollIntoView({behavior:'smooth'});
    return;
  }
  await chargerCachet();
  const nomAffiche = cert.nom_apprenant || _s.nom;
  const dateStr = cert.date_emission ? new Date(cert.date_emission).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}) : '—';
  const formTitre = document.getElementById('cs-formation-titre').textContent;
  const verifyUrl = `https://www.eppridad.com/verifier.html?cert=${encodeURIComponent(cert.numero||'')}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(verifyUrl)}`;
  const certMarkup = buildCertificatMarkup(760, escH(cert.numero||'\u2014'), escH(nomAffiche), escH(formTitre), escH(cert.mention||'Bien'), cert.score_final||0, dateStr, verifyUrl, qrUrl);
  // Les données du certificat sont gardées en mémoire : le bouton n'a plus besoin de les écrire dans son onclick
  // (un nom ou un titre contenant une apostrophe, comme « N'Diaye » ou « l'élevage », cassait le bouton).
  _certAffiche = { num: cert.numero||'', nom: nomAffiche, form: formTitre, mention: cert.mention||'Bien', score: cert.score_final||0, date: dateStr };

  container.innerHTML = `
  <div style="padding:24px 0;display:flex;flex-direction:column;align-items:center">
    ${certMarkup}
    <div class="cert-actions" style="margin-top:20px">
      <button class="btn-cert btn-cert-dl" onclick="imprimerCertificatAffiche()">📄 Télécharger le certificat</button>
      <a href="${waLink(`Bonjour ! J'ai obtenu mon certificat EPPRIDAD N° ${cert.numero} pour la formation "${formTitre}". Mention : ${cert.mention}. Score : ${cert.score_final}%.`)}" target="_blank" class="btn-cert btn-cert-wa">💬 Partager</a>
    </div>
  </div>`;
  spawnConfettis();
  container.scrollIntoView({behavior:'smooth'});
}

// ── GÉNÉRATEUR PARTAGÉ DU CERTIFICAT (utilisé par l'aperçu écran ET l'impression) ──
// cw = largeur du certificat en pixels (le ratio A4 paysage 297/210 est fixe)
// Toutes les chaînes (num,nom,form,mention,date) doivent déjà être échappées HTML par l'appelant.
function buildCertificatMarkup(cw, num, nom, form, mention, score, date, verifyUrl, qrUrl){
  const uid = 'c' + Math.random().toString(36).slice(2,8);

  // Réduction automatique de la taille du texte pour le nom et la formation
  // (le cahier des charges impose de NE JAMAIS casser la mise en page : on rétrécit plutôt que de déplacer les éléments)
  function fitPct(text, basePct, boxPctOfCw, avgCharEm, safetyRatio){
    const plain = String(text||'').replace(/&[a-z]+;/gi,'X'); // approx. les entités HTML comptent pour 1 caractère
    const n = Math.max(plain.length, 1);
    const boxPx = boxPctOfCw * cw;
    const basePx = basePct * cw;
    const estWidth = n * basePx * avgCharEm;
    if(estWidth <= boxPx * safetyRatio) return basePct;
    return Math.max(basePct * (boxPx*safetyRatio) / estWidth, basePct*0.38);
  }
  const namePct = fitPct(nom, 0.033, 0.80, 0.74, 0.84);
  const formPct = fitPct(form, 0.0195, 0.75, 0.70, 0.84);

  const fabricPattern = `<defs><pattern id="fab${uid}" width="8" height="4" patternUnits="userSpaceOnUse"><rect width="8" height="4" fill="#0F2818"/><polygon points="4,0 8,2 4,4 0,2" fill="#C89B3C"/><polygon points="4,1 6,2 4,3 2,2" fill="#8c1c1c"/></pattern></defs><rect width="100" height="4" fill="url(#fab${uid})"/>`;

  return `
  <div class="cert-page-${uid}" style="--cw:${cw}px">
    <style>
      .cert-page-${uid}{position:relative;width:var(--cw);height:calc(var(--cw) * 210 / 297);background:#F7F5EC;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#172019;box-shadow:0 20px 60px rgba(0,0,0,.35);margin:0 auto;border-radius:2px}
      .cert-page-${uid} .frame1{position:absolute;inset:1.7%;border:1.2px solid #0F4D38;pointer-events:none}
      .cert-page-${uid} .frame2{position:absolute;inset:2.25%;border:0.7px solid #C89B3C;pointer-events:none}
      .cert-page-${uid} .corner{position:absolute;width:calc(var(--cw)*0.032);height:calc(var(--cw)*0.032);pointer-events:none}
      .cert-page-${uid} .corner.tl{top:2.7%;left:2.7%;border-top:1.4px solid #0F4D38;border-left:1.4px solid #0F4D38}
      .cert-page-${uid} .corner.tr{top:2.7%;right:2.7%;border-top:1.4px solid #0F4D38;border-right:1.4px solid #0F4D38}
      .cert-page-${uid} .corner.bl{bottom:2.7%;left:2.7%;border-bottom:1.4px solid #0F4D38;border-left:1.4px solid #0F4D38}
      .cert-page-${uid} .corner.br{bottom:2.7%;right:2.7%;border-bottom:1.4px solid #0F4D38;border-right:1.4px solid #0F4D38}
      .cert-page-${uid} .corner-dot{position:absolute;width:calc(var(--cw)*0.008);height:calc(var(--cw)*0.008);background:#C89B3C;transform:rotate(45deg)}
      .cert-page-${uid} .corner.tl .corner-dot{top:-2px;left:-2px}
      .cert-page-${uid} .corner.tr .corner-dot{top:-2px;right:-2px}
      .cert-page-${uid} .corner.bl .corner-dot{bottom:-2px;left:-2px}
      .cert-page-${uid} .corner.br .corner-dot{bottom:-2px;right:-2px}
      .cert-page-${uid} .pagne{position:absolute;left:0;width:100%;height:2.3%;overflow:hidden}
      .cert-page-${uid} .pagne.top{top:0}
      .cert-page-${uid} .pagne.bottom{bottom:0}
      .cert-page-${uid} .pagne svg{display:block;width:100%;height:100%}
      .cert-page-${uid} .pagne-corner{position:absolute;bottom:-3%;right:-3%;width:13%;height:18.4%;transform:rotate(-45deg);overflow:hidden}
      .cert-page-${uid} .pagne-corner svg{width:100%;height:100%;display:block}
      .cert-page-${uid} .logo-img{position:absolute;top:5.3%;left:50%;transform:translateX(-50%);width:12.5%;height:auto}
      .cert-page-${uid} .brand-name{position:absolute;top:20.3%;left:0;width:100%;text-align:center;font-weight:800;font-size:calc(var(--cw)*0.026);letter-spacing:calc(var(--cw)*0.0012);color:#0F4D38}
      .cert-page-${uid} .brand-sub{position:absolute;top:24.3%;left:15%;width:70%;text-align:center;font-weight:700;font-size:calc(var(--cw)*0.0098);letter-spacing:calc(var(--cw)*0.0005);line-height:1.5;color:#0F4D38}
      .cert-page-${uid} .sub-header{position:absolute;top:28.7%;left:0;width:100%;text-align:center;font-weight:700;font-size:calc(var(--cw)*0.009);letter-spacing:calc(var(--cw)*0.002);color:#0F4D38}
      .cert-page-${uid} .cert-title{position:absolute;top:31%;left:0;width:100%;text-align:center;font-family:'Playfair Display',Georgia,serif;font-weight:900;font-size:calc(var(--cw)*0.068);letter-spacing:calc(var(--cw)*0.003);color:#0D4935;line-height:1}
      .cert-page-${uid} .cert-title2{position:absolute;top:39.3%;left:0;width:100%;text-align:center;font-family:'Playfair Display',Georgia,serif;font-weight:700;font-size:calc(var(--cw)*0.0165);letter-spacing:calc(var(--cw)*0.0035);color:#0D4935}
      .cert-page-${uid} .ornament{position:absolute;top:43.3%;left:30%;width:40%;display:flex;align-items:center;justify-content:center;gap:calc(var(--cw)*0.01)}
      .cert-page-${uid} .ornament .l{height:1px;background:#C89B3C;flex:1}
      .cert-page-${uid} .ornament .leaf{font-size:calc(var(--cw)*0.014);flex-shrink:0;color:#C89B3C}
      .cert-page-${uid} .decerne-a{position:absolute;top:46.3%;left:0;width:100%;text-align:center;font-size:calc(var(--cw)*0.0125);color:#3a3a3a}
      .cert-page-${uid} .student-name{position:absolute;top:49.3%;left:10%;width:80%;text-align:center;font-family:'Playfair Display',Georgia,serif;font-weight:600;color:#0D4935;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:calc(var(--cw)*${namePct.toFixed(5)})}
      .cert-page-${uid} .name-line{position:absolute;top:56.3%;left:37.5%;width:25%;height:1px;background:#C89B3C}
      .cert-page-${uid} .course-intro{position:absolute;top:57.6%;left:0;width:100%;text-align:center;font-size:calc(var(--cw)*0.0118);color:#3a3a3a}
      .cert-page-${uid} .course-name{position:absolute;top:61%;left:12.5%;width:75%;text-align:center;font-family:'Playfair Display',Georgia,serif;font-weight:600;letter-spacing:calc(var(--cw)*0.0008);color:#0D4935;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:calc(var(--cw)*${formPct.toFixed(5)})}
      .cert-page-${uid} .mention{position:absolute;top:67%;left:0;width:100%;text-align:center;font-weight:700;font-size:calc(var(--cw)*0.0105);color:#9a7b1f}
      .cert-page-${uid} .date-zone{position:absolute;top:76.5%;left:11%;font-size:calc(var(--cw)*0.0118);color:#172019;text-align:left}
      .cert-page-${uid} .date-zone b{display:block;font-size:calc(var(--cw)*0.0125)}
      .cert-page-${uid} .date-zone .sub{margin-top:3px;color:#333}
      .cert-page-${uid} .qr-zone{position:absolute;top:83%;left:11%;display:flex;align-items:center;gap:calc(var(--cw)*0.01)}
      .cert-page-${uid} .qr-zone img{width:calc(var(--cw)*0.062);height:calc(var(--cw)*0.062);border:1px solid rgba(15,40,24,.15);border-radius:3px;background:#fff;padding:2px}
      .cert-page-${uid} .qr-txt{font-size:calc(var(--cw)*0.0088);color:#333;line-height:1.5}
      .cert-page-${uid} .qr-txt b{display:block;color:#0F4D38;font-size:calc(var(--cw)*0.0092)}
      .cert-page-${uid} .signature-zone{position:absolute;top:71.5%;left:50%;transform:translateX(-50%);text-align:center;width:30%}
      .cert-page-${uid} .sig-img{width:34%;height:auto;display:block;margin:0 auto calc(var(--cw)*0.002)}
      .cert-page-${uid} .sig-line{width:70%;margin:0 auto calc(var(--cw)*0.006);height:1px;background:#0F4D38;opacity:.5}
      .cert-page-${uid} .sig-name{font-weight:700;font-size:calc(var(--cw)*0.0125);color:#172019}
      .cert-page-${uid} .sig-title{font-size:calc(var(--cw)*0.0095);color:#555;margin-top:2px;line-height:1.4}
      .cert-page-${uid} .seal-zone{position:absolute;top:69%;left:84%;width:14%;height:19.8%}
      .cert-page-${uid} .seal-zone svg{position:absolute;top:0;left:0;width:100%;height:100%}
      .cert-page-${uid} .seal-zone img{position:absolute;top:20%;left:20%;width:60%;height:60%;object-fit:contain}
      .cert-page-${uid} .cert-num{position:absolute;top:92%;left:0;width:100%;text-align:center;font-size:calc(var(--cw)*0.0105);color:#333}
      .cert-page-${uid} .cert-num b{color:#0F4D38}
      .cert-page-${uid} .slogan{position:absolute;top:93.2%;left:0;width:100%;text-align:center;font-family:'Playfair Display',Georgia,serif;font-weight:700;font-size:calc(var(--cw)*0.0128);letter-spacing:calc(var(--cw)*0.0012);color:#0F4D38}
      .cert-page-${uid} .tagline{position:absolute;top:95.9%;left:0;width:100%;text-align:center;font-weight:700;font-size:calc(var(--cw)*0.0082);letter-spacing:calc(var(--cw)*0.0015);color:#C89B3C}
    </style>

    <div class="pagne top"><svg viewBox="0 0 100 4" preserveAspectRatio="none">${fabricPattern}</svg></div>
    <div class="pagne bottom"><svg viewBox="0 0 100 4" preserveAspectRatio="none"><rect width="100" height="4" fill="url(#fab${uid})"/></svg></div>

    <div class="frame1"></div>
    <div class="frame2"></div>
    <div class="corner tl"><div class="corner-dot"></div></div>
    <div class="corner tr"><div class="corner-dot"></div></div>
    <div class="corner bl"><div class="corner-dot"></div></div>
    <div class="corner br"><div class="corner-dot"></div></div>
    <div class="pagne-corner"><svg viewBox="0 0 32 4" preserveAspectRatio="none"><rect width="32" height="4" fill="url(#fab${uid})"/></svg></div>

    <img class="logo-img" src="https://www.eppridad.com/images/logo-transparent.png" alt="EPPRIDAD" onerror="this.style.display='none'">
    <div class="brand-name">EPPRIDAD</div>
    <div class="brand-sub">ÉCOLE POLYTECHNIQUE PRIVÉE POUR<br>LE DÉVELOPPEMENT AGRICOLE DURABLE</div>
    <div class="sub-header">FORMATION EN LIGNE &nbsp;•&nbsp; CERTIFICAT PROFESSIONNEL</div>

    <div class="cert-title">CERTIFICAT</div>
    <div class="cert-title2">DE FORMATION</div>
    <div class="ornament"><div class="l"></div><div class="leaf">❖</div><div class="l"></div></div>

    <div class="decerne-a">Ce certificat est décerné à</div>
    <div class="student-name">${nom}</div>
    <div class="name-line"></div>
    <div class="course-intro">pour avoir suivi et achevé avec succès la formation</div>
    <div class="course-name">${form}</div>
    <div class="mention">🏆 Mention ${mention} · Score ${score}%</div>

    <div class="date-zone">
      <b>📍 Fait à Niamey, Niger</b>
      <div class="sub">Le ${date}</div>
    </div>
    <div class="qr-zone">
      <img src="${qrUrl}" alt="QR vérification" crossorigin="anonymous" onerror="this.style.display='none'">
      <div class="qr-txt"><b>Vérifiez l'authenticité</b>www.eppridad.com</div>
    </div>

    <div class="signature-zone">
      ${_cachetDG ? `<img class="sig-img" src="${_cachetDG}" alt="Cachet et signature du Directeur Général">` : ''}
      <div class="sig-line"></div>
      <div class="sig-name">Boukar Laoula</div>
      <div class="sig-title">Directeur Général &amp; Fondateur<br>EPPRIDAD</div>
    </div>

    <div class="seal-zone">
      <svg viewBox="0 0 200 200" xmlns:xlink="http://www.w3.org/1999/xlink">
        <defs>
          <path id="arcTop${uid}" d="M 30,100 A 70,70 0 0 1 170,100" fill="none"/>
          <path id="arcBot${uid}" d="M 18.2,105 A 82,82 0 0 0 181.8,105" fill="none"/>
        </defs>
        <circle cx="100" cy="100" r="96" fill="#fff" stroke="#C89B3C" stroke-width="2"/>
        <circle cx="100" cy="100" r="88" fill="none" stroke="#0F4D38" stroke-width="1"/>
        <circle cx="100" cy="100" r="62" fill="none" stroke="#C89B3C" stroke-width="1.2"/>
        <text font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#0F4D38" letter-spacing="2">
          <textPath href="#arcTop${uid}" xlink:href="#arcTop${uid}" startOffset="50%" text-anchor="middle">EPPRIDAD</textPath>
        </text>
        <text font-family="Arial,sans-serif" font-size="4.6" font-weight="700" fill="#0F4D38" letter-spacing="0.2">
          <textPath href="#arcBot${uid}" xlink:href="#arcBot${uid}" startOffset="50%" text-anchor="middle">ÉCOLE POLYTECHNIQUE PRIVÉE POUR LE DÉVELOPPEMENT AGRICOLE DURABLE</textPath>
        </text>
        <text x="24" y="104" font-size="10" fill="#C89B3C" text-anchor="middle">★</text>
        <text x="176" y="104" font-size="10" fill="#C89B3C" text-anchor="middle">★</text>
        <circle cx="100" cy="100" r="58" fill="#fff" stroke="#0F4D38" stroke-width="1.5"/>
      </svg>
      <img src="https://www.eppridad.com/images/logo-transparent.png" alt="EPPRIDAD" crossorigin="anonymous" onerror="this.style.display='none'">
    </div>

    <div class="cert-num">N° de certificat : <b>${num}</b></div>
    <div class="slogan">FORMER LES BÂTISSEURS DU MONDE RURAL</div>
    <div class="tagline">EXCELLENCE &nbsp;•&nbsp; DISCIPLINE &nbsp;•&nbsp; INNOVATION &nbsp;•&nbsp; ENGAGEMENT</div>
  </div>`;
}

// ── IMPRESSION / TÉLÉCHARGEMENT DU CERTIFICAT ──
// Le certificat s'affiche dans une couche plein écran DE LA PAGE : plus de fenêtre surgissante (elles sont bloquées ou restent
// vides sur téléphone et dans les navigateurs intégrés à WhatsApp / Facebook). L'impression ne garde que le certificat (A4 paysage, 1:1).
const CERT_LARGEUR_A4 = 1122; // 297 mm à 96 dpi
var _certAffiche = null;   // certificat actuellement affiché à l'apprenant (données gardées en mémoire, pas dans le HTML)
function imprimerCertificatAffiche(){
  const c = _certAffiche; if(!c) return;
  imprimerCertificat(c.num, c.nom, c.form, c.mention, c.score, c.date);
}
function fermerCertificatPlein(){
  const ov = document.getElementById('cert-plein'); if(ov) ov.remove();
  document.body.classList.remove('cert-impression');
  document.body.style.overflow = window._certOverflowAvant || '';
  if(window._certResize){ window.removeEventListener('resize', window._certResize); window._certResize = null; }
  if(window._certEchap){ document.removeEventListener('keydown', window._certEchap); window._certEchap = null; }
}
function _certAjuster(){
  const ov = document.getElementById('cert-plein'); if(!ov) return;
  const k = Math.min(1, (window.innerWidth - 24) / CERT_LARGEUR_A4);
  const cadre = ov.querySelector('.cp-cadre'), ech = ov.querySelector('.cp-echelle');
  cadre.style.width = Math.round(CERT_LARGEUR_A4 * k) + 'px';
  cadre.style.height = Math.round(CERT_LARGEUR_A4 * 210 / 297 * k) + 'px';
  ech.style.transform = 'scale(' + k + ')';
}
function chargerHtml2Canvas(){
  return new Promise((ok, ko) => {
    if(window.html2canvas) return ok(window.html2canvas);
    const sc = document.createElement('script');
    sc.src = 'js/vendor/html2canvas-1.4.1.min.js';   // hébergé sur le site : aucun script d'un réseau tiers dans la page connectée
    sc.onload = () => window.html2canvas ? ok(window.html2canvas) : ko(new Error('html2canvas'));
    sc.onerror = () => ko(new Error('chargement'));
    document.head.appendChild(sc);
  });
}
function _certMarkup(num,nom,form,mention,score,date){
  const verifyUrl = `https://www.eppridad.com/verifier.html?cert=${encodeURIComponent(num)}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(verifyUrl)}`;
  return { verifyUrl, html: buildCertificatMarkup(CERT_LARGEUR_A4, escH(num), escH(nom), escH(form), escH(mention), score, escH(date), verifyUrl, qrUrl) };
}
async function telechargerCertificatImage(num,nom,form,mention,score,date,bouton){
  const original = bouton ? bouton.textContent : '';
  let hors = null;
  try{
    if(bouton){ bouton.disabled = true; bouton.textContent = '⏳ Génération…'; }
    const h2c = await chargerHtml2Canvas();
    await chargerCachet();
    hors = document.createElement('div');
    hors.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + CERT_LARGEUR_A4 + 'px';
    hors.innerHTML = _certMarkup(num,nom,form,mention,score,date).html;   // copie à taille réelle, hors écran : capture nette même sur téléphone
    document.body.appendChild(hors);
    const canvas = await h2c(hors.firstElementChild, {backgroundColor:'#ffffff', scale:2, useCORS:true});
    const lien = document.createElement('a');
    lien.download = 'Certificat-EPPRIDAD-' + String(num).replace(/[^A-Za-z0-9_-]/g,'') + '.png';
    lien.href = canvas.toDataURL('image/png');
    document.body.appendChild(lien); lien.click(); lien.remove();
  }catch(e){
    alert("Le téléchargement direct a échoué (connexion internet requise). Utilisez plutôt le bouton Imprimer, puis choisissez « Enregistrer en PDF » comme imprimante.");
  }finally{
    if(hors) hors.remove();
    if(bouton){ bouton.disabled = false; bouton.textContent = original; }
  }
}
async function imprimerCertificat(num,nom,form,mention,score,date){
  await chargerCachet();
  fermerCertificatPlein();
  const { verifyUrl, html } = _certMarkup(num,nom,form,mention,score,date);
  const ov = document.createElement('div');
  ov.id = 'cert-plein'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-label','Certificat EPPRIDAD');
  ov.innerHTML = `<style>
    #cert-plein{position:fixed;inset:0;z-index:2147483000;background:#e9e4d8;overflow:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;align-items:center;padding:12px 12px 28px;font-family:Arial,sans-serif}
    #cert-plein .cp-barre{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:4px 0 12px}
    #cert-plein .cp-barre button{background:#0F4D38;color:#C89B3C;border:none;border-radius:10px;padding:11px 20px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;min-height:44px}
    #cert-plein .cp-barre .cp-sec{background:#fff;color:#0F4D38;border:1px solid #0F4D38}
    #cert-plein .cp-barre button:disabled{opacity:.6;cursor:wait}
    #cert-plein .cp-aide{max-width:640px;text-align:center;font-size:12.5px;color:#4a4a3a;margin:0 0 14px;line-height:1.45}
    #cert-plein .cp-cadre{position:relative;overflow:hidden;flex:none;background:#fff;box-shadow:0 12px 40px rgba(0,0,0,.3)}
    #cert-plein .cp-echelle{position:absolute;top:0;left:0;width:${CERT_LARGEUR_A4}px;transform-origin:top left}
    @media print{
      @page{size:A4 landscape;margin:0}
      html,body.cert-impression{background:#fff!important;margin:0!important;padding:0!important;overflow:visible!important;height:auto!important}
      body.cert-impression > *:not(#cert-plein){display:none!important}
      #cert-plein{position:static!important;display:block!important;overflow:visible!important;background:#fff!important;padding:0!important}
      #cert-plein .no-print{display:none!important}
      #cert-plein .cp-cadre{width:297mm!important;height:210mm!important;box-shadow:none!important;overflow:hidden!important}
      #cert-plein .cp-echelle{transform:none!important}
      #cert-plein [class^="cert-page-"]{box-shadow:none!important}
    }
  </style>
  <div class="cp-barre no-print">
    <button type="button" id="cp-imprimer">🖨️ Imprimer / PDF</button>
    <button type="button" id="cp-image" class="cp-sec">📥 Télécharger (image)</button>
    <button type="button" id="cp-lien" class="cp-sec">🔗 Copier le lien de vérification</button>
    <button type="button" id="cp-fermer" class="cp-sec">✕ Fermer</button>
  </div>
  <p class="cp-aide no-print">Si l'impression ne démarre pas (navigateur intégré à WhatsApp ou Facebook), ouvrez eppridad.com dans <b>Chrome</b> ou <b>Safari</b>, ou utilisez « Télécharger (image) ».</p>
  <div class="cp-cadre"><div class="cp-echelle">${html}</div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#cp-imprimer').addEventListener('click', () => { try{ window.print(); }catch(e){ alert("L'impression n'est pas possible ici. Ouvrez eppridad.com dans Chrome ou Safari."); } });
  ov.querySelector('#cp-image').addEventListener('click', ev => telechargerCertificatImage(num,nom,form,mention,score,date,ev.currentTarget));
  ov.querySelector('#cp-lien').addEventListener('click', () => {
    const ok = () => alert('Lien copié !');
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(verifyUrl).then(ok).catch(() => prompt('Copiez ce lien :', verifyUrl));
    else prompt('Copiez ce lien :', verifyUrl);
  });
  ov.querySelector('#cp-fermer').addEventListener('click', fermerCertificatPlein);
  window._certOverflowAvant = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  document.body.classList.add('cert-impression');
  window._certResize = _certAjuster; window.addEventListener('resize', _certAjuster);
  window._certEchap = e => { if(e.key === 'Escape') fermerCertificatPlein(); }; document.addEventListener('keydown', window._certEchap);
  _certAjuster(); ov.scrollTop = 0;
  ov.querySelector('#cp-imprimer').focus();
}


// ── FONCTIONS ADMIN ET COMPAT (ex-inline HTML) ──
async function loadAdmInscriptions(){
  setTitle('Inscriptions','Administration');
  showPage('page-adm-inscriptions');
  // Injecter le squelette HTML attendu par loadInscriptions() V27
  document.getElementById('page-adm-inscriptions').innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:10px">
      <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w)">✍️ Inscriptions</div>
      <button onclick="loadAdmInscriptions()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:8px 16px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <select id="insc-filter-type" onchange="loadInscriptions&&loadInscriptions()" style="background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
        <option value="">Tous les types</option><option value="diplomante">🎓 Diplômante</option><option value="courte">📜 Courte</option><option value="enligne">💻 En ligne</option><option value="accompagnement">🤝 Accompagnement</option>
      </select>
      <select id="insc-filter-statut" onchange="loadInscriptions&&loadInscriptions()" style="background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
        <option value="">Tous statuts</option><option value="nouveau">🔴 Nouveau</option><option value="en_attente">⏳ En attente de paiement</option><option value="en_cours">🟡 En cours</option><option value="traite">🟢 Traité</option><option value="annule">⚫ Annulé</option>
      </select>
      <div id="inscStatsBar" style="display:flex;gap:8px;flex-wrap:wrap"></div>
    </div>
    <div id="inscriptionsList" style="color:var(--w3);font-size:14px;padding:20px 0;text-align:center">Chargement…</div>`;
  if(typeof loadInscriptions==='function') await loadInscriptions();
}
async function loadAdmComptes(){
  setTitle('Étudiants','Administration'); showPage('page-adm-comptes');
  document.getElementById('page-adm-comptes').innerHTML=`
    <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w);margin-bottom:16px">👥 Étudiants & Comptes</div>
    <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">
      <input id="students-search" type="text" placeholder="Rechercher un étudiant…" onkeyup="loadAdminStudents&&loadAdminStudents()" style="background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:8px;padding:8px 14px;font-size:13px;color:var(--w);font-family:inherit;outline:none;min-width:220px">
      <select id="students-filter" onchange="loadAdminStudents&&loadAdminStudents()" style="background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:8px;padding:8px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
        <option value="">Tous les rôles</option><option value="etudiant">Étudiants</option><option value="enligne">Apprenants en ligne</option><option value="admin">Admin</option>
      </select>
    </div>
    <div id="studentsList">
      <div class="tbl-wrap"><table>
        <thead><tr><th>Matricule</th><th>Nom</th><th>Filière</th><th>Statut</th><th>Actions</th></tr></thead>
        <tbody id="studentsTableBody"><tr><td colspan="5" style="text-align:center;padding:20px;color:var(--w3)">Chargement…</td></tr></tbody>
      </table></div>
    </div>`;
  try{
    const db2=getDBv30();
    // Charger id en plus pour que la fiche notes fonctionne (etudiant_id)
    const etudRes = await adminTable('etudiants').select('id,matricule,nom,prenom,filiere,niveau,classe,actif').limit(500);
    const cptData = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    // Charger aussi scolarite pour affichage correct dans la fiche
    const scolariteTout = await adminTable('scolarite').select('matricule,annee,montant,verse,remise,nette,solde,statut');
    const scolParEleve = {};
    (scolariteTout.data||[]).forEach(l => { const k = l.matricule; if(!scolParEleve[k] || anneeDe(l.annee) > anneeDe(scolParEleve[k].annee)) scolParEleve[k] = l; });
    const scolariteRes = { data: Object.values(scolParEleve) };
    if(!window._adminData) window._adminData={comptes:[],etudiants:[],notes:[],inscriptions:[],commandes:[]};
    window._adminData.etudiants=etudRes.data||[];
    window._adminData.comptes=cptData||[];
    window._adminData.scolarite=scolariteRes.data||[];
    if(typeof loadAdminStudents==='function') await loadAdminStudents();
  }catch(e){ console.error('[V31] loadAdmComptes:',e); document.getElementById('studentsTableBody').innerHTML='<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--rd)">Erreur. <button onclick="loadAdmComptes()" style="color:var(--or);background:none;border:none;cursor:pointer;font-weight:700">Réessayer</button></td></tr>'; }
}

// ── SURCHARGE loadStudentDashboard ───────────────────────────
// Neutralise la version legacy de espace-etudiant.js qui cherche
// des éléments HTML (#dashboardError) qui n'existent plus
async function loadStudentDashboard(matricule){
  // Déléguer à notre loadEtudDashboard qui gère correctement
  if(typeof loadEtudDashboard === 'function') await loadEtudDashboard();
}


// Remplace la version de espace-etudiant.js pour lire la scolarite
// depuis la table scolarite (correcte) et non depuis paiements (vide)
async function impersonateStudent(matricule){
  const data=window._adminData||{};
  const e=(data.etudiants||[]).find(x=>x.matricule===matricule);
  const acc=(data.comptes||[]).find(x=>x.matricule===matricule);

  let modal=document.getElementById('studentProfileModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='studentProfileModal';
    modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9000;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.onclick=function(ev){if(ev.target===modal)modal.remove();};
    document.body.appendChild(modal);
  }

  // Afficher le squelette pendant le chargement
  modal.innerHTML=`<div style="background:var(--v1);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:40px;max-width:520px;width:100%;text-align:center;color:var(--w3)">⏳ Chargement…</div>`;

  // Charger notes ET scolarite en parallèle
  let notes=[], scolariteRow=null, anneeNotes=null, anneeScol=null;
  try{
    const db2=getDBv30();
    const [notesRes, scolariteRes] = await Promise.all([
      e?.id ? adminTable('notes').select('matiere,note,coefficient,semestre,annee_scolaire').eq('etudiant_id',e.id) : Promise.resolve({data:[]}),
      adminTable('scolarite').select('annee,montant,verse,remise,nette,solde,statut').eq('matricule',matricule),
    ]);
    anneeNotes = plusRecente(notesRes.data, 'annee_scolaire');
    notes = lignesAnnee(notesRes.data, 'annee_scolaire', anneeNotes);
    anneeScol = plusRecente(scolariteRes.data, 'annee');
    scolariteRow = lignesAnnee(scolariteRes.data, 'annee', anneeScol)[0] || null;
  }catch(_){}

  // Calculs
  const s1 = notes.find(n=>n.semestre==='S1')?.note;
  const s2 = notes.find(n=>n.semestre==='S2')?.note;
  const ann = notes.find(n=>n.semestre==='Annuel')?.note;
  const moyAff = ann ?? ((s1!=null&&s2!=null) ? ((parseFloat(s1)+parseFloat(s2))/2) : null);

  const montantNet = scolariteRow?.nette ?? (parseInt(e?.scolarite_brute||240000)-parseInt(e?.subvention||0));
  const verse      = scolariteRow?.verse ?? 0;
  const solde      = scolariteRow?.solde ?? (montantNet - verse);
  const stScol     = scolariteRow?.statut ?? '—';

  const expiry    = acc?.expiry_date ? new Date(acc.expiry_date).toLocaleDateString('fr-FR') : 'Illimité';
  const derAcces  = acc?.dernier_acces ? new Date(acc.dernier_acces).toLocaleDateString('fr-FR') : 'Jamais';
  const stCompte  = acc?.statut ?? 'none';
  const stColor   = stCompte==='actif'?'#4caf50':stCompte==='pending'?'#ff9800':'var(--w3)';
  const stLabel   = stCompte==='actif'?'✅ Actif':stCompte==='pending'?'⏳ En attente':'— Aucun';

  const matJS = safeStr(matricule||'');
  const nomJS = safeStr(e?(e.nom+' '+e.prenom):'');

  modal.innerHTML=`
  <div style="background:var(--v1);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:28px 32px;max-width:520px;width:100%;max-height:85vh;overflow-y:auto;position:relative;box-shadow:0 24px 80px rgba(0,0,0,.6)">
    <button onclick="document.getElementById('studentProfileModal').remove()" style="position:absolute;top:16px;right:16px;background:rgba(255,255,255,.08);border:none;color:var(--w2);font-size:18px;width:32px;height:32px;border-radius:8px;cursor:pointer">✕</button>

    <div style="display:flex;align-items:center;gap:16px;margin-bottom:24px">
      <div style="width:52px;height:52px;border-radius:14px;background:linear-gradient(135deg,var(--v3),var(--v4));display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;color:var(--or);flex-shrink:0">${(e?.nom?.[0]||'?').toUpperCase()}</div>
      <div>
        <div style="font-family:var(--font-disp);font-size:20px;font-weight:700;color:var(--w)">${escH(e?e.nom+' '+e.prenom:matricule)}</div>
        <div style="font-size:12px;color:var(--or);font-weight:700;letter-spacing:.5px">${escH(matricule)}</div>
        <div style="font-size:12px;color:var(--w3);margin-top:2px">${escH(e?.filiere||'—')} · ${escH(e?.niveau||'—')} · Classe ${escH(e?.classe||'—')}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:18px">
      <div style="background:rgba(255,255,255,.05);border-radius:12px;padding:14px">
        <div style="font-size:10px;color:var(--w3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:6px">Compte</div>
        <div style="font-size:13px;font-weight:700;color:${stColor}">${stLabel}</div>
        <div style="font-size:11px;color:var(--w3);margin-top:4px">Expiry : ${expiry}</div>
        <div style="font-size:11px;color:var(--w3)">Dernier accès : ${derAcces}</div>
      </div>
      <div style="background:rgba(255,255,255,.05);border-radius:12px;padding:14px">
        <div style="font-size:10px;color:var(--w3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:6px">Moyenne ${escH(anneeNotes||'')}</div>
        <div style="font-size:22px;font-weight:800;color:${moyAff!=null?(moyAff>=10?'#4caf50':'var(--rd)'):'var(--w3)'}">
          ${moyAff!=null ? parseFloat(moyAff).toFixed(2)+'/20' : '—'}
        </div>
        <div style="font-size:11px;color:var(--w3);margin-top:4px">
          ${s1!=null?'S1: '+parseFloat(s1).toFixed(2):''}${s1!=null&&s2!=null?' · ':''}${s2!=null?'S2: '+parseFloat(s2).toFixed(2):''}
        </div>
      </div>
    </div>

    <div style="background:rgba(255,255,255,.05);border-radius:12px;padding:14px;margin-bottom:18px">
      <div style="font-size:10px;color:var(--w3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Scolarité ${escH(anneeScol||'')}</div>
      <div style="display:flex;justify-content:space-between;margin-bottom:6px">
        <span style="font-size:12px;color:var(--w3)">Montant net</span>
        <span style="font-size:12px;font-weight:700;color:var(--w)">${fmt(montantNet)} FCFA</span>
      </div>
      <div style="display:flex;justify-content:space-between;margin-bottom:6px">
        <span style="font-size:12px;color:var(--w3)">Versé</span>
        <span style="font-size:12px;font-weight:700;color:#4caf50">${fmt(verse)} FCFA</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)">
        <span style="font-size:12px;font-weight:700;color:var(--w)">Solde restant</span>
        <span style="font-size:14px;font-weight:800;color:${solde<=0?'#4caf50':'var(--rd)'}">${fmt(Math.max(0,solde))} FCFA</span>
      </div>
      ${stScol!=='—'?`<div style="margin-top:8px;font-size:11px;color:var(--w3)">Statut : <span style="color:var(--or);font-weight:700">${escH(stScol)}</span></div>`:''}
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <button onclick="openIdentifiantsModal('${matJS}','${nomJS}','','')" style="background:rgba(33,150,243,.15);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:10px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🔑 Identifiants</button>
      <button onclick="openValidateModal('${matJS}')" style="background:rgba(255,255,255,.08);color:var(--w);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">✏️ Modifier</button>
      <button onclick="suspendAccount('${matJS}')" style="background:rgba(229,57,53,.12);color:#ef9a9a;border:1px solid rgba(229,57,53,.25);border-radius:10px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">⏸ Suspendre</button>
      <button onclick="document.getElementById('studentProfileModal').remove()" style="background:rgba(255,255,255,.05);color:var(--w3);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">✕ Fermer</button>
    </div>
  </div>`;
}

async function loadAdmFormations(){
  setTitle('Catalogue des formations','Contenu du site'); showPage('page-adm-formations');
  const el = document.getElementById('page-adm-formations');
  el.innerHTML=`
    <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w);margin-bottom:4px">💻 Catalogue des formations</div>
    <div style="font-size:13px;color:var(--w3);margin-bottom:20px">Publiez, dépubliez, prévisualisez comme un apprenant et gérez les modules et PDF. Les accès des apprenants se gèrent dans « Apprenants en ligne ».</div>
    <div style="display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap">
      <button onclick="loadAdmFormations()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:8px 14px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
    </div>

    <div style="font-size:13px;font-weight:800;color:var(--or);text-transform:uppercase;letter-spacing:.8px;margin-bottom:16px">📚 Les formations</div>
    <div id="formationsCatalogList">
      <div style="text-align:center;padding:24px;color:var(--w3)">Chargement…</div>
    </div>`;

  // Charger catalogue avec bouton Prévisualiser
  try{
    const db2 = getDBv30();
    const {data:formations} = await db2.from('formations_enligne').select('*').order('ordre');
    const {data:modules}    = await db2.from('modules_cours').select('id,formation_id,titre,publie').order('ordre');
    const {data:quiz}       = await db2.from('quiz_questions').select('id,formation_id,module_id');
    const {data:acces}      = await db2.from('acces_formations').select('formation_id').eq('actif',true);

    const modByForm = {};
    (modules||[]).forEach(m=>{ if(!modByForm[m.formation_id]) modByForm[m.formation_id]=[]; modByForm[m.formation_id].push(m); });
    const quizByMod = {};
    (quiz||[]).forEach(q=>{ if(!quizByMod[q.module_id]) quizByMod[q.module_id]=0; quizByMod[q.module_id]++; });
    const accesCount = {};
    (acces||[]).forEach(a=>{ accesCount[a.formation_id]=(accesCount[a.formation_id]||0)+1; });

    document.getElementById('formationsCatalogList').innerHTML = (formations||[]).map(f=>{
      const mods = modByForm[f.id]||[];
      const totalMods = mods.length;
      const modsAvecQuiz = mods.filter(m=>quizByMod[m.id]>0).length;
      const nbAcces = accesCount[f.id]||0;
      const pct = totalMods ? Math.round(modsAvecQuiz/totalMods*100) : 0;

      // Indicateurs de complétude
      const indics = [
        {ok: totalMods>=5,      lbl: `${totalMods} module${totalMods>1?'s':''}`,    ico:'📖'},
        {ok: modsAvecQuiz>0,    lbl: `${modsAvecQuiz} quiz`,                        ico:'❓'},
        {ok: nbAcces>0,         lbl: `${nbAcces} apprenant${nbAcces>1?'s':''}`,     ico:'👥'},
        {ok: f.publie,          lbl: f.publie?'Publiée':'Non publiée',              ico: f.publie?'✅':'🔜'},
      ];

      return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:20px;margin-bottom:12px;transition:all .2s" onmouseover="this.style.borderColor='rgba(201,168,76,.3)'" onmouseout="this.style.borderColor='rgba(255,255,255,.1)'">
        <div style="display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap">
          <div style="font-size:36px;flex-shrink:0">${f.emoji||'📚'}</div>
          <div style="flex:1;min-width:200px">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
              <span style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">${escH(f.titre)}</span>
              <span style="background:${f.publie?'rgba(46,125,82,.25)':'rgba(255,255,255,.08)'};color:${f.publie?'#81c784':'rgba(255,255,255,.4)'};font-size:10px;padding:2px 8px;border-radius:6px;font-weight:700">${f.publie?'✅ PUBLIÉE':'🔜 EN CONSTRUCTION'}</span>
            </div>
            <div style="font-size:12px;color:rgba(255,255,255,.45);margin-bottom:10px">${escH(f.filiere||'')} · ${f.duree_heures||'?'}h · <span style="color:var(--or);font-weight:700">${fmt(f.prix_fcfa)} FCFA</span></div>

            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
              ${indics.map(ind=>`<span style="background:${ind.ok?'rgba(46,125,82,.2)':'rgba(255,255,255,.06)'};color:${ind.ok?'#a8e6c0':'rgba(255,255,255,.4)'};border:1px solid ${ind.ok?'rgba(46,125,82,.3)':'rgba(255,255,255,.1)'};border-radius:8px;padding:3px 10px;font-size:11px;font-weight:700">${ind.ico} ${ind.lbl}</span>`).join('')}
            </div>

            ${totalMods>0?`<div style="margin-bottom:4px">
              <div style="display:flex;justify-content:space-between;margin-bottom:3px">
                <span style="font-size:10px;color:rgba(255,255,255,.4)">Modules avec quiz</span>
                <span style="font-size:10px;font-weight:700;color:${pct===100?'#81c784':'rgba(255,255,255,.6)'}">${modsAvecQuiz}/${totalMods} · ${pct}%</span>
              </div>
              <div style="height:3px;background:rgba(255,255,255,.08);border-radius:2px;overflow:hidden">
                <div style="height:100%;width:${pct}%;background:${pct===100?'#81c784':'var(--or)'};border-radius:2px"></div>
              </div>
            </div>`:''}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;flex-shrink:0;min-width:140px">
            <button onclick="previsualiserFormation('${f.id}')"
              style="background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:10px 16px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;text-align:center;transition:all .2s"
              onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''">
              👁 Prévisualiser
            </button>
            <button onclick="togglePublicationFormation('${f.id}',${f.publie})"
              style="background:${f.publie?'rgba(229,57,53,.12)':'rgba(46,125,82,.12)'};color:${f.publie?'#ef9a9a':'#81c784'};border:1px solid ${f.publie?'rgba(229,57,53,.25)':'rgba(46,125,82,.25)'};border-radius:10px;padding:8px 16px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit"
              onmouseover="this.style.opacity='.8'" onmouseout="this.style.opacity='1'">
              ${f.publie?'⏸ Dépublier':'▶ Publier'}
            </button>
            <button onclick="voirModulesFormation('${f.id}','')"
              style="background:rgba(255,255,255,.06);color:rgba(255,255,255,.7);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 16px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit"
              onmouseover="this.style.background='rgba(255,255,255,.1)'" onmouseout="this.style.background='rgba(255,255,255,.06)'">
              ⚙️ Modules & PDF
            </button>
          </div>
        </div>
      </div>`;
    }).join('');
  }catch(e){
    document.getElementById('formationsCatalogList').innerHTML=`<div style="color:#ef9a9a;padding:16px;background:rgba(229,57,53,.1);border-radius:10px">Erreur: ${e.message}</div>`;
  }
}

// Prévisualiser une formation comme apprenant (admin bypass accès)
async function previsualiserFormation(formationId){
  // Récupérer le titre depuis Supabase
  let titre = 'Formation';
  try{
    const {data:f} = await getDBv30().from('formations_enligne').select('titre').eq('id',formationId).single();
    if(f) titre = f.titre;
  }catch(_){}

  // Admin : ouvrir directement sans changer le rôle (la vérification d'accès est déjà bypassée pour admin)
  await ouvrirFormation(formationId, titre);

  // Supprimer l'ancien bandeau si présent puis en ajouter un nouveau
  const old = document.getElementById('preview-banner');
  if(old) old.remove();
  const pageC = document.getElementById('page-cours');
  if(pageC){
    const banner = document.createElement('div');
    banner.id = 'preview-banner';
    banner.style.cssText = 'background:linear-gradient(90deg,var(--v2),var(--v3));color:var(--or);font-size:11px;font-weight:800;text-align:center;padding:6px;letter-spacing:.8px;text-transform:uppercase;flex-shrink:0';
    banner.textContent = '👁 MODE PRÉVISUALISATION ADMIN — Vue identique à celle de l\'apprenant';
    pageC.insertBefore(banner, pageC.firstChild);
  }
}
async function loadAdmExercices(){
  setTitle('Exercices soumis','Administration'); showPage('page-adm-exercices');
  const el = document.getElementById('page-adm-exercices');

  // Réponses rapides prédéfinies
  const REPONSES_RAPIDES = [
    'Très bon travail, exercice validé avec succès. Continuez ainsi !',
    'Bonne réponse dans l\'ensemble, exercice validé. Quelques points à approfondir dans le module suivant.',
    'Réponse correcte mais à approfondir. Relisez la section cas pratique du module.',
    'Bon raisonnement mais certains points restent incomplets. Complétez et resoumettez.',
    'Merci de revoir le module avant une nouvelle soumission. Nous restons disponibles.',
    'Exercice validé avec mention. Excellente compréhension du sujet.',
    'Réponse insuffisante. Merci de relire le module en entier et de retravailler l\'exercice.',
  ];

  const STATUTS = {
    en_attente   : {lbl:'En attente',    bg:'rgba(255,152,0,.2)',   color:'#ffb74d'},
    en_correction: {lbl:'En correction', bg:'rgba(33,150,243,.2)',  color:'#64b5f6'},
    valide       : {lbl:'Validé',        bg:'rgba(46,125,82,.2)',   color:'#81c784'},
    a_corriger   : {lbl:'À corriger',    bg:'rgba(255,87,34,.2)',   color:'#ff8a65'},
    refuse       : {lbl:'Refusé',        bg:'rgba(229,57,53,.2)',   color:'#ef9a9a'},
    complete     : {lbl:'Complété',      bg:'rgba(156,39,176,.2)',  color:'#ce93d8'},
  };

  el.innerHTML=`
    <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w);margin-bottom:4px">📝 Exercices soumis</div>
    <div style="font-size:13px;color:var(--w3);margin-bottom:20px">Consultez, corrigez et répondez aux exercices des apprenants</div>

    <div style="display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap;align-items:center">
      <select id="exo-filtre-statut" onchange="filtrerExercices()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:8px 14px;font-size:13px;color:var(--w2);cursor:pointer;font-family:inherit">
        <option value="">Tous les statuts</option>
        <option value="en_attente">En attente</option>
        <option value="en_correction">En correction</option>
        <option value="valide">Validé</option>
        <option value="a_corriger">À corriger</option>
        <option value="refuse">Refusé</option>
        <option value="complete">Complété</option>
      </select>
      <button onclick="loadAdmExercices()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:8px 14px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
      <div id="exo-stats" style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap"></div>
    </div>

    <div id="exo-list"><div style="text-align:center;padding:32px;color:var(--w3)">Chargement…</div></div>

    <!-- Modal correction -->
    <div id="exo-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:9000;align-items:center;justify-content:center;padding:20px" onclick="if(event.target===this)fermerModalExo()">
      <div style="background:var(--v1);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:0;max-width:680px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 80px rgba(0,0,0,.6)">
        <div id="exo-modal-content"></div>
      </div>
    </div>`;

  // Charger les soumissions
  try{
    const db2 = getDBv30();
    const {data:soums} = await db2.from('soumissions_exercices')
      .select('*').order('date_soumission',{ascending:false}).limit(200);

    // Charger formations et modules pour les noms (+ le lien du guide de chaque module)
    const {data:formations} = await db2.from('formations_enligne').select('id,titre,emoji');
    const {data:modules} = await db2.from('modules_cours').select('id,titre,ordre,pdf_url,video_url');
    // L'énoncé de chaque exercice, pour l'afficher directement dans la fenêtre de correction
    // (évite d'avoir à aller rouvrir le module pour voir la question posée à l'apprenant).
    const comptes = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    const exercices = [];

    const fMap={}; (formations||[]).forEach(f=>fMap[f.id]=f);
    const mMap={}; (modules||[]).forEach(m=>mMap[m.id]=m);
    const eMap={}; (exercices||[]).forEach(e=>{ if(!eMap[e.module_id]) eMap[e.module_id]=e; });
    const cMap={}; (comptes||[]).forEach(c=>cMap[c.matricule]=c);

    window._exoData = {soums:soums||[], fMap, mMap, eMap, cMap, STATUTS, REPONSES_RAPIDES};
    // Les énoncés (longs) arrivent en arrière-plan : la liste s'affiche sans les attendre.
    db2.from('exercices_modules').select('module_id,titre,situation,contenu_html').order('ordre').then(r=>{
      ((r&&r.data)||[]).forEach(x=>{ if(!eMap[x.module_id]) eMap[x.module_id]=x; });
    }).catch(()=>{});

    // Stats
    const stats = {};
    (soums||[]).forEach(s=>{ stats[s.statut]=(stats[s.statut]||0)+1; });
    const statsEl = document.getElementById('exo-stats');
    if(statsEl) statsEl.innerHTML = Object.entries(stats).map(([k,v])=>{
      const st = STATUTS[k]||{lbl:k,bg:'rgba(255,255,255,.06)',color:'var(--w2)'};
      return `<span style="background:${st.bg};color:${st.color};border-radius:8px;padding:4px 12px;font-size:12px;font-weight:700">${st.lbl} : ${v}</span>`;
    }).join('');

    // Badge sidebar
    const nb = (soums||[]).filter(s=>s.statut==='en_attente').length;
    const badge = document.getElementById('exercBadge');
    if(badge){ badge.textContent=nb; badge.style.display=nb>0?'':'none'; }

    rendreListeExercices(soums||[], fMap, mMap, cMap, STATUTS);

  }catch(e){
    document.getElementById('exo-list').innerHTML=`<div style="color:#ef9a9a;padding:16px;background:rgba(229,57,53,.1);border-radius:10px">Erreur: ${e.message}</div>`;
  }
}

function filtrerExercices(){
  if(!window._exoData) return;
  const {soums,fMap,mMap,cMap,STATUTS} = window._exoData;
  const filtreStatut = document.getElementById('exo-filtre-statut')?.value||'';
  const filtered = filtreStatut ? soums.filter(s=>s.statut===filtreStatut) : soums;
  rendreListeExercices(filtered, fMap, mMap, cMap, STATUTS);
}

function rendreListeExercices(soums, fMap, mMap, cMap, STATUTS){
  const el = document.getElementById('exo-list');
  if(!el) return;
  if(!soums.length){ el.innerHTML='<div style="text-align:center;padding:40px;color:var(--w3);font-size:15px">Aucun exercice soumis pour le moment.</div>'; return; }

  el.innerHTML = soums.map(s=>{
    const f = fMap[s.formation_id]||{titre:'Formation inconnue',emoji:'📚'};
    const m = mMap[s.module_id]||{titre:'Module inconnu',ordre:'?'};
    const c = cMap[s.matricule]||{nom_complet:s.matricule};
    const st = STATUTS[s.statut]||{lbl:s.statut,bg:'rgba(255,255,255,.06)',color:'var(--w2)'};
    const date = s.date_soumission ? new Date(s.date_soumission).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';
    const apercu = (s.reponse_texte||'').substring(0,120);

    return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:18px 20px;margin-bottom:10px;transition:all .2s" onmouseover="this.style.borderColor='rgba(201,168,76,.3)'" onmouseout="this.style.borderColor='rgba(255,255,255,.09)'">
      <div style="display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:200px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <span style="font-weight:800;font-size:14px;color:#fff">${escH(c.nom_complet||s.matricule)}</span>
            <span style="font-size:11px;color:var(--or);font-weight:700">${escH(s.matricule)}</span>
            <span style="background:${st.bg};color:${st.color};font-size:10px;padding:2px 10px;border-radius:8px;font-weight:700">${st.lbl}</span>
          </div>
          <div style="font-size:12px;color:rgba(255,255,255,.6);margin-bottom:6px">${f.emoji} ${escH(f.titre)} · Module ${m.ordre} : ${escH(m.titre)}</div>
          <div style="font-size:12px;color:rgba(255,255,255,.4);margin-bottom:8px">📅 ${date}</div>
          ${apercu?`<div style="font-size:12px;color:rgba(255,255,255,.55);background:rgba(255,255,255,.04);border-radius:8px;padding:8px 12px;border-left:3px solid rgba(255,255,255,.1);font-style:italic">"${escH(apercu)}${s.reponse_texte?.length>120?'…':''}"</div>`:''}
          ${s.note_admin?`<div style="font-size:12px;color:#90caf9;margin-top:8px;background:rgba(25,118,210,.1);border-radius:8px;padding:6px 12px">💬 ${escH(s.note_admin)}</div>`:''}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0">
          <button onclick="ouvrirCorrectionExo('${s.id}')" style="background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">✏️ Corriger</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

async function ouvrirCorrectionExo(soumId){
  const {soums,fMap,mMap,eMap,cMap,STATUTS,REPONSES_RAPIDES} = window._exoData||{};
  const s = (soums||[]).find(x=>x.id===soumId);
  if(!s) return;

  const f = fMap[s.formation_id]||{titre:'Formation inconnue',emoji:'📚'};
  const m = mMap[s.module_id]||{titre:'Module inconnu',ordre:'?'};
  const ex = (eMap||{})[s.module_id]||null;
  const c = cMap[s.matricule]||{nom_complet:s.matricule};
  const date = s.date_soumission ? new Date(s.date_soumission).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';

  // Mettre en correction automatiquement si en_attente
  if(s.statut==='en_attente'){
    try{ await getDBv30().from('soumissions_exercices').update({statut:'en_correction'}).eq('id',soumId); s.statut='en_correction'; }catch(_){}
  }


  document.getElementById('exo-modal-content').innerHTML = `
    <!-- Header modal -->
    <div style="background:linear-gradient(135deg,#0b2f25,#16503f);padding:24px 28px;border-radius:20px 20px 0 0;border-bottom:1px solid rgba(255,255,255,.1)">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:700;color:var(--or)">✏️ Correction de l'exercice</div>
        <button onclick="fermerModalExo()" style="background:rgba(255,255,255,.08);border:none;color:var(--w2);font-size:18px;width:32px;height:32px;border-radius:8px;cursor:pointer">✕</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px">
        <div style="color:rgba(255,255,255,.7)">👤 <strong style="color:#fff">${escH(c.nom_complet||s.matricule)}</strong></div>
        <div style="color:rgba(255,255,255,.7)">🪪 <strong style="color:var(--or)">${escH(s.matricule)}</strong></div>
        <div style="color:rgba(255,255,255,.7)" colspan="2">${f.emoji} <strong style="color:#fff">${escH(f.titre)}</strong> · Module ${m.ordre}</div>
        <div style="color:rgba(255,255,255,.7)">📅 <strong style="color:#fff">${date}</strong></div>
      </div>
    </div>

    ${(m.pdf_url||m.video_url) ? `<!-- Guide du module (lien direct, plus besoin d'aller le rechercher) -->
    <div style="padding:16px 28px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;gap:10px;flex-wrap:wrap">
      ${m.pdf_url?`<a href="${escH(m.pdf_url)}" target="_blank" style="display:inline-flex;align-items:center;gap:8px;background:rgba(33,150,243,.12);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:9px;padding:8px 14px;font-size:12.5px;font-weight:700;text-decoration:none;font-family:inherit">📄 Ouvrir le guide du module</a>`:''}
      ${m.video_url?`<a href="${escH(m.video_url)}" target="_blank" style="display:inline-flex;align-items:center;gap:8px;background:rgba(33,150,243,.12);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:9px;padding:8px 14px;font-size:12.5px;font-weight:700;text-decoration:none;font-family:inherit">🎬 Vidéo du module</a>`:''}
    </div>` : ''}

    ${ex ? `<!-- Énoncé de l'exercice -->
    <div style="padding:24px 28px;border-bottom:1px solid rgba(255,255,255,.08)">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:rgba(255,255,255,.4);margin-bottom:10px">📋 Énoncé de l'exercice${ex.titre?` — ${escH(ex.titre)}`:''}</div>
      <div style="background:rgba(201,168,76,.06);border:1px solid rgba(201,168,76,.2);border-radius:12px;padding:16px;font-size:13.5px;color:rgba(255,255,255,.85);line-height:1.7;max-height:260px;overflow-y:auto">${ex.contenu_html || escH(ex.situation||'').replace(/\n/g,'<br>')}</div>
    </div>` : ''}

    <!-- Réponse apprenant -->
    <div style="padding:24px 28px;border-bottom:1px solid rgba(255,255,255,.08)">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:rgba(255,255,255,.4);margin-bottom:10px">Réponse de l'apprenant</div>
      <div style="background:rgba(255,255,255,.04);border-radius:12px;padding:16px;font-size:14px;color:rgba(255,255,255,.8);line-height:1.7;max-height:200px;overflow-y:auto;border:1px solid rgba(255,255,255,.08)">${escH(s.reponse_texte||'—').replace(/\n/g,'<br>')}</div>
    </div>

    <!-- Correction -->
    <div style="padding:24px 28px">
      <!-- Statut -->
      <div style="margin-bottom:16px">
        <label style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:8px">Nouveau statut</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${Object.entries(STATUTS).map(([k,v])=>`<button onclick="selStatutExo('${k}',this)" data-statut="${k}" style="background:${s.statut===k?v.bg:'rgba(255,255,255,.06)'};color:${s.statut===k?v.color:'rgba(255,255,255,.5)'};border:1px solid ${s.statut===k?v.color:'rgba(255,255,255,.1)'};border-radius:8px;padding:6px 12px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;transition:all .2s">${v.lbl}</button>`).join('')}
        </div>
      </div>

      <!-- Note -->
      <div style="margin-bottom:16px">
        <label style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:8px">Note (optionnel)</label>
        <div style="display:flex;align-items:center;gap:10px">
          <input type="number" id="exo-note" min="0" max="20" placeholder="0-20" style="width:80px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:8px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none">
          <span style="color:rgba(255,255,255,.4);font-size:13px">/20</span>
        </div>
      </div>

      <!-- Réponses rapides -->
      <div style="margin-bottom:12px">
        <label style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:8px">Réponses rapides</label>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${REPONSES_RAPIDES.map((r,i)=>`<button onclick="utiliserReponseRapide(${i})" style="background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px 14px;font-size:12px;color:rgba(255,255,255,.7);cursor:pointer;text-align:left;font-family:inherit;transition:all .2s" onmouseover="this.style.background='rgba(255,255,255,.1)'" onmouseout="this.style.background='rgba(255,255,255,.05)'">${escH(r)}</button>`).join('')}
        </div>
      </div>

      <!-- Commentaire personnalisé -->
      <div style="margin-bottom:20px">
        <label style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:8px">Commentaire personnalisé</label>
        <textarea id="exo-commentaire" style="width:100%;min-height:100px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:12px;padding:12px 14px;font-size:14px;color:#fff;font-family:inherit;resize:vertical;outline:none;line-height:1.6;box-sizing:border-box" placeholder="Écrivez votre correction personnalisée…" onfocus="this.style.borderColor='var(--or)'" onblur="this.style.borderColor='rgba(255,255,255,.15)'">${escH(s.note_admin||'')}</textarea>
      </div>

      <!-- Boutons d'action -->
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="sauvegarderCorrectionExo('${soumId}','${safeStr(s.matricule)}','${safeStr(f.titre)}','${safeStr(m.titre)}')" style="background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:10px 20px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;flex:1">
          💾 Sauvegarder
        </button>
        <button onclick="sauvegarderEtEnvoyerEmail('${soumId}','${safeStr(s.matricule)}','${safeStr(f.titre)}','${safeStr(m.titre)}')" style="background:rgba(33,150,243,.2);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:10px;padding:10px 20px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;flex:1">
          ✉️ Sauvegarder + Email
        </button>
        <button onclick="sauvegarderEtEnvoyerWhatsApp('${soumId}','${safeStr(s.matricule)}','${safeStr(c.nom_complet||s.matricule)}','${safeStr(f.titre)}','${safeStr(m.titre)}')" style="background:rgba(37,211,102,.12);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:10px;padding:10px 16px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
          💬 Sauvegarder + WhatsApp
        </button>
      </div>
    </div>`;

  window._exoCorrectionStatut = s.statut;
  document.getElementById('exo-modal').style.display='flex';
  // Définir la note après rendu pour éviter le warning input[type=number]
  const noteInput = document.getElementById('exo-note');
  if(noteInput && s.note != null) noteInput.value = s.note;
}

function selStatutExo(statut, btn){
  window._exoCorrectionStatut = statut;
  document.querySelectorAll('[data-statut]').forEach(b=>{
    const k = b.dataset.statut;
    const st = (window._exoData?.STATUTS||{})[k]||{bg:'rgba(255,255,255,.06)',color:'rgba(255,255,255,.5)'};
    const actif = k===statut;
    b.style.background = actif ? st.bg : 'rgba(255,255,255,.06)';
    b.style.color = actif ? st.color : 'rgba(255,255,255,.5)';
    b.style.borderColor = actif ? st.color : 'rgba(255,255,255,.1)';
  });
}

function utiliserReponseRapide(idx){
  const r = (window._exoData?.REPONSES_RAPIDES||[])[idx];
  if(!r) return;
  const ta = document.getElementById('exo-commentaire');
  if(ta) ta.value = r;
}

async function sauvegarderCorrectionExo(soumId, matricule, formationTitre, moduleTitre){
  const statut = window._exoCorrectionStatut||'valide';
  const note = document.getElementById('exo-note')?.value||null;
  const commentaire = document.getElementById('exo-commentaire')?.value||'';
  try{
    await getDBv30().from('soumissions_exercices').update({
      statut,
      note_admin: commentaire||null,
      note: note ? parseFloat(note) : null,
      date_correction: new Date().toISOString()
    }).eq('id',soumId);

    // Créer une notification pour l'apprenant
    const msgStatut = {
      valide     : '✅ Votre exercice a été validé',
      corrige    : '📝 Votre exercice a été corrigé',
      a_corriger : '🔄 Votre exercice nécessite des corrections',
      refuse     : '❌ Votre exercice a été refusé',
    }[statut] || '📝 Votre exercice a été corrigé';
    const bodyNotif = commentaire
      ? `${moduleTitre} — ${formationTitre}\n💬 ${commentaire}${note?` (Note : ${note}/20)`:''}`
      : `${moduleTitre} — ${formationTitre}${note?` (Note : ${note}/20)`:''}`;
    try{ await getDBv30().from('notifications_etudiant').insert({
      matricule,
      title: msgStatut,
      body: bodyNotif,
      type: 'exercice',
      lu: false,
      date: new Date().toLocaleDateString('fr-FR'),
    }); }catch(e){ console.warn('[notif exercice]', e); }

    toast('✅ Correction sauvegardée — apprenant notifié');
    fermerModalExo();
    loadAdmExercices();
  }catch(e){ toast('❌ Erreur: '+e.message); }
}

async function sauvegarderEtEnvoyerEmail(soumId, matricule, formationTitre, moduleTitre){
  // On capture le commentaire et la note AVANT la sauvegarde : sauvegarderCorrectionExo()
  // ferme la fenêtre de correction, donc lire ces champs après coup renvoyait toujours
  // du vide, et l'email envoyait systématiquement un texte générique au lieu du vrai
  // commentaire écrit par l'admin.
  const commentaire = document.getElementById('exo-commentaire')?.value||'Votre exercice a été corrigé.';
  const note = document.getElementById('exo-note')?.value;
  await sauvegarderCorrectionExo(soumId, matricule, formationTitre, moduleTitre);
  if(typeof emailjs !== 'undefined'){
    const tousComptes = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    const compte = (tousComptes||[]).find(c=>c.matricule===matricule);
    if(compte?.email){
      emailjs.send('service_5sapdz7','template_6iuy2mm',{
        to_email    : compte.email,
        to_name     : compte.nom_complet||matricule,
        subject     : `📝 Votre exercice a été corrigé — ${formationTitre}`,
        message_body: `Bonjour ${compte.nom_complet||matricule},\n\nVotre exercice du module "${moduleTitre}" (${formationTitre}) vient d'être corrigé par l'équipe pédagogique EPPRIDAD.\n\n${note?`Note : ${note}/20\n\n`:''}Commentaire du formateur :\n${commentaire}\n\nConnectez-vous à votre espace apprenant pour consulter votre progression :\nhttps://www.eppridad.com/espace-etudiant.html\n\nBonne continuation,\nL'équipe EPPRIDAD\n📞 +227 99 85 15 32`
      }).then(()=>toast('✉️ Email envoyé à '+compte.email)).catch(()=>toast('⚠️ Correction sauvegardée, email échoué'));
    }
  }
}



async function sauvegarderEtEnvoyerWhatsApp(soumId, matricule, nomComplet, formationTitre, moduleTitre){
  // Même principe que pour l'email : on capture tout AVANT que la sauvegarde
  // ne ferme la fenêtre de correction.
  const statut = window._exoCorrectionStatut||'valide';
  const commentaire = document.getElementById('exo-commentaire')?.value||'Votre exercice a été corrigé.';
  const note = document.getElementById('exo-note')?.value;

  await sauvegarderCorrectionExo(soumId, matricule, formationTitre, moduleTitre);

  const tousComptes = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
  const compte = (tousComptes||[]).find(c=>c.matricule===matricule);
  // Numéro réel de l'apprenant (retrouvé via son email) : avant, ce bouton envoyait
  // vers le numéro de l'école elle-même, avec un message qui ne contenait ni le
  // commentaire ni la note — juste le nom de la formation et du module.
  const telApprenant = await rechercherTelephoneApprenant(matricule, compte?.email);
  if(!telApprenant){ toast('⚠️ Correction enregistrée, mais aucun numéro trouvé pour prévenir l\'apprenant par WhatsApp.', 5000); return; }

  const msgStatut = {
    valide     : '✅ Votre exercice a été validé',
    corrige    : '📝 Votre exercice a été corrigé',
    a_corriger : '🔄 Votre exercice nécessite des corrections',
    refuse     : '❌ Votre exercice a été refusé',
  }[statut] || '📝 Votre exercice a été corrigé';

  const msg = `Bonjour ${nomComplet} 👋\n\n${msgStatut} — ${formationTitre} · ${moduleTitre}\n\n💬 ${commentaire}${note?`\n\nNote : ${note}/20`:''}\n\n📚 Votre espace EPPRIDAD :\nhttps://www.eppridad.com/espace-etudiant.html\n📞 +227 99 85 15 32`;
  window.open(`https://wa.me/${normaliserTel(telApprenant)}?text=${encodeURIComponent(msg)}`, '_blank');
}

async function marquerNotifLue(notifId){
  await getDBv30().from('notifications_etudiant').update({lu:true}).eq('id',notifId).catch(()=>{});
  const bloc = document.querySelector(`[onclick="marquerNotifLue(${notifId})"]`)?.closest('div[style]');
  if(bloc) bloc.style.opacity='0.4';
  // Si toutes lues → masquer le bandeau
  const restants = document.querySelectorAll('#notifs-bandeau button[onclick^="marquerNotifLue"]');
  const encoreVisibles = Array.from(restants).filter(b=>b.closest('div[style]')?.style.opacity!=='0.4');
  if(!encoreVisibles.length){
    const bandeau = document.getElementById('notifs-bandeau');
    if(bandeau) bandeau.style.display='none';
  }
}


async function envoyerMessageApprenant(matricule, nomComplet){
  const modal = document.createElement('div');
  modal.style.cssText='position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML=`
    <div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:480px;width:100%;padding:24px">
      <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:700;color:#fff;margin-bottom:4px">💬 Message à ${escH(nomComplet)}</div>
      <div style="font-size:12px;color:rgba(255,255,255,.4);margin-bottom:18px">${escH(matricule)}</div>

      <div style="margin-bottom:12px">
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Titre du message</label>
        <input id="msg-titre" type="text" placeholder="Ex: Résultat de votre exercice" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px 14px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
      </div>

      <div style="margin-bottom:12px">
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Message</label>
        <textarea id="msg-body" rows="4" placeholder="Votre message pour l'apprenant…" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px 14px;font-size:14px;color:#fff;font-family:inherit;outline:none;resize:vertical;box-sizing:border-box"></textarea>
      </div>

      <div style="display:flex;gap:8px;margin-top:4px">
        <button onclick="this.closest('div[style*=fixed]').remove()" style="flex:1;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:11px;font-size:13px;font-weight:700;color:rgba(255,255,255,.6);cursor:pointer;font-family:inherit">Annuler</button>
        <button onclick="confirmerMessageApprenant('${safeStr(matricule)}','${safeStr(nomComplet)}')" style="flex:2;background:linear-gradient(135deg,var(--v3),var(--v4));border:none;border-radius:10px;padding:11px;font-size:13px;font-weight:700;color:#fff;cursor:pointer;font-family:inherit">📨 Envoyer dans l'espace</button>
        <button onclick="envoyerViaWhatsApp('${safeStr(matricule)}','${safeStr(nomComplet)}')" style="flex:2;background:rgba(37,211,102,.12);border:1px solid rgba(37,211,102,.3);border-radius:10px;padding:11px;font-size:13px;font-weight:700;color:#25D366;cursor:pointer;font-family:inherit">💬 WhatsApp</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e=>{ if(e.target===modal) modal.remove(); });
  document.getElementById('msg-titre')?.focus();
}

async function confirmerMessageApprenant(matricule, nomComplet){
  const titre = document.getElementById('msg-titre')?.value?.trim();
  const body  = document.getElementById('msg-body')?.value?.trim();
  if(!titre || !body){ toast('⚠️ Titre et message requis'); return; }
  try{
    await getDBv30().from('notifications_etudiant').insert({
      matricule,
      title: titre,
      body,
      type: 'message',
      lu: false,
      date: new Date().toLocaleDateString('fr-FR'),
    });
    document.querySelector('div[style*="position:fixed"][style*="9999"]')?.remove();
    toast('✅ Message envoyé dans l\'espace de '+nomComplet);
  }catch(e){ toast('❌ Erreur: '+e.message); }
}

async function envoyerViaWhatsApp(matricule, nomComplet){
  const titre = document.getElementById('msg-titre')?.value?.trim()||'';
  const body  = document.getElementById('msg-body')?.value?.trim()||'';
  const tousComptes = await adminApi('lister_comptes',{}).then(r=>r.data||[]).catch(()=>[]);
  const compte = tousComptes.find(c=>c.matricule===matricule);
  // Numéro réel de l'apprenant : avant, ce bouton ouvrait toujours une discussion
  // avec le numéro de l'école elle-même au lieu de l'apprenant.
  const telApprenant = await rechercherTelephoneApprenant(matricule, compte?.email);
  if(!telApprenant){ toast('⚠️ Aucun numéro trouvé pour cet apprenant.', 4000); return; }
  const msg = `Bonjour ${nomComplet} 👋%0A%0A${titre ? titre+'%0A%0A':''}${body}%0A%0A📚 Votre espace EPPRIDAD :%0Ahttps://www.eppridad.com/espace-etudiant.html%0A📞 +227 99 85 15 32`;
  window.open(`https://wa.me/${normaliserTel(telApprenant)}?text=${msg}`, '_blank');
}

async function loadAdmFinances(){ goto('page-adm-stats'); }

function fermerModalExo(){
  const m = document.getElementById('exo-modal');
  if(m) m.style.display='none';
}



async function loadAdmDocs(){
  setTitle('Bibliothèque','Contenu du site'); showPage('page-adm-docs');
  const el = document.getElementById('page-adm-docs');
  const champ = 'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:10px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none;width:100%;box-sizing:border-box';
  el.innerHTML = `
    <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w);margin-bottom:4px">📚 Bibliothèque</div>
    <div style="font-size:13px;color:var(--w3);margin-bottom:18px">Documents mis à disposition dans l'espace des élèves et des apprenants (cours, fiches techniques, guides).</div>
    <div style="background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:18px;margin-bottom:22px">
      <div style="font-weight:700;color:var(--or);margin-bottom:12px">➕ Ajouter un document</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <input id="bibTitre" placeholder="Titre du document *" style="${champ}">
        <select id="bibPublic" style="${champ}">
          <option value="etudiant">🎓 Élèves diplômants</option>
          <option value="enligne">💻 Apprenants en ligne</option>
          <option value="gratuit">🌍 Tout le monde (public)</option>
        </select>
        <input id="bibFiliere" placeholder="Filière ou formation (optionnel)" style="${champ}">
        <input id="bibDesc" placeholder="Description courte (optionnel)" style="${champ}">
        <input id="bibFichier" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png" style="${champ}">
        <input id="bibUrl" placeholder="…ou collez un lien (Google Drive, YouTube, site)" style="${champ}">
      </div>
      <button onclick="ajouterDocBibliotheque()" style="margin-top:12px;background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:11px 18px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">📤 Publier le document</button>
      <div id="bibMsg" style="font-size:13px;margin-top:10px;display:none"></div>
    </div>
    <div id="bibListe" style="color:var(--w3)">Chargement…</div>`;
  await rafraichirBibliotheque();
}

async function rafraichirBibliotheque(){
  const liste = document.getElementById('bibListe'); if(!liste) return;
  const pub = {gratuit:'🌍 Public', etudiant:'🎓 Élèves', enligne:'💻 En ligne', premium:'⭐ Communauté'};
  try{
    const { data, error } = await getDBv30().from('cours_documents').select('*').order('created_at',{ascending:false}).limit(300);
    if(error) throw error;
    const docs = data||[];
    liste.innerHTML = docs.length ? `<div style="font-size:12px;color:var(--w3);margin-bottom:8px">${docs.length} document${docs.length>1?'s':''}</div>` + docs.map(d=>`
      <div style="display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:12px;padding:12px 14px;margin-bottom:8px">
        <div style="font-size:24px">📄</div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;color:var(--w);font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escH(d.titre||'Sans titre')}</div>
          <div style="font-size:11.5px;color:var(--w3)">${pub[d.categorie]||escH(d.categorie||'—')}${d.filiere?' · '+escH(d.filiere):''} · ⬇ ${d.telechargements||0} · ${d.publie===false?'⏸ Masqué':'✅ Visible'}</div>
        </div>
        ${d.fichier_url?`<a href="${escH(d.fichier_url)}" target="_blank" rel="noopener" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 10px;color:var(--w2);font-size:12px;text-decoration:none">👁 Ouvrir</a>`:''}
        <button onclick="basculerDocBibliotheque('${safeStr(d.id)}',${d.publie===false?'true':'false'})" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:7px 10px;color:var(--w2);font-size:12px;cursor:pointer;font-family:inherit">${d.publie===false?'▶ Afficher':'⏸ Masquer'}</button>
        <button onclick="supprimerDocBibliotheque('${safeStr(d.id)}')" style="background:rgba(229,57,53,.12);border:1px solid rgba(229,57,53,.25);border-radius:8px;padding:7px 10px;color:#ef9a9a;font-size:12px;cursor:pointer;font-family:inherit">🗑</button>
      </div>`).join('') : '<div style="padding:16px;color:var(--w3)">Aucun document pour le moment. Ajoutez le premier avec le formulaire ci-dessus.</div>';
  }catch(e){ liste.innerHTML = `<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`; }
}

async function ajouterDocBibliotheque(){
  const msg = document.getElementById('bibMsg');
  const dire = (t,c)=>{ msg.textContent=t; msg.style.color=c||'var(--w2)'; msg.style.display='block'; };
  const titre = document.getElementById('bibTitre').value.trim();
  const fichier = document.getElementById('bibFichier').files[0];
  let url = document.getElementById('bibUrl').value.trim();
  if(!titre) return dire('❌ Le titre est requis.','#ef9a9a');
  if(!fichier && !url) return dire('❌ Choisissez un fichier ou collez un lien.','#ef9a9a');
  try{
    let type = 'lien';
    if(fichier){
      if(fichier.size > 25*1024*1024) return dire('❌ Fichier trop lourd (25 Mo au maximum).','#ef9a9a');
      dire('⏳ Envoi du fichier…');
      const ext = (fichier.name.split('.').pop()||'pdf').toLowerCase();
      url = await sbUpload('media', 'bibliotheque/'+Date.now()+'_'+Math.random().toString(36).slice(2,7)+'.'+ext, fichier);
      type = ext;
    }
    dire('⏳ Enregistrement…');
    const { error } = await adminContenu('cours_documents').insert({
      titre, description: document.getElementById('bibDesc').value.trim()||null, fichier_url:url, type_fichier:type,
      categorie: document.getElementById('bibPublic').value, filiere: document.getElementById('bibFiliere').value.trim()||null,
      niveau:null, publie:true, telechargements:0, uploaded_by:'Administration EPPRIDAD'
    });
    if(error) throw error;
    ['bibTitre','bibDesc','bibFiliere','bibUrl'].forEach(id=>{ document.getElementById(id).value=''; });
    document.getElementById('bibFichier').value='';
    dire('✅ Document publié.','#81c784');
    await rafraichirBibliotheque();
  }catch(e){ dire('❌ '+e.message,'#ef9a9a'); }
}
async function basculerDocBibliotheque(id, publier){
  try{ const { error } = await adminContenu('cours_documents').update({publie:!!publier}).eq('id',id); if(error) throw error; await rafraichirBibliotheque(); }
  catch(e){ toast('❌ '+e.message, 5000); }
}
async function supprimerDocBibliotheque(id){
  if(!confirm('Supprimer définitivement ce document de la bibliothèque ?')) return;
  try{ const { error } = await adminContenu('cours_documents').delete().eq('id',id); if(error) throw error; await rafraichirBibliotheque(); }
  catch(e){ toast('❌ '+e.message, 5000); }
}

async function buildAdmFormations(){
  const { data:f } = await getDBv30().from('formations_enligne').select('*').order('ordre');
  return `<div class="sec-head anim"><div class="sec-title">Formations en ligne</div></div>
  <div class="tbl-wrap anim d1"><table><thead><tr><th>Formation</th><th>Prix</th><th>Durée</th><th>Statut</th></tr></thead><tbody>
  ${(f||[]).map(fi=>`<tr><td><strong style="color:var(--w)">${fi.emoji||'📚'} ${escH(fi.titre)}</strong><br><small style="color:var(--w3)">${escH(fi.filiere||'')}</small></td><td>${fmt(fi.prix_fcfa)} FCFA</td><td>${fi.duree_heures||'?'}h</td><td><span class="badge ${fi.publie?'b-green':'b-red'}">${fi.publie?'✅ Publié':'🔜 En construction'}</span></td></tr>`).join('')}
  </tbody></table></div>`;
}

// ── PAGES ÉTUDIANTS ───────────────────────────────────────────
async function loadNotes(){
  setTitle('Mes notes');
  showPage('page-notes');
  const el = document.getElementById('page-notes');
  if(!el) return;
  if(!window._sessionData?.notes) await loadEtudDashboard();
  const notes = window._sessionData?.notes || [];
  if(!notes.length){
    el.innerHTML='<div class="empty"><div class="empty-ico">📊</div><div class="empty-txt">Aucune note disponible pour le moment.</div></div>';
    return;
  }
  const parAnnee = {};
  notes.forEach(n=>{ const a=n.annee_scolaire||'—'; if(!parAnnee[a]) parAnnee[a]=[]; parAnnee[a].push(n); });
  el.innerHTML = Object.keys(parAnnee).sort((a,b)=>b.localeCompare(a)).map(annee=>{
    const lg = parAnnee[annee];
    const moyAnn = lg.find(n=>n.type_eval==='moyenne_annuelle'||n.semestre==='Annuel');
    const moyS1  = lg.find(n=>n.semestre==='S1'&&(n.type_eval==='moyenne'||n.matiere==='Moyenne S1'));
    const moyS2  = lg.find(n=>n.semestre==='S2'&&(n.type_eval==='moyenne'||n.matiere==='Moyenne S2'));
    const details= lg.filter(n=>n.matiere!=='Moyenne S1'&&n.matiere!=='Moyenne S2'&&n.matiere!=='Moyenne annuelle'&&n.type_eval!=='moyenne_annuelle'&&n.type_eval!=='moyenne');
    const moy=parseFloat(moyAnn?.note||0);
    const col=moy>=14?'#ffd700':moy>=12?'#81c784':moy>=10?'#ffb74d':'#ef9a9a';
    const men=moy>=16?'Très Bien':moy>=14?'Bien':moy>=12?'Assez Bien':moy>=10?'Passable':'Ajourné';
    return '<div style="margin-bottom:28px">'
      +'<div style="font-family:\'Playfair Display\',serif;font-size:18px;font-weight:700;color:var(--w);margin-bottom:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
      +'📅 Année '+escH(annee)
      +(moyAnn?'<span style="font-size:13px;font-weight:700;padding:3px 12px;border-radius:20px;background:rgba(255,255,255,.08);color:'+col+'">'+parseFloat(moyAnn.note).toFixed(2)+'/20 — '+men+'</span>':'')
      +'</div>'
      +((moyS1||moyS2)?'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">'
        +(moyS1?'<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:14px;text-align:center"><div style="font-size:11px;color:var(--w3);margin-bottom:4px;text-transform:uppercase;letter-spacing:.5px">Semestre 1</div><div style="font-size:24px;font-weight:800;color:'+(parseFloat(moyS1.note)>=10?'#81c784':'#ef9a9a')+'">'+parseFloat(moyS1.note).toFixed(2)+'<span style="font-size:13px;color:var(--w3)">/20</span></div></div>':'')
        +(moyS2?'<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:14px;text-align:center"><div style="font-size:11px;color:var(--w3);margin-bottom:4px;text-transform:uppercase;letter-spacing:.5px">Semestre 2</div><div style="font-size:24px;font-weight:800;color:'+(parseFloat(moyS2.note)>=10?'#81c784':'#ef9a9a')+'">'+parseFloat(moyS2.note).toFixed(2)+'<span style="font-size:13px;color:var(--w3)">/20</span></div></div>':'')
        +'</div>':'')
      +(details.length?'<div style="font-size:11px;color:var(--w3);text-transform:uppercase;letter-spacing:.8px;font-weight:700;margin-bottom:8px">Notes par matière</div>'
        +'<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:12px;overflow:hidden">'
        +'<table style="width:100%;border-collapse:collapse;font-size:13px">'
        +'<thead><tr style="background:rgba(255,255,255,.06)"><th style="padding:9px 14px;text-align:left;color:var(--or);font-size:11px;font-weight:700">Matière</th><th style="padding:9px 14px;text-align:center;color:var(--or);font-size:11px;font-weight:700">Sem.</th><th style="padding:9px 14px;text-align:right;color:var(--or);font-size:11px;font-weight:700">Note</th></tr></thead>'
        +'<tbody>'+details.sort((a,b)=>(a.semestre||'').localeCompare(b.semestre||'')).map((n,i)=>{
          const nt=parseFloat(n.note); const nc=nt>=14?'#ffd700':nt>=12?'#81c784':nt>=10?'#ffb74d':'#ef9a9a';
          return '<tr style="border-top:1px solid rgba(255,255,255,.05);background:'+(i%2?'rgba(255,255,255,.02)':'')+'"><td style="padding:9px 14px;color:var(--w)">'+escH(n.matiere)+'</td><td style="padding:9px 14px;text-align:center;color:var(--w3)">'+escH(n.semestre||'—')+'</td><td style="padding:9px 14px;text-align:right;font-weight:800;color:'+nc+'">'+nt.toFixed(2)+'</td></tr>';
        }).join('')+'</tbody></table></div>':'')
      +'</div>';
  }).join('');
}

async function loadScolarite(){
  setTitle('Scolarité');
  showPage('page-scolarite');
  const el = document.getElementById('page-scolarite');
  if(!el) return;
  if(!window._sessionData?.scolarite) await loadEtudDashboard();
  const rows=window._sessionData?.scolarite||[];
  const paie=window._sessionData?.paiements||[];
  if(!rows.length){
    el.innerHTML='<div class="empty"><div class="empty-ico">💳</div><div class="empty-txt">Informations de scolarité disponibles prochainement.</div></div>';
    return;
  }
  el.innerHTML='<div style="margin-bottom:20px"><div style="font-family:\'Playfair Display\',serif;font-size:22px;font-weight:700;color:var(--w);margin-bottom:4px">💳 Ma scolarité</div><div style="font-size:13px;color:var(--w3)">Situation financière et historique des versements</div></div>'
    +rows.map(r=>{
      const nette=parseFloat(r.nette||0),verse=parseFloat(r.verse||0),solde=parseFloat(r.solde||0);
      const pct=nette>0?Math.min(100,Math.round(verse/nette*100)):100;
      const stColor=solde<=0?'#81c784':solde<50000?'#ffb74d':'#ef9a9a';
      const stLabel={'solde':'✅ Soldé','solde_bourse':'🎓 Bourse','abandon':'⛔ Abandon','a_relancer':'⚠️ À régulariser','en_cours':'🔄 En cours'}[r.statut]||'🔄 En cours';
      const pa=paie.filter(p=>p.annee_scolaire===r.annee).sort((a,b)=>new Date(a.periode)-new Date(b.periode));
      return '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:20px;margin-bottom:16px">'
        +'<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:16px"><div style="font-family:\'Playfair Display\',serif;font-size:17px;font-weight:700;color:var(--w)">📅 '+escH(r.annee||'—')+'</div><span style="font-size:12px;font-weight:700;padding:4px 14px;border-radius:20px;background:rgba(255,255,255,.08);color:'+stColor+'">'+stLabel+'</span></div>'
        +'<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:14px">'
          +'<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:12px;text-align:center"><div style="font-size:10px;color:var(--w3);margin-bottom:4px">Montant net</div><div style="font-size:15px;font-weight:800;color:var(--w)">'+fmt(nette)+' F</div></div>'
          +'<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:12px;text-align:center"><div style="font-size:10px;color:var(--w3);margin-bottom:4px">Total versé</div><div style="font-size:15px;font-weight:800;color:#81c784">'+fmt(verse)+' F</div></div>'
          +'<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:12px;text-align:center"><div style="font-size:10px;color:var(--w3);margin-bottom:4px">Solde</div><div style="font-size:15px;font-weight:800;color:'+stColor+'">'+fmt(Math.max(0,solde))+' F</div></div>'
        +'</div>'
        +'<div style="height:8px;background:rgba(255,255,255,.1);border-radius:4px;overflow:hidden;margin-bottom:4px"><div style="height:100%;width:'+pct+'%;background:'+(pct>=100?'#81c784':pct>=50?'#ffb74d':'#ef9a9a')+';border-radius:4px"></div></div>'
        +'<div style="font-size:11px;color:var(--w3);text-align:right;margin-bottom:'+(pa.length?'16px':'0')+'">'+pct+'% réglé</div>'
        +(pa.length?'<div style="font-size:11px;color:var(--w3);text-transform:uppercase;letter-spacing:.8px;font-weight:700;margin-bottom:8px">📋 Historique des versements</div>'
          +'<div style="background:rgba(0,0,0,.2);border-radius:10px;overflow:hidden">'
          +'<table style="width:100%;border-collapse:collapse;font-size:12px">'
          +'<thead><tr style="background:rgba(255,255,255,.06)"><th style="padding:8px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700">Date</th><th style="padding:8px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700">N° Reçu</th><th style="padding:8px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700">Mode</th><th style="padding:8px 12px;text-align:right;color:var(--or);font-size:10px;font-weight:700">Montant</th></tr></thead>'
          +'<tbody>'+pa.map((p,i)=>{
            const d=p.periode?new Date(p.periode).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric'}):'—';
            return '<tr style="border-top:1px solid rgba(255,255,255,.05);background:'+(i%2?'rgba(255,255,255,.02)':'')+'"><td style="padding:8px 12px;color:var(--w2)">'+d+'</td><td style="padding:8px 12px;font-family:monospace;color:var(--or);font-size:11px">#'+escH(p.reference||'—')+'</td><td style="padding:8px 12px;color:var(--w3)">'+escH(p.mode_paiement||'Espèces')+'</td><td style="padding:8px 12px;text-align:right;font-weight:800;color:#81c784">'+fmt(p.montant)+' F</td></tr>';
          }).join('')
          +'<tr style="border-top:2px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04)"><td colspan="3" style="padding:8px 12px;font-weight:700;color:var(--w)">Total</td><td style="padding:8px 12px;text-align:right;font-weight:800;color:#81c784;font-size:14px">'+fmt(pa.reduce((s,p)=>s+parseFloat(p.montant||0),0))+' F</td></tr>'
          +'</tbody></table></div>':'')
        +'</div>';
    }).join('');
}

async function loadDocs(){
  setTitle('Documents');
  showPage('page-docs');
  const el = document.getElementById('page-docs');
  if(!el) return;

  // Apprenant en ligne : afficher les PDFs de ses formations actives
  if(_s && _s.role === 'enligne'){
    el.innerHTML = '<div class="empty"><div class="empty-ico">⏳</div><div class="empty-txt">Chargement…</div></div>';
    try{
      const db = getDBv30();
      // 1. Récupérer les formations actives de l'apprenant
      const { data:accesRows } = await db.from('acces_formations')
        .select('formation_id').eq('matricule', _s.matricule).eq('actif', true);
      const ids = (accesRows||[]).map(a => a.formation_id);
      if(!ids.length){
        el.innerHTML='<div class="empty"><div class="empty-ico">📚</div><div class="empty-txt">Aucune formation active.<br>Contactez EPPRIDAD pour vous inscrire.</div></div>';
        return;
      }
      // 2. Récupérer les modules de ces formations
      const { data:modules } = await db.from('modules_cours')
        .select('id,titre,formation_id,ordre').in('formation_id', ids).order('ordre');
      const moduleIds = (modules||[]).map(m => m.id);
      if(!moduleIds.length){
        el.innerHTML='<div class="empty"><div class="empty-ico">📚</div><div class="empty-txt">Aucun document disponible pour le moment.</div></div>';
        return;
      }
      // 3. Récupérer les ressources PDF de ces modules
      const { data:ressources } = await db.from('ressources_module')
        .select('module_id,titre,contenu_url,url,type').in('module_id', moduleIds).eq('type','pdf');
      // 4. Récupérer les titres des formations pour l'affichage
      const { data:formations } = await db.from('formations_enligne')
        .select('id,titre,emoji').in('id', ids);
      const formMap = new Map((formations||[]).map(f=>[f.id, f]));
      const modMap  = new Map((modules||[]).map(m=>[m.id, m]));

      const pdfs = (ressources||[]);

      if(!pdfs.length){
        el.innerHTML='<div class="empty"><div class="empty-ico">📚</div><div class="empty-txt">Aucun document PDF disponible pour le moment.<br><span style="font-size:12px;color:var(--w3)">Les documents seront ajoutés par l\'équipe pédagogique EPPRIDAD.</span></div></div>';
        return;
      }

      // 5. Grouper par formation
      const parFormation = {};
      pdfs.forEach(r => {
        const mod = modMap.get(r.module_id);
        if(!mod) return;
        const fid = mod.formation_id;
        if(!parFormation[fid]) parFormation[fid] = [];
        parFormation[fid].push({ ...r, moduleTitre: mod.titre });
      });

      let html = '<div style="margin-bottom:20px">'
        + '<div style="font-family:\'Playfair Display\',serif;font-size:22px;font-weight:700;color:var(--w)">📚 Documents de cours</div>'
        + '<div style="font-size:13px;color:var(--w3);margin-top:4px">Guides PDF de vos formations EPPRIDAD</div>'
        + '</div>';

      Object.entries(parFormation).forEach(([fid, docs]) => {
        const form = formMap.get(fid);
        html += '<div style="margin-bottom:24px">'
          + '<div style="font-size:13px;font-weight:700;color:var(--or);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">'
          + escH((form?.emoji||'📚')+' '+(form?.titre||'Formation'))+'</div>';
        docs.forEach(d => {
          const pdfUrl = d.contenu_url || d.url || '#';
          html += '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:16px;margin-bottom:8px;display:flex;align-items:center;gap:14px">'
            + '<div style="font-size:28px;flex-shrink:0">📄</div>'
            + '<div style="flex:1;min-width:0">'
            + '<div style="font-size:14px;font-weight:700;color:var(--w);margin-bottom:2px">'+escH(d.titre||'Document')+'</div>'
            + '<div style="font-size:11px;color:var(--w3)">'+escH(d.moduleTitre||'')+'</div>'
            + '</div>'
            + (pdfUrl!=='#'?'<a href="'+escH(pdfUrl)+'" target="_blank" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:7px 14px;font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap;flex-shrink:0">⬇ Ouvrir</a>':'')
            + '</div>';
        });
        html += '</div>';
      });

      el.innerHTML = html;
    }catch(e){
      console.error('[loadDocs enligne]', e);
      el.innerHTML='<div class="empty"><div class="empty-ico">⚠️</div><div class="empty-txt">Erreur de chargement. <a onclick="loadDocs()" style="color:var(--or);cursor:pointer;font-weight:700">Réessayer</a></div></div>';
    }
    return;
  }

  // Étudiant diplômant : afficher les documents mis à disposition par l'admin
  if(!window._sessionData?.documents) await loadEtudDashboard();
  const docs = window._sessionData?.documents || [];
  if(!docs.length){
    el.innerHTML='<div class="empty"><div class="empty-ico">📚</div><div class="empty-txt">Aucun document disponible pour le moment.</div></div>';
    return;
  }
  el.innerHTML='<div style="margin-bottom:20px"><div style="font-family:\'Playfair Display\',serif;font-size:22px;font-weight:700;color:var(--w)">📚 Documents</div><div style="font-size:13px;color:var(--w3);margin-top:4px">Documents mis à disposition par l\'administration</div></div>'
    + docs.map(d=>{
      const ico={'emploi_temps':'📅','bulletin':'📊','annonce':'📢','cours':'📖','autre':'📄'}[d.type]||'📄';
      return '<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:16px;margin-bottom:10px;display:flex;align-items:center;gap:14px">'
        +'<div style="font-size:28px;flex-shrink:0">'+ico+'</div>'
        +'<div style="flex:1;min-width:0">'
        +'<div style="font-size:14px;font-weight:700;color:var(--w);margin-bottom:2px">'+escH(d.titre)+'</div>'
        +'<div style="font-size:11px;color:var(--w3)">'+escH(d.type||'Document')+(d.filiere?' · '+escH(d.filiere):'')+'</div>'
        +'</div>'
        +(d.url?'<a href="'+escH(d.url)+'" target="_blank" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:7px 14px;font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap;flex-shrink:0">⬇ Ouvrir</a>':'')
        +'</div>';
    }).join('');
}

// ── DÉMARRAGE ─────────────────────────────────────────────────

// ── FONCTIONS UTILITAIRES V27 COMPATIBILITÉ ──────────────
function showLoadingOverlay(show, msg){
  const el = document.getElementById('loadingOverlay');
  if(!el) return;
  el.style.display = show ? 'flex' : 'none';
  if(msg) { const m = document.getElementById('loadingOverlayMsg'); if(m) m.textContent = msg; }
}



function updateAdminClock(){ /* silence */ }
// Compatibilité aPanel — redirige vers goto() V30
function aPanel(name, btn){
  const map = {
    'dashboard':'dashboard','students':'page-adm-comptes',
    'inscriptions':'page-adm-inscriptions','formations':'page-adm-formations',
    'acces_el':'page-adm-formations','finances':'page-adm-finances',
    'library':'page-adm-docs','commandes':'page-adm-formations',
    'marketplace':'page-adm-formations','infos':'page-adm-formations',
    'boutique':'page-adm-formations','settings':'dashboard',
    'messages':'dashboard','contacts':'dashboard',
  };
  const target = map[name] || 'dashboard';
  goto(target);
}
function sPanel(name, btn){ goto(name); }

// ── ENVOI IDENTIFIANTS SUR NUMÉRO ALTERNATIF ─────────────────
async function ouvrirEnvoiWhatsApp(matricule, nomComplet, telephoneOriginal, email){
  // Récupérer le mot de passe actuel depuis portail_comptes via passerelle
  let modal = document.getElementById('whatsappEnvoiModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id = 'whatsappEnvoiModal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.75);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click', e=>{ if(e.target===modal) modal.style.display='none'; });
  }

  const nomS = escH(nomComplet||matricule);
  const matS = escH(matricule);
  const telS = telephoneOriginal||'';
  const telNorm = telephoneOriginal ? normaliserTel(telephoneOriginal) : '';

  modal.innerHTML = `
    <div style="background:#0f2818;border:1px solid rgba(37,211,102,.3);border-radius:18px;max-width:440px;width:100%;padding:0;overflow:hidden">
      <div style="background:rgba(37,211,102,.12);padding:18px 22px;border-bottom:1px solid rgba(37,211,102,.2)">
        <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">💬 Renvoyer les identifiants</div>
        <div style="font-size:12px;color:rgba(255,255,255,.5);margin-top:3px">${nomS} · ${matS}</div>
      </div>
      <div style="padding:22px">

        <div style="background:rgba(255,152,0,.08);border:1px solid rgba(255,152,0,.25);border-radius:10px;padding:12px 14px;margin-bottom:18px">
          <div style="font-size:12px;color:#ffb74d;font-weight:700;margin-bottom:4px">⚠️ Numéro enregistré : ${escH(telS||'Non renseigné')}</div>
          <div style="font-size:11px;color:rgba(255,255,255,.45)">Si ce numéro ne fonctionne pas, saisissez le bon numéro ci-dessous.</div>
        </div>

        <div style="margin-bottom:14px">
          <label style="font-size:11px;color:rgba(255,255,255,.5);font-weight:700;text-transform:uppercase;letter-spacing:.8px;display:block;margin-bottom:6px">Numéro WhatsApp à utiliser</label>
          <input id="wa-tel-input" type="tel" value="${escH(telNorm)}" placeholder="Ex: 22799851532" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:11px 14px;font-size:14px;color:#fff;font-family:monospace;outline:none;box-sizing:border-box">
          <div style="font-size:10px;color:rgba(255,255,255,.3);margin-top:5px">Incluez l'indicatif pays (227 pour Niger, 33 pour France…)</div>
        </div>

        <div style="margin-bottom:18px">
          <label style="font-size:11px;color:rgba(255,255,255,.5);font-weight:700;text-transform:uppercase;letter-spacing:.8px;display:block;margin-bottom:6px">Message à envoyer</label>
          <textarea id="wa-msg-input" rows="7" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:11px 14px;font-size:12px;color:#fff;font-family:inherit;outline:none;resize:vertical;box-sizing:border-box;line-height:1.6">Bonjour ${nomS},

Voici vos identifiants pour accéder à votre espace EPPRIDAD :

🔑 Matricule : ${matS}
🔒 Mot de passe : (voir dans Identifiants)

👉 Connectez-vous ici :
https://www.eppridad.com/espace-etudiant.html

Vous pouvez changer votre mot de passe depuis votre espace.

L'équipe EPPRIDAD 🌱
📞 +227 99 85 15 32</textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <button onclick="document.getElementById('whatsappEnvoiModal').style.display='none'" style="background:rgba(255,255,255,.06);color:rgba(255,255,255,.6);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:11px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">✕ Annuler</button>
          <button onclick="envoyerWAAlternatif()" style="background:linear-gradient(135deg,#075e54,#128c7e);color:#fff;border:none;border-radius:10px;padding:11px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">💬 Ouvrir WhatsApp</button>
        </div>

        <div style="margin-top:14px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)">
          <button onclick="openIdentifiantsModal('${safeStr(matricule)}','${safeStr(nomComplet||'')}','${safeStr(telephoneOriginal||'')}','${safeStr(email||'')}')" style="width:100%;background:rgba(33,150,243,.12);color:#64b5f6;border:1px solid rgba(33,150,243,.25);border-radius:10px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">
            🔑 Voir / modifier les identifiants d'abord
          </button>
        </div>
      </div>
    </div>`;
  modal.style.display = 'flex';
}

function envoyerWAAlternatif(){
  const tel = (document.getElementById('wa-tel-input')?.value||'').replace(/\D/g,'');
  const msg = document.getElementById('wa-msg-input')?.value||'';
  if(!tel){ alert('Veuillez saisir un numéro WhatsApp.'); return; }
  const url = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
}



// ── RAPPORT HEBDOMADAIRE ──────────────────────────────────────
async function loadAdmRapport(){
  setTitle('Rapport hebdomadaire','Centre de contrôle');
  let el=document.getElementById('page-adm-rapport');
  if(!el){
    el=document.createElement('div'); el.className='content-area'; el.id='page-adm-rapport';
    document.getElementById('main-content').appendChild(el);
  }
  showPage('page-adm-rapport');

  // Calculer la semaine en cours
  const now = new Date();
  const debutSemaine = new Date(now);
  debutSemaine.setDate(now.getDate() - now.getDay() + 1); // Lundi
  debutSemaine.setHours(0,0,0,0);
  const finSemaine = new Date(debutSemaine);
  finSemaine.setDate(debutSemaine.getDate() + 6);
  finSemaine.setHours(23,59,59,999);

  const fmtDate = d => new Date(d).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'});
  const semLabel = `Semaine du ${fmtDate(debutSemaine)} au ${fmtDate(finSemaine)}`;

  el.innerHTML=`
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:24px">
      <div>
        <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w)">📋 Rapport hebdomadaire</div>
        <div style="font-size:13px;color:var(--w3);margin-top:3px">${semLabel}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="imprimerRapport()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:9px 16px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🖨️ Imprimer</button>
        <button onclick="partagerRapportWhatsApp()" style="background:rgba(37,211,102,.12);border:1px solid rgba(37,211,102,.25);border-radius:9px;padding:9px 16px;font-size:13px;font-weight:700;color:#25D366;cursor:pointer;font-family:inherit">💬 WhatsApp</button>
        <button onclick="loadAdmRapport()" style="background:rgba(201,168,76,.1);border:1px solid rgba(201,168,76,.2);border-radius:9px;padding:9px 16px;font-size:13px;font-weight:700;color:var(--or);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
      </div>
    </div>
    <div id="rapport-body"><div style="text-align:center;padding:40px;color:var(--w3)">⏳ Chargement du rapport…</div></div>`;

  try{
    const db2=getDBv30();
    const debut = debutSemaine.toISOString();
    const fin   = finSemaine.toISOString();

    // Charger inscriptions, paiements et formations via clé publique (tables non sensibles)
    const [{data:inscriptions},{data:paiements},{data:formations}] = await Promise.all([
      adminTable('inscriptions').select('*').gte('created_at',debut).lte('created_at',fin).order('created_at',{ascending:false}),
      adminPaiementsAvecEleves(debut, fin),
      db2.from('formations_enligne').select('id,titre,emoji'),
    ]);

    // portail_comptes est fermé par RLS → passer par adminApi (passerelle sécurisée)
    let comptesNouveaux = [];
    try{
      const r = await adminApi('lister_comptes',{});
      if(r && r.data){
        comptesNouveaux = r.data.filter(c=>{
          const d = new Date(c.date_creation||0);
          return d >= debutSemaine && d <= finSemaine;
        });
      }
    }catch(_){}

    const formMap={}; (formations||[]).forEach(f=>{formMap[f.id]=f;});
    const insc = inscriptions||[];
    const cptes = comptesNouveaux||[];
    const paies = paiements||[];

    // Segmenter inscriptions
    const inscEnLigne = insc.filter(i=>i.type_formation==='enligne'||i.formation_id||i.reference?.startsWith('ENL'));
    const inscDiplom  = insc.filter(i=>!inscEnLigne.includes(i));

    // KPIs
    const totalPaie = paies.reduce((s,p)=>s+parseFloat(p.montant||0),0);

    const kpis = [
      {ico:'📥',lbl:'Inscriptions totales',val:insc.length,color:'#64b5f6'},
      {ico:'🌐',lbl:'En ligne',val:inscEnLigne.length,color:'#81c784'},
      {ico:'🎓',lbl:'Diplômantes',val:inscDiplom.length,color:'#ffb74d'},
      {ico:'🔑',lbl:'Accès créés',val:cptes.length,color:'#ce93d8'},
      {ico:'💰',lbl:'Paiements reçus',val:fmt(totalPaie)+' F',color:'#ffd54f'},
    ];

    // Texte pour WhatsApp/partage
    const buildTexteRapport = () => {
      let t = `📋 RAPPORT EPPRIDAD — ${semLabel}\n`;
      t += `${'─'.repeat(35)}\n\n`;
      t += `📊 RÉSUMÉ\n`;
      t += `• Inscriptions : ${insc.length} (${inscEnLigne.length} en ligne · ${inscDiplom.length} diplômantes)\n`;
      t += `• Accès créés : ${cptes.length}\n`;
      t += `• Paiements : ${fmt(totalPaie)} FCFA\n\n`;

      if(inscEnLigne.length){
        t += `🌐 INSCRIPTIONS EN LIGNE\n`;
        inscEnLigne.forEach(i=>{
          t += `• ${i.prenom||''} ${i.nom||''} — ${i.formation_titre||'—'} — ${i.statut||'—'}\n`;
          t += `  📞 ${i.telephone||'—'} · ${new Date(i.created_at).toLocaleDateString('fr-FR')}\n`;
        });
        t += '\n';
      }
      if(inscDiplom.length){
        t += `🎓 DEMANDES DIPLÔMANTES\n`;
        inscDiplom.forEach(i=>{
          t += `• ${i.prenom||''} ${i.nom||''} — ${i.filiere||'—'}\n`;
          t += `  📞 ${i.telephone||'—'} · ${new Date(i.created_at).toLocaleDateString('fr-FR')}\n`;
        });
        t += '\n';
      }
      t += `🏫 EPPRIDAD — +227 99 85 15 32`;
      return t;
    };
    window._rapportTexte = buildTexteRapport;

    const body = document.getElementById('rapport-body');

    body.innerHTML = `
      <!-- KPIs -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:24px">
        ${kpis.map(k=>`
          <div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:16px;text-align:center">
            <div style="font-size:24px;margin-bottom:6px">${k.ico}</div>
            <div style="font-size:20px;font-weight:800;color:${k.color};font-family:'Playfair Display',serif">${k.val}</div>
            <div style="font-size:10px;color:var(--w3);margin-top:3px;text-transform:uppercase;letter-spacing:.5px">${k.lbl}</div>
          </div>`).join('')}
      </div>

      <!-- Inscriptions en ligne -->
      <div style="margin-bottom:24px">
        <div style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px">🌐 Inscriptions en ligne (${inscEnLigne.length})</div>
        ${!inscEnLigne.length
          ? '<div style="color:var(--w3);font-style:italic;font-size:13px;padding:16px;background:rgba(255,255,255,.03);border-radius:10px">Aucune inscription en ligne cette semaine.</div>'
          : `<div style="background:rgba(255,255,255,.03);border-radius:12px;overflow:hidden">
              <table style="width:100%;border-collapse:collapse;font-size:12px">
                <thead><tr style="background:rgba(255,255,255,.06)">
                  ${['Nom','Formation','Téléphone','Statut','Date','Action'].map(h=>`<th style="padding:9px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700;white-space:nowrap">${h}</th>`).join('')}
                </tr></thead>
                <tbody>${inscEnLigne.map((i,idx)=>{
                  const d=new Date(i.created_at).toLocaleDateString('fr-FR');
                  const stColor=i.statut==='traite'?'#81c784':i.statut==='annule'?'#ef9a9a':'#ffb74d';
                  const telClean=normaliserTel(i.telephone);
                  return `<tr style="border-top:1px solid rgba(255,255,255,.05);background:${idx%2?'rgba(255,255,255,.02)':''}">
                    <td style="padding:9px 12px;color:var(--w);font-weight:700">${escH(i.prenom||'')} ${escH(i.nom||'')}</td>
                    <td style="padding:9px 12px;color:var(--w2)">${escH(i.formation_titre||i.reference||'—')}</td>
                    <td style="padding:9px 12px;color:var(--w3);font-family:monospace">${escH(i.telephone||'—')}</td>
                    <td style="padding:9px 12px"><span style="font-size:10px;font-weight:700;color:${stColor}">${escH(i.statut||'en_attente')}</span></td>
                    <td style="padding:9px 12px;color:var(--w3);white-space:nowrap">${d}</td>
                    <td style="padding:9px 12px">
                      ${telClean?`<a href="https://wa.me/${telClean}" target="_blank" style="background:rgba(37,211,102,.15);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:6px;padding:4px 10px;font-size:11px;font-weight:700;text-decoration:none;white-space:nowrap">💬 WA</a>`:'—'}
                    </td>
                  </tr>`;
                }).join('')}</tbody>
              </table>
            </div>`}
      </div>

      <!-- Inscriptions diplômantes -->
      <div style="margin-bottom:24px">
        <div style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px">🎓 Demandes formation diplômante (${inscDiplom.length})</div>
        ${!inscDiplom.length
          ? '<div style="color:var(--w3);font-style:italic;font-size:13px;padding:16px;background:rgba(255,255,255,.03);border-radius:10px">Aucune demande diplômante cette semaine.</div>'
          : `<div style="background:rgba(255,255,255,.03);border-radius:12px;overflow:hidden">
              <table style="width:100%;border-collapse:collapse;font-size:12px">
                <thead><tr style="background:rgba(255,255,255,.06)">
                  ${['Nom','Filière','Téléphone','Email','Date','Appel'].map(h=>`<th style="padding:9px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700">${h}</th>`).join('')}
                </tr></thead>
                <tbody>${inscDiplom.map((i,idx)=>{
                  const d=new Date(i.created_at).toLocaleDateString('fr-FR');
                  const telClean=normaliserTel(i.telephone);
                  return `<tr style="border-top:1px solid rgba(255,255,255,.05);background:${idx%2?'rgba(255,255,255,.02)':''}">
                    <td style="padding:9px 12px;color:var(--w);font-weight:700">${escH(i.prenom||'')} ${escH(i.nom||'')}</td>
                    <td style="padding:9px 12px;color:var(--w2)">${escH(i.filiere||'—')}</td>
                    <td style="padding:9px 12px;color:var(--w3);font-family:monospace">${escH(i.telephone||'—')}</td>
                    <td style="padding:9px 12px;color:var(--w3)">${escH(i.email||'—')}</td>
                    <td style="padding:9px 12px;color:var(--w3);white-space:nowrap">${d}</td>
                    <td style="padding:9px 12px">
                      ${telClean?`<a href="tel:+${telClean}" style="background:rgba(33,150,243,.15);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:6px;padding:4px 10px;font-size:11px;font-weight:700;text-decoration:none;white-space:nowrap">📞 Appeler</a>`:'—'}
                    </td>
                  </tr>`;
                }).join('')}</tbody>
              </table>
            </div>`}
      </div>

      <!-- Paiements semaine -->
      ${paies.length?`
      <div>
        <div style="font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px">💰 Paiements reçus (${paies.length} · Total : ${fmt(totalPaie)} FCFA)</div>
        <div style="background:rgba(255,255,255,.03);border-radius:12px;overflow:hidden">
          <table style="width:100%;border-collapse:collapse;font-size:12px">
            <thead><tr style="background:rgba(255,255,255,.06)">
              ${['Apprenant','Montant','Mode','N° Reçu','Date'].map(h=>`<th style="padding:9px 12px;text-align:left;color:var(--or);font-size:10px;font-weight:700">${h}</th>`).join('')}
            </tr></thead>
            <tbody>${paies.map((p,idx)=>{
              const nom=p.etudiants?(p.etudiants.nom+' '+p.etudiants.prenom):p.matricule||'—';
              const d=p.periode?new Date(p.periode).toLocaleDateString('fr-FR'):new Date(p.created_at).toLocaleDateString('fr-FR');
              return `<tr style="border-top:1px solid rgba(255,255,255,.05);background:${idx%2?'rgba(255,255,255,.02)':''}">
                <td style="padding:9px 12px;color:var(--w);font-weight:700">${escH(nom)}</td>
                <td style="padding:9px 12px;color:#81c784;font-weight:800">${fmt(p.montant)} F</td>
                <td style="padding:9px 12px;color:var(--w3)">${escH(p.mode_paiement||'—')}</td>
                <td style="padding:9px 12px;color:var(--or);font-family:monospace">#${escH(p.reference||'—')}</td>
                <td style="padding:9px 12px;color:var(--w3)">${d}</td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </div>
      </div>`:''}`;

  }catch(e){
    document.getElementById('rapport-body').innerHTML=`<div style="color:#ef9a9a;padding:20px">Erreur : ${escH(e.message)}</div>`;
  }
}

function imprimerRapport(){
  window.print();
}

function partagerRapportWhatsApp(){
  const txt = window._rapportTexte ? window._rapportTexte() : 'Rapport EPPRIDAD';
  window.open('https://wa.me/?text='+encodeURIComponent(txt),'_blank');
}


async function loadAdmCertificats(){
  setTitle('Certificats','Tous les certificats émis');
  let el=document.getElementById('page-adm-certificats');
  if(!el){
    el=document.createElement('div'); el.className='content-area'; el.id='page-adm-certificats';
    document.getElementById('main-content').appendChild(el);
  }
  showPage('page-adm-certificats');
  el.innerHTML=`
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:20px">
      <div>
        <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w)">🏅 Certificats</div>
        <div style="font-size:13px;color:var(--w3);margin-top:2px">Tous les certificats émis par EPPRIDAD</div>
      </div>
      <button onclick="loadAdmCertificats()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 16px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">
      <input id="cert-search" type="text" placeholder="🔍 Rechercher par nom, matricule ou N° certificat…" oninput="filtrerCertificats()" style="flex:1;min-width:200px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 14px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
      <select id="cert-filter-valide" onchange="filtrerCertificats()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
        <option value="">Tous</option>
        <option value="valide">✅ Valides</option>
        <option value="revoque">⛔ Révoqués</option>
      </select>
    </div>
    <div id="cert-kpi" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:20px"></div>
    <div id="cert-table">⏳ Chargement…</div>`;
  try{
    const db2=getDBv30();
    const [{data:certs},{data:formations}]=await Promise.all([
      db2.from('certificats').select('*').order('date_emission',{ascending:false}),
      db2.from('formations_enligne').select('id,titre,emoji'),
    ]);
    const formMap={}; (formations||[]).forEach(f=>{formMap[f.id]=f;});
    window._certData={certs:certs||[],formMap};
    const valides=(certs||[]).filter(c=>c.valide).length;
    document.getElementById('cert-kpi').innerHTML=[
      {ico:'🏅',lbl:'Total',val:(certs||[]).length,c:'var(--or)'},
      {ico:'✅',lbl:'Valides',val:valides,c:'#81c784'},
      {ico:'⛔',lbl:'Révoqués',val:(certs||[]).length-valides,c:'#ef9a9a'},
    ].map(k=>`<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:14px;text-align:center">
      <div style="font-size:22px;margin-bottom:4px">${k.ico}</div>
      <div style="font-family:'Playfair Display',serif;font-size:20px;font-weight:700;color:${k.c}">${k.val}</div>
      <div style="font-size:10px;color:var(--w3);margin-top:2px">${k.lbl}</div>
    </div>`).join('');
    afficherTableauCertificats(certs||[],formMap);
  }catch(e){
    document.getElementById('cert-table').innerHTML=`<div style="color:#ef9a9a;padding:20px">Erreur : ${escH(e.message)}</div>`;
  }
}

function filtrerCertificats(){
  if(!window._certData) return;
  const q=(document.getElementById('cert-search')?.value||'').toLowerCase();
  const v=document.getElementById('cert-filter-valide')?.value||'';
  let filtered=(window._certData.certs||[]).filter(c=>{
    const matchQ=!q||(c.nom_apprenant||'').toLowerCase().includes(q)||c.matricule.toLowerCase().includes(q)||(c.numero||'').toLowerCase().includes(q);
    const matchV=!v||(v==='valide'&&c.valide)||(v==='revoque'&&!c.valide);
    return matchQ&&matchV;
  });
  afficherTableauCertificats(filtered,window._certData.formMap);
}

function afficherTableauCertificats(certs,formMap){
  const el=document.getElementById('cert-table');
  if(!el) return;
  if(!certs.length){el.innerHTML='<div style="text-align:center;padding:40px;color:var(--w3)">Aucun certificat trouvé.</div>';return;}
  el.innerHTML=`<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:rgba(13,59,26,.8)">
      ${['Nom','Matricule','Formation','N° Certificat','Score','Date','Statut','Actions'].map(h=>
        `<th style="padding:10px 12px;text-align:left;color:var(--or);font-size:11px;letter-spacing:.5px;font-weight:700;white-space:nowrap;border-bottom:2px solid rgba(201,168,76,.3)">${h}</th>`
      ).join('')}
    </tr></thead>
    <tbody>
    ${certs.map((c,i)=>{
      const f=formMap[c.formation_id];
      const date=c.date_emission?new Date(c.date_emission).toLocaleDateString('fr-FR'):'—';
      const bg=i%2===0?'rgba(255,255,255,.02)':'rgba(255,255,255,.04)';
      const numS=safeStr((c.numero||''));
      const nomS=safeStr((c.nom_apprenant||''));
      const titreS=safeStr((f?.titre||''));
      const mentionS=safeStr((c.mention||'Bien'));
      return `<tr style="background:${bg};border-bottom:1px solid rgba(255,255,255,.05)">
        <td style="padding:10px 12px;font-weight:700;color:var(--w)">${escH(c.nom_apprenant||'—')}</td>
        <td style="padding:10px 12px;font-family:monospace;font-size:11px;color:var(--or)">${escH(c.matricule)}</td>
        <td style="padding:10px 12px;color:var(--w2)">${escH(f?f.emoji+' '+f.titre:'—')}</td>
        <td style="padding:10px 12px;font-family:monospace;font-size:11px;color:#ce93d8">${escH(c.numero||'—')}</td>
        <td style="padding:10px 12px;text-align:center"><span style="font-weight:700;color:${(c.score_final||0)>=80?'#81c784':'#ffb74d'}">${c.score_final||0}%</span><div style="font-size:10px;color:var(--w3)">${escH(c.mention||'Bien')}</div></td>
        <td style="padding:10px 12px;white-space:nowrap;font-size:12px;color:var(--w3)">${date}</td>
        <td style="padding:10px 12px"><span style="font-size:11px;font-weight:700;color:${c.valide?'#81c784':'#ef9a9a'}">${c.valide?'✅ Valide':'⛔ Révoqué'}</span></td>
        <td style="padding:10px 12px">
          <button onclick="voirCertificat('${numS}','${nomS}','${titreS}','${mentionS}',${c.score_final||0},'${date}')" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">🖨️ Voir</button>
        </td>
      </tr>`;
    }).join('')}
    </tbody></table></div>`;
}


async function loadAdmGalerie(){
  setTitle('Galerie & Vidéos','Administration');
  showPage('page-adm-galerie');
  const el = document.getElementById('page-adm-galerie');
  el.innerHTML = `
    <div style="max-width:900px;margin:0 auto;padding:8px 0">
      <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w);margin-bottom:6px">🖼️ Galerie &amp; Vidéos</div>
      <p style="color:var(--w3);font-size:13px;margin-bottom:24px">Ajoutez des photos ou des vidéos YouTube. Tout apparaît sur le site en temps réel.</p>

      <!-- Formulaire d'ajout -->
      <div style="background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:20px;margin-bottom:28px">
        <div style="font-weight:700;color:var(--or);margin-bottom:16px;font-size:15px">➕ Ajouter un contenu</div>
        <div style="display:grid;gap:12px">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div>
              <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Type</label>
              <select id="galType" onchange="toggleGalType()" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none">
                <option value="photo">📷 Photo</option>
                <option value="video">▶️ Vidéo YouTube</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Catégorie</label>
              <select id="galCat" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none">
                <option value="campus">Campus</option>
                <option value="terrain">Terrain &amp; Pratique</option>
                <option value="elevage">Élevage</option>
                <option value="sport">Sport &amp; Vie étudiante</option>
                <option value="bureau">Administration</option>
                <option value="evenement">Événement</option>
              </select>
            </div>
          </div>
          <div>
            <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Titre</label>
            <input id="galTitre" type="text" placeholder="Ex: Formation terrain — Juin 2025" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none;box-sizing:border-box">
          </div>
          <div id="galUrlWrap">
            <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Photo <span style="color:var(--w3);font-weight:400">(fichier ou URL)</span></label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
              <button onclick="document.getElementById('galFichier').click()" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">📱 Depuis mon appareil</button>
              <button onclick="toggleGalUrlManuel()" style="background:rgba(255,255,255,.07);color:var(--w);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">🔗 Coller un lien</button>
            </div>
            <input id="galFichier" type="file" accept="image/*" style="display:none" onchange="previewGalPhoto(this)">
            <div id="galPreview" style="display:none;margin-bottom:8px">
              <img id="galPreviewImg" style="width:100%;max-height:160px;object-fit:cover;border-radius:8px;border:1px solid rgba(255,255,255,.15)">
              <div id="galPreviewNom" style="font-size:11px;color:var(--w3);margin-top:4px;text-align:center"></div>
            </div>
            <div id="galUrlManuel" style="display:none">
              <input id="galUrl" type="url" placeholder="https://..." style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none;box-sizing:border-box">
            </div>
          </div>
          <div id="galYtWrap" style="display:none">
            <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Lien YouTube</label>
            <input id="galYt" type="url" placeholder="https://www.youtube.com/watch?v=..." style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none;box-sizing:border-box">
            <div style="font-size:11px;color:var(--w3);margin-top:5px">Collez le lien de la vidéo YouTube — la miniature sera générée automatiquement.</div>
          </div>
          <div>
            <label style="font-size:11px;color:var(--w3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Description <span style="color:var(--w3);font-weight:400">(optionnel)</span></label>
            <input id="galDesc" type="text" placeholder="Courte description..." style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--w);font-family:inherit;outline:none;box-sizing:border-box">
          </div>
          <div id="galFeedback" style="font-size:13px;color:#81c784;display:none"></div>
          <button onclick="ajouterContenuGalerie()" style="background:linear-gradient(135deg,#1a4a35,#0f2818);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:13px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit">
            ✅ Ajouter à la galerie
          </button>
        </div>
      </div>

      <!-- Liste des éléments existants -->
      <div style="font-weight:700;color:var(--w);margin-bottom:12px;font-size:15px">📋 Contenus publiés <span id="galCount" style="color:var(--w3);font-weight:400;font-size:13px"></span></div>
      <div id="galListe" style="display:grid;gap:10px">
        <div style="color:var(--w3);font-size:13px;text-align:center;padding:20px">Chargement…</div>
      </div>
    </div>`;

  await rafraichirListeGalerie();
}

function toggleGalType(){
  const t = document.getElementById('galType').value;
  document.getElementById('galUrlWrap').style.display = t==='photo' ? '' : 'none';
  document.getElementById('galYtWrap').style.display  = t==='video' ? '' : 'none';
}

function toggleGalUrlManuel(){
  const wrap = document.getElementById('galUrlManuel');
  wrap.style.display = wrap.style.display==='none' ? '' : 'none';
}

function previewGalPhoto(input){
  const file = input.files[0];
  if(!file) return;
  const prev = document.getElementById('galPreview');
  const img  = document.getElementById('galPreviewImg');
  const nom  = document.getElementById('galPreviewNom');
  const reader = new FileReader();
  reader.onload = e => {
    img.src = e.target.result;
    nom.textContent = file.name + ' — ' + (file.size/1024/1024).toFixed(1) + ' Mo';
    prev.style.display = 'block';
    // Masquer le champ URL manuel si un fichier est choisi
    document.getElementById('galUrlManuel').style.display = 'none';
    document.getElementById('galUrl').value = '';
  };
  reader.readAsDataURL(file);
}

async function ajouterContenuGalerie(){
  const type  = document.getElementById('galType').value;
  const titre = document.getElementById('galTitre').value.trim();
  const cat   = document.getElementById('galCat').value;
  const desc  = document.getElementById('galDesc').value.trim()||null;
  const fb    = document.getElementById('galFeedback');
  let url, thumbnail = null;

  fb.style.display = 'none';

  if(type==='photo'){
    const fichier = document.getElementById('galFichier').files[0];
    const urlManuelle = document.getElementById('galUrl')?.value.trim();

    if(fichier){
      // Upload vers Supabase Storage
      if(fichier.size > 10 * 1024 * 1024){
        fb.textContent='❌ Photo trop lourde (max 10 Mo). Compressez-la d\'abord sur squoosh.app';
        fb.style.color='#ef9a9a'; fb.style.display='block'; return;
      }
      fb.textContent='⏳ Upload en cours…';
      fb.style.color='rgba(255,255,255,.6)'; fb.style.display='block';
      try{
        const ext = fichier.name.split('.').pop().toLowerCase();
        const nom = 'galerie/' + Date.now() + '_' + Math.random().toString(36).slice(2,7) + '.' + ext;
        url = await sbUpload('media', nom, fichier);
      }catch(e){
        fb.textContent='❌ Upload échoué : '+e.message;
        fb.style.color='#ef9a9a'; fb.style.display='block'; return;
      }
    } else if(urlManuelle){
      url = urlManuelle;
    } else {
      fb.textContent='❌ Choisissez une photo ou collez un lien.';
      fb.style.color='#ef9a9a'; fb.style.display='block'; return;
    }
  } else {
    const yt = document.getElementById('galYt').value.trim();
    if(!yt){ fb.textContent='❌ Lien YouTube requis.'; fb.style.color='#ef9a9a'; fb.style.display='block'; return; }
    const ytId = yt.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
    if(!ytId){ fb.textContent='❌ Lien YouTube invalide.'; fb.style.color='#ef9a9a'; fb.style.display='block'; return; }
    url = `https://www.youtube.com/watch?v=${ytId}`;
    thumbnail = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
  }

  if(!titre){ fb.textContent='❌ Le titre est requis.'; fb.style.color='#ef9a9a'; fb.style.display='block'; return; }

  try{
    fb.textContent='⏳ Enregistrement…'; fb.style.color='rgba(255,255,255,.6)'; fb.style.display='block';
    const db2 = getDBv30();
    const { error } = await adminContenu('galerie').insert({
      titre, type, url, thumbnail, categorie:cat, description:desc,
      publie:true, ordre:999, created_at:new Date().toISOString()
    });
    if(error) throw error;
    fb.textContent = '✅ Ajouté ! Visible sur le site immédiatement.';
    fb.style.color = '#81c784'; fb.style.display='block';
    // Réinitialiser le formulaire
    ['galTitre','galUrl','galYt','galDesc'].forEach(id=>{
      const el=document.getElementById(id); if(el) el.value='';
    });
    document.getElementById('galFichier').value='';
    document.getElementById('galPreview').style.display='none';
    document.getElementById('galUrlManuel').style.display='none';
    await rafraichirListeGalerie();
  }catch(e){
    fb.textContent = '❌ Erreur : '+e.message;
    fb.style.color = '#ef9a9a'; fb.style.display='block';
  }
}

async function rafraichirListeGalerie(){
  const liste = document.getElementById('galListe');
  const count = document.getElementById('galCount');
  try{
    const db2 = getDBv30();
    const { data, error } = await db2.from('galerie').select('*').order('created_at',{ascending:false}).limit(100);
    if(error) throw error;
    if(count) count.textContent = `(${(data||[]).length} éléments)`;
    if(!data||!data.length){
      liste.innerHTML='<div style="color:var(--w3);font-size:13px;text-align:center;padding:20px">Aucun contenu encore. Ajoutez votre première photo ou vidéo ci-dessus.</div>';
      return;
    }
    liste.innerHTML = data.map(item=>{
      const isVideo = item.type==='video';
      const thumb = item.thumbnail || item.url;
      return `
        <div style="display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px">
          <div style="width:64px;height:42px;border-radius:6px;overflow:hidden;flex-shrink:0;background:#111">
            ${thumb ? `<img src="${escH(thumb)}" style="width:100%;height:100%;object-fit:cover" loading="lazy">` : '<div style="width:100%;height:100%;background:#1a2a1a"></div>'}
          </div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:700;color:var(--w);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              ${isVideo?'▶️ ':'📷 '}${escH(item.titre||'Sans titre')}
            </div>
            <div style="font-size:11px;color:var(--w3)">${escH(item.categorie||'')} ${item.publie?'· ✅ Publié':'· ⏸ Masqué'}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button onclick="togglePubliGalerie('${item.id}',${!item.publie})"
              style="background:rgba(255,255,255,.07);color:var(--w);border:1px solid rgba(255,255,255,.15);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">
              ${item.publie?'Masquer':'Publier'}
            </button>
            <button onclick="supprimerGalerie('${item.id}')"
              style="background:rgba(229,57,53,.1);color:#ef9a9a;border:1px solid rgba(229,57,53,.2);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">
              🗑️
            </button>
          </div>
        </div>`;
    }).join('');
  }catch(e){
    liste.innerHTML=`<div style="color:#ef9a9a;font-size:13px;padding:12px">Erreur : ${e.message}</div>`;
  }
}

async function togglePubliGalerie(id, publie){
  try{
    const db2 = getDBv30();
    await adminContenu('galerie').update({publie}).eq('id',id);
    await rafraichirListeGalerie();
  }catch(e){ toast('Erreur : '+e.message); }
}

async function supprimerGalerie(id){
  if(!confirm('Supprimer ce contenu de la galerie ?')) return;
  try{
    const db2 = getDBv30();
    await adminContenu('galerie').delete().eq('id',id);
    await rafraichirListeGalerie();
  }catch(e){ toast('Erreur : '+e.message); }
}

// ══════════════════════════════════════════════════════════════
// V32 — SURCHARGE : loadAdminStudents avec téléphone + identifiants
// Ajoute : colonne téléphone, bouton 🔑 Identifiants (copier matricule,
// réinitialiser mot de passe, envoyer via WhatsApp avec indicatif)
// ══════════════════════════════════════════════════════════════

// Charge les téléphones depuis "inscriptions" et les associe par nom complet
async function chargerTelephonesInscriptions(){
  if(window._telByName) return window._telByName;
  window._telByName = {};
  try{
    const db2 = getDBv30();
    const {data} = await adminTable('inscriptions').select('nom,prenom,telephone,email').limit(500);
    (data||[]).forEach(i=>{
      const key = `${(i.nom||'').trim().toLowerCase()} ${(i.prenom||'').trim().toLowerCase()}`;
      const key2 = `${(i.prenom||'').trim().toLowerCase()} ${(i.nom||'').trim().toLowerCase()}`;
      if(i.telephone){ window._telByName[key]=i.telephone; window._telByName[key2]=i.telephone; }
    });
  }catch(e){ console.error('[V32] téléphones:', e); }
  return window._telByName;
}

// Surcharge complète de loadAdminStudents (remplace la version legacy V27)
async function loadAdminStudents(filter=''){
  const data = window._adminData||{comptes:[],etudiants:[]};
  const compteMap = {}; (data.comptes||[]).forEach(c=>{compteMap[c.matricule]=c;});
  await chargerTelephonesInscriptions();
  const telMap = window._telByName||{};

  const rows = (data.etudiants||[]).filter(e=>!filter ||
    (e.nom||'').toLowerCase().includes(filter.toLowerCase()) ||
    (e.prenom||'').toLowerCase().includes(filter.toLowerCase()) ||
    (e.matricule||'').toLowerCase().includes(filter.toLowerCase()));

  const stbody = document.getElementById('studentsTableBody');
  if(!stbody) return;

  // Mettre à jour l'en-tête du tableau pour ajouter la colonne Téléphone
  const thead = stbody.closest('table')?.querySelector('thead tr');
  if(thead && !thead.querySelector('.th-tel')){
    const th = document.createElement('th');
    th.className='th-tel'; th.textContent='Téléphone';
    // insérer avant la colonne Actions (dernière)
    thead.insertBefore(th, thead.lastElementChild);
  }

  stbody.innerHTML = rows.map(e=>{
    const acc = compteMap[e.matricule];
    const isExpired = acc && acc.statut==='actif' && acc.expiry_date && new Date(acc.expiry_date)<new Date();
    const st = acc ? (isExpired?'expired':acc.statut==='actif'?'active':acc.statut==='pending'?'pending':acc.statut) : 'none';
    const stLabel = acc ? (isExpired?'⛔ Expiré':acc.statut==='actif'?'✅ Actif':acc.statut==='pending'?'⏳ En attente':acc.statut) : '—';
    const stClass = st==='active'?'st-active':st==='pending'?'st-pending':'st-none';
    const exp = acc && acc.expiry_date ? expiryStatus(acc.expiry_date) : {cls:'st-none',txt:'—'};
    const lastAcces = acc && acc.dernier_acces ? new Date(acc.dernier_acces).toLocaleDateString('fr-FR') : 'jamais';

    // Recherche du téléphone par nom (insensible ordre nom/prénom)
    const k1 = `${(e.nom||'').trim().toLowerCase()} ${(e.prenom||'').trim().toLowerCase()}`;
    const k2 = `${(e.prenom||'').trim().toLowerCase()} ${(e.nom||'').trim().toLowerCase()}`;
    const tel = telMap[k1]||telMap[k2]||'';
    const telDisplay = tel ? escH(tel) : '<span style="color:rgba(255,255,255,.25)">—</span>';

    const matJS = safeStr(e.matricule);
    const nomJS = safeStr(`${e.nom} ${e.prenom}`);
    const telJS = safeStr((tel||''));
    const emailJS = safeStr((acc?.email||''));

    return `<tr>
      <td style="font-weight:700;font-size:12px;color:var(--primary)">${e.matricule}</td>
      <td style="font-size:13px">${escH(e.nom)} ${escH(e.prenom)}</td>
      <td style="font-size:11px;color:var(--text3)">${escH(e.filiere||'—')}</td>
      <td><span class="st-badge ${stClass}">${stLabel}</span></td>
      <td><span class="${exp.cls}" style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px">${exp.txt}</span></td>
      <td style="font-size:11px;color:var(--text3)">${lastAcces}</td>
      <td style="font-size:12px;font-family:monospace">${telDisplay}</td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${st==='pending'?`<button class="btn-sm" onclick="openValidateModal('${matJS}')">✅ Valider</button><button class="btn-sm btn-danger-sm" onclick="rejectAccount('${matJS}')">✗ Refuser</button>`:''}
          ${(st==='active'||st==='expired')?`<button style="background:var(--v3);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit" onclick="impersonateStudent('${matJS}')">👁 Voir</button><button style="background:rgba(33,150,243,.18);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit" onclick="openIdentifiantsModal('${matJS}','${nomJS}','${telJS}','${emailJS}')">🔑 Identifiants</button><button style="background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit" onclick="openValidateModal('${matJS}')">✏️ Modifier</button><button style="background:rgba(229,57,53,.15);color:#ef9a9a;border:1px solid rgba(229,57,53,.3);border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit" onclick="suspendAccount('${matJS}')">⏸ Suspendre</button>`:''}
          ${st==='none'?`<button class="btn-sm" style="background:var(--primary);color:#fff;border-color:var(--primary)" onclick="createAccountForStudent('${matJS}')">➕ Créer compte</button>`:''}
          ${(st==='suspendu'||st==='suspended')?`<button class="btn-sm" onclick="reactivateAccount('${matJS}')">▶️ Réactiver</button><button class="btn-sm" onclick="openIdentifiantsModal('${matJS}','${nomJS}','${telJS}','${emailJS}')">🔑 Identifiants</button><button class="btn-sm btn-danger-sm" onclick="deleteAccount('${matJS}')">🗑 Supprimer</button>`:''}
        </div>
      </td>
    </tr>`;
  }).join('');
}

// ── MODAL IDENTIFIANTS ───────────────────────────────────────
function openIdentifiantsModal(matricule, nomComplet, telephone, email){
  // Créer la modal si elle n'existe pas
  let modal = document.getElementById('identifiantsModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id = 'identifiantsModal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);align-items:center;justify-content:center;padding:16px';
    modal.innerHTML = `<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:480px;width:100%;padding:0;overflow:hidden">
      <div style="background:rgba(255,255,255,.04);padding:18px 24px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center">
        <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:700;color:#fff">🔑 Identifiants de connexion</div>
        <button onclick="document.getElementById('identifiantsModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer;line-height:1">×</button>
      </div>
      <div style="padding:24px" id="identifiantsModalBody"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', e=>{ if(e.target===modal) modal.style.display='none'; });
  }

  const body = document.getElementById('identifiantsModalBody');
  body.innerHTML = `
    <div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);margin-bottom:6px">Apprenant</div>
      <div style="font-size:15px;font-weight:700;color:#fff">${escH(nomComplet)}</div>
      ${email?`<div style="font-size:12px;color:rgba(255,255,255,.4);margin-top:2px">📧 ${escH(email)}</div>`:''}
    </div>

    <div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);margin-bottom:6px">Matricule (identifiant)</div>
      <div style="display:flex;gap:8px">
        <input id="ident-matricule" value="${escH(matricule)}" readonly style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;font-weight:700;color:var(--or,#C9A84C);font-family:monospace">
        <button onclick="copierChamp('ident-matricule')" style="background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 14px;color:#fff;cursor:pointer;font-size:13px">📋</button>
      </div>
    </div>

    <div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);margin-bottom:6px">Nouveau mot de passe à transmettre</div>
      <div style="display:flex;gap:8px">
        <input id="ident-pwd" value="" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;font-weight:700;color:#fff;font-family:monospace" placeholder="Mot de passe généré…">
        <button onclick="copierChamp('ident-pwd')" style="background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 14px;color:#fff;cursor:pointer;font-size:13px">📋</button>
      </div>
      <div style="font-size:11px;color:rgba(255,255,255,.35);margin-top:6px">Cliquez sur "Réinitialiser" pour appliquer ce mot de passe au compte — l'apprenant pourra le changer ensuite depuis son espace.</div>
    </div>

    <div style="margin-bottom:18px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);margin-bottom:6px">Numéro WhatsApp (avec indicatif pays)</div>
      <div style="display:flex;gap:8px">
        <input id="ident-tel" value="${escH((telephone||'').replace(/^\+?227/,''))}" placeholder="Ex: 22790000000 (avec indicatif)" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:monospace">
      </div>
      <div style="font-size:11px;color:rgba(255,255,255,.35);margin-top:6px">⚠️ Si l'apprenant n'a pas mis l'indicatif (227 pour le Niger, etc.), ajoutez-le devant le numéro avant d'envoyer.</div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button onclick="reinitialiserMotDePasse('${safeStr(matricule)}')" style="flex:1;min-width:160px;background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:11px 16px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
        🔄 Réinitialiser le mot de passe
      </button>
      <button onclick="copierTousIdentifiants('${safeStr(nomComplet)}')" style="flex:1;min-width:160px;background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:11px 16px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
        📋 Copier le message complet
      </button>
      <button onclick="envoyerIdentifiantsWhatsApp('${safeStr(nomComplet)}')" style="flex:1;min-width:160px;background:rgba(37,211,102,.15);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:10px;padding:11px 16px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
        💬 Envoyer via WhatsApp
      </button>
    </div>
    <div id="ident-feedback" style="margin-top:12px;font-size:12px;color:#81c784;text-align:center"></div>
  `;
  modal.style.display = 'flex';
  // Suggérer un mot de passe simple et mémorisable (prénom + jour/mois du jour),
  // même format que pour les nouveaux comptes — l'admin peut toujours le modifier
  // avant de cliquer "Réinitialiser".
  const pwdField = document.getElementById('ident-pwd');
  if(pwdField && !pwdField.value) pwdField.value = suggererMotDePasseSimple(nomComplet);

  // Si le numéro n'a pas été transmis à l'ouverture, on le retrouve tout seul
  // en arrière-plan (via l'email du compte, recherché dans les inscriptions)
  // pour éviter d'avoir à le retaper à chaque fois.
  if(!telephone){
    rechercherTelephoneApprenant(matricule, email).then(tel=>{
      const telField = document.getElementById('ident-tel');
      if(tel && telField && !telField.value){
        telField.value = tel.replace(/^\+?227/,'');
      }
    }).catch(()=>{});
  }
}

// suggererMotDePasseSimple — même logique que côté serveur (prénom + JJMM du jour),
// pour que les identifiants restés à l'ancien format soient faciles à mettre à jour.
function suggererMotDePasseSimple(nomComplet){
  const premierMot = String(nomComplet||'').trim().split(/\s+/)[0] || 'apprenant';
  const base = premierMot.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'') || 'apprenant';
  const now = new Date();
  const dd = String(now.getDate()).padStart(2,'0');
  const mm = String(now.getMonth()+1).padStart(2,'0');
  return `${base}${dd}${mm}`;
}

// rechercherTelephoneApprenant — retrouve le numéro dans inscriptions via l'email
// du compte (portail_comptes n'a pas de colonne téléphone), pour pré-remplir
// automatiquement le champ WhatsApp de la modale Identifiants.
async function rechercherTelephoneApprenant(matricule, email){
  try{
    const db = getDBv30();
    let emailCible = email;
    if(!emailCible && matricule){
      // Jamais d'accès direct à portail_comptes : on passe par la passerelle admin (règle du projet).
      const comptes = await adminApi('lister_comptes', {}).then(r=>r.data||[]).catch(()=>[]);
      const compte = comptes.find(x=>String(x.matricule||'').toUpperCase()===String(matricule).toUpperCase());
      emailCible = compte?.email;
    }
    if(!emailCible) return '';
    const { data:insc } = await adminTable('inscriptions').select('telephone').eq('email', emailCible).order('created_at',{ascending:false}).limit(1).single();
    return insc?.telephone || '';
  }catch(_){ return ''; }
}

function copierChamp(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.select();
  navigator.clipboard?.writeText(el.value).then(()=>{
    const fb = document.getElementById('ident-feedback');
    if(fb){ fb.textContent="✅ Copié dans le presse-papiers"; setTimeout(()=>fb.textContent='',2000); }
  });
}

function buildIdentifiantsMessage(nomComplet){
  const mat = document.getElementById('ident-matricule')?.value||'';
  const pwd = document.getElementById('ident-pwd')?.value||'';
  return `Bonjour ${nomComplet},\n\nVoici vos identifiants pour accéder à votre espace étudiant EPPRIDAD :\n\n🔑 Matricule : ${mat}\n🔒 Mot de passe : ${pwd}\n\n👉 Connectez-vous ici : https://www.eppridad.com/espace-etudiant.html\n\nVous pourrez modifier votre mot de passe depuis votre espace une fois connecté(e).\n\nL'équipe EPPRIDAD`;
}

function copierTousIdentifiants(nomComplet){
  const msg = buildIdentifiantsMessage(nomComplet);
  navigator.clipboard?.writeText(msg).then(()=>{
    const fb = document.getElementById('ident-feedback');
    if(fb){ fb.textContent="✅ Message copié — vous pouvez le coller où vous voulez"; setTimeout(()=>{fb.textContent="";},3000); }
  });
}

function envoyerIdentifiantsWhatsApp(nomComplet){
  const tel = (document.getElementById('ident-tel')?.value||'').replace(/[^0-9]/g,'');
  const msg = buildIdentifiantsMessage(nomComplet);
  if(!tel){
    const fb = document.getElementById('ident-feedback');
    if(fb) fb.textContent="⚠️ Veuillez saisir un numéro avec indicatif pays avant d'envoyer.";
    return;
  }
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, '_blank');
}

async function reinitialiserMotDePasse(matricule){
  const pwd = document.getElementById('ident-pwd')?.value||genererMotDePasseAleatoire();
  if(!pwd || pwd.length<4){
    const fb=document.getElementById('ident-feedback');
    if(fb) fb.textContent="⚠️ Le mot de passe doit faire au moins 4 caractères.";
    return;
  }
  try{
    await adminApi('reinitialiser_mot_de_passe', { matricule, nouveauMotDePasse: pwd });
    const fb = document.getElementById('ident-feedback');
    if(fb) fb.textContent="✅ Mot de passe réinitialisé — transmettez-le maintenant à l'apprenant.";
  }catch(e){
    const fb = document.getElementById('ident-feedback');
    if(fb) fb.textContent="❌ Erreur : "+e.message;
  }
}

// ══════════════════════════════════════════════════════════════
// V32 — MODULE ADMIN APPRENANTS EN LIGNE
// Gestion complète depuis l'espace admin :
// - Liste des apprenants ENL (portail_comptes role=enligne)
// - Création compte apprenant en ligne
// - Gestion des accès formations (activer/désactiver/expiration)
// - Identifiants + envoi WhatsApp
// - Finances : récapitulatif paiements
// ══════════════════════════════════════════════════════════════


// Modal saisie paiement
function ouvrirPaiementModal(accesId, matricule, nomComplet, titreFormation){
  let modal = document.getElementById('paiementModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id='paiementModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:440px;width:100%;padding:0;overflow:hidden">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">💰 Enregistrer le paiement</div>
      <button onclick="document.getElementById('paiementModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div style="padding:22px">
      <div style="font-size:13px;color:rgba(255,255,255,.6);margin-bottom:16px">${escH(nomComplet)} — ${escH(titreFormation)}</div>
      <div style="display:grid;gap:12px">
        <div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Montant payé (FCFA)</label>
          <input id="pm-montant" type="number" placeholder="Ex: 12000" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Moyen de paiement</label>
          <select id="pm-moyen" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
            <option value="">— Choisir —</option>
            <option value="Wave">Wave</option>
            <option value="Airtel Money">Airtel Money</option>
            <option value="Moov Money">Moov Money</option>
            <option value="Amana">Amana</option>
            <option value="Nita">Nita</option>
            <option value="Espèces">Espèces</option>
            <option value="Virement">Virement bancaire</option>
            <option value="Autre">Autre</option>
          </select>
        </div>
        <div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Référence / N° transaction</label>
          <input id="pm-ref" type="text" placeholder="Ex: WV-2025-XXXXX" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:monospace;outline:none;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Lien preuve (Google Drive, image)</label>
          <input id="pm-preuve" type="text" placeholder="https://drive.google.com/..." style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
        </div>
      </div>
      <button onclick="sauvegarderPaiement('${accesId}')" style="width:100%;margin-top:18px;background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:12px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit">
        💾 Enregistrer le paiement
      </button>
      <div id="pm-feedback" style="margin-top:10px;font-size:12px;text-align:center;color:#81c784"></div>
    </div>
  </div>`;
  modal.style.display='flex';
}

// ── ACTIONS SENSIBLES DU CENTRE DE CONTRÔLE (étape 12) ───────────────────────
// Les accès aux formations et les certificats ne sont plus modifiés directement dans les tables :
// chaque action passe par une fonction du serveur qui exige une session de la Direction.
// Le jeton de session reste en mémoire (jamais dans le navigateur), comme le mot de passe.
var _adminTok = null;
async function adminJeton(renouveler){
  if(_adminTok && !renouveler) return _adminTok;
  if(!_s || _s.role!=='admin' || !_adminPwd) throw new Error('Session admin expirée. Reconnectez-vous.');
  const { data, error } = await getDBv30().rpc('admin_connexion', { p_password: _adminPwd });
  if(error) throw new Error(error.message || 'Connexion de la Direction impossible.');
  if(!data || !data.ok || !data.token) throw new Error((data && data.message) || 'Connexion de la Direction refusée.');
  _adminTok = data.token;
  return _adminTok;
}
async function adminSecure(fonction, params){
  for(let essai=0; essai<2; essai++){
    const jeton = await adminJeton(essai===1);
    const { data, error } = await getDBv30().rpc(fonction, Object.assign({ p_admin_token: jeton }, params||{}));
    if(error) throw new Error(error.message || 'Action refusée par le serveur.');
    if(data && data.ok) return data;
    if(data && data.code==='ADMIN_SESSION_INVALIDE' && essai===0){ _adminTok = null; continue; }
    throw new Error((data && data.message) || 'Action refusée par le serveur.');
  }
  throw new Error('Session admin expirée. Reconnectez-vous.');
}
// ── LECTURES ET MODIFICATIONS SÉCURISÉES DU CENTRE DE CONTRÔLE (sécurité, lot 2) ──────────────
// Les inscriptions, contacts et commandes ne sont plus lus ni modifiés directement dans les tables :
// le serveur vérifie la session de la Direction (admin_lire / admin_modifier). Les envois des formulaires
// publics (inscription, contact, commande) ne changent pas.
var ADMIN_TABLES_SECURISEES = ['inscriptions', 'contacts', 'commandes_marketplace', 'etudiants', 'notes', 'paiements', 'scolarite', 'absences',
  'acces_formations', 'certificats', 'progression_apprenant', 'resultats_quiz', 'soumissions_exercices', 'notifications_etudiant', 'quiz_questions'];
async function adminLireRest(table, o){
  const r = await adminSecure('admin_lire', { p_table: table, p_requete: { select: o.select || '*', order: o.order || null, limit: o.limit || null, filters: o.filters || [] } });
  return Array.isArray(r.data) ? r.data : [];
}
async function adminModifierRest(table, filtres, champs){
  await adminSecure('admin_modifier', { p_table: table, p_filtres: filtres || [], p_champs: champs || {} });
  return null;
}
// Imite db.from(table) de supabase-js (select, eq, gte, lte, in, order, limit, single…) et renvoie { data, error }.
// Les écritures (insert / update / delete) passent par admin_ecrire, ou admin_modifier pour les colonnes autorisées.
function adminTable(table){
  return tableSecurisee(table, adminLireRest, function(action, filtres, champs){
    if(action === 'update' && (ADMIN_CONTENUS[table] || []).indexOf('update') < 0) return adminModifierRest(table, filtres, champs);
    return adminEcrire(table, action, filtres, champs);
  });
}
// ── DONNÉES DES APPRENANTS EN LIGNE (sécurité, lot 3C) ────────────────────────────────────────
var TABLES_APPRENANT = ['acces_formations', 'certificats', 'progression_apprenant', 'resultats_quiz', 'soumissions_exercices', 'notifications_etudiant'];
function jetonApprenant(){ try{ return localStorage.getItem('eppr_session_token_v30') || ''; }catch(_){ return ''; } }
async function apprenantRpc(fonction, params){
  const { data, error } = await _db.rpc(fonction, Object.assign({ p_matricule: _s.matricule, p_token: jetonApprenant() }, params));
  if(error) throw new Error(error.message || 'Action refusée par le serveur.');
  if(data && data.ok) return data;
  if(data && data.code === 'SESSION'){
    if(typeof forceLogout === 'function') forceLogout('Votre session a expiré. Reconnectez-vous pour retrouver vos formations.');
  }
  throw new Error((data && data.message) || 'Action refusée par le serveur.');
}
async function apprenantLireRest(table, o){
  const r = await apprenantRpc('apprenant_lire', { p_table: table, p_requete: { select: o.select || '*', order: o.order || null, limit: o.limit || null, filters: o.filters || [] } });
  return Array.isArray(r.data) ? r.data : [];
}
function apprenantTable(table){
  return tableSecurisee(table, apprenantLireRest, function(action, filtres, champs){
    const lignes = Array.isArray(champs) ? champs : [champs];
    return lignes.reduce((p, c) => p.then(() => apprenantRpc('apprenant_ecrire', { p_table: table, p_action: action, p_filtres: filtres || [], p_champs: c || {} })), Promise.resolve());
  });
}
// ── ANNÉE SCOLAIRE AUTOMATIQUE ─────────────────────────────────────────────────────────────
// Plus d'année écrite en dur : on prend la plus récente présente dans les données (« 2025/2026 », « 2026-2027 »…).
// Quand les notes ou la scolarité de la nouvelle année sont saisies, l'affichage bascule tout seul.
function anneeDe(x){ const m = /^(\d{4})\D(\d{4})$/.exec(String(x||'').trim()); return m ? +m[1] : -1; }
function plusRecente(lignes, col){
  let best = null;
  (lignes||[]).forEach(l => { if(anneeDe(l[col]) > anneeDe(best)) best = l[col]; });
  return best;
}
function lignesAnnee(lignes, col, annee){ return (lignes||[]).filter(l => annee != null && anneeDe(l[col]) === anneeDe(annee)); }
// ── CACHET ET SIGNATURE DU DIRECTEUR GÉNÉRAL ─────────────────────────────────────────────────
// L'image n'est plus un fichier public du site : le serveur la fournit seulement à la Direction connectée
// ou à un apprenant connecté qui a obtenu un certificat. En cas d'échec, le certificat reste valable et
// contrôlable par son numéro et son QR code ; seule l'image du cachet n'apparaît pas.
var _cachetDG = null;
async function chargerCachet(){
  if(_cachetDG) return _cachetDG;
  try{
    const r = (typeof _s !== 'undefined' && _s && _s.role === 'admin') ? await adminSecure('admin_cachet', {}) : await apprenantRpc('apprenant_cachet', {});
    _cachetDG = (r && r.image) || null;
  }catch(_){ }
  return _cachetDG || '';
}
// Choisit le chemin sécurisé pour une table protégée ; null = lecture directe habituelle.
function routerTable(table){
  if(typeof _s === 'undefined' || !_s || !TABLES_APPRENANT) return null;
  if(_s.role === 'admin') return (TABLES_APPRENANT.indexOf(table) > -1 || table === 'quiz_questions') ? adminTable(table) : null;
  return TABLES_APPRENANT.indexOf(table) > -1 ? apprenantTable(table) : null;
}
function tableSecurisee(table, lire, ecrire){
  const q = { select: '*', filters: [], order: null, limit: null, mode: null };
  const filtre = op => (c, v) => { q.filters.push({ col: c, val: op + '.' + v }); return b; };
  const b = {
    select(c){ q.select = c || '*'; return b; },
    eq: filtre('eq'), neq: filtre('neq'), gt: filtre('gt'), gte: filtre('gte'), lt: filtre('lt'), lte: filtre('lte'), ilike: filtre('ilike'),
    in(c, liste){ q.filters.push({ col: c, val: 'in.(' + (liste || []).join(',') + ')' }); return b; },
    order(c, o){ q.order = c + '.' + (o && o.ascending === false ? 'desc' : 'asc'); return b; },
    limit(n){ q.limit = n; return b; },
    single(){ q.mode = 'single'; return b; },
    maybeSingle(){ q.mode = 'maybe'; return b; },
    then(ok, ko){ return executer().then(ok, ko); },
    catch(ko){ return executer().then(null, ko); },
    insert(champs){ return ecriture('insert', champs); },
    update(champs){ return ecriture('update', champs); },
    delete(){ return ecriture('delete', null); }
  };
  // En cas de refus, la promesse échoue : le message s'affiche dans le « catch » de l'écran appelant.
  function ecriture(action, champs){
    const filtres = [];
    let promesse = null;
    const lancer = () => promesse || (promesse = ecrire(action, filtres, champs).then(() => ({ data: null, error: null })));
    const e = {
      eq(c, v){ filtres.push({ col: c, val: 'eq.' + v }); return e; },
      select(){ return e; },
      then(ok, ko){ return lancer().then(ok, ko); },
      catch(ko){ return lancer().then(null, ko); }
    };
    return e;
  }
  async function executer(){
    try{
      let data = await lire(table, q);
      if(q.mode){
        if(!data.length) return q.mode === 'single' ? { data: null, error: { message: 'Aucune ligne trouvée.', code: 'PGRST116' } } : { data: null, error: null };
        data = data[0];
      }
      return { data, error: null };
    }catch(e){ return { data: null, error: { message: e.message } }; }
  }
  return b;
}
// Paiements de la période, chacun avec le nom de l'élève (remplace la jointure « etudiants(nom,prenom,matricule) »).
async function adminPaiementsAvecEleves(debut, fin){
  const p = await adminTable('paiements').select('*').gte('created_at', debut).lte('created_at', fin);
  if(p.error || !p.data || !p.data.length) return p;
  const ids = [...new Set(p.data.map(x => x.etudiant_id).filter(Boolean))];
  const e = ids.length ? await adminTable('etudiants').select('id,nom,prenom,matricule').in('id', ids) : { data: [] };
  const parId = {}; (e.data || []).forEach(x => { parId[x.id] = { nom: x.nom, prenom: x.prenom, matricule: x.matricule }; });
  return { data: p.data.map(x => Object.assign({}, x, { etudiants: parId[x.etudiant_id] || null })), error: null };
}
// Utilisé par js/supabase.js (sb.select / sb.update) pour les écrans hérités de js/espace-etudiant.js.
window.EPPR_ADMIN = {
  gere: function(table, methode){ return !!(_s && _s.role === 'admin') && ADMIN_TABLES_SECURISEES.indexOf(table) > -1 && (methode === 'GET' || methode === 'PATCH'); },
  lire: adminLireRest,
  modifier: adminModifierRest,
  ecrit: function(table, methode){ const a = ACTION_HTTP[methode]; return !!(_s && _s.role === 'admin') && !!a && (ADMIN_CONTENUS[table] || []).indexOf(a) > -1; },
  ecrire: function(table, methode, filtres, champs){ return adminEcrire(table, ACTION_HTTP[methode], filtres, champs); }
};

// ── ÉCRITURES SÉCURISÉES DES CONTENUS (sécurité, lot 3B) ─────────────────────────────────────
// Formations, modules, quiz, ressources, documents, galerie et boutique : la Direction les crée, modifie et supprime
// par admin_ecrire (le serveur vérifie sa session). Liste identique à public.admin_contenus_autorises().
var ADMIN_CONTENUS = {
  formations_enligne: ['update'],
  modules_cours: ['insert', 'update', 'delete'],
  quiz_questions: ['insert'],
  ressources_module: ['insert', 'delete'],
  cours_documents: ['insert', 'update', 'delete'],
  galerie: ['insert', 'update', 'delete'],
  produits_boutique: ['insert', 'update', 'delete'],
  notifications_etudiant: ['insert']
};
var ACTION_HTTP = { POST: 'insert', PATCH: 'update', DELETE: 'delete' };
async function adminEcrire(table, action, filtres, champs){
  const lignes = (action === 'insert' && Array.isArray(champs)) ? champs : [champs];
  let r = null;
  for(const c of lignes){
    r = await adminSecure('admin_ecrire', { p_table: table, p_action: action, p_filtres: filtres || [], p_champs: action === 'delete' ? null : (c || {}) });
  }
  return r;
}
// Imite db.from(table).insert(...) / .update(...).eq(...) / .delete().eq(...) de supabase-js.
// En cas de refus, la promesse échoue (le message s'affiche dans le « catch » de l'écran appelant).
function adminContenu(table){
  function ecriture(action, champs){
    const filtres = [];
    const b = {
      eq(c, v){ filtres.push({ col: c, val: 'eq.' + v }); return b; },
      then(ok, ko){ return adminEcrire(table, action, filtres, champs).then(() => ({ data: null, error: null })).then(ok, ko); }
    };
    return b;
  }
  return {
    insert(champs){ return ecriture('insert', champs); },
    update(champs){ return ecriture('update', champs); },
    delete(){ return ecriture('delete', null); }
  };
}

// Bouton « Révoquer » de la liste des accès : remplace, sans le modifier, l'ancien traitement de js/espace-etudiant.js
// (ce fichier est chargé avant celui-ci ; la fonction ci-dessous prend donc sa place).
async function revokeAcces(id){
  if(!confirm('Révoquer cet accès ?')) return;
  try{
    await adminSecure('admin_enl_acces_etat', { p_acces_id: id, p_actif: false });
    if(typeof showSuccess==='function') showSuccess('Accès révoqué.');
    if(typeof loadAcesList==='function') loadAcesList();
  }catch(e){ if(typeof showError==='function') showError('Erreur: '+e.message); else alert('Erreur : '+e.message); }
}

async function sauvegarderPaiement(accesId){
  const montant = parseInt(document.getElementById('pm-montant')?.value||'0');
  const moyen   = document.getElementById('pm-moyen')?.value||'';
  const ref     = document.getElementById('pm-ref')?.value||'';
  const preuve  = document.getElementById('pm-preuve')?.value||'';
  const fb      = document.getElementById('pm-feedback');
  if(!moyen){ if(fb) fb.textContent='⚠️ Veuillez choisir un moyen de paiement.'; return; }
  try{
    await adminSecure('admin_enl_acces_paiement', { p_acces_id: accesId, p_montant: montant||null, p_moyen: moyen||null, p_ref: ref||null, p_preuve: preuve||null });
    if(fb) fb.textContent='✅ Paiement enregistré avec succès';
    setTimeout(()=>{
      document.getElementById('paiementModal').style.display='none';
      loadAdmFinances();
    },1500);
  }catch(e){
    if(fb) fb.textContent='❌ Erreur : '+e.message;
  }
}

// ── GESTION APPRENANTS EN LIGNE (ENL) depuis admin ────────
// Accès rapide : créer un compte ENL + activer son accès formation
function ouvrirNouvelApprenant(){
  let modal = document.getElementById('newEnlModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='newEnlModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:480px;width:100%;padding:0;overflow:hidden;max-height:90vh;overflow-y:auto">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">➕ Nouvel apprenant en ligne</div>
      <button onclick="document.getElementById('newEnlModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div style="padding:22px;display:grid;gap:12px">
      ${[
        ['enl-nom','Nom complet','Moussa Abdou Ibrahim','text'],
        ['enl-tel','Téléphone (avec indicatif pays)','Ex: 22790000000','text'],
        ['enl-email','Email (optionnel)','email@example.com','email'],
        ['enl-pwd','Mot de passe initial','Généré automatiquement','text'],
      ].map(([id,lbl,ph,type])=>`<div>
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">${lbl}</label>
        <input id="${id}" type="${type}" placeholder="${ph}" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
      </div>`).join('')}
      <div>
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Formation à activer</label>
        <select id="enl-formation" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
          <option value="">Chargement…</option>
        </select>
      </div>
      <div>
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:6px">Durée d'accès</label>
        <select id="enl-duree" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
          <option value="3m">3 mois</option>
          <option value="6m">6 mois</option>
          <option value="1y" selected>1 an</option>
          <option value="2y">2 ans</option>
        </select>
      </div>
      <button onclick="creerApprenantenLigne()" style="width:100%;background:linear-gradient(135deg,var(--v3),var(--v4));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:13px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;margin-top:6px">
        ✅ Créer le compte et activer l'accès
      </button>
      <div id="enl-feedback" style="font-size:12px;text-align:center;color:#81c784;min-height:20px"></div>
    </div>
  </div>`;
  // Charger les formations dans le select
  getDBv30().from('formations_enligne').select('id,titre,emoji,prix_fcfa').order('ordre').then(({data:f})=>{
    const sel=document.getElementById('enl-formation');
    if(sel&&f) sel.innerHTML=f.map(fi=>`<option value="${fi.id}">${escH(fi.emoji+' '+fi.titre)} — ${fmt(fi.prix_fcfa)} FCFA</option>`).join('');
  });
  modal.style.display='flex';
  // Générer un mot de passe aléatoire dès l'ouverture
  setTimeout(()=>{ const f=document.getElementById('enl-pwd'); if(f&&!f.value) f.value=genererMotDePasseAleatoire(); },50);
}

async function creerApprenantenLigne(){
  const nom      = document.getElementById('enl-nom')?.value?.trim()||'';
  const tel      = (document.getElementById('enl-tel')?.value||'').replace(/[^0-9+]/g,'');
  const email    = document.getElementById('enl-email')?.value?.trim()||'';
  const pwd      = document.getElementById('enl-pwd')?.value||genererMotDePasseAleatoire();
  const formId   = document.getElementById('enl-formation')?.value||'';
  const duree    = document.getElementById('enl-duree')?.value||'1y';
  const fb       = document.getElementById('enl-feedback');

  if(!nom){ if(fb) fb.textContent='⚠️ Le nom complet est obligatoire.'; return; }
  if(!formId){ if(fb) fb.textContent='⚠️ Choisissez une formation.'; return; }

  // Générer un matricule unique
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).substr(2,4).toUpperCase();
  const mat = `ENL-${ts.slice(-4)}${rnd}`;

  // Calculer expiry
  const exp = new Date();
  if(duree==='3m') exp.setMonth(exp.getMonth()+3);
  else if(duree==='6m') exp.setMonth(exp.getMonth()+6);
  else if(duree==='2y') exp.setFullYear(exp.getFullYear()+2);
  else exp.setFullYear(exp.getFullYear()+1);
  const expStr = exp.toISOString().split('T')[0];

  if(fb) fb.textContent='⏳ Création en cours…';
  try{
    const db2=getDBv30();
    // Créer le compte via la passerelle admin sécurisée
    await adminApi('creer_compte_enligne', {
      matricule: mat, motDePasse: pwd, nomComplet: nom, email: email||null, expiryDate: expStr
    });
    // Activer l'accès à la formation
    await adminSecure('admin_enl_acces_activer', { p_matricule: mat, p_formation: formId, p_date_fin: expStr });

    if(fb) fb.textContent=`✅ Compte créé ! Matricule : ${mat}`;

    // Afficher les identifiants et proposer l'envoi WA
    setTimeout(()=>{
      document.getElementById('newEnlModal').style.display='none';
      openIdentifiantsModal(mat, nom, tel, email);
      // Pré-remplir le pwd dans la modal identifiants
      setTimeout(()=>{ const el=document.getElementById('ident-pwd'); if(el) el.value=pwd; },200);
    },1200);
  }catch(e){
    if(fb) fb.textContent='❌ Erreur : '+e.message;
  }
}

// ── BOUTON RAPIDE DANS LA SIDEBAR ADMIN ───────────────────
// Ajouter le bouton "Nouvel apprenant" dans le dashboard admin
var _admDashboardOriginal = typeof loadAdmDashboard === 'function' ? loadAdmDashboard : null;

// ══════════════════════════════════════════════════════════════
// PAGE ADMIN — APPRENANTS EN LIGNE
// Contrôle total : accès, progression, certificats, identifiants
// ══════════════════════════════════════════════════════════════

async function loadAdmEnLigne(){
  setTitle('Apprenants en ligne','Gestion & Contrôle');
  showPage('page-adm-enligne');
  const el = document.getElementById('page-adm-enligne');
  if(!el) return;

  el.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:20px">
      <div>
        <div style="font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--w)">📱 Apprenants en ligne</div>
        <div style="font-size:13px;color:var(--w3);margin-top:2px">Gestion complète des accès, formations et certificats</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="loadAdmEnLigne()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 16px;font-size:13px;font-weight:700;color:var(--w2);cursor:pointer;font-family:inherit">🔄 Actualiser</button>
        <button onclick="ouvrirNouvelApprenant()" style="background:linear-gradient(135deg,var(--v2),var(--v3));border:none;border-radius:9px;padding:9px 18px;font-size:13px;font-weight:800;color:var(--or);cursor:pointer;font-family:inherit">➕ Nouvel apprenant</button>
      </div>
    </div>

    <div id="enl-kpi" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:20px"></div>

    <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">
      <input id="enl-search" type="text" placeholder="🔍 Rechercher par nom ou matricule…" oninput="filtrerEnLigne()" style="flex:1;min-width:200px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 14px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
      <select id="enl-filter-statut" onchange="filtrerEnLigne()" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:9px;padding:9px 12px;font-size:13px;color:var(--w);font-family:inherit;outline:none">
        <option value="">Tous les statuts</option>
        <option value="actif">✅ Actif</option>
        <option value="expire">⛔ Expiré</option>
        <option value="suspendu">⏸ Suspendu</option>
      </select>
    </div>

    <div id="enl-table">Chargement…</div>`;

  try{
    const db2 = getDBv30();
    const [
      {data:acces},
      {data:formations},
      {data:certificats},
    ] = await Promise.all([
      db2.from('acces_formations').select('*').eq('actif',true),
      db2.from('formations_enligne').select('id,titre,emoji,prix_fcfa,filiere'),
      db2.from('certificats').select('matricule,formation_id,numero,mention,score_final,date_emission,valide'),
    ]);
    const comptesAll = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    // Apprenants en ligne UNIQUEMENT (rôle enligne) — les diplômants ont leur propre section
    const comptes = (comptesAll||[]).filter(c=>c.role==='enligne').sort((a,b)=>(a.nom_complet||'').localeCompare(b.nom_complet||''));

    // Progressions chargées séparément — table optionnelle, ne doit jamais bloquer
    let progressions = [];
    try{
      const res = await db2.from('resultats_quiz').select('matricule,module_id').limit(2000);
      progressions = res?.data || [];
    }catch(_){ progressions = []; }

    const formMap = {}; (formations||[]).forEach(f=>{formMap[f.id]=f;});
    const accesMap = {}; (acces||[]).forEach(a=>{
      if(!accesMap[a.matricule]) accesMap[a.matricule]=[];
      accesMap[a.matricule].push(a);
    });
    const certMap = {}; (certificats||[]).forEach(c=>{
      if(!certMap[c.matricule]) certMap[c.matricule]=[];
      certMap[c.matricule].push(c);
    });
    const progMap = {}; (progressions||[]).forEach(r=>{
      if(!progMap[r.matricule]) progMap[r.matricule]=new Set();
      progMap[r.matricule].add(r.module_id);
    });

    // Stocker pour filtrage
    window._enlData = {comptes:comptes||[], accesMap, certMap, formMap, progMap};

    // KPIs
    const actifs = (comptes||[]).filter(c=>c.statut==='actif');
    const expires = (comptes||[]).filter(c=>c.expiry_date && new Date(c.expiry_date)<new Date() && c.statut==='actif');
    const nbCerts = (certificats||[]).length;
    const caTotal = (acces||[]).reduce((s,a)=>s+(a.montant_paye||0),0);
    document.getElementById('enl-kpi').innerHTML = [
      {ico:'👥',lbl:'Apprenants',val:(comptes||[]).length,c:'var(--or)'},
      {ico:'✅',lbl:'Accès actifs',val:actifs.length,c:'#81c784'},
      {ico:'⛔',lbl:'Expirés',val:expires.length,c:'#ef9a9a'},
      {ico:'🏅',lbl:'Certificats',val:nbCerts,c:'#ffd54f'},
    ].map(k=>`<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:14px;text-align:center">
      <div style="font-size:22px;margin-bottom:4px">${k.ico}</div>
      <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:700;color:${k.c}">${k.val}</div>
      <div style="font-size:10px;color:var(--w3);margin-top:2px">${k.lbl}</div>
    </div>`).join('');

    afficherTableauEnLigne(comptes||[], accesMap, certMap, formMap);
  }catch(e){
    document.getElementById('enl-table').innerHTML=`<div style="color:#ef9a9a;padding:20px">Erreur : ${escH(e.message)}</div>`;
  }
}

function filtrerEnLigne(){
  if(!window._enlData) return;
  const q = (document.getElementById('enl-search')?.value||'').toLowerCase();
  const st = document.getElementById('enl-filter-statut')?.value||'';
  const {comptes,accesMap,certMap,formMap} = window._enlData;
  let filtered = comptes.filter(c=>{
    const match = !q || (c.nom_complet||'').toLowerCase().includes(q) || c.matricule.toLowerCase().includes(q);
    const isExpired = c.expiry_date && new Date(c.expiry_date)<new Date() && c.statut==='actif';
    const statutMatch = !st ||
      (st==='actif' && c.statut==='actif' && !isExpired) ||
      (st==='expire' && isExpired) ||
      (st==='suspendu' && c.statut==='suspendu');
    return match && statutMatch;
  });
  afficherTableauEnLigne(filtered, accesMap, certMap, formMap);
}

function afficherTableauEnLigne(comptes, accesMap, certMap, formMap){
  const el = document.getElementById('enl-table');
  if(!el) return;
  if(!comptes.length){
    el.innerHTML='<div style="text-align:center;padding:40px;color:var(--w3)">Aucun apprenant trouvé.</div>';
    return;
  }

  el.innerHTML = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:rgba(13,59,26,.8)">
      ${['Matricule','Nom complet','Statut','Actions'].map(h=>
        `<th style="padding:10px 12px;text-align:left;color:var(--or);font-size:11px;letter-spacing:.5px;font-weight:700;white-space:nowrap;border-bottom:2px solid rgba(201,168,76,.3)">${h}</th>`
      ).join('')}
    </tr></thead>
    <tbody>
    ${comptes.map((c,i)=>{
      const isExpired = c.expiry_date && new Date(c.expiry_date)<new Date() && c.statut==='actif';
      const bg = i%2===0?'rgba(255,255,255,.02)':'rgba(255,255,255,.04)';
      const statutColor = c.statut==='suspendu'?'#ef9a9a':isExpired?'#ffb74d':'#81c784';
      const statutLabel = c.statut==='suspendu'?'⏸ Suspendu':isExpired?'⛔ Expiré':'✅ Actif';
      const matJS = safeStr(c.matricule);
      const nomJS = safeStr((c.nom_complet||''));

      return `<tr style="background:${bg};border-bottom:1px solid rgba(255,255,255,.05)">
        <td style="padding:10px 12px;font-weight:800;color:var(--or);font-family:monospace;white-space:nowrap">${escH(c.matricule)}</td>
        <td style="padding:10px 12px">
          <div style="font-weight:700;color:var(--w)">${escH(c.nom_complet||'—')}</div>
          ${c.email?`<div style="font-size:10px;color:var(--w3)">${escH(c.email)}</div>`:''}
        </td>
        <td style="padding:10px 12px;white-space:nowrap"><span style="font-size:11px;font-weight:700;color:${statutColor}">${statutLabel}</span></td>
        <td style="padding:10px 12px">
          <button onclick="ouvrirFicheApprenantParMatricule('${matJS}','${nomJS}')" style="background:rgba(201,168,76,.18);color:var(--or);border:1px solid rgba(201,168,76,.35);border-radius:7px;padding:6px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">👁️ Voir détail</button>
      <button onclick="envoyerMessageApprenant('${matJS}','${nomJS}')" style="background:rgba(37,211,102,.1);color:#25D366;border:1px solid rgba(37,211,102,.25);border-radius:7px;padding:6px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">💬 Message</button>
        </td>
      </tr>`;
    }).join('')}
    </tbody>
  </table></div>`;
}

// ── FICHE DÉTAILLÉE D'UN APPRENANT (remplace les 4 boutons étalés) ──
async function ouvrirFicheApprenantParMatricule(matricule, nomComplet){
  let modal = document.getElementById('ficheApprenantModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='ficheApprenantModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal) modal.style.display='none';});
  }
  const matS=safeStr((matricule||''));
  const nomS=safeStr((nomComplet||''));
  modal.innerHTML=`<div style="background:#0f2818;border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:520px;width:100%;max-height:90vh;overflow-y:auto">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1">
      <div>
        <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">${escH(nomComplet||matricule)}</div>
        <div style="font-size:11px;color:rgba(255,255,255,.4);font-family:monospace;margin-top:2px">${escH(matricule)}</div>
      </div>
      <button onclick="document.getElementById('ficheApprenantModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:24px;cursor:pointer;line-height:1">×</button>
    </div>
    <div id="fiche-appr-mat-body" style="padding:20px"><div style="text-align:center;padding:30px;color:rgba(255,255,255,.4)">⏳ Chargement…</div></div>
  </div>`;
  modal.style.display='flex';
  try{
    const db2=getDBv30();
    const delaiDepasse = new Promise((_,reject)=>setTimeout(()=>reject(new Error("Le chargement prend trop de temps (connexion lente ou instable). Fermez cette fenêtre et réessayez.")), 12000));
    const [r1,r2,r3,r4]=await Promise.race([
      Promise.all([
        db2.from('acces_formations').select('*').eq('matricule',matricule).order('created_at',{ascending:false}),
        db2.from('certificats').select('*').eq('matricule',matricule).order('date_emission',{ascending:false}),
        db2.from('formations_enligne').select('id,titre,emoji,prix_fcfa'),
        db2.from('resultats_quiz').select('formation_id,pourcentage,reussi,created_at').eq('matricule',matricule).order('created_at',{ascending:false}),
      ]),
      delaiDepasse
    ]);
    const acces=r1.data||[], certs=r2.data||[], formations=r3.data||[], quiz=r4.data||[];
    const formMap={}; formations.forEach(f=>{formMap[f.id]=f;});
    const certMap={}; certs.forEach(c=>{certMap[c.formation_id]=c;});
    const progMap={};
    quiz.forEach(q=>{ if(!progMap[q.formation_id]||q.pourcentage>progMap[q.formation_id]) progMap[q.formation_id]=Math.round(q.pourcentage||0); });
    const body=document.getElementById('fiche-appr-mat-body');
    if(!body) return;
    body.innerHTML=`
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:10px">🎓 Formations & Progression</div>
      ${!acces.length
        ?'<div style="color:rgba(255,255,255,.4);font-style:italic;font-size:13px;margin-bottom:16px">Aucune formation activée.</div>'
        :acces.map(a=>{
          const f=formMap[a.formation_id];
          const pct=progMap[a.formation_id]||0;
          const cert=certMap[a.formation_id];
          const dateExp=a.date_expiration?new Date(a.date_expiration).toLocaleDateString('fr-FR'):'Illimité';
          return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:12px 14px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px">
              <div style="font-size:13px;font-weight:700;color:#fff">${escH(f?f.emoji+' '+f.titre:'Formation')}</div>
              <span style="font-size:10px;color:rgba(255,255,255,.4)">Expire : ${dateExp}</span>
            </div>
            <div style="height:6px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden;margin-bottom:4px">
              <div style="height:100%;width:${pct}%;background:${pct>=80?'#81c784':pct>=50?'#ffb74d':'#64b5f6'};border-radius:3px"></div>
            </div>
            <div style="font-size:10px;color:rgba(255,255,255,.4);margin-bottom:6px">${pct}% de progression</div>
            ${cert?`<div style="display:flex;align-items:center;justify-content:space-between;background:rgba(201,168,76,.08);border:1px solid rgba(201,168,76,.2);border-radius:7px;padding:8px 10px">
              <div style="font-size:11px;color:var(--or)">🏅 N° ${escH(cert.numero||'—')} · ${escH(cert.mention||'Bien')} · ${cert.score_final||0}%</div>
              <button onclick="voirCertifAdm(this)" data-num="${escH(cert.numero||'')}" data-nom="${nomS}" data-titre="${escH(f?.titre||'')}" data-mention="${escH(cert.mention||'Bien')}" data-score="${cert.score_final||0}" data-date="${cert.date_emission?new Date(cert.date_emission).toLocaleDateString('fr-FR'):''}" style="background:rgba(201,168,76,.2);color:var(--or);border:1px solid rgba(201,168,76,.35);border-radius:6px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">🖨️ Imprimer</button>
            </div>`:''}
          </div>`;
        }).join('')}
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:10px;margin-top:18px">⚙️ Actions</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
        <button onclick="openIdentifiantsModal('${matS}','${nomS}','','')" style="background:rgba(33,150,243,.12);color:#64b5f6;border:1px solid rgba(33,150,243,.25);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🔑 Identifiants</button>
        <button onclick="ouvrirModifierApprenant('${matS}')" style="background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">✏️ Modifier</button>
        <button onclick="ouvrirGestionAcces('${matS}','${nomS}')" style="background:rgba(22,80,63,.2);color:#81c784;border:1px solid rgba(76,175,80,.25);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🎓 Gérer accès</button>
        <button onclick="ouvrirGestionCertificats('${matS}','${nomS}')" style="background:rgba(201,168,76,.1);color:var(--or);border:1px solid rgba(201,168,76,.22);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🏅 Certificats</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button onclick="changerStatutApprenant('${matS}','suspendu');document.getElementById('ficheApprenantModal').style.display='none'" style="background:rgba(229,57,53,.1);color:#ef9a9a;border:1px solid rgba(229,57,53,.22);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">⏸ Suspendre</button>
        <button onclick="changerStatutApprenant('${matS}','actif');document.getElementById('ficheApprenantModal').style.display='none'" style="background:rgba(76,175,80,.1);color:#81c784;border:1px solid rgba(76,175,80,.22);border-radius:9px;padding:10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">▶️ Réactiver</button>
      </div>`;
  }catch(e){
    const body=document.getElementById('fiche-appr-mat-body');
    if(body) body.innerHTML=`<div style="color:#ef9a9a;padding:20px">Erreur : ${escH(e.message)}</div>`;
  }
}

async function ouvrirModifierApprenant(matricule){
  let modal = document.getElementById('modifApprModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='modifApprModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:440px;width:100%;padding:24px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">✏️ Modifier l'apprenant</div>
      <button onclick="document.getElementById('modifApprModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div style="text-align:center;padding:20px;color:var(--w3)">Chargement…</div>
  </div>`;
  modal.style.display='flex';

  try{
    const tousComptes = await adminApi('lister_comptes', {}).then(r=>r.data).catch(()=>[]);
    const c = (tousComptes||[]).find(x=>x.matricule===matricule);
    if(!c){ modal.querySelector('div>div:last-child').innerHTML='<div style="color:#ef9a9a">Compte introuvable.</div>'; return; }

    modal.querySelector('div').innerHTML=`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
        <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">✏️ Modifier — ${escH(c.matricule)}</div>
        <button onclick="document.getElementById('modifApprModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
      </div>
      <div style="display:grid;gap:12px">
        ${[
          ['ma-nom','Nom complet',c.nom_complet||'','text'],
          ['ma-email','Email',c.email||'','email'],
          ['ma-expiry','Date d\'expiration',c.expiry_date?c.expiry_date.split('T')[0]:'','date'],
        ].map(([id,lbl,val,type])=>`<div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:5px">${lbl}</label>
          <input id="${id}" type="${type}" value="${escH(val)}" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
        </div>`).join('')}
        <div>
          <label style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:rgba(255,255,255,.4);display:block;margin-bottom:5px">Statut du compte</label>
          <select id="ma-statut" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:14px;color:#fff;font-family:inherit;outline:none;box-sizing:border-box">
            <option value="actif" ${c.statut==='actif'?'selected':''}>✅ Actif</option>
            <option value="suspendu" ${c.statut==='suspendu'?'selected':''}>⏸ Suspendu</option>
            <option value="pending" ${c.statut==='pending'?'selected':''}>⏳ En attente</option>
          </select>
        </div>
        <button onclick="sauvegarderModifApprenant('${safeStr(matricule)}')" style="width:100%;background:linear-gradient(135deg,var(--v2),var(--v3));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:12px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;margin-top:4px">
          💾 Sauvegarder les modifications
        </button>
        <div id="ma-feedback" style="font-size:12px;text-align:center;color:#81c784;min-height:18px"></div>
      </div>`;
  }catch(e){
    modal.querySelector('div').innerHTML=`<div style="color:#ef9a9a;padding:20px">Erreur : ${escH(e.message)}</div>`;
  }
}

async function sauvegarderModifApprenant(matricule){
  const nom    = document.getElementById('ma-nom')?.value?.trim();
  const email  = document.getElementById('ma-email')?.value?.trim();
  const expiry = document.getElementById('ma-expiry')?.value;
  const statut = document.getElementById('ma-statut')?.value;
  const fb     = document.getElementById('ma-feedback');
  try{
    await adminApi('modifier_compte', {
      matricule, updates:{ nom_complet:nom||null, email:email||null, expiry_date:expiry||null }
    });
    await adminApi('changer_statut', { matricule, statut: statut||'actif' });
    if(fb) fb.textContent='✅ Modifications sauvegardées';
    window._enlData=null; // Forcer rechargement
    setTimeout(()=>{ document.getElementById('modifApprModal').style.display='none'; loadAdmEnLigne(); },1200);
  }catch(e){ if(fb) fb.textContent='❌ '+e.message; }
}

// ── GESTION DES ACCÈS FORMATIONS ──────────────────────────
async function ouvrirGestionAcces(matricule, nomComplet){
  let modal=document.getElementById('accesModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='accesModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:540px;width:100%;max-height:85vh;overflow-y:auto;padding:0">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">🎓 Accès formations — ${escH(nomComplet)}</div>
      <button onclick="document.getElementById('accesModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div id="acces-body" style="padding:22px">Chargement…</div>
  </div>`;
  modal.style.display='flex';

  try{
    const db2=getDBv30();
    const [{data:accesListe},{data:formations}]=await Promise.all([
      db2.from('acces_formations').select('*').eq('matricule',matricule),
      db2.from('formations_enligne').select('id,titre,emoji,prix_fcfa').order('ordre'),
    ]);
    const accesMap2={};(accesListe||[]).forEach(a=>{accesMap2[a.formation_id]=a;});

    const body=document.getElementById('acces-body');
    body.innerHTML=`
      <!-- Accès existants -->
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px">Formations accessibles</div>
      ${(accesListe||[]).length===0
        ? '<div style="color:var(--w3);font-style:italic;margin-bottom:20px">Aucun accès enregistré.</div>'
        : (accesListe||[]).map(a=>{
            const f=(formations||[]).find(ff=>ff.id===a.formation_id);
            const exp=a.date_fin?new Date(a.date_fin).toLocaleDateString('fr-FR'):'—';
            const isExp=a.date_fin&&new Date(a.date_fin)<new Date();
            return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px 14px;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <div>
                <div style="font-size:13px;font-weight:700;color:var(--w)">${escH(f?f.emoji+' '+f.titre:'Formation inconnue')}</div>
                <div style="font-size:11px;color:${isExp?'#ef9a9a':'#81c784'};margin-top:2px">${a.actif?'✅ Actif':'⛔ Inactif'} · Expire le ${exp}</div>
                ${a.montant_paye?`<div style="font-size:11px;color:var(--w3)">${a.moyen_paiement||'—'} · ${a.montant_paye.toLocaleString('fr-FR')} FCFA</div>`:''}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button onclick="prolongerAcces('${a.id}','${safeStr(matricule)}')" style="background:rgba(33,150,243,.15);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">📅 Prolonger</button>
                <button onclick="toggleAcces('${a.id}',${!a.actif},'${safeStr(matricule)}')" style="background:rgba(255,255,255,.07);color:var(--w2);border:1px solid rgba(255,255,255,.15);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">${a.actif?'⏸ Suspendre':'▶️ Activer'}</button>
                <button onclick="ouvrirPaiementModal('${a.id}','${safeStr(matricule)}','${safeStr(nomComplet)}','${safeStr(f?.titre||'')}')" style="background:rgba(201,168,76,.12);color:var(--or);border:1px solid rgba(201,168,76,.25);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">💰 Paiement</button>
              </div>
            </div>`;
          }).join('')}

      <!-- Ajouter une formation -->
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px;margin-top:20px">Ajouter une formation</div>
      <div style="display:grid;gap:10px">
        <select id="acces-new-form" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none">
          <option value="">— Choisir une formation —</option>
          ${(formations||[]).filter(f=>!accesMap2[f.id]).map(f=>`<option value="${f.id}">${escH(f.emoji+' '+f.titre)} — ${(f.prix_fcfa||0).toLocaleString('fr-FR')} FCFA</option>`).join('')}
        </select>
        <div style="display:flex;gap:8px">
          <select id="acces-new-duree" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none">
            <option value="3m">3 mois</option>
            <option value="6m">6 mois</option>
            <option value="1y" selected>1 an</option>
            <option value="2y">2 ans</option>
          </select>
          <button onclick="ajouterAccesFormation('${safeStr(matricule)}')" style="flex:1;background:linear-gradient(135deg,var(--v2),var(--v3));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:10px 16px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
            ➕ Activer l'accès
          </button>
        </div>
        <div id="acces-feedback" style="font-size:12px;text-align:center;color:#81c784;min-height:18px"></div>
      </div>`;
  }catch(e){
    document.getElementById('acces-body').innerHTML=`<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`;
  }
}

async function ajouterAccesFormation(matricule){
  const formId=document.getElementById('acces-new-form')?.value;
  const duree=document.getElementById('acces-new-duree')?.value||'1y';
  const fb=document.getElementById('acces-feedback');
  if(!formId){ if(fb) fb.textContent='⚠️ Choisissez une formation.'; return; }
  const exp=new Date();
  if(duree==='3m') exp.setMonth(exp.getMonth()+3);
  else if(duree==='6m') exp.setMonth(exp.getMonth()+6);
  else if(duree==='2y') exp.setFullYear(exp.getFullYear()+2);
  else exp.setFullYear(exp.getFullYear()+1);
  try{
    await adminSecure('admin_enl_acces_activer', { p_matricule: matricule, p_formation: formId, p_date_fin: exp.toISOString().split('T')[0] });
    if(fb) fb.textContent='✅ Accès activé avec succès';
    window._enlData=null;
    setTimeout(()=>ouvrirGestionAcces(matricule, ''), 1000);
  }catch(e){ if(fb) fb.textContent='❌ '+e.message; }
}

async function prolongerAcces(accesId, matricule){
  const mois=parseInt(prompt('Prolonger de combien de mois ?','6')||'0');
  if(!mois||mois<1) return;
  try{
    await adminSecure('admin_enl_acces_prolonger', { p_acces_id: accesId, p_mois: mois });
    toast('✅ Accès prolongé de '+mois+' mois');
    window._enlData=null;
    ouvrirGestionAcces(matricule,'');
  }catch(e){ toast('❌ '+e.message); }
}

async function toggleAcces(accesId, nouvelEtat, matricule){
  try{
    await adminSecure('admin_enl_acces_etat', { p_acces_id: accesId, p_actif: !!nouvelEtat });
    toast(nouvelEtat?'✅ Accès activé':'⏸ Accès suspendu');
    window._enlData=null;
    ouvrirGestionAcces(matricule,'');
  }catch(e){ toast('❌ '+e.message); }
}

async function changerStatutApprenant(matricule, statut){
  try{
    await adminApi('changer_statut', { matricule, statut });
    toast(statut==='actif'?'✅ Compte activé':'⏸ Compte suspendu');
    window._enlData=null;
    loadAdmEnLigne();
  }catch(e){ toast('❌ '+e.message); }
}

// ── GESTION DES CERTIFICATS ────────────────────────────────
async function ouvrirGestionCertificats(matricule, nomComplet){
  let modal=document.getElementById('certAdmModal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='certAdmModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:560px;width:100%;max-height:85vh;overflow-y:auto;padding:0">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">🏅 Certificats — ${escH(nomComplet)}</div>
      <button onclick="document.getElementById('certAdmModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div id="cert-adm-body" style="padding:22px">Chargement…</div>
  </div>`;
  modal.style.display='flex';

  try{
    const db2=getDBv30();
    const [{data:certs},{data:acces},{data:formations}]=await Promise.all([
      db2.from('certificats').select('*').eq('matricule',matricule).order('date_emission',{ascending:false}),
      db2.from('acces_formations').select('formation_id').eq('matricule',matricule).eq('actif',true),
      db2.from('formations_enligne').select('id,titre,emoji').order('ordre'),
    ]);
    const formMap2={}; (formations||[]).forEach(f=>{formMap2[f.id]=f;});
    const certFormIds=new Set((certs||[]).map(c=>c.formation_id));
    const accesFormIds=(acces||[]).map(a=>a.formation_id).filter(id=>!certFormIds.has(id));

    const body=document.getElementById('cert-adm-body');
    body.innerHTML=`
      <!-- Certificats existants -->
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px">Certificats émis</div>
      ${!(certs||[]).length
        ? '<div style="color:var(--w3);font-style:italic;margin-bottom:20px">Aucun certificat émis pour le moment.</div>'
        : (certs||[]).map(ct=>{
            const f=formMap2[ct.formation_id];
            const date=ct.date_emission?new Date(ct.date_emission).toLocaleDateString('fr-FR'):'—';
            return `<div style="background:rgba(201,168,76,.06);border:1px solid rgba(201,168,76,.2);border-radius:10px;padding:12px 14px;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
              <div>
                <div style="font-size:13px;font-weight:700;color:var(--w)">${escH(f?f.emoji+' '+f.titre:'Formation')}</div>
                <div style="font-size:11px;color:var(--or);margin-top:2px">N° ${escH(ct.numero||'—')} · ${escH(ct.mention||'Bien')} · ${ct.score_final||0}%</div>
                <div style="font-size:11px;color:var(--w3)">Émis le ${date} · ${ct.valide?'✅ Valide':'⛔ Révoqué'}</div>
              </div>
              <div style="display:flex;gap:6px">
                <button onclick="voirCertificat('${safeStr(ct.numero||'')}','${safeStr(nomComplet)}','${safeStr(f?.titre||'')}','${safeStr(ct.mention||'Bien')}',${ct.score_final||0},'${date}')" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">👁 Voir</button>
                <button onclick="toggleCertificat('${ct.id}',${!ct.valide},'${safeStr(matricule)}','${safeStr(nomComplet)}')" style="background:rgba(255,255,255,.07);color:var(--w2);border:1px solid rgba(255,255,255,.15);border-radius:7px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">${ct.valide?'⛔ Révoquer':'✅ Valider'}</button>
              </div>
            </div>`;
          }).join('')}

      <!-- Émettre un certificat manuellement -->
      ${accesFormIds.length?`
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--or);margin-bottom:12px;margin-top:20px">Émettre un certificat manuellement</div>
        <div style="display:grid;gap:10px">
          <select id="cert-form-sel" style="width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none">
            <option value="">— Formation (formations avec accès actif) —</option>
            ${accesFormIds.map(id=>`<option value="${id}">${escH(formMap2[id]?formMap2[id].emoji+' '+formMap2[id].titre:id)}</option>`).join('')}
          </select>
          <div style="display:flex;gap:8px">
            <select id="cert-mention-sel" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none">
              <option value="Bien">Bien</option>
              <option value="Très Bien">Très Bien</option>
              <option value="Excellence">Excellence</option>
              <option value="Passable">Passable</option>
            </select>
            <input id="cert-score-inp" type="number" value="80" min="0" max="100" placeholder="Score %" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);border-radius:9px;padding:10px 12px;font-size:13px;color:#fff;font-family:inherit;outline:none">
          </div>
          <button onclick="emettreManuelCertificat('${safeStr(matricule)}','${safeStr(nomComplet)}')" style="width:100%;background:linear-gradient(135deg,var(--v2),var(--v3));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:9px;padding:11px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit">
            🏅 Émettre le certificat
          </button>
          <div id="cert-feedback" style="font-size:12px;text-align:center;color:#81c784;min-height:18px"></div>
        </div>`
      :'<div style="color:var(--w3);font-style:italic;font-size:12px;margin-top:16px">Toutes les formations accessibles ont déjà un certificat.</div>'}`;
  }catch(e){
    document.getElementById('cert-adm-body').innerHTML=`<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`;
  }
}


function voirCertifAdm(btn){
  if(!btn) return;
  const num=btn.getAttribute('data-num')||'';
  const nom=btn.getAttribute('data-nom')||'';
  const titre=btn.getAttribute('data-titre')||'';
  const mention=btn.getAttribute('data-mention')||'Bien';
  const score=parseInt(btn.getAttribute('data-score')||'0');
  const date=btn.getAttribute('data-date')||'';
  voirCertificat(num,nom,titre,mention,score,date);
}
function voirCertificat(num,nom,form,mention,score,date){
  if(typeof imprimerCertificat==='function') imprimerCertificat(num,nom,form,mention,score,date);
}

async function toggleCertificat(certId, valide, matricule, nomComplet){
  try{
    await adminSecure('admin_enl_certificat_etat', { p_cert_id: certId, p_valide: !!valide });
    toast(valide?'✅ Certificat validé':'⛔ Certificat révoqué');
    ouvrirGestionCertificats(matricule, nomComplet);
  }catch(e){ toast('❌ '+e.message); }
}

async function emettreManuelCertificat(matricule, nomComplet){
  const formId=document.getElementById('cert-form-sel')?.value;
  const mention=document.getElementById('cert-mention-sel')?.value||'Bien';
  const score=parseInt(document.getElementById('cert-score-inp')?.value||'80');
  const fb=document.getElementById('cert-feedback');
  if(!formId){ if(fb) fb.textContent='⚠️ Choisissez une formation.'; return; }
  try{
    const rCert = await adminSecure('admin_enl_certificat_delivrer', { p_matricule: matricule, p_formation: formId, p_nom: nomComplet, p_score: score, p_mention: mention });
    const num = rCert.numero;
    if(fb) fb.textContent='✅ Certificat émis — N° '+num;
    window._enlData=null;
    setTimeout(()=>ouvrirGestionCertificats(matricule, nomComplet), 1500);
  }catch(e){ if(fb) fb.textContent='❌ '+e.message; }
}

// ── MISE À JOUR BADGE APPRENANTS EN LIGNE ─────────────────
async function refreshEnligneBadge(){
  try{
    const data = await adminApi('lister_comptes', { role:['enligne','etudiant'] }).then(r=>r.data).catch(()=>[]);
    const count = (data||[]).length;
    const badge = document.getElementById('enligneBadge');
    if(badge){ badge.textContent=count||0; badge.style.display=(count&&count>0)?'':'none'; }
  }catch(_){}
}

// Appeler refreshEnligneBadge au chargement admin
var _origAfterLogin = afterLogin;
afterLogin = function(){
  _origAfterLogin();
  if(_s && _s.role==='admin') setTimeout(refreshEnligneBadge, 800);
};

// Fonction utilitaire manquante

// ══════════════════════════════════════════════════════════════
// FONCTIONS MANQUANTES — appelées en onclick mais jamais définies
// Corrigé suite à audit : SyntaxError au clic sur ces boutons
// ══════════════════════════════════════════════════════════════

// Publier / dépublier une formation depuis la liste admin
async function togglePublicationFormation(formationId, publieActuel){
  const nouvelEtat = !publieActuel;
  if(!confirm(nouvelEtat ? 'Publier cette formation sur le site public ?' : 'Dépublier cette formation ? Elle ne sera plus visible des apprenants.')) return;
  try{
    const db2 = getDBv30();
    await adminContenu('formations_enligne').update({publie:nouvelEtat}).eq('id',formationId);
    toast(nouvelEtat ? '✅ Formation publiée' : '⏸ Formation dépubliée');
    if(typeof loadAdmFormations==='function') loadAdmFormations();
  }catch(e){
    toast('❌ Erreur : '+e.message);
  }
}

// Voir et gérer les modules + PDF d'une formation
async function voirModulesFormation(formationId, titreFormation){
  let modal = document.getElementById('modulesFormModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id='modulesFormModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:680px;width:100%;max-height:85vh;overflow-y:auto;padding:0">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0">
      <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff">⚙️ Modules & PDF</div>
      <button onclick="document.getElementById('modulesFormModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div id="modules-form-body" style="padding:22px">Chargement…</div>
  </div>`;
  modal.style.display='flex';

  try{
    const db2 = getDBv30();
    const {data:f} = await db2.from('formations_enligne').select('titre,emoji').eq('id',formationId).single();
    const {data:modules} = await db2.from('modules_cours').select('id,ordre,titre,contenu_html,pdf_url').eq('formation_id',formationId).order('ordre');

    const body = document.getElementById('modules-form-body');
    body.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:var(--w);margin-bottom:16px">${escH((f?.emoji||'📚')+' '+(f?.titre||titreFormation||'Formation'))}</div>
      ${(modules||[]).length===0
        ? '<div style="color:var(--w3);font-style:italic">Aucun module trouvé pour cette formation.</div>'
        : (modules||[]).map(m=>{
            const hasContent = m.contenu_html && m.contenu_html.length>500;
            const hasPdf = !!m.pdf_url;
            return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:12px 14px;margin-bottom:8px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <div style="font-size:13px;font-weight:700;color:var(--w)">Module ${m.ordre} — ${escH(m.titre||'Sans titre')}</div>
                <div style="display:flex;gap:6px">
                  <span style="font-size:10px;padding:3px 8px;border-radius:10px;background:${hasContent?'rgba(76,175,80,.15)':'rgba(255,152,0,.15)'};color:${hasContent?'#81c784':'#ffb74d'}">${hasContent?'✅ Contenu':'⚠️ Vide'}</span>
                  <span style="font-size:10px;padding:3px 8px;border-radius:10px;background:${hasPdf?'rgba(76,175,80,.15)':'rgba(255,152,0,.15)'};color:${hasPdf?'#81c784':'#ffb74d'}">${hasPdf?'✅ PDF':'⚠️ Pas de PDF'}</span>
                </div>
              </div>
              ${hasPdf?`<div style="margin-top:8px"><a href="${escH(m.pdf_url)}" target="_blank" style="font-size:11px;color:#64b5f6">🔗 Voir le PDF</a></div>`:''}
              <div style="margin-top:8px">
                <input id="pdf-input-${m.id}" type="text" placeholder="Coller le lien Google Drive du PDF…" value="${hasPdf?escH(m.pdf_url):''}" style="width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:7px;padding:7px 10px;font-size:11px;color:#fff;font-family:monospace;box-sizing:border-box;margin-bottom:6px">
                <button onclick="sauvegarderPdfModule('${m.id}','${formationId}','${safeStr(titreFormation||'')}')" style="background:rgba(201,168,76,.15);color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:7px;padding:6px 14px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit">💾 Enregistrer le PDF</button>
              </div>
            </div>`;
          }).join('')}
      <div id="modules-form-feedback" style="font-size:12px;text-align:center;color:#81c784;margin-top:10px"></div>
    `;
  }catch(e){
    document.getElementById('modules-form-body').innerHTML = `<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`;
  }
}

async function sauvegarderPdfModule(moduleId, formationId, titreFormation){
  const input = document.getElementById('pdf-input-'+moduleId);
  const url = input?.value?.trim();
  const fb = document.getElementById('modules-form-feedback');
  if(!url){ if(fb) fb.textContent="⚠️ Collez un lien avant d'enregistrer."; return; }
  try{
    await adminContenu('modules_cours').update({pdf_url:url}).eq('id',moduleId);
    if(fb) fb.textContent='✅ PDF enregistré pour ce module';
    setTimeout(()=>voirModulesFormation(formationId, titreFormation), 1000);
  }catch(e){
    if(fb) fb.textContent='❌ '+e.message;
  }
}

// Afficher les questions de quiz d'un module (depuis la bibliothèque / vue modules)
async function showQuizQuestions(moduleId, formationId, titreModule){
  let modal = document.getElementById('quizQuestionsModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id='quizQuestionsModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:600px;width:100%;max-height:85vh;overflow-y:auto;padding:0">
    <div style="background:rgba(255,255,255,.04);padding:16px 22px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0">
      <div style="font-family:'Playfair Display',serif;font-size:16px;font-weight:700;color:#fff">❓ Questions — ${escH(titreModule||'Module')}</div>
      <button onclick="document.getElementById('quizQuestionsModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:22px;cursor:pointer">×</button>
    </div>
    <div id="quiz-q-body" style="padding:22px">Chargement…</div>
  </div>`;
  modal.style.display='flex';

  try{
    const db2 = getDBv30();
    const {data:questions} = await db2.from('quiz_questions').select('*').eq('module_id',moduleId).order('ordre');
    const body = document.getElementById('quiz-q-body');
    if(!(questions||[]).length){
      body.innerHTML = '<div style="color:var(--w3);font-style:italic">Aucune question de quiz pour ce module.</div>';
      return;
    }
    body.innerHTML = (questions||[]).map((q,i)=>{
      const opts = [['a',q.option_a],['b',q.option_b],['c',q.option_c],['d',q.option_d]];
      return `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:14px;margin-bottom:10px">
        <div style="font-size:13px;font-weight:700;color:var(--w);margin-bottom:8px">${i+1}. ${escH(q.question)}</div>
        ${opts.map(([k,v])=>`<div style="font-size:12px;padding:4px 0;color:${k===q.reponse_correcte?'#81c784':'var(--w3)'}">${k===q.reponse_correcte?'✅':'○'} ${escH(v||'')}</div>`).join('')}
        ${q.explication?`<div style="font-size:11px;color:var(--or);margin-top:8px;font-style:italic">💡 ${escH(q.explication)}</div>`:''}
      </div>`;
    }).join('');
  }catch(e){
    document.getElementById('quiz-q-body').innerHTML = `<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`;
  }
}

// ══════════════════════════════════════════════════════════════
// SURCHARGE — loadInscriptions
// Corrige : SyntaxError au chargement quand un champ texte libre
// (message, résumé, note admin, ville) contient backtick, ${ },
// apostrophe ou guillemet non échappé, qui cassait le template
// literal entier et empêchait tous les boutons de fonctionner.
// ══════════════════════════════════════════════════════════════
async function loadInscriptions() {
  const container = document.getElementById('inscriptionsList');
  if (!container) return;

  const typeFilter   = document.getElementById('insc-filter-type')?.value   || '';
  const statutFilter = document.getElementById('insc-filter-statut')?.value || '';

  container.innerHTML = '<div style="text-align:center;padding:32px;color:var(--text3)"><div style="font-size:28px;margin-bottom:10px">⏳</div>Chargement des inscriptions…</div>';

  try {
    const all = await sb.select('inscriptions', { order: 'created_at.desc', limit: 200 });
    const inscriptions = all || [];

    const sbar = document.getElementById('inscStatsBar');
    if(sbar){
      const tot    = inscriptions.length;
      const nv     = inscriptions.filter(i=>i.statut==='nouveau').length;
      const enl    = inscriptions.filter(i=>i.type_inscription==='enligne').length;
      const traite = inscriptions.filter(i=>i.statut==='traite').length;
      sbar.innerHTML = [
        {lbl:'Total',val:tot,bg:'var(--surface2)',c:'var(--text)'},
        {lbl:'Nouvelles',val:nv,bg:'#fdecea',c:'#c62828'},
        {lbl:'En ligne',val:enl,bg:'#e3f2fd',c:'#1565c0'},
        {lbl:'Traitées',val:traite,bg:'#e8f5e9',c:'#2e7d32'},
      ].map(s=>`<div style="background:${s.bg};border-radius:8px;padding:5px 12px;font-size:11.5px;font-weight:700;color:${s.c};white-space:nowrap">${s.lbl} <span style="font-family:'Playfair Display',serif;font-size:14px">${s.val}</span></div>`).join('');
    }

    let filtered = inscriptions;
    if(typeFilter)   filtered = filtered.filter(i=>i.type_inscription===typeFilter);
    if(statutFilter) filtered = filtered.filter(i=>i.statut===statutFilter);

    const badge = document.getElementById('inscBadge');
    if(badge){ const nv=inscriptions.filter(i=>i.statut==='nouveau').length; badge.textContent=nv||'0'; }
    const ib=document.getElementById('bnavInscBadge');
    if(ib){ const nv=inscriptions.filter(i=>i.statut==='nouveau').length; ib.textContent=nv; ib.style.display=nv?'block':'none'; }

    if(!filtered.length){
      container.innerHTML='<div style="text-align:center;padding:40px;color:var(--text3)"><div style="font-size:36px;margin-bottom:12px">📭</div><div style="font-size:14px">Aucune demande ne correspond aux filtres sélectionnés.</div></div>';
      return;
    }

    container.innerHTML = filtered.map(i => {
      try {
        return renderInscriptionCard(i);
      } catch(cardErr) {
        // ── ISOLATION DE PANNE ───────────────────────────────
        // Si UNE carte échoue (donnée corrompue : backtick, ${ }, etc.)
        // elle affiche un encart d'erreur compact SANS casser les autres cartes.
        console.error('[Carte inscription en erreur]', i.id, i.reference, cardErr);
        return `<div style="background:rgba(229,57,53,.08);border:1px solid rgba(229,57,53,.3);border-radius:12px;padding:14px 18px;margin-bottom:10px">
          <div style="font-size:13px;font-weight:700;color:#ef9a9a">⚠️ Erreur d'affichage — Inscription #${i.id||'?'} (Réf: ${(i.reference||'—').toString().replace(/[<>&]/g,'')})</div>
          <div style="font-size:11px;color:rgba(255,255,255,.5);margin-top:4px">Une donnée de cette inscription contient un caractère incompatible (ex: backtick ou symbole spécial). Les autres inscriptions ne sont pas affectées.</div>
          <div style="font-size:10px;color:rgba(255,255,255,.3);margin-top:4px;font-family:monospace">${(cardErr.message||'').toString().replace(/[<>&]/g,'').slice(0,80)}</div>
        </div>`;
      }
    }).join('');

  } catch(err) {
    container.innerHTML = `<div style="color:#e53935;padding:20px;border-radius:10px;background:#fdecea;font-size:13px"><strong>Erreur de chargement</strong><br>${escH(err.message)}<br><br>Vérifiez que la table "inscriptions" existe dans Supabase et que le patch SQL V3 a bien été exécuté.</div>`;
  }
}

// ── Construction d'une carte d'inscription individuelle ───────
// Isolée dans sa propre fonction pour permettre le try/catch par carte
// dans loadInscriptions() ci-dessus, sans dupliquer la logique.
function renderInscriptionCard(i){
      // safeAttr — pour les attributs onclick (JS string literal context)
      const safeAttr = s => safeStr(s);
      // safeHtml — pour le texte affiché à l'écran (HTML context) — empêche toute injection de balise/backtick
      const safeHtml = s => escH(s);

      // Tables de correspondance — locales à la carte (chaque appel de renderInscriptionCard en a besoin)
      const typeLabels = { diplomante:'🎓 Diplômante', courte:'📜 Courte', enligne:'💻 En ligne', presentiel:'🏫 Présentiel', accompagnement:'🤝 Accompagnement' };
      const typeBg     = { diplomante:'#1e6b54', courte:'#7d5a00', enligne:'#1565c0', presentiel:'#5a2d82', accompagnement:'#2e7d32' };
      const statBg     = { nouveau:'#c62828', en_cours:'#e65100', en_attente:'#ef6c00', traite:'#2e7d32', annule:'#757575' };
      const statLbl    = { nouveau:'Nouveau', en_cours:'En cours', en_attente:'En attente de paiement', traite:'Traité', annule:'Annulé' };

      const tel = normaliserTel(i.telephone);
      const whatsappMsg = i.type_inscription==='accompagnement'
        ? `Bonjour ${safeHtml(i.prenom)||''}, l'EPPRIDAD a bien reçu votre demande d'accompagnement technique (${safeHtml(i.filiere)||'offre à préciser'}). Nous vous appelons pour fixer les détails : date, lieu et conditions.\n📞 +227 99 85 15 32`
        : i.type_inscription==='enligne'
        ? `Bonjour ${safeHtml(i.prenom)||''}, votre demande d'accès EPPRIDAD a bien été reçue.\n\nNous allons activer votre espace d'apprentissage dans les 24h.\n\nEn attendant, n'hésitez pas à nous contacter : +227 99 85 15 32 🎓`
        : `Bonjour ${safeHtml(i.prenom)||''}, nous avons bien reçu votre dossier d'inscription EPPRIDAD (Réf: ${safeHtml(i.reference)||'—'}).\n\nNotre équipe vous contactera dans les 48h pour la suite de votre admission.\n📞 +227 99 85 15 32`;

      const dateStr = i.created_at ? new Date(i.created_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}) : '—';
      const isNew = i.statut === 'nouveau';

      return `
      <div class="insc-card${isNew?' insc-card--new':''}" style="background:${isNew?'rgba(198,40,40,.06)':'rgba(255,255,255,.04)'};border-radius:14px;border:1px solid ${isNew?'rgba(198,40,40,.25)':'rgba(255,255,255,.1)'};padding:16px 18px;margin-bottom:10px;transition:all .2s;${isNew?'box-shadow:0 0 0 2px rgba(198,40,40,.1)':''}">
        <div style="display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap">

          <div style="flex:1;min-width:220px">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <div onclick="ouvrirFicheApprenant('${safeAttr(i.email)}','${safeAttr(i.prenom)}','${safeAttr(i.nom)}','${safeAttr(i.telephone)}','${safeAttr(i.reference)}')" style="font-size:15px;font-weight:800;color:#fff;cursor:pointer;text-decoration:underline;text-decoration-color:rgba(201,168,76,.35);text-decoration-thickness:1.5px" title="Cliquer pour voir la fiche complète de l'apprenant">${safeHtml(i.prenom)||''} ${safeHtml(i.nom)||''} 🔍</div>
              <span style="background:${statBg[i.statut]||'#757575'};color:#fff;font-size:10px;padding:2px 9px;border-radius:20px;font-weight:700;letter-spacing:.3px">${statLbl[i.statut]||safeHtml(i.statut)}</span>
              <span style="background:${typeBg[i.type_inscription]||'#444'};color:#fff;font-size:10px;padding:2px 9px;border-radius:20px;font-weight:700">${typeLabels[i.type_inscription]||safeHtml(i.type_inscription)||'—'}</span>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:8px">
              <div style="font-size:12.5px;color:rgba(255,255,255,.7);display:flex;align-items:center;gap:5px">
                <span>📞</span> <a href="tel:${safeHtml(i.telephone)||''}" style="color:#81c784;font-weight:600;text-decoration:none">${safeHtml(i.telephone)||'—'}</a>
              </div>
              ${i.email?`<div style="font-size:12.5px;color:rgba(255,255,255,.7);display:flex;align-items:center;gap:5px"><span>✉️</span> <a href="mailto:${safeHtml(i.email)}" style="color:#81c784;font-weight:600;text-decoration:none">${safeHtml(i.email)}</a></div>`:''}
              ${i.ville?`<div style="font-size:12px;color:rgba(255,255,255,.45)">📍 ${safeHtml(i.ville)}</div>`:''}
            </div>

            ${(i.type_inscription==='enligne'||/^ENL-/.test(i.reference||''))&&i.filiere?`<div style="font-size:14px;color:#fff;background:rgba(201,168,76,.12);border-radius:8px;padding:9px 12px;margin-bottom:6px;border-left:3px solid var(--or)"><span style="font-size:11px;color:var(--or);font-weight:800;text-transform:uppercase;letter-spacing:.6px;display:block;margin-bottom:2px">Formation choisie</span><strong>${safeHtml(i.filiere)}</strong></div>`:''}
            ${i.resume?`<div style="font-size:12.5px;color:rgba(255,255,255,.75);background:rgba(255,255,255,.06);border-radius:8px;padding:8px 12px;margin-bottom:6px;border-left:3px solid var(--or)">${safeHtml(i.resume)}</div>`:''}
            ${i.message?`<div style="font-size:11.5px;color:rgba(255,255,255,.6);margin-bottom:6px;font-style:italic;background:rgba(201,168,76,.08);border-radius:6px;padding:6px 10px;border-left:3px solid rgba(201,168,76,.4)">"${safeHtml(String(i.message).substring(0,120))}${String(i.message).length>120?'…':''}"</div>`:''}
            ${i.note_admin?`<div style="font-size:11.5px;color:#90caf9;margin-bottom:6px;background:rgba(25,118,210,.12);border-radius:6px;padding:6px 10px">📝 ${safeHtml(i.note_admin)}</div>`:''}

            <div style="font-size:10.5px;color:rgba(255,255,255,.4);display:flex;gap:12px;flex-wrap:wrap">
              <span>Réf: <strong style="color:rgba(255,255,255,.6)">${safeHtml(i.reference)||'—'}</strong></span>
              <span>📅 ${dateStr}</span>
              ${i.paiement?`<span>💳 ${safeHtml(i.paiement)}</span>`:''}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:7px;flex-shrink:0;min-width:130px">
            ${i.type_inscription==='enligne'&&i.statut!=='traite'?`
            <button onclick="quickActiverAcces('${safeAttr(i.reference)}','${safeAttr(i.prenom)}','${safeAttr(i.nom)}','${safeAttr(i.telephone)}','${safeAttr(i.email)}','${safeAttr(i.filiere)}','${safeAttr(extraireOrdreFormation(i.resume, i.note_admin))}')"
              style="background:linear-gradient(135deg,#0b2f25,#16503f);color:#C9A84C;border:none;border-radius:9px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;text-align:center;letter-spacing:.3px;box-shadow:0 4px 14px rgba(22,80,63,.35);transition:all .2s"
              onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''">
              🔑 Activer l'accès en ligne
            </button>`:''}
            ${i.type_inscription!=='enligne'&&i.statut!=='traite'?`
            <button onclick="updateInscriptionStatus('${safeAttr(i.id)}','traite');toast('✅ Inscription validée',3500);"
              style="background:linear-gradient(135deg,#1a3a2a,#2e7d52);color:#a8e6c0;border:none;border-radius:9px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;text-align:center;letter-spacing:.3px;box-shadow:0 4px 14px rgba(46,125,82,.3);transition:all .2s"
              onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''">
              ✅ Valider l'inscription
            </button>`:''}

            <a href="tel:${safeHtml(i.telephone)||''}"
              style="background:var(--primary);color:#fff;border-radius:9px;padding:8px 14px;font-size:12px;font-weight:700;text-decoration:none;text-align:center;transition:all .2s"
              onmouseover="this.style.opacity='.85'" onmouseout="this.style.opacity='1'">
              📞 Appeler
            </a>

            <a href="https://wa.me/${tel}?text=${encodeURIComponent(whatsappMsg)}" target="_blank"
              style="background:#25D366;color:#fff;border-radius:9px;padding:8px 14px;font-size:12px;font-weight:700;text-decoration:none;text-align:center;transition:all .2s"
              onmouseover="this.style.opacity='.85'" onmouseout="this.style.opacity='1'">
              💬 WhatsApp
            </a>

            <select onchange="updateInscriptionStatus('${safeAttr(i.id)}',this.value)"
              style="font-size:11.5px;padding:7px 10px;border:1px solid rgba(255,255,255,.15);border-radius:9px;background:rgba(255,255,255,.08);cursor:pointer;font-family:inherit;color:#fff;font-weight:600">
              <option ${i.statut==='nouveau'?'selected':''} value="nouveau">🔴 Nouveau</option>
              <option ${i.statut==='en_cours'?'selected':''} value="en_cours">🟡 En cours</option>
              <option ${i.statut==='traite'?'selected':''} value="traite">🟢 Traité</option>
              <option ${i.statut==='annule'?'selected':''} value="annule">⚫ Annulé</option>
            </select>
          </div>
        </div>
      </div>`;
}

// ══════════════════════════════════════════════════════════════
// FICHE COMPLÈTE APPRENANT — depuis Inscriptions
// Permet de diagnostiquer et résoudre un problème SANS toucher au code :
// voir tous les comptes liés, l'accès, la progression, les exercices,
// renvoyer/réinitialiser les identifiants, activer une nouvelle formation.
// ══════════════════════════════════════════════════════════════
async function ouvrirFicheApprenant(email, prenom, nom, telephone, reference){
  let modal = document.getElementById('ficheApprModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id='ficheApprModal';
    modal.style.cssText='display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.7);align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(modal);
    modal.addEventListener('click',e=>{if(e.target===modal)modal.style.display='none';});
  }
  modal.innerHTML=`<div style="background:var(--v1,#0f2818);border:1px solid rgba(201,168,76,.25);border-radius:16px;max-width:720px;width:100%;max-height:88vh;overflow-y:auto;padding:0">
    <div style="background:rgba(255,255,255,.04);padding:18px 24px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1">
      <div>
        <div style="font-family:'Playfair Display',serif;font-size:18px;font-weight:700;color:#fff">👤 ${escH(prenom)} ${escH(nom)}</div>
        <div style="font-size:11px;color:rgba(255,255,255,.4);margin-top:2px">Fiche complète — accès, progression, exercices</div>
      </div>
      <button onclick="document.getElementById('ficheApprModal').style.display='none'" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:24px;cursor:pointer">×</button>
    </div>
    <div id="fiche-appr-body" style="padding:24px">
      <div style="text-align:center;padding:30px;color:var(--w3)">⏳ Recherche de tous les comptes liés…</div>
    </div>
  </div>`;
  modal.style.display='flex';

  // Filet de sécurité : si rien n'a remplacé le message de chargement après 12s
  // (connexion lente, requête qui ne répond ni en succès ni en échec), on le dit
  // clairement au lieu de laisser la fenêtre bloquée indéfiniment sans explication.
  setTimeout(()=>{
    const b = document.getElementById('fiche-appr-body');
    if(b && b.innerHTML.includes('Recherche de tous les comptes liés')){
      b.innerHTML = '<div style="text-align:center;padding:30px;color:#ef9a9a">Le chargement prend trop de temps (connexion lente ou instable).<br>Fermez cette fenêtre et réessayez.</div>';
    }
  }, 12000);

  try{
    const db2 = getDBv30();

    // Recherche via adminApi('lister_comptes') — jamais d'accès direct à portail_comptes
    let comptes = [];
    const tousComptes = await adminApi('lister_comptes', {}).then(r=>r.data||[]).catch(()=>[]);
    if(email){
      const emailNorm = email.trim().toLowerCase();
      comptes = tousComptes.filter(c => c.role !== 'admin' && (c.email||'').toLowerCase() === emailNorm);
    }
    if(!comptes.length){
      const prenomTrim = (prenom||'').trim().toLowerCase();
      const nomTrim    = (nom||'').trim().toLowerCase();
      comptes = tousComptes.filter(c =>
        c.role !== 'admin' &&
        (c.nom_complet||'').toLowerCase().includes(prenomTrim) &&
        (c.nom_complet||'').toLowerCase().includes(nomTrim)
      );
    }

    // 2. Inscriptions liées (par email ou référence)
    const {data:inscriptionsLiees} = email
      ? await adminTable('inscriptions').select('*').eq('email', email)
      : await adminTable('inscriptions').select('*').eq('reference', reference);

    // Inscription précise concernée par cette fiche (utilisée pour retrouver la bonne formation)
    const inscriptionCiblee = (inscriptionsLiees||[]).find(x=>x.reference===reference)
      || (inscriptionsLiees||[]).find(x=>x.statut!=='traite')
      || (inscriptionsLiees||[])[0];
    const ordreFormationCible = extraireOrdreFormation(inscriptionCiblee?.resume, inscriptionCiblee?.note_admin);

    const body = document.getElementById('fiche-appr-body');

    if(!comptes.length){
      body.innerHTML = `
        <div style="background:rgba(255,152,0,.1);border:1px solid rgba(255,152,0,.3);border-radius:10px;padding:16px;margin-bottom:16px">
          <div style="font-size:13px;font-weight:700;color:#ffb74d">⚠️ Aucun compte d'accès actif trouvé pour cette personne.</div>
          <div style="font-size:12px;color:rgba(255,255,255,.5);margin-top:6px">L'inscription existe mais aucun accès n'a encore été activé, ou le compte a été créé sous un email différent.</div>
        </div>
        <button onclick="quickActiverAcces('${safeStr(reference)}','${safeStr(prenom)}','${safeStr(nom)}','${safeStr(telephone)}','${safeStr(email)}','','${safeStr(ordreFormationCible)}')" style="width:100%;background:linear-gradient(135deg,var(--v2),var(--v3));color:var(--or);border:1px solid rgba(201,168,76,.3);border-radius:10px;padding:13px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit">
          🔑 Activer un nouvel accès maintenant
        </button>`;
      return;
    }

    // Si un seul compte trouvé → ouvrir la belle fiche détaillée par matricule
    if(comptes.length === 1){
      modal.style.display='none';
      return ouvrirFicheApprenantParMatricule(comptes[0].matricule, comptes[0].nom_complet);
    }

    // Plusieurs comptes → afficher liste avec actions
    let html = '';
    if(comptes.length > 1){
      html += `<div style="background:rgba(255,152,0,.1);border:1px solid rgba(255,152,0,.3);border-radius:10px;padding:12px 16px;margin-bottom:16px;font-size:12px;color:#ffb74d">
        ⚠️ <strong>${comptes.length} comptes différents</strong> trouvés pour cette personne. C'est probablement la cause de sa difficulté à se connecter — elle a peut-être utilisé les identifiants du mauvais compte. Vérifiez ci-dessous lequel est le bon et désactivez les autres si besoin.
      </div>`;
    }

    for(const compte of comptes){
      const [{data:acces},{data:formations},{data:certs},{data:resultats},{data:soumissions}] = await Promise.all([
        db2.from('acces_formations').select('*').eq('matricule',compte.matricule),
        db2.from('formations_enligne').select('id,titre,emoji'),
        db2.from('certificats').select('*').eq('matricule',compte.matricule),
        db2.from('resultats_quiz').select('*').eq('matricule',compte.matricule),
        db2.from('soumissions_exercices').select('*').eq('matricule',compte.matricule),
      ]);
      const formMap = {}; (formations||[]).forEach(f=>{formMap[f.id]=f;});
      const isExpired = compte.expiry_date && new Date(compte.expiry_date)<new Date();

      html += `<div style="background:rgba(255,255,255,.04);border:1px solid rgba(201,168,76,.2);border-radius:14px;padding:18px;margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <div style="font-family:monospace;font-size:15px;font-weight:800;color:var(--or)">${escH(compte.matricule)}</div>
            <div style="font-size:11px;color:rgba(255,255,255,.4);margin-top:2px">${escH(compte.email||"Pas d'email")} · Créé le ${compte.date_creation?new Date(compte.date_creation).toLocaleDateString('fr-FR'):'—'}</div>
          </div>
          <span style="font-size:11px;font-weight:700;padding:4px 10px;border-radius:20px;background:${compte.statut==='suspendu'?'rgba(229,57,53,.15)':isExpired?'rgba(255,152,0,.15)':'rgba(76,175,80,.15)'};color:${compte.statut==='suspendu'?'#ef9a9a':isExpired?'#ffb74d':'#81c784'}">${compte.statut==='suspendu'?'⏸ Suspendu':isExpired?'⛔ Expiré':'✅ Actif'}</span>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px;margin-bottom:14px">
          <div style="background:rgba(255,255,255,.04);border-radius:8px;padding:8px;text-align:center">
            <div style="font-size:18px;font-weight:700;color:#81c784">${(acces||[]).filter(a=>a.actif).length}</div>
            <div style="font-size:9px;color:rgba(255,255,255,.4)">Formations actives</div>
          </div>
          <div style="background:rgba(255,255,255,.04);border-radius:8px;padding:8px;text-align:center">
            <div style="font-size:18px;font-weight:700;color:#64b5f6">${(resultats||[]).length}</div>
            <div style="font-size:9px;color:rgba(255,255,255,.4)">Quiz passés</div>
          </div>
          <div style="background:rgba(255,255,255,.04);border-radius:8px;padding:8px;text-align:center">
            <div style="font-size:18px;font-weight:700;color:#ce93d8">${(soumissions||[]).length}</div>
            <div style="font-size:9px;color:rgba(255,255,255,.4)">Exercices soumis</div>
          </div>
          <div style="background:rgba(255,255,255,.04);border-radius:8px;padding:8px;text-align:center">
            <div style="font-size:18px;font-weight:700;color:#ffd54f">${(certs||[]).length}</div>
            <div style="font-size:9px;color:rgba(255,255,255,.4)">Certificats</div>
          </div>
        </div>

        ${(acces||[]).length?`<div style="margin-bottom:12px">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:rgba(255,255,255,.35);margin-bottom:6px">Formations</div>
          ${(acces||[]).map(a=>{
            const f = formMap[a.formation_id];
            const nbQuiz = (resultats||[]).filter(r=>r.formation_id===a.formation_id).length;
            const reussis = (resultats||[]).filter(r=>r.formation_id===a.formation_id && r.reussi).length;
            return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:12px">
              <span style="color:var(--w)">${escH(f?f.emoji+' '+f.titre:'Formation')}</span>
              <span style="color:rgba(255,255,255,.4)">${reussis}/${nbQuiz||0} quiz réussis · ${a.actif?'✅':'⛔'}</span>
            </div>`;
          }).join('')}
        </div>`:'<div style="font-size:12px;color:rgba(255,255,255,.3);font-style:italic;margin-bottom:12px">Aucune formation activée sur ce compte.</div>'}

        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button onclick="openIdentifiantsModal('${safeStr(compte.matricule)}','${safeStr(compte.nom_complet||'')}','${safeStr(telephone||'')}','${safeStr(compte.email||'')}')" style="background:rgba(33,150,243,.15);color:#64b5f6;border:1px solid rgba(33,150,243,.3);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🔑 Identifiants</button>
          <button onclick="ouvrirEnvoiWhatsApp('${safeStr(compte.matricule)}','${safeStr(compte.nom_complet||prenom+' '+nom)}','${safeStr(telephone||'')}','${safeStr(compte.email||'')}')" style="background:rgba(37,211,102,.15);color:#25D366;border:1px solid rgba(37,211,102,.3);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">💬 Renvoyer sur WhatsApp</button>
          <button onclick="ouvrirGestionAcces('${safeStr(compte.matricule)}','${safeStr(compte.nom_complet||'')}')" style="background:rgba(22,80,63,.25);color:#81c784;border:1px solid rgba(76,175,80,.3);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🎓 Gérer accès</button>
          <button onclick="ouvrirGestionCertificats('${safeStr(compte.matricule)}','${safeStr(compte.nom_complet||'')}')" style="background:rgba(201,168,76,.12);color:var(--or);border:1px solid rgba(201,168,76,.25);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">🏅 Certificats</button>
          ${compte.statut==='suspendu'
            ?`<button onclick="changerStatutApprenant('${safeStr(compte.matricule)}','actif');setTimeout(()=>ouvrirFicheApprenant('${safeStr(email||'')}','${safeStr(prenom)}','${safeStr(nom)}','${safeStr(telephone||'')}','${safeStr(reference||'')}'),800)" style="background:rgba(76,175,80,.15);color:#81c784;border:1px solid rgba(76,175,80,.3);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">▶️ Activer</button>`
            :`<button onclick="changerStatutApprenant('${safeStr(compte.matricule)}','suspendu');setTimeout(()=>ouvrirFicheApprenant('${safeStr(email||'')}','${safeStr(prenom)}','${safeStr(nom)}','${safeStr(telephone||'')}','${safeStr(reference||'')}'),800)" style="background:rgba(229,57,53,.12);color:#ef9a9a;border:1px solid rgba(229,57,53,.25);border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">⏸ Suspendre</button>`}
        </div>
      </div>`;
    }

    // Inscriptions liées (historique)
    if((inscriptionsLiees||[]).length){
      html += `<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:rgba(255,255,255,.35);margin:16px 0 8px">Demandes d'inscription liées</div>`;
      (inscriptionsLiees||[]).forEach(ins=>{
        html += `<div style="font-size:11px;color:rgba(255,255,255,.45);padding:4px 0">📋 ${escH(ins.reference||'—')} · ${ins.created_at?new Date(ins.created_at).toLocaleDateString('fr-FR'):'—'} · ${escH(ins.statut||'—')}</div>`;
      });
    }

    html += `<div style="margin-top:16px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)">
      <button onclick="quickActiverAcces('${safeStr(reference||'')}','${safeStr(prenom)}','${safeStr(nom)}','${safeStr(telephone||'')}','${safeStr(email||'')}','','${safeStr(ordreFormationCible)}')" style="width:100%;background:rgba(255,255,255,.06);color:var(--w2);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:11px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">
        ➕ Activer une formation supplémentaire (nouveau matricule)
      </button>
    </div>`;

    body.innerHTML = html;

  }catch(e){
    document.getElementById('fiche-appr-body').innerHTML = `<div style="color:#ef9a9a">Erreur : ${escH(e.message)}</div>`;
  }
}

// ══════════════════════════════════════════════════════════════
// SURCHARGE — quickActiverAcces
// Corrige : pwd_hash en SHA-256 (au lieu de simpleHash legacy)
//           + vérification d'un compte existant par EMAIL avant
//           d'en créer un nouveau (évite les doublons type Faïzatou
//           qui s'est retrouvée avec 2 matricules différents).
// ══════════════════════════════════════════════════════════════
// ── Réinscription d'une personne qui a déjà un compte ─────────────────
// Au lieu de créer un 2e compte (2 identifiants = confusion), on propose
// en premier d'ajouter la nouvelle formation à son compte existant :
// elle la retrouve dans le même espace, avec ses identifiants habituels.
async function chercherCompteExistant(prenom, nom, tel, email){
  try{
    const comptes = await adminApi('lister_comptes', {}).then(r=>r.data||[]).catch(()=>[]);
    const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
    const chiffres=t=>String(t||'').replace(/\D/g,'').slice(-8);
    const nomC=norm(prenom+' '+nom), pre=norm(prenom), telC=chiffres(tel), mail=String(email||'').trim().toLowerCase();
    return comptes.filter(c=>c.role!=='admin').find(c=>{
      const telCpt=chiffres(c.telephone||c.tel||'');
      if(telC.length===8 && telCpt===telC) return true;
      if(nomC && norm(c.nom_complet)===nomC) return true;
      if(mail && String(c.email||'').toLowerCase()===mail && pre && norm(c.nom_complet).includes(pre)) return true;
      return false;
    })||null;
  }catch(_){ return null; }
}

function choixDoublonInscription(o){
  let m=document.getElementById('doublonModal');
  if(!m){ m=document.createElement('div'); m.id='doublonModal';
    m.style.cssText='position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(m); }
  window._doublonCtx=o;
  const btn='width:100%;border-radius:10px;padding:12px;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;margin-top:8px';
  m.innerHTML=`<div style="background:#0f2818;border:1px solid rgba(201,168,76,.3);border-radius:16px;max-width:480px;width:100%;padding:22px">
    <div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff;margin-bottom:8px">Cette personne a déjà un compte</div>
    <div style="font-size:13px;color:rgba(255,255,255,.75);line-height:1.5">${escH(o.prenom+' '+o.nom)} est déjà inscrite sous le matricule <strong style="color:var(--or)">${escH(o.matricule)}</strong>.<br>Formation demandée : <strong>${escH(o.formation_titre||'—')}</strong></div>
    <div id="doublon-fb" style="font-size:12px;margin-top:10px;min-height:16px;color:#81c784"></div>
    <button onclick="ajouterFormationCompteExistant()" style="${btn};background:linear-gradient(135deg,#16503f,#2e7d52);color:#fff;border:none">Ajouter cette formation à son compte existant (recommandé)</button>
    <button onclick="document.getElementById('doublonModal').remove();const c=window._doublonCtx;quickActiverAcces(c.reference,c.prenom,c.nom,c.tel,c.email,c.formation_titre,c.formation_ordre,true)" style="${btn};background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.15)">Créer quand même un nouveau compte séparé</button>
    <button onclick="document.getElementById('doublonModal').remove()" style="${btn};background:none;color:rgba(255,255,255,.5);border:none">Annuler</button>
  </div>`;
}

async function ajouterFormationCompteExistant(){
  const o=window._doublonCtx||{}; const fb=document.getElementById('doublon-fb');
  const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  try{
    if(fb){ fb.style.color='#81c784'; fb.textContent='Ajout en cours…'; }
    const db2=getDBv30();
    const {data:formations}=await db2.from('formations_enligne').select('id,titre,ordre');
    const liste=formations||[]; const t=norm(o.formation_titre);
    let f=t?liste.find(x=>norm(x.titre)===t):null;
    if(!f&&t) f=liste.find(x=>norm(x.titre).startsWith(t.slice(0,25))||t.startsWith(norm(x.titre).slice(0,25)));
    if(!f&&o.formation_ordre){ const ob=String(o.formation_ordre)==='29'?'0':String(o.formation_ordre); f=liste.find(x=>String(x.ordre)===ob); }
    if(!f&&o.formation_ordre) f=liste.find(x=>String(x.ordre)===String(o.formation_ordre))||liste.find(x=>String(x.id)===String(o.formation_ordre));
    if(!f) throw new Error("Formation introuvable. Ouvrez sa fiche et ajoutez-la avec « Gérer accès ».");
    const {data:deja}=await db2.from('acces_formations').select('id,actif').eq('matricule',o.matricule).eq('formation_id',f.id);
    const fin=new Date(); fin.setFullYear(fin.getFullYear()+1);
    if(!(deja&&deja.length)){
      await adminSecure('admin_enl_acces_activer',{p_matricule:o.matricule,p_formation:f.id,p_date_fin:fin.toISOString().split('T')[0]});
    } else if(!deja[0].actif){
      await adminSecure('admin_enl_acces_etat',{p_acces_id:deja[0].id,p_actif:true});
    }
    try{ const {data:ins}=await adminTable('inscriptions').select('id').eq('reference',o.reference);
      if(ins&&ins[0]) await sb.update('inscriptions',{statut:'traite'},{col:'id',val:'eq.'+ins[0].id}); }catch(_){}
    window._enlData=null;
    const msg=encodeURIComponent('Bonjour '+o.prenom+' 👋\n\nLa formation « '+f.titre+' » a été ajoutée à votre espace EPPRIDAD.\n\nConnectez-vous avec vos identifiants habituels (identifiant : '+o.matricule+') :\nhttps://www.eppridad.com/espace-etudiant.html\n\nVous y retrouverez toutes vos formations. Bonne formation !\n📞 +227 99 85 15 32');
    const wa='https://wa.me/'+normaliserTel(o.tel)+'?text='+msg;
    const m=document.getElementById('doublonModal');
    if(m) m.firstElementChild.innerHTML=`<div style="font-family:'Playfair Display',serif;font-size:17px;font-weight:700;color:#fff;margin-bottom:8px">Formation ajoutée</div>
      <div style="font-size:13px;color:rgba(255,255,255,.75);line-height:1.5">« ${escH(f.titre)} » est maintenant dans l'espace de ${escH(o.prenom)} (matricule ${escH(o.matricule)}). ${deja&&deja.length?'Elle y était déjà : l\'accès est actif.':'Accès valable 1 an.'}<br>Elle se connecte avec ses identifiants habituels.</div>
      <a href="${wa}" target="_blank" style="display:block;text-align:center;background:#25D366;color:#fff;border-radius:10px;padding:12px;font-size:13px;font-weight:800;text-decoration:none;margin-top:14px">Prévenir sur WhatsApp</a>
      <button onclick="document.getElementById('doublonModal').remove();if(typeof loadInscriptions==='function')loadInscriptions()" style="width:100%;background:none;color:rgba(255,255,255,.6);border:none;padding:12px;cursor:pointer;font-family:inherit">Fermer</button>`;
  }catch(e){ if(fb){ fb.style.color='#ef9a9a'; fb.textContent='❌ '+e.message; } }
}

async function quickActiverAcces(reference, prenom, nom, tel, email, formation_titre, formation_ordre, forceNewAccount){
  showLoadingOverlayV27(true, "Activation de l'accès…");

  try{
    if(!_s || _s.role!=='admin' || !_adminPwd){
      throw new Error('Session admin expirée. Reconnectez-vous.');
    }
    // Avant de créer un compte : la personne en a-t-elle déjà un ?
    // (même téléphone, même nom complet, ou même email avec le même prénom)
    if(!forceNewAccount){
      const existant = await chercherCompteExistant(prenom, nom, tel, email);
      if(existant){
        showLoadingOverlayV27(false);
        return choixDoublonInscription({reference, prenom, nom, tel, email, formation_titre, formation_ordre, matricule: existant.matricule});
      }
    }
    const res = await fetch(`${SUPABASE_URL}/functions/v1/creer-apprenant-enligne`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        adminMatricule:_s.matricule, adminPassword:_adminPwd,
        reference, prenom, nom, tel, email, formation_titre, formation_ordre,
        forceNewAccount: !!forceNewAccount
      })
    });
    const result = await res.json();
    if(!res.ok){
      // ── Doublon détecté par le serveur ────────────────────────
      // Le message invite à "confirmer pour créer un nouveau compte" :
      // on propose maintenant vraiment ce choix, au lieu de juste afficher
      // l'erreur sans suite possible.
      if(result.doublon && !forceNewAccount && result.matriculeExistant){
        showLoadingOverlayV27(false);
        return choixDoublonInscription({reference, prenom, nom, tel, email, formation_titre, formation_ordre, matricule: result.matriculeExistant, message: result.message});
      }
      if(result.doublon && !forceNewAccount){
        showLoadingOverlayV27(false);
        const veutForcer = confirm(
          (result.message || 'Un compte similaire existe déjà.') +
          '\n\nCliquez sur OK pour créer quand même un nouveau compte distinct, ou Annuler pour ne rien faire' +
          (result.matriculeExistant ? ' (et gérer plutôt le compte existant : '+result.matriculeExistant+').' : '.')
        );
        if(veutForcer){
          return quickActiverAcces(reference, prenom, nom, tel, email, formation_titre, formation_ordre, true);
        }
        return; // Annulé par l'admin — pas d'erreur à afficher, c'était un choix volontaire
      }
      throw new Error(result.error || result.message || 'Erreur serveur.');
    }
    const { matricule, pwd, formId, accesErreur } = result;

    // ── Email ────────────────────────────────────────────────────
    if(email && typeof emailAccesAccorde === 'function'){
      emailAccesAccorde(email, (prenom+' '+nom).trim(), matricule, formation_titre || 'Votre formation EPPRIDAD', pwd, null).catch(()=>{});
    } else if(email && typeof sendEmailJS !== 'undefined'){
      sendEmailJS(email, prenom+' '+nom, '🎓 Votre accès EPPRIDAD est activé',
        'Bonjour '+prenom+',\n\nVotre accès EPPRIDAD est activé !\n\n🔑 Identifiant : '+matricule+'\n🔐 Mot de passe : '+pwd+
        '\n\n🔗 https://www.eppridad.com/espace-etudiant.html\n\n📞 +227 99 85 15 32 — Bonne formation ! 🎓'
      ).catch(()=>{});
    }

    showLoadingOverlayV27(false);

    const telClean = normaliserTel(tel);
    const waMsg = encodeURIComponent(
      'Bonjour '+prenom+' 👋\n\nVotre accès à la plateforme de formation en ligne EPPRIDAD est maintenant activé !\n\n'+
      '🔑 *Identifiant* : '+matricule+'\n🔐 *Mot de passe* : '+pwd+
      '\n\n🔗 Connectez-vous ici :\nhttps://www.eppridad.com/espace-etudiant.html\n\n'+
      "📚 Bonne formation ! Pour toute question : +227 99 85 15 32\n🎓 L'équipe EPPRIDAD"
    );
    const waUrl = 'https://wa.me/'+telClean+'?text='+waMsg;

    if(typeof showActivationModal === 'function'){
      showActivationModal({ prenom, nom, matricule, pwd, formId, waUrl, tel: tel||'—', email: email||null });
    } else {
      toast('✅ Accès activé — Matricule : '+matricule+' / Mot de passe : '+pwd, 6000);
    }

    // Si le compte est créé mais que l'accès à la formation n'a pas pu être enregistré,
    // on le dit clairement à l'admin (au lieu de laisser l'apprenant découvrir un espace vide).
    if(accesErreur){
      const msgAcces = '⚠️ Compte créé, mais l\'accès à la formation n\'a PAS été enregistré ('+accesErreur+'). Ajoutez-la via « Gérer accès » avant d\'envoyer les identifiants.';
      if(typeof showToastV27==='function') showToastV27(msgAcces, '#e65100'); else toast(msgAcces, 9000);
    }

    if(typeof loadInscriptions==='function') loadInscriptions();
    if(typeof loadAdminDashboard==='function') loadAdminDashboard();

  }catch(err){
    showLoadingOverlayV27(false);
    if(typeof showToastV27==='function') showToastV27('Erreur activation: '+err.message, '#e53935');
    else toast('❌ Erreur activation: '+err.message, 5000);
    console.error('quickActiverAcces error:', err);
  }
}
