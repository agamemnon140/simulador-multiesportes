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
  ['amazon', /Amazon MGM|Metro-Goldwyn|\bMGM\b|United Artists|Orion/i],
  ['indie', /A24|Neon|Focus|Miramax|Weinstein|Roadside|Bleecker|Classics|IFC|Vertical|Magenta|Quiver|Cineverse/i]
];
const STREAMING = /Netflix|Hulu|Prime Video|Disney\+|Paramount\+|Peacock|Apple TV|HBO Max|Tubi|Shudder/i;

export const distribuidoraDe = (f) => DISTRIBUIDORAS.find(([, re]) => re.test(f.distribuidora))?.[0] ?? 'outra';
export const soStreaming = (f) => STREAMING.test(f.distribuidora) && !DISTRIBUIDORAS.slice(0, 6).some(([, re]) => re.test(f.distribuidora.replace(/Disney\+|Paramount\+/g, '')));

// "Toy Story 5" → "toy story"; "Star Wars: Starfighter" → "star wars". `marca`: o título traz número ou
// subtítulo, sinal de que é parte de uma série.
export function raizDoTitulo(nome) {
  const semArtigo = nome.replace(/\s*\([^)]*\)$/, '').replace(/^The /, '');
  const raiz = semArtigo.split(/:| [–-] /)[0].replace(/\s+(?:\d{1,2}|[IVX]+|Part \w+|Vol\. ?\d+)$/, '').trim();
  return { raiz: raiz.toLowerCase(), marca: raiz !== semArtigo };
}

// Completa filmes.csv com data/bilheteria/manual.csv, o que a revisão à mão achou: filme sem artigo na Wikipédia,
// data que falta, filme anterior que o resumo não cita. Campo vazio não muda nada, e o que já está na base vale
// mais, menos `nome`; anteriores e origem somam.
export function aplicarManual(filmes, manual) {
  const saida = new Map(filmes.map((r) => [r.pagina, r]));
  const juntar = (a, b) => [...new Set([...(b ?? '').split('|'), ...(a ?? '').split('|')].filter(Boolean))].join('|');
  for (const m of manual) {
    const r = saida.get(m.pagina);
    // Sem artigo nem dados aqui, ou o filme ganhou artigo com outro título de página: não duplica.
    if (!r && (!m.estreia || !m.distribuidora || filmes.some((f) => f.nome === m.nome && Math.abs(diasEntre(f.estreia || m.estreia, m.estreia)) < 800))) continue;
    const b = r ?? { orcamento_mi: '', bilheteria_mi: '', refilmagem: '0', revisado: '' };
    saida.set(m.pagina, {
      ...b, pagina: m.pagina, nome: m.nome || b.nome, estreia: b.estreia || m.estreia, distribuidora: b.distribuidora || m.distribuidora,
      generos: b.generos || m.generos, anteriores: juntar(b.anteriores, m.anteriores), origem: juntar(b.origem, m.origem),
      casa: b.casa || m.casa, sem_data: r?.estreia ? '' : m.sem_data
    });
  }
  return [...saida.values()];
}

