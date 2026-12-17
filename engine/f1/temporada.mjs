// Monte Carlo da F1: cada GP (quali, sprint e corrida) e a temporada inteira, com o carro
// evoluindo durante o ano. Roda no Node (projeção) e no navegador (worker do "e se").
import { mulberry32, normal } from '../rng.mjs';
import { prever, carroDe, pilotoDe, linhagem, chanceCaos, ANOS_REGRA } from './modelo.mjs';
import { simularCorridaVoltas } from './voltas.mjs';

export const PONTOS_CORRIDA = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const PONTOS_SPRINT = [8, 7, 6, 5, 4, 3, 2, 1];

// Um GP. `entrantes` = [{ piloto, equipe }]; `desvio` = { equipeLinhagem: % } soma ao carro
// (evolução sorteada da temporada e ajustes do "e se"). `fixo` = pilotos nas primeiras
// posições da corrida, na ordem (o "e se" de resultado).
export function simularGP(estado, entrantes, circ, rnd, { desvio = {}, fixo = null, sprint = false, registro = null } = {}) {
  const { sigmaQ, rho } = estado.p;
  const n = entrantes.length;
  // corrida caótica (chuva, safety car, bandeira vermelha), na chance histórica da pista
  // (o sorteio acontece sempre, para a sequência aleatória não depender dos parâmetros)
  const pc = estado.caos ? chanceCaos(estado, circ) : 0;
  const caos = rnd() < pc;
  const sigmaC = estado.p.sigmaC * (caos ? estado.p.caosRuido : 1);
  const fAband = caos ? estado.p.caosAbandono : 1;
  const base = entrantes.map((e) => {
    const dv = desvio[linhagem(e.equipe)] ?? 0;
    return {
      e, mq: prever(estado, e.piloto, e.equipe, circ, 'q') + dv, mc: prever(estado, e.piloto, e.equipe, circ, 'c') + dv,
      pAband: carroDe(estado, e.equipe).quebra + pilotoDe(estado, e.piloto).batida
    };
  });
  const pv = estado.p.motorVoltas && estado.pistasVoltas?.[circ];
  // classificação em três etapas (Q1, Q2, Q3; na sprint, SQ1–SQ3): cada etapa é uma volta
  // nova, com uma parte da forma comum ao dia; as duas primeiras cortam os mais lentos
  const classificar = (eq, reg) => {
    const corte = Math.max(0, Math.round((n - 10) / 2));
    let vivos = [...Array(n).keys()];
    const fim = [], etapas = [];
    for (let s = 0; s < 3; s++) {
      const t = {};
      for (const i of vivos) t[i] = base[i].mq + sigmaQ * (RQ * eq[i] + RQ2 * normal(rnd));
      const ord = [...vivos].sort((a, b) => t[a] - t[b]);
      etapas.push(ord.map((i) => [i, t[i]]));
      const sai = s < 2 && corte ? ord.slice(ord.length - corte) : s === 2 ? ord : [];
      fim.unshift(...sai);
      vivos = ord.slice(0, ord.length - sai.length);
    }
    if (reg) reg.etapas = etapas;
    return fim;
  };
  const sessao = (comQuali) => {
    const eq = base.map(() => normal(rnd));
    const regQ = registro ? {} : null;
    const ordemQ = classificar(eq, regQ);
    if (registro) registro[comQuali ? 'quali' : 'sprintQuali'] = regQ.etapas;
    if (pv) {
      // volta a volta: ritmo em segundos (nota de corrida × tempo de volta) mais a forma do
      // fim de semana, ligada à da quali
      const mediaC = base.reduce((s, b) => s + b.mc, 0) / n;
      const sf = estado.p.sigmaForma;
      const grid = []; ordemQ.forEach((i, k) => { grid[i] = k; });
      const carros = base.map((b, i) => ({
        ritmo: ((b.mc - mediaC) / 100) * pv.tempo + sf * (rho * eq[i] + Math.sqrt(1 - rho * rho) * normal(rnd)),
        grid: grid[i], quebra: carroDe(estado, b.e.equipe).quebra * fAband * (comQuali ? 1 : 0.4),
        batida: pilotoDe(estado, b.e.piloto).batida * fAband * (comQuali ? 1 : 0.4),
        paradaLenta: estado.paradaLenta?.[linhagem(b.e.equipe)] ?? 0.05
      }));
      const pista = { ...pv, chuva: rnd() < pv.chuva, scAleatorio: pv.sc_aleatorio, vscAleatorio: pv.vsc_aleatorio ?? 0 };
      if (!comQuali) { pista.voltas = Math.round(pv.voltas / 3); pista.paradas = 0; }
      const reg = registro ? (comQuali ? registro.corrida = {} : registro.sprint = {}) : null;
      const r = simularCorridaVoltas(carros, pista, rnd, undefined, reg);
      if (reg) reg.chuva = pista.chuva;
      return { ordemQ, ordem: r.ordem, chegaram: r.chegaram, eventos: r.eventos, chuva: pista.chuva };
    }
    const ritmo = base.map((b, i) => b.mc + sigmaC * (rho * eq[i] + Math.sqrt(1 - rho * rho) * normal(rnd)));
    const fora = base.map((b) => rnd() < b.pAband * fAband * (comQuali ? 1 : 0.4));
    const chegam = [...Array(n).keys()].filter((i) => !fora[i]).sort((a, b) => ritmo[a] - ritmo[b]);
    const abandonos = [...Array(n).keys()].filter((i) => fora[i]);
    return { ordemQ, ordem: [...chegam, ...abandonos], chegaram: chegam.length };
  };
  const corrida = sessao(true);
  if (fixo?.length) {
    const idx = fixo.map((d) => entrantes.findIndex((e) => e.piloto === d)).filter((i) => i >= 0);
    corrida.ordem = [...idx, ...corrida.ordem.filter((i) => !idx.includes(i))];
    corrida.chegaram = Math.max(corrida.chegaram, idx.length);
  }
  const sp = sprint ? sessao(false) : null;
  return { pole: corrida.ordemQ[0], corrida, sprint: sp, caos, eventos: corrida.eventos ?? null, chuva: corrida.chuva ?? null };
}

