#!/usr/bin/env python3
"""Genera supabase/functions/send-reminders/deploy/index.ts: UN solo archivo que empaqueta index.ts + core.ts + webpush.ts
y el código del cliente (js/notify.js y sus dependencias) con `bun build`, para pegarlo en el editor del dashboard de Supabase.
Uso: python3 tools/build_send_reminders.py   (o --check: sale con 1 si deploy/index.ts no está al día)."""
import sys, subprocess, pathlib, tempfile, shutil, os
root = pathlib.Path(__file__).resolve().parent.parent
fn = root / 'supabase/functions/send-reminders'
bun = shutil.which('bun') or os.path.expanduser('~/.bun/bin/bun')
def build():
    with tempfile.TemporaryDirectory() as t:
        out = pathlib.Path(t) / 'index.js'
        subprocess.run([bun, 'build', str(fn / 'index.ts'), '--target=browser', '--format=esm', '--external', 'npm:*', '--outfile', str(out)], check=True, cwd=root, capture_output=True)
        body = out.read_text()
    head = "// GENERADO por tools/build_send_reminders.py (index.ts + core.ts + webpush.ts + js/notify.js y dependencias). No editar a mano.\n// @ts-nocheck\n"
    return head + body
target = fn / 'deploy/index.ts'
text = build()
if '--check' in sys.argv:
    sys.exit(0 if target.exists() and target.read_text() == text else 1)
target.parent.mkdir(exist_ok=True); target.write_text(text); print('escrito', target, len(text), 'bytes')
