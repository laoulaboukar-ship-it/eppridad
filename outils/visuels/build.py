"""Visuels réseaux sociaux des articles EPPRIDAD.
Usage : python3 outils/visuels/build.py <slug>   (puis node outils/visuels/render.js <slug>)
Lit articles/src/<slug>.json, bloc "social" : {"categorie_visuel", "icone" (oignon|arbre|pousse),
"accroche", "chiffres": [[gros, texte, source] x3]}.
Produit outils/visuels/sortie/<slug>/ : couverture verticale (v), Facebook (fb), partage (og) et 5 images de vidéo (f0..f4).
"""
import json, os, sys
ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(os.path.dirname(ICI))

ONION = '''<svg viewBox="0 0 200 220" class="ico"><defs><radialGradient id="og" cx="40%" cy="40%"><stop offset="0" stop-color="#b04a8f"/><stop offset="1" stop-color="#5e1f4f"/></radialGradient></defs>
<path d="M100 20 C 96 50, 60 70, 45 110 C 28 160, 60 205, 100 205 C 140 205, 172 160, 155 110 C 140 70, 104 50, 100 20 Z" fill="url(#og)"/>
<path d="M100 30 C 98 70, 80 110, 82 200" stroke="#e7b3d6" stroke-width="3" fill="none" opacity=".55"/>
<path d="M100 30 C 102 70, 122 110, 120 200" stroke="#e7b3d6" stroke-width="3" fill="none" opacity=".55"/>
<path d="M100 30 C 90 70, 58 115, 62 175" stroke="#e7b3d6" stroke-width="2.5" fill="none" opacity=".35"/>
<path d="M100 30 C 110 70, 142 115, 138 175" stroke="#e7b3d6" stroke-width="2.5" fill="none" opacity=".35"/>
<path d="M100 22 C 98 10, 94 4, 88 0 M100 22 C 104 10, 110 6, 116 2" stroke="#7fbf5a" stroke-width="5" fill="none" stroke-linecap="round"/></svg>'''
TREE = '''<svg viewBox="0 0 220 220" class="ico"><rect x="98" y="120" width="24" height="85" rx="6" fill="#7a5230"/>
<circle cx="110" cy="80" r="62" fill="#2e7d2e"/><circle cx="62" cy="105" r="42" fill="#3f9a3f"/><circle cx="158" cy="105" r="42" fill="#3f9a3f"/>
<circle cx="110" cy="58" r="40" fill="#4caf50"/><ellipse cx="110" cy="208" rx="80" ry="10" fill="#000" opacity=".25"/></svg>'''

CSS = '''*{margin:0;padding:0;box-sizing:border-box}
body{width:%(w)dpx;height:%(h)dpx;overflow:hidden;font-family:'Inter',sans-serif;color:#fff;
background:radial-gradient(ellipse at 30%% 20%%,#1f6b22 0%%,#0d1f0d 62%%,#081208 100%%);position:relative}
.grain{position:absolute;inset:0;background:repeating-linear-gradient(45deg,rgba(255,255,255,.015) 0 2px,transparent 2px 6px)}
.frame{position:absolute;inset:%(m)dpx;border:2px solid rgba(212,175,55,.45);border-radius:28px}
.top{position:absolute;left:%(p)dpx;right:%(p)dpx;top:%(p)dpx;display:flex;align-items:center;gap:22px}
.top img{height:%(logo)dpx}
.tag{font-family:'Inter Display';font-weight:700;letter-spacing:4px;text-transform:uppercase;color:#d4af37;font-size:%(tag)dpx}
.sub{font-size:%(sub)dpx;color:rgba(255,255,255,.7);margin-top:6px;letter-spacing:1px}
.ico{width:%(ico)dpx;height:%(ico)dpx;filter:drop-shadow(0 20px 40px rgba(0,0,0,.45))}
.title{font-family:'Inter Display';font-weight:800;line-height:1.08;font-size:%(t)dpx;letter-spacing:-1px}
.title b{color:#d4af37}
.line{width:120px;height:6px;background:#d4af37;border-radius:3px}
.big{font-family:'Anton';font-size:%(big)dpx;line-height:1;color:#d4af37}
.big sup{font-size:.45em}
.txt{font-size:%(txt)dpx;line-height:1.25;font-weight:600}
.src{font-size:%(src)dpx;color:rgba(255,255,255,.6);margin-top:18px}
.foot{position:absolute;left:%(p)dpx;right:%(p)dpx;bottom:%(p)dpx;display:flex;justify-content:space-between;align-items:center;font-size:%(foot)dpx;color:rgba(255,255,255,.85)}
.foot .url{color:#d4af37;font-weight:700}
.center{position:absolute;left:%(p)dpx;right:%(p)dpx;top:50%%;transform:translateY(-50%%);display:flex;flex-direction:column;gap:%(gap)dpx}
.cta{display:inline-block;background:#d4af37;color:#0d1f0d;font-weight:800;border-radius:999px;padding:%(cp)dpx %(cp2)dpx;font-size:%(cta)dpx}
'''

