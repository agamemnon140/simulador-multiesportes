// Monte Carlo de um torneio de xadrez: todos contra todos (Candidatos, Tata Steel, Sinquefield),
// sistema suíço (Grand Swiss) e match (disputa do título). Os ratings ficam fixos durante o
// torneio; o que varia de uma simulação para outra é o resultado de cada partida que falta.
//
// Torneio:
//   { id, nome, ritmo, formato: 'todos' | 'suico' | 'match', rodadas, playoff,
//     jogadores: [{ id, nome, rating, rapido, blitz }],
//     jogos: [{ id, rodada, b, p, res }] }     b/p = id das brancas/pretas, res 1 | 0.5 | 0 | null
//
// Modelos: { classico: {a,b,c0,c1}, rapido: {...}, blitz: {...} } (engine/xadrez/modelo.mjs).
import { mulberry32 } from '../rng.mjs';
import { probs, sortear } from './modelo.mjs';

export const SEMENTE = 20261216;

// Para todos contra todos: completa os confrontos que ainda não têm partida publicada, para que
// cada par se enfrente o número de ciclos do regulamento. A rodada de cada partida que falta
// não importa para a classificação final; as cores alternam dentro do par.
export function completarTodos(t) {
  const n = t.jogadores.length;
  const porCiclo = n % 2 ? n : n - 1;
  const ciclos = Math.round(t.rodadas / porCiclo);
  if (n < 2 || ciclos < 1) return t.jogos;
  const chave = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const contagem = new Map(), brancasNoPar = new Map();
  for (const j of t.jogos) {
    const k = chave(j.b, j.p);
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
    brancasNoPar.set(`${j.b}>${j.p}`, (brancasNoPar.get(`${j.b}>${j.p}`) ?? 0) + 1);
  }
  const extras = [];
  const ids = t.jogadores.map((j) => j.id);
  for (let i = 0; i < n; i++) {
    for (let k = i + 1; k < n; k++) {
      const [x, y] = [ids[i], ids[k]];
      for (let c = contagem.get(chave(x, y)) ?? 0; c < ciclos; c++) {
        const bx = brancasNoPar.get(`${x}>${y}`) ?? 0, by = brancasNoPar.get(`${y}>${x}`) ?? 0;
        const [b, p] = bx <= by ? [x, y] : [y, x];
        brancasNoPar.set(`${b}>${p}`, (brancasNoPar.get(`${b}>${p}`) ?? 0) + 1);
        extras.push({ id: `${t.id}:extra:${b}:${p}:${c}`, rodada: null, b, p, res: null });
      }
    }
  }
  return [...t.jogos, ...extras];
}