// Um GP sorteado para mostrar na tela: Q1, Q2 e Q3 (com a diferença para o mais rápido de
// cada etapa, em segundos), e a corrida volta a volta: grid, ordem, diferença para o líder e
// pneu de cada carro a cada volta, bandeiras e lances (paradas, erros, batidas, quebras,
// ultrapassagens). Com `sprint`, também a classificação e a corrida sprint. Índices trocados
// pelos ids dos pilotos. `desvio` = { equipeLinhagem: % } (ajustes).
export function corridaVoltaAVolta(estado, entrantes, circ, { semente = 1, desvio = {}, sprint = false } = {}) {
  const pv = estado.p.motorVoltas && estado.pistasVoltas?.[circ];
  if (!pv) return null;
  const reg = {};
  simularGP(estado, entrantes, circ, mulberry32(semente), { desvio, registro: reg, sprint });
  const id = (i) => entrantes[i].piloto;
  const volta = pv.tempo / 1.07; // volta de classificação ≈ 7% mais rápida que a de corrida
  const etapas = (es) => es.map((e) => e.map(([i, t]) => [id(i), +(((t - e[0][1]) / 100) * volta).toFixed(3)]));
  const corrida = (r) => ({
    chuva: r.chuva, grid: r.grid.map(id),
    plano: Object.fromEntries(r.plano.map((k, i) => [id(i), k])),
    voltas: r.voltas.map((x) => ({
      v: x.v, ordem: x.ordem.map(id), dif: x.dif, pneus: x.pneus, bandeira: x.bandeira,
      lances: x.lances.map((l) => ({ ...l, i: l.i != null ? id(l.i) : undefined, j: l.j != null ? id(l.j) : undefined }))
    }))
  });
  return {
    quali: etapas(reg.quali), corrida: corrida(reg.corrida),
    sprintQuali: reg.sprintQuali ? etapas(reg.sprintQuali) : null, sprint: reg.sprint ? corrida(reg.sprint) : null
  };
}

const RQ = Math.sqrt(0.75), RQ2 = Math.sqrt(0.25); // parte da volta de quali comum às três etapas

