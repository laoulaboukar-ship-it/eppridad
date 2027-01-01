#!/usr/bin/env python3
"""Allège les pages de l'école : émojis retirés des textes, fenêtre « Installer l'app »
remplacée par le seul enregistrement du service worker, bandeau défilant et script
chatbot (vide) retirés, promotion retirée hors pages des formations en ligne."""
import re, sys

EMO = re.compile('(?:[\U0001F000-\U0001FAFF\U00002600-\U000026FF\U00002700-\U00002712\U00002715-\U000027BF\U00002B50\U00002B55\U000023E9-\U000023FA\U0000231A\U0000231B\U000025AA-\U000025BD\U000025BF-\U000025FE\U00002934\U00002935\U00003030\U0000303D\U00003297\U00003299\U0001F1E6-\U0001F1FF]'
                 '[\U0000FE0F\U0000200D\U0001F3FB-\U0001F3FF]*)+\\s?')

SW = """<script>
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }
</script>"""


def morceaux(src):
    out, pos = [], 0
    for m in re.finditer(r'<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>', src, re.S | re.I):
        out.append((src[pos:m.start()], False)); out.append((m.group(0), True)); pos = m.end()
    out.append((src[pos:], False))
    return out


VIDES = re.compile(r'<(span|div|b|i|em)(\s[^>]*)?>\s*</\1>')


def sans_emoji(part):
    avant = set(m.group(0) for m in VIDES.finditer(part))
    part = re.sub(r'>([^<]+)<', lambda m: '>' + EMO.sub('', m.group(1)) + '<', part)
    # retire les cases d'icône devenues vides (celles qui étaient déjà vides restent)
    def vider(m):
        return m.group(0) if m.group(0) in avant or 'arrow' in (m.group(2) or '') else ''
    for _ in range(2):
        part = VIDES.sub(vider, part)
    part = re.sub(r'(\s(?:alt|title|aria-label|placeholder)=")([^"]*)(")', lambda m: m.group(1) + EMO.sub('', m.group(2)).strip() + m.group(3), part)
    return part


def traiter(f, garder_promo=False, emojis=True):
    s = open(f, encoding='utf-8').read(); o = s
    # fenêtre d'installation : bloc HTML + script -> service worker seul
    s = re.sub(r'\s*<div id="pwa-banner".*?</div>\s*<script>.*?</script>', '\n' + SW, s, flags=re.S)
    s = re.sub(r'<script src="js/chatbot\.js"></script>\n?', '', s)
    s = re.sub(r'<script src="js/bandeau-infos\.js"[^>]*></script>\n?', '', s)
    if not garder_promo:
        s = re.sub(r'<script src="js/promo-fetes\.js"[^>]*></script>\n?', '', s)
    if emojis:
        s = ''.join(p if code else sans_emoji(p) for p, code in morceaux(s))
    if s != o:
        open(f, 'w', encoding='utf-8').write(s)
    return s != o


if __name__ == '__main__':
    for f in sys.argv[1:]:
        print(f, traiter(f))
