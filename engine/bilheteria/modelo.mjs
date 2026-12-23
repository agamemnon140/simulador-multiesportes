// Modelo de bilheteria mundial de um filme. Regressão (ridge) no logaritmo da bilheteria final, com o que
// se sabe antes da estreia: orçamento, filmes anteriores da série, gênero, distribuidora, época do ano e
// interesse (visitas ao artigo na Wikipédia, medidas com a mesma antecedência nos filmes do passado). Sem
// orçamento anunciado, usa outra regressão, treinada sem ele. Depois da estreia, junta a previsão com o que
// o filme já faturou e a curva típica de quanto do total sai em cada dia de cartaz.

// Dias antes da estreia em que as visitas de cada filme são medidas (scripts/bilheteria/visitas.mjs).
export const ANTECEDENCIAS = [360, 270, 180, 120, 90, 60, 30, 14, 7, 1];

export const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const ln = Math.log;

const DISTRIBUIDORAS = [
  ['disney', /Disney|Buena Vista|20th Century|Searchlight|Touchstone|Hollywood Pictures/i],
  ['universal', /Universal/i],
  ['warner', /Warner|New Line/i],
  ['sony', /Sony|Columbia|TriStar|Screen Gems/i],
  ['paramount', /Paramount/i],
  ['lionsgate', /Lionsgate|Summit/i],
  ['indie', /A24|Neon|Focus|Miramax|Weinstein|Roadside|Bleecker|Classics|IFC|Vertical|Magenta|Quiver|Cineverse/i]
];
const STREAMING = /Netflix|Hulu|Prime Video|Disney\+|Paramount\+|Peacock|Apple TV|HBO Max|Tubi|Shudder/i;

export const distribuidoraDe = (f) => DISTRIBUIDORAS.find(([, re]) => re.test(f.distribuidora))?.[0] ?? 'outra';
export const soStreaming = (f) => STREAMING.test(f.distribuidora) && !DISTRIBUIDORAS.slice(0, 6).some(([, re]) => re.test(f.distribuidora.replace(/Disney\+|Paramount\+/g, '')));

// Tabelas → base: filmes com números e a ligação com os anteriores e as visitas.
export function prepararBase(filmes, visitas = []) {
  const porPagina = new Map();
  for (const r of filmes) {
    porPagina.set(r.pagina, {
      pagina: r.pagina, nome: r.nome, estreia: r.estreia, distribuidora: r.distribuidora ?? '',
      orcamento: +r.orcamento_mi || null, bilheteria: +r.bilheteria_mi || null,
      generos: new Set((r.generos ?? '').split('|').filter(Boolean)), refilmagem: r.refilmagem === '1' || r.refilmagem === 1,
      anteriores: (r.anteriores ?? '').split('|').filter(Boolean), visitas: null
    });
  }
  for (const v of visitas) {
    const f = porPagina.get(v.pagina);
    if (f) f.visitas = Object.fromEntries([...ANTECEDENCIAS.map((a) => [a, v[`d${a}`]]), ['hoje', v.hoje]].map(([k, x]) => [k, x === '' || x == null ? null : +x]));
  }
  return porPagina;
}

// Filmes anteriores da série, do mais novo ao mais velho, com bilheteria conhecida. Quem ainda está em
// cartaz entra pela bilheteria final projetada (`finais`), não pela parcial.
export function anterioresDe(f, base, finais = new Map()) {
  const vistos = new Set([f.pagina]);
  const saida = [];
  let fila = f.anteriores;
  for (let g = 0; g < 6 && fila.length; g++) {
    const prox = [];
    for (const p of fila) {
      if (vistos.has(p)) continue;
      vistos.add(p);
      const a = base.get(p);
      if (!a || !(a.estreia < f.estreia)) continue;
      const bil = finais.get(p) ?? a.bilheteria;
      if (bil) saida.push({ pagina: p, nome: a.nome, estreia: a.estreia, bilheteria: bil, orcamento: a.orcamento });
      prox.push(...a.anteriores);
    }
    fila = prox;
  }
  return saida.sort((a, b) => b.estreia.localeCompare(a.estreia));
}

// Visitas com a antecedência pedida, interpoladas entre as medições (no logaritmo).
export function visitasEm(f, dias) {
  const v = f.visitas;
  if (!v) return null;
  const d = Math.max(1, Math.min(360, dias));
  let i = ANTECEDENCIAS.findIndex((a) => a <= d);
  if (i < 0) i = ANTECEDENCIAS.length - 1;
  const menor = v[ANTECEDENCIAS[i]], maior = i ? v[ANTECEDENCIAS[i - 1]] : null;
  if (menor == null) return null;
  if (maior == null || ANTECEDENCIAS[i] === d) return menor;
  const w = (d - ANTECEDENCIAS[i]) / (ANTECEDENCIAS[i - 1] - ANTECEDENCIAS[i]);
  return Math.exp((1 - w) * ln(1 + menor) + w * ln(1 + maior)) - 1;
}

