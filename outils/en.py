#!/usr/bin/env python3
"""EPPRIDAD — English institutional pages (folder /en/).
Run from the repository root:  python3 outils/en.py
Edit the PAGES content below, then rerun. Each page gets hreflang links to its French twin.
"""
import json, os

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.eppridad.com'
FB = 'https://www.facebook.com/profile.php?id=61577014142446'
TT = 'https://www.tiktok.com/@eppridad'
WA = 'https://whatsapp.com/channel/0029VbE1NXLFi8xbQOucTt2X'

ORG = {"@context": "https://schema.org", "@type": "EducationalOrganization", "@id": SITE + "/#ecole", "name": "EPPRIDAD",
       "alternateName": "École Polytechnique Privée pour le Développement Agricole Durable", "url": SITE + "/en/",
       "logo": SITE + "/logo.png", "email": "contact@eppridad.com", "telephone": "+227 99 85 15 32", "foundingDate": "2024",
       "address": {"@type": "PostalAddress", "streetAddress": "Rue des Chinois, Gaweye, Harobanda (Commune 5)", "addressLocality": "Niamey", "addressCountry": "NE"},
       "sameAs": [FB, TT, WA]}

NAV = [('index.html', 'Home'), ('school.html', 'The School'), ('programs.html', 'Programs'), ('partnerships.html', 'Partnerships'), ('contact.html', 'Contact')]

CSS = '''<style>
.en-head{position:fixed;top:0;left:0;right:0;z-index:1000;background:rgba(8,18,8,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(212,175,55,.18)}
.en-head-in{max-width:1200px;margin:0 auto;display:flex;align-items:center;gap:18px;padding:12px 22px}
.en-logo{display:flex;align-items:center;gap:10px;text-decoration:none;margin-right:auto}
.en-logo img{width:40px;height:40px;border-radius:50%;border:2px solid #d4af37;background:#1a5d1a;padding:2px}
.en-logo b{font-family:'Cormorant Garamond',serif;font-size:22px;color:#d4af37;letter-spacing:1px}
.en-nav{display:flex;gap:4px;flex-wrap:wrap}
.en-nav a{color:rgba(255,255,255,.85);text-decoration:none;font-size:14px;font-weight:600;padding:8px 11px;border-radius:8px}
.en-nav a:hover,.en-nav a.on{color:#d4af37;background:rgba(212,175,55,.1)}
.en-fr{border:1px solid rgba(212,175,55,.5);color:#d4af37;border-radius:8px;padding:7px 12px;font-size:13px;font-weight:800;text-decoration:none}
.en-main{padding-top:66px}
.en-wrap{max-width:1100px;margin:0 auto;padding:56px 22px}
.en-p{font-size:16px;line-height:1.8;color:var(--text-light);margin:0 0 16px}
.en-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:26px}
.en-card{background:#fff;border:1.5px solid #e6e1d3;border-radius:16px;padding:22px 20px}
.en-card .ic{font-size:28px;margin-bottom:8px}
.en-card h3{font-family:'Cormorant Garamond',serif;font-size:22px;color:var(--dark);margin:0 0 8px}
.en-card p{font-size:14.5px;line-height:1.65;color:#4a5a4a;margin:0}
.en-figs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:28px}
.en-fig{background:var(--off-white);border:1px solid #e6e1d3;border-radius:14px;padding:18px;text-align:center}
.en-fig b{display:block;font-family:'Cormorant Garamond',serif;font-size:34px;color:var(--green)}
.en-fig span{font-size:13px;color:var(--text-light)}
.en-note{background:#fffaf0;border:1px solid rgba(212,175,55,.4);border-radius:12px;padding:14px 16px;font-size:14px;color:#5a4200;margin-top:20px}
.en-btns{display:flex;gap:12px;flex-wrap:wrap;margin-top:24px}
.en-foot{background:#081208;color:rgba(255,255,255,.7);padding:40px 22px;font-size:14px}
.en-foot-in{max-width:1100px;margin:0 auto;display:flex;gap:30px;flex-wrap:wrap;justify-content:space-between}
.en-foot a{color:#e8c766;text-decoration:none}
@media(max-width:900px){.en-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.en-figs{grid-template-columns:repeat(2,minmax(0,1fr))}.en-nav{display:none}.en-wrap{padding:40px 18px}}
@media(max-width:600px){.en-grid{grid-template-columns:minmax(0,1fr)}}
</style>'''


