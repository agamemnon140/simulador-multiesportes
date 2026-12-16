// Classificação e desempates da NFL (regras oficiais, com duas simplificações: os critérios
// de pontos viram o saldo de pontos em todos os jogos, e o último é o sorteio).
// https://operations.nfl.com/the-rules/nfl-tie-breaking-procedures/
import { conf, divisao, SIGLAS, DIVISOES } from './times.mjs';

// jogos: [{ casa, fora, pc, pf }] da temporada regular, todos com placar.
export function montarTabela(jogos) {
  const t = {};
  for (const s of SIGLAS) t[s] = { time: s, v: 0, d: 0, e: 0, saldo: 0, jogos: [] };
  for (const j of jogos) {
    const r = j.pc > j.pf ? 1 : j.pc < j.pf ? 0 : 0.5;
    t[j.casa].jogos.push({ adv: j.fora, r });
    t[j.fora].jogos.push({ adv: j.casa, r: 1 - r });
    t[j.casa].saldo += j.pc - j.pf;
    t[j.fora].saldo += j.pf - j.pc;
    for (const [a, x] of [[j.casa, r], [j.fora, 1 - r]]) {
      if (x === 1) t[a].v++; else if (x === 0) t[a].d++; else t[a].e++;
    }
  }
  for (const s of SIGLAS) t[s].pct = pct(t[s].jogos);
  return t;
}

function pct(lista) {
  if (!lista.length) return 0;
  return lista.reduce((a, g) => a + g.r, 0) / lista.length;
}

const contra = (tab, a, grupo) => tab[a].jogos.filter((g) => grupo.includes(g.adv));
const vitoriasSobre = (tab, a) => tab[a].jogos.filter((g) => g.r === 1).map((g) => g.adv);

// Força das vitórias: aproveitamento somado dos times que ele venceu (uma vez por vitória).
const forcaVitorias = (tab, a) => pct(vitoriasSobre(tab, a).flatMap((adv) => tab[adv].jogos));
const forcaTabela = (tab, a) => pct(tab[a].jogos.flatMap((g) => tab[g.adv].jogos));

function comuns(tab, grupo) {
  const advs = grupo.map((a) => new Set(tab[a].jogos.map((g) => g.adv)));
  return [...advs[0]].filter((x) => advs.every((s) => s.has(x)));
}

// Fica com os de maior valor; devolve null se o critério não separa ninguém.
function filtrar(grupo, valor) {
  const vals = grupo.map(valor);
  const max = Math.max(...vals);
  const fica = grupo.filter((_, i) => Math.abs(vals[i] - max) < 1e-9);
  return fica.length < grupo.length ? fica : null;
}

// Critérios de confronto direto para 3 ou mais no wild card: só vale varrida.
function diretoWildCard(tab, grupo) {
  if (grupo.length === 2) return filtrar(grupo, (a) => pct(contra(tab, a, grupo)));
  for (const a of grupo) {
    const outros = grupo.filter((x) => x !== a);
    if (outros.every((o) => tab[a].jogos.some((g) => g.adv === o)) && outros.every((o) => contra(tab, a, [o]).every((g) => g.r === 1))) return [a];
  }
  const varridos = grupo.filter((a) => {
    const outros = grupo.filter((x) => x !== a);
    return outros.every((o) => tab[a].jogos.some((g) => g.adv === o)) && contra(tab, a, outros).every((g) => g.r === 0);
  });
  return varridos.length && varridos.length < grupo.length ? grupo.filter((a) => !varridos.includes(a)) : null;
}

function criterios(tab, modo) {
  const div = (grupo) => filtrar(grupo, (a) => pct(contra(tab, a, SIGLAS.filter((x) => divisao(x) === divisao(a)))));
  const conferencia = (grupo) => filtrar(grupo, (a) => pct(contra(tab, a, SIGLAS.filter((x) => conf(x) === conf(a)))));
  const comum = (grupo) => {
    const c = comuns(tab, grupo);
    if (modo === 'wildcard' && c.length < 4) return null;
    return filtrar(grupo, (a) => pct(contra(tab, a, c)));
  };
  const sov = (grupo) => filtrar(grupo, (a) => forcaVitorias(tab, a));
  const sos = (grupo) => filtrar(grupo, (a) => forcaTabela(tab, a));
  const saldo = (grupo) => filtrar(grupo, (a) => tab[a].saldo);
  if (modo === 'divisao') {
    const direto = (grupo) => filtrar(grupo, (a) => pct(contra(tab, a, grupo)));
    return [direto, div, comum, conferencia, sov, sos, saldo];
  }
  return [(g) => diretoWildCard(tab, g), conferencia, comum, sov, sos, saldo];
}

// O melhor de um grupo empatado. Quando um critério separa parte do grupo, recomeça do
// primeiro critério com quem sobrou (a regra da NFL).
export function melhor(tab, grupo, modo, rnd) {
  let g = [...grupo];
  recomeco: while (g.length > 1) {
    for (const c of criterios(tab, modo)) {
      const r = c(g);
      if (r) { g = r; continue recomeco; }
    }
    return g[Math.floor(rnd() * g.length)];
  }
  return g[0];
}

// Ordena um grupo de times: por aproveitamento, e os empatados um a um pelo desempate.
function ordenar(tab, grupo, modo, rnd, escolher = (g) => melhor(tab, g, modo, rnd)) {
  const resto = [...grupo];
  const saida = [];
  while (resto.length) {
    const max = Math.max(...resto.map((a) => tab[a].pct));
    const topo = resto.filter((a) => Math.abs(tab[a].pct - max) < 1e-9);
    const a = topo.length === 1 ? topo[0] : escolher(topo);
    saida.push(a);
    resto.splice(resto.indexOf(a), 1);
  }
  return saida;
}

export function ordenarDivisao(tab, div, rnd) {
  return ordenar(tab, SIGLAS.filter((s) => divisao(s) === div), 'divisao', rnd);
}

// Wild card: entre empatados da mesma divisão, só o melhor da divisão disputa o desempate.
function melhorWildCard(tab, grupo, rnd, ordemDiv) {
  const porDiv = {};
  for (const a of grupo) (porDiv[divisao(a)] ??= []).push(a);
  const candidatos = Object.values(porDiv).map((l) => l.sort((x, y) => ordemDiv[x] - ordemDiv[y])[0]);
  return candidatos.length === 1 ? candidatos[0] : melhor(tab, candidatos, 'wildcard', rnd);
}

// Seeds 1–7 de cada conferência e a ordem de cada divisão.
export function semear(tab, rnd) {
  const ordemDiv = {};
  const divs = {};
  for (const d of DIVISOES) {
    divs[d] = ordenarDivisao(tab, d, rnd);
    divs[d].forEach((a, i) => { ordemDiv[a] = i; });
  }
  const seeds = {};
  for (const c of ['AFC', 'NFC']) {
    const campeoes = DIVISOES.filter((d) => d.startsWith(c)).map((d) => divs[d][0]);
    const topo = ordenar(tab, campeoes, 'wildcard', rnd);
    const outros = SIGLAS.filter((s) => conf(s) === c && !campeoes.includes(s));
    const wc = ordenar(tab, outros, 'wildcard', rnd, (g) => melhorWildCard(tab, g, rnd, ordemDiv));
    seeds[c] = [...topo, ...wc];
  }
  return { seeds, divs };
}