// Tabelas → base: filmes com números e a ligação com os anteriores e as visitas.
export function prepararBase(filmes, visitas = [], origens = []) {
  const porPagina = new Map();
  for (const r of filmes) {
    porPagina.set(r.pagina, {
      pagina: r.pagina, nome: r.nome, estreia: r.estreia, distribuidora: r.distribuidora ?? '',
      orcamento: +r.orcamento_mi || null, bilheteria: +r.bilheteria_mi || null,
      generos: new Set((r.generos ?? '').split('|').filter(Boolean)), refilmagem: r.refilmagem === '1' || r.refilmagem === 1,
      anteriores: (r.anteriores ?? '').split('|').filter(Boolean), casa: r.casa ?? '', visitas: null, fama: r.origem ? null : 0
    });
  }
  // O resumo do filme antigo costuma anunciar a continuação: vale como ligação no outro sentido.
  for (const f of porPagina.values()) {
    for (const p of f.anteriores) {
      const depois = porPagina.get(p);
      if (depois && f.estreia && depois.estreia > f.estreia && !depois.anteriores.includes(f.pagina)) depois.anteriores.push(f.pagina);
    }
  }
  // Continuação cujo resumo não cita o filme anterior ("Toy Story 5"): liga pelo título.
  const grupos = new Map();
  for (const f of porPagina.values()) {
    if (!f.estreia || !f.nome) continue;
    Object.assign(f, raizDoTitulo(f.nome));
    if (f.raiz.length >= 4) grupos.set(f.raiz, [...(grupos.get(f.raiz) ?? []), f]);
  }
  for (const f of porPagina.values()) {
    if (!f.marca || f.anteriores.some((p) => porPagina.get(p)?.bilheteria && porPagina.get(p).estreia < f.estreia)) continue;
    const ant = (grupos.get(f.raiz) ?? []).filter((g) => g.estreia < f.estreia && g.bilheteria && diasEntre(g.estreia, f.estreia) < 9500).sort((a, b) => b.estreia.localeCompare(a.estreia))[0];
    if (ant) f.anteriores = [...f.anteriores, ant.pagina];
  }
  for (const v of visitas) {
    const f = porPagina.get(v.pagina);
    // Quase ninguém na semana da estreia: o artigo mudou de nome e as visitas ficaram no título antigo.
    if (v.d7 !== '' && v.d7 != null && +v.d7 < 300) continue;
    if (f) f.visitas = Object.fromEntries([...ANTECEDENCIAS.map((a) => [a, v[`d${a}`]]), ['hoje', v.hoje]].map(([k, x]) => [k, x === '' || x == null ? null : +x]));
  }
  // Fama da obra de origem: visitas por dia ao artigo mais visto entre os dela. 0: roteiro original; null: não medida.
  for (const o of origens) {
    const f = porPagina.get(o.pagina);
    if (f) f.fama = Math.max(f.fama ?? 0, +o.visitas);
  }
  return porPagina;
}

