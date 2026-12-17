// Modelo da F1: nota do carro (equipe) e nota do piloto (contra o companheiro), em TEMPO.
//
// Cada nota é uma diferença em % da volta (menor é melhor), em duas versões:
//   q   volta única (classificação)
//   dc  distância quali→corrida: o ritmo de corrida é q + dc
// A quali mexe em q; a corrida mexe em dc e um pouco em q (aCruzado). Assim o carro que rende
// mais no treino que na prova aparece como dc positivo.
//
// Previsão do piloto d, da equipe t, na pista p:
//   carro[t][m] + piloto[d][m] + Σk peso[t][k] · pista[p][k]
// em que a pista é um vetor de 4 dimensões padronizadas (aceleração total, curvas lentas,
// curvas rápidas, rua) e o peso é quanto aquele carro ganha ou perde com cada uma.
//
// Atualização depois de cada sessão (resíduos centrados na média do grid):
//   carro   += aCarro · peso · média dos resíduos dos dois carros     (rápido)
//   piloto  += aPiloto · peso · (resíduo − média da equipe)            (devagar)
//   pesos   += aPista · peso · média da equipe · pista
// Abandonos saem da nota e alimentam duas taxas: quebra (equipe) e batida (piloto).

export const DIMENSOES = ['aceleracao', 'lentas', 'rapidas', 'rua'];
export const NOMES_DIMENSOES = { aceleracao: 'Aceleração total', lentas: 'Curvas lentas', rapidas: 'Curvas rápidas', rua: 'Rua' };

export const PADRAO = {
  aCarro: 0.25,         // fração do resíduo da equipe que vai para o carro, por sessão
  aCruzado: 0.45,       // força com que a corrida mexe na nota de volta única
  aDistancia: 0.03,     // força com que a corrida mexe na distância quali→corrida
  aPiloto: 0.1,         // fração do resíduo contra o companheiro que vai para o piloto
  aPista: 0.006,        // aprendizado dos pesos de pista
  usarPista: true,
  pistaNaCorrida: 0.5,  // fração do efeito de pista que vale na corrida (na quali vale inteiro)
  separarQc: true,      // false: uma nota só, quali e corrida com o mesmo peso (modelo base)
  regressao: 0.3,       // entre temporadas, o carro anda essa fração para a média
  regressaoRegra: 0.7,  // idem em ano de regulamento novo
  regressaoPista: 0.5,
  carroNovo: 0.6,       // equipe nova começa essa % atrás da média
  pilotoNovo: 0.15,     // estreante começa essa % atrás do companheiro médio
  limiteResiduo: 1.5,
  sigmaQ: 0.42, sigmaC: 0.5, rho: 0.25, // ruído de fim de semana (ajustado no backtest)
  sigma0: 0.2,          // incerteza da nota do carro antes da temporada
  sigmaDeriva: 0.035,  // passeio aleatório do carro por GP (desenvolvimento)
  convergencia: 0.0075, // fração da distância para a média do pelotão que cada carro tira por GP
                       // (medida na quali 2014–2026; ligada a pedido do Henrique, backtest empata)
  sigma0Regra: 0.2,    // incerteza antes da temporada no 1º ano de um regulamento novo
  caosRuido: 1,         // corrida caótica sorteada: ruído de corrida ×caosRuido
  caosAbandono: 1,      // e chance de abandono ×caosAbandono (1 = sem efeito)
  caosLimiar: 0.03,     // perturbação a partir da qual a corrida conta como caótica
  motorVoltas: true,    // corrida simulada volta a volta quando o estado traz pistasVoltas (engine/f1/voltas.mjs)
  sigmaForma: 0.35,     // s/volta: forma do carro no fim de semana, no volta a volta
  aAbandono: 0.03,      // média móvel das taxas de quebra e de batida, por largada
  quebraLiga: 0.06, batidaLiga: 0.035
};

export const ANOS_REGRA = new Set([2014, 2017, 2022, 2026]);

