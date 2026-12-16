import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probElo, multMargem, novoEstadoElo, atualizarElo } from '../../engine/nba/modelo.mjs';
import { ajustarCoeficientes, novoEstadoJog, registrarLinha, forcaTime, nota } from '../../engine/nba/jogadores.mjs';
import { simularTemporada } from '../../engine/nba/temporada.mjs';

test('Elo da NBA: margem do 538 e soma conservada', () => {
  assert.ok(Math.abs(multMargem(10, 0) - (13 ** 0.8) / 7.5) < 1e-12);
  const e = novoEstadoElo();
  atualizarElo(e, { casa: '1', fora: '2', neutro: false }, 12);
  assert.ok(Math.abs(e.elo['1'] + e.elo['2'] - 2 * e.p.media) < 1e-9);
  assert.ok(probElo(100) > 0.6 && probElo(100) < 0.65);
});

test('regressão ridge recupera pesos conhecidos', () => {
  const amostras = [];
  let s = 1;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 3000; i++) {
    const x = Array.from({ length: 11 }, () => r() * 20);
    amostras.push({ x, y: 2 + 0.5 * x[0] - 0.3 * x[9], w: 100 });
  }
  const c = ajustarCoeficientes(amostras, 0);
  assert.ok(Math.abs(c.pesos.pts - 0.5) < 1e-6);
  assert.ok(Math.abs(c.pesos.tov + 0.3) < 1e-6);
});

test('força do time ignora quem está fora e a nota parte do nível de reposição', () => {
  const coef = { intercepto: 0, pesos: { pts: 0.2, fga: 0, fta: 0, tpm: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 } };
  const e = novoEstadoJog(coef);
  e.temporada = 2027;
  assert.equal(nota(e, 'x'), e.p.reposicao);
  const linha = (a, pts) => ({ jogo: 'g', time: 'T', atleta: a, nome: a, min: 30, pts, fga: 0, fta: 0, tpm: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 });
  for (let k = 0; k < 30; k++) { registrarLinha(e, linha('craque', 40)); registrarLinha(e, linha('reserva', 5)); }
  assert.ok(forcaTime(e, 'T') > forcaTime(e, 'T', { fora: new Set(['craque']) }));
});

test('simulação: 10 por conferência nos playoffs+play-in, um campeão', () => {
  const conf = {};
  const ids = Array.from({ length: 30 }, (_, i) => String(i + 1));
  ids.forEach((t, i) => { conf[t] = i < 15 ? 'Leste' : 'Oeste'; });
  const jogos = [];
  let k = 0;
  for (const a of ids) for (const b of ids) if (a < b && (k++ % 3 === 0)) jogos.push({ id: `j${k}`, tipo: 'REG', data: '2027-01-01', casa: a, fora: b, neutro: false, placar_casa: null, placar_fora: null });
  const elo = novoEstadoElo();
  const jog = novoEstadoJog({ intercepto: 0, pesos: {} });
  const r = simularTemporada(elo, jog, jogos, conf, { n: 300, semente: 5 });
  const soma = (k2, c) => r.times.filter((t) => !c || t.conf === c).reduce((s, t) => s + t[k2], 0);
  for (const c of ['Leste', 'Oeste']) {
    assert.ok(Math.abs(soma('playoffs', c) - 8) < 1e-9);
    assert.ok(Math.abs(soma('top6', c) - 6) < 1e-9);
    assert.ok(Math.abs(soma('playin', c) - 4) < 1e-9);
    assert.ok(Math.abs(soma('final', c) - 1) < 1e-9);
  }
  assert.ok(Math.abs(soma('titulo') - 1) < 1e-9);
});
