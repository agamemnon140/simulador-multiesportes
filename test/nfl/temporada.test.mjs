import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepararJogos, prepararQbs } from '../../engine/nfl/dados.mjs';
import { replay } from '../../engine/nfl/replay.mjs';
import { simularTemporada } from '../../engine/nfl/temporada.mjs';
import { montarTabela, semear, melhor } from '../../engine/nfl/desempate.mjs';
import { mulberry32 } from '../../engine/rng.mjs';
import { SIGLAS, conf } from '../../engine/nfl/times.mjs';

const ler = (f) => readFileSync(new URL(`../../data/nfl/${f}`, import.meta.url), 'utf8');
const jogos = prepararJogos(ler('jogos.csv'));
const { estado } = replay(jogos, prepararQbs(ler('qbs.csv')));
const temporada = jogos.filter((j) => j.temporada === estado.temporada);

test('as somas fecham: 7 seeds por conferência, 4 campeões de divisão, 1 campeão', () => {
  const r = simularTemporada(estado, temporada, { n: 400, semente: 1 });
  const soma = (k, c) => r.times.filter((t) => !c || t.conf === c).reduce((s, t) => s + t[k], 0);
  for (const c of ['AFC', 'NFC']) {
    assert.ok(Math.abs(soma('playoffs', c) - 7) < 1e-9);
    assert.ok(Math.abs(soma('divisao_p', c) - 4) < 1e-9);
    assert.ok(Math.abs(soma('bye', c) - 1) < 1e-9);
    assert.ok(Math.abs(soma('super_bowl', c) - 1) < 1e-9);
  }
  assert.ok(Math.abs(soma('titulo') - 1) < 1e-9);
});

test('mesma semente, mesma simulação', () => {
  const a = simularTemporada(estado, temporada, { n: 200, semente: 7 });
  const b = simularTemporada(estado, temporada, { n: 200, semente: 7 });
  assert.deepEqual(a, b);
});

test('fixar um resultado move a chance na direção certa', () => {
  const j = temporada.find((x) => x.placar_casa === null && x.tipo === 'REG');
  const base = simularTemporada(estado, temporada, { n: 1500, semente: 3 });
  const fix = simularTemporada(estado, temporada, { n: 1500, semente: 3, escolhas: { [j.id]: 'casa' } });
  const p = (r) => r.times.find((t) => t.time === j.casa).vitorias;
  assert.ok(p(fix) > p(base));
  assert.equal(fix.proximos.find((x) => x.id === j.id).prob_casa, 1);
});

test('desempate de divisão: confronto direto decide entre dois', () => {
  // A e B 1-1 entre si não serve; aqui A venceu B duas vezes e ambos terminam iguais.
  const lista = [];
  const add = (casa, fora, pc, pf) => lista.push({ casa, fora, pc, pf });
  add('BUF', 'MIA', 20, 10); add('MIA', 'BUF', 10, 20); // BUF 2-0 sobre MIA
  add('MIA', 'NYJ', 30, 0); add('MIA', 'NE', 30, 0); // MIA 2-2 também
  add('BUF', 'NYJ', 10, 20); add('BUF', 'NE', 10, 20); // BUF perde dois
  const tab = montarTabela(lista);
  assert.equal(tab.BUF.pct, tab.MIA.pct);
  assert.equal(melhor(tab, ['BUF', 'MIA'], 'divisao', mulberry32(1)), 'BUF');
});

test('seeds: campeões de divisão ocupam 1 a 4', () => {
  const lista = temporada.filter((j) => j.tipo === 'REG' && j.placar_casa !== null)
    .map((j) => ({ casa: j.casa, fora: j.fora, pc: j.placar_casa, pf: j.placar_fora }));
  const tab = montarTabela(lista);
  const { seeds, divs } = semear(tab, mulberry32(2));
  for (const c of ['AFC', 'NFC']) {
    const campeoes = Object.entries(divs).filter(([d]) => d.startsWith(c)).map(([, l]) => l[0]);
    assert.deepEqual(new Set(seeds[c].slice(0, 4)), new Set(campeoes));
    assert.equal(seeds[c].length, SIGLAS.filter((s) => conf(s) === c).length);
  }
});