// Linhagem das equipes: a nota segue o time quando ele muda de nome.
export const LINHAGEM = {
  toro_rosso: 'rb', alphatauri: 'rb', rb: 'rb',
  force_india: 'aston_martin', racing_point: 'aston_martin', aston_martin: 'aston_martin',
  lotus_f1: 'alpine', renault: 'alpine', alpine: 'alpine',
  sauber: 'audi', alfa: 'audi', audi: 'audi',
  marussia: 'manor', manor: 'manor'
};
export const linhagem = (t) => LINHAGEM[t] ?? t;

export function novoEstado(p = PADRAO, pistas = {}) {
  return { p, carro: {}, piloto: {}, pistas, temporada: null, residuos: { q: [], c: [], par: [] }, caos: {} };
}

const vetorPista = (estado, circ) => estado.pistas[circ] ?? [0, 0, 0, 0];

export function carroDe(estado, t) {
  const k = linhagem(t);
  return (estado.carro[k] ??= { q: estado.p.carroNovo, dc: 0, w: [0, 0, 0, 0], quebra: estado.p.quebraLiga, largadas: 0 });
}
export function pilotoDe(estado, d) {
  return (estado.piloto[d] ??= { q: estado.p.pilotoNovo, dc: 0, batida: estado.p.batidaLiga, largadas: 0, sessoes: 0 });
}

export function efeitoPista(estado, t, circ) {
  if (!estado.p.usarPista) return 0;
  const w = carroDe(estado, t).w, x = vetorPista(estado, circ);
  return w[0] * x[0] + w[1] * x[1] + w[2] * x[2] + w[3] * x[3];
}

// Ritmo previsto (em % da volta, menor é melhor) na sessão m ∈ {q, c}. A nota de corrida é a
// de volta única mais a distância quali→corrida (dc), aprendida à parte.
export function prever(estado, d, t, circ, m) {
  const c = carroDe(estado, t), pi = pilotoDe(estado, d);
  const usarDc = m === 'c' && estado.p.separarQc;
  const fp = m === 'c' ? estado.p.pistaNaCorrida : 1;
  return c.q + pi.q + (usarDc ? c.dc + pi.dc : 0) + fp * efeitoPista(estado, t, circ);
}

// Começo de temporada: o carro anda para a média do grid (mais em ano de regulamento novo).
export function virarTemporada(estado, temporada) {
  if (estado.temporada === temporada) return;
  const { p } = estado;
  const r = ANOS_REGRA.has(temporada) ? p.regressaoRegra : p.regressao;
  const cs = Object.values(estado.carro).filter((c) => c.ultima === estado.temporada);
  if (cs.length) {
    const media = cs.reduce((s, c) => s + c.q, 0) / cs.length;
    for (const c of cs) {
      c.q = (c.q - media) * (1 - r);
      c.dc *= 1 - r;
      c.w = c.w.map((x) => x * (1 - p.regressaoPista));
    }
  }
  // pilotos centrados na média de quem já correu: o estreante começa `pilotoNovo` atrás dela
  const ps = Object.values(estado.piloto).filter((x) => x.sessoes > 0);
  if (ps.length) {
    const mp = ps.reduce((s, x) => s + x.q, 0) / ps.length;
    for (const x of Object.values(estado.piloto)) x.q -= mp;
  }
  estado.temporada = temporada;
}

