// Série melhor de N jogada jogo a jogo, com a regra do torneio:
//   - mapa: o primeiro vem da organização (ou sorteado do pool); depois quem perdeu escolhe o
//     mapa que mais o favorece entre os que ainda não saíram ('perdedor'), ou o próximo da
//     ordem fixa ('ordem'), ou sorteio no pool ('sorteio');
//   - civilização: a do draft quando é conhecida; senão sorteada das preferências do jogador
//     naquele tipo de mapa, sem repetir civ dentro da série (`semRepetir`).
//
// jogador: { id, forca, mapas, afinidade, prefs: { [tipo]: { civ: freq } } }
// serie: { bestof, pool: [nomeMapa], regra, mapasFixos: [nome], jogos: [{ mapa, civA, civB, vence: 'a'|'b'|null }] }
// ctx: { mapas: { nome: pesos }, civs: { tipo: { civ: logit } } }
import { chancePartida, tipoDoMapa } from './modelo.mjs';

function sortearCiv(j, tipo, usadas, rnd) {
  const prefs = j.prefs?.[tipo] ?? j.prefs?.aberto ?? null;
  if (!prefs) return null;
  let total = 0;
  for (const [c, f] of Object.entries(prefs)) if (!usadas.has(c)) total += f;
  if (total <= 0) return null;
  let r = rnd() * total;
  for (const [c, f] of Object.entries(prefs)) {
    if (usadas.has(c)) continue;
    r -= f;
    if (r <= 0) return c;
  }
  return null;
}

// Chance de A num jogo antes de saber as civs: média sobre as preferências (aproximada pela
// civ mais provável de cada lado ponderada; aqui, sem civ, só força e mapa).
function chanceSemCiv(A, B, pesos) {
  return chancePartida(A, B, { mapa: pesos });
}

export function simularSerie(A, B, serie, ctx, rnd, { rastro = false } = {}) {
  const alvo = Math.floor(serie.bestof / 2) + 1;
  let va = 0, vb = 0;
  const usadosMapas = new Set(), civsA = new Set(), civsB = new Set();
  const jogos = [];
  const pool = serie.pool?.length ? serie.pool : null;
  let perdedorUltimo = null;
  for (let g = 0; va < alvo && vb < alvo; g++) {
    const real = serie.jogos?.[g];
    let mapa = real?.mapa ?? serie.mapasFixos?.[g] ?? null;
    if (!mapa && pool) {
      const livres = pool.filter((m) => !usadosMapas.has(m));
      const opcoes = livres.length ? livres : pool;
      if (g > 0 && serie.regra === 'perdedor' && perdedorUltimo) {
        // quem perdeu escolhe o mapa em que tem a maior chance
        let melhor = opcoes[0], v = -1;
        for (const m of opcoes) {
          const p = chanceSemCiv(A, B, ctx.mapas?.[m]);
          const q = perdedorUltimo === 'a' ? p : 1 - p;
          if (q > v) { v = q; melhor = m; }
        }
        mapa = melhor;
      } else if (serie.regra === 'ordem') {
        mapa = opcoes[0];
      } else {
        mapa = opcoes[Math.floor(rnd() * opcoes.length)];
      }
    }
    if (mapa) usadosMapas.add(mapa);
    const pesos = mapa ? ctx.mapas?.[mapa] ?? null : null;
    const tipo = tipoDoMapa(pesos);
    const civA = real?.civA ?? sortearCiv(A, tipo, serie.semRepetir ? civsA : new Set(), rnd);
    const civB = real?.civB ?? sortearCiv(B, tipo, serie.semRepetir ? civsB : new Set(), rnd);
    if (civA) civsA.add(civA);
    if (civB) civsB.add(civB);
    let vence = real?.vence ?? null;
    let p = null;
    if (!vence) {
      p = chancePartida(A, B, { mapa: pesos, civA, civB, civs: ctx.civs });
      vence = rnd() < p ? 'a' : 'b';
    }
    if (vence === 'a') { va++; perdedorUltimo = 'b'; } else { vb++; perdedorUltimo = 'a'; }
    if (rastro) jogos.push({ mapa, civA, civB, vence, p, real: Boolean(real?.vence) });
  }
  return { vencedor: va > vb ? 'a' : 'b', placar: [va, vb], jogos };
}

// Chance de A vencer a série por Monte Carlo (para a tela do confronto), com placar parcial.
export function chanceSerie(A, B, serie, ctx, rnd, n = 4000) {
  let a = 0;
  const placares = {};
  for (let i = 0; i < n; i++) {
    const r = simularSerie(A, B, serie, ctx, rnd);
    if (r.vencedor === 'a') a++;
    const k = r.placar.join('-');
    placares[k] = (placares[k] ?? 0) + 1;
  }
  for (const k of Object.keys(placares)) placares[k] /= n;
  return { a: a / n, placares };
}
