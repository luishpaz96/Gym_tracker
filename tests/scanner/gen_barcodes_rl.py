#!/usr/bin/env python3
"""Set sintético "tipo foto real" de códigos de barras: poca resolución (240x240 a 640x480), 1.6–3 px por módulo, fondos oscuros,
envase curvo (compresión no lineal en x), brillo de plástico sobre las barras, desenfoque y ruido. Uso: python3 gen_barcodes_rl.py <dir_salida> [n]"""
import sys, os, json, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
import gen_barcodes as G
import distort as D

def rl(code, fmt, rng, mp, W, H, dark, curve, glare, blur, noise_s):
    mods = G.enc13(code) if fmt == 'EAN_13' else G.enc8(code) if fmt == 'EAN_8' else G.enc13('0' + code) if fmt == 'UPC_A' else G.encE(*code)
    hi = 8; bar = G.render_bars(mods, hi, 240, quiet=rng.choice([4, 6, 9])).convert('L')   # alto = 240 hi-res
    bar = bar.crop((0, 0, bar.width, 240))
    tw = int(bar.width / hi * mp); th = int(tw * rng.uniform(0.45, 0.8))
    bar = bar.resize((max(tw, 20), max(th, 20)), Image.BILINEAR)
    bg = (rng.randint(8, 40),) * 3 if dark else (rng.randint(200, 250),) * 3
    im = Image.new('RGB', (W, H), bg)
    if dark:  # etiqueta blanca sobre fondo negro
        pad = int(mp * 6); d = ImageDraw.Draw(im); px, py = rng.randint(2, max(3, W - bar.width - 2 * pad)), rng.randint(2, max(3, H - bar.height - 2 * pad))
        d.rectangle([px, py, px + bar.width + 2 * pad, py + bar.height + 2 * pad], fill=(240, 240, 235)); ox, oy = px + pad, py + pad
    else: ox, oy = rng.randint(0, max(1, W - bar.width)), rng.randint(0, max(1, H - bar.height))
    im.paste(bar.convert('RGB'), (ox, oy)); a = np.asarray(im).astype(np.float32); h, w = a.shape[:2]
    if curve:  # compresión no lineal en x hacia los bordes del código (envase cilíndrico)
        xx = np.arange(w, dtype=np.float32); cx = ox + bar.width / 2; half = bar.width / 2
        t = np.clip((xx - cx) / half, -1.2, 1.2); src = cx + half * np.sin(t * (np.pi / 2) * curve) / np.sin((np.pi / 2) * curve)
        src = np.where(np.abs(t) <= 1.2, src, xx); xi = np.clip(src, 0, w - 1.001); x0 = xi.astype(int); f = xi - x0
        a = a[:, x0] * (1 - f)[None, :, None] + a[:, np.minimum(x0 + 1, w - 1)] * f[None, :, None]
    if glare:  # franja brillante diagonal sobre las barras
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); c = ox + rng.uniform(0.2, 0.8) * bar.width; ang = rng.uniform(-0.6, 0.6)
        d = np.abs((xx - c) - ang * (yy - oy)); g = np.exp(-(d / (glare * mp * 4)) ** 2) * (yy < oy + bar.height * rng.uniform(0.35, 0.6))   # reflejo parcial: solo la parte alta de las barras
        a = a + g[..., None] * 150
    img = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    if blur: img = img.filter(ImageFilter.GaussianBlur(blur))
    if noise_s: n = np.random.default_rng(rng.randrange(1 << 30)).normal(0, noise_s, (H, W, 1)); img = Image.fromarray((np.asarray(img) + n).clip(0, 255).astype(np.uint8))
    return D.jpeg(img, rng.choice([55, 70, 85]))

if __name__ == '__main__':
    out = sys.argv[1]; n = int(sys.argv[2] if len(sys.argv) > 2 else 60); os.makedirs(out, exist_ok=True); rng = random.Random(777); truth = []
    fmts = ['EAN_13'] * 5 + ['UPC_A'] * 3 + ['EAN_8'] * 2 + ['UPC_E']
    for i in range(n):
        fmt = fmts[i % len(fmts)]
        if fmt == 'UPC_E': parts, full = G.ean13_modules_for_upce(rng); code, expect = parts, full
        else: code = G.rnd_code(fmt, rng); expect = code
        W, H = rng.choice([(240, 240), (320, 240), (480, 360), (640, 480), (640, 480)])
        modules = {'EAN_13': 95, 'UPC_A': 95, 'EAN_8': 67, 'UPC_E': 51}[fmt] + 20
        mp = min(rng.uniform(1.7, 3.2), W * 0.92 / modules) if rng.random() < 0.7 else min(rng.uniform(1.4, 2.0), W * 0.92 / modules)
        dark = rng.random() < 0.4; curve = rng.choice([0, 0, 0.5, 0.9]); glare = rng.choice([0, 0, 1.0, 2.0]); blur = rng.choice([0, 0.4, 0.7, 1.0]); noise_s = rng.choice([0, 3, 6])
        im = rl(code, fmt, rng, mp, W, H, dark, curve, glare, blur, noise_s); fn = f'rl{i:03d}_{fmt}.jpg'; im.save(os.path.join(out, fn))
        truth.append({'id': fn, 'file': fn, 'expect': expect, 'format': fmt, 'level': 'rl', 'positive': True, 'mp': round(mp, 2), 'size': f'{W}x{H}', 'dark': dark, 'curve': curve, 'glare': glare, 'blur': blur})
    json.dump(truth, open(os.path.join(out, 'truth.json'), 'w'), indent=1); print(len(truth), 'imágenes tipo foto')
