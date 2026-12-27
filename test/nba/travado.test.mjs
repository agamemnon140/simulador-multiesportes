import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campanhaDe, posicaoTravada } from '../../engine/nba/travado.mjs';

const conf = { A: 'Leste', B: 'Leste', C: 'Leste', X: 'Oeste', Y: 'Oeste' };
const venceu = (casa, fora) => ({ casa, fora, placar_casa: 110, placar_fora: 100 });
const falta = (casa, fora) => ({ casa, fora, placar_casa: null, placar_fora: null });

test('trava quando ninguém mais alcança nem é alcançado', () => {
  const c = campanhaDe([venceu('A', 'X'), venceu('A', 'Y'), venceu('A', 'X'), venceu('B', 'Y'), falta('A', 'X'), falta('B', 'X')], conf);
  assert.equal(posicaoTravada(c, 'A'), true); // 3 vitórias contra no máximo 2 de B
  assert.equal(posicaoTravada(c, 'C'), true); // 0 vitórias, sem jogos, atrás dos dois
  assert.equal(posicaoTravada(c, 'C', 2), false); // travado fora das vagas não conta
});

test('empate possível: o confronto direto decide se está travado', () => {
  const base = [venceu('A', 'X'), falta('B', 'X')];
  assert.equal(posicaoTravada(campanhaDe([...base, venceu('A', 'B'), venceu('B', 'Y')], conf), 'A'), true);
  assert.equal(posicaoTravada(campanhaDe([...base, venceu('A', 'Y'), venceu('B', 'A')], conf), 'A'), false);
});

test('confronto direto que falta pode virar a ordem', () => {
  const c = campanhaDe([venceu('A', 'B'), venceu('A', 'X'), venceu('B', 'X'), falta('B', 'A')], conf);
  assert.equal(posicaoTravada(c, 'A'), false);
});
