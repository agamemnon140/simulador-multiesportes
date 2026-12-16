import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simularCopa, jogosDosGrupos } from '../../engine/copa-feminina/copa.mjs';
import { PADRAO, prepararJogos } from '../../engine/copa-feminina/modelo.mjs';

const torneio = JSON.parse(readFileSync(new URL('../../data/copa-feminina/torneio.json', import.meta.url), 'utf8'));
const times = new Set();
for (const g of Object.values(torneio.grupos)) for (const t of g) if (!/^R\d$/.test(t)) times.add(t);
for (const r of torneio.repescagem) { times.add(r.a); times.add(r.b); }
const forca = { atk: {}, def: {} };
let i = 0;
for (const t of times) { forca.atk[t] = Math.exp((i % 7) / 10); forca.def[t] = Math.exp(-(i % 5) / 10); i++; }

test('o torneio tem 8 grupos de 4 e 48 jogos de grupo, todos contra todos', () => {
  assert.equal(Object.keys(torneio.grupos).length, 8);
  const jogos = jogosDosGrupos(torneio);
  assert.equal(jogos.length, 48);
  for (const [g, ts] of Object.entries(torneio.grupos)) {
    assert.equal(ts.length, 4);
    const pares = new Set(jogos.filter((j) => j.grupo === g).map((j) => [j.casa, j.fora].sort().join('|')));
    assert.equal(pares.size, 6, `grupo ${g}`);
  }
});

test('as somas da simulação fecham', () => {
  const r = simularCopa(forca, torneio, PADRAO, { n: 400 });
  const soma = (k) => r.times.reduce((s, t) => s + t[k], 0);
  assert.ok(Math.abs(soma('titulo') - 1) < 1e-9);
  assert.ok(Math.abs(soma('final') - 2) < 1e-9);
  assert.ok(Math.abs(soma('oitavas') - 16) < 1e-9);
  assert.ok(Math.abs(soma('vaga') - 32) < 1e-9);
});

test('"e se": a vaga escolhida na repescagem e o resultado fixado valem em toda simulação', () => {
  const r = simularCopa(forca, torneio, PADRAO, { n: 300, escolhas: { R1: 'El Salvador', A112: 'fora' } });
  const t = Object.fromEntries(r.times.map((x) => [x.time, x]));
  assert.equal(t['El Salvador'].vaga, 1);
  assert.equal(t['Austria'].vaga, 0);
  assert.equal(r.jogos.A01.fora, 1);
});

test('determinística: a mesma semente dá o mesmo resultado', () => {
  assert.deepEqual(simularCopa(forca, torneio, PADRAO, { n: 200 }), simularCopa(forca, torneio, PADRAO, { n: 200 }));
});

test('todas as seleções da Copa e da repescagem estão na base de jogos', () => {
  const jogos = prepararJogos(readFileSync(new URL('../../data/copa-feminina/jogos.csv', import.meta.url), 'utf8'));
  const vistos = new Set(jogos.flatMap((j) => [j.casa, j.fora]));
  for (const t of times) assert.ok(vistos.has(t), t);
});

test('uma Copa sorteada (rastro) é coerente: 48 jogos de grupo, 15 do mata-mata, a campeã venceu a final', () => {
  const r = simularCopa(forca, torneio, PADRAO, { n: 1, semente: 11, rastro: true }).rastro;
  assert.equal(r.grupos.length, 48);
  assert.equal(r.mata_mata.length, 15);
  assert.equal(r.repescagem.length, 3);
  const fin = r.mata_mata.at(-1);
  assert.equal(fin.jogo, torneio.final.jogo);
  assert.equal(fin.vencedor, r.campeao);
  for (const [g, l] of Object.entries(r.classificacao)) {
    assert.equal(l.length, 4, g);
    assert.equal(l.reduce((a, t) => a + t.J, 0), 12);
  }
});
