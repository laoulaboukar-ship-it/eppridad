#!/usr/bin/env python3
"""EPPRIDAD — construction de la rubrique Articles.

Chaque article est un fichier JSON dans articles/src/<slug>.json :
  {"slug", "titre", "description", "date" (AAAA-MM-JJ), "categorie", "emoji",
   "image" (facultatif, chemin depuis la racine du site), "image_alt",
   "corps" (HTML : <h2>, <p>, <ul>…), "sources": [{"titre", "url"}]}

Le script fabrique :
  - articles/<slug>.html (page complète, mise en page du site, données Article pour Google)
  - articles.html (liste des articles, du plus récent au plus ancien)
  - les entrées du sitemap.xml (bloc <!-- ARTICLES --> … <!-- /ARTICLES -->)

Usage : python3 outils/articles.py   (depuis la racine du dépôt)
"""
import glob, html, json, os, re, sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.eppridad.com'
MODELE = os.path.join(RACINE, 'formations', 'elevage-avicole-rentable.html')   # même habillage que les pages formations
MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
INTERDITS = ['officiel', 'officielle', 'agréé', 'agréée', 'diplôme d’état', "diplôme d'état"]


def date_fr(d):
    a, m, j = d.split('-')
    return f"{int(j)} {MOIS[int(m) - 1]} {a}"


def esc(s):
    return html.escape(s, quote=True)


def charger():
    arts = []
    for f in glob.glob(os.path.join(RACINE, 'articles', 'src', '*.json')):
        a = json.load(open(f, encoding='utf-8'))
        for k in ('slug', 'titre', 'description', 'date', 'categorie', 'corps'):
            if not a.get(k):
                sys.exit(f'{f} : champ « {k} » manquant')
        texte = (a['titre'] + a['description'] + a['corps']).lower()
        for mot in INTERDITS:
            if mot in texte:
                sys.exit(f'{f} : mot interdit « {mot} »')
        arts.append(a)
    arts.sort(key=lambda a: a['date'], reverse=True)
    return arts


def gabarit():
    s = open(MODELE, encoding='utf-8').read()
    tete = s[:s.index('</nav>') + 6]
    pied = s[s.index('<footer>'):]
    tete = re.sub(r'<script type="application/ld\+json">.*?</script>\s*', '', tete, flags=re.S)
    tete = re.sub(r'<style>.*?</style>', '', tete, flags=re.S)
    return tete, pied


def remplacer_meta(tete, titre, desc, url, image):
    tete = re.sub(r'<title>.*?</title>', '<title>' + esc(titre) + '</title>', tete, count=1, flags=re.S)
    tete = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + esc(desc), tete, count=1)
    tete = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + url, tete, count=1)
    tete = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + esc(titre), tete, count=1)
    tete = re.sub(r'(<meta property="og:description" content=")[^"]*', lambda m: m.group(1) + esc(desc), tete, count=1)
    tete = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + url, tete, count=1)
    tete = re.sub(r'(<meta property="og:image" content=")[^"]*', lambda m: m.group(1) + image, tete, count=1)
    tete = tete.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">')
    return tete


