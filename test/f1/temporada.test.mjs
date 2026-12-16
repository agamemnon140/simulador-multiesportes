import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoEstado, PADRAO } from '../../engine/f1/modelo.mjs';
import { simularTemporada } from '../../engine/f1/temporada.mjs';

function cenario() {
  const e = novoEstado(PADRAO);
  e.temporada = 2027;
  const entrantes = [];
  for (let t = 0; t < 5; t++) {
    e.carro[`t${t}`] = { q: t * 0.3, dc: 0, w: [0, 0, 0, 0], quebra: 0.05, largadas: 10, ultima: 2027 };
    for (const k of [0, 1]) entrantes.push({ piloto: `p${t}${k}`, equipe: `t${t}` });
  }
  const eventos = [1, 2, 3, 4].map((r) => ({ id: `2027_0${r}`, circuito: 'x', sprint: r === 2, corrida: null }));
  return { e, entrantes, eventos };
}

test('mesma semente, mesmo resultado; probabilidades somam 1', () => {
  const { e, entrantes, eventos } = cenario();
  const a = simularTemporada(e, eventos, entrantes, { n: 2000 });
  const b = simularTemporada(e, eventos, entrantes, { n: 2000 });
  assert.deepEqual(a, b);
  const soma = a.pilotos.reduce((s, p) => s + p.titulo, 0);
  assert.ok(Math.abs(soma - 1) < 1e-9);
  for (const g of a.gps) assert.ok(Math.abs(g.pilotos.reduce((s, p) => s + p.vitoria, 0) - 1) < 1e-9);
  assert.ok(Math.abs(a.equipes.reduce((s, x) => s + x.titulo, 0) - 1) < 1e-9);
  // o melhor carro ganha mais
  assert.ok(a.equipes.find((x) => x.equipe === 't0').titulo > a.equipes.find((x) => x.equipe === 't4').titulo);
});

test('"e se": resultado fixado vale em todas as simulações', () => {
  const { e, entrantes, eventos } = cenario();
  const r = simularTemporada(e, eventos, entrantes, { n: 500, escolhas: { '2027_01': ['p41', 'p40'] } });
  const g = r.gps[0].pilotos;
  assert.equal(g.find((p) => p.piloto === 'p41').vitoria, 1);
  assert.equal(g.find((p) => p.piloto === 'p40').podio, 1);
  assert.ok(r.pilotos.find((p) => p.piloto === 'p41').pontos >= 25);
});

test('"e se": carro mais rápido sobe', () => {
  const { e, entrantes, eventos } = cenario();
  const a = simularTemporada(e, eventos, entrantes, { n: 1000 });
  const b = simularTemporada(e, eventos, entrantes, { n: 1000, ajustes: { t4: -1.2 } });
  const pa = a.equipes.find((x) => x.equipe === 't4').pontos, pb = b.equipes.find((x) => x.equipe === 't4').pontos;
  assert.ok(pb > pa + 20);
});

test('temporada sorteada: pontos batem com as ordens de chegada', async () => {
  const { sortearTemporada, simularTemporada } = await import('../../engine/f1/temporada.mjs');
  assert.ok(simularTemporada(cenario().e, cenario().eventos, cenario().entrantes, { n: 1, rastro: true, semente: 3 }).rastro.gps.length === 4);
  const { e, entrantes, eventos } = cenario();
  const r = sortearTemporada(e, eventos, entrantes, { semente: 7 });
  assert.equal(r.gps.length, 4);
  const total = r.pilotos.reduce((s, p) => s + p.pontos, 0);
  assert.ok(total <= 4 * 101 + 36 && total >= 4 * 80);
  assert.equal(r.pilotos.reduce((s, p) => s + p.vitorias, 0), 4);
  assert.deepEqual(r, sortearTemporada(e, eventos, entrantes, { semente: 7 }));
});
