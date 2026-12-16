// Plus/minus ajustado por formação (RAPM) com a nota do box score como ponto de partida.
//
// Cada trecho de formação diz quanto o time da casa fez de saldo (por 48 minutos) com aqueles
// 10 jogadores. O modelo: saldo = mando + média das notas dos 5 da casa − média das notas dos
// 5 de fora. A regressão ridge acha as notas que melhor explicam os trechos, puxadas para a
// nota do box score (prior) com força `lambda`: jogador com poucos minutos fica perto do box
// score; com muitos, o que os trechos mostram (defesa, encaixe) pesa mais. Peso de cada trecho
// = fração de jogo que ele durou. Resolvido por gradiente conjugado (cada linha tem 10 jogadores).

// trechos: [{ casa: [ids], fora: [ids], seg, pc, pf, peso? }]; prior: (atleta) => nota
export function ajustarRapm(trechos, prior, { lambda = 2, mando = 2.5, iteracoes = 60 } = {}) {
  const idx = new Map();
  const ids = [];
  const col = (a) => {
    let i = idx.get(a);
    if (i === undefined) { i = ids.length; idx.set(a, i); ids.push(a); }
    return i;
  };
  const linhas = [];
  for (const t of trechos) {
    if (!t.seg || t.seg <= 0) continue;
    const w = (t.seg / 2880) * (t.peso ?? 1);
    const y = ((t.pc - t.pf) / t.seg) * 2880 - mando;
    linhas.push({ c: t.casa.map(col), f: t.fora.map(col), w, y });
  }
  const n = ids.length;
  const b0 = Float64Array.from(ids, (a) => prior(a));
  // resíduo em relação ao prior: y' = y − x·b0
  for (const l of linhas) {
    let xb = 0;
    for (const i of l.c) xb += b0[i] / 5;
    for (const i of l.f) xb -= b0[i] / 5;
    l.r = l.y - xb;
  }
  // (XᵀWX + λI) δ = XᵀW r
  const mult = (v, out) => {
    out.fill(0);
    for (const l of linhas) {
      let xv = 0;
      for (const i of l.c) xv += v[i];
      for (const i of l.f) xv -= v[i];
      xv = (xv / 5) * l.w;
      for (const i of l.c) out[i] += xv / 5;
      for (const i of l.f) out[i] -= xv / 5;
    }
    for (let i = 0; i < n; i++) out[i] += lambda * v[i];
  };
  const b = new Float64Array(n);
  for (const l of linhas) {
    for (const i of l.c) b[i] += (l.w * l.r) / 5;
    for (const i of l.f) b[i] -= (l.w * l.r) / 5;
  }
  const x = new Float64Array(n), r = Float64Array.from(b), p = Float64Array.from(b), ap = new Float64Array(n);
  let rr = r.reduce((s, v) => s + v * v, 0);
  for (let k = 0; k < iteracoes && rr > 1e-10; k++) {
    mult(p, ap);
    let pap = 0;
    for (let i = 0; i < n; i++) pap += p[i] * ap[i];
    const a = rr / pap;
    for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * ap[i]; }
    const rr2 = r.reduce((s, v) => s + v * v, 0);
    const beta = rr2 / rr;
    for (let i = 0; i < n; i++) p[i] = r[i] + beta * p[i];
    rr = rr2;
  }
  const out = {};
  for (let i = 0; i < n; i++) out[ids[i]] = b0[i] + x[i];
  return out;
}
