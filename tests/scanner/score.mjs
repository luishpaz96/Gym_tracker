// Puntaje por campo del OCR de etiquetas. rows: [{t(verdad con level/file/primary…), res(parse)}]
export const FIELDS = ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'serving_g'];
const close = (a, e, k) => a != null && Math.abs(a - e) <= (k === 'kcal' ? Math.max(3, e * 0.03) : Math.max(0.15, e * 0.03));
export function scoreRows(rows) {
  const levels = []; const stats = {}; const details = []; const flaggedDetails = [];
  for (const { t, res } of rows) {
    if (!levels.includes(t.level)) levels.push(t.level);
    const prim = Object.keys(res[t.primary]).length ? t.primary : t.primary === 'per100' ? 'serving' : 'per100';
    for (const f of FIELDS) {
      let got, exp, flagged;
      if (f === 'serving_g') { got = res.serving_g; exp = t.serving_g; flagged = res.doubtful.includes('serving_g'); }
      else { exp = t[t.primary][f]; got = prim === t.primary ? res[t.primary][f] : null; flagged = res.doubtful.includes(f) || got == null; }
      const S = ((stats[t.level] ||= {})[f] ||= { n: 0, ok: 0, flagged_wrong: 0, silent_wrong: 0 });
      if (exp == null) continue;
      S.n++;
      if (close(got, exp, f)) S.ok++; else if (flagged) S.flagged_wrong++; else { S.silent_wrong++; details.push(`${t.file} ${f}: got ${got} exp ${exp}`); }
    }
  }
  const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '-');
  let md = `| Nivel | n | ${FIELDS.join(' | ')} | errores marcados | errores silenciosos |\n|---|---|${FIELDS.map(() => '---').join('|')}|---|---|\n`;
  for (const l of levels) { const s = stats[l]; md += `| ${l} | ${s.kcal.n} | ${FIELDS.map((f) => `${pct(s[f].ok, s[f].n)} %`).join(' | ')} | ${FIELDS.reduce((a, f) => a + s[f].flagged_wrong, 0)} | ${FIELDS.reduce((a, f) => a + s[f].silent_wrong, 0)} |\n`; }
  return { md, stats, details, flaggedDetails };
}