def page(w, h, body, k=1.0):
    s = dict(w=w, h=h, m=int(28*k), p=int(80*k), logo=int(110*k), tag=int(26*k), sub=int(22*k), ico=int(260*k),
             t=int(76*k), big=int(250*k), txt=int(56*k), src=int(28*k), foot=int(28*k), gap=int(40*k), cta=int(44*k), cp=int(24*k), cp2=int(48*k))
    return '<!doctype html><html><head><meta charset="utf-8"><style>' + (CSS % s) + '</style></head><body><div class="grain"></div><div class="frame"></div>' + body + '</body></html>'

TOP = '<div class="top"><img src="@LOGO@"><div><div class="tag">Article · %s</div><div class="sub">EPPRIDAD — école agricole, Niamey</div></div></div>'
FOOT = '<div class="foot"><span>Lire l’article complet</span><span class="url">eppridad.com/articles</span></div>'

SPROUT = '''<svg viewBox="0 0 220 220" class="ico"><path d="M110 200 V110" stroke="#4caf50" stroke-width="10" stroke-linecap="round"/>
<path d="M110 120 C 60 120, 40 80, 45 45 C 85 45, 110 75, 110 120 Z" fill="#3f9a3f"/><path d="M110 105 C 160 105, 180 65, 175 30 C 135 30, 110 60, 110 105 Z" fill="#4caf50"/>
<ellipse cx="110" cy="205" rx="70" ry="10" fill="#7a5230"/></svg>'''
ICONES = {'oignon': ONION, 'arbre': TREE, 'pousse': SPROUT}


def construire(slug):
    a = json.load(open(os.path.join(RACINE, 'articles', 'src', slug + '.json'), encoding='utf-8'))
    so = a['social']
    out = os.path.join(ICI, 'sortie', slug)
    os.makedirs(out, exist_ok=True)
    logo = 'file://' + os.path.join(ICI, 'logo.png')
    ico = ICONES.get(so.get('icone', 'pousse'), SPROUT)
    top = (TOP % so.get('categorie_visuel', a['categorie'])).replace("@LOGO@", logo)
    foot = FOOT
    def ecrire(nom, w, h, body, k):
        open(os.path.join(out, nom + '.html'), 'w', encoding='utf-8').write(page(w, h, body, k))
    cover = top + '<div class="center">' + ico + '<div class="line"></div><div class="title">' + a['titre'] + '</div></div>' + foot
    ecrire('v', 1080, 1920, cover, 1.15)
    ecrire('fb', 1080, 1350, cover, 0.95)
    og = top + '<div class="center" style="flex-direction:row;align-items:center;gap:50px;top:58%">' + ico.replace('class="ico"', 'class="ico" style="flex-shrink:0;width:220px;height:220px"') + '<div class="title" style="font-size:54px">' + a['titre'] + '</div></div>'
    ecrire('og', 1200, 630, og, 0.62)
    frames = [top + '<div class="center">' + ico + '<div class="title">' + so['accroche'] + '</div></div>' + foot]
    for big, txt, src in so['chiffres']:
        frames.append(top + '<div class="center"><div class="big">' + big + '</div><div class="line"></div><div class="txt">' + txt + '</div><div class="src">' + src + '</div></div>' + foot)
    frames.append(top + '<div class="center">' + ico + '<div class="title">Lisez l’article complet<br><b>sur eppridad.com</b></div><div><span class="cta">eppridad.com/articles</span></div></div>')
    for i, f in enumerate(frames):
        ecrire('f%d' % i, 1080, 1920, f, 1.15)
    return out


if __name__ == '__main__':
    for slug in sys.argv[1:]:
        print(construire(slug))
