# Gera o logo do app: um histograma em forma de sino (a distribuição do Monte Carlo) com uma
# barra em destaque (o resultado que saiu). Grava app/public/logo.svg e os PNGs do ícone.
#   python3 scripts/icone/gerar.py
import math, os
from PIL import Image, ImageDraw

RAIZ = os.path.join(os.path.dirname(__file__), '..', '..', 'app', 'public')
FUNDO = (14, 26, 43)
CORES = [(255, 90, 54), (255, 178, 56)]
DESTAQUE = (255, 255, 255)
N, ALVO = 9, 5

def barras(tam, margem):
    larg = tam - 2 * margem
    passo = larg / N
    base = tam * 0.76
    alt_max = tam * 0.50
    out = []
    for i in range(N):
        x = (i - (N - 1) / 2) / 1.75
        h = alt_max * math.exp(-x * x / 2) + tam * 0.035
        x0 = margem + i * passo + passo * 0.14
        x1 = margem + (i + 1) * passo - passo * 0.14
        t = i / (N - 1)
        cor = DESTAQUE if i == ALVO else tuple(round(CORES[0][k] * (1 - t) + CORES[1][k] * t) for k in range(3))
        out.append((x0, base - h, x1, base, cor))
    return out, base

def png(tam, arredondar=True, margem_extra=0.0):
    s = 4
    T = tam * s
    img = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if arredondar:
        d.rounded_rectangle([0, 0, T - 1, T - 1], radius=int(T * 0.22), fill=FUNDO)
    else:
        d.rectangle([0, 0, T, T], fill=FUNDO)
    margem = T * (0.17 + margem_extra)
    bs, base = barras(T, margem)
    for x0, y0, x1, y1, cor in bs:
        d.rounded_rectangle([x0, y0, x1, y1], radius=int((x1 - x0) * 0.3), fill=cor)
    d.rounded_rectangle([margem, base + T * 0.035, T - margem, base + T * 0.06], radius=int(T * 0.012), fill=(255, 255, 255, 200))
    return img.resize((tam, tam), Image.LANCZOS)

def svg():
    T = 512
    bs, base = barras(T, T * 0.17)
    r = ''.join(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1-x0:.1f}" height="{y1-y0:.1f}" rx="{(x1-x0)*0.3:.1f}" fill="rgb{c}"/>' for x0, y0, x1, y1, c in bs)
    m = T * 0.17
    linha = f'<rect x="{m:.1f}" y="{base+T*0.035:.1f}" width="{T-2*m:.1f}" height="{T*0.025:.1f}" rx="{T*0.012:.1f}" fill="#fff" fill-opacity=".8"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {T} {T}"><rect width="{T}" height="{T}" rx="{T*0.22:.0f}" fill="rgb{FUNDO}"/>{r}{linha}</svg>\n'

os.makedirs(RAIZ, exist_ok=True)
for tam in (192, 512):
    png(tam).save(os.path.join(RAIZ, f'icone-{tam}.png'))
png(512, arredondar=False, margem_extra=0.06).save(os.path.join(RAIZ, 'icone-maskable-512.png'))
png(180, arredondar=False).save(os.path.join(RAIZ, 'apple-touch-icon.png'))
png(64).save(os.path.join(RAIZ, 'favicon.png'))
open(os.path.join(RAIZ, 'logo.svg'), 'w').write(svg())
print('ok')
