// Força das civilizações por tipo de mapa e afinidade de cada jogador com cada civ.
//
// Partidas: [{ tipo, civA, civB, dif, y, patch }], dif = ratingA − ratingB (a ladder já mede a
// força dos dois; a civ explica o que sobra), y = 1 se A venceu.
//
// Regressão logística com penalidade (ridge) puxando cada civ para um valor de referência: no
// patch atual, a referência é a força medida nos patches anteriores; nos anteriores, zero.
// Assim uma civ que levou nerf cai logo, mas com poucos jogos não sai do lugar.
import { LN10_400, sigmoide } from './modelo.mjs';

function ajustar(partidas, referencia, lambda, iter = 60) {
  const civs = new Set();
  for (const p of partidas) { civs.add(p.civA); civs.add(p.civB); }
  const v = {};
  for (const c of civs) v[c] = referencia?.[c] ?? 0;
  for (let it = 0; it < iter; it++) {
    const g = {}, h = {};
    for (const c of civs) { g[c] = -lambda * (v[c] - (referencia?.[c] ?? 0)); h[c] = lambda; }
    for (const p of partidas) {
      if (p.civA === p.civB) continue;
      const q = sigmoide(LN10_400 * p.dif + v[p.civA] - v[p.civB]);
      const r = p.y - q, w = q * (1 - q);
      g[p.civA] += r; h[p.civA] += w;
      g[p.civB] -= r; h[p.civB] += w;
    }
    // Passo de Newton diagonal; a média fica em zero (só diferenças importam).
    let soma = 0, n = 0;
    for (const c of civs) { v[c] += g[c] / h[c]; soma += v[c]; n++; }
    if (!referencia) for (const c of civs) v[c] -= soma / n;
  }
  return v;
}

// Devolve { [tipo]: { [civ]: logit } }, com `patch` = o patch tratado como atual.
export function forcaDasCivs(partidas, { lambdaBase = 200, lambdaPatch = 400, patchAtual = null } = {}) {
  const patches = [...new Set(partidas.map((p) => Number(p.patch)).filter(Boolean))].sort((a, b) => a - b);
  const atual = patchAtual ?? patches.at(-1);
  const porTipo = {};
  for (const p of partidas) (porTipo[p.tipo] ??= []).push(p);
  const out = { patch: atual };
  for (const [tipo, lista] of Object.entries(porTipo)) {
    const antes = lista.filter((p) => Number(p.patch) !== atual);
    const agora = lista.filter((p) => Number(p.patch) === atual);
    const base = antes.length ? ajustar(antes, null, lambdaBase) : null;
    out[tipo] = agora.length ? ajustar(agora, base, lambdaPatch) : base ?? {};
    if (base) for (const c of Object.keys(base)) out[tipo][c] ??= base[c];
  }
  return out;
}

// Afinidade jogador × civ: um passo de Newton a partir de zero sobre o resíduo das partidas do
// jogador com a civ, com penalidade lambda (≈ jogos de "encolhimento"; 1 jogo pesa ~0,25).
// partidas: [{ jogador, civ, p, y }], p = chance prevista sem afinidade.
export function afinidades(partidas, { lambda = 15 } = {}) {
  const acc = {};
  for (const x of partidas) {
    const k = `${x.jogador}|${x.civ}`;
    const a = (acc[k] ??= { r: 0, w: 0, n: 0 });
    a.r += x.y - x.p; a.w += x.p * (1 - x.p); a.n++;
  }
  const out = {};
  for (const [k, a] of Object.entries(acc)) {
    const [jog, civ] = k.split('|');
    (out[jog] ??= {})[civ] = a.r / (a.w + lambda);
  }
  return out;
}

// Frequência com que cada jogador escolhe cada civ por tipo de mapa (para sortear o draft
// quando ele ainda não saiu), encolhida para a frequência geral do tipo.
export function preferencias(escolhas, { peso = 10 } = {}) {
  const geral = {}, porJog = {};
  for (const { jogador, tipo, civ } of escolhas) {
    const g = (geral[tipo] ??= {}); g[civ] = (g[civ] ?? 0) + 1;
    const j = ((porJog[jogador] ??= {})[tipo] ??= {}); j[civ] = (j[civ] ?? 0) + 1;
  }
  const norm = (o) => { const s = Object.values(o).reduce((a, b) => a + b, 0); return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / s])); };
  const geralN = Object.fromEntries(Object.entries(geral).map(([t, o]) => [t, norm(o)]));
  const out = {};
  for (const [jog, tipos] of Object.entries(porJog)) {
    out[jog] = {};
    for (const [tipo, cont] of Object.entries(tipos)) {
      const n = Object.values(cont).reduce((a, b) => a + b, 0);
      const mist = {};
      for (const [c, f] of Object.entries(geralN[tipo] ?? {})) mist[c] = (peso * f) / (n + peso);
      for (const [c, k] of Object.entries(cont)) mist[c] = (mist[c] ?? 0) + k / (n + peso);
      out[jog][tipo] = mist;
    }
  }
  return { geral: geralN, jogadores: out };
}
