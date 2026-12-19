import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simularLiga, simularUefa } from '../../engine/futebol/temporada.mjs';
import { prepararJogos, golsPorCompeticao, PADRAO } from '../../engine/futebol/modelo.mjs';
import { LIGAS, porId } from '../../engine/futebol/competicoes.mjs';
import { normalizar } from '../../engine/futebol/coeficiente.mjs';

const jogos = prepararJogos(readFileSync(new URL('../../data/futebol/jogos.csv', import.meta.url), 'utf8'));
const temporada = Math.max(...jogos.map((j) => j.temporada));
const daTemp = jogos.filter((j) => j.temporada === temporada);
const gols = golsPorCompeticao(jogos);
const forcaDe = (clubes) => ({
  atk: Object.fromEntries(clubes.map((c, i) => [c, Math.exp((i % 9) / 12)])),
  def: Object.fromEntries(clubes.map((c, i) => [c, Math.exp(-(i % 7) / 12)]))
});

test('cada liga da temporada tem o turno e returno completo no calendário (a Escócia, 33 rodadas)', () => {
  for (const L of LIGAS) {
    const js = daTemp.filter((j) => j.comp === L.id);
    const clubes = new Set(js.flatMap((j) => [j.casa, j.fora]));
    const n = clubes.size;
    const esperado = L.split ? n * 33 / 2 : n * (n - 1);
    assert.ok(Math.abs(js.length - esperado) <= 2, `${L.id}: ${js.length} jogos, esperado ${esperado}`);
  }
});

