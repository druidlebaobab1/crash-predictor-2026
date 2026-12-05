H="M16 52C13 44 13 34 17 27 21 20 28 16 36 16h9c6 0 11 4 12 10 1 4 0 8-2 11-1-3-3-5-6-5h-5c-1 5-4 9-9 12l3 3-6 1 2 4-7 0 1 3z"
BROW="M30 23l16-1-6 5z"
def head(fill,eye,tf=""):
    return f'<g {tf}><path d="{H}" fill="{fill}"/><path d="{BROW}" fill="{eye}" opacity=".9"/><circle cx="40" cy="25.5" r="1.8" fill="{eye}"/></g>'
WL="M31 30C24 22 13 16 3 15l4 6-3 1 6 5-3 1 7 5-2 2 9 1 10 3z"
def wings(fill):
    return f'<path d="{WL}" fill="{fill}"/><path d="{WL}" fill="{fill}" transform="translate(64 0) scale(-1 1)"/>'
D='<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d27a"/><stop offset=".5" stop-color="#d4a640"/><stop offset="1" stop-color="#8a6420"/></linearGradient></defs></svg>'
G="url(#gd)";K="#0a0a0b"
L=[]
L.append(("ROYAL","Tête d'aigle, cercle",f'<circle cx="32" cy="32" r="30" fill="none" stroke="{G}" stroke-width="2"/>'+head(G,K,'transform="translate(5 5) scale(.86)"')))
L.append(("PRISM","Aigle facetté",'<path d="M14 52L18 28 30 16h16l10 10-3 10-6-4h-5l-6 12 4 8z" fill="url(#gd)"/><path d="M30 16h16l-8 8z" fill="#f6d27a"/><path d="M46 16l10 10-12-2z" fill="#e8c062"/><path d="M56 26l-3 10-6-4z" fill="#8a6420"/><path d="M18 28l12-12 8 8-6 8z" fill="#c8973a"/><path d="M14 52l4-24 14 4-6 12z" fill="#a37a2a"/><circle cx="40" cy="25" r="1.8" fill="#0a0a0b"/>'))
L.append(("IMPERIAL","Ailes déployées",wings(G)+'<path d="M28 26c0-5 2-8 5-8 2 0 4 1 5 3l3 1-3 2c0 2-1 3-3 3l1 5h-8z" fill="url(#gd)"/><path d="M27 32h10l-1 12h-8z" fill="url(#gd)"/><path d="M26 44l6 12 6-12z" fill="#b8892f"/>'))
L.append(("HEXA","Aigle dans hexagone",'<path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill="none" stroke="url(#gd)" stroke-width="2.2"/>'+head(G,K,'transform="translate(11 10) scale(.66)"')))
L.append(("N-AIGLE","Lettre N, tête d'aigle",'<path d="M10 54V18h8l16 22V18h8v36h-8L18 32v22z" fill="url(#gd)"/>'+head(G,K,'transform="translate(32 1) scale(.42)"')))
L.append(("LINE","Trait minimal",f'<path d="{H}" fill="none" stroke="{G}" stroke-width="2.4" stroke-linejoin="round" transform="translate(4 4) scale(.88)"/><circle cx="39.2" cy="26.4" r="1.8" fill="#d4a640"/><path d="M31 25l12-1" stroke="{G}" stroke-width="2.2" stroke-linecap="round"/>'))
L.append(("GUARD","Bouclier",'<path d="M32 4l24 8v18c0 15-10 25-24 30C18 55 8 45 8 30V12z" fill="none" stroke="url(#gd)" stroke-width="2.2"/>'+head(G,K,'transform="translate(12 11) scale(.64)"')))
L.append(("ASCEND","Ailes en flèche",'<path d="M32 12L4 44l10-2 18-18 18 18 10 2z" fill="url(#gd)"/><path d="M32 30l-10 10 10 12 10-12z" fill="#b8892f"/><path d="M32 6l4 8h-8z" fill="#f6d27a"/>'))
L.append(("SOLAR","Disque or plein",f'<circle cx="32" cy="32" r="30" fill="{G}"/>'+head(K,"#d4a640",'transform="translate(6 6) scale(.82)"')))
L.append(("CREST","Blason étoile",'<path d="M32 4l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="#f6d27a"/>'+'<g transform="translate(0 6)">'+wings(G)+'<path d="M28 26c0-5 2-8 5-8 2 0 4 1 5 3l3 1-3 2c0 2-1 3-3 3l1 5h-8z" fill="url(#gd)"/><path d="M27 32h10l-1 10h-8z" fill="url(#gd)"/><path d="M26 42l6 10 6-10z" fill="#b8892f"/></g>'))
cards="".join(f'<div class="c"><svg viewBox="0 0 64 64">{s}</svg><b>{i+1} · {n}</b><i>{d}</i></div>' for i,(n,d,s) in enumerate(L))
css=open('logos.html').read().split('</style>')[0]+'</style></head><body>'
open('logos.html','w').write(css+D+'<div class="g">'+cards+'</div></body></html>')
