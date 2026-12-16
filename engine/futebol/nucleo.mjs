// Núcleo do modelo de gols, copiado sem alteração de comportamento do motor do Brasileirão
// (github.com/agamemnon140/brasileirao-2027, engine/core.mjs, que é o porte fiel do
// brasileiro-2026). Só ficaram as funções que o futebol europeu e a Copa Feminina usam.
// Regra herdada: nenhuma mudança de comportamento aqui; melhoria de modelo entra como
// parâmetro de quem chama, depois de medida no backtest.

export const poissonProb = (l, k) => {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
};

export const poissonRandom = (l, rnd) => {
  if (l <= 0) return 0;
  const L = Math.exp(-l);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
};

export const suavLog = (s) => Math.sign(s) * Math.log1p(Math.abs(s));

// Probabilidades V/E/D (em fração, não percentual como no original), grade de Poisson 0..7
// renormalizada.
export const calcProbs = (lC, lF) => {
  let pH = 0, pD = 0, pA = 0;
  for (let gc = 0; gc < 8; gc++) for (let gf = 0; gf < 8; gf++) {
    const p = poissonProb(lC, gc) * poissonProb(lF, gf);
    if (gc > gf) pH += p; else if (gc === gf) pD += p; else pA += p;
  }
  const t = pH + pD + pA;
  return { pH: pH / t, pD: pD / t, pA: pA / t };
};

// λ de cada lado no modo ATK/DEF: gols esperados do lado × ataque dele × defesa do outro.
export const calcL = (aC, dC, aF, dF, mc, mf) => ({
  lC: Math.max(0.2, Math.min(4.5, mc * aC * dF)),
  lF: Math.max(0.15, Math.min(4.0, mf * aF * dC))
});

const lim = (v) => Math.max(0.3, Math.min(3, v));

// Depois de um jogo: cada lado corrige ataque e defesa pela surpresa (gols − λ) / λ,
// suavizada em log. `ap` = { atk, def } (os alfas do motor; "conservador" = 0,05 e 0,08).
// É o updR do núcleo no modo ATK/DEF (o trilho de Elo dele é inerte nesse modo).
export function atualizar(atk, def, c, f, gc, gf, lC, lF, ap) {
  const sAC = lC > 0.01 ? (gc - lC) / lC : 0, sDC = lF > 0.01 ? (gf - lF) / lF : 0;
  const sAF = sDC, sDF = sAC;
  const ac = lim(atk[c] * (1 + ap.atk * suavLog(sAC))), dc = lim(def[c] * (1 + ap.def * suavLog(sDC)));
  const af = lim(atk[f] * (1 + ap.atk * suavLog(sAF))), df = lim(def[f] * (1 + ap.def * suavLog(sDF)));
  atk[c] = ac; def[c] = dc; atk[f] = af; def[f] = df;
}

export const ALFAS = {
  conservador: { atk: 0.05, def: 0.08 },
  base: { atk: 0.10, def: 0.16 },
  agressivo: { atk: 0.20, def: 0.32 }
};
