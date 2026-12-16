// Mede os parâmetros de cada pista para a simulação volta a volta e calibra a dificuldade de
// ultrapassar e o safety car sem batida, até a simulação reproduzir o que se viu na pista.
// Grava data/f1/pistas_voltas.csv.
//
//   node scripts/f1/pistas_voltas.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { mulberry32, normal } from '../../engine/rng.mjs';
import { medirCorrida, medirParadas, estrategiasDe } from '../../engine/f1/pistas_voltas.mjs';
import { simularCorridaVoltas } from '../../engine/f1/voltas.mjs';
import { prepararEventos } from '../../engine/f1/dados.mjs';
import { replay, prepararPistas } from '../../engine/f1/replay.mjs';
import { PADRAO } from '../../engine/f1/modelo.mjs';
import { simularGP } from '../../engine/f1/temporada.mjs';

const D = new URL('../../data/f1/', import.meta.url);
const ler = (f) => lerCsv(readFileSync(new URL(f, D), 'utf8'));
const med = (a) => { const s = [...a].filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;

const corridas = ler('corridas.csv');
const circ = Object.fromEntries(corridas.map((c) => [c.id, c.circuito]));
const resultados = ler('resultados.csv').filter((r) => r.sessao === 'corrida');
const quali = ler('quali.csv');
const pits = ler('pitstops.csv');
const pert = existsSync(new URL('perturbacoes.csv', D)) ? ler('perturbacoes.csv').filter((l) => l.sessao === 'corrida') : [];
const pistasBase = ler('pistas.csv');
const voltas = existsSync(new URL('voltas/', D))
  ? readdirSync(new URL('voltas/', D)).flatMap((f) => ler(`voltas/${f}`)) : [];

const agrupar = (xs, k) => { const m = {}; for (const x of xs) (m[k(x)] ??= []).push(x); return m; };
const pitsPorCorrida = agrupar(pits, (p) => p.corrida);
const voltasPorCorrida = agrupar(voltas, (v) => v.corrida);
const resPorCorrida = agrupar(resultados, (r) => r.corrida);

// medições por corrida
const porCirc = {};
for (const [id, vs] of Object.entries(voltasPorCorrida)) {
  const m = medirCorrida(vs.map((v) => ({ piloto: v.piloto, volta: +v.volta, pos: +v.posicao, t: +v.tempo_ms / 1000 })),
    (pitsPorCorrida[id] ?? []).map((p) => ({ piloto: p.piloto, volta: +p.volta })));
  (porCirc[circ[id]] ??= []).push(m);
}
const recentes = (id) => +id.slice(0, 4) >= 2022;
const perdaPit = {}, paradas = {};
for (const [id, ps] of Object.entries(pitsPorCorrida)) {
  if (!recentes(id)) continue;
  (perdaPit[circ[id]] ??= []).push(...ps.map((p) => +p.duracao_ms / 1000).filter((x) => x > 10 && x < 60));
  const chegaram = (resPorCorrida[id] ?? []).filter((r) => /^\d+$/.test(r.pos_texto)).map((r) => r.piloto);
  const cont = agrupar(ps.filter((p) => chegaram.includes(p.piloto)), (p) => p.piloto);
  (paradas[circ[id]] ??= []).push(med(chegaram.map((p) => cont[p]?.length ?? 0)));
}
// costume de estratégia: corridas limpas (perturbações exatas, 2023+); a pista sem corrida
// limpa usa todas as de 2022+
const pertPorCorrida = Object.fromEntries(pert.map((l) => [l.corrida, l]));
const limpa = (id) => { const l = pertPorCorrida[id]; return l && +l.safety_car === 0 && +l.vsc === 0 && +l.bandeira_vermelha === 0 && +l.chuva < 0.1; };
const corridasParadas = {};
for (const [id, ps] of Object.entries(pitsPorCorrida)) {
  if (!recentes(id)) continue;
  const rs = resPorCorrida[id] ?? [];
  const v = rs.find((r) => +r.posicao === 1);
  if (!v) continue;
  (corridasParadas[circ[id]] ??= []).push({
    id, limpa: limpa(id), voltas: +v.voltas,
    chegaram: rs.filter((r) => /^\d+$/.test(r.pos_texto) && +r.voltas === +v.voltas).map((r) => r.piloto),
    paradas: ps.map((p) => ({ piloto: p.piloto, volta: +p.volta, duracao_ms: +p.duracao_ms }))
  });
}
const paradasDaPista = (c) => {
  const cs = corridasParadas[c] ?? [];
  return medirParadas(cs.some((x) => x.limpa) ? cs.filter((x) => x.limpa) : cs);
};
const ligaParadas = medirParadas(Object.values(corridasParadas).flat().filter((x) => x.limpa));
const voltasCorrida = {};
for (const [id, rs] of Object.entries(resPorCorrida)) {
  if (+id.slice(0, 4) < 2018) continue;
  const v = rs.find((r) => +r.posicao === 1);
  if (v) (voltasCorrida[circ[id]] ??= []).push(+v.voltas);
}
const pole = {};
for (const q of quali.filter((q) => +q.posicao === 1)) {
  const t = Math.min(...['q1_ms', 'q2_ms', 'q3_ms'].map((k) => +q[k] || Infinity));
  if (Number.isFinite(t)) pole[circ[q.corrida]] = t / 1000; // a mais recente fica
}
const scPorCirc = {}, chuvaPorCirc = {};
for (const l of pert) {
  (scPorCirc[circ[l.corrida]] ??= []).push(+l.safety_car > 0 || +l.bandeira_vermelha > 0 ? 1 : 0);
  (chuvaPorCirc[circ[l.corrida]] ??= []).push(+l.chuva >= 0.1 ? 1 : 0);
}
const todasSc = Object.values(scPorCirc).flat(), todasChuva = Object.values(chuvaPorCirc).flat();
const ligaSc = todasSc.length ? media(todasSc) : 0.45, ligaChuva = todasChuva.length ? media(todasChuva) : 0.1;
const encolher = (xs, liga, k = 4) => ((xs ?? []).reduce((s, x) => s + x, 0) + k * liga) / ((xs ?? []).length + k);

const globalDesg = med(Object.values(porCirc).flat().map((m) => m.desgaste)) + 0.06;
const globalPit = med(Object.values(perdaPit).flat());
const globalUlt = med(Object.values(porCirc).flat().map((m) => m.ultrapassagens));

// Corridas reais com voltas medidas: o estado do modelo antes de cada uma e o grid, para
// calibrar com os carros que de fato estavam na pista.
const contextos = {};
{
  const txt = (f) => readFileSync(new URL(f, D), 'utf8');
  const evs = prepararEventos({ corridas: txt('corridas.csv'), resultados: txt('resultados.csv'), quali: txt('quali.csv') });
  replay(evs, prepararPistas(pistasBase), PADRAO, {
    antes(e, ev) {
      if (!ev.corrida || !voltasPorCorrida[ev.id]) return;
      const clone = { ...e, temporada: ev.temporada, carro: structuredClone(e.carro), piloto: structuredClone(e.piloto), caos: {} };
      const ent = ev.corrida.filter((r) => r.tipo !== 'nao_largou').map((r) => ({ piloto: r.piloto, equipe: r.equipe }));
      (contextos[ev.circuito] ??= []).push({ estado: clone, ent });
    }
  });
}
function simularReal(c, pista, n = 40) {
  let ult = 0, sc = 0, k = 0;
  for (const ctx of contextos[c]) {
    ctx.estado.pistasVoltas = { [c]: { ...pista, sc_aleatorio: pista.scAleatorio, chuva: 0 } };
    for (let s = 0; s < n; s++) {
      const r = simularGP(ctx.estado, ctx.ent, c, rnd);
      ult += r.eventos.ultrapassagens; sc += r.eventos.sc + r.eventos.vermelha > 0 ? 1 : 0; k++;
    }
  }
  return { ult: ult / k, sc: sc / k };
}

// campo genérico para calibrar: 20 carros espaçados como o grid típico (0,1 s por posição)
const rnd = mulberry32(42);
const ajusteGenerico = [];
function campo() {
  const ritmo = Array.from({ length: 20 }, (_, i) => i * 0.1 + 0.25 * normal(rnd));
  const grid = [...ritmo.keys()].sort((a, b) => ritmo[a] + 0.3 * normal(rnd) - ritmo[b]);
  const pos = []; grid.forEach((i, k) => { pos[i] = k; });
  return ritmo.map((r, i) => ({ ritmo: r, grid: pos[i], quebra: 0.04, batida: 0.03, paradaLenta: 0.05 }));
}
function simular(pista, n = 300) {
  let ult = 0, sc = 0;
  for (let s = 0; s < n; s++) {
    const r = simularCorridaVoltas(campo(), pista, rnd);
    ult += r.eventos.ultrapassagens; sc += r.eventos.sc + r.eventos.vermelha > 0 ? 1 : 0;
  }
  return { ult: ult / n, sc: sc / n };
}

const linhas = [], pendentes = [];
for (const b of pistasBase) {
  const c = b.circuito, ms = porCirc[c] ?? [];
  const pista = {
    circuito: c,
    voltas: Math.round(med(voltasCorrida[c] ?? [])) || 57,
    tempo: +(med(ms.map((m) => m.tempo)) || (pole[c] ?? 90) * 1.07).toFixed(2),
    perdaPit: +(med(perdaPit[c] ?? []) || globalPit).toFixed(1),
    desgaste: +Math.min(0.15, Math.max(0.02, ms.length ? med(ms.map((m) => m.desgaste)) + 0.06 : globalDesg)).toFixed(3),
    paradas: Math.max(1, Math.round(med(paradas[c] ?? [])) || 1),
    estrategias: estrategiasDe(paradasDaPista(c), ligaParadas),
    corridas_limpas: (corridasParadas[c] ?? []).filter((x) => x.limpa).length,
    rua: +b.rua,
    sc_alvo: +encolher(scPorCirc[c], ligaSc).toFixed(3),
    chuva: +encolher(chuvaPorCirc[c], ligaChuva).toFixed(3),
    ultrapassagens_alvo: +(ms.length ? media(ms.map((m) => m.ultrapassagens)) : globalUlt * (1 - 0.5 * +b.rua)).toFixed(1),
    corridas_medidas: ms.length
  };
  // dificuldade de ultrapassar: bissecção até a simulação bater as ultrapassagens observadas,
  // com os grids reais onde houver voltas medidas; nas outras, com um grid genérico corrigido
  // pela diferença média entre os dois jeitos
  const bissecao = (sim) => {
    let lo = -0.5, hi = 6;
    for (let it = 0; it < 12; it++) {
      const u = (lo + hi) / 2;
      if (sim({ ...pista, ultrapassar: u, scAleatorio: 0 }).ult > pista.ultrapassagens_alvo) lo = u; else hi = u;
    }
    return (lo + hi) / 2;
  };
  const uGen = bissecao((x) => simular(x, 150));
  pista.ultrapassar = contextos[c] ? bissecao((x) => simularReal(c, x)) : null;
  pista._gen = uGen;
  if (pista.ultrapassar == null) { pendentes.push(pista); linhas.push(pista); continue; }
  pista.ultrapassar = +pista.ultrapassar.toFixed(3);
  const r0 = contextos[c] ? simularReal(c, { ...pista, scAleatorio: 0 }, 100) : simular({ ...pista, scAleatorio: 0 }, 400);
  pista.sc_aleatorio = +Math.max(0, 1 - (1 - pista.sc_alvo) / Math.max(0.01, 1 - r0.sc)).toFixed(3);
  linhas.push(pista);
  console.log(c.padEnd(15), `${pista.corridas_medidas} corridas`, `ultrap. ${pista.ultrapassagens_alvo} → dificuldade ${pista.ultrapassar} s`,
    `pit ${pista.perdaPit} s`, `desgaste ${pista.desgaste}`, `SC ${pista.sc_alvo} (sem batida ${pista.sc_aleatorio})`, `chuva ${pista.chuva}`);
}
const desvio = med(linhas.filter((l) => l.ultrapassar != null).map((l) => l._gen - l.ultrapassar));
for (const pista of pendentes) {
  pista.ultrapassar = +(pista._gen - desvio).toFixed(3);
  const r0 = simular({ ...pista, ultrapassar: pista._gen, scAleatorio: 0 }, 400);
  pista.sc_aleatorio = +Math.max(0, 1 - (1 - pista.sc_alvo) / Math.max(0.01, 1 - r0.sc)).toFixed(3);
  console.log(pista.circuito.padEnd(15), `sem voltas: dificuldade ${pista.ultrapassar} (genérica ${pista._gen.toFixed(3)} − ${desvio.toFixed(3)})`);
}
writeFileSync(new URL('pistas_voltas.csv', D), escreverCsv(linhas, ['circuito', 'voltas', 'tempo', 'perdaPit', 'desgaste', 'paradas', 'estrategias', 'rua',
  'ultrapassar', 'ultrapassagens_alvo', 'sc_alvo', 'sc_aleatorio', 'chuva', 'corridas_medidas', 'corridas_limpas']));