const zeros = (n) => new Array(n).fill(0);

// Evolução dos carros entre um GP e o seguinte: passo aleatório (desenvolvimento) e, com
// `convergencia` > 0, cada carro devolve essa fração da distância para a média do pelotão
// (quem está atrás alcança). `base` = ritmo de cada equipe pela nota, `desvio` = o sorteado.
function evoluir(estado, equipes, base, desvio, rnd) {
  const { sigmaDeriva, convergencia = 0 } = estado.p;
  if (convergencia) {
    const media = equipes.reduce((a, t) => a + base[t] + desvio[t], 0) / equipes.length;
    for (const t of equipes) desvio[t] -= convergencia * (base[t] + desvio[t] - media);
  }
  for (const t of equipes) desvio[t] += sigmaDeriva * normal(rnd);
}
// incerteza do carro antes da temporada (maior no 1º ano de regulamento novo)
const sigmaInicial = (estado) => (ANOS_REGRA.has(estado.temporada) ? estado.p.sigma0Regra ?? estado.p.sigma0 : estado.p.sigma0);
const ritmoBase = (estado, equipes) => Object.fromEntries(equipes.map((t) => { const c = carroDe(estado, t); return [t, c.q + c.dc / 2]; }));

// Temporada inteira. `eventos` = GPs da temporada (com ou sem resultado), `entrantes` = grid
// para os GPs que faltam. `escolhas` = { idGP: [piloto1, piloto2, ...] }; `ajustes` =
// { equipe: % } (negativo = carro mais rápido).
// Com `rastro: true` (use n = 1), devolve também `rastro`: uma temporada sorteada GP a GP
// (sortearTemporada, com a mesma semente), para a seção "Uma temporada".
export function simularTemporada(estado, eventos, entrantes, { n = 10000, semente = 2027, escolhas = {}, ajustes = {}, rastro = false } = {}) {
  if (rastro) {
    const r = sortearTemporada(estado, eventos, entrantes, { semente, escolhas, ajustes });
    return { ...simularTemporada(estado, eventos, entrantes, { n, semente, escolhas, ajustes }), rastro: r };
  }
  const rnd = mulberry32(semente);
  const nP = entrantes.length;
  const idxP = Object.fromEntries(entrantes.map((e, i) => [e.piloto, i]));
  const equipes = [...new Set(entrantes.map((e) => linhagem(e.equipe)))];
  const idxE = Object.fromEntries(equipes.map((t, i) => [t, i]));
  const eqDe = entrantes.map((e) => idxE[linhagem(e.equipe)]);

  // pontos já marcados
  const ptsBase = zeros(nP), vitBase = zeros(nP), podBase = zeros(nP), poleBase = zeros(nP), ptsEqBase = zeros(equipes.length);
  const feitos = eventos.filter((ev) => ev.corrida);
  for (const ev of feitos) {
    const pole = (ev.quali ?? []).find((r) => r.posicao === 1);
    if (pole && idxP[pole.piloto] != null) poleBase[idxP[pole.piloto]]++;
    for (const r of ev.corrida) if (r.posicao <= 3 && idxP[r.piloto] != null) podBase[idxP[r.piloto]]++;
    for (const s of [ev.corrida, ev.sprint_res]) {
      for (const r of s ?? []) {
        const t = idxE[linhagem(r.equipe)];
        if (t != null) ptsEqBase[t] += r.pontos;
        if (idxP[r.piloto] == null) continue;
        ptsBase[idxP[r.piloto]] += r.pontos;
        if (s === ev.corrida && r.posicao === 1) vitBase[idxP[r.piloto]]++;
      }
    }
  }
  const futuros = eventos.filter((ev) => !ev.corrida);
  const sigmaIni = sigmaInicial(estado) / Math.sqrt(1 + feitos.length / 4);

  const nG = futuros.length;
  const gp = futuros.map(() => ({ vit: zeros(nP), pod: zeros(nP), pts: zeros(nP), pole: zeros(nP), posMedia: zeros(nP), sc: 0, vermelha: 0, chuva: 0, ult: 0, aband: 0 }));
  const posCamp = entrantes.map(() => zeros(nP));
  const posCampE = equipes.map(() => zeros(equipes.length));
  const somaPts = zeros(nP), somaVit = zeros(nP), somaPtsE = zeros(equipes.length);
  const titulo = zeros(nP), tituloE = zeros(equipes.length);
  const base = ritmoBase(estado, equipes);

  for (let s = 0; s < n; s++) {
    const desvio = {};
    for (const t of equipes) desvio[t] = (ajustes[t] ?? 0) + sigmaIni * normal(rnd);
    const pts = ptsBase.slice(), vit = vitBase.slice(), ptsE = ptsEqBase.slice();
    for (let g = 0; g < nG; g++) {
      const ev = futuros[g];
      evoluir(estado, equipes, base, desvio, rnd);
      const r = simularGP(estado, entrantes, ev.circuito, rnd, { desvio, fixo: escolhas[ev.id], sprint: ev.sprint });
      const G = gp[g];
      G.pole[r.pole]++;
      if (r.eventos) { G.sc += r.eventos.sc > 0 ? 1 : 0; G.vermelha += r.eventos.vermelha > 0 ? 1 : 0; G.ult += r.eventos.ultrapassagens; }
      G.chuva += r.chuva ? 1 : 0;
      G.aband += nP - r.corrida.chegaram;
      r.corrida.ordem.forEach((i, pos) => {
        G.posMedia[i] += pos + 1;
        if (pos === 0) { G.vit[i]++; vit[i]++; }
        if (pos < 3) G.pod[i]++;
        if (pos < 10 && pos < r.corrida.chegaram) {
          G.pts[i]++; pts[i] += PONTOS_CORRIDA[pos]; ptsE[eqDe[i]] += PONTOS_CORRIDA[pos];
        }
      });
      if (r.sprint) r.sprint.ordem.forEach((i, pos) => {
        if (pos < 8 && pos < r.sprint.chegaram) { pts[i] += PONTOS_SPRINT[pos]; ptsE[eqDe[i]] += PONTOS_SPRINT[pos]; }
      });
    }
    const ordem = [...Array(nP).keys()].sort((a, b) => pts[b] - pts[a] || vit[b] - vit[a] || rnd() - 0.5);
    ordem.forEach((i, pos) => posCamp[i][pos]++);
    titulo[ordem[0]]++;
    const ordemE = [...equipes.keys()].sort((a, b) => ptsE[b] - ptsE[a] || rnd() - 0.5);
    ordemE.forEach((t, pos) => posCampE[t][pos]++);
    tituloE[ordemE[0]]++;
    for (let i = 0; i < nP; i++) { somaPts[i] += pts[i]; somaVit[i] += vit[i]; }
    for (let t = 0; t < equipes.length; t++) somaPtsE[t] += ptsE[t];
  }

  const f = (x) => x / n;
  return {
    n,
    pilotos: entrantes.map((e, i) => ({
      piloto: e.piloto, equipe: e.equipe, pontos_atuais: ptsBase[i], vitorias_atuais: vitBase[i],
      pontos: f(somaPts[i]), vitorias: f(somaVit[i]), titulo: f(titulo[i]),
      // poles e pódios esperados: os já feitos + a soma das chances de cada GP que falta
      poles_atuais: poleBase[i], podios_atuais: podBase[i],
      poles: poleBase[i] + gp.reduce((a, G) => a + G.pole[i], 0) / n,
      podios: podBase[i] + gp.reduce((a, G) => a + G.pod[i], 0) / n,
      top3: f(posCamp[i][0] + posCamp[i][1] + posCamp[i][2]), posicoes: posCamp[i].map(f)
    })),
    equipes: equipes.map((t, i) => ({
      equipe: t, pontos_atuais: ptsEqBase[i], pontos: f(somaPtsE[i]), titulo: f(tituloE[i]), posicoes: posCampE[i].map(f)
    })),
    gps: futuros.map((ev, g) => ({
      id: ev.id, safety_car: f(gp[g].sc), bandeira_vermelha: f(gp[g].vermelha), chuva: f(gp[g].chuva),
      ultrapassagens: f(gp[g].ult), abandonos: f(gp[g].aband),
      pilotos: entrantes.map((e, i) => ({
        piloto: e.piloto, vitoria: f(gp[g].vit[i]), podio: f(gp[g].pod[i]), pontos: f(gp[g].pts[i]),
        pole: f(gp[g].pole[i]), pos_media: f(gp[g].posMedia[i])
      }))
    }))
  };
}

