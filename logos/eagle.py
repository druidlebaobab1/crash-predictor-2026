G="#D4AF37";K="#000"
W="M45 46C38 34 28 22 8 12L14 22 5 23 16 31 7 35 19 40 11 46 25 49 19 55 33 56 30 62 45 63Z"
WC="M43 52C35 44 26 37 16 29M43 57C36 51 30 47 23 43"
def eagle(c=G,k=K):
    wing=f'<path d="{W}" fill="{c}"/><path d="{WC}" fill="none" stroke="{k}" stroke-width="1.6" stroke-linecap="round"/>'
    return (f'<g>{wing}</g><g transform="translate(100 0) scale(-1 1)">{wing}</g>'
     f'<g fill="{c}"><path d="M41 48C41 42 45 39 50 39S59 42 59 48L58 64C58 69 54 71 50 71S42 69 42 64Z"/>'
     f'<path d="M44 68 38 86 44 84 47 90 50 85 53 90 56 84 62 86 56 68Z"/>'
     f'<path d="M44 66 39 73 42 72 41 77 46 70ZM56 66 61 73 58 72 59 77 54 70Z"/>'
     f'<path d="M44 42V30C44 20 47 13 52 13 57 13 60 16 61 19L65 21C67 24 66 28 62 30 62 27 61 26 59 26H58C57 30 56 34 56 42Z"/></g>'
     f'<path d="M48.5 18.2 59 17.4 55.4 20.4Z" fill="{k}"/><circle cx="55" cy="19.6" r="1.5" fill="{k}"/>'
     f'<path d="M46 73H54" stroke="{k}" stroke-width="1.2"/>')
