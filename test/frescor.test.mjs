import test from 'node:test';
import assert from 'node:assert/strict';
import { avaliar, textoDoAlerta } from '../scripts/frescor.mjs';

test('frescor: esporte em temporada parado além do limite vira alerta', () => {
  const r = avaliar({
    agora: '2026-12-17T10:00:00Z',
    passos: { coleta_nba: { outcome: 'failure' }, coleta_f1: { outcome: 'success' }, coleta_f1_voltas: { outcome: 'failure' }, outro: { outcome: 'failure' } },
    ultimos: { nba: '2026-12-10', f1: '2026-12-06', nfl: '2026-12-14' }
  });
  assert.deepEqual(r.parados.map((p) => p.id), ['nba']);
  assert.equal(r.esportes.nba.coleta, 'falhou');
  assert.equal(r.esportes.f1.coleta, 'falhou');
  assert.equal(r.esportes.f1.parado, false); // dezembro: fora da temporada da F1
  assert.equal(r.esportes.nfl.coleta, null);
  assert.match(textoDoAlerta(r.parados, r.gerado_em), /nba\*\*: último resultado em 2026-12-10 \(7 dias; o limite é 4\), e a coleta falhou/);
});

test('frescor: dentro do limite não alerta', () => {
  const r = avaliar({ agora: '2026-12-17T10:00:00Z', passos: {}, ultimos: { nba: '2026-12-16', futebol: '2026-12-02' } });
  assert.equal(r.parados.length, 0);
});
