#!/usr/bin/env python3
"""EPPRIDAD — version anglaise « miroir » des pages institutionnelles.

Chaque page anglaise (dossier /en/) est fabriquée à partir de la page française :
même mise en page, mêmes images, mêmes menus ; seuls les textes sont remplacés
par leur traduction, prise dans outils/en_traductions.json.

Usage (depuis la racine du dépôt) :
  python3 outils/en_miroir.py --extraire   # liste les textes sans traduction -> outils/en_a_traduire.json
  python3 outils/en_miroir.py              # génère les pages /en/

Après une modification d'une page française, relancer --extraire, traduire les
nouveaux textes dans en_traductions.json, puis relancer la génération.
"""
import json, os, re, sys, html as H

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.eppridad.com'
TRAD = os.path.join(RACINE, 'outils', 'en_traductions.json')
A_TRADUIRE = os.path.join(RACINE, 'outils', 'en_a_traduire.json')

# page française -> page anglaise
PAGES = {
    'index.html': 'index.html',
    'ecole.html': 'school.html',
    'filieres.html': 'programs.html',
    'partenariats.html': 'partnerships.html',
    'contact.html': 'contact.html',
}
LIENS_EN = dict(PAGES)
LIENS_EN['admission.html'] = 'programs.html'

ATTRS = ('alt', 'title', 'placeholder', 'aria-label')
META_NAMES = ('description', 'twitter:title', 'twitter:description', 'og:title', 'og:description', 'og:image:alt')
# scripts français qui affichent des bandeaux en français : non chargés sur les pages anglaises
SCRIPTS_EXCLUS = ('promo-fetes.js', 'bandeau-infos.js', 'chatbot.js')

LETTRE = re.compile(r'[A-Za-zÀ-ÿ]')


def norm(s):
    return re.sub(r'\s+', ' ', H.unescape(s)).strip()


def blocs(src):
    """Découpe en (texte, est_code) : script/style/commentaires restent intacts."""
    out, pos = [], 0
    for m in re.finditer(r'<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>|<!--.*?-->', src, re.S | re.I):
        out.append((src[pos:m.start()], False))
        out.append((m.group(0), True))
        pos = m.end()
    out.append((src[pos:], False))
    return out


def segments(src):
    segs = []
    for part, code in blocs(src):
        if code:
            continue
        for m in re.finditer(r'>([^<]+)<', part):
            t = norm(m.group(1))
            if t and LETTRE.search(t):
                segs.append(t)
        for m in re.finditer(r'\s(?:%s)="([^"]*)"' % '|'.join(ATTRS), part):
            t = norm(m.group(1))
            if t and LETTRE.search(t):
                segs.append(t)
        for m in re.finditer(r'<meta\s+(?:name|property)="(%s)"\s+content="([^"]*)"' % '|'.join(re.escape(x) for x in META_NAMES), part):
            t = norm(m.group(2))
            if t:
                segs.append(t)
    m = re.search(r'<title>(.*?)</title>', src, re.S)
    if m:
        segs.append(norm(m.group(1)))
    return segs


VALEURS = set()


def remplacer_texte(part, trad, manquants):
    def sub_txt(m):
        brut = m.group(1)
        t = norm(brut)
        if not t or not LETTRE.search(t) or t in VALEURS:
            return m.group(0)
        if t not in trad:
            manquants.add(t)
            return m.group(0)
        lead = re.match(r'\s*', brut).group(0)
        tail = re.search(r'\s*$', brut).group(0)
        return '>' + lead + H.escape(trad[t], quote=False) + tail + '<'
    part = re.sub(r'>([^<]+)<', sub_txt, part)

    def sub_attr(m):
        t = norm(m.group(2))
        if not t or not LETTRE.search(t):
            return m.group(0)
        if t not in trad:
            manquants.add(t)
            return m.group(0)
        return f' {m.group(1)}="{H.escape(trad[t])}"'
    part = re.sub(r'\s(%s)="([^"]*)"' % '|'.join(ATTRS), sub_attr, part)

    def sub_meta(m):
        t = norm(m.group(3))
        if t in trad:
            return f'{m.group(1)}"{m.group(2)}" content="{H.escape(trad[t])}"'
        manquants.add(t)
        return m.group(0)
    part = re.sub(r'(<meta\s+(?:name|property)=)"(%s)"\s+content="([^"]*)"' % '|'.join(re.escape(x) for x in META_NAMES), sub_meta, part)
    return part


