// Modelo da F2: nota da equipe e nota do piloto (contra o companheiro), em TEMPO.
//
// A F2 é monomarca: todo mundo corre com o mesmo carro, então a "equipe" é o acerto, a
// engenharia e a operação, e o piloto pesa mais que na F1. Mesmo desenho da F1 (engine/f1/),
// com três diferenças que a categoria pede:
//   - grid invertido: a sprint larga com os 10 primeiros da classificação ao contrário, então a
//     posição de largada entra na conta do ritmo (`grade`, % da volta por posição no grid);
//   - o grid troca quase inteiro a cada ano: quem estreia herda a nota da F3, se correu lá
//     (`pesoF3`), e o piloto que volta ganha com a experiência (`ganhoAno`);
//   - nada de pistas em dimensões (com carro igual, o efeito de pista por equipe é ruído).
//
// Cada nota é uma diferença em % da volta (menor é melhor), em duas versões:
//   q   volta única (classificação)
//   dc  distância quali→corrida: o ritmo de corrida é q + dc
//
// Previsão do piloto d, da equipe t:  equipe[t][m] + piloto[d][m]   (+ grade · grid, na corrida)
//
// Atualização depois de cada sessão (resíduos centrados na média do grid):
//   equipe += aEquipe · peso · média dos resíduos dos dois carros
//   piloto += aPiloto · peso · (resíduo − média da equipe)
// Abandonos saem da nota e viram uma taxa por piloto e por equipe.

export const PADRAO = {
  aEquipe: 0.1,         // fração do resíduo da equipe que vai para a equipe, por sessão
  aPiloto: 0.06,        // fração do resíduo contra o companheiro que vai para o piloto
  aCruzado: 0.5,        // força com que a corrida mexe na nota de volta única
  aDistancia: 0.03,     // força com que a corrida mexe na distância quali→corrida
  separarQc: true,      // false: uma nota só, quali e corrida com o mesmo peso (modelo base)
  pesoSprint: 0.3,      // peso da sprint na atualização (corrida curta, grid invertido)
  gradeLonga: 0.03,    // % da volta por posição de largada, na corrida longa
  gradeSprint: 0,   // idem na sprint
  regressao: 0.3,       // entre temporadas, a equipe anda essa fração para a média
  regressaoPiloto: 0.4, // idem o piloto
  equipeNova: 0.15,     // equipe nova começa essa % atrás da média
  pilotoNovo: 0.05,     // estreante sem F3 começa essa % atrás da média
  pesoF3: 0.75,            // fração da nota da F3 (contra a média da F3) que o estreante herda
  ganhoAno: 0,          // % que o piloto que volta ganha de um ano para o outro
  limiteResiduo: 1.2,
  sigmaQ: 0.4, sigmaC: 0.65, rho: 0.5, // ruído de fim de semana (ajustado no backtest)
  sigmaVR: 0.3,         // ruído da volta mais rápida (ponto extra)
  sigma0: 0.08,         // incerteza da equipe antes da temporada
  sigmaPiloto0: 0.05,   // incerteza do piloto antes da temporada (encolhe com as sessões)
  sigmaDeriva: 0.02,    // passeio aleatório da equipe por rodada (forma que muda no ano)
  sigmaDerivaPiloto: 0.16, // idem do piloto (ajustado na chance do campeão de 2019 a 2026)
  aAbandono: 0.06,      // média móvel da taxa de abandono, por largada
  abandonoLiga: 0.08
};

export function novoEstado(p = PADRAO) {
  return { p, equipe: {}, piloto: {}, temporada: null, f3: null, residuos: { q: [], longa: [], sprint: [] } };
}

export function equipeDe(estado, t) {
  return (estado.equipe[t] ??= { q: estado.p.equipeNova, dc: 0, aband: estado.p.abandonoLiga, ultima: null });
}

