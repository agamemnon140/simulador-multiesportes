import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarManual, prepararBase, anterioresDe, visitasEm, ridge, curvaDeCartaz, comParcial, soStreaming, pesarPalpites, comPalpite } from '../../engine/bilheteria/modelo.mjs';
import { simularDraft } from '../../engine/bilheteria/draft.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

const filme = (pagina, estreia, bil, ant = '') => ({ pagina, nome: pagina, estreia, distribuidora: 'Universal Pictures', orcamento_mi: '100', bilheteria_mi: `${bil}`, generos: 'acao', refilmagem: '0', anteriores: ant });

test('série: segue os anteriores dos anteriores e usa a bilheteria final projetada', () => {
  const base = prepararBase([filme('A', '2010-01-01', 300), filme('B', '2015-01-01', 500, 'A'), filme('C', '2020-01-01', '', 'B')]);
  assert.deepEqual(anterioresDe(base.get('C'), base).map((x) => x.pagina), ['B', 'A']);
  assert.equal(anterioresDe(base.get('C'), base, new Map([['B', 900]]))[0].bilheteria, 900);
});

test('visitas: valor medido, interpolado e ausente', () => {
  const base = prepararBase([filme('A', '2020-01-01', 1)], [{ pagina: 'A', d60: '100', d30: '1000', d14: '', hoje: '' }]);
  const f = base.get('A');
  assert.equal(visitasEm(f, 30), 1000);
  const v = visitasEm(f, 45);
  assert.ok(v > 100 && v < 1000);
  assert.equal(visitasEm(f, 14), null);
});

test('ridge recupera uma reta', () => {
  const X = Array.from({ length: 50 }, (_, i) => ({ um: 1, a: i / 10 }));
  const m = ridge(X, X.map((x) => 2 + 3 * x.a), X.map(() => 1), 1e-6);
  assert.ok(Math.abs(m.prever({ a: 7 }) - 23) < 1e-3);
});

test('em cartaz: a projeção nunca fica abaixo do que já entrou e estreita com a parcial', () => {
  const pontos = Array.from({ length: 20 }, (_, i) => ({ pagina: `F${i}`, estreia: '2019-06-01', dia: 8, bilheteria_mi: 50 + (i % 3), final_mi: 100 }));
  const c = curvaDeCartaz(pontos)(8, '2025-06-01', 51);
  assert.ok(Math.abs(Math.exp(c.c) - 1.96) < 0.05);
  const p = comParcial({ mu: Math.log(50), sd: 0.6 }, 300, c);
  assert.ok(Math.exp(p.mu) >= 299.999 && p.sd < 0.6);
});

test('streaming fica fora; estúdio com cinema, não', () => {
  assert.equal(soStreaming({ distribuidora: 'Netflix' }), true);
  assert.equal(soStreaming({ distribuidora: 'Disney+' }), true);
  assert.equal(soStreaming({ distribuidora: 'Walt Disney Studios Motion Pictures' }), false);
});

test('draft: filmes já fechados dão resultado certo, menos o orçamento', () => {
  const f = (b, orc) => ({ mu: Math.log(b), sd: 0, piso: b, orc, sdOrc: 0 });
  const r = simularDraft({ Lucas: [f(1000, 200)], Matt: [f(900, 50), f(24, 85)] }, { n: 100, rnd: mulberry32(1) });
  assert.equal(Math.round(r.Lucas.media), 800);
  assert.equal(Math.round(r.Matt.media), 789);
  assert.equal(r.Lucas.vence, 1);
});

test('fama da obra de origem: a mais vista vale; roteiro original é 0; não medida é null', () => {
  const base = prepararBase([{ ...filme('A', '2020-01-01', 1), origem: 'X|Y' }, { ...filme('B', '2020-01-01', 1), origem: 'Z' }, filme('C', '2020-01-01', 1)],
    [], [{ pagina: 'A', origem: 'X', visitas: '50' }, { pagina: 'A', origem: 'Y', visitas: '900' }]);
  assert.equal(base.get('A').fama, 900);
  assert.equal(base.get('B').fama, null);
  assert.equal(base.get('C').fama, 0);
});

test('palpite que sempre acerta leva o peso máximo; com poucos passados, fica só o modelo', () => {
  const passados = Array.from({ length: 20 }, (_, i) => ({ y: 5 + i / 10, palpite: 5 + i / 10, mu: 5 + (i % 3) }));
  const h = pesarPalpites(passados);
  assert.ok(Math.abs(h.peso - 0.8) < 1e-9);
  assert.ok(Math.abs(comPalpite({ mu: 4, sd: 1 }, Math.exp(6), h).mu - (5.6 + h.vies)) < 1e-9);
  assert.equal(pesarPalpites(passados.slice(0, 10)), null);
  assert.deepEqual(comPalpite({ mu: 4, sd: 1 }, 700, null), { mu: 4, sd: 1 });
});

test('manual.csv completa o que falta e não duplica o filme que ganhou artigo', () => {
  const base = [{ pagina: 'A', nome: 'A', estreia: '2027-01-01', distribuidora: 'Sony', anteriores: 'X', origem: '', generos: '' }];
  const m = (o) => ({ pagina: '', nome: '', estreia: '', distribuidora: '', generos: '', anteriores: '', origem: '', casa: '', sem_data: '', ...o });
  const r = aplicarManual(base, [m({ pagina: 'A', estreia: '2028-01-01', anteriores: 'Y' }), m({ pagina: 'A (film)', nome: 'A', estreia: '2027-06-01', distribuidora: 'Sony' }), m({ pagina: 'B', nome: 'B', estreia: '2027-06-01', distribuidora: 'Sony' }), m({ pagina: 'C' })]);
  assert.deepEqual(r.map((f) => [f.pagina, f.estreia, f.anteriores]), [['A', '2027-01-01', 'Y|X'], ['B', '2027-06-01', '']]);
});
