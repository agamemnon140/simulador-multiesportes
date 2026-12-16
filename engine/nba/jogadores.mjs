// Nota de jogador da NBA a partir do box score, no espírito do BPM: uma combinação linear das
// estatísticas por 48 minutos cujos pesos são ajustados para prever o +/- do jogador em quadra.
// Os pesos saem de uma regressão ridge ponderada por minutos sobre temporadas inteiras de
// jogador (eval/nba_coeficientes.mjs grava data/nba/coeficientes.json).
//
// Dentro da temporada, a nota do jogador é a média entre a nota do box score de agora e a da
// temporada anterior, ponderada por minutos: com poucos minutos vale a anterior; quem não tem
// anterior parte do nível de reposição.

export const ESTATS = ['pts', 'fga', 'fta', 'tpm', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf'];

export const PADRAO_JOG = {
  minutosPrior: 1200,  // quanto pesa a nota anterior, em minutos (backtest de 16/12/2026)
  reposicao: -2.5,     // nota de quem não tem histórico (por 48 min)
  regressaoAnual: 0.8, // a nota anterior entra encolhida para a média
  alfaMinutos: 0.2     // peso do jogo novo nos minutos projetados
};

// Resolve (A)x = b por eliminação de Gauss com pivô parcial.
function resolver(A, b) {
  const n = b.length;
  const M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[piv][c])) piv = i;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let i = c + 1; i < n; i++) {
      const f = M[i][c] / M[c][c];
      for (let k = c; k <= n; k++) M[i][k] -= f * M[c][k];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k];
    x[i] = s / M[i][i];
  }
  return x;
}

export const porMinuto = (soma) => ESTATS.map((k) => (soma[k] / soma.min) * 48);

// amostras: [{ x: [por 48], y: +/- por 48, w: minutos }]
export function ajustarCoeficientes(amostras, lambda = 50) {
  const d = ESTATS.length + 1;
  const A = Array.from({ length: d }, () => Array(d).fill(0));
  const b = Array(d).fill(0);
  for (const { x, y, w } of amostras) {
    const v = [1, ...x];
    for (let i = 0; i < d; i++) {
      b[i] += w * v[i] * y;
      for (let k = 0; k < d; k++) A[i][k] += w * v[i] * v[k];
    }
  }
  const totalW = amostras.reduce((s, a) => s + a.w, 0);
  for (let i = 1; i < d; i++) A[i][i] += lambda * totalW / 1000;
  const c = resolver(A, b);
  return { intercepto: c[0], pesos: Object.fromEntries(ESTATS.map((k, i) => [k, c[i + 1]])) };
}

export function notaBox(coef, soma) {
  if (!soma || soma.min <= 0) return null;
  const x = porMinuto(soma);
  return coef.intercepto + ESTATS.reduce((s, k, i) => s + coef.pesos[k] * x[i], 0);
}

// Estado que anda jogo a jogo: somas da temporada, nota anterior e minutos projetados.
export function novoEstadoJog(coef, p = PADRAO_JOG) {
  return { coef, p, temporada: null, somas: {}, anterior: {}, minutos: {}, nomes: {}, timeDe: {}, saudavel: {} };
}

export function virarTemporadaJog(e, temporada) {
  if (e.temporada === temporada) return;
  if (e.temporada !== null) {
    const ant = {};
    for (const [a, s] of Object.entries(e.somas)) {
      const n = nota(e, a);
      if (n !== null && s.min >= 100) ant[a] = { nota: n * e.p.regressaoAnual, min: s.min };
    }
    // Quem não jogou na temporada que acabou mantém a nota anterior, encolhida de novo.
    for (const [a, v] of Object.entries(e.anterior)) if (!ant[a]) ant[a] = { nota: v.nota * e.p.regressaoAnual, min: 0 };
    e.anterior = ant;
  }
  e.somas = {};
  e.temporada = temporada;
}

export function nota(e, atleta) {
  // No navegador o estado vem com as notas já calculadas (projecao.json).
  if (e.notasFixas) return e.notasFixas[atleta] ?? e.p.reposicao;
  // Com formações (rapm.mjs), a nota é a do RAPM, que já parte da nota do box score.
  if (e.rapm && e.rapm[atleta] !== undefined) return e.rapm[atleta];
  return notaDoBox(e, atleta);
}

