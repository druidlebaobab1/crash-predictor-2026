GOLD="#D4AF37";K="#000"
W="M46 42C38 30 28 18 8 8L14 19 5 20 16 28 7 32 19 37 11 43 25 46 19 52 33 53 30 59 46 60Z"
WC="M44 49C36 41 27 33 17 25M44 53C37 47 31 42 24 38"
def eagle(c=GOLD,k=K,rot=0,stroke=False):
    lw=f'<g transform="rotate({rot} 46 46)">'
    rw=f'<g transform="translate(100 0) scale(-1 1) rotate({rot} 46 46)">'
    if stroke:
        st=f'fill="none" stroke="{c}" stroke-width="2" stroke-linejoin="round"'
        wing=f'<path d="{W}" {st}/>'
    else:
        wing=f'<path d="{W}" fill="{c}"/><path d="{WC}" fill="none" stroke="{k}" stroke-width="1.6" stroke-linecap="round"/>'
    body='<path d="M41 46C41 40 45 37 50 37S59 40 59 46L58 62C58 67 54 69 50 69S42 67 42 62Z"/><path d="M44 66 38 84 44 82 47 88 50 83 53 88 56 82 62 84 56 66Z"/><path d="M43 42C43 29 47 21 54 21 59 21 62 24 63 27L68 29C70 33 69 38 64 40 64 37 63 36 61 36H59C58 39 57 41 57 44Z"/><path d="M44 63 39 70 42 69 41 74 46 68ZM56 63 61 70 58 69 59 74 54 68Z"/>'
    if stroke:
        b=f'<g {st}>{body}</g>'
    else:
        b=f'<g fill="{c}">{body}</g><path d="M51 26.5 61 25.5 57.5 28.8Z" fill="{k}"/><circle cx="57" cy="27.8" r="1.5" fill="{k}"/><path d="M46 70H54" stroke="{k}" stroke-width="1.2"/>'
    return lw+wing+'</g>'+rw+wing+'</g>'+b
L=[("AQUILA","Ailes levées",eagle()),
("AQUILA RING","Dans un anneau",f'<circle cx="50" cy="50" r="47" fill="none" stroke="{GOLD}" stroke-width="2"/><g transform="translate(15 13) scale(.7)">{eagle()}</g>'),
("SOAR","Ailes à l\'horizontale",f'<g transform="translate(8 16) scale(.84)">{eagle(rot=-38)}</g>'),
("SOLAR","Disque or",f'<circle cx="50" cy="50" r="48" fill="{GOLD}"/><g transform="translate(16 14) scale(.68)">{eagle(c=K,k=GOLD)}</g>'),
("SHIELD","Bouclier",f'<path d="M50 4 88 16V46C88 70 72 86 50 96 28 86 12 70 12 46V16Z" fill="none" stroke="{GOLD}" stroke-width="2.4"/><g transform="translate(17 14) scale(.66)">{eagle()}</g>')]
cards="".join(f'<div class="c"><svg viewBox="0 0 100 100">{s}</svg><b>{i+1} · {n}</b></div>' for i,(n,_,s) in enumerate(L))
cards+=f'<div class="c wide"><svg viewBox="0 0 100 100" style="width:90px;height:90px">{eagle()}</svg><div class="wm">NEDIFI</div></div>'
html=f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{{margin:0;background:#000;font-family:Manrope,system-ui,sans-serif;color:{GOLD}}}
.g{{display:grid;grid-template-columns:repeat(4,220px);gap:16px;padding:24px}}
.c{{background:#0b0b0b;border:1px solid #1e1e1e;border-radius:18px;padding:20px;text-align:center}}
.c svg{{width:160px;height:160px}}.c b{{display:block;margin-top:8px;font-size:14px;letter-spacing:2px}}
.wide{{display:flex;align-items:center;justify-content:center;gap:10px}}.wm{{font-size:30px;font-weight:800;letter-spacing:6px}}
</style></head><body><div class="g">{cards}</div></body></html>'''
open('logos2.html','w').write(html)