def page(fichier, fr, titre, desc, h1, sous, corps, extra_ld=None):
    url = f'{SITE}/en/{fichier}'
    nav = ''.join(f'<a href="{f}"{" class=\"on\"" if f == fichier else ""}>{t}</a>' for f, t in NAV)
    lds = [ORG] + ([extra_ld] if extra_ld else [])
    ld = ''.join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False) + '</script>\n' for x in lds)
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{titre}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{url}">
<link rel="alternate" hreflang="fr" href="{SITE}/{fr}">
<link rel="alternate" hreflang="x-default" href="{SITE}/{fr}">
<meta property="og:type" content="website"><meta property="og:site_name" content="EPPRIDAD"><meta property="og:locale" content="en_US">
<meta property="og:title" content="{titre}"><meta property="og:description" content="{desc}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/images/og-ecole.jpg">
<meta name="theme-color" content="#1a5d1a">
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<link rel="stylesheet" href="../css/style.css">
{ld}{CSS}
<script src="../js/mesure.js" async></script>
</head>
<body>
<header class="en-head"><div class="en-head-in">
  <a class="en-logo" href="index.html"><img src="../images/logo-nav.png" alt="EPPRIDAD logo"><b>EPPRIDAD</b></a>
  <div class="en-nav" role="navigation" aria-label="Main menu">{nav}</div>
  <a class="en-fr" href="../{fr}" hreflang="fr" lang="fr">FR</a>
</div></header>
<main class="en-main">
<div class="page-hero">
  <div class="page-hero-grid"></div>
  <div class="page-hero-inner">
    <div class="page-breadcrumb"><a href="index.html">Home</a><span>›</span><span class="current">{h1.replace('<span class="gold">', '').replace('</span>', '')}</span></div>
    <h1>{h1}</h1>
    <p>{sous}</p>
  </div>
</div>
{corps}
</main>
<footer class="en-foot"><div class="en-foot-in">
  <div><b style="color:#d4af37;font-size:18px">EPPRIDAD</b><br>École Polytechnique Privée pour le Développement Agricole Durable<br>Rue des Chinois, Gaweye, Harobanda (Commune V), Niamey, Niger</div>
  <div>📞 +227 99 85 15 32 (phone and WhatsApp)<br>✉️ <a href="mailto:contact@eppridad.com">contact@eppridad.com</a><br><a href="{FB}" target="_blank" rel="noopener">Facebook</a> · <a href="{TT}" target="_blank" rel="noopener">TikTok</a> · <a href="{WA}" target="_blank" rel="noopener">WhatsApp channel</a></div>
  <div>{' · '.join(f'<a href="{f}">{t}</a>' for f, t in NAV)}<br><a href="../{fr}" hreflang="fr">Version française</a></div>
</div></footer>
</body>
</html>
'''


FIGS = '''<div class="en-figs">
  <div class="en-fig"><b>60</b><span>students enrolled in 2026-2027</span></div>
  <div class="en-fig"><b>28</b><span>students trained in 2025-2026</span></div>
  <div class="en-fig"><b>4</b><span>practical training sites in operation</span></div>
  <div class="en-fig"><b>33</b><span>online courses (in French)</span></div>
</div>'''

PAGES = []

PAGES.append(('index.html', 'index.html',
  'EPPRIDAD — Agricultural school in Niamey, Niger',
  'EPPRIDAD is a vocational school of agriculture and rural development in Niamey, Niger: CAP, BEP and Bac Pro diplomas, hands-on training, online courses and technical support.',
  'EPPRIDAD, <span class="gold">school of agriculture</span>',
  'The school of agriculture and rural development trades in Niamey, Niger. Learn. Practise. Build a business.',
  f'''<section style="background:var(--white)"><div class="en-wrap">
  <div class="section-tag">Who we are</div>
  <h2 class="section-title">A real school, <span class="gold">rooted in the field</span></h2>
  <p class="en-p">The École Polytechnique Privée pour le Développement Agricole Durable (EPPRIDAD) is a private vocational school based in Niamey, Niger. It prepares students for the national vocational diplomas CAP, BEP and Bac Pro in agriculture, livestock, environment and forestry, rural engineering and rural socio-economics.</p>
  <p class="en-p">Training is practical first: students learn on real production sites, supervised by holders of doctorates, including veterinarians, engineers and field practitioners. The school is bound by agreement to the Communal Livestock Directorate of Niamey – Commune V for the supervision and practical training of its students.</p>
  {FIGS}