// Nota só do box score (prior do RAPM).
export function notaDoBox(e, atleta) {
  const s = e.somas[atleta];
  const prior = e.anterior[atleta]?.nota ?? e.p.reposicao;
  const box = notaBox(e.coef, s);
  if (box === null) return prior;
  return (box * s.min + prior * e.p.minutosPrior) / (s.min + e.p.minutosPrior);
}

export function registrarLinha(e, l) {
  const s = (e.somas[l.atleta] ??= Object.fromEntries([['min', 0], ...ESTATS.map((k) => [k, 0])]));
  s.min += l.min;
  for (const k of ESTATS) s[k] += l[k];
  e.nomes[l.atleta] = l.nome;
  // minutos projetados: média móvel no time atual; trocou de time, recomeça
  if (e.timeDe[l.atleta] !== l.time) {
    if (e.timeDe[l.atleta] && e.minutos[e.timeDe[l.atleta]]) delete e.minutos[e.timeDe[l.atleta]][l.atleta];
    e.timeDe[l.atleta] = l.time;
  }
  const m = (e.minutos[l.time] ??= {});
  m[l.atleta] = m[l.atleta] === undefined ? l.min : m[l.atleta] + (l.min - m[l.atleta]) * e.p.alfaMinutos;
  // minutos de quando joga: a mesma média, mas só com jogos em que entrou. Não decai na
  // ausência, então guarda o papel de quem está lesionado para quando voltar.
  const sd = (e.saudavel ??= {});
  sd[l.atleta] = sd[l.atleta] === undefined ? l.min : sd[l.atleta] + (l.min - sd[l.atleta]) * e.p.alfaMinutos;
}

// Depois de cada jogo do time: quem não entrou em quadra tem a média de minutos puxada para
// zero, como se tivesse jogado 0 minutos. Assim quem foi dispensado, rebaixado ao G-League ou
// está parado há semanas some da rotação projetada aos poucos.
export function registrarAusencias(e, time, presentes) {
  const m = e.minutos[time];
  if (!m) return;
  for (const a of Object.keys(m)) {
    if (presentes.has(a)) continue;
    m[a] -= m[a] * e.p.alfaMinutos;
    if (m[a] < 0.5) delete m[a];
  }
}

// Saldo esperado por 48 minutos do time com quem está disponível. `fora` = atletas fora;
// `so` = se dado, só estes jogam (o backtest usa quem de fato entrou em quadra).
// `volta` = { atleta: minutos } de lesionados que devem voltar: entram com os minutos de
// quando jogavam, mesmo que a média de agora já os tenha tirado da rotação.
export function forcaTime(e, time, { fora = new Set(), so = null, volta = null } = {}) {
  const proj = comVolta(e.minutos[time] ?? {}, volta);
  let lista = Object.entries(proj).filter(([a]) => !fora.has(a) && (!so || so.has(a)));
  if (so) for (const a of so) if (!proj[a]) lista.push([a, 12]);
  lista.sort((x, y) => y[1] - x[1]);
  lista = lista.slice(0, 13);
  const total = lista.reduce((s, [, m]) => s + m, 0);
  if (total <= 0) return 0;
  // Os 240 minutos vão primeiro para quem joga mais (teto de 40 por jogador); se sobrar
  // minuto, todos sobem na proporção; se faltar, o fim do banco perde minutos. Assim a volta
  // de um titular tira minutos do banco, não dos outros titulares.
  const escala = Math.max(1, 240 / total);
  let resta = 240;
  const mins = [];
  for (const [a, m] of lista) {
    const x = Math.min(40, m * escala, resta);
    if (x <= 0) break;
    mins.push([a, x]);
    resta -= x;
  }
  const soma = mins.reduce((s, [, m]) => s + m, 0);
  return mins.reduce((s, [a, m]) => s + nota(e, a) * m, 0) / Math.max(soma, 1);
}

function comVolta(proj, volta) {
  if (!volta) return proj;
  const out = { ...proj };
  for (const [a, m] of Object.entries(volta)) out[a] = Math.max(out[a] ?? 0, m);
  return out;
}

// Rotação projetada de um time, para a tela.
export function rotacao(e, time, fora = new Set(), volta = null) {
  const proj = comVolta(e.minutos[time] ?? {}, volta);
  return Object.entries(proj).map(([a, m]) => ({ atleta: a, nome: e.nomes[a], min: m, nota: nota(e, a), fora: fora.has(a) }))
    .sort((x, y) => y.min - x.min);
}
