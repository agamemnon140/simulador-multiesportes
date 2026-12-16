// Elo de torneio de AoE2, jogo a jogo (cada jogo de uma série melhor de N conta), com o rating
// da ladder misturado como termômetro de forma.
//
// Partidas (jogos) em ordem de data: [{ data, a: [ids], b: [ids], y, mapa }] (y = 1 se o lado A
// venceu). 1v1 tem um id de cada lado; jogo de times tem vários, e mexe só no Elo de times
// (separado do 1v1), pela média dos lados.
//
// K decrescente com a experiência (como no Elo de tênis do 538): K = k0 / (jogos + 5)^0,4.
// Quem estreia parte de `inicial`; se tiver rating de ladder, parte dele convertido.
// Força para prever = (1 − w) · Elo + w · (ladder − deslocamento), quando há ladder.
import { LN10_400, sigmoide, DIMENSOES } from './modelo.mjs';

export const PARAMETROS = {
  k0: 250, inicial: 1500, w: 0.3, deslocamento: 900, kMapa: 0.15, regressao: 0.1
};

export function criarEstado() {
  return { um: new Map(), times: new Map() };
}

function jogador(tab, id, inicial) {
  let j = tab.get(id);
  if (!j) { j = { elo: inicial, jogos: 0, mapas: Object.fromEntries(DIMENSOES.map((d) => [d, 0])), ultima: null }; tab.set(id, j); }
  return j;
}

// Força de previsão de um jogador num dado momento.
export function forca(estado, id, { ladder = null, times = false, par = PARAMETROS } = {}) {
  const tab = times ? estado.times : estado.um;
  const j = tab.get(id);
  const base = j ? j.elo : ladder != null ? ladder - par.deslocamento : par.inicial;
  if (ladder == null) return base;
  // Com pouco histórico de torneio, a ladder pesa mais.
  const conf = j ? j.jogos / (j.jogos + 20) : 0;
  const w = par.w + (1 - par.w) * (1 - conf) * 0.5;
  return (1 - w) * base + w * (ladder - par.deslocamento);
}

// Chance do lado A num jogo (média dos lados nos jogos de times).
export function chanceJogo(estado, jogo, { ladder = {}, mapas = null, par = PARAMETROS } = {}) {
  const times = jogo.a.length > 1;
  const media = (ids) => ids.reduce((s, id) => s + forca(estado, id, { ladder: ladder[id] ?? null, times, par }), 0) / ids.length;
  let dif = media(jogo.a) - media(jogo.b);
  if (!times && mapas) {
    const pm = mapas[jogo.mapa];
    if (pm) {
      const ja = estado.um.get(jogo.a[0]), jb = estado.um.get(jogo.b[0]);
      for (const d of DIMENSOES) dif += ((ja?.mapas[d] ?? 0) - (jb?.mapas[d] ?? 0)) * (pm[d] ?? 0);
    }
  }
  return sigmoide(LN10_400 * dif);
}

// Atualiza o estado com o resultado de um jogo; devolve a chance prevista antes dele.
export function atualizar(estado, jogo, { ladder = {}, mapas = null, par = PARAMETROS } = {}) {
  const p = chanceJogo(estado, jogo, { ladder, mapas, par });
  const times = jogo.a.length > 1;
  const tab = times ? estado.times : estado.um;
  const lados = [[jogo.a, jogo.y - p], [jogo.b, p - jogo.y]];
  for (const [ids, delta] of lados) {
    for (const id of ids) {
      const j = jogador(tab, id, ladder[id] != null ? ladder[id] - par.deslocamento : par.inicial);
      // Regressão à média de quem ficou mais de um ano sem jogar.
      if (j.ultima && jogo.data && diasEntre(j.ultima, jogo.data) > 365) j.elo += par.regressao * (par.inicial - j.elo);
      const K = par.k0 / Math.pow(j.jogos + 5, 0.4);
      j.elo += K * delta;
      if (!times && mapas?.[jogo.mapa]) {
        const pm = mapas[jogo.mapa];
        for (const d of DIMENSOES) j.mapas[d] += par.kMapa * K * delta * (pm[d] ?? 0);
      }
      j.jogos++;
      j.ultima = jogo.data;
    }
  }
  return p;
}

const diasEntre = (a, b) => (new Date(b) - new Date(a)) / 864e5;

// Replay de todos os jogos; devolve o estado e a lista de previsões { p, y, data, ... }.
export function replay(jogos, opcoes = {}) {
  const estado = criarEstado();
  const previsoes = [];
  for (const j of jogos) {
    const ladder = opcoes.ladderEm ? opcoes.ladderEm(j) : {};
    const p = atualizar(estado, j, { ...opcoes, ladder });
    previsoes.push({ p, y: j.y, data: j.data, times: j.a.length > 1, serie: j.serie });
  }
  return { estado, previsoes };
}
