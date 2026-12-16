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
