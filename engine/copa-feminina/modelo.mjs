// Modelo das seleções femininas: o motor do futebol (engine/futebol/) sobre todos os jogos de
// seleções desde 1956. Cada seleção tem a força única (ataque e defesa); todo jogo mexe nela,
// inclusive amistoso. Parâmetros medidos em eval/copa-feminina_backtest.mjs.
import { lerCsv } from '../csv.mjs';
import { novaForca, replay } from '../futebol/forca.mjs';

export const PADRAO = {
  alfa: { atk: 0.10, def: 0.16 }, // os alfas "base" do motor do Brasileirão
  total: 2.4,        // gols esperados num jogo entre seleções do mesmo nível
  pesoCasa: 0.56,    // fatia dos gols do mandante fora de campo neutro (a do Brasileirão)
  pesoAmistoso: 1,   // amistoso mexe na força como jogo oficial (meio peso não melhorou)
  estreia: 0,        // ρ de quem aparece pela primeira vez
  par: true          // normalização pelo par (engine/futebol/forca.mjs, normalizadores)
};

// O ponto de partida do backtest: os números do motor do Brasileirão, sem ajuste.
export const BASE_BRASILEIRAO = { alfa: { atk: 0.05, def: 0.08 }, total: 2.5, pesoCasa: 0.56, pesoAmistoso: 1, estreia: 0, par: false };

const AMISTOSO = /^Friendly$|Cup$|Tournament$|Four Nations|SheBelieves|Algarve|Cyprus|Pinatar|Arnold Clark|Tournoi|Istria|Turkish|Women's Revelations/i;
const OFICIAL = /World Cup|Olympic|Euro|Nations League|Asian Cup|AFC Championship|Copa América|Gold Cup|CONCACAF|Africa Cup|African Championship|qualification|Asian Games|SheBelieves Cup/i;
export const eAmistoso = (t) => !OFICIAL.test(t) && AMISTOSO.test(t) || t === 'Friendly';

export function prepararJogos(texto) {
  return lerCsv(texto).map((j) => ({ ...j, gc: +j.gc, gf: +j.gf, neutro: j.neutro === '1', amistoso: eAmistoso(j.torneio) }));
}

// Gols esperados de cada lado e peso do jogo. Mandante sem campo neutro fica com `pesoCasa`
// dos gols esperados.
export const contextoDe = (p) => (g) => {
  const pc = g.neutro ? 0.5 : p.pesoCasa;
  return { mc: p.total * pc, mf: p.total * (1 - pc), w: g.amistoso ? p.pesoAmistoso : 1, par: p.par };
};

export function rodar(jogos, p = PADRAO, { ate } = {}) {
  const forca = novaForca();
  const lista = ate ? jogos.filter((j) => j.data < ate) : jogos;
  const previsoes = replay(lista, forca, contextoDe(p), { alfa: p.alfa, novo: () => p.estreia });
  return { forca, previsoes };
}
