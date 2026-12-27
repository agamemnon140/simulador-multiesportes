// Quem já travou a posição na conferência (1º a 10º), seja qual for o resto da temporada
// regular: é o time que poupa titulares na reta final (eval/sem_objetivo.mjs).
//
// A termina à frente de B "com certeza" se o pior caso de A ainda fica acima do melhor caso de B,
// ou empata com ele e A leva a melhor no confronto direto e depois na campanha na conferência. Os
// outros desempates não entram: o time que só travou por eles conta como ainda em disputa.

// conf: { time: 'Leste' | 'Oeste' }
export function novaCampanha(conf) {
  const times = Object.keys(conf), n = times.length;
  const ix = Object.fromEntries(times.map((t, i) => [t, i]));
  const rivais = times.map((t, a) => times.map((_, b) => b).filter((b) => b !== a && conf[times[b]] === conf[t]));
  return { times, n, ix, rivais, conf: times.map((t) => conf[t]), v: new Int16Array(n), resta: new Int16Array(n), vConf: new Int16Array(n), restaConf: new Int16Array(n), h2h: new Int8Array(n * n), restaH2h: new Int8Array(n * n) };
}
export const copiarCampanha = (c) => ({ ...c, v: c.v.slice(), resta: c.resta.slice(), vConf: c.vConf.slice(), restaConf: c.restaConf.slice(), h2h: c.h2h.slice(), restaH2h: c.restaH2h.slice() });

export function agendar(c, casa, fora) {
  const a = c.ix[casa], b = c.ix[fora], n = c.n;
  c.resta[a]++; c.resta[b]++; c.restaH2h[a * n + b]++; c.restaH2h[b * n + a]++;
  if (c.conf[a] === c.conf[b]) { c.restaConf[a]++; c.restaConf[b]++; }
}

export function encerrar(c, casa, fora, margem) {
  const a = c.ix[casa], b = c.ix[fora], n = c.n, s = margem > 0 ? 1 : -1;
  c.resta[a]--; c.resta[b]--; c.restaH2h[a * n + b]--; c.restaH2h[b * n + a]--;
  c.v[s > 0 ? a : b]++;
  c.h2h[a * n + b] += s; c.h2h[b * n + a] -= s;
  if (c.conf[a] === c.conf[b]) { c.restaConf[a]--; c.restaConf[b]--; c.vConf[s > 0 ? a : b]++; }
}

// A campanha de uma temporada: jogos da temporada regular, disputados ou não.
export function campanhaDe(jogos, conf) {
  const c = novaCampanha(conf);
  for (const j of jogos) {
    agendar(c, j.casa, j.fora);
    if (j.placar_casa !== null) encerrar(c, j.casa, j.fora, j.placar_casa - j.placar_fora);
  }
  return c;
}

// a termina à frente de b com certeza? O empate no limite só acontece se a perder tudo e b
// ganhar tudo: os desempates são contados nesse caso.
function acima(c, a, b) {
  const d = c.v[a] - c.v[b] - c.resta[b];
  if (d !== 0) return d > 0;
  const direto = c.h2h[a * c.n + b] - c.restaH2h[a * c.n + b];
  if (direto !== 0) return direto > 0;
  return c.vConf[a] > c.vConf[b] + c.restaConf[b];
}

// O time t está travado agora? vagas = 10 com o play-in (desde 2021), 8 antes.
export function posicaoTravada(c, t, vagas = 10) {
  const a = c.ix[t];
  if (c.resta[a] > 15) return false;
  let pos = 1;
  for (const b of c.rivais[a]) {
    if (acima(c, a, b)) continue;
    if (!acima(c, b, a)) return false;
    pos++;
  }
  return pos <= vagas;
}
