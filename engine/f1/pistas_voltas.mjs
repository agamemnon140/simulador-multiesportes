import { linhagem } from './modelo.mjs';

// Parâmetros de cada pista para a simulação volta a volta, medidos nos dados:
//   voltas, tempo (volta limpa mediana, s), perdaPit (tempo mediano no pit lane, s),
//   desgaste (s por volta de pneu), paradas (mediana por piloto), ultrapassagens observadas
//   por corrida (para calibrar a dificuldade), safety car e chuva por corrida.
// Pista sem voltas na base (Portimão, Istanbul) usa a pole × 1,07 e as médias das outras.
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// Medições de UMA corrida a partir das suas voltas e paradas.
export function medirCorrida(voltas, paradas) {
  const pit = new Set(paradas.map((p) => `${p.piloto}|${p.volta}`));
  const porVolta = {};
  for (const x of voltas) (porVolta[x.volta] ??= {})[x.piloto] = x;
  const medVolta = Object.fromEntries(Object.entries(porVolta).map(([k, o]) => [k, med(Object.values(o).map((x) => x.t))]));
  const medCorrida = med(Object.values(medVolta));
  const limpaVolta = (v) => medVolta[v] < medCorrida * 1.04;
  // desgaste: inclinação do tempo dentro de cada stint, em voltas limpas
  const porPiloto = {};
  for (const x of voltas) (porPiloto[x.piloto] ??= []).push(x);
  const incl = [];
  for (const [p, xs] of Object.entries(porPiloto)) {
    xs.sort((a, b) => a.volta - b.volta);
    let stint = [], idade = 0;
    const fechar = () => {
      if (stint.length >= 8) {
        const mx = media(stint.map((s) => s.i)), my = media(stint.map((s) => s.t));
        incl.push(stint.reduce((s, x) => s + (x.i - mx) * (x.t - my), 0) / stint.reduce((s, x) => s + (x.i - mx) ** 2, 0));
      }
      stint = [];
    };
    for (const x of xs) {
      idade++;
      if (pit.has(`${p}|${x.volta}`)) { fechar(); idade = 0; continue; }
      if (x.volta > 1 && limpaVolta(x.volta) && !pit.has(`${p}|${x.volta - 1}`) && x.t < medCorrida * 1.07) stint.push({ i: idade, t: x.t });
    }
    fechar();
  }
  // ultrapassagens na pista: pares que trocam de posição entre duas voltas limpas, sem pit
  let ultrapassagens = 0;
  const L = Math.max(...voltas.map((x) => x.volta));
  for (let v = 3; v <= L; v++) {
    const A = porVolta[v - 1], B = porVolta[v];
    if (!A || !B || !limpaVolta(v) || !limpaVolta(v - 1)) continue;
    const ps = Object.keys(B).filter((p) => A[p] && !pit.has(`${p}|${v}`) && !pit.has(`${p}|${v - 1}`));
    for (const i of ps) for (const j of ps) if (A[i].pos > A[j].pos && B[i].pos < B[j].pos) ultrapassagens++;
  }
  const limpas = Object.entries(medVolta).filter(([v, t]) => +v > 1 && t < medCorrida * 1.04).map(([, t]) => t);
  return { tempo: med(limpas), desgaste: med(incl), ultrapassagens, voltas: L };
}

