// Estudo: time que não tem mais pelo que jogar rende menos do que o modelo espera?
//
// Antes de cada rodada (ou dia) da reta final, o resto da temporada é sorteado muitas vezes no
// cara ou coroa, sem olhar a força dos times: o que nunca acontece em 1.000 sorteios é tratado como
// impossível. Daí sai a situação de cada time:
//   eliminado   nunca chega à meta (playoffs, play-in, mata-mata)
//   garantido   já classificado e termina sempre na mesma posição (ou faixa)
//   por_um_fio  ainda vivo, mas em menos de 5% dos sorteios (controle: time ruim que ainda joga
//               por algo; se ele cair igual ao eliminado, a causa não é falta de objetivo)
// O efeito é o que sobra do resultado depois da previsão do modelo na véspera, em pontos de Elo
// (regressão logística com a previsão como ponto de partida) e em pontos/gols de saldo.
//
//   node eval/sem_objetivo.mjs [nfl] [nba] [futebol]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { mulberry32 } from '../engine/rng.mjs';
import { lerCsv } from '../engine/csv.mjs';

const N = 1000;
const ler = (f) => readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8');
const pedidos = process.argv.slice(2);
const quer = (x) => !pedidos.length || pedidos.includes(x);
const LN = Math.log(10) / 400;

