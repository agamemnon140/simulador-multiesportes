// Elo da NFL com o ajuste de QB do 538 (versão de 2019).
//
// Elo:  K = 20, mando de 48 pontos, multiplicador de margem ln(|m|+1) · 2,2 / (0,001·Δ + 2,2),
//       regressão de 1/3 para 1505 entre temporadas, diferença × 1,2 nos playoffs.
// QB:   valor de jogo = −2,2·tentativas + 3,7·completos + jardas/5 + 11,3·TD − 14,1·int
//       − 8·sacks − 1,1·corridas + 0,6·jardas corridas + 15,9·TD corrido,
//       corrigido pela defesa adversária. Cada QB e cada time têm uma média móvel desse valor;
//       o ajuste do jogo é 3,3 × (valor do QB titular − valor médio do time).
// Fonte: https://fivethirtyeight.com/methodology/how-our-nfl-predictions-work/
export const PADRAO = {
  k: 20,
  mando: 48,
  regressao: 1 / 3,
  media: 1505,
  playoffs: 1.2,
  usarQb: true,
  kQb: 3.3,
  alfaQb: 0.2,       // peso do jogo novo na média do QB (0,1 no 538; 0,2 no backtest de 16/12/2026)
  alfaTime: 0.1,     // peso do jogo novo na média de QB do time
  alfaDefesa: 0.1,   // peso do jogo novo no valor cedido pela defesa
  regressaoTimeQb: 0.25,
  novato: -25,       // QB sem histórico parte 25 abaixo da média da liga (backtest de 16/12/2026)
  pontosPorElo: 25,  // 25 pontos de Elo ≈ 1 ponto de linha
  dpMargem: 13.5,
  // Seed travado (engine/nfl/travado.mjs): o time poupa titulares. Medido em eval/sem_objetivo.mjs
  // (27/12/2026, 2002–2025): −9 pontos contando com o QB de sempre, −6 já sabendo quem é o QB.
  travado: 230,
  travadoQb: 160
};

export function valorDeJogo(s) {
  return -2.2 * s.att + 3.7 * s.cmp + s.yds / 5 + 11.3 * s.td - 14.1 * s.int - 8 * s.sacks
    - 1.1 * s.car + 0.6 * s.rush_yds + 15.9 * s.rush_td;
}

export const probElo = (diff) => 1 / (1 + 10 ** (-diff / 400));

export function estadoInicial(p = PADRAO) {
  return { elo: {}, qb: {}, timeQb: {}, defesa: {}, liga: 40, temporada: null, p };
}

const eloDe = (e, t) => e.elo[t] ?? e.p.media;

export function valorQb(e, id) {
  const q = e.qb[id];
  return q ? q.valor : e.liga + e.p.novato;
}

export function ajusteQb(e, time, qbId) {
  if (!e.p.usarQb || !qbId) return 0;
  const base = e.timeQb[time] ?? e.liga;
  return e.p.kQb * (valorQb(e, qbId) - base);
}

// Diferença de Elo do ponto de vista do mandante, com mando, QB e playoffs. desconto = pontos
// que cada lado perde por já ter o seed travado.
export function diferenca(e, j, qbs = {}, desconto = null) {
  const p = e.p;
  let d = eloDe(e, j.casa) - eloDe(e, j.fora);
  if (!j.neutro) d += p.mando;
  d += ajusteQb(e, j.casa, qbs.casa ?? j.qb_casa_id) - ajusteQb(e, j.fora, qbs.fora ?? j.qb_fora_id);
  if (desconto) d -= desconto.casa - desconto.fora;
  if (j.tipo && j.tipo !== 'REG') d *= p.playoffs;
  return d;
}

export function virarTemporada(e, temporada) {
  if (e.temporada === temporada) return;
  if (e.temporada !== null) {
    const p = e.p;
    for (const t of Object.keys(e.elo)) e.elo[t] = e.elo[t] * (1 - p.regressao) + p.media * p.regressao;
    for (const t of Object.keys(e.timeQb)) e.timeQb[t] += (e.liga - e.timeQb[t]) * p.regressaoTimeQb;
  }
  e.temporada = temporada;
}

// Atualiza o Elo dos dois times com a margem do mandante.
export function atualizarElo(e, j, margemCasa, diff) {
  const p = e.p;
  const prob = probElo(diff);
  const res = margemCasa > 0 ? 1 : margemCasa < 0 ? 0 : 0.5;
  const dVencedor = margemCasa >= 0 ? diff : -diff;
  const mult = margemCasa === 0 ? 1 : Math.log(Math.abs(margemCasa) + 1) * 2.2 / (dVencedor * 0.001 + 2.2);
  const delta = p.k * mult * (res - prob);
  e.elo[j.casa] = eloDe(e, j.casa) + delta;
  e.elo[j.fora] = eloDe(e, j.fora) - delta;
}

// Atualiza QB, média de QB do time e defesa adversária com a linha do titular.
export function atualizarQb(e, time, adv, linha) {
  const p = e.p;
  const bruto = valorDeJogo(linha);
  const defesa = e.defesa[adv] ?? e.liga;
  const corrigido = bruto - (defesa - e.liga);
  const q = e.qb[linha.qb_id] ?? { valor: e.liga + p.novato, jogos: 0, nome: linha.qb };
  q.valor += (corrigido - q.valor) * p.alfaQb;
  q.jogos++;
  q.nome = linha.qb;
  q.time = time;
  e.qb[linha.qb_id] = q;
  e.timeQb[time] = (e.timeQb[time] ?? e.liga) + (corrigido - (e.timeQb[time] ?? e.liga)) * p.alfaTime;
  e.defesa[adv] = defesa + (bruto - defesa) * p.alfaDefesa;
  e.liga += (bruto - e.liga) * 0.005;
}

// Passa um jogo disputado pelo modelo e devolve a probabilidade de antes do jogo.
export function processarJogo(e, j, linhasQb, desconto = null) {
  virarTemporada(e, +j.temporada);
  const diff = diferenca(e, j, {}, desconto);
  const prob = probElo(diff);
  const margem = j.placar_casa - j.placar_fora;
  atualizarElo(e, j, margem, diff);
  if (linhasQb) {
    const lc = linhasQb[`${j.id}|${j.casa}`];
    const lf = linhasQb[`${j.id}|${j.fora}`];
    if (lc) atualizarQb(e, j.casa, j.fora, lc);
    if (lf) atualizarQb(e, j.fora, j.casa, lf);
  }
  return { prob, diff };
}
