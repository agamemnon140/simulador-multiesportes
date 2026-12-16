import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../engine/rng.mjs';
import { sortearChave, simularChave, linhasDasCabecas, nomesRodadas } from '../../engine/atp/torneio.mjs';
import { simularTemporada, pontosPor } from '../../engine/atp/temporada.mjs';

test('cabeças 1 e 2 em metades opostas, byes para as primeiras', () => {
  const rnd = mulberry32(3);
  for (let k = 0; k < 50; k++) {
    const l = sortearChave(Array.from({ length: 28 }, (_, i) => i), 28, rnd);
    assert.equal(l.length, 32);
    assert.equal(l.filter((x) => x === -1).length, 4);
    const pos1 = l.indexOf(0), pos2 = l.indexOf(1);
    assert.notEqual(pos1 < 16, pos2 < 16);
    for (const s of [0, 1, 2, 3]) assert.equal(l[l.indexOf(s) ^ 1], -1);
    assert.equal(new Set(l.filter((x) => x >= 0)).size, 28);
  }
  assert.deepEqual(linhasDasCabecas(4), [0, 2, 3, 1]);
  assert.deepEqual(nomesRodadas(128), ['R128', 'R64', 'R32', 'R16', 'QF', 'SF', 'F']);
});

test('chave: uma vitória a menos que o número de jogadores, e resultado fixo respeitado', () => {
  const rnd = mulberry32(5);
  const notas = Array.from({ length: 16 }, (_, i) => 2000 - i * 20);
  const linhas = notas.map((_, i) => i);
  const fixos = new Map([['0|0|1', 1]]);
  for (let s = 0; s < 100; s++) {
    const { vitorias } = simularChave(linhas, notas, { escala: 0.8, melhorDe: 3, rnd, fixos });
    assert.equal(vitorias.reduce((a, b) => a + b, 0), 15);
    assert.equal(vitorias[0], 0);
  }
});

test('pontos da ATP', () => {
  assert.equal(pontosPor('G', 128, 'V'), 2000);
  assert.equal(pontosPor('M', 96, 'R64'), 30);
  assert.equal(pontosPor('M', 56, 'R64'), 10);
  assert.equal(pontosPor('250', 28, 'R32'), 0);
  assert.equal(pontosPor('250', 48, 'R32'), 13);
  assert.equal(pontosPor('500', 32, 'V'), 500);
});

test('temporada: chances somam o que devem e a simulação é determinística', () => {
  const jogadores = Array.from({ length: 40 }, (_, i) => ({
    id: `j${i}`, rank: i + 1, notas: { duro: 2100 - i * 10, saibro: 2100 - i * 10, grama: 2100 - i * 10 },
    agenda: ['Um', 'Dois'], desistencia: 0.04, afastadoAte: null
  }));
  const calendario = [
    { id: 't1', nome: 'Um', nivel: 'G', superficie: 'duro', tamanho: 32, inicio: '2027-01-17', semana: 1, melhorDe: 5, real: null },
    { id: 't2', nome: 'Dois', nivel: '250', superficie: 'saibro', tamanho: 28, inicio: '2027-02-01', semana: 3, melhorDe: 3, real: null }
  ];
  const modelo = { jogadores, generico: { notas: { duro: 1600, saibro: 1600, grama: 1600 } }, calendario, p: { escala: 0.8, sigmaTemporada: 60 } };
  const a = simularTemporada(modelo, { n: 300 });
  const b = simularTemporada(modelo, { n: 300 });
  assert.deepEqual(a, b);
  const soma = (k) => a.jogadores.reduce((s, j) => s + j[k], 0);
  assert.ok(Math.abs(soma('top1') - 1) < 1e-9);
  assert.ok(Math.abs(soma('top10') - 10) < 1e-9);
  assert.ok(Math.abs(soma('finals') - 8) < 1e-9);
  assert.ok(Math.abs(soma('titulo_finals') - 1) < 1e-9);
  assert.ok(a.jogadores[0].top1 > a.jogadores[39].top1);
  const esc = simularTemporada(modelo, { n: 200, campeoes: { 0: 30 } });
  assert.equal(esc.torneios[0].chances.find((c) => c.id === 'j30').campeao, 1);
  const um = simularTemporada(modelo, { n: 1, rastro: true, semente: 9 });
  assert.equal(um.rastro.torneios.length, 2);
  assert.equal(um.rastro.ranking[0].i, um.jogadores.reduce((m, j, i, a) => (j.top1 ? i : m), -1));
  assert.ok(um.rastro.finals.campeao >= 0 && um.rastro.finals.grupos.flat().length === 8);
  const fora = simularTemporada(modelo, { n: 300, fora: [0] });
  assert.equal(fora.jogadores[0].finals, 0);
  assert.equal(fora.jogadores[0].pontos, 0);
});