// Chance de parada lenta (2,5 s acima da mediana da pista) de cada equipe, pelas paradas dos
// dois anos anteriores à temporada pedida, encolhida para a média.
export function paradaLentaPorEquipe(paradas, resultados) {
  const equipeDe = Object.fromEntries(resultados.map((r) => [`${r.corrida}|${r.piloto}`, linhagem(r.equipe)]));
  const porCorrida = {};
  for (const p of paradas) (porCorrida[p.corrida] ??= []).push(+p.duracao_ms / 1000);
  const mediana = Object.fromEntries(Object.entries(porCorrida).map(([k, a]) => [k, med(a.filter((x) => x > 10 && x < 60))]));
  return (temporada) => {
    const cont = {};
    let lentas = 0, total = 0;
    for (const p of paradas) {
      const t = +p.corrida.slice(0, 4);
      if (t < temporada - 2 || t >= temporada) continue;
      const d = +p.duracao_ms / 1000;
      if (!(d > 10 && d < 60)) continue;
      const lenta = d > mediana[p.corrida] + 2.5 ? 1 : 0;
      const e = equipeDe[`${p.corrida}|${p.piloto}`] ?? '';
      (cont[e] ??= [0, 0])[0] += lenta; cont[e][1]++;
      lentas += lenta; total++;
    }
    return { _liga: total ? lentas / total : 0.05, ...Object.fromEntries(Object.entries(cont).map(([e, [l, n]]) => [e, (l + 20 * (lentas / total)) / (n + 20)])) };
  };
}

// Pneus de UMA corrida seca: regressão do tempo de volta limpa em piloto + volta (combustível)
// + composto + composto × idade do pneu. Fora: volta 1, voltas de entrada e saída do box,
// voltas lentas (safety car, VSC, problema) e pneus de chuva.
// `voltas` = [{ piloto, volta, t (s) }]; `stints` = [{ piloto, stint, composto, volta_ini,
// volta_fim, idade_ini }]. Devolve { S, M, H: { ritmo (s, contra o médio), desgaste (s/volta),
// voltas } } só dos compostos com voltas suficientes, ou null.
export function medirPneus(voltas, stints) {
  const porPiloto = {};
  for (const s of stints) (porPiloto[s.piloto] ??= []).push(s);
  const porVolta = {};
  for (const x of voltas) (porVolta[x.volta] ??= []).push(x.t);
  const medVolta = Object.fromEntries(Object.entries(porVolta).map(([k, ts]) => [k, med(ts)]));
  const medCorrida = med(Object.values(medVolta));
  const medPiloto = {};
  for (const x of voltas) (medPiloto[x.piloto] ??= []).push(x.t);
  for (const k in medPiloto) medPiloto[k] = med(medPiloto[k]);
  const linhas = [];
  for (const x of voltas) {
    if (x.volta <= 1 || medVolta[x.volta] > medCorrida * 1.04 || x.t > medPiloto[x.piloto] * 1.05) continue;
    const ss = porPiloto[x.piloto] ?? [];
    const s = ss.find((y) => x.volta >= y.volta_ini && x.volta <= (y.volta_fim || 999));
    if (!s || !'SMH'.includes(s.composto[0]) || !['SOFT', 'MEDIUM', 'HARD'].includes(s.composto)) continue;
    if (x.volta === s.volta_ini && s.stint > 1) continue; // saída do box
    if (x.volta === s.volta_fim && ss.some((y) => y.stint === s.stint + 1)) continue; // entrada
    linhas.push({ p: x.piloto, v: x.volta, c: s.composto[0], idade: (s.idade_ini || 0) + x.volta - s.volta_ini, t: x.t });
  }
  const cont = { S: 0, M: 0, H: 0 };
  for (const l of linhas) cont[l.c]++;
  const cs = Object.keys(cont).filter((c) => cont[c] >= 40);
  if (cs.length < 2) return null;
  const ref = cs.includes('M') ? 'M' : cs[0];
  const pil = [...new Set(linhas.filter((l) => cs.includes(l.c)).map((l) => l.p))];
  // colunas: um nível por piloto, volta, ritmo dos compostos fora a referência, desgaste de cada
  const col = [...pil.map((x) => `p:${x}`), 'v', ...cs.filter((c) => c !== ref).map((c) => `c:${c}`), ...cs.map((c) => `d:${c}`)];
  const ix = Object.fromEntries(col.map((c, k) => [c, k]));
  const K = col.length;
  const A = Array.from({ length: K }, () => new Float64Array(K)), b = new Float64Array(K);
  for (const l of linhas) {
    if (!cs.includes(l.c)) continue;
    const x = [[ix[`p:${l.p}`], 1], [ix.v, l.v], [ix[`d:${l.c}`], l.idade]];
    if (l.c !== ref) x.push([ix[`c:${l.c}`], 1]);
    for (const [a, va] of x) { b[a] += va * l.t; for (const [c, vc] of x) A[a][c] += va * vc; }
  }
  for (let k = 0; k < K; k++) A[k][k] += 1e-6;
  const beta = resolver(A, b);
  if (!beta) return null;
  const out = {};
  for (const c of cs) out[c] = { ritmo: c === ref ? 0 : beta[ix[`c:${c}`]], desgaste: beta[ix[`d:${c}`]], voltas: cont[c] };
  if (ref !== 'M') for (const c of cs) out[c].semMedio = true;
  return out;
}

