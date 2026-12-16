// O modelo do futebol europeu sobre o motor (engine/futebol/forca.mjs): todos os jogos de
// todas as competições, em ordem de data, num conjunto só de clubes. É assim que a Champions
// liga a Premier à Eredivisie: o mesmo ataque e a mesma defesa valem em qualquer jogo.
// Parâmetros medidos em eval/futebol_backtest.mjs.
import { lerCsv } from '../csv.mjs';
import { novaForca, semear, replay, rhoDe } from './forca.mjs';
import { porId } from './competicoes.mjs';

export const PADRAO = {
  alfa: { atk: 0.05, def: 0.08 }, // os alfas "conservador" do motor do Brasileirão
  par: false,                     // referência absoluta, como no Brasileirão (o par não melhorou aqui)
  pesoCasa: 0.56,                 // fatia dos gols esperados do mandante (o do Brasileirão)
  regressao: 0,                   // fração do ρ que volta à média da liga na virada da temporada
  // ρ de quem aparece pela primeira vez, pela competição em que aparece
  estreia: { liga: 0, segunda: -0.35, uefa: -0.45, copa: -0.6 },
  // degrau de partida de cada país (em 2021, quando o replay começa)
  pais: { ENG: 0.3, ESP: 0.25, ITA: 0.2, GER: 0.2, FRA: 0.1, POR: 0.05, NED: 0, BEL: -0.05, TUR: -0.1, SCO: -0.2, GRE: -0.15 }
};

export function prepararJogos(texto) {
  return lerCsv(texto).map((j) => ({
    ...j, temporada: +j.temporada, neutro: j.neutro === '1',
    gc: j.gc === '' ? null : +j.gc, gf: j.gf === '' ? null : +j.gf,
    pen_casa: j.pen_casa === '' ? null : +j.pen_casa, pen_fora: j.pen_fora === '' ? null : +j.pen_fora
  }));
}

// Gols por jogo de cada competição, medidos nos jogos já disputados (todas as temporadas):
// o total e a fatia do mandante. Competição com poucos jogos fica com a média geral.
export function golsPorCompeticao(jogos) {
  const s = {}, g = { n: 0, gc: 0, gf: 0 };
  for (const j of jogos) {
    if (j.gc === null || j.neutro) continue;
    const x = (s[j.comp] ??= { n: 0, gc: 0, gf: 0 });
    x.n++; x.gc += j.gc; x.gf += j.gf; g.n++; g.gc += j.gc; g.gf += j.gf;
  }
  const out = {};
  for (const [c, x] of Object.entries(s)) {
    const k = Math.min(1, x.n / 300); // encolhe para a média geral quando há poucos jogos
    out[c] = { total: k * (x.gc + x.gf) / x.n + (1 - k) * (g.gc + g.gf) / g.n };
  }
  out._geral = { total: (g.gc + g.gf) / g.n };
  return out;
}

// norm (opcional): { comp: { Ka, Kd } }, os normalizadores de cada liga na temporada (a média
// do ataque e da defesa dos participantes no começo dela), como no motor do Brasileirão.
export const contextoDe = (p, gols, norm = null) => (g) => {
  const total = (gols[g.comp] ?? gols._geral).total;
  const pc = g.neutro ? 0.5 : p.pesoCasa;
  const k = norm?.[g.comp];
  return { mc: total * pc, mf: total * (1 - pc), par: p.par, ...(k ? { Ka: k.Ka, Kd: k.Kd } : {}) };
};

