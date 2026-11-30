#!/usr/bin/env python3
"""Corpus sintético de códigos de barras (codificador propio en Python, independiente del decodificador JS) + negativos.
Uso: python3 gen_barcodes.py <dir_salida> [dir_base_etiquetas]"""
import sys, os, json, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
import distort as D

L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
R = [''.join('1' if c == '0' else '0' for c in s) for s in L]
G = [s[::-1] for s in R]
P13 = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
PE = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL', 'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG']
def chk(body): return (10 - sum(int(d) * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body))) % 10) % 10
def enc13(code):
    p = P13[int(code[0])]; s = '101' + ''.join((L if p[i] == 'L' else G)[int(code[1 + i])] for i in range(6)) + '01010' + ''.join(R[int(c)] for c in code[7:]) + '101'; return s
def enc8(code): return '101' + ''.join(L[int(c)] for c in code[:4]) + '01010' + ''.join(R[int(c)] for c in code[4:]) + '101'
def encE(d6, ns, check):
    p = PE[check] if ns == 0 else ''.join('G' if c == 'L' else 'L' for c in PE[check])
    return '101' + ''.join((L if p[i] == 'L' else G)[int(d6[i])] for i in range(6)) + '010101'
def compress_upce(upca):  # devuelve (d6, ns, check) o None
    ns, body, c = upca[0], upca[1:11], upca[11]
    m, p = body[:5], body[5:]
    for pat, f in ((None, None),):
        pass
    if m[2] in '012' and m[3:5] == '00' and p[:2] == '00': return (m[0] + m[1] + p[2] + p[3] + p[4] + m[2], int(ns), int(c)) if False else None
    return None
