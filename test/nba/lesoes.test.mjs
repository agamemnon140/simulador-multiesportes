import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasFora, dataDeVolta } from '../../engine/nba/lesoes.mjs';

const out = (nota, data = '2026-12-10') => ({ status: 'Out', data, nota });

test('prazo escrito na nota', () => {
  assert.equal(diasFora(out('Peterson is expected to miss one to two weeks with a strained groin.')), 11);
  assert.equal(diasFora(out('Jackson (foot) is expected to miss 10-to-12 weeks.')), 77);
  assert.equal(diasFora(out('Johnson will be re-evaluated in approximately 10-14 days.')), 15);
  assert.equal(diasFora(out('Cunningham (knee) will miss at least two more weeks.')), 18);
  assert.equal(diasFora(out('Sharpe suffered a torn meniscus and is expected to miss six months.')), 180);
});

test('fim de temporada, um jogo e sem prazo', () => {
  assert.equal(diasFora(out('Veesaar was diagnosed with a torn right ACL and is expected to miss the 2026-27 season.')), Infinity);
  assert.equal(diasFora(out('Simmons underwent successful surgery Tuesday to repair a torn right Achilles tendon.')), Infinity);
  assert.equal(diasFora(out("Reed (ankle) won't play in Wednesday's game against the Suns.")), 2);
  assert.equal(diasFora(out('Knueppel (hamstring) remains without a timetable for a return.')), 30);
  assert.equal(diasFora(out('Jones (thumb) is scheduled to visit a specialist next week.')), 7);
  assert.equal(diasFora({ status: 'Day-To-Day', nota: "Irving (thumb) is questionable for Wednesday's game." }), 0);
});

test('data de volta conta da nota e nunca fica no passado', () => {
  assert.equal(dataDeVolta(out('Will miss at least two weeks.', '2026-12-01'), '2026-12-10'), '2026-12-19');
  assert.equal(dataDeVolta(out('Will miss at least two weeks.', '2026-11-01'), '2026-12-10'), '2026-12-12');
  assert.equal(dataDeVolta({ ...out('x'), volta: '2027-01-05' }, '2026-12-10'), '2027-01-05');
  assert.equal(dataDeVolta(out('season-ending surgery'), '2026-12-10'), 'fim');
});