// Piloto novo: herda a nota da F3 (se `estado.f3` traz o piloto) ou começa `pilotoNovo` atrás.
export function pilotoDe(estado, d) {
  if (!estado.piloto[d]) {
    const f3 = estado.f3?.[d];
    const q = estado.p.pilotoNovo + (f3 ? estado.p.pesoF3 * f3.q : 0);
    estado.piloto[d] = { q, dc: 0, aband: estado.p.abandonoLiga, sessoes: 0, largadas: 0, f3: !!f3 };
  }
  return estado.piloto[d];
}

// Ritmo previsto (em % da volta, menor é melhor) na sessão m ∈ {q, c}.
export function prever(estado, d, t, m) {
  const e = equipeDe(estado, t), pi = pilotoDe(estado, d);
  return e.q + pi.q + (m === 'c' && estado.p.separarQc ? e.dc + pi.dc : 0);
}

// Começo de temporada: a equipe anda para a média; o piloto que volta ganha `ganhoAno`; as
// notas dos pilotos são recentradas na média de quem já correu.
export function virarTemporada(estado, temporada) {
  if (estado.temporada === temporada) return;
  const { p } = estado;
  const es = Object.values(estado.equipe).filter((e) => e.ultima === estado.temporada);
  if (es.length) {
    const m = es.reduce((s, e) => s + e.q, 0) / es.length;
    for (const e of es) { e.q = (e.q - m) * (1 - p.regressao); e.dc *= 1 - p.regressao; }
  }
  const ps = Object.values(estado.piloto).filter((x) => x.sessoes > 0);
  if (ps.length) {
    const mp = ps.reduce((s, x) => s + x.q, 0) / ps.length;
    for (const x of Object.values(estado.piloto)) {
      x.q = (x.q - mp) * (1 - p.regressaoPiloto);
      x.dc *= 1 - p.regressaoPiloto;
      if (x.sessoes > 0) x.q -= p.ganhoAno;
    }
  }
  estado.temporada = temporada;
}

const media = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// Efeito do grid na corrida: posições atrás da média do grid × grade.
export function efeitoGrid(estado, tipo, grid, mediaGrid) {
  if (grid == null) return 0;
  return (tipo === 'sprint' ? estado.p.gradeSprint : estado.p.gradeLonga) * (grid - mediaGrid);
}

// Atualiza com uma sessão: `s` = { tipo: q|sprint|longa, obs: [{ piloto, equipe, gap, grid }] }.
export function atualizarSessao(estado, s, registrar = false) {
  const { p } = estado;
  const validos = s.obs.filter((o) => o.gap != null);
  if (validos.length < 6) return;
  const m = s.tipo === 'q' ? 'q' : 'c';
  const peso = s.tipo === 'sprint' ? p.pesoSprint : 1;
  const grids = validos.map((o) => o.grid).filter((g) => g != null);
  const mg = grids.length ? media(grids) : 0;
  const prev = validos.map((o) => prever(estado, o.piloto, o.equipe, m) + (m === 'c' ? efeitoGrid(estado, s.tipo, o.grid, mg) : 0));
  const brutos = validos.map((o, i) => o.gap - prev[i]);
  const mu = media(brutos);
  const res = brutos.map((r) => Math.max(-p.limiteResiduo, Math.min(p.limiteResiduo, r - mu)));
  if (registrar) validos.forEach((o, i) => estado.residuos[s.tipo === 'q' ? 'q' : s.tipo].push({ piloto: o.piloto, r: res[i], grid: o.grid == null ? null : o.grid - mg }));

  const porEquipe = {};
  validos.forEach((o, i) => (porEquipe[o.equipe] ??= []).push(i));
  const fQ = m === 'q' ? 1 : p.separarQc ? p.aCruzado : 1;
  const fDc = m === 'c' && p.separarQc ? p.aDistancia : 0;
  for (const [t, idx] of Object.entries(porEquipe)) {
    const R = media(idx.map((i) => res[i]));
    const e = equipeDe(estado, t);
    e.ultima = estado.temporada;
    e.q += p.aEquipe * fQ * peso * R;
    e.dc += fDc * peso * R;
    if (idx.length < 2) {
      // sem companheiro com tempo: o piloto leva uma parte pequena do resíduo inteiro
      const pi = pilotoDe(estado, validos[idx[0]].piloto);
      pi.q += 0.5 * p.aPiloto * fQ * peso * R; pi.sessoes++;
      continue;
    }
    for (const i of idx) {
      const pi = pilotoDe(estado, validos[i].piloto);
      const dif = res[i] - R;
      pi.q += p.aPiloto * fQ * peso * dif;
      pi.dc += (p.aPiloto * fDc / p.aEquipe) * peso * dif;
      pi.sessoes++;
    }
  }
}