FONT = [f for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf'] if os.path.exists(f)]
def font(sz):
    try: return ImageFont.truetype(FONT[0], sz)
    except Exception: return ImageFont.load_default()

def render_bars(mods, mw, h, quiet=10):
    w = (len(mods) + 2 * quiet) * mw; im = Image.new('L', (w, h + 40), 255); d = ImageDraw.Draw(im)
    for i, b in enumerate(mods):
        if b == '1': d.rectangle([(quiet + i) * mw, 0, (quiet + i + 1) * mw - 1, h], fill=0)
    return im

def scene(code, fmt, rng, mw, theme):
    bg, panel, fg = theme
    W, H = 1200, 1600; im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    px0, py0 = rng.randint(60, 160), rng.randint(180, 320); pw, ph = rng.randint(820, 980), rng.randint(760, 900)
    d.rectangle([px0, py0, px0 + pw, py0 + ph], fill=panel)
    for k in range(rng.randint(3, 6)): d.text((px0 + 30, py0 + 28 + k * 44), rng.choice(['Producto de México', 'Hecho en México · Contenido neto 45 g', 'Consérvese en lugar fresco y seco', 'Ingredientes: avena, miel, cacahuate', 'Lote 4471 CAD 12/2027']), fill=fg, font=font(30))
    mods = enc13(code) if fmt in ('EAN_13',) else enc8(code) if fmt == 'EAN_8' else enc13('0' + code) if fmt == 'UPC_A' else encE(*code)
    bar = render_bars(mods, mw, rng.choice([150, 190, 230]))
    if bar.width > pw - 20: bar = bar.resize((pw - 20, bar.height), Image.NEAREST)
    bx, by = px0 + (pw - bar.width) // 2 + rng.randint(-10, 10), py0 + 260 + rng.randint(0, 100)
    im.paste(bar.convert('RGB'), (bx, by)); dd = ImageDraw.Draw(im)
    txt = code if fmt != 'UPC_E' else ''
    dd.text((bx + 20, by + bar.height - 36), txt if fmt != 'UPC_E' else '', fill=(0, 0, 0), font=font(28))
    return im

def rnd_code(fmt, rng):
    if fmt == 'EAN_13': body = ''.join(rng.choice('0123456789') for _ in range(12)); body = rng.choice(['750', '750', '75', '690', '841', '400', '3']) + body[:12 - len(rng.choice(['750']))] if False else '750' + body[3:]; return body + str(chk(body))
    if fmt == 'EAN_8': body = ''.join(rng.choice('0123456789') for _ in range(7)); return body + str(chk(body))
    if fmt == 'UPC_A': body = '0' + ''.join(rng.choice('0123456789') for _ in range(10)); body = rng.choice('0123') + body[1:]; return body + str(chk(body))

def ean13_modules_for_upce(rng):
    # UPC-E: 6 dígitos con sistema 0/1 y verificador válido tras expandir (tipo 'f' 5–9: ns+a b c d e 0000 f)
    while True:
        ns = rng.choice([0, 1]); a, b, c, d, e = [rng.choice('123456789') for _ in range(5)]; f = rng.choice('56789')
        body = f"{ns}{a}{b}{c}{d}{e}0000{f}"; ck = chk(body); return (f"{a}{b}{c}{d}{e}{f}", ns, ck), f"{body}{ck}"

THEMES = [((240, 236, 225), (255, 255, 255), (30, 30, 30)), ((28, 92, 58), (250, 250, 242), (20, 20, 20)), ((192, 57, 43), (255, 255, 255), (0, 0, 0)), ((255, 216, 74), (255, 251, 230), (17, 17, 17)), ((44, 74, 138), (238, 242, 251), (11, 11, 11))]
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True); rng = random.Random(2024); truth = []
    kinds = ['EAN_13'] * 10 + ['UPC_A'] * 5 + ['EAN_8'] * 5 + ['UPC_E'] * 4
    base = os.path.join(out, '_base'); os.makedirs(base, exist_ok=True); bt = []
    for i, fmt in enumerate(kinds):
        if fmt == 'UPC_E': parts, full = ean13_modules_for_upce(rng); code = parts; expect = full
        else: code = rnd_code(fmt, rng); expect = code
        mw = {'EAN_13': rng.choice([4, 5, 5, 6]), 'UPC_A': rng.choice([4, 5, 6]), 'EAN_8': rng.choice([6, 7, 8]), 'UPC_E': rng.choice([6, 7])}[fmt]
        im = scene(code, fmt, rng, mw, THEMES[i % len(THEMES)]); name = f'bc{i:02d}_{fmt}'; im.save(os.path.join(base, name + '.png')); bt.append({'id': name, 'expect': expect, 'format': fmt, 'mw': mw})
    json.dump(bt, open(os.path.join(base, 'truth.json'), 'w'))
    for i, t in enumerate(bt):
        img = Image.open(os.path.join(base, t['id'] + '.png')).convert('RGB')
        for lvl in ['clean', 'light', 'moderate', 'hard'] + (['small'] if i % 2 == 0 else []):
            r = random.Random(i * 17 + len(lvl)); small = 0.5 if lvl == 'small' else None
            im = D.apply(img, 'light' if lvl == 'small' else lvl, r, 'barcode', small=small)
            fn = f"{t['id']}__{lvl}." + ('png' if lvl == 'clean' else 'jpg'); im.save(os.path.join(out, fn)); truth.append({**t, 'file': fn, 'level': lvl, 'positive': True})
    # ---- Negativos ----
    def save_neg(im, name, kind): im.save(os.path.join(out, name)); truth.append({'id': name, 'file': name, 'level': 'neg', 'positive': False, 'kind': kind})
    r = random.Random(99); W, H = 1200, 1600
    labdir = sys.argv[2] if len(sys.argv) > 2 else None
    if labdir and os.path.exists(labdir):
        fs = sorted(f for f in os.listdir(labdir) if f.endswith('.png'))
        for k, f in enumerate(fs[:16]): save_neg(D.apply(Image.open(os.path.join(labdir, f)).convert('RGB'), ['clean', 'light', 'moderate', 'hard'][k % 4], random.Random(k), 'x'), f'neg_label{k:02d}.jpg', 'etiqueta')
    for k in range(6):  # rayas verticales aleatorias (el negativo más difícil)
        a = np.zeros((H, W), np.uint8) + 255; x = 100
        while x < W - 100:
            w = r.choice([2, 3, 4, 6, 9]); a[200:1400, x:x + w] = 0 if r.random() < .5 else 255; x += w + r.choice([2, 3, 5, 8])
        save_neg(D.apply(Image.fromarray(a).convert('RGB'), 'light', r, 'x'), f'neg_stripes{k}.jpg', 'rayas')
    for k in range(4):  # rayas con ritmo regular (tela, persianas)
        yy, xx = np.mgrid[0:H, 0:W]; a = (127 + 120 * np.sign(np.sin(xx / r.uniform(3, 9)))).astype(np.uint8); save_neg(Image.fromarray(a).convert('RGB').filter(ImageFilter.GaussianBlur(1)), f'neg_regular{k}.jpg', 'rayas regulares')
    for k in range(6):  # ruido / texturas / degradados
        a = np.random.default_rng(k).integers(0, 255, (H, W, 3), dtype=np.uint8); im = Image.fromarray(a).filter(ImageFilter.GaussianBlur(r.choice([0, 1, 3]))); save_neg(im, f'neg_noise{k}.jpg', 'ruido')
    for k in range(4):  # "comida": manchas de colores
        im = Image.new('RGB', (W, H), (200, 170, 120)); d = ImageDraw.Draw(im)
        for _ in range(60): x, y, s = r.randint(0, W), r.randint(0, H), r.randint(30, 200); d.ellipse([x, y, x + s, y + s], fill=(r.randint(60, 255), r.randint(40, 200), r.randint(0, 120)))
        save_neg(im.filter(ImageFilter.GaussianBlur(2)), f'neg_food{k}.jpg', 'comida')
    for k in range(4):  # texto y cuadrículas
        im = Image.new('RGB', (W, H), (255, 255, 255)); d = ImageDraw.Draw(im)
        for y in range(40, H - 40, 46): d.text((60, y), ''.join(r.choice('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ') for _ in range(60)), fill=(0, 0, 0), font=font(32))
        if k % 2: [d.line([(x, 0), (x, H)], fill=(0, 0, 0), width=2) for x in range(0, W, 24)]
        save_neg(im, f'neg_text{k}.jpg', 'texto')
    for k in range(4):  # códigos casi válidos: dígito verificador mal (debe rechazarse)
        code = rnd_code('EAN_13', r); bad = code[:-1] + str((int(code[-1]) + 1 + k) % 10)
        if bad[-1] == code[-1]: bad = code[:-1] + str((int(code[-1]) + 2) % 10)
        save_neg(D.apply(scene(bad, 'EAN_13', r, 5, THEMES[k]), 'light', r, 'x'), f'neg_badcheck{k}.jpg', 'verificador inválido')
    json.dump(truth, open(os.path.join(out, 'truth.json'), 'w'), indent=1); print(sum(t['positive'] for t in truth), 'positivas', sum(not t['positive'] for t in truth), 'negativas')