// ---------- estatística ----------
function inverter(A) {
  const n = A.length, M = A.map((l, i) => [...l, ...l.map((_, k) => +(i === k))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let i = 0; i < n; i++) if (i !== c) { const f = M[i][c]; for (let k = 0; k < 2 * n; k++) M[i][k] -= f * M[c][k]; }
  }
  return M.map((l) => l.slice(n));
}
// Logística com ponto de partida: res ~ (diff + X·b) em pontos de Elo.
export function ajustarElo(obs) {
  const d = obs[0].x.length;
  let b = Array(d).fill(0), V;
  for (let it = 0; it < 30; it++) {
    const g = Array(d).fill(0), H = Array.from({ length: d }, () => Array(d).fill(0));
    for (const o of obs) {
      const p = 1 / (1 + Math.exp(-LN * (o.diff + o.x.reduce((s, v, i) => s + v * b[i], 0))));
      for (let i = 0; i < d; i++) { g[i] += LN * o.x[i] * (o.res - p); for (let k = 0; k < d; k++) H[i][k] += LN * LN * p * (1 - p) * o.x[i] * o.x[k]; }
    }
    V = inverter(H);
    const passo = V.map((l) => l.reduce((s, v, k) => s + v * g[k], 0));
    b = b.map((v, i) => v + passo[i]);
    if (Math.max(...passo.map(Math.abs)) < 1e-6) break;
  }
  return b.map((v, i) => [v, Math.sqrt(V[i][i])]);
}
// Mínimos quadrados de y em X.
export function ols(xs, ys) {
  const d = xs[0].length, A = Array.from({ length: d }, () => Array(d).fill(0)), c = Array(d).fill(0);
  xs.forEach((x, n) => { for (let i = 0; i < d; i++) { c[i] += x[i] * ys[n]; for (let k = 0; k < d; k++) A[i][k] += x[i] * x[k]; } });
  const V = inverter(A), b = V.map((l) => l.reduce((s, v, k) => s + v * c[k], 0));
  const s2 = xs.reduce((s, x, n) => s + (ys[n] - x.reduce((t, v, i) => t + v * b[i], 0)) ** 2, 0) / (xs.length - d);
  return b.map((v, i) => [v, Math.sqrt(V[i][i] * s2)]);
}
const f = ([v, e], c = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(c)} ± ${e.toFixed(c)}`.padStart(15);
const perda = (o, aj = 0) => { const p = 1 / (1 + Math.exp(-LN * (o.diff + aj))); return -(o.res * Math.log(p) + (1 - o.res) * Math.log(1 - p)); };

// obs: { temporada, sit: [casa, fora], diff: {modelo: Elo}, res, margem }
function relatorio(obs, classes, modelos, rotulo) {
  const x = (o) => [1, ...classes.map((c) => +(o.sit[0] === c) - +(o.sit[1] === c))];
  console.log(`\n${rotulo}: ${obs.length} jogos`);
  for (const c of classes) {
    const um = obs.filter((o) => (o.sit[0] === c) !== (o.sit[1] === c));
    const linha = modelos.map((m) => {
      const s = um.filter((o) => o.diff[m] !== undefined);
      if (!s.length) return '';
      const prev = s.reduce((a, o) => { const p = 1 / (1 + 10 ** (-o.diff[m] / 400)); return a + (o.sit[0] === c ? p : 1 - p); }, 0) / s.length;
      const oc = s.reduce((a, o) => a + (o.sit[0] === c ? o.res : 1 - o.res), 0) / s.length;
      return `${m}: ${s.length} j., previsto ${(100 * prev).toFixed(1)}%, venceu ${(100 * oc).toFixed(1)}%`;
    });
    console.log(`  ${c.padEnd(11)} ${linha.filter(Boolean).join(' | ')}`);
  }
  for (const m of modelos) {
    const s = obs.filter((o) => o.diff[m] !== undefined);
    if (s.length < 30) continue;
    const e = ajustarElo(s.map((o) => ({ diff: o.diff[m], x: x(o), res: o.res })));
    const g = ols(s.map((o) => [o.diff[m] / 100, ...x(o)]), s.map((o) => o.margem));
    console.log(`  [${m}] ` + classes.map((c, i) => `${c}: Elo ${f(e[i + 1], 0)}, saldo ${f(g[i + 2])}`).join(' ; '));
    // fora da amostra: ajusta na primeira metade das temporadas, confere na segunda
    const ts = [...new Set(s.map((o) => o.temporada))].sort(), corte = ts[Math.floor(ts.length / 2)];
    const A = s.filter((o) => o.temporada < corte), B = s.filter((o) => o.temporada >= corte && x(o).slice(1).some(Boolean));
    if (A.length > 50 && B.length > 20) {
      const b = ajustarElo(A.map((o) => ({ diff: o.diff[m], x: x(o), res: o.res })));
      const aj = (o) => x(o).slice(1).reduce((t, v, i) => t + v * b[i + 1][0], 0);
      const dif = B.map((o) => perda({ diff: o.diff[m], res: o.res }) - perda({ diff: o.diff[m], res: o.res }, aj(o)));
      const med = dif.reduce((a, v) => a + v, 0) / dif.length, ep = Math.sqrt(dif.reduce((a, v) => a + (v - med) ** 2, 0)) / dif.length;
      console.log(`      ajuste até ${corte - 1} (${b.slice(1).map((v) => v[0].toFixed(0)).join(', ')}) reduz a perda em ${med.toFixed(4)} ± ${ep.toFixed(4)} nos ${B.length} jogos afetados de ${corte} em diante`);
    }
  }
}

// Controle: longe do fim, com todos ainda vivos, os times muito fracos e muito fortes (Elo a mais
// de `corte` pontos da média) também rendem abaixo do previsto? Se sim, parte do efeito é viés do Elo.
function controle(jogos, elos, prev, modelo, corte, rotulo) {
  const c = (x) => (x < 1505 - corte ? 'fraco' : x > 1505 + corte ? 'forte' : 'medio');
  relatorio(jogos.map((j) => ({ temporada: j.temporada, sit: elos[j.id].map(c), diff: prev[j.id], margem: j.placar_casa - j.placar_fora,
    res: j.placar_casa > j.placar_fora ? 1 : j.placar_casa < j.placar_fora ? 0 : 0.5 })), ['fraco', 'forte'], [modelo], rotulo);
}

// A regra que o motor usa dentro de cada simulação (engine/*/travado.mjs): quanto ela concorda com
// o sorteio exaustivo e o efeito medido nos times que ela marca.
function regraDoMotor(obs, modelos, rotulo) {
  let ambos = 0, so = 0, falta = 0;
  for (const o of obs) for (const i of [0, 1]) {
    const r = o.regra[i] === 'travado', s = o.sit[i] === 'garantido';
    if (r && s) ambos++; else if (r) so++; else if (s) falta++;
  }
  console.log(`\n${rotulo}: regra e sorteio concordam em ${ambos}, só a regra ${so}, só o sorteio ${falta}`);
  relatorio(obs.map((o) => ({ ...o, sit: o.regra })), ['travado'], modelos, `${rotulo}, pela regra do motor`);
}

function classificar(n, viva, min, max) {
  if (viva === 0) return 'eliminado';
  if (min === max) return 'garantido';
  if (viva < 0.05 * n) return 'por_um_fio';
  return 'joga';
}

// ---------- NFL ----------
async function nfl() {
  const { prepararJogos, prepararQbs } = await import('../engine/nfl/dados.mjs');
  const { estadoInicial, processarJogo, diferenca, virarTemporada } = await import('../engine/nfl/modelo.mjs');
  const { montarTabela, semear } = await import('../engine/nfl/desempate.mjs');
  const { SIGLAS } = await import('../engine/nfl/times.mjs');
  const R = await import('../engine/nfl/travado.mjs');
  const jogos = prepararJogos(ler('nfl/jogos.csv')), qbs = prepararQbs(ler('nfl/qbs.csv'));
  const e = estadoInicial(), rnd = mulberry32(1), ultimo = {}, prev = {}, elos = {};
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    virarTemporada(e, j.temporada);
    const d = { 'QB que jogou': diferenca(e, j), 'último QB': diferenca(e, j, { casa: ultimo[j.casa], fora: ultimo[j.fora] }) };
    prev[j.id] = d;
    const antes = { ...e.elo };
    processarJogo(e, j, qbs);
    elos[j.id] = [antes[j.casa] ?? 1505, antes[j.fora] ?? 1505];
    ultimo[j.casa] = j.qb_casa_id; ultimo[j.fora] = j.qb_fora_id;
  }
  const obs = [];
  for (let t = 2002; t <= 2025; t++) {
    const reg = jogos.filter((j) => j.temporada === t && j.tipo === 'REG' && j.placar_casa !== null);
    const vagas = t >= 2020 ? 7 : 6, fim = Math.max(...reg.map((j) => j.semana));
    const camp = R.novaCampanha();
    for (const j of reg) R.agendar(camp, j.casa, j.fora);
    for (const j of reg) if (j.semana < fim - 5) R.encerrar(camp, j.casa, j.fora, j.placar_casa - j.placar_fora);
    for (let s = fim - 5; s <= fim; s++) {
      const feitos = reg.filter((j) => j.semana < s).map((j) => ({ casa: j.casa, fora: j.fora, pc: j.placar_casa, pf: j.placar_fora }));
      const faltam = reg.filter((j) => j.semana >= s);
      const viva = {}, min = {}, max = {};
      for (const k of SIGLAS) { viva[k] = 0; min[k] = 99; max[k] = 0; }
      for (let i = 0; i < N; i++) {
        const res = faltam.map((j) => { const m = (1 + Math.floor(rnd() * 14)) * (rnd() < 0.5 ? 1 : -1); return { casa: j.casa, fora: j.fora, pc: Math.max(m, 0), pf: Math.max(-m, 0) }; });
        const { seeds } = semear(montarTabela([...feitos, ...res]), rnd);
        for (const c of ['AFC', 'NFC']) seeds[c].forEach((k, p) => { if (p < vagas) viva[k]++; min[k] = Math.min(min[k], p); max[k] = Math.max(max[k], p); });
      }
      const sit = (k) => classificar(N, viva[k], min[k], max[k]);
      const trav = R.seedsTravados(camp, vagas), regra = (k) => (trav.has(k) ? 'travado' : 'joga');
      for (const j of faltam.filter((x) => x.semana === s)) {
        const m = j.placar_casa - j.placar_fora;
        R.encerrar(camp, j.casa, j.fora, m);
        obs.push({ regra: [regra(j.casa), regra(j.fora)], mesmoQb: prev[j.id]['QB que jogou'] === prev[j.id]['último QB'], temporada: t, ultima: s === fim, sit: [sit(j.casa), sit(j.fora)], diff: prev[j.id], res: m > 0 ? 1 : m < 0 ? 0 : 0.5, margem: m, vegas: j.linha_vegas });
      }
    }
  }
  const cl = ['eliminado', 'garantido', 'por_um_fio'], ms = ['QB que jogou', 'último QB'];
  regraDoMotor(obs, ms, 'NFL, seed travado');
  const xv = obs.filter((o) => o.vegas !== null && o.regra.includes('travado'));
  for (const [r, l] of [['mesmo QB', xv.filter((o) => o.mesmoQb)], ['trocou o QB', xv.filter((o) => !o.mesmoQb)]]) for (const m of ms) {
    const x = l.map((o) => [+(o.regra[0] === 'travado') - +(o.regra[1] === 'travado')]).map((v, i) => [v, l[i]]).filter(([v]) => v[0]);
    console.log(`  ${r}, ${x.length} jogos [${m}]: Las Vegas menos o modelo ${f(ols(x.map((a) => a[0]), x.map(([, o]) => o.vegas - o.diff[m] / 25))[0])} ; resultado menos o modelo ${f(ols(x.map((a) => a[0]), x.map(([, o]) => o.margem - o.diff[m] / 25))[0])} pontos`);
  }
  relatorio(obs, cl, ms, 'NFL 2002–2025, seis últimas semanas');
  relatorio(obs.filter((o) => o.ultima), cl.slice(0, 2), ms, 'NFL, só a última semana');
  controle(jogos.filter((j) => j.tipo === 'REG' && j.placar_casa !== null && j.temporada >= 2002 && j.temporada <= 2025 && j.semana >= 6 && j.semana <= 11), elos, prev, 'último QB', 90, 'NFL, controle: semanas 6 a 11');
  const v = obs.filter((o) => o.vegas !== null);
  for (const [r, l] of [['seis últimas semanas', v], ['última semana', v.filter((o) => o.ultima)]]) {
    const xs = l.map((o) => [1, ...cl.map((c) => +(o.sit[0] === c) - +(o.sit[1] === c))]);
    for (const m of ms) console.log(`  Las Vegas menos o modelo [${m}], ${r}, em pontos de linha: ` + ols(xs, l.map((o) => o.vegas - o.diff[m] / 25)).slice(1).map((b, i) => `${cl[i]} ${f(b)}`).join(' ; '));
    console.log(`  Resultado menos Las Vegas, ${r}: ` + ols(xs, l.map((o) => o.margem - o.vegas)).slice(1).map((b, i) => `${cl[i]} ${f(b)}`).join(' ; '));
  }
}

// ---------- NBA ----------
async function nba() {
  const { prepararJogos, prepararLinhas } = await import('../engine/nba/dados.mjs');
  const M = await import('../engine/nba/modelo.mjs'), J = await import('../engine/nba/jogadores.mjs');
  const { ehFinalDaCopa } = await import('../engine/nba/replay.mjs');
  const { confDaSigla } = await import('../engine/nba/times.mjs');
  const R = await import('../engine/nba/travado.mjs');
  const jogos = prepararJogos(ler('nba/jogos.csv')), info = JSON.parse(ler('nba/times.json'));
  const linhas = prepararLinhas(readdirSync(new URL('../data/nba/jogadores/', import.meta.url)).filter((x) => x.endsWith('.csv')).map((x) => ler(`nba/jogadores/${x}`)));
  const elo = M.novoEstadoElo(), jog = J.novoEstadoJog(JSON.parse(ler('nba/coeficientes.json'))), prev = {}, elos = {};
  // O mesmo replay do modelo (engine/nba/replay.mjs), guardando também a previsão com a rotação
  // projetada, sem saber quem seria poupado: é o que a simulação dos jogos futuros faz.
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    M.virarTemporadaElo(elo, j.temporada); J.virarTemporadaJog(jog, j.temporada);
    const ls = linhas[j.id], m = j.placar_casa - j.placar_fora, d = { Elo: M.diferenca(elo, j, null) };
    if (ls?.length) {
      const so = (t) => new Set(ls.filter((l) => l.time === t).map((l) => l.atleta)), playoff = j.tipo === 'PO';
      d['quem jogou'] = M.diferenca(elo, j, { casa: J.forcaTime(jog, j.casa, { so: so(j.casa), playoff }), fora: J.forcaTime(jog, j.fora, { so: so(j.fora), playoff }) });
      if (j.temporada > 2016) d['rotação projetada'] = M.diferenca(elo, j, { casa: J.forcaTime(jog, j.casa, { playoff }), fora: J.forcaTime(jog, j.fora, { playoff }) });
      M.atualizarResiduo(elo, j, m, d['quem jogou']);
      if (j.temporada <= 2016) delete d['quem jogou'];
    }
    elos[j.id] = [M.eloDe(elo, j.casa), M.eloDe(elo, j.fora)];
    M.atualizarElo(elo, j, m);
    if (ls) { for (const l of ls) J.registrarLinha(jog, l); for (const t of [j.casa, j.fora]) J.registrarAusencias(jog, t, new Set(ls.filter((l) => l.time === t).map((l) => l.atleta))); }
    prev[j.id] = d;
  }
  const meio = {};
  for (const j of jogos) if (j.tipo === 'REG' && j.placar_casa !== null && j.temporada !== 2020 && j.temporada <= 2026) (meio[j.temporada] ??= []).push(j);
  controle(Object.values(meio).flatMap((l) => l.slice(Math.floor(l.length * 0.35), Math.floor(l.length * 0.65))), elos, prev, 'Elo', 100, 'NBA, controle: meio da temporada');
  const rnd = mulberry32(1), obs = [];
  for (let t = 2005; t <= 2026; t++) {
    if (t === 2020) continue; // bolha: só 22 times voltaram
    const reg = jogos.filter((j) => j.temporada === t && j.tipo === 'REG' && j.placar_casa !== null && !ehFinalDaCopa(j));
    const ids = [...new Set(reg.flatMap((j) => [j.casa, j.fora]))], ix = Object.fromEntries(ids.map((k, i) => [k, i])), T = ids.length;
    const conf = ids.map((k) => confDaSigla(info[k]?.sigla));
    const grupos = ['Leste', 'Oeste'].map((c) => ids.map((_, i) => i).filter((i) => conf[i] === c));
    const vagas = t >= 2021 ? 10 : 8;
    const camp = R.novaCampanha(Object.fromEntries(ids.map((k, i) => [k, conf[i]])));
    for (const j of reg) R.agendar(camp, j.casa, j.fora);
    const dias = [...new Set(reg.map((j) => j.data))].slice(-35);
    const v0 = new Int32Array(T), h0 = new Int32Array(T * T), c0 = new Int32Array(T);
    const reg1 = (v, h, c, a, b) => { v[a]++; h[a * T + b]++; if (conf[a] === conf[b]) c[a]++; };
    const aplicar = (j) => { const a = ix[j.casa], b = ix[j.fora]; R.encerrar(camp, j.casa, j.fora, j.placar_casa - j.placar_fora); if (j.placar_casa > j.placar_fora) reg1(v0, h0, c0, a, b); else reg1(v0, h0, c0, b, a); };
    for (const j of reg) if (j.data < dias[0]) aplicar(j);
    dias.forEach((dia, nd) => {
      const faltam = reg.filter((j) => j.data >= dia).map((j) => [ix[j.casa], ix[j.fora]]);
      const viva = Array(T).fill(0), min = Array(T).fill(99), max = Array(T).fill(0);
      for (let i = 0; i < N; i++) {
        const v = v0.slice(), h = h0.slice(), c = c0.slice(), s = ids.map(() => rnd());
        for (const [a, b] of faltam) if (rnd() < 0.5) reg1(v, h, c, a, b); else reg1(v, h, c, b, a);
        for (const g of grupos) {
          const dir = {};
          for (const a of g) { let x = 0; for (const b of g) if (a !== b && v[a] === v[b]) x += h[a * T + b] - h[b * T + a]; dir[a] = x; }
          [...g].sort((a, b) => v[b] - v[a] || dir[b] - dir[a] || c[b] - c[a] || s[b] - s[a])
            .forEach((k, p) => { if (p < vagas) viva[k]++; if (p < min[k]) min[k] = p; if (p > max[k]) max[k] = p; });
        }
      }
      const sit = (k) => classificar(N, viva[ix[k]], min[ix[k]], max[ix[k]]);
      const regras = Object.fromEntries(ids.map((k) => [k, R.posicaoTravada(camp, k, vagas) ? 'travado' : 'joga']));
      for (const j of reg.filter((x) => x.data === dia)) {
        const m = j.placar_casa - j.placar_fora;
        obs.push({ regra: [regras[j.casa], regras[j.fora]], temporada: t, restam: dias.length - nd, sit: [sit(j.casa), sit(j.fora)], diff: prev[j.id], res: +(m > 0), margem: m });
        aplicar(j);
      }
    });
  }
  const cl = ['eliminado', 'garantido', 'por_um_fio'], ms = ['Elo', 'rotação projetada', 'quem jogou'];
  regraDoMotor(obs, ms, 'NBA, posição travada');
  relatorio(obs, cl, ms, 'NBA 2005–2026 (sem 2020), últimos 35 dias de jogos');
  relatorio(obs.filter((o) => o.temporada >= 2017), cl, ['Elo'], 'NBA, só Elo, 2017–2026');
  relatorio(obs.filter((o) => o.temporada >= 2021), cl, ms, 'NBA na era do play-in (2021–2026)');
  relatorio(obs.filter((o) => o.restam <= 7), cl.slice(0, 2), ms, 'NBA, última semana');
}

// ---------- Futebol ----------
async function futebol() {
  const { prepararJogos, rodar, PADRAO } = await import('../engine/futebol/modelo.mjs');
  const { coeficienteDe } = await import('../engine/futebol/coeficiente.mjs');
  const { LIGAS } = await import('../engine/futebol/competicoes.mjs');
  const { poissonRandom } = await import('../engine/futebol/nucleo.mjs');
  const jogos = prepararJogos(ler('futebol/jogos.csv'));
  const times = Object.fromEntries(lerCsv(ler('futebol/times.csv')).map((t) => [t.id, t]));
  const { previsoes } = rodar(jogos, PADRAO, { coeficiente: coeficienteDe(lerCsv(ler('futebol/coeficientes.csv')), times) });
  const prev = new Map(previsoes.map((p) => [p.jogo.id, p]));
  const odds = new Map();
  if (existsSync(new URL('../data/futebol/fd.csv', import.meta.url))) for (const r of lerCsv(ler('futebol/fd.csv'))) {
    if (!r.casa_id || !r.odd_c) continue;
    const q = [1 / +r.odd_c, 1 / +r.odd_e, 1 / +r.odd_f], s = q[0] + q[1] + q[2];
    odds.set(`${r.casa_id}|${r.fora_id}|${r.temporada}`, (q[0] + q[1] / 2) / s);
  }
  const rnd = mulberry32(1);
  const logit = (p) => Math.log(p / (1 - p)) / LN;

  // Sorteia o resto de um grupo ou liga e devolve a situação de cada clube. faixa(pos) = o que a
  // posição vale; quem termina sempre na mesma faixa não joga por nada.
  function situacoes(clubes, feitos, faltam, faixa, h2hAntes) {
    const ix = Object.fromEntries(clubes.map((c, i) => [c, i])), T = clubes.length;
    const base = { p: new Int32Array(T), s: new Int32Array(T), h: new Float64Array(T * T) };
    const por = (x, a, b, ga, gb) => {
      const pa = ga > gb ? 3 : ga === gb ? 1 : 0, pb = ga < gb ? 3 : ga === gb ? 1 : 0;
      x.p[a] += pa; x.p[b] += pb; x.s[a] += ga - gb; x.s[b] += gb - ga;
      x.h[a * T + b] += pa + (ga - gb) / 100; x.h[b * T + a] += pb + (gb - ga) / 100;
    };
    for (const j of feitos) por(base, ix[j.casa], ix[j.fora], j.gc, j.gf);
    const rs = clubes.map(() => new Set());
    for (let i = 0; i < N; i++) {
      const x = { p: base.p.slice(), s: base.s.slice(), h: base.h.slice() }, z = clubes.map(() => rnd());
      for (const j of faltam) por(x, ix[j.casa], ix[j.fora], poissonRandom(1.5, rnd), poissonRandom(1.3, rnd));
      const dir = clubes.map((_, a) => { let v = 0; if (h2hAntes) for (let b = 0; b < T; b++) if (b !== a && x.p[a] === x.p[b]) v += x.h[a * T + b]; return v; });
      clubes.map((_, a) => a).sort((a, b) => x.p[b] - x.p[a] || dir[b] - dir[a] || x.s[b] - x.s[a] || z[b] - z[a]).forEach((k, p) => rs[k].add(faixa(p + 1)));
    }
    return (c) => { const r = rs[ix[c]]; return r.size > 1 ? 'joga' : [...r][0]; };
  }

  const juntar = (obs, j, sit) => {
    const p = prev.get(j.id);
    const pc = p.pH + p.pD / 2, m = j.gc - j.gf, mk = odds.get(`${j.casa}|${j.fora}|${j.temporada}`);
    obs.push({ comp: j.comp, temporada: j.temporada, sit, diff: { modelo: logit(pc), ...(mk ? { mercado: logit(mk) } : {}) }, res: m > 0 ? 1 : m < 0 ? 0 : 0.5, margem: m, esperado: p.lC - p.lF });
  };
  const saldo = (obs, cl) => {
    const g = ols(obs.map((o) => [1, ...cl.map((c) => +(o.sit[0] === c) - +(o.sit[1] === c))]), obs.map((o) => o.margem - o.esperado));
    console.log('  gols de saldo além do esperado: ' + g.slice(1).map((b, i) => `${cl[i]} ${f(b, 2)}`).join(' ; '));
  };

  // Copas da UEFA: fase de grupos (2021–2023) e fase de liga (2024–2025), duas últimas rodadas.
  const uefa = [];
  for (const comp of ['champions', 'europa', 'conference']) for (let t = 2021; t <= 2025; t++) {
    const fase = jogos.filter((j) => j.comp === comp && j.temporada === t && /group-stage|league-phase/.test(j.fase) && j.gc !== null);
    const liga = t >= 2024, grupos = [];
    const visto = new Set();
    for (const c of new Set(fase.flatMap((j) => [j.casa, j.fora]))) {
      if (visto.has(c)) continue;
      const g = new Set([c]);
      for (let n = 0; n !== g.size;) { n = g.size; for (const j of fase) if (g.has(j.casa) || g.has(j.fora)) { g.add(j.casa); g.add(j.fora); } }
      for (const x of g) visto.add(x);
      grupos.push([...g]);
    }
    // 1–2, 3–4, 5–6 e 7–8 não valem a mesma chave, mas todos vão direto às oitavas.
    const faixa = liga ? (p) => (p <= 8 ? 'garantido' : p <= 16 ? 'garantido2' : p <= 24 ? 'garantido3' : 'eliminado')
      : (p) => (p === 1 ? 'garantido' : p === 2 ? 'garantido2' : p === 3 && comp !== 'conference' ? 'garantido3' : 'eliminado');
    for (const g of grupos) {
      const js = fase.filter((j) => g.includes(j.casa)).sort((a, b) => (a.data < b.data ? -1 : 1));
      const porClube = {}, rodada = new Map();
      for (const j of js) { const r = Math.max(porClube[j.casa] ?? 0, porClube[j.fora] ?? 0) + 1; porClube[j.casa] = porClube[j.fora] = r; rodada.set(j.id, r); }
      const R = Math.max(...rodada.values());
      for (const r of [R - 1, R]) {
        const s = situacoes(g, js.filter((j) => rodada.get(j.id) < r), js.filter((j) => rodada.get(j.id) >= r), faixa, !liga);
        const lim = (c) => s(c).replace(/\d/, '');
        for (const j of js.filter((x) => rodada.get(x.id) === r)) juntar(uefa, j, [lim(j.casa), lim(j.fora)]);
      }
    }
  }
  const cu = ['eliminado', 'garantido'];
  for (const [r, l] of [['Champions, duas últimas rodadas da fase de grupos/liga, 2021-22 a 2025-26', uefa.filter((o) => o.comp === 'champions')], ['Champions + Europa League + Conference', uefa]]) { relatorio(l, cu, ['modelo'], r); saldo(l, cu); }

  // Ligas nacionais: seis últimas rodadas. Faixas: título, cada vaga europeia, meio de tabela,
  // rebaixamento. As vagas variam com as copas: uma posição de folga conta como disputa.
  const ligas = [];
  for (const L of LIGAS.filter((x) => !x.playoffs && !x.split)) for (let t = 2021; t <= 2025; t++) {
    const js = jogos.filter((j) => j.comp === L.id && j.temporada === t && j.gc !== null && !/playoff/i.test(j.fase));
    const clubes = [...new Set(js.flatMap((j) => [j.casa, j.fora]))], T = clubes.length, z = L.zonas;
    const conf = z.champions + z.europa + z.conference, reb = (z.rebaixa ?? 4) + 1; // +1: vaga de playoff ou folga
    const faixa = (p) => (p === 1 ? 'campeao' : p <= conf + 1 ? `europa${p <= z.champions ? 1 : p <= z.champions + z.europa ? 2 : p <= conf ? 3 : 4}` : p > T - (z.rebaixa ?? 4) ? 'rebaixado' : p > T - reb ? 'playoff_reb' : 'meio');
    const n = {}, datas = [...new Set(js.map((j) => j.data))].sort();
    const total = 2 * (T - 1);
    for (const d of datas) {
      const hoje = js.filter((j) => j.data === d);
      if (hoje.some((j) => (n[j.casa] ?? 0) >= total - 6)) {
        const s = situacoes(clubes, js.filter((j) => j.data < d), js.filter((j) => j.data >= d), faixa, L.desempate === 'direto');
        const lim = (c) => s(c).replace(/\d/, '');
        for (const j of hoje) if ((n[j.casa] ?? 0) >= total - 6) juntar(ligas, j, [lim(j.casa), lim(j.fora)]);
      }
      for (const j of hoje) { n[j.casa] = (n[j.casa] ?? 0) + 1; n[j.fora] = (n[j.fora] ?? 0) + 1; }
    }
  }
  const cl = ['campeao', 'europa', 'meio', 'rebaixado'];
  relatorio(ligas, cl, ['modelo'], 'Oito ligas nacionais, seis últimas rodadas, 2021-22 a 2025-26');
  saldo(ligas, cl);
}

if (quer('nfl')) await nfl();
if (quer('nba')) await nba();
if (quer('futebol')) await futebol();