// Eliminação de Gauss com pivô parcial; null se o sistema for singular.
function resolver(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// Estratégias de UMA corrida: a sequência de compostos (S, M, H) e as voltas de parada de cada
// piloto que terminou na volta do líder. Pilotos com pneu de chuva ficam de fora.
// `stints` como em medirPneus; `chegaram` = [piloto]. Devolve [{ compostos: 'MH', janelas }].
export function estrategiasDaCorrida(stints, chegaram, voltas) {
  const porPiloto = {};
  for (const s of stints) (porPiloto[s.piloto] ??= []).push(s);
  const out = [];
  for (const p of chegaram) {
    const ss = (porPiloto[p] ?? []).sort((a, b) => a.stint - b.stint);
    if (!ss.length || ss.some((s) => !['SOFT', 'MEDIUM', 'HARD'].includes(s.composto))) continue;
    // stints seguidos do mesmo composto sem parada (a OpenF1 às vezes divide) viram um só
    const js = [], cs = [ss[0].composto[0]];
    for (let k = 1; k < ss.length; k++) {
      if (ss[k].volta_ini <= 2) continue;
      js.push(ss[k].volta_ini - 1);
      cs.push(ss[k].composto[0]);
    }
    if (js.length < 1 || js.length > 4) continue;
    out.push({ compostos: cs.join(''), janelas: js.map((v) => v / voltas) });
  }
  return out;
}

// Junta as estratégias das corridas de uma pista e as da F1 toda em texto para
// pistas_voltas.csv ("compostos:chance:fração1/fração2|..."). A chance de cada sequência é
// encolhida para a da liga com `kEncolhe` pilotos fictícios; ficam as `max` mais comuns. A
// volta de cada parada é a mediana da pista para aquela sequência (3+ casos), senão a da pista
// com o mesmo número de paradas, senão a da liga, senão paradas iguais.
export function resumirEstrategias(daPista, daLiga, { kEncolhe = 15, max = 6 } = {}) {
  const contar = (xs) => { const c = {}; for (const x of xs) c[x.compostos] = (c[x.compostos] ?? 0) + 1; return c; };
  const cp = contar(daPista), cl = contar(daLiga);
  const np = daPista.length, nl = daLiga.length || 1;
  const chance = Object.fromEntries([...new Set([...Object.keys(cp), ...Object.keys(cl)])].map((k) =>
    [k, ((cp[k] ?? 0) + kEncolhe * ((cl[k] ?? 0) / nl)) / (np + kEncolhe)]));
  const top = Object.entries(chance).sort((a, b) => b[1] - a[1]).slice(0, max);
  const soma = top.reduce((s, [, c]) => s + c, 0);
  const janelas = (xs, k, j) => xs.filter((x) => x.janelas.length === k).map((x) => x.janelas[j]);
  return top.map(([seq, c]) => {
    const k = seq.length - 1;
    const js = Array.from({ length: k }, (_, j) => {
      for (const xs of [daPista.filter((x) => x.compostos === seq), daPista, daLiga.filter((x) => x.compostos === seq)]) {
        const v = janelas(xs, k, j);
        if (v.length >= 3) return med(v);
      }
      return (j + 1) / (k + 1);
    });
    return `${seq}:${(c / soma).toFixed(3)}:${js.map((x) => x.toFixed(2)).join('/')}`;
  }).join('|');
}