const media = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// Atualiza com uma sessão: `obs` = [{ piloto, equipe, gap }] (gap null fica de fora).
export function atualizarSessao(estado, obs, circ, m, peso = 1, registrar = false) {
  const { p } = estado;
  const validos = obs.filter((o) => o.gap != null);
  if (validos.length < 6) return;
  const prev = validos.map((o) => prever(estado, o.piloto, o.equipe, circ, m));
  const brutos = validos.map((o, i) => o.gap - prev[i]);
  const mu = media(brutos);
  const res = brutos.map((r) => Math.max(-p.limiteResiduo, Math.min(p.limiteResiduo, r - mu)));
  if (registrar) validos.forEach((o, i) => estado.residuos[m].push({ piloto: o.piloto, r: res[i] }));

  const porEquipe = {};
  validos.forEach((o, i) => (porEquipe[linhagem(o.equipe)] ??= []).push(i));
  // quali mexe na nota de volta única; corrida mexe pouco nela (aCruzado) e muito em dc
  const fQ = m === 'q' ? 1 : p.separarQc ? p.aCruzado : 1;
  const fDc = m === 'c' && p.separarQc ? p.aDistancia : 0;
  const x = vetorPista(estado, circ);
  for (const [t, idx] of Object.entries(porEquipe)) {
    const R = media(idx.map((i) => res[i]));
    const c = carroDe(estado, t);
    c.ultima = estado.temporada;
    c.q += p.aCarro * fQ * peso * R;
    c.dc += fDc * peso * R;
    const fp = m === 'c' ? p.pistaNaCorrida : 1;
    if (p.usarPista) for (let k = 0; k < 4; k++) c.w[k] += p.aPista * fp * peso * R * x[k];
    if (idx.length < 2) continue;
    for (const i of idx) {
      const pi = pilotoDe(estado, validos[i].piloto);
      const dif = res[i] - R;
      pi.q += p.aPiloto * fQ * peso * dif;
      pi.dc += p.aPiloto * fDc / p.aCarro * peso * dif;
      pi.sessoes++;
    }
  }
}

// Abandonos: quebra conta para a equipe, batida para o piloto.
export function atualizarAbandonos(estado, corrida) {
  const a = estado.p.aAbandono;
  for (const r of corrida) {
    if (r.tipo === 'nao_largou' || r.tipo === 'desclassificado') continue;
    const c = carroDe(estado, r.equipe), pi = pilotoDe(estado, r.piloto);
    const meio = r.tipo === 'abandono' ? 0.5 : 0;
    c.quebra += a * ((r.tipo === 'mecanico' ? 1 : meio) - c.quebra);
    pi.batida += a * ((r.tipo === 'acidente' ? 1 : meio) - pi.batida);
    c.largadas++; pi.largadas++;
  }
}

// Corrida caótica (chuva, safety car, bandeira vermelha): contagem por circuito, para a
// chance de caos de cada pista na simulação.
export function chanceCaos(estado, circ) {
  const tudo = Object.values(estado.caos);
  const n = tudo.reduce((s, x) => s + x.n, 0), k = tudo.reduce((s, x) => s + x.k, 0);
  const liga = n ? k / n : 0.3;
  const c = estado.caos[circ] ?? { n: 0, k: 0 };
  return (c.k + 4 * liga) / (c.n + 4);
}

// Processa um GP já disputado (quali, sprint e corrida).
export function processarEvento(estado, ev, registrar = false) {
  virarTemporada(estado, ev.temporada);
  if (ev.corrida) {
    const c = (estado.caos[ev.circuito] ??= { n: 0, k: 0 });
    c.n++;
    if (ev.caotica ?? ev.perturbacao_corrida > estado.p.caosLimiar) c.k++;
  }
  if (ev.quali) atualizarSessao(estado, ev.quali, ev.circuito, 'q', ev.peso_quali, registrar);
  if (ev.sprint_res) atualizarSessao(estado, ev.sprint_res, ev.circuito, 'c', ev.peso_corrida * 0.5);
  if (ev.corrida) {
    if (registrar && ev.quali) registrarPar(estado, ev);
    atualizarSessao(estado, ev.corrida, ev.circuito, 'c', ev.peso_corrida, registrar);
    atualizarAbandonos(estado, ev.corrida);
  }
}

// Par (resíduo de quali, resíduo de corrida) do mesmo piloto no mesmo GP: mede o rho.
function registrarPar(estado, ev) {
  const q = new Map(ev.quali.filter((o) => o.gap != null).map((o) => [o.piloto, o]));
  const prs = ev.corrida.filter((o) => o.gap != null && q.has(o.piloto));
  if (prs.length < 6) return;
  const rq = prs.map((o) => q.get(o.piloto).gap - prever(estado, o.piloto, o.equipe, ev.circuito, 'q'));
  const rc = prs.map((o) => o.gap - prever(estado, o.piloto, o.equipe, ev.circuito, 'c'));
  const mq = media(rq), mc = media(rc);
  prs.forEach((_, i) => estado.residuos.par.push([rq[i] - mq, rc[i] - mc]));
}
