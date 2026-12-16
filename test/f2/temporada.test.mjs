import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoEstado, PADRAO } from '../../engine/f2/modelo.mjs';
import { simularTemporada, simularRodada, rodadaSorteada, PONTOS_LONGA, PONTOS_SPRINT, PONTOS_POLE, PONTOS_VR } from '../../engine/f2/temporada.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

function cenario() {
  const e = novoEstado(PADRAO);
  e.temporada = 2027;
  const entrantes = [];
  for (let t = 0; t < 6; t++) {
    e.equipe[`t${t}`] = { q: t * 0.08, dc: 0, aband: 0.05, ultima: 2027 };
    for (const k of [0, 1]) {
      e.piloto[`p${t}${k}`] = { q: k * 0.05, dc: 0, aband: 0.05, sessoes: 30, largadas: 20 };
      entrantes.push({ piloto: `p${t}${k}`, equipe: `t${t}` });
    }
  }
  const rodadas = [1, 2, 3, 4].map((r) => ({ id: `2027-0${r}`, sprint: true, sessoes: null }));
  return { e, entrantes, rodadas };
}

test('mesma semente, mesmo resultado; probabilidades somam 1', () => {
  const { e, entrantes, rodadas } = cenario();
  const a = simularTemporada(e, rodadas, entrantes, { n: 2000 });
  const b = simularTemporada(e, rodadas, entrantes, { n: 2000 });
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.pilotos.reduce((s, p) => s + p.titulo, 0) - 1) < 1e-9);
  assert.ok(Math.abs(a.equipes.reduce((s, x) => s + x.titulo, 0) - 1) < 1e-9);
  for (const r of a.rodadas) {
    assert.ok(Math.abs(r.pilotos.reduce((s, p) => s + p.vitoria, 0) - 1) < 1e-9);
    assert.ok(Math.abs(r.pilotos.reduce((s, p) => s + p.pole, 0) - 1) < 1e-9);
  }
  assert.ok(a.equipes.find((x) => x.equipe === 't0').titulo > a.equipes.find((x) => x.equipe === 't5').titulo);
});

test('pontos de uma rodada fecham com o regulamento', () => {
  const { e, entrantes } = cenario();
  const rnd = mulberry32(7);
  for (let s = 0; s < 200; s++) {
    const x = simularRodada(e, entrantes, rnd);
    const total = x.pontos.reduce((a, b) => a + b, 0);
    const maxLonga = PONTOS_LONGA.slice(0, x.longa.chegaram).reduce((a, b) => a + b, 0);
    const maxSprint = PONTOS_SPRINT.slice(0, x.sprint.chegaram).reduce((a, b) => a + b, 0);
    const vr = (x.longa.vr >= 0 ? PONTOS_VR : 0) + (x.sprint.vr >= 0 ? PONTOS_VR : 0);
    assert.equal(total, maxLonga + maxSprint + PONTOS_POLE + vr);
    // a sprint larga com os 10 primeiros da classificação invertidos
    assert.equal(x.sprint.grid[0], x.quali[9]);
    assert.equal(x.sprint.grid[9], x.quali[0]);
  }
});

test('resultado fixado no "e se" vale em todas as simulações', () => {
  const { e, entrantes, rodadas } = cenario();
  const r = simularTemporada(e, rodadas, entrantes, { n: 300, escolhas: { '2027-01': ['p51'] } });
  assert.equal(r.rodadas[0].pilotos.find((p) => p.piloto === 'p51').vitoria, 1);
});

test('rodada sorteada traz quali, sprint e longa com ids', () => {
  const { e, entrantes } = cenario();
  const r = rodadaSorteada(e, entrantes, { semente: 3 });
  assert.equal(r.quali.length, 12);
  assert.equal(r.quali[0][1], 0);
  assert.equal(r.sprint.grid[0], r.quali[9][0]);
  assert.ok(entrantes.some((x) => x.piloto === r.longa.ordem[0]));
});
