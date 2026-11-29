#!/usr/bin/env python3
"""Regenera la lista de precaché y la versión de sw.js a partir de los archivos reales.
Uso (desde la raíz del repo):  python3 tools/build_sw_manifest.py
La versión es un hash del contenido: si cambia cualquier archivo, el service worker cambia y los teléfonos se actualizan."""
import hashlib, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
files = ['index.html', 'manifest.webmanifest']
files += sorted(str(p.relative_to(root)) for p in (root / 'css').rglob('*') if p.is_file())
files += sorted(str(p.relative_to(root)) for p in (root / 'icons').rglob('*') if p.is_file())
files += sorted(str(p.relative_to(root)) for p in (root / 'js').rglob('*.js'))
files += sorted(str(p.relative_to(root)) for p in (root / 'data').glob('*.json'))
files = [f for f in files if (root / f).is_file()]
h = hashlib.sha1()
for f in files:
    h.update(f.encode()); h.update((root / f).read_bytes())
version = 'gt-' + h.hexdigest()[:10]
listing = ',\n'.join("  '%s'" % f for f in ['./'] + files)
block = "/*MANIFEST*/\nconst PRECACHE = [\n%s,\n];\n/*END MANIFEST*/" % listing
sw = root / 'sw.js'
t = sw.read_text()
t = re.sub(r"/\*MANIFEST\*/.*?/\*END MANIFEST\*/", lambda m: block, t, flags=re.S)
t = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%s';" % version, t, count=1)
sw.write_text(t)
print(version, len(files), 'archivos')
