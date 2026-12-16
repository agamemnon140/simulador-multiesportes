// Pontos da UEFA de uma temporada, pelas regras em vigor de 2024-25 a 2026-27:
//   jogo: vitória 2, empate 1 (prorrogação conta, pênaltis não); nas fases prévias, metade
//   fase de liga: participação na Champions 6; colocação: Champions e Europa League 0,25 por
//     posição do 24º (0,25) ao 1º (6); Conference 0,125 por posição do 24º ao 9º (2) e 0,25 do
//     8º ao 1º (4)
//   mata-mata: cada rodada disputada a partir das oitavas (oitavas, quartas, semi, final):
//     Champions 1,5, Europa League 1, Conference 0,5
// Coeficiente do país na temporada = soma dos pontos dos clubes dele / número de clubes que
// disputaram alguma das três (fases prévias incluídas). Os dois países mais altos ganham uma
// vaga extra na Champions da temporada seguinte (European Performance Spots).
export const BONUS_RODADA = { champions: 1.5, europa: 1, conference: 0.5 };
export const RODADAS_MM = ['round-of-16', 'quarterfinals', 'semifinals', 'final'];

export function bonusDaFase(comp, pos) {
  if (comp === 'champions') return 6 + (pos <= 24 ? 0.25 * (25 - pos) : 0);
  if (comp === 'europa') return pos <= 24 ? 0.25 * (25 - pos) : 0;
  if (pos <= 8) return 2 + 0.25 * (9 - pos);
  return pos <= 24 ? 0.125 * (25 - pos) : 0;
}

export const pontosDoJogo = (gc, gf, previa = false) => {
  const [c, f] = gc > gf ? [2, 0] : gc < gf ? [0, 2] : [1, 1];
  return previa ? [c / 2, f / 2] : [c, f];
};

// Pontos já conquistados (jogos reais) de cada clube em uma temporada, por competição.
// ordemDaFase: (comp) => lista de clubes na ordem final da fase de liga, ou null se ela não
// acabou (aí o bônus de colocação não entra).
export function pontosReais(jogos, temporada, ordemDaFase = () => null) {
  const pts = {}; // clube -> { comp -> pontos }
  const soma = (c, comp, v) => { const x = (pts[c] ??= {}); x[comp] = (x[comp] ?? 0) + v; };
  const rodadas = {};
  for (const j of jogos) {
    if (j.temporada !== temporada || j.gc === null) continue;
    const previa = /-q$/.test(j.comp);
    if (!previa && !BONUS_RODADA[j.comp]) continue;
    const comp = previa ? j.comp.replace(/-q$/, '') : j.comp;
    const [a, b] = pontosDoJogo(j.gc, j.gf, previa);
    soma(j.casa, previa ? 'previas' : comp, a); soma(j.fora, previa ? 'previas' : comp, b);
    if (!previa && RODADAS_MM.includes(j.fase)) for (const c of [j.casa, j.fora]) (rodadas[`${comp}|${c}`] ??= new Set()).add(j.fase);
  }
  for (const [k, s] of Object.entries(rodadas)) { const [comp, c] = k.split('|'); soma(c, comp, s.size * BONUS_RODADA[comp]); }
  for (const comp of Object.keys(BONUS_RODADA)) {
    const fase = jogos.filter((j) => j.temporada === temporada && j.comp === comp && j.fase === 'league-phase');
    const clubes = new Set(fase.flatMap((j) => [j.casa, j.fora]));
    const ordem = ordemDaFase(comp);
    for (const c of clubes) {
      if (ordem) soma(c, comp, bonusDaFase(comp, ordem.indexOf(c) + 1));
      else if (comp === 'champions') soma(c, comp, 6);
    }
  }
  return pts;
}

// Clubes de cada país que disputaram alguma copa da UEFA na temporada (fases prévias incluídas).
export function clubesPorPais(jogos, temporada, paisDe) {
  const out = {};
  for (const j of jogos) {
    if (j.temporada !== temporada || !(BONUS_RODADA[j.comp] || /-q$/.test(j.comp))) continue;
    for (const c of [j.casa, j.fora]) { const p = paisDe(c); if (p) (out[p] ??= new Set()).add(c); }
  }
  return out;
}

// Ranking da FIFA para o Mundial de Clubes de 2029 (só a Champions, de 2024-25 a 2027-28):
// vitória 3, empate 1 e 3 por fase alcançada (playoff, oitavas, quartas, semi, final). Quem vai
// direto às oitavas leva 12, o mesmo que o caminho completo pelo playoff (3 + duas vitórias + 3).
export const FIFA = { direto: 12, fase: 3 };
export const pontosFifa = (gc, gf) => (gc > gf ? [3, 0] : gc < gf ? [0, 3] : [1, 1]);

// Pontos reais de uma temporada da Champions nesse ranking. ordemDaFase: clubes na ordem final
// da fase de liga, ou null se ela não acabou.
export function pontosFifaReais(jogos, temporada, ordemDaFase = null, ate = null) {
  const pts = {};
  const soma = (c, v) => { pts[c] = (pts[c] ?? 0) + v; };
  const cl = jogos.filter((j) => j.temporada === temporada && j.comp === 'champions' && j.gc !== null && (!ate || j.data < ate));
  for (const j of cl) { const [a, b] = pontosFifa(j.gc, j.gf); soma(j.casa, a); soma(j.fora, b); }
  const diretos = new Set(ordemDaFase ? ordemDaFase.slice(0, 8) : []);
  if (ordemDaFase) ordemDaFase.forEach((c, i) => soma(c, i < 8 ? FIFA.direto : i < 24 ? FIFA.fase : 0));
  const fases = {};
  for (const j of cl) if (RODADAS_MM.includes(j.fase)) for (const c of [j.casa, j.fora]) (fases[c] ??= new Set()).add(j.fase);
  for (const [c, s] of Object.entries(fases)) for (const f of s) if (f !== 'round-of-16' || !diretos.has(c)) soma(c, FIFA.fase);
  return pts;
}