CSS = '''<style>
.ar-wrap{max-width:780px;margin:0 auto;padding:44px 20px 64px}
.ar-meta{font-size:13px;color:var(--text-light);margin-bottom:22px;display:flex;gap:10px;flex-wrap:wrap}
.ar-meta span{background:var(--off-white);border:1px solid #e6e1d3;border-radius:20px;padding:3px 11px}
.ar-img{width:100%;border-radius:14px;margin:0 0 26px;display:block}
.ar-corps{font-size:16.5px;line-height:1.85;color:#2c3a2c}
.ar-corps h2{font-family:'Cormorant Garamond',serif;font-size:29px;color:var(--green);margin:34px 0 12px;line-height:1.2}
.ar-corps p{margin:0 0 16px}
.ar-corps ul{margin:0 0 18px;padding-left:22px}
.ar-corps li{margin-bottom:8px}
.ar-corps blockquote{margin:22px 0;padding:14px 18px;border-left:4px solid var(--gold);background:#fffaf0;border-radius:0 10px 10px 0;font-style:italic}
.ar-sources{margin-top:36px;padding:18px 20px;background:var(--off-white);border-radius:12px;font-size:13.5px;line-height:1.6}
.ar-sources h3{margin:0 0 8px;font-size:15px;color:var(--dark)}
.ar-sources a{color:var(--green);word-break:break-word}
.ar-cta{margin-top:30px;padding:22px;border-radius:14px;background:linear-gradient(135deg,#0f3a1c,#1a5d1a);color:#fff;display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.ar-cta p{margin:0;font-size:15px;line-height:1.55;flex:1 1 320px}
.ar-cta a{background:linear-gradient(135deg,#f0d060,#d4af37);color:#14200f;font-weight:800;border-radius:10px;padding:11px 16px;text-decoration:none;white-space:nowrap}
.ar-autres{margin-top:34px}
.ar-autres h3{font-family:'Cormorant Garamond',serif;font-size:24px;color:var(--dark);margin:0 0 12px}
.ar-liste{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.ar-carte{display:block;background:#fff;border:1.5px solid #e6e1d3;border-radius:14px;padding:18px;text-decoration:none;color:inherit;transition:transform .2s,box-shadow .2s}
.ar-carte:hover{transform:translateY(-3px);box-shadow:0 12px 28px rgba(10,21,10,.1)}
.ar-carte .ar-c-cat{font-size:12px;font-weight:700;color:#8a6200;text-transform:uppercase;letter-spacing:.05em}
.ar-carte h2,.ar-carte h4{font-family:'Cormorant Garamond',serif;font-size:21px;line-height:1.25;color:var(--dark);margin:6px 0 8px}
.ar-carte p{font-size:13.5px;line-height:1.6;color:var(--text-light);margin:0 0 8px}
.ar-carte small{font-size:12px;color:var(--text-light)}
</style>'''


def carte(a, prefixe, balise='h2'):
    return (f'<a class="ar-carte" href="{prefixe}{a["slug"]}.html"><div class="ar-c-cat">{a.get("emoji", "📰")} {esc(a["categorie"])}</div>'
            f'<{balise}>{esc(a["titre"])}</{balise}><p>{esc(a["description"])}</p><small>{date_fr(a["date"])}</small></a>')


def page_article(a, tous, tete, pied):
    url = f'{SITE}/articles/{a["slug"]}.html'
    if a.get('image'):
        image = SITE + '/' + a['image']
    elif a.get('og_image'):
        image = SITE + '/' + a['og_image']
    elif os.path.exists(os.path.join(RACINE, 'images', 'articles', a['slug'] + '.jpg')):
        image = f"{SITE}/images/articles/{a['slug']}.jpg"
    else:
        image = SITE + '/images/og-ecole.jpg'
    t = remplacer_meta(tete, a['titre'] + ' | EPPRIDAD', a['description'], url, image)
    ld = {"@context": "https://schema.org", "@type": "Article", "headline": a['titre'], "description": a['description'],
          "datePublished": a['date'], "dateModified": a.get('maj', a['date']), "inLanguage": "fr", "mainEntityOfPage": url,
          "image": image, "articleSection": a['categorie'],
          "author": {"@type": "EducationalOrganization", "@id": SITE + "/#ecole", "name": "EPPRIDAD", "url": SITE + "/"},
          "publisher": {"@type": "EducationalOrganization", "@id": SITE + "/#ecole", "name": "EPPRIDAD",
                        "logo": {"@type": "ImageObject", "url": SITE + "/logo.png"}}}
    fil = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Accueil", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": "Articles", "item": SITE + "/articles.html"},
        {"@type": "ListItem", "position": 3, "name": a['titre'], "item": url}]}
    t = t.replace('</head>', '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + '</script>\n'
                  '<script type="application/ld+json">' + json.dumps(fil, ensure_ascii=False) + '</script>\n' + CSS + '\n</head>', 1)
    img = f'<img class="ar-img" src="../{a["image"]}" alt="{esc(a.get("image_alt", ""))}" loading="eager">' if a.get('image') else ''
    sources = ''
    if a.get('sources'):
        sources = '<div class="ar-sources"><h3>Sources</h3><ul>' + ''.join(
            f'<li><a href="{esc(s["url"])}" target="_blank" rel="noopener">{esc(s["titre"])}</a></li>' for s in a['sources']) + '</ul></div>'
    autres = [x for x in tous if x['slug'] != a['slug']][:3]
    bloc_autres = ('<div class="ar-autres"><h3>À lire aussi</h3><div class="ar-liste">' + ''.join(carte(x, '', 'h4') for x in autres) + '</div></div>') if autres else ''
    corps = f'''

<div class="page-hero">
  <div class="page-hero-grid"></div>
  <div class="page-hero-inner">
    <div class="page-breadcrumb"><a href="../index.html">Accueil</a><span>›</span><a href="../articles.html">Articles</a><span>›</span><span class="current">{esc(a["categorie"])}</span></div>
    <h1>{esc(a["titre"])}</h1>
    <p>{esc(a["description"])}</p>
  </div>
</div>

<main class="ar-wrap">
  <article>
    <div class="ar-meta"><span>{a.get("emoji", "📰")} {esc(a["categorie"])}</span><span>📅 {date_fr(a["date"])}</span><span>✍️ Équipe EPPRIDAD</span></div>
    {img}
    <div class="ar-corps">
{a["corps"]}
    </div>
    {sources}
    <div class="ar-cta"><p>L’EPPRIDAD forme aux métiers de l’agriculture et du développement rural, à Niamey et en ligne, avec un certificat vérifiable.</p><a href="../formations-en-ligne.html">Voir les formations →</a></div>
    {bloc_autres}
  </article>
</main>

'''
    return t + corps + pied


