// Do ponto à partida (cadeia de Markov fechada), no modelo clássico de Barnett e Clarke:
// cada jogador tem uma chance fixa de ganhar um ponto no próprio saque; daí saem a chance de
// manter o saque num game, de ganhar um tie-break, um set (com a distribuição dos placares) e
// a partida. pA = chance de A ganhar um ponto sacando; pB = chance de B ganhar sacando.

// Game de saque: chance de quem saca vencê-lo, com deuce.
export function probGame(p) {
  const q = 1 - p;
  const deuce = (p * p) / (p * p + q * q);
  return p ** 4 * (1 + 4 * q + 10 * q * q) + 20 * p ** 3 * q ** 3 * deuce;
}

// Tie-break até `alvo` pontos, diferença de 2. A saca o primeiro ponto; depois os saques
// alternam a cada dois pontos (B, B, A, A, ...). Devolve a chance de A vencer.
export function probTiebreak(pA, pB, alvo = 7) {
  const memo = new Map();
  const sacaA = (n) => (n === 0 ? true : Math.floor((n - 1) / 2) % 2 === 1);
  const f = (a, b) => {
    if (a >= alvo && a - b >= 2) return 1;
    if (b >= alvo && b - a >= 2) return 0;
    if (a >= alvo - 1 && b >= alvo - 1 && a === b && a > alvo + 2) {
      // empate longo: reduz ao par de pontos (um saque de cada), que se repete
      const x = pA * (1 - pB), y = (1 - pA) * pB;
      return x / (x + y);
    }
    const k = `${a},${b}`;
    if (memo.has(k)) return memo.get(k);
    const p = sacaA(a + b) ? pA : 1 - pB;
    const v = p * f(a + 1, b) + (1 - p) * f(a, b + 1);
    memo.set(k, v);
    return v;
  };
  return f(0, 0);
}

// Set com tie-break no 6-6. A saca o primeiro game. Devolve a chance de A vencer o set, a de
// haver tie-break, a distribuição dos placares finais (do ponto de vista de A) e quem saca o
// primeiro game do set seguinte (A se o número de games for par).
export function set(pA, pB, { tiebreak = 7 } = {}) {
  const gA = probGame(pA), gB = probGame(pB);
  const tb = probTiebreak(pA, pB, tiebreak);
  let dist = new Map([['0-0', 1]]);
  const placares = {};
  let vence = 0, comTb = 0, par = 0;
  for (let jogo = 0; jogo < 13; jogo++) {
    const prox = new Map();
    for (const [k, pr] of dist) {
      const [a, b] = k.split('-').map(Number);
      if (a === 6 && b === 6) {
        comTb += pr;
        placares['7-6'] = (placares['7-6'] ?? 0) + pr * tb;
        placares['6-7'] = (placares['6-7'] ?? 0) + pr * (1 - tb);
        vence += pr * tb;
        continue; // 13 games: ímpar
      }
      const ganha = jogo % 2 === 0 ? gA : 1 - gB;
      for (const [na, nb, x] of [[a + 1, b, ganha], [a, b + 1, 1 - ganha]]) {
        const fim = (na >= 6 && na - nb >= 2) || (nb >= 6 && nb - na >= 2) || na === 7 || nb === 7;
        if (fim) {
          const kk = `${na}-${nb}`;
          placares[kk] = (placares[kk] ?? 0) + pr * x;
          if (na > nb) vence += pr * x;
          if ((na + nb) % 2 === 0) par += pr * x;
        } else prox.set(`${na}-${nb}`, (prox.get(`${na}-${nb}`) ?? 0) + pr * x);
      }
    }
    dist = prox;
    if (!dist.size) break;
  }
  return { vence, tiebreak: comTb, placares, proximoSacaA: par };
}