// Abandonos: sem o motivo na fonte, a taxa vale metade para o piloto e metade para a equipe.
export function atualizarAbandonos(estado, s) {
  const a = estado.p.aAbandono;
  for (const o of s.obs) {
    if (o.situacao === 'DNS' || o.situacao === 'DSQ') continue;
    const x = o.situacao === 'DNF' ? 1 : 0;
    const e = equipeDe(estado, o.equipe), pi = pilotoDe(estado, o.piloto);
    e.aband += a * (x - e.aband);
    pi.aband += a * (x - pi.aband);
    pi.largadas++;
  }
}

export const chanceAbandono = (estado, d, t) => (equipeDe(estado, t).aband + pilotoDe(estado, d).aband) / 2;

// Processa uma rodada já disputada (todas as sessões, na ordem).
export function processarRodada(estado, r, registrar = false) {
  virarTemporada(estado, r.temporada);
  for (const s of r.sessoes) {
    atualizarSessao(estado, s, registrar);
    if (s.tipo !== 'q' && !s.cancelada) atualizarAbandonos(estado, s);
  }
}

// Replay de uma lista de rodadas. `antes(estado, rodada)` roda antes de cada uma (backtest).
// `f3` = notas da F3 por piloto ({ id: { q } }, contra a média), para os estreantes; ou uma
// função (data da rodada) → notas, chamada antes de cada rodada (veja `notasF3AteData`).
export function replay(rodadas, p = PADRAO, { antes = null, f3 = null, registrar = false } = {}) {
  const estado = novoEstado(p);
  for (const r of rodadas) {
    estado.f3 = typeof f3 === 'function' ? f3(r.data) : f3;
    if (antes) antes(estado, r);
    processarRodada(estado, r, registrar);
  }
  return estado;
}

// Notas da F3: o mesmo modelo rodado na F3, devolvendo cada piloto pela nota (q + metade do
// dc) contra a média do último ano em que correu. `ate` = data limite (para o backtest não
// olhar o futuro).
export function notasF3(rodadasF3, p = PADRAO, ate = '9999') {
  const estado = replay(rodadasF3.filter((r) => r.data < ate), { ...p, pesoF3: 0, ganhoAno: 0 });
  const porAno = {};
  const ultimo = {};
  for (const r of rodadasF3.filter((x) => x.data < ate)) for (const s of r.sessoes) for (const o of s.obs) ultimo[o.piloto] = r.temporada;
  for (const [d, t] of Object.entries(ultimo)) (porAno[t] ??= []).push(d);
  const notas = {};
  for (const ds of Object.values(porAno)) {
    const vs = ds.map((d) => estado.piloto[d]).filter((x) => x?.sessoes > 0);
    if (!vs.length) continue;
    const m = media(vs.map((x) => x.q + x.dc / 2));
    for (const d of ds) {
      const x = estado.piloto[d];
      if (x?.sessoes >= 6) notas[d] = { q: x.q + x.dc / 2 - m, sessoes: x.sessoes };
    }
  }
  return notas;
}

// Notas da F3 só com as rodadas da F3 antes de cada data (recalculadas quando entra rodada
// nova da F3), para o replay da F2 nunca olhar o futuro.
export function notasF3AteData(rodadasF3, p = PADRAO) {
  const cache = new Map();
  return (data) => {
    const k = rodadasF3.filter((r) => r.data < data).length;
    if (!cache.has(k)) cache.set(k, notasF3(rodadasF3, p, data));
    return cache.get(k);
  };
}
