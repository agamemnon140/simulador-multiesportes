// Um torneio de eliminação simples: montar a chave (cabeças de chave, byes, sorteio) e simular.
import { probElo, melhorDe5 } from './modelo.mjs';
import { probPartidaRapida } from './pontos.mjs';

// Tabela da conversão melhor de 3 → melhor de 5, para não resolver a equação a cada partida.
const TAB5 = Array.from({ length: 1001 }, (_, i) => melhorDe5(i / 1000));
export function probRapida(diff, escala, melhorDe) {
  const p = probElo(diff * escala);
  if (melhorDe !== 5) return p;
  const x = p * 1000, i = Math.floor(x);
  return i >= 1000 ? TAB5[1000] : TAB5[i] + (TAB5[i + 1] - TAB5[i]) * (x - i);
}

// Ordem das linhas da chave para as cabeças: [1, 2] → [1, 4, 3, 2] → [1, 8, 5, 4, 3, 6, 7, 2]...
// posicaoDaCabeca[s] = linha (0-based) da cabeça s+1 numa chave de P linhas.
export function linhasDasCabecas(P) {
  let ordem = [1, 2];
  while (ordem.length < P) {
    const n = ordem.length * 2;
    ordem = ordem.flatMap((x) => [x, n + 1 - x]);
  }
  const pos = new Array(P);
  ordem.forEach((s, linha) => { pos[s - 1] = linha; });
  return pos;
}

export const potencia2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));
export function nCabecas(tamanho) {
  if (tamanho >= 96) return 32;
  if (tamanho >= 48) return 16;
  if (tamanho >= 28) return 8;
  return Math.max(2, tamanho / 4);
}

function embaralhar(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Sorteio no regulamento da ATP: 1 e 2 em lados opostos, 3–4 sorteados nas vagas deles,
// depois 5–8, 9–16 e 17–32 por faixa. Byes para as primeiras cabeças. Os outros entram ao acaso.
// `entrantes` vem na ordem do ranking (cabeças primeiro). Devolve as linhas (índice do
// entrante ou −1 para bye).
export function sortearChave(entrantes, tamanho, rnd) {
  const P = potencia2(tamanho);
  const nCab = Math.min(nCabecas(tamanho), entrantes.length);
  const pos = linhasDasCabecas(P);
  const linhas = new Array(P).fill(null);
  for (let ini = 0, fx = 1; ini < nCab; ini += fx, fx = ini < 2 ? 1 : ini) {
    const fim = Math.min(nCab, ini + fx);
    const vagas = embaralhar(pos.slice(ini, fim), rnd);
    for (let s = ini; s < fim; s++) linhas[vagas[s - ini]] = s;
  }
  const byes = P - Math.min(tamanho, entrantes.length + 0);
  for (let s = 0; s < byes && s < nCab; s++) linhas[pos[s] ^ 1] = -1;
  const livres = [];
  for (let i = 0; i < P; i++) if (linhas[i] === null) livres.push(i);
  embaralhar(livres, rnd);
  let k = nCab;
  for (const i of livres) linhas[i] = k < entrantes.length ? k++ : -1;
  return linhas;
}

// Simula uma chave uma vez. `linhas`: índice do jogador em `notas` ou −1 (bye).
// `notas[i]`: nota do jogador na superfície. `fixos`: Map "rodada|i|j" → vencedor (resultado real).
// Devolve `vitorias[i]` (rodadas vencidas, bye conta) e o campeão.
// `forcado`: índice que vence todas as partidas que jogar ("e se" de escolher o campeão).
// `prob(a, b)`: chance de a vencer b; sem ela, só o Elo das `notas`.
export function simularChave(linhas, notas, { escala, melhorDe, rnd, fixos = null, vitorias = null, forcado = -1, prob = null }) {
  const v = vitorias ?? new Array(notas.length).fill(0);
  let vivos = linhas.slice();
  let rodada = 0;
  while (vivos.length > 1) {
    const prox = new Array(vivos.length / 2);
    for (let i = 0; i < vivos.length; i += 2) {
      const a = vivos[i], b = vivos[i + 1];
      let g;
      if (a < 0) g = b; else if (b < 0) g = a;
      else if (a === forcado || b === forcado) g = forcado;
      else {
        const f = fixos?.get(`${rodada}|${a}|${b}`) ?? fixos?.get(`${rodada}|${b}|${a}`);
        g = f !== undefined ? f : rnd() < (prob ? prob(a, b) : probRapida(notas[a] - notas[b], escala, melhorDe)) ? a : b;
      }
      if (g >= 0) v[g]++;
      prox[i / 2] = g;
    }
    vivos = prox;
    rodada++;
  }
  return { vitorias: v, campeao: vivos[0] };
}

// Nome das rodadas a partir do número de vitórias necessárias numa chave de P linhas.
export function nomesRodadas(P) {
  const n = Math.log2(P);
  const fim = ['F', 'SF', 'QF'];
  return Array.from({ length: n }, (_, r) => {
    const restam = n - r; // rodada r tem 2^restam jogadores
    return restam <= 3 ? fim[restam - 1] : `R${2 ** restam}`;
  });
}

// Mistura do Elo com o modelo de pontos no saque, em log-odds (peso escolhido no backtest,
// eval/atp_pontos.mjs). `sa`, `sb`: { s, r } de cada um; `media`: média da superfície.
const logit = (p) => Math.log(p / (1 - p));
export function probMista(diffElo, sa, sb, { escala, melhorDe, media, encolher, peso }) {
  const pe = Math.min(Math.max(probRapida(diffElo, escala, melhorDe), 1e-4), 1 - 1e-4);
  if (!peso || !sa || !sb) return pe;
  const lim = (x) => Math.min(0.9, Math.max(0.3, x));
  const pp = Math.min(Math.max(probPartidaRapida(lim(media + encolher * (sa.s - sb.r)), lim(media + encolher * (sb.s - sa.r)), melhorDe), 1e-4), 1 - 1e-4);
  return 1 / (1 + Math.exp(-((1 - peso) * logit(pe) + peso * logit(pp))));
}