// Partida em melhor de 3 ou 5, seguindo quem saca em cada set. Devolve a chance de A, a
// distribuição dos placares em sets e o número esperado de games.
export function partida(pA, pB, { melhorDe = 3, tiebreakFinal = 7, sacaPrimeiro = 0.5 } = {}) {
  const alvo = (melhorDe + 1) / 2;
  const sA = set(pA, pB), sB = set(pB, pA);
  const sAf = tiebreakFinal === 7 ? sA : set(pA, pB, { tiebreak: tiebreakFinal });
  const sBf = tiebreakFinal === 7 ? sB : set(pB, pA, { tiebreak: tiebreakFinal });
  const gamesEsp = (s) => Object.entries(s.placares).reduce((t, [k, p]) => t + p * k.split('-').reduce((x, y) => +x + +y, 0), 0);
  // estado: (sets A, sets B, A saca o próximo set?) → probabilidade
  let estados = new Map([[`0,0,1`, sacaPrimeiro], [`0,0,0`, 1 - sacaPrimeiro]]);
  const resultado = {};
  let games = 0, vence = 0;
  while (estados.size) {
    const prox = new Map();
    for (const [k, pr] of estados) {
      const [a, b, s] = k.split(',').map(Number);
      const final = a === alvo - 1 && b === alvo - 1;
      // vence: chance de A ganhar o set; troca: chance de o set ter games em número ímpar
      let pv, mesmo;
      if (s) { const x = final ? sAf : sA; pv = x.vence; mesmo = x.proximoSacaA; games += pr * gamesEsp(x); }
      else { const x = final ? sBf : sB; pv = 1 - x.vence; mesmo = x.proximoSacaA; games += pr * gamesEsp(x); }
      // quem saca o próximo set: se o set teve número par de games, o mesmo que abriu este
      for (const [na, nb, x] of [[a + 1, b, pv], [a, b + 1, 1 - pv]]) {
        if (na === alvo || nb === alvo) {
          resultado[`${na}-${nb}`] = (resultado[`${na}-${nb}`] ?? 0) + pr * x;
          if (na === alvo) vence += pr * x;
          continue;
        }
        // aproximação: a paridade do set é independente do vencedor
        for (const [ns, y] of [[s, mesmo], [1 - s, 1 - mesmo]]) {
          const kk = `${na},${nb},${ns}`;
          prox.set(kk, (prox.get(kk) ?? 0) + pr * x * y);
        }
      }
    }
    estados = prox;
  }
  return { vence, sets: resultado, games };
}

// Tabela de partida(pA, pB) numa grade de 0,40 a 0,90 (passo 0,01), para a simulação não
// refazer a cadeia de Markov a cada partida. Interpolação bilinear.
const GRADE = { min: 0.4, max: 0.9, passo: 0.01 };
const tabelas = {};
function tabela(melhorDe) {
  if (tabelas[melhorDe]) return tabelas[melhorDe];
  const n = Math.round((GRADE.max - GRADE.min) / GRADE.passo) + 1;
  const t = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    t[i * n + j] = partida(GRADE.min + i * GRADE.passo, GRADE.min + j * GRADE.passo, { melhorDe, tiebreakFinal: melhorDe === 5 ? 10 : 7 }).vence;
  }
  return (tabelas[melhorDe] = { t, n });
}
export function probPartidaRapida(pA, pB, melhorDe = 3) {
  const { t, n } = tabela(melhorDe);
  const x = (Math.min(GRADE.max, Math.max(GRADE.min, pA)) - GRADE.min) / GRADE.passo;
  const y = (Math.min(GRADE.max, Math.max(GRADE.min, pB)) - GRADE.min) / GRADE.passo;
  const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y));
  const fx = x - i, fy = y - j;
  return t[i * n + j] * (1 - fx) * (1 - fy) + t[(i + 1) * n + j] * fx * (1 - fy) + t[i * n + j + 1] * (1 - fx) * fy + t[(i + 1) * n + j + 1] * fx * fy;
}

// ---------------------------------------------------------------------------------------------
// A partir de um placar qualquer. Placar: { setsA, setsB, gamesA, gamesB, pontosA, pontosB,
// sacaA } — pontos do game (ou do tie-break) corrente em contagem simples (0, 1, 2, 3, 4…:
// 0, 15, 30, 40, vantagem) e quem saca este game (no tie-break, quem sacou o primeiro ponto).

// Game de saque a partir de (a pontos do sacador, b do recebedor).
export function probGameDe(p, a = 0, b = 0) {
  const q = 1 - p;
  const D = (p * p) / (p * p + q * q);
  const f = (x, y) => {
    if (x >= 4 && x - y >= 2) return 1;
    if (y >= 4 && y - x >= 2) return 0;
    if (x >= 3 && y >= 3) {
      const d = x - y;
      return d === 0 ? D : d === 1 ? p + q * D : p * D;
    }
    return p * f(x + 1, y) + q * f(x, y + 1);
  };
  return f(a, b);
}

// Tie-break a partir de (a, b), com A sacando o primeiro ponto do tie-break se `primeiroA`.
export function probTiebreakDe(pA, pB, alvo = 7, a = 0, b = 0, primeiroA = true) {
  const memo = new Map();
  // ponto n (0, 1, 2, …): o primeiro sacador saca o 0, o outro saca 1 e 2, o primeiro 3 e 4…
  const sacaA = (n) => (Math.floor((n + 1) / 2) % 2 === 0) === primeiroA;
  const f = (x, y) => {
    if (x >= alvo && x - y >= 2) return 1;
    if (y >= alvo && y - x >= 2) return 0;
    if (x >= alvo - 1 && y >= alvo - 1 && x === y && x > alvo + 4) {
      const u = pA * (1 - pB), v = (1 - pA) * pB;
      return u / (u + v);
    }
    const k = x * 1000 + y;
    if (memo.has(k)) return memo.get(k);
    const p = sacaA(x + y) ? pA : 1 - pB;
    const r = p * f(x + 1, y) + (1 - p) * f(x, y + 1);
    memo.set(k, r);
    return r;
  };
  return f(a, b);
}