</div></section>
<section style="background:var(--off-white)"><div class="en-wrap">
  <div class="section-tag">Four ways to learn with us</div>
  <h2 class="section-title">What EPPRIDAD <span class="gold">offers</span></h2>
  <div class="en-grid">
    <div class="en-card"><div class="ic">🎓</div><h3>Diploma programmes</h3><p>CAP, BEP and Bac Pro in six fields, with practical training on the school's sites throughout the year.</p></div>
    <div class="en-card"><div class="ic">🌱</div><h3>Short practical courses</h3><p>Weekend courses in Niamey (vegetable growing, poultry, compost, drip irrigation, marketing) with an EPPRIDAD certificate.</p></div>
    <div class="en-card"><div class="ic">📱</div><h3>Digital Academy</h3><p>33 agricultural online courses, taught in French, followed on a mobile phone, with quizzes and a certificate verifiable by QR code.</p></div>
    <div class="en-card"><div class="ic">🤝</div><h3>Technical support</h3><p>Site visits, professional business plans, project management and funding searches for farmers and agricultural entrepreneurs.</p></div>
    <div class="en-card"><div class="ic">🏫</div><h3>Practical sites</h3><p>Four sites in operation in Niamey: the Gaweye headquarters, Timéré (Harobanda), the Third Bridge land and a livestock site that is also a veterinary clinic.</p></div>
    <div class="en-card"><div class="ic">🌍</div><h3>Partnerships</h3><p>Foundations, NGOs, institutions, schools and companies can work with us on youth employment and agricultural training.</p></div>
  </div>
  <div class="en-btns"><a class="btn btn-gold" href="school.html">Discover the school</a><a class="btn btn-outline-green" href="partnerships.html">Partnerships</a><a class="btn btn-outline-green" href="../formations-en-ligne.html" hreflang="fr">Online courses (French)</a></div>
</div></section>'''))

PAGES.append(('school.html', 'ecole.html',
  'About EPPRIDAD — Vocational agricultural school in Niamey (Niger)',
  'History, vision, teaching team and practical sites of EPPRIDAD, a vocational school of agriculture and rural development founded in 2024 in Niamey, Niger.',
  'The <span class="gold">School</span>',
  'History, vision, team and practical training sites.',
  f'''<section style="background:var(--white)"><div class="en-wrap">
  <div class="section-tag">Our story</div>
  <h2 class="section-title">Founded in <span class="gold">2024</span> in Niamey</h2>
  <p class="en-p">EPPRIDAD was founded in 2024 in Niamey with a clear purpose: to close the gap in quality vocational training for the agricultural and rural sectors, and to train young people who create activities rather than wait for jobs.</p>
  <p class="en-p">In 2025-2026 the school trained 28 students. In 2026-2027 it has 60 students enrolled in its diploma programmes, and its online platform has already issued EPPRIDAD certificates to learners from Niger and neighbouring countries.</p>
  {FIGS}
</div></section>
<section style="background:var(--off-white)"><div class="en-wrap">
  <div class="section-tag">Teaching approach</div>
  <h2 class="section-title">Learn, practise, <span class="gold">build a business</span></h2>
  <div class="en-grid">
    <div class="en-card"><div class="ic">👨‍🏫</div><h3>A qualified team</h3><p>Students are trained by holders of doctorates, including veterinarians, engineers and field practitioners, most of them graduates of leading universities and training centres in the sub-region. The scientific and teaching direction is led by a doctor who formerly headed the Institut Pratique de Développement Rural (IPDR) of Kollo.</p></div>
    <div class="en-card"><div class="ic">🚜</div><h3>Practice on real sites</h3><p>Every concept seen in class is applied in the field: crops, irrigation, livestock, agroforestry and processing, on the school's four practical sites in Niamey.</p></div>
    <div class="en-card"><div class="ic">💼</div><h3>Entrepreneurship</h3><p>Every second- and third-year student develops an agricultural business project, supported by the school until it can be launched.</p></div>
  </div>
  <div class="en-note">The school also runs a sports club for young players and gives a strong place to discipline, solidarity and leadership in student life.</div>
