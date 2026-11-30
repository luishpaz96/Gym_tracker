// Re-puntúa lecturas OCR guardadas (JSON de eval-labels) con el parser actual, sin repetir el OCR.
// Uso: node tests/scanner/rescore.mjs <eval.json> <truth.json> [nivel,nivel]
import fs from 'node:fs';
import { parseLabel } from '../../js/scan/label-parser.js';
import { scoreRows } from './score.mjs';
const d = JSON.parse(fs.readFileSync(process.argv[2])); const tr = Object.fromEntries(JSON.parse(fs.readFileSync(process.argv[3])).map((t) => [t.file, t]));
const lv = process.argv[4]?.split(',');
const rows = d.rows.filter((r) => !lv || lv.includes(r.level)).map((r) => ({ t: tr[r.file], res: parseLabel(r.text) }));
const s = scoreRows(rows); console.log(s.md); if (process.env.V) console.log(s.details.join('\n'));
