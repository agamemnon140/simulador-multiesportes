// Refaz data/atp/elo_base.json: o Elo de cada jogador ao fim de ANO_BASE, a partir da base
// inteira (1968 em diante) em data/atp/cache/. A projeção parte dele e passa só as partidas de
// data/atp/partidas.csv, para a Action não baixar 60 anos de partidas a cada rodada.
//
//   node scripts/atp/ingerir.mjs --historico && node scripts/atp/base.mjs
import { writeFileSync } from 'node:fs';
import { carregarHistorico } from '../../engine/atp/historico.mjs';
import { replay } from '../../engine/atp/replay.mjs';
import { PADRAO } from '../../engine/atp/modelo.mjs';
import { ANO_BASE } from './constantes.mjs';
import { novoEstadoSaque, atualizarSaque } from '../../engine/atp/saque.mjs';
import { tipoPlacar } from '../../engine/atp/dados.mjs';

const DIR = new URL('../../data/atp/', import.meta.url);
const partidas = carregarHistorico(DIR, { ateAno: ANO_BASE, comTemporada: false });
const { estado } = replay(partidas, PADRAO);
// Só quem jogou nos últimos oito anos; os outros não voltam ao circuito.
const corte = `${ANO_BASE - 7}-01-01`;
const r = (x) => Math.round(x * 10) / 10;
const jog = Object.fromEntries(Object.values(estado.jog).filter((j) => j.ultima >= corte).map((j) => [j.id, {
  nome: j.nome, elo: r(j.elo), n: j.n, sup: { duro: r(j.sup.duro), saibro: r(j.sup.saibro), grama: r(j.sup.grama) }, nSup: j.nSup, ultima: j.ultima
}]));
const sq = novoEstadoSaque();
for (const m of partidas) if (tipoPlacar(m.placar) !== 'wo') atualizarSaque(sq, m);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const saque = { media: Object.fromEntries(Object.entries(sq.media).map(([k, v]) => [k, r4(v)])),
  jog: Object.fromEntries(Object.keys(jog).filter((id) => sq.jog[id]).map((id) => [id, { s: r4(sq.jog[id].s), r: r4(sq.jog[id].r), n: sq.jog[id].n }])) };
const nasc = Object.fromEntries(Object.keys(jog).filter((id) => estado.nasc[id] != null).map((id) => [id, Math.round(estado.nasc[id] * 1000) / 1000]));
writeFileSync(new URL('elo_base.json', DIR), JSON.stringify({ ate: `${ANO_BASE}-12-31`, ano: estado.ano, partidas: partidas.length, jogadores: jog, nascimento: nasc, saque }) + '\n');
console.log(`elo_base.json: ${Object.keys(jog).length} jogadores, ${partidas.length} partidas até ${ANO_BASE}`);