// Simula o torneio n vezes. `escolhas` fixa resultados ({ idJogo: 1 | 0.5 | 0 }) para o "e se".
// Com `rastro: true` (e n = 1), devolve também a classificação final e os resultados sorteados.
export function simularTorneio(t, modelos, { n = 10000, escolhas = {}, semente = SEMENTE, rastro = false } = {}) {
  const rnd = mulberry32(semente);
  const ids = t.jogadores.map((j) => j.id);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const m = ids.length;
  const forca = (ritmo) => t.jogadores.map((j) => (ritmo === 'rapido' ? j.rapido : ritmo === 'blitz' ? j.blitz : null) ?? j.rating);
  const rt = t.jogadores.map((j) => j.rating);
  const modelo = modelos[t.ritmo];

  const jogos = (t.formato === 'todos' || t.formato === 'match' ? completarTodos(t) : t.jogos)
    .filter((j) => idx.has(j.b) && idx.has(j.p))
    .map((j) => ({ ...j, ib: idx.get(j.b), ip: idx.get(j.p), res: escolhas[j.id] ?? j.res }));
  const pend = jogos.filter((j) => j.res == null);
  const pr = new Map(pend.map((j) => [j.id, probs(modelo, rt[j.ib], rt[j.ip])]));
  const ultimaRodada = Math.max(0, ...t.jogos.filter((j) => j.rodada != null).map((j) => j.rodada));
  const faltamSuico = t.formato === 'suico' ? Math.max(0, t.rodadas - ultimaRodada) : 0;

  const soma = { pontos: new Float64Array(m), titulo: new Float64Array(m), top3: new Float64Array(m) };
  const posicoes = ids.map(() => new Float64Array(m));
  let ultimo = null;

  for (let s = 0; s < n; s++) {
    const pts = new Float64Array(m);
    const feitos = [], sorteados = [];
    for (const j of jogos) {
      const r = j.res ?? sortear(pr.get(j.id), rnd);
      pts[j.ib] += r; pts[j.ip] += 1 - r;
      feitos.push([j.ib, j.ip, r]);
      if (j.res == null) sorteados.push([j.ib, j.ip, r]);
    }
    for (let r = 0; r < faltamSuico; r++) {
      for (const [b, p] of emparelharSuico(m, pts, rt, feitos)) {
        const x = sortear(probs(modelo, rt[b], rt[p]), rnd);
        pts[b] += x; pts[p] += 1 - x;
        feitos.push([b, p, x]);
        sorteados.push([b, p, x]);
      }
    }
    const ordem = classificar(t, pts, feitos, rnd, forca, modelos);
    ordem.forEach((i, pos) => { posicoes[i][pos]++; if (pos < 3) soma.top3[i]++; });
    soma.titulo[ordem[0]]++;
    if (rastro) ultimo = { ordem: ordem.map((i) => ({ id: ids[i], pontos: pts[i] })), partidas: sorteados.map(([b, p, r]) => ({ b: ids[b], p: ids[p], res: r })) };
    for (let i = 0; i < m; i++) soma.pontos[i] += pts[i];
  }

  return {
    n,
    jogadores: ids.map((id, i) => ({
      id, pontos_esp: soma.pontos[i] / n, titulo: soma.titulo[i] / n, top3: soma.top3[i] / n,
      posicoes: Array.from(posicoes[i], (c) => +(c / n).toFixed(4))
    })),
    proximos: pend.filter((j) => j.rodada != null).map((j) => ({ id: j.id, ...pr.get(j.id) })),
    ...(rastro ? { rastro: ultimo } : {})
  };
}

// Classificação final de uma simulação: pontos; empate no primeiro lugar vai para o playoff
// (todos contra todos e match, quando o regulamento prevê), os outros pelo desempate técnico
// (Sonneborn–Berger em todos contra todos, Buchholz menos o pior no suíço) e por sorteio.
export function classificar(t, pts, feitos, rnd, forca, modelos) {
  const m = pts.length;
  const desemp = new Float64Array(m);
  if (t.formato === 'suico') {
    const advs = Array.from({ length: m }, () => []);
    for (const [b, p] of feitos) { advs[b].push(pts[p]); advs[p].push(pts[b]); }
    for (let i = 0; i < m; i++) {
      const a = advs[i];
      desemp[i] = a.reduce((x, y) => x + y, 0) - (a.length > 1 ? Math.min(...a) : 0);
    }
  } else {
    for (const [b, p, r] of feitos) { desemp[b] += r * pts[p]; desemp[p] += (1 - r) * pts[b]; }
  }
  const sorte = Array.from({ length: m }, () => rnd());
  const ordem = [...Array(m).keys()].sort((x, y) => pts[y] - pts[x] || desemp[y] - desemp[x] || sorte[y] - sorte[x]);
  if (t.playoff) {
    const empatados = ordem.filter((i) => pts[i] === pts[ordem[0]]);
    if (empatados.length > 1) {
      const v = playoff(empatados, rnd, forca, modelos);
      return [v, ...ordem.filter((i) => i !== v)];
    }
  }
  return ordem;
}