// Normalizadores das ligas (e segundas divisões) de uma temporada: média geométrica do ataque
// e da defesa dos clubes de cada uma. Quem ainda não tem força entra com a de estreia.
export function normalizadoresDaTemporada(forca, ligas, temporada, novo) {
  const porLiga = {};
  for (const [k, liga] of ligas) {
    const [t, clube] = k.split('|');
    if (+t !== temporada) continue;
    (porLiga[liga] ??= []).push(clube);
  }
  const out = {};
  for (const [liga, clubes] of Object.entries(porLiga)) {
    let la = 0, ld = 0;
    for (const c of clubes) {
      if (forca.atk[c] === undefined) semear(forca, c, novo(c, { comp: liga, temporada }));
      la += Math.log(forca.atk[c]); ld += Math.log(forca.def[c]);
    }
    out[liga] = { Ka: Math.exp(la / clubes.length), Kd: Math.exp(ld / clubes.length) };
  }
  return out;
}

// Liga (ou segunda divisão) de cada clube em cada temporada: onde ele jogou mais jogos.
export function ligaDosClubes(jogos) {
  const cont = new Map();
  for (const j of jogos) {
    const c = porId[j.comp];
    if (!c || (c.tipo !== 'liga' && c.tipo !== 'segunda')) continue;
    for (const t of [j.casa, j.fora]) {
      const k = `${j.temporada}|${t}`;
      const m = cont.get(k) ?? {};
      m[j.comp] = (m[j.comp] ?? 0) + 1;
      cont.set(k, m);
    }
  }
  const out = new Map();
  for (const [k, m] of cont) out.set(k, Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}

// Replay de todos os jogos com placar. Devolve a força de hoje e a previsão de cada jogo.
//   ate        só jogos antes desta data (o backtest)
//   coeficiente(t) opcional: ρ de partida de um clube de fora das 11 ligas (pelo coeficiente UEFA)
export function rodar(jogos, p = PADRAO, { ate, coeficiente } = {}) {
  const forca = novaForca();
  const gols = golsPorCompeticao(ate ? jogos.filter((j) => j.data < ate) : jogos);
  const ligas = ligaDosClubes(jogos);
  let ctx = contextoDe(p, gols);
  const novo = (t, g) => {
    const liga = ligas.get(`${g.temporada}|${t}`);
    const c = porId[liga ?? g.comp];
    if (!liga && coeficiente) { const r = coeficiente(t); if (r !== null && r !== undefined) return r; }
    const base = p.estreia[liga ? c.tipo : (porId[g.comp]?.tipo ?? 'copa')] ?? 0;
    return base + (c?.pais ? p.pais[c.pais] ?? 0 : 0);
  };
  const previsoes = [];
  let temporada = null, bloco = [];
  const descarregar = () => { if (bloco.length) previsoes.push(...replay(bloco, forca, ctx, { alfa: p.alfa, novo })); bloco = []; };
  for (const j of jogos) {
    if (ate && j.data >= ate) break;
    if (j.gc === null) continue;
    if (j.temporada !== temporada) {
      descarregar();
      if (temporada !== null && p.regressao > 0) regredir(forca, ligas, temporada, p.regressao);
      temporada = j.temporada;
      if (p.normLiga) ctx = contextoDe(p, gols, normalizadoresDaTemporada(forca, ligas, temporada, novo));
    }
    bloco.push(j);
  }
  descarregar();
  return { forca, previsoes, gols, ligas, norm: p.normLiga && temporada !== null ? normalizadoresDaTemporada(forca, ligas, temporada, novo) : null };
}

// Virada de temporada: cada clube volta uma fração do caminho até a média da sua liga.
function regredir(forca, ligas, temporada, r) {
  const porLiga = {};
  for (const [k, liga] of ligas) {
    const [t, clube] = k.split('|');
    if (+t !== temporada || forca.atk[clube] === undefined) continue;
    (porLiga[liga] ??= []).push(clube);
  }
  for (const clubes of Object.values(porLiga)) {
    const m = clubes.reduce((s, c) => s + rhoDe(forca, c), 0) / clubes.length;
    for (const c of clubes) {
      const rho = rhoDe(forca, c), escala = Math.sqrt(forca.atk[c] * forca.def[c]);
      const novo = rho + r * (m - rho);
      forca.atk[c] = escala * Math.exp(novo); forca.def[c] = escala * Math.exp(-novo);
    }
  }
}

export { semear };
