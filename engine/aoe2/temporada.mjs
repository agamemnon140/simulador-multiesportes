// Temporada S-Tier: os torneios do calendário que ainda não têm chave, com o campo estimado.
//
// Para cada torneio e cada simulação:
//   - campo = participantes anunciados (16 se ainda não há número);
//   - convidados: 3/4 das vagas pelos mais fortes, com a força perturbada (forma, quem aceita
//     o convite); o resto sai de qualificatória, sorteado entre os 30 seguintes;
//   - chave de eliminação simples com cabeças pela força (byes para os primeiros quando o campo
//     não é potência de 2), séries melhor de 5 e final melhor de 7, jogo a jogo (serie.mjs).
// Prêmio: a divisão anunciada quando houver; senão 40% ao campeão, 20% ao vice, 10% a cada
// semifinalista e 5% a cada quadrifinalista (estimativa).
import { mulberry32, normal } from '../rng.mjs';
import { simularSerie } from './serie.mjs';

export const SEMENTE = 20261216;
export const DIVISAO = { 1: 0.4, 2: 0.2, 3: 0.1, 5: 0.05 };
const POOL_MAPAS = ['arabia', 'arena', 'nomad', 'four lakes', 'hideout', 'golden pit', 'socotra'];

// Ordem das cabeças numa chave de tamanho t (1 contra t, 2 contra t−1, lados equilibrados).
export function ordemCabecas(t) {
  let o = [1];
  while (o.length < t) { const m = o.length * 2 + 1; o = o.flatMap((s) => [s, m - s]); }
  return o;
}

function premioDa(colocacao, total, divisao = DIVISAO) {
  if (!total) return 0;
  if (colocacao === 1) return total * divisao[1];
  if (colocacao === 2) return total * divisao[2];
  if (colocacao <= 4) return total * divisao[3];
  if (colocacao <= 8) return total * divisao[5];
  return 0;
}

export function simularTemporadaS(eventos, jogadores, ctx, { n = 2000, semente = SEMENTE, ruido = 40 } = {}) {
  const rnd = mulberry32(semente);
  const base = [...jogadores].sort((a, b) => b.forca - a.forca).slice(0, 80);
  const acc = Object.fromEntries(base.map((j) => [j.id, { titulos: 0, algum: 0, premio: 0, porEvento: {}, participa: {} }]));
  for (let it = 0; it < n; it++) {
    const titulosNesta = {};
    for (const ev of eventos) {
      const campo = Math.min(base.length, ev.participantes || 16);
      const nConv = Math.round(campo * 0.75);
      const ordem = base.map((j) => ({ j, f: j.forca + ruido * normal(rnd) })).sort((a, b) => b.f - a.f);
      const conv = ordem.slice(0, nConv).map((x) => x.j);
      const resto = ordem.slice(nConv, nConv + 30).map((x) => x.j);
      for (let k = 0; conv.length < campo && resto.length; k++) conv.push(resto.splice(Math.floor(rnd() * resto.length), 1)[0]);
      const sementes = conv.sort((a, b) => b.forca - a.forca);
      let t = 1;
      while (t < sementes.length) t *= 2;
      let vivos = ordemCabecas(t).map((s) => sementes[s - 1] ?? null);
      const colocacao = {};
      for (const j of sementes) (acc[j.id].participa[ev.id] = (acc[j.id].participa[ev.id] ?? 0) + 1);
      while (vivos.length > 1) {
        const prox = [];
        const final = vivos.length === 2;
        for (let i = 0; i < vivos.length; i += 2) {
          const a = vivos[i], b = vivos[i + 1];
          if (!a || !b) { prox.push(a ?? b); continue; }
          const r = simularSerie(a, b, { bestof: final ? 7 : 5, pool: POOL_MAPAS, regra: 'perdedor', semRepetir: true }, ctx, rnd);
          const [v, p] = r.vencedor === 'a' ? [a, b] : [b, a];
          colocacao[p.id] = vivos.length; // perdeu numa rodada de `vivos.length` jogadores
          prox.push(v);
        }
        vivos = prox;
      }
      const campeao = vivos[0];
      colocacao[campeao.id] = 1;
      for (const [id, c] of Object.entries(colocacao)) {
        const lugar = c === 1 ? 1 : c === 2 ? 2 : c;
        acc[id].premio += premioDa(lugar, ev.premio) / n;
      }
      acc[campeao.id].titulos += 1 / n;
      acc[campeao.id].porEvento[ev.id] = (acc[campeao.id].porEvento[ev.id] ?? 0) + 1 / n;
      titulosNesta[campeao.id] = true;
    }
    for (const id of Object.keys(titulosNesta)) acc[id].algum += 1 / n;
  }
  return base.map((j) => ({
    id: j.id, nome: j.nome, forca: j.forca,
    titulos: acc[j.id].titulos, algum: acc[j.id].algum, premio: acc[j.id].premio,
    porEvento: acc[j.id].porEvento,
    participa: Object.fromEntries(Object.entries(acc[j.id].participa).map(([k, v]) => [k, v / n]))
  })).sort((a, b) => b.titulos - a.titulos || b.premio - a.premio);
}