// Playoff de desempate: rápidas, depois blitz, depois Armagedom (empate dá a vitória às pretas).
export function playoff(ids, rnd, forca, modelos) {
  let vivos = ids;
  for (const [ritmo, voltas] of [['rapido', 1], ['blitz', 3]]) {
    const r = forca(ritmo);
    for (let v = 0; v < voltas && vivos.length > 1; v++) {
      const pts = new Map(vivos.map((i) => [i, 0]));
      for (let a = 0; a < vivos.length; a++) {
        for (let b = a + 1; b < vivos.length; b++) {
          // duas partidas por par, uma com cada cor
          for (const [x, y] of [[vivos[a], vivos[b]], [vivos[b], vivos[a]]]) {
            const res = sortear(probs(modelos[ritmo], r[x], r[y]), rnd);
            pts.set(x, pts.get(x) + res); pts.set(y, pts.get(y) + 1 - res);
          }
        }
      }
      const max = Math.max(...pts.values());
      vivos = vivos.filter((i) => pts.get(i) === max);
    }
  }
  while (vivos.length > 1) {
    const r = forca('blitz');
    const [x, y] = [vivos[0], vivos[1]];
    const pr = probs(modelos.blitz, r[x], r[y]);
    vivos = rnd() < pr.v ? [x, ...vivos.slice(2)] : [y, ...vivos.slice(2)];
  }
  return vivos[0];
}

// Emparelhamento suíço simplificado (no espírito do sistema holandês): grupos de pontuação de
// cima para baixo, metade de cima contra metade de baixo por rating, sem repetir confronto;
// quem sobra flutua para o grupo de baixo. Cores: quem teve menos brancas fica de brancas.
export function emparelharSuico(m, pts, rt, feitos) {
  const jogaram = new Set(), brancas = new Float64Array(m);
  for (const [b, p] of feitos) { jogaram.add(b * 10000 + p); jogaram.add(p * 10000 + b); brancas[b]++; brancas[p]--; }
  const grupos = new Map();
  for (let i = 0; i < m; i++) {
    if (!grupos.has(pts[i])) grupos.set(pts[i], []);
    grupos.get(pts[i]).push(i);
  }
  const pares = [];
  let flutuam = [];
  const notas = [...grupos.keys()].sort((a, b) => b - a);
  for (let g = 0; g < notas.length; g++) {
    const grupo = [...flutuam, ...grupos.get(notas[g])].sort((a, b) => pts[b] - pts[a] || rt[b] - rt[a]);
    const ultimo = g === notas.length - 1;
    if (ultimo) {
      // último grupo: busca em profundidade um emparelhamento completo sem repetição
      let sol = parearSemRepetir(grupo, jogaram, { passos: 0 });
      if (!sol) {
        // sem saída no fim: refaz tudo em ordem de classificação, sem grupos
        const todos = [...Array(m).keys()].sort((a, b) => pts[b] - pts[a] || rt[b] - rt[a]);
        sol = parearSemRepetir(todos, jogaram, { passos: 0 }) ?? parearEmOrdem(todos);
        pares.length = 0;
      }
      for (const [a, b] of sol) pares.push(brancas[a] <= brancas[b] ? [a, b] : [b, a]);
      break;
    }
    const livres = new Set(grupo);
    const metade = Math.floor(grupo.length / 2);
    for (let k = 0; k < grupo.length; k++) {
      const a = grupo[k];
      if (!livres.has(a)) continue;
      livres.delete(a);
      const cand = k < metade ? [...grupo.slice(metade), ...grupo.slice(k + 1, metade)] : grupo.slice(k + 1);
      let b = cand.find((x) => livres.has(x) && !jogaram.has(a * 10000 + x));
      if (b === undefined) { livres.add(a); continue; }
      livres.delete(b);
      pares.push(brancas[a] <= brancas[b] ? [a, b] : [b, a]);
    }
    flutuam = [...livres];
  }
  return pares;
}

// Emparelha a lista toda sem repetir confronto (o primeiro livre com o adversário mais próximo
// possível); null se não houver jeito. Com número ímpar, o último sem par fica de folga.
function parearSemRepetir(lista, jogaram, conta) {
  if (lista.length < 2) return [];
  if (++conta.passos > 20000) return null;
  const [a, ...resto] = lista;
  for (let i = 0; i < resto.length; i++) {
    if (jogaram.has(a * 10000 + resto[i])) continue;
    const sub = parearSemRepetir([...resto.slice(0, i), ...resto.slice(i + 1)], jogaram, conta);
    if (sub) return [[a, resto[i]], ...sub];
  }
  return lista.length % 2 ? parearSemRepetir(resto, jogaram, conta) : null;
}

const parearEmOrdem = (lista) => Array.from({ length: Math.floor(lista.length / 2) }, (_, i) => [lista[2 * i], lista[2 * i + 1]]);
