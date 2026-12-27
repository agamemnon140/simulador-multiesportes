import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepararJogos } from '../../engine/nfl/dados.mjs';
import { travadosPorJogo } from '../../engine/nfl/replay.mjs';
import { campanhaDe, seedsTravados } from '../../engine/nfl/travado.mjs';
import { montarTabela, semear } from '../../engine/nfl/desempate.mjs';
import { estadoInicial, diferenca, PADRAO } from '../../engine/nfl/modelo.mjs';
import { simularTemporada } from '../../engine/nfl/temporada.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

const jogos = prepararJogos(readFileSync(new URL('../../data/nfl/jogos.csv', import.meta.url), 'utf8'));
const regular = (t) => jogos.filter((j) => j.temporada === t && j.tipo === 'REG' && j.placar_casa !== null);

test('quem a regra diz travado nunca muda de seed, seja qual for o resto da temporada', () => {
  const rnd = mulberry32(5);
  let achados = 0;
  for (const t of [2021, 2022, 2023, 2024, 2025]) for (const semana of [17, 18]) {
    const reg = regular(t).map((j) => (j.semana >= semana ? { ...j, placar_casa: null, placar_fora: null } : j));
    const trav = seedsTravados(campanhaDe(reg));
    achados += trav.size;
    const seed = {};
    for (let i = 0; i < 150; i++) {
      const tab = montarTabela(reg.map((j) => {
        if (j.placar_casa !== null) return { casa: j.casa, fora: j.fora, pc: j.placar_casa, pf: j.placar_fora };
        const casa = rnd() < 0.5;
        return { casa: j.casa, fora: j.fora, pc: casa ? 7 : 0, pf: casa ? 0 : 7 };
      }));
      const { seeds } = semear(tab, rnd);
      for (const c of ['AFC', 'NFC']) seeds[c].forEach((k, p) => { if (trav.has(k)) (seed[k] ??= new Set()).add(p); });
    }
    for (const k of trav) { assert.equal(seed[k].size, 1, `${t} semana ${semana}: ${k}`); assert.ok([...seed[k]][0] < 7); }
  }
  assert.ok(achados >= 5, `só ${achados} travados`);
});

test('a situação é a do começo da semana e ninguém trava em outubro', () => {
  const trav = travadosPorJogo(jogos);
  assert.ok(regular(2024).filter((j) => j.semana <= 8).every((j) => trav[j.id].size === 0));
  // Kansas City garantiu o seed 1 da AFC de 2024 antes da semana 18
  assert.ok(trav[regular(2024).find((j) => j.semana === 18 && (j.casa === 'KC' || j.fora === 'KC')).id].has('KC'));
});

test('o desconto tira pontos só do time travado', () => {
  const e = estadoInicial(), j = { casa: 'KC', fora: 'DEN', tipo: 'REG', neutro: false };
  assert.equal(diferenca(e, j) - diferenca(e, j, {}, { casa: 230, fora: 0 }), 230);
  assert.equal(diferenca(e, j) - diferenca(e, j, {}, { casa: 0, fora: 230 }), -230);
});

test('na simulação, o travado vence menos do que venceria sem o desconto', () => {
  const t = jogos.filter((j) => j.temporada === 2024 && j.tipo === 'REG')
    .map((j) => (j.semana === 18 ? { ...j, placar_casa: null, placar_fora: null, qb_casa_id: '', qb_fora_id: '' } : j));
  const e = estadoInicial();
  const j = t.find((x) => x.semana === 18 && (x.casa === 'KC' || x.fora === 'KC'));
  const kc = (p) => { const r = simularTemporada({ ...e, p }, t, { n: 1500, semente: 2 }).proximos.find((x) => x.id === j.id); return { p: j.casa === 'KC' ? r.prob_casa : 1 - r.prob_casa, travado: r.travado[j.casa === 'KC' ? 0 : 1] }; };
  const com = kc(PADRAO), sem = kc({ ...PADRAO, travado: 0 });
  assert.equal(com.travado, 1);
  assert.ok(com.p < sem.p - 0.2, `${com.p} contra ${sem.p}`);
});