test('liga: as chances de posição fecham em 1 e a soma do título dá 1', () => {
  for (const id of ['premier', 'escocia']) {
    const js = daTemp.filter((j) => j.comp === id);
    const clubes = [...new Set(js.flatMap((j) => [j.casa, j.fora]))];
    const r = simularLiga(forcaDe(clubes), porId[id], js, PADRAO, gols, { n: 200 });
    assert.ok(Math.abs(r.times.reduce((s, t) => s + t.titulo, 0) - 1) < 1e-9);
    for (const t of r.times) assert.ok(Math.abs(t.pos.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    // pontos finais nunca abaixo dos atuais
    for (const t of r.times) assert.ok(t.pontos >= t.atual.P);
  }
});

test('"e se" fixa o resultado do jogo em toda simulação', () => {
  const js = daTemp.filter((j) => j.comp === 'premier');
  const clubes = [...new Set(js.flatMap((j) => [j.casa, j.fora]))];
  const prox = js.find((j) => j.gc === null);
  const r = simularLiga(forcaDe(clubes), porId.premier, js, PADRAO, gols, { n: 100, escolhas: { [prox.id]: 'fora' } });
  assert.deepEqual(r.jogos[prox.id], [0, 0, 1]);
});

test('copas da UEFA: 8 no top 8, 16 nas oitavas, um campeão', () => {
  for (const id of ['champions', 'europa', 'conference']) {
    const js = daTemp.filter((j) => j.comp === id);
    const clubes = [...new Set(js.filter((j) => j.fase === 'league-phase').flatMap((j) => [j.casa, j.fora]))];
    assert.equal(clubes.length, 36, id);
    const r = simularUefa(forcaDe(clubes), porId[id], js, PADRAO, gols, { n: 200 });
    const soma = (k) => r.times.reduce((s, t) => s + t[k], 0);
    assert.ok(Math.abs(soma('top8') - 8) < 1e-9);
    assert.ok(Math.abs(soma('playoff') - 16) < 1e-9);
    assert.ok(Math.abs(soma('oitavas') - 16) < 1e-9);
    assert.ok(Math.abs(soma('final') - 2) < 1e-9);
    assert.ok(Math.abs(soma('titulo') - 1) < 1e-9);
  }
});

test('normalização de nomes para o coeficiente da UEFA', () => {
  assert.equal(normalizar('FC Bayern München'), 'bayern munchen');
  assert.equal(normalizar('Bodø/Glimt'), 'bodo glimt');
});

test('uma temporada sorteada (rastro): liga completa e mata-mata da Champions coerente', () => {
  const js = daTemp.filter((j) => j.comp === 'escocia');
  const clubes = [...new Set(js.flatMap((j) => [j.casa, j.fora]))];
  const r = simularLiga(forcaDe(clubes), porId.escocia, js, PADRAO, gols, { n: 1, rastro: true, semente: 3 }).rastro;
  assert.equal(r.classificacao.length, clubes.length);
  assert.equal(r.campeao, r.classificacao[0].clube);
  for (const t of r.classificacao) assert.equal(t.J, 38);

  const cl = daTemp.filter((j) => j.comp === 'champions');
  const cc = [...new Set(cl.flatMap((j) => [j.casa, j.fora]))];
  const u = simularUefa(forcaDe(cc), porId.champions, cl, PADRAO, gols, { n: 1, rastro: true, semente: 3 }).rastro;
  const fases = (f) => u.mata_mata.filter((x) => x.fase === f).length;
  assert.deepEqual([fases('playoff'), fases('oitavas'), fases('quartas'), fases('semis'), fases('final')], [8, 8, 4, 2, 1]);
  assert.equal(u.mata_mata.at(-1).vencedor, u.campeao);
  assert.equal(u.classificacao.length, 36);
});

test('vagas europeias: Champions, Europa League e Conference somam a faixa de posições da liga', () => {
  const js = daTemp.filter((j) => j.comp === 'premier');
  const clubes = [...new Set(js.flatMap((j) => [j.casa, j.fora]))];
  const r = simularLiga(forcaDe(clubes), porId.premier, js, PADRAO, gols, { n: 200 });
  const soma = (k) => r.times.reduce((a, t) => a + t[k], 0);
  assert.ok(Math.abs(soma('champions') - 4) < 1e-9);
  assert.ok(Math.abs(soma('europa') - 2) < 1e-9);
  assert.ok(Math.abs(soma('conference') - 1) < 1e-9);
  for (const t of r.times) assert.ok(t.champions + t.europa + t.conference <= 1 + 1e-9);
});

test('vagas pela posição do país no ranking (lista de acesso padrão)', async () => {
  const { vagasPorRanking } = await import('../../engine/futebol/competicoes.mjs');
  assert.equal(vagasPorRanking(5).champions, 4);
  assert.equal(vagasPorRanking(6).champions, 3);
  assert.equal(vagasPorRanking(7).champions, 2);
  assert.equal(porId.portugal.zonas.champions, 3); // 6º no ranking de 2021-22 a 2025-26
  assert.equal(porId.holanda.zonas.champions, 2); // 7º
});

test('sorteio da fase de liga: 8 jogos por clube, 4 em casa, dois contra cada pote, sem jogo repetido', async () => {
  const { sortearFaseDeLiga } = await import('../../engine/futebol/temporada.mjs');
  const { mulberry32 } = await import('../../engine/rng.mjs');
  const potes = [0, 1, 2, 3].map((p) => Array.from({ length: 9 }, (_, i) => `p${p}c${i}`));
  const pais = (c) => ['ENG', 'ESP', 'ITA'][+c.at(-1) % 3];
  const js = sortearFaseDeLiga(potes, mulberry32(7), pais);
  assert.equal(js.length, 144);
  const pares = new Set(js.map((j) => [j.casa, j.fora].sort().join('-')));
  assert.equal(pares.size, 144);
  for (const c of potes.flat()) {
    const meus = js.filter((j) => j.casa === c || j.fora === c);
    assert.equal(meus.length, 8);
    assert.equal(meus.filter((j) => j.casa === c).length, 4);
    for (const p of [0, 1, 2, 3]) assert.equal(meus.filter((j) => (j.casa === c ? j.fora : j.casa).startsWith(`p${p}`)).length, 2);
  }
});

test('classificados da Champions seguinte: 36 sem repetir, campeões e diretas das ligas dentro', async () => {
  const { classificadosChampions, potesDaChampions, championsSorteada } = await import('../../engine/futebol/temporada.mjs');
  const { mulberry32 } = await import('../../engine/rng.mjs');
  const { contextoDe } = await import('../../engine/futebol/modelo.mjs');
  const ordens = Object.fromEntries(LIGAS.map((L) => [L.id, Array.from({ length: L.clubes }, (_, i) => `${L.id}-${i + 1}`)]));
  const estrangeiros = Array.from({ length: 30 }, (_, i) => `fora-${i}`);
  const todos = [...Object.values(ordens).flat(), ...estrangeiros];
  const f = forcaDe(todos), rnd = mulberry32(3), ctxDe = contextoDe(PADRAO, gols);
  // campeão da Champions já classificado pela liga: a vaga passa ao campeão da Grécia
  const cl = classificadosChampions({ ligas: LIGAS, ordens, extra: ['ENG', 'ITA'], titulares: ['premier-2', 'fora-29'], estrangeiros, f, rnd, alfa: PADRAO.alfa, ctxDe });
  assert.equal(cl.length, 36);
  assert.equal(new Set(cl).size, 36);
  for (const c of ['premier-1', 'premier-4', 'premier-5', 'serie-a-5', 'ligue-1-3', 'portugal-2', 'holanda-1', 'grecia-1', 'fora-29']) assert.ok(cl.includes(c), c);
  assert.ok(!cl.includes('premier-6') && !cl.includes('laliga-5'));
  const potes = potesDaChampions(cl, 'premier-2', () => null);
  assert.equal(potes[0][0], 'premier-2');
  const r = championsSorteada(f, potes, { rnd, alfa: PADRAO.alfa, ctxDe, paisDe: () => null });
  assert.ok(cl.includes(r.campeao));
  assert.ok(Object.values(r.fifa).every((v) => v >= 0));
});
