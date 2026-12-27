// Quem já travou o seed: vai aos playoffs e termina na mesma posição da conferência, seja qual
// for o resto da temporada regular. É o time que poupa titulares (eval/sem_objetivo.mjs).
//
// A conta olha os times dois a dois: A termina à frente de B "com certeza" se o pior caso de A
// ainda fica acima do melhor caso de B, ou empata com ele e A leva a melhor no confronto direto e
// depois na divisão (rivais de divisão) ou na conferência. Os outros desempates e os empates de
// três ou mais não entram; o time que só travou por eles conta como ainda em disputa (erra para
// o lado de não descontar).
import { SIGLAS, conf, divisao, DIVISOES } from './times.mjs';

const ix = Object.fromEntries(SIGLAS.map((t, i) => [t, i]));
const N = SIGLAS.length;
const CONF = SIGLAS.map(conf);
const DIV = SIGLAS.map((t) => DIVISOES.indexOf(divisao(t)));
const RIVAIS = SIGLAS.map((_, a) => SIGLAS.map((_, b) => b).filter((b) => b !== a && CONF[b] === CONF[a]));
const TIMES_DIV = DIVISOES.map((_, d) => SIGLAS.map((_, i) => i).filter((i) => DIV[i] === d));

export function novaCampanha() {
  const v = () => new Int16Array(N);
  return { pts: v(), resta: v(), ptsDiv: v(), restaDiv: v(), ptsConf: v(), restaConf: v(), h2h: new Int8Array(N * N), restaH2h: new Int8Array(N * N) };
}
export const copiarCampanha = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.slice()]));

export function agendar(c, casa, fora) {
  const a = ix[casa], b = ix[fora];
  c.resta[a]++; c.resta[b]++; c.restaH2h[a * N + b]++; c.restaH2h[b * N + a]++;
  if (DIV[a] === DIV[b]) { c.restaDiv[a]++; c.restaDiv[b]++; }
  if (CONF[a] === CONF[b]) { c.restaConf[a]++; c.restaConf[b]++; }
}

// Um jogo agendado que terminou com esta margem do mandante.
export function encerrar(c, casa, fora, margem) {
  const a = ix[casa], b = ix[fora], s = Math.sign(margem);
  c.resta[a]--; c.resta[b]--; c.restaH2h[a * N + b]--; c.restaH2h[b * N + a]--;
  c.pts[a] += 1 + s; c.pts[b] += 1 - s;
  c.h2h[a * N + b] += s; c.h2h[b * N + a] -= s;
  if (DIV[a] === DIV[b]) { c.restaDiv[a]--; c.restaDiv[b]--; c.ptsDiv[a] += 1 + s; c.ptsDiv[b] += 1 - s; }
  if (CONF[a] === CONF[b]) { c.restaConf[a]--; c.restaConf[b]--; c.ptsConf[a] += 1 + s; c.ptsConf[b] += 1 - s; }
}

// A campanha de uma temporada: jogos da temporada regular, disputados ou não.
export function campanhaDe(jogos) {
  const c = novaCampanha();
  for (const j of jogos) {
    agendar(c, j.casa, j.fora);
    if (j.placar_casa !== null) encerrar(c, j.casa, j.fora, j.placar_casa - j.placar_fora);
  }
  return c;
}

// Devolve o conjunto das siglas travadas. vagas = seeds por conferência (7 desde 2020, 6 antes).
export function seedsTravados(c, vagas = 7) {
  const { pts, resta, ptsDiv, restaDiv, ptsConf, restaConf, h2h, restaH2h } = c;
  // O empate no limite só acontece se A perder tudo e B ganhar tudo: os desempates são contados
  // nesse caso.
  const acima = (a, b) => {
    const d = pts[a] - pts[b] - 2 * resta[b];
    if (d !== 0) return d > 0;
    const direto = h2h[a * N + b] - restaH2h[a * N + b];
    if (direto !== 0) return direto > 0;
    return DIV[a] === DIV[b] ? ptsDiv[a] > ptsDiv[b] + 2 * restaDiv[b] : ptsConf[a] > ptsConf[b] + 2 * restaConf[b];
  };
  const fora = new Set();
  proximo: for (let t = 0; t < N; t++) {
    // sem folga nenhuma sobre os rivais no começo da temporada: sai cedo
    if (resta[t] > 5) continue;
    const rel = new Int8Array(N); // 1 = termina acima de t, −1 = abaixo, 0 = indefinido
    for (const b of RIVAIS[t]) rel[b] = acima(t, b) ? -1 : acima(b, t) ? 1 : 0;
    const daDiv = TIMES_DIV[DIV[t]].filter((b) => b !== t);
    const campeao = daDiv.every((b) => rel[b] === -1);
    if (!campeao && !daDiv.some((b) => rel[b] === 1)) continue;
    let pos = 1;
    for (let d = 0; d < DIVISOES.length; d++) {
      const times = TIMES_DIV[d];
      if (CONF[times[0]] !== CONF[t]) continue;
      const propria = d === DIV[t];
      if (campeao) {
        // só o campeão das outras divisões pode ficar na frente
        if (propria) continue;
        const cand = times.filter((a) => !times.some((b) => b !== a && acima(b, a)));
        if (cand.every((b) => rel[b] === 1)) pos++;
        else if (!cand.every((b) => rel[b] === -1)) continue proximo;
      } else {
        // wild card: na frente dele estão os 4 campeões e os outros que terminam acima
        const cand = times.filter((a) => a !== t && !times.some((b) => b !== a && acima(b, a)));
        const outros = times.filter((b) => b !== t);
        if (cand.length === 1) {
          const resto = outros.filter((b) => b !== cand[0]);
          if (resto.some((b) => rel[b] === 0)) continue proximo;
          pos += 1 + resto.filter((b) => rel[b] === 1).length;
        } else {
          // campeão indefinido: só não muda nada se todos os candidatos terminam acima dele
          // (ou todos abaixo)
          const s = rel[cand[0]];
          if (!s || cand.some((b) => rel[b] !== s) || outros.some((b) => rel[b] === 0)) continue proximo;
          const acimaDele = outros.filter((b) => rel[b] === 1).length;
          pos += s === 1 ? acimaDele : acimaDele + 1;
        }
      }
    }
    if (pos <= vagas) fora.add(SIGLAS[t]);
  }
  return fora;
}