</div></section>'''))

PAGES.append(('programs.html', 'filieres.html',
  'Programmes and diplomas — EPPRIDAD agricultural school, Niger',
  'CAP, BEP and Bac Pro programmes in agriculture, livestock and animal health, environment and forestry, rural engineering and rural socio-economics at EPPRIDAD, Niamey.',
  'Programmes and <span class="gold">diplomas</span>',
  'Six fields of study, from a general foundation course to specialised diplomas.',
  '''<section style="background:var(--white)"><div class="en-wrap">
  <div class="section-tag">Diplomas</div>
  <h2 class="section-title">CAP, BEP, <span class="gold">Bac Pro</span></h2>
  <p class="en-p">EPPRIDAD prepares students for the national vocational diplomas of Niger. Students start with a foundation year, then specialise in one field. Higher-level programmes are planned as the school grows.</p>
  <div class="en-grid">
    <div class="en-card"><div class="ic">🌍</div><h3>Agro-sylvo-pastoral (foundation)</h3><p>A general course covering crops, livestock and forestry, open from the first year of secondary school. After the CAP, students specialise in one of the school's fields.</p></div>
    <div class="en-card"><div class="ic">🌾</div><h3>Agriculture and crop production</h3><p>Soil fertility, intensive vegetable growing, improved seeds, integrated crop protection and farm management.</p></div>
    <div class="en-card"><div class="ic">🐄</div><h3>Livestock and animal health</h3><p>Animal nutrition, reproduction and selection, basic veterinary care, herd health and processing of animal products.</p></div>
    <div class="en-card"><div class="ic">🌿</div><h3>Environment and forestry</h3><p>Forest management, reforestation and the fight against desertification, watershed management, natural resource mapping.</p></div>
    <div class="en-card"><div class="ic">🏗️</div><h3>Rural engineering</h3><p>Surveying, design of drip and sprinkler irrigation, water reservoirs, light rural construction and maintenance of hydraulic works.</p></div>
    <div class="en-card"><div class="ic">📊</div><h3>Rural socio-economics</h3><p>Development project design and management, community organisation, rural finance, field surveys, monitoring and evaluation.</p></div>
  </div>
  <div class="en-note">Agri-food processing is taught across all fields: in Niger, a large share of agricultural production is lost for lack of processing, so every student learns to preserve and add value to products.</div>
</div></section>'''))

PAGES.append(('partnerships.html', 'partenariats.html',
  'Institutional partnerships — EPPRIDAD, agricultural school in Niger',
  'Foundations, NGOs, development institutions, schools and companies: work with EPPRIDAD, a vocational school of agriculture in Niamey, Niger, on youth employment and practical agricultural training.',
  'Institutional <span class="gold">partnerships</span>',
  'Let us build together agricultural training and the professional integration of young people in Niger.',
  f'''<section style="background:var(--white)"><div class="en-wrap">
  <div class="section-tag">EPPRIDAD at a glance</div>
  <h2 class="section-title">A school of <span class="gold">agricultural trades</span></h2>
  <p class="en-p">EPPRIDAD prepares young people for the CAP, BEP and Bac Pro in agriculture, livestock, environment, rural engineering and rural socio-economics, with practical training on real production sites. It also runs short certified courses, a Digital Academy and technical support for project holders. The school is bound by agreement to the Communal Livestock Directorate of Niamey – Commune V.</p>
  <div class="en-figs">
    <div class="en-fig"><b>60</b><span>students enrolled in 2026-2027</span></div>
    <div class="en-fig"><b>28</b><span>students trained in 2025-2026</span></div>
    <div class="en-fig"><b>4</b><span>practical sites in operation</span></div>
    <div class="en-fig"><b>80%+</b><span>of students from low-income families</span></div>
  </div>
