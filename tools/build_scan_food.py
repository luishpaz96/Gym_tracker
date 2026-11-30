#!/usr/bin/env python3
"""Genera supabase/functions/scan-food/deploy/index.ts: core.ts + index.ts en UN solo archivo para pegarlo en el editor del
dashboard de Supabase. Uso: python3 tools/build_scan_food.py  (o --check para verificar que está al día)."""
import sys, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent / 'supabase/functions/scan-food'
MARK = '// ===== index.ts (punto de entrada) ====='
def build():
    core = (root / 'core.ts').read_text()
    idx = (root / 'index.ts').read_text()
    body = re.sub(r"^import .*core\.ts';\n", '', idx, flags=re.M)
    body = re.sub(r"^// @ts-nocheck\n", '', body, flags=re.M)
    body = re.sub(r"^import \{ createClient \}.*\n", '', body, flags=re.M)
    head = "// GENERADO por tools/build_scan_food.py (core.ts + index.ts). No editar a mano: edita las fuentes y vuelve a generar.\n// @ts-nocheck\nimport { createClient } from 'npm:@supabase/supabase-js@2';\n"
    return head + core.rstrip('\n') + '\n\n' + MARK + '\n' + body.lstrip('\n')
out = root / 'deploy/index.ts'
text = build()
if '--check' in sys.argv:
    sys.exit(0 if out.exists() and out.read_text() == text else 1)
out.parent.mkdir(exist_ok=True); out.write_text(text); print('escrito', out, len(text), 'bytes')