// Filmes anteriores da série, do mais novo ao mais velho, com bilheteria conhecida. Quem ainda está em
// cartaz entra pela bilheteria final projetada (`finais`), não pela parcial.
export function anterioresDe(f, base, finais = new Map()) {
  const vistos = new Set([f.pagina]);
  const saida = [];
  // Sempre para trás: um filme só puxa os que saíram antes dele.
  let fila = f.anteriores.map((p) => [p, f.estreia]);
  for (let g = 0; g < 6 && fila.length; g++) {
    const prox = [];
    for (const [p, limite] of fila) {
      const a = base.get(p);
      if (vistos.has(p) || !a?.estreia || !(a.estreia < limite)) continue;
      vistos.add(p);
      const bil = finais.get(p) ?? a.bilheteria;
      if (bil) saida.push({ pagina: p, nome: a.nome, estreia: a.estreia, bilheteria: bil, orcamento: a.orcamento });
      prox.push(...a.anteriores.map((x) => [x, a.estreia]));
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

// Vetor de características do que se sabe para qualquer filme.
export function caracteristicas(f, base, { finais, comOrcamento = true } = {}) {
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
  // Pixar, Disney, Illumination ou DreamWorks: com orçamento, o porte já diz o mesmo.
  if (f.casa && !comOrcamento) x.casa = 1;
  for (const g of ['animacao', 'heroi', 'terror', 'comedia', 'acao', 'drama']) if (f.generos.has(g)) x[`g_${g}`] = 1;
  const d = distribuidoraDe(f);
  if (d !== 'outra') x[`d_${d}`] = 1;
  const [ano, mes] = f.estreia.split('-').map(Number);
  if (mes >= 5 && mes <= 7) x.verao = 1;
  if (mes === 11 || mes === 12) x.festas = 1;
  if (mes === 1 || mes === 8 || mes === 9) x.baixa = 1;
  if (ano >= 2021) x.pos2021 = 1;
  x.tempo = (Math.min(ano, 2027) - 2015) / 10;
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

// O backtest só aprova as visitas perto da estreia; de longe, só quando não há orçamento para dar o porte.
export const visitasAjudam = (dias, comOrcamento) => dias <= 90 || !comOrcamento;

export const PARAMS = { lambda: 10, outroGrupo: 0.1, lambdaVisitas: 5, lambdaMarca: 5, meiaVida: 10, folga: 1.2, desde: '2005-01-01' };

// Filmes que ensinam: circuito comercial, já fora de cartaz, sem os meses de cinema fechado.
export const serveDeTreino = (f, ate) =>
  f.bilheteria >= 1 && f.estreia >= PARAMS.desde && f.estreia && diasEntre(f.estreia, ate) > 100 && !naPandemia(f) && !soStreaming(f) && !f.generos.has('documentario');

// Ajusta um modelo com os filmes estreados até `ate`. Dois passos: a regressão com o que existe para todos os
// filmes e, se `dias` (antecedência) foi dado, uma correção pelo interesse, treinada só nos filmes com visitas
// medidas (2015 em diante) sobre o que a primeira errou. `comOrcamento`: se o orçamento é conhecido.
// `alvo`: 'bilheteria' ou 'orcamento'.
export function treinar(base, ate, { dias = null, comOrcamento = true, alvo = 'bilheteria', params = {} } = {}) {
  const p = { ...PARAMS, ...params };
  const filmes = [...base.values()].filter((f) => serveDeTreino(f, ate) && (f.orcamento || (alvo !== 'orcamento' && !comOrcamento)));
  const peso = (f) => 2 ** (-diasEntre(f.estreia, ate) / 365 / p.meiaVida) * ((f.orcamento ?? 0) >= 40 || f.bilheteria >= 100 ? 1 : 0.4);
  const X = filmes.map((f) => caracteristicas(f, base, { comOrcamento }));
  const y = filmes.map((f) => ln(f[alvo]));
  const w = filmes.map(peso);
  // Continuações e filmes sem série têm regressões próprias; o outro grupo entra com peso pequeno.
  const ajustar = (serie) => ridge(X, y, w.map((v, i) => v * (!!X[i].serie === serie ? 1 : p.outroGrupo)), p.lambda);
  const daSerie = ajustar(true), semSerie = ajustar(false);
  const semMarca = (x) => (x.serie ? daSerie : semSerie).prever(x);
  // Marca: o que a fama da obra de origem (jogo, livro, brinquedo) corrige na primeira regressão, treinado nos
  // filmes em que ela foi medida. Só sem orçamento: com ele, o backtest não melhora, porque estúdio já gasta mais
  // em marca famosa.
  const comFama = filmes.map((f, i) => i).filter((i) => filmes[i].estreia >= FAMA_DESDE && filmes[i].fama != null);
  const daMarca = !comOrcamento && comFama.length >= 100
    ? ridge(comFama.map((i) => marcaX(X[i], filmes[i].fama, semMarca(X[i]))), comFama.map((i) => y[i] - semMarca(X[i])), comFama.map((i) => w[i]), p.lambdaMarca) : null;
  const m = { prever: (x, fama) => semMarca(x) + (daMarca && fama != null ? daMarca.prever(marcaX(x, fama, semMarca(x))) : 0) };
  const famaDe = (i) => (filmes[i].estreia >= FAMA_DESDE ? filmes[i].fama : null);
  const mus1 = X.map((x, i) => m.prever(x, famaDe(i)));
  let prever = (x, fama) => m.prever(x, fama), usados = X.map((x, i) => i), nVisitas = 0;
  if (dias != null) {
    const com = filmes.map((f, i) => [i, visitasEm(f, dias)]).filter(([, v]) => v != null && v > 0);
    nVisitas = com.length;
    if (nVisitas >= 60) {
      const V = com.map(([i, v]) => interesseX(X[i], v, mus1[i]));
      const c = ridge(V, com.map(([i]) => y[i] - mus1[i]), com.map(([i]) => w[i]), p.lambdaVisitas);
      prever = (x, fama, v) => { const mu = m.prever(x, fama); return mu + (v > 0 ? c.prever(interesseX(x, v, mu)) : 0); };
      usados = com.map(([i]) => i);
    }
  }
  // Tamanho do erro: muda com o porte previsto e com ser continuação. Regressão do |erro|.
  const visDe = (i) => (dias == null ? null : visitasEm(filmes[i], dias));
  const mus = usados.map((i) => prever(X[i], famaDe(i), visDe(i)));
  const e = usados.map((i, j) => y[i] - mus[j]), we = usados.map((i) => w[i]);
  const ms = ridge(usados.map((i, j) => desvioX(X[i], mus[j])), e.map((v) => ln(Math.max(0.05, Math.abs(v)))), we, 5);
  const bruto = (x, mu) => Math.exp(ms.prever(desvioX(x, mu)));
  const escala = Math.sqrt(e.reduce((s, v, j) => s + we[j] * (v / bruto(X[usados[j]], mus[j])) ** 2, 0) / we.reduce((s, v) => s + v, 0));
  return {
    n: filmes.length, nVisitas,
    prever: (f, { finais, visitas = dias == null ? null : visitasEm(f, dias) } = {}) => {
      const x = caracteristicas(f, base, { comOrcamento, finais });
      const mu = prever(x, f.fama, visitas);
      return { mu, sd: Math.min(1.6, Math.max(0.25, bruto(x, mu) * escala * p.folga)) };
    }
  };
}

// A fama é medida 180 dias antes da estreia, com visualizações que existem desde julho de 2015.
const FAMA_DESDE = '2016-04-01';
const marcaX = (x, fama, mu) => {
  const tem = fama > 0 ? 1 : 0, z = tem * Math.max(-2, Math.min(4, ln(1 + fama) - 6));
  return { um: 1, tem, fama: z, alta: Math.max(0, z - 1), serie: x.serie ?? 0, famaSerie: x.serie ? z : 0, porte: mu - 4.5 };
};

const interesseX = (x, v, mu) => {
  const z = Math.max(-3, Math.min(4, ln(1 + v) - 7));
  return { um: 1, vis: z, porte: mu - 4.5, serie: x.serie ?? 0, visSerie: x.serie ? z : 0, animacao: x.g_animacao ?? 0, terror: x.g_terror ?? 0 };
};

const desvioX = (x, mu) => ({ um: 1, serie: x.serie ?? 0, porte: Math.max(-2, Math.min(3, mu - 4.5)), terror: x.g_terror ?? 0, anos: x.serie ? x.anos : 0 });

// ---------- palpite de fora ----------

// Palpites publicados (data/bilheteria/palpites.csv) de filmes que já saíram de cartaz até `ate`, ao lado do que
// o modelo diria no dia em que cada um saiu. Tudo no logaritmo.
export function palpitesPassados(base, palpites, ate) {
  const modelos = new Map();
  return palpites.map((p) => {
    const f = base.get(p.pagina);
    if (!f?.bilheteria || !(f.estreia > p.data) || diasEntre(f.estreia, ate) <= 100) return null;
    const k = `${p.data}|${!!f.orcamento}`;
    if (!modelos.has(k)) modelos.set(k, treinar(base, p.data, { comOrcamento: !!f.orcamento }));
    return { f, data: p.data, y: ln(f.bilheteria), palpite: ln(+p.mundial_mi), ...modelos.get(k).prever(f) };
  }).filter(Boolean);
}

// Peso do palpite na mistura com o modelo, viés e desvio da mistura, por mínimos quadrados sobre os passados. O peso
// tem teto: sozinhos, os poucos passados dariam tudo ao palpite, mas ele é de dezembro e só o modelo vê o que muda
// depois (interesse, orçamento, o filme anterior). Com 80% o erro típico no backtest não piora.
const PESO_MAXIMO = 0.8;
export function pesarPalpites(passados) {
  const n = passados.length;
  if (n < 15) return null;
  const media = (g) => passados.reduce((s, o) => s + g(o), 0) / n;
  const d = (o) => o.palpite - o.mu, e = (o) => o.y - o.mu;
  const dm = media(d), em = media(e);
  const peso = Math.max(0, Math.min(PESO_MAXIMO, media((o) => (d(o) - dm) * (e(o) - em)) / media((o) => (d(o) - dm) ** 2)));
  const vies = em - peso * dm;
  return { n, peso, vies, sd: Math.sqrt(passados.reduce((s, o) => s + (e(o) - peso * d(o) - vies) ** 2, 0) / (n - 2)) };
}

export const comPalpite = ({ mu, sd }, valor, h) => (h && valor ? { mu: mu + h.peso * (ln(valor) - mu) + h.vies, sd: h.sd } : { mu, sd });

// ---------- filme em cartaz ----------

export const deFestas = (estreia) => /-(?:11-2[5-9]|11-30|12-)/.test(estreia);

// Curva de cartaz: dado o dia e o que já entrou, quanto o logaritmo da bilheteria final costuma passar da
// parcial (média e desvio), pelos filmes de data/bilheteria/curva.csv em dias parecidos (núcleo no log do dia).
// Estreia de fim de novembro e dezembro pesa mais nas outras da mesma época (férias seguram o filme), e uma
// reta no tamanho da parcial cobre os que abrem gigantes, que gastam mais do total no começo.
export function curvaDeCartaz(pontos, { banda = 0.18, outraEpoca = 0.25, encolher = 0.3, folga = 1.15 } = {}) {
  const obs = pontos.map((p) => ({ pagina: p.pagina, festas: deFestas(p.estreia), l: ln(1 + +p.dia), s: ln(+p.bilheteria_mi), r: ln(Math.max(1, +p.final_mi / +p.bilheteria_mi)) })).filter((o) => o.r < 3);
  return (dia, estreia, parcial, sem = null) => {
    const l0 = ln(1 + Math.max(1, dia)), fe = deFestas(estreia);
    const perto = obs.filter((o) => o.pagina !== sem).map((o) => ({ ...o, w: Math.exp(-0.5 * ((o.l - l0) / banda) ** 2) * (o.festas === fe ? 1 : outraEpoca) }));
    const soma = (f) => perto.reduce((t, o) => t + o.w * f(o), 0);
    const sw = soma(() => 1);
    if (sw < 1) return { c: dia > 100 ? 0 : 0.03, sd: 0.03 }; // já saiu de cartaz
    const sm = soma((o) => o.s) / sw, rm = soma((o) => o.r) / sw;
    const b = soma((o) => (o.s - sm) * (o.r - rm)) / (soma((o) => (o.s - sm) ** 2) + encolher * sw);
    const reta = (s) => Math.max(0.01, rm + b * (s - sm));
    return { c: reta(ln(parcial)), sd: Math.max(0.02, folga * Math.sqrt(soma((o) => (o.r - reta(o.s)) ** 2) / sw)) };
  };
}

// Junta a previsão de antes da estreia com a parcial: média ponderada pela precisão de cada uma. As duas erram
// em parte pelo mesmo motivo, então a dúvida final é 25% maior do que seria com fontes independentes (medido
// no backtest).
export function comParcial({ mu, sd }, parcial, { c, sd: sc }) {
  const m = ln(parcial) + c;
  const pa = 1 / (sd * sd), pb = 1 / (sc * sc);
  return { mu: Math.max(ln(parcial), (mu * pa + m * pb) / (pa + pb)), sd: 1.25 * Math.sqrt(1 / (pa + pb)) };
}