const PANDEMIA = ['2020-02-15', '2021-07-31'];
export const naPandemia = (f) => f.estreia >= PANDEMIA[0] && f.estreia <= PANDEMIA[1];

// Vetor de características. `visitas`: média diária na antecedência em uso (null se não há).
export function caracteristicas(f, base, { finais, visitas = null, comOrcamento = true } = {}) {
  const x = { um: 1 };
  if (comOrcamento) {
    x.orc = ln(f.orcamento / 60);
    x.orc2 = x.orc * x.orc;
  }
  const ant = anterioresDe(f, base, finais);
  if (ant.length) {
    const u = ant[0];
    const anos = Math.min(30, diasEntre(u.estreia, f.estreia) / 365);
    x.serie = 1;
    x.ult = ln(Math.max(1, u.bilheteria) / 200);
    x.ultPos = Math.max(0, x.ult);
    x.anos = ln(1 + anos) - 1.3;
    x.ultAnos = x.ult * x.anos;
    const resto = ant.slice(1, 5);
    if (resto.length) x.resto = resto.reduce((s, a) => s + ln(Math.max(1, a.bilheteria) / 200), 0) / resto.length - x.ult;
    if (!comOrcamento && u.orcamento) x.orcUlt = ln(u.orcamento / 60);
  }
  if (f.refilmagem) x.refilmagem = 1;
  for (const g of ['animacao', 'heroi', 'terror', 'comedia', 'acao', 'drama']) if (f.generos.has(g)) x[`g_${g}`] = 1;
  const d = distribuidoraDe(f);
  if (d !== 'outra') x[`d_${d}`] = 1;
  const [ano, mes] = f.estreia.split('-').map(Number);
  if (mes >= 5 && mes <= 7) x.verao = 1;
  if (mes === 11 || mes === 12) x.festas = 1;
  if (mes === 1 || mes === 8 || mes === 9) x.baixa = 1;
  if (ano >= 2021) x.pos2021 = 1;
  x.tempo = (Math.min(ano, 2027) - 2015) / 10;
  if (visitas != null) {
    x.vis = ln(1 + visitas) - 6;
    if (comOrcamento) x.visOrc = x.vis * x.orc;
    if (x.serie) x.visSerie = x.vis;
  }
  return x;
}

// Ridge ponderado, com as colunas padronizadas (o intercepto não é penalizado).
export function ridge(X, y, w, lambda) {
  const nomes = [...new Set(X.flatMap((x) => Object.keys(x)))].filter((k) => k !== 'um');
  const W = w.reduce((a, b) => a + b, 0);
  const media = {}, desvio = {};
  for (const k of nomes) {
    let m = 0, v = 0;
    X.forEach((x, i) => { m += w[i] * (x[k] ?? 0); });
    m /= W;
    X.forEach((x, i) => { v += w[i] * ((x[k] ?? 0) - m) ** 2; });
    media[k] = m; desvio[k] = Math.sqrt(v / W) || 1;
  }
  const ym = y.reduce((s, v, i) => s + w[i] * v, 0) / W;
  const p = nomes.length;
  const A = Array.from({ length: p }, () => new Float64Array(p + 1));
  const z = new Float64Array(p);
  X.forEach((x, i) => {
    for (let a = 0; a < p; a++) z[a] = ((x[nomes[a]] ?? 0) - media[nomes[a]]) / desvio[nomes[a]];
    for (let a = 0; a < p; a++) {
      const wa = w[i] * z[a];
      for (let b = a; b < p; b++) A[a][b] += wa * z[b];
      A[a][p] += wa * (y[i] - ym);
    }
  });
  for (let a = 0; a < p; a++) { A[a][a] += lambda; for (let b = 0; b < a; b++) A[a][b] = A[b][a]; }
  for (let c = 0; c < p; c++) { // eliminação de Gauss (matriz definida positiva)
    for (let r = c + 1; r < p; r++) {
      const q = A[r][c] / A[c][c];
      if (q) for (let k = c; k <= p; k++) A[r][k] -= q * A[c][k];
    }
  }
  const b = new Float64Array(p);
  for (let r = p - 1; r >= 0; r--) {
    let s = A[r][p];
    for (let k = r + 1; k < p; k++) s -= A[r][k] * b[k];
    b[r] = s / A[r][r];
  }
  const beta = {};
  let zero = ym;
  nomes.forEach((k, j) => { beta[k] = b[j] / desvio[k]; zero -= beta[k] * media[k]; });
  return { zero, beta, prever: (x) => { let s = zero; for (const k in beta) s += beta[k] * (x[k] ?? 0); return s; } };
}

// ---------- treino e previsão ----------

export const PARAMS = { lambda: 10, meiaVida: 10, desde: '2005-01-01' };

