#!/usr/bin/env python3
"""Distorsiona imágenes base (PIL + numpy, con semilla): rotación, perspectiva, desenfoque, JPEG, poco contraste, luz desigual, curvatura.
Uso: python3 distort.py <dir_base> <dir_salida> [--kind label|barcode]"""
import sys, os, json, io, random
import numpy as np
from PIL import Image, ImageFilter

def bilinear(a, xs, ys, fill):
    h, w = a.shape[:2]
    x0 = np.floor(xs).astype(int); y0 = np.floor(ys).astype(int); fx = xs - x0; fy = ys - y0
    m = (x0 >= 0) & (y0 >= 0) & (x0 < w - 1) & (y0 < h - 1)
    x0c = np.clip(x0, 0, w - 2); y0c = np.clip(y0, 0, h - 2)
    def g(yy, xx): return a[yy, xx].astype(np.float32)
    if a.ndim == 3: fx = fx[..., None]; fy = fy[..., None]
    v = g(y0c, x0c) * (1 - fx) * (1 - fy) + g(y0c, x0c + 1) * fx * (1 - fy) + g(y0c + 1, x0c) * (1 - fx) * fy + g(y0c + 1, x0c + 1) * fx * fy
    mm = m if a.ndim == 2 else m[..., None]
    return np.where(mm, v, fill)

def corner_color(img): return np.array(img.convert('RGB').getpixel((2, 2)), dtype=np.float32)

def curve(img, amp):
    a = np.asarray(img.convert('RGB')); h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ys = yy + amp * np.sin(np.pi * xx / w) - amp / 2   # arqueo suave de las líneas
    xs = xx + 0.5 * amp * np.sin(np.pi * yy / h)
    return Image.fromarray(bilinear(a, xs, ys, corner_color(img)).clip(0, 255).astype(np.uint8))

def perspective(img, k, rng):
    w, h = img.size; d = k * w
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    dst = [(rng.uniform(0, d), rng.uniform(0, d)), (w - rng.uniform(0, d), rng.uniform(0, d * 0.5)), (w - rng.uniform(0, d * 0.6), h - rng.uniform(0, d)), (rng.uniform(0, d * 0.6), h - rng.uniform(0, d * 0.5))]
    A = []; B = []
    for (x, y), (u, v) in zip(dst, src):  # coeficientes: de salida a entrada
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
    c = np.linalg.solve(np.array(A, dtype=np.float64), np.array(B, dtype=np.float64))
    bg = tuple(int(x) for x in corner_color(img))
    return img.transform(img.size, Image.PERSPECTIVE, tuple(c), Image.BICUBIC, fillcolor=bg)

def rotate(img, deg): return img.rotate(deg, resample=Image.BICUBIC, expand=False, fillcolor=tuple(int(x) for x in corner_color(img)))

def low_contrast(img, f):
    a = np.asarray(img.convert('RGB')).astype(np.float32); m = a.mean()
    return Image.fromarray((m + (a - m) * f).clip(0, 255).astype(np.uint8))

def uneven(img, strength, rng):
    a = np.asarray(img.convert('RGB')).astype(np.float32); h, w = a.shape[:2]
    ang = rng.uniform(0, 2 * np.pi); yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    g = (np.cos(ang) * xx / w + np.sin(ang) * yy / h); g = (g - g.min()) / (g.max() - g.min())
    # una zona de brillo (reflejo) y otra sombreada
    cx, cy = rng.uniform(0.2, 0.8) * w, rng.uniform(0.2, 0.8) * h
    glare = np.exp(-(((xx - cx) / (0.25 * w)) ** 2 + ((yy - cy) / (0.2 * h)) ** 2))
    f = 1 - strength * 0.7 * g + strength * 0.35 * glare
    return Image.fromarray((a * f[..., None] + 255 * strength * 0.25 * glare[..., None]).clip(0, 255).astype(np.uint8))

def noise(img, s, rng):
    a = np.asarray(img.convert('RGB')).astype(np.float32); n = np.random.default_rng(rng.randrange(1 << 30)).normal(0, s, a.shape[:2])[..., None]
    return Image.fromarray((a + n).clip(0, 255).astype(np.uint8))

def jpeg(img, q):
    b = io.BytesIO(); img.convert('RGB').save(b, 'JPEG', quality=q); b.seek(0); return Image.open(b).convert('RGB')

LEVELS = {
    'clean': {},
    'light': {'rot': (1.5, 3), 'blur': (0.5, 1.0), 'jpeg': 60},
    'moderate': {'rot': (3, 8), 'persp': 0.04, 'blur': (1.0, 1.5), 'jpeg': 40, 'contrast': 0.6, 'uneven': 0.35, 'curve': 10, 'noise': 4},
    'hard': {'rot': (6, 10), 'persp': 0.07, 'blur': (1.8, 2.2), 'jpeg': 30, 'contrast': 0.45, 'uneven': 0.55, 'curve': 18, 'noise': 7},
}
def apply(img, lvl, rng, kind, small=None):
    p = LEVELS[lvl]
    if small: img = img.resize((int(img.width * small), int(img.height * small)), Image.LANCZOS)
    if 'persp' in p: img = perspective(img, p['persp'], rng)
    if 'curve' in p: img = curve(img, p['curve'] * (img.width / 1200))
    if 'rot' in p: img = rotate(img, rng.choice([-1, 1]) * rng.uniform(*p['rot']))
    if 'contrast' in p: img = low_contrast(img, p['contrast'])
    if 'uneven' in p: img = uneven(img, p['uneven'], rng)
    if 'blur' in p: img = img.filter(ImageFilter.GaussianBlur(rng.uniform(*p['blur']) * (img.width / 1200)))
    if 'noise' in p: img = noise(img, p['noise'], rng)
    if 'jpeg' in p: img = jpeg(img, p['jpeg'])
    return img

if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]; os.makedirs(dst, exist_ok=True)
    truth = json.load(open(os.path.join(src, 'truth.json'))); out = []
    for i, t in enumerate(truth):
        base = Image.open(os.path.join(src, t['id'] + '.png')).convert('RGB')
        for lvl in LEVELS:
            rng = random.Random(hash((t['id'], lvl)) & 0xffff if False else i * 31 + len(lvl) * 7)
            im = apply(base, lvl, rng, 'label')
            name = f"{t['id']}__{lvl}.jpg" if lvl != 'clean' else f"{t['id']}__{lvl}.png"
            im.save(os.path.join(dst, name)) if lvl != 'clean' else im.save(os.path.join(dst, name))
            out.append({**t, 'file': name, 'level': lvl})
    json.dump(out, open(os.path.join(dst, 'truth.json'), 'w'), indent=1); print(len(out), 'imágenes')