def page_liste(tous, tete, pied):
    url = SITE + '/articles.html'
    titre = 'Articles : agriculture, élevage et entrepreneuriat rural au Sahel | EPPRIDAD'
    desc = 'Articles de l’EPPRIDAD sur l’agriculture, l’élevage, l’environnement et l’entrepreneuriat rural au Niger et au Sahel : faits, chiffres et repères pour agir.'
    t = remplacer_meta(tete, titre, desc, url, SITE + '/images/og-ecole.jpg')
    # page à la racine : on retire les « ../ » du gabarit des pages formations
    t = t.replace('href="../', 'href="').replace('src="../', 'src="')
    ld = {"@context": "https://schema.org", "@type": "CollectionPage", "name": titre, "url": url, "inLanguage": "fr",
          "hasPart": [{"@type": "Article", "headline": a['titre'], "url": f'{SITE}/articles/{a["slug"]}.html', "datePublished": a['date']} for a in tous]}
    t = t.replace('</head>', '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + '</script>\n' + CSS + '\n</head>', 1)
    p = pied.replace('href="../', 'href="').replace('src="../', 'src="')
    liste = ''.join(carte(a, 'articles/') for a in tous) or '<p>Les premiers articles arrivent bientôt.</p>'
    corps = f'''

<div class="page-hero">
  <div class="page-hero-grid"></div>
  <div class="page-hero-inner">
    <div class="page-breadcrumb"><a href="index.html">Accueil</a><span>›</span><span class="current">Articles</span></div>
    <h1>Articles <span class="gold">EPPRIDAD</span></h1>
    <p>Agriculture, élevage, environnement et entrepreneuriat rural au Sahel : des faits, des chiffres et des repères pour agir.</p>
  </div>
</div>

<main class="ar-wrap" style="max-width:1080px">
  <div class="ar-liste">{liste}</div>
</main>

'''
    return t + corps + p


def sitemap(tous):
    f = os.path.join(RACINE, 'sitemap.xml')
    s = open(f, encoding='utf-8').read()
    lignes = ['  <url><loc>https://www.eppridad.com/articles.html</loc><lastmod>%s</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>' % (tous[0]['date'] if tous else '2026-12-30')]
    lignes += ['  <url><loc>https://www.eppridad.com/articles/%s.html</loc><lastmod>%s</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>' % (a['slug'], a.get('maj', a['date'])) for a in tous]
    bloc = '<!-- ARTICLES -->\n' + '\n'.join(lignes) + '\n<!-- /ARTICLES -->'
    if '<!-- ARTICLES -->' in s:
        s = re.sub(r'<!-- ARTICLES -->.*?<!-- /ARTICLES -->', bloc, s, flags=re.S)
    else:
        s = s.replace('</urlset>', bloc + '\n</urlset>')
    open(f, 'w', encoding='utf-8').write(s)


def main():
    tous = charger()
    tete, pied = gabarit()
    os.makedirs(os.path.join(RACINE, 'articles'), exist_ok=True)
    for a in tous:
        open(os.path.join(RACINE, 'articles', a['slug'] + '.html'), 'w', encoding='utf-8').write(page_article(a, tous, tete, pied))
    open(os.path.join(RACINE, 'articles.html'), 'w', encoding='utf-8').write(page_liste(tous, tete, pied))
    sitemap(tous)
    print(f'{len(tous)} article(s) construits')


if __name__ == '__main__':
    main()