// Filmes que ensinam: circuito comercial, já fora de cartaz, sem os meses de cinema fechado.
export const serveDeTreino = (f, ate) =>
  f.bilheteria >= 1 && f.estreia >= PARAMS.desde && f.estreia && diasEntre(f.estreia, ate) > 100 && !naPandemia(f) && !soStreaming(f) && !f.generos.has('documentario');

const quantil = (o, q) => o[Math.min(o.length - 1, Math.max(0, Math.round(q * (o.length - 1))))];

// Ajusta um modelo com os filmes estreados até `ate`. `dias`: antecedência (define as visitas usadas);
// null = sem visitas. `comOrcamento`: se o orçamento é conhecido. `alvo`: 'bilheteria' ou 'orcamento'.
export function treinar(base, ate, { dias = null, comOrcamento = true, alvo = 'bilheteria', params = {} } = {}) {
  const p = { ...PARAMS, ...params };
  const filmes = [...base.values()].filter((f) => serveDeTreino(f, ate) && (f.orcamento || (alvo !== 'orcamento' && !comOrcamento)) && (dias == null || visitasEm(f, dias) != null));
  const carac = (f, op = {}) => caracteristicas(f, base, { comOrcamento, visitas: dias == null ? null : op.visitas ?? visitasEm(f, dias), finais: op.finais });
  const X = filmes.map((f) => carac(f));
  const y = filmes.map((f) => ln(f[alvo]));
  const w = filmes.map((f) => 2 ** (-diasEntre(f.estreia, ate) / 365 / p.meiaVida) * ((f.orcamento ?? 0) >= 40 || f.bilheteria >= 100 ? 1 : 0.4));
  const m = ridge(X, y, w, p.lambda);
  // Tamanho do erro: muda com o orçamento/porte previsto e com ser continuação. Regressão do |erro|.
  const Z = X.map((x) => desvioX(x, m.prever(x)));
  const e = X.map((x, i) => y[i] - m.prever(x));
  const ms = ridge(Z, e.map((v) => ln(Math.max(0.05, Math.abs(v)))), w, 5);
  const bruto = (x) => Math.exp(ms.prever(desvioX(x, m.prever(x))));
  const escala = Math.sqrt(e.reduce((s, v, i) => s + w[i] * (v / bruto(X[i])) ** 2, 0) / w.reduce((a, b) => a + b, 0));
  return { n: filmes.length, beta: m.beta, zero: m.zero, prever: (f, op) => { const x = carac(f, op); return { mu: m.prever(x), sd: Math.min(1.6, Math.max(0.2, bruto(x) * escala * 1.05)), x }; } };
}

const desvioX = (x, mu) => ({ um: 1, serie: x.serie ?? 0, porte: Math.max(-2, Math.min(3, mu - 4.5)), terror: x.g_terror ?? 0, anos: x.serie ? x.anos : 0, vis: x.vis ?? 0 });

export { quantil };

// ---------- filme em cartaz ----------

export const deFestas = (estreia) => /-(?:11-2[5-9]|11-30|12-)/.test(estreia);

// Curva de cartaz: dado o dia, quanto o logaritmo da bilheteria final costuma passar do que já entrou
// (média e desvio), pelos filmes de data/bilheteria/curva.csv em dias parecidos (núcleo no log do dia).
// Estreia de fim de novembro e dezembro pesa mais nas outras da mesma época (férias seguram o filme).
export function curvaDeCartaz(pontos) {
  const obs = pontos.map((p) => ({ pagina: p.pagina, festas: deFestas(p.estreia), l: ln(1 + +p.dia), r: ln(Math.max(1, +p.final_mi / +p.bilheteria_mi)) })).filter((o) => o.r < 3);
  return (dia, estreia, sem = null) => {
    const l0 = ln(1 + Math.max(1, dia)), fe = deFestas(estreia);
    let sw = 0, sm = 0, s2 = 0;
    for (const o of obs) {
      if (o.pagina === sem) continue;
      const w = Math.exp(-0.5 * ((o.l - l0) / 0.18) ** 2) * (o.festas === fe ? 1 : 0.25);
      sw += w; sm += w * o.r; s2 += w * o.r * o.r;
    }
    if (sw < 1) return { c: dia > 100 ? 0 : 0.03, sd: 0.03 }; // já saiu de cartaz
    const c = sm / sw;
    return { c, sd: Math.max(0.02, Math.sqrt(Math.max(0, s2 / sw - c * c))) };
  };
}

// Junta a previsão de antes da estreia com a parcial: média ponderada pela precisão de cada uma.
export function comParcial({ mu, sd }, parcial, { c, sd: sc }) {
  const m = ln(parcial) + c;
  const pa = 1 / (sd * sd), pb = 1 / (sc * sc);
  return { mu: Math.max(ln(parcial), (mu * pa + m * pb) / (pa + pb)), sd: Math.sqrt(1 / (pa + pb)) };
}