</div></section>
<section style="background:var(--off-white)"><div class="en-wrap">
  <div class="section-tag">Areas of collaboration</div>
  <h2 class="section-title">Where a partnership <span class="gold">makes a difference</span></h2>
  <p class="en-p">Each collaboration is defined with the partner: objectives, beneficiaries, timeline and follow-up.</p>
  <div class="en-grid">
    <div class="en-card"><div class="ic">🎓</div><h3>Scholarships</h3><p>Covering tuition for students from vulnerable families, including orphans, so that no motivated young person drops out for lack of means.</p></div>
    <div class="en-card"><div class="ic">🚀</div><h3>Youth employment</h3><p>Start-up kits for graduates and support for the business projects the school develops with every second- and third-year student.</p></div>
    <div class="en-card"><div class="ic">🚜</div><h3>Teaching equipment</h3><p>Modern farm machinery, livestock, processing and irrigation equipment, and a computer room, to train on today's production tools.</p></div>
    <div class="en-card"><div class="ic">🏗️</div><h3>Infrastructure</h3><p>Classrooms, development of practical sites and construction of the school's headquarters, to welcome more students in good conditions.</p></div>
    <div class="en-card"><div class="ic">👩‍🌾</div><h3>Training programmes</h3><p>Training for target groups (young people, women, producer organisations) on our sites or online with the Digital Academy, on jointly designed programmes.</p></div>
    <div class="en-card"><div class="ic">🤝</div><h3>Technical cooperation</h3><p>Exchanges with schools and institutions, hosting experts and interns, and a local relay in Niger for companies that wish to share their techniques with producers.</p></div>
  </div>
</div></section>
<section style="background:var(--white)"><div class="en-wrap" style="text-align:center">
  <div class="section-tag">Contact</div>
  <h2 class="section-title">Let us discuss <span class="gold">your project</span></h2>
  <p class="en-p">Tell us about your organisation and your area of work: the school's management will reply and suggest a meeting. Institutional documents are provided on request when a joint project is being considered.</p>
  <div class="en-btns" style="justify-content:center"><a class="btn btn-gold" href="mailto:contact@eppridad.com?subject=Partnership%20with%20EPPRIDAD">✉️ Write to the management</a><a class="btn btn-outline-green" href="https://wa.me/22799851532" target="_blank" rel="noopener">💬 WhatsApp +227 99 85 15 32</a></div>
</div></section>'''))

PAGES.append(('contact.html', 'contact.html',
  'Contact EPPRIDAD — agricultural school in Gaweye, Niamey (Niger)',
  'Call or message EPPRIDAD on WhatsApp at +227 99 85 15 32, write to contact@eppridad.com or visit us at Rue des Chinois, Gaweye, Niamey, Niger.',
  '<span class="gold">Contact</span> us',
  'Phone, WhatsApp, email and address of the school.',
  f'''<section style="background:var(--white)"><div class="en-wrap">
  <div class="en-grid">
    <div class="en-card"><div class="ic">📞</div><h3>Phone and WhatsApp</h3><p><a href="https://wa.me/22799851532" target="_blank" rel="noopener">+227 99 85 15 32</a><br>Monday to Saturday.</p></div>
    <div class="en-card"><div class="ic">✉️</div><h3>Email</h3><p><a href="mailto:contact@eppridad.com">contact@eppridad.com</a><br><a href="mailto:eppridad@gmail.com">eppridad@gmail.com</a></p></div>
    <div class="en-card"><div class="ic">📍</div><h3>Address</h3><p>Rue des Chinois, Gaweye, Harobanda (Commune V), Niamey, Niger.</p></div>
  </div>
  <div class="en-note">Follow the school's activities on <a href="{FB}" target="_blank" rel="noopener">Facebook</a>, <a href="{TT}" target="_blank" rel="noopener">TikTok</a> and its <a href="{WA}" target="_blank" rel="noopener">WhatsApp channel</a>. Foundations and institutions: see our <a href="partnerships.html">partnerships page</a>.</div>
</div></section>'''))


def main():
    os.makedirs(os.path.join(RACINE, 'en'), exist_ok=True)
    for f, fr, t, d, h1, sous, corps in PAGES:
        open(os.path.join(RACINE, 'en', f), 'w', encoding='utf-8').write(page(f, fr, t, d, h1, sous, corps))
    print(len(PAGES), 'pages EN')


if __name__ == '__main__':
    main()