// Uma temporada sorteada, GP a GP (o botão "Simular" da aba): ordem de chegada de cada GP
// que falta e a classificação final que sai dela.
export function sortearTemporada(estado, eventos, entrantes, { semente = 1, escolhas = {}, ajustes = {} } = {}) {
  const rnd = mulberry32(semente);
  const equipes = [...new Set(entrantes.map((e) => linhagem(e.equipe)))];
  const pts = {}, vit = {}, pod = {}, ptsE = {};
  for (const e of entrantes) { pts[e.piloto] = 0; vit[e.piloto] = 0; pod[e.piloto] = 0; }
  for (const t of equipes) ptsE[t] = 0;
  const somar = (piloto, equipe, p) => {
    if (pts[piloto] == null) return;
    pts[piloto] += p;
    ptsE[linhagem(equipe)] = (ptsE[linhagem(equipe)] ?? 0) + p;
  };
  for (const ev of eventos.filter((x) => x.corrida)) {
    for (const r of ev.corrida) {
      somar(r.piloto, r.equipe, r.pontos);
      if (r.tipo === 'chegou' && r.posicao === 1 && vit[r.piloto] != null) vit[r.piloto]++;
      if (r.tipo === 'chegou' && r.posicao <= 3 && pod[r.piloto] != null) pod[r.piloto]++;
    }
    for (const r of ev.sprint_res ?? []) somar(r.piloto, r.equipe, r.pontos);
  }
  const feitos = eventos.filter((x) => x.corrida).length;
  const desvio = {};
  const sigmaIni = sigmaInicial(estado) / Math.sqrt(1 + feitos / 4);
  for (const t of equipes) desvio[t] = (ajustes[t] ?? 0) + sigmaIni * normal(rnd);
  const gps = [];
  const base = ritmoBase(estado, equipes);
  for (const ev of eventos.filter((x) => !x.corrida)) {
    evoluir(estado, equipes, base, desvio, rnd);
    const r = simularGP(estado, entrantes, ev.circuito, rnd, { desvio, fixo: escolhas[ev.id], sprint: ev.sprint });
    const ordem = r.corrida.ordem.map((i) => entrantes[i].piloto);
    r.corrida.ordem.forEach((i, pos) => {
      const e = entrantes[i];
      if (pos < 10 && pos < r.corrida.chegaram) somar(e.piloto, e.equipe, PONTOS_CORRIDA[pos]);
      if (pos === 0) vit[e.piloto]++;
      if (pos < 3) pod[e.piloto]++;
    });
    if (r.sprint) r.sprint.ordem.forEach((i, pos) => {
      if (pos < 8 && pos < r.sprint.chegaram) somar(entrantes[i].piloto, entrantes[i].equipe, PONTOS_SPRINT[pos]);
    });
    gps.push({
      id: ev.id, pole: entrantes[r.pole].piloto, podio: ordem.slice(0, 3),
      abandonos: r.corrida.ordem.slice(r.corrida.chegaram).map((i) => entrantes[i].piloto),
      safety_car: r.eventos?.sc ?? 0, bandeira_vermelha: r.eventos?.vermelha ?? 0, chuva: !!r.chuva,
      ultrapassagens: r.eventos?.ultrapassagens ?? null,
      sprint: r.sprint ? entrantes[r.sprint.ordem[0]].piloto : null
    });
  }
  const pilotos = entrantes.map((e) => ({ piloto: e.piloto, equipe: linhagem(e.equipe), pontos: pts[e.piloto], vitorias: vit[e.piloto], podios: pod[e.piloto] }))
    .sort((a, b) => b.pontos - a.pontos || b.vitorias - a.vitorias);
  const tabelaE = equipes.map((t) => ({ equipe: t, pontos: ptsE[t] })).sort((a, b) => b.pontos - a.pontos);
  return { gps, pilotos, equipes: tabelaE };
}