// Desfechos de um set a partir de (ga, gb), com A sacando o game corrente se `sacaA` e os
// pontos (pa, pb) já jogados nele. Devolve Map "placar|proxSacaA" → probabilidade.
function setDe(pA, pB, ga, gb, sacaA, pa, pb, tbAlvo) {
  const out = new Map();
  const somar = (k, v) => out.set(k, (out.get(k) ?? 0) + v);
  const rec = (x, y, sA, a, b, pr) => {
    if (pr < 1e-12) return;
    if (x === 6 && y === 6) {
      const t = probTiebreakDe(pA, pB, tbAlvo, a, b, sA);
      somar(`7-6|${!sA}`, pr * t);
      somar(`6-7|${!sA}`, pr * (1 - t));
      return;
    }
    const g = sA ? probGameDe(pA, a, b) : 1 - probGameDe(pB, b, a);
    for (const [nx, ny, v] of [[x + 1, y, g], [x, y + 1, 1 - g]]) {
      const fim = (nx >= 6 && nx - ny >= 2) || (ny >= 6 && ny - nx >= 2) || nx === 7 || ny === 7;
      if (fim) somar(`${nx}-${ny}|${!sA}`, pr * v);
      else rec(nx, ny, !sA, 0, 0, pr * v);
    }
  };
  rec(ga, gb, sacaA, pa, pb, 1);
  return out;
}

export function partidaDe(pA, pB, placar = {}, { melhorDe = 3, tiebreakFinal = null } = {}) {
  const { setsA = 0, setsB = 0, gamesA = 0, gamesB = 0, pontosA = 0, pontosB = 0, sacaA = true } = placar;
  const alvo = (melhorDe + 1) / 2;
  const tbFinal = tiebreakFinal ?? (melhorDe === 5 ? 10 : 7);
  const cacheSet = new Map();
  const setLimpo = (sA, final) => {
    const k = `${sA}|${final}`;
    if (!cacheSet.has(k)) cacheSet.set(k, setDe(pA, pB, 0, 0, sA, 0, 0, final ? tbFinal : 7));
    return cacheSet.get(k);
  };
  const resultado = {};
  let vence = 0, games = 0, tiebreaks = 0;
  let setAtualA = 0, tbAtual = 0;
  const rec = (sa, sb, desfechos, pr, gamesAte, primeiro) => {
    for (const [k, v] of desfechos) {
      const [plac, prox] = k.split('|');
      const [x, y] = plac.split('-').map(Number);
      const p2 = pr * v;
      if (primeiro) { if (x > y) setAtualA += p2; if (x + y === 13) tbAtual += p2; }
      if (x + y === 13) tiebreaks += p2;
      const na = sa + (x > y ? 1 : 0), nb = sb + (y > x ? 1 : 0);
      const g = gamesAte + x + y;
      if (na === alvo || nb === alvo) {
        resultado[`${na}-${nb}`] = (resultado[`${na}-${nb}`] ?? 0) + p2;
        if (na === alvo) vence += p2;
        games += p2 * g;
        continue;
      }
      rec(na, nb, setLimpo(prox === 'true', na === alvo - 1 && nb === alvo - 1), p2, g, false);
    }
  };
  const final = setsA === alvo - 1 && setsB === alvo - 1;
  rec(setsA, setsB, setDe(pA, pB, gamesA, gamesB, sacaA, pontosA, pontosB, final ? tbFinal : 7), 1, 0, true);
  return { vence, sets: resultado, games, tiebreaks, setAtual: setAtualA, tiebreakAtual: tbAtual,
    // chance de quem saca manter o game corrente
    manter: placar.gamesA === 6 && placar.gamesB === 6 ? null : sacaA ? probGameDe(pA, pontosA, pontosB) : probGameDe(pB, pontosB, pontosA) };
}

// Desloca as chances por ponto (A +δ, B −δ) até a partida dar a chance `alvoProb` (a da
// mistura com o Elo), para os placares ficarem coerentes com a previsão publicada.
export function ajustarPontos(pA, pB, alvoProb, melhorDe = 3) {
  let lo = -0.2, hi = 0.2;
  for (let i = 0; i < 40; i++) {
    const d = (lo + hi) / 2;
    if (probPartidaRapida(pA + d, pB - d, melhorDe) < alvoProb) lo = d; else hi = d;
  }
  const d = (lo + hi) / 2;
  return [pA + d, pB - d];
}