def chemin(url):
    """Réécrit un lien relatif pour une page placée dans /en/."""
    if not url or re.match(r'^(https?:|//|/|#|mailto:|tel:|data:|javascript:|whatsapp:)', url):
        return url
    page, _, frag = url.partition('#')
    base, _, q = page.partition('?')
    if base in LIENS_EN:
        return LIENS_EN[base] + ('?' + q if q else '') + ('#' + frag if frag else '')
    if base == '' and frag:
        return url
    return '../' + url


def reecrire_liens(part):
    part = re.sub(r'(\s(?:href|src|action|poster|data-src)=")([^"]*)(")', lambda m: m.group(1) + chemin(m.group(2)) + m.group(3), part)
    part = re.sub(r'(\ssrcset=")([^"]*)(")', lambda m: m.group(1) + ', '.join(
        ' '.join([chemin(x.strip().split(' ')[0])] + x.strip().split(' ')[1:]) for x in m.group(2).split(',')) + m.group(3), part)
    part = re.sub(r'url\((["\']?)(?!https?:|data:|/)([^)"\']+)\1\)', lambda m: f'url({m.group(1)}../{m.group(2)}{m.group(1)})', part)
    return part


def generer(fr, en, trad, manquants):
    src = open(os.path.join(RACINE, fr), encoding='utf-8').read()
    out = []
    for part, code in blocs(src):
        if code:
            if re.match(r'<script\b[^>]*\bsrc="[^"]*(%s)"' % '|'.join(re.escape(s) for s in SCRIPTS_EXCLUS), part):
                continue
            if part.lower().startswith('<script') and 'application/ld+json' not in part:
                part = re.sub(r'(<script\b[^>]*\bsrc=")([^"]*)(")', lambda m: m.group(1) + chemin(m.group(2)) + m.group(3), part)
                # chaînes des scripts intégrés : on traduit les chaînes connues
                for k in sorted((k for k in trad if len(k) > 3 and k in part), key=len, reverse=True):
                    part = part.replace("'" + k + "'", "'" + trad[k].replace("'", "\\'") + "'")
            if part.lower().startswith('<style'):
                part = reecrire_liens(part)
            out.append(part)
            continue
        part = remplacer_texte(part, trad, manquants)
        part = reecrire_liens(part)
        out.append(part)
    page = ''.join(out)
    m = re.search(r'<title>(.*?)</title>', page, re.S)
    if m:
        t = norm(m.group(1))
        if t in trad:
            page = page.replace(m.group(0), '<title>' + H.escape(trad[t], quote=False) + '</title>', 1)
        elif t not in trad.values():
            manquants.add(t)
    page = re.sub(r'<html\s+lang="[^"]*"', '<html lang="en"', page, count=1)
    page = re.sub(r'<link rel="canonical" href="[^"]*"\s*/?>', f'<link rel="canonical" href="{SITE}/en/{en}">', page)
    page = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*"\s*/?>\s*', '', page)
    alt = (f'<link rel="alternate" hreflang="fr" href="{SITE}/{"" if fr == "index.html" else fr}">\n'
           f'<link rel="alternate" hreflang="en" href="{SITE}/en/{en}">\n'
           f'<link rel="alternate" hreflang="x-default" href="{SITE}/{"" if fr == "index.html" else fr}">\n')
    page = page.replace('</head>', alt + '</head>', 1)
    page = re.sub(r'<meta property="og:url" content="[^"]*"', f'<meta property="og:url" content="{SITE}/en/{en}"', page)
    page = re.sub(r'<meta property="og:locale" content="[^"]*"', '<meta property="og:locale" content="en_US"', page)
    open(os.path.join(RACINE, 'en', en), 'w', encoding='utf-8').write(page)


def main():
    trad = json.load(open(TRAD, encoding='utf-8')) if os.path.exists(TRAD) else {}
    if '--extraire' in sys.argv:
        vus, liste = set(), []
        for fr in PAGES:
            for s in segments(open(os.path.join(RACINE, fr), encoding='utf-8').read()):
                if s not in trad and s not in vus:
                    vus.add(s)
                    liste.append(s)
        json.dump(liste, open(A_TRADUIRE, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        print(len(liste), 'textes à traduire ->', A_TRADUIRE)
        return
    manquants = set()
    VALEURS.update(v for k, v in trad.items() if k != v and v not in trad)
    for fr, en in PAGES.items():
        generer(fr, en, trad, manquants)
    print('pages générées :', ', '.join('en/' + e for e in PAGES.values()))
    if manquants:
        print(len(manquants), 'textes sans traduction (restés en français), ex. :', list(manquants)[:5])


if __name__ == '__main__':
    main()
