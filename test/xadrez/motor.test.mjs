import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probs, probsElo, ajustar, perda, INICIAL } from '../../engine/xadrez/modelo.mjs';
import { simularTorneio, completarTodos, emparelharSuico } from '../../engine/xadrez/torneio.mjs';
import { simularRanking, esperadoFide } from '../../engine/xadrez/ranking.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

const MODELOS = INICIAL;

test('as três chances somam 1 e as brancas levam vantagem entre iguais', () => {
  for (const ritmo of ['classico', 'rapido', 'blitz']) {
    const p = probs(INICIAL[ritmo], 2750, 2750);
    assert.ok(Math.abs(p.v + p.e + p.d - 1) < 1e-12);
    assert.ok(p.v > p.d);
  }
});

test('o clássico empata mais que o blitz, e a elite mais que o resto', () => {
  assert.ok(probs(INICIAL.classico, 2750, 2750).e > probs(INICIAL.blitz, 2750, 2750).e);
  assert.ok(probs(INICIAL.classico, 2780, 2780).e > probs(INICIAL.classico, 2500, 2500).e);
});

test('referência Elo nunca dá chance negativa', () => {
  const p = probsElo(0.6, 2800, 2300);
  assert.ok(p.d >= 0 && p.v <= 1);
});

test('o ajuste recupera os parâmetros de partidas sintéticas', () => {
  const real = { a: 0.009, b: 30, c0: 1.0, c1: 0.2 };
  const rnd = mulberry32(3);
  const partidas = [];
  for (let i = 0; i < 20000; i++) {
    const rb = 2500 + rnd() * 300, rp = 2500 + rnd() * 300;
    const p = probs(real, rb, rp), u = rnd();
    partidas.push({ rb, rp, res: u < p.v ? 1 : u < p.v + p.e ? 0.5 : 0 });
  }
  const aj = ajustar(partidas, INICIAL.classico);
  assert.ok(Math.abs(aj.b - real.b) < 8, `b ${aj.b}`);
  assert.ok(Math.abs(aj.c0 - real.c0) < 0.1, `c0 ${aj.c0}`);
  assert.ok(perda(partidas, (rb, rp) => probs(aj, rb, rp)) <= perda(partidas, (rb, rp) => probs(real, rb, rp)) + 1e-3);
});

const jogadores = (n) => Array.from({ length: n }, (_, i) => ({ id: `J${i}`, nome: `J${i}`, rating: 2800 - 20 * i }));

test('todos contra todos: completa os confrontos que faltam', () => {
  const t = { id: 't', ritmo: 'classico', formato: 'todos', rodadas: 14, jogadores: jogadores(8), jogos: [{ id: 'a', rodada: 1, b: 'J0', p: 'J1', res: 1 }] };
  const todos = completarTodos(t);
  assert.equal(todos.length, 56);
  const par = todos.filter((j) => [j.b, j.p].sort().join() === 'J0,J1');
  assert.deepEqual(par.map((j) => j.b).sort(), ['J0', 'J1']);
});

test('torneio: chances de título somam 1 e o favorito lidera', () => {
  const t = { id: 't', ritmo: 'classico', formato: 'todos', rodadas: 14, playoff: true, jogadores: jogadores(8), jogos: [] };
  const r = simularTorneio(t, MODELOS, { n: 2000 });
  const soma = r.jogadores.reduce((s, j) => s + j.titulo, 0);
  assert.ok(Math.abs(soma - 1) < 1e-9);
  assert.ok(r.jogadores[0].titulo > r.jogadores[7].titulo);
  const pontos = r.jogadores.reduce((s, j) => s + j.pontos_esp, 0);
  assert.ok(Math.abs(pontos - 56) < 1e-6);
});

test('resultado fixado no "e se" muda as chances e é determinístico', () => {
  const t = { id: 't', ritmo: 'classico', formato: 'match', rodadas: 14, playoff: true, jogadores: jogadores(2), jogos: [] };
  const base = simularTorneio(t, MODELOS, { n: 2000 });
  const de_novo = simularTorneio(t, MODELOS, { n: 2000 });
  assert.deepEqual(base, de_novo);
  const ids = completarTodos(t).slice(0, 3).map((j) => j.id);
  const t2 = { ...t, jogos: completarTodos(t) };
  const cen = simularTorneio(t2, MODELOS, { n: 2000, escolhas: Object.fromEntries(ids.map((id) => [id, 0])) });
  const pretasDe = completarTodos(t).slice(0, 3).map((j) => j.p);
  assert.ok(pretasDe.length === 3);
  assert.notDeepEqual(cen.jogadores.map((j) => j.titulo), base.jogadores.map((j) => j.titulo));
});

test('suíço: emparelha todo mundo sem repetir confronto', () => {
  const m = 20, pts = new Float64Array(m), rt = Array.from({ length: m }, (_, i) => 2700 - i * 10);
  const feitos = [];
  for (let r = 0; r < 7; r++) {
    const pares = emparelharSuico(m, pts, rt, feitos);
    assert.equal(pares.length, 10);
    for (const [b, p] of pares) { assert.ok(!feitos.some(([x, y]) => (x === b && y === p) || (x === p && y === b))); const x = [1, 0.5, 0][(b * 7 + p * 3 + r) % 3]; pts[b] += x; pts[p] += 1 - x; feitos.push([b, p, x]); }
  }
  const t = { id: 's', ritmo: 'classico', formato: 'suico', rodadas: 11, jogadores: jogadores(20), jogos: [] };
  const r = simularTorneio(t, MODELOS, { n: 300 });
  assert.ok(Math.abs(r.jogadores.reduce((s, j) => s + j.pontos_esp, 0) - 110) < 1e-6);
});

test('ranking: rating médio projetado fica perto do atual e o primeiro é o favorito', () => {
  assert.ok(Math.abs(esperadoFide(2800, 2000) - esperadoFide(2800, 2400)) < 1e-12);
  const js = jogadores(10).map((j) => ({ ...j, jogosAno: 40 }));
  const r = simularRanking(js, { modelo: INICIAL.classico, ritmo: 'classico', sigma: 15, fracao: 1, n: 500 });
  assert.ok(Math.abs(r.reduce((s, x) => s + x.primeiro, 0) - 1) < 1e-9);
  assert.ok(r[0].primeiro > r[9].primeiro);
  for (const x of r) assert.ok(Math.abs(x.rating_esp - js.find((j) => j.id === x.id).rating) < 15);
});

// ---- leitura das transmissões, com amostras reais da API da Lichess (16/12/2026)
import { readFileSync } from 'node:fs';
import { partidasPgn, ritmoDoControle, formatoDe, torneioDaTransmissao, inverterNome } from '../../engine/xadrez/pgn.mjs';
const amostra = (f) => readFileSync(new URL(`./amostras/${f}`, import.meta.url), 'utf8');

test('PGN: cabeçalhos da transmissão', () => {
  const [h] = partidasPgn(amostra('partida.pgn'));
  assert.equal(h.WhiteFideId, '36083534');
  assert.equal(h.Result, '1-0');
  assert.equal(inverterNome(h.White), 'MarcAndria Maurizzi');
});

test('ritmo pelo controle de tempo, na regra da FIDE', () => {
  assert.equal(ritmoDoControle('90 min + 30 s/move'), 'classico');
  assert.equal(ritmoDoControle('5400+30'), 'classico');
  assert.equal(ritmoDoControle('40/5400:1800+30'), 'classico');
  assert.equal(ritmoDoControle('15 min + 10 sec'), 'rapido');
  assert.equal(ritmoDoControle('15+10'), 'rapido');
  assert.equal(ritmoDoControle('3 min + 2 sec'), 'blitz');
  assert.equal(ritmoDoControle('180+2'), 'blitz');
  assert.equal(ritmoDoControle('', 'World Blitz Championship'), 'blitz');
  assert.equal(ritmoDoControle('', 'Open'), null);
});

test('formato pela descrição da transmissão', () => {
  assert.equal(formatoDe('10-player round-robin'), 'todos');
  assert.equal(formatoDe('9-round-swiss'), 'suico');
  assert.equal(formatoDe('2-player match (6 games)'), 'match');
  assert.equal(formatoDe('16-player Knockout'), null);
  assert.equal(formatoDe('7 Round Team Swiss'), null);
});

test('transmissão vira torneio simulável', () => {
  const tr = JSON.parse(amostra('tour.json'));
  const ps = partidasPgn(amostra('partida.pgn'));
  const t = torneioDaTransmissao(tr, ps, (id, r) => (id === '36083534' && r === 'classico' ? 2650 : null));
  assert.equal(t.formato, 'suico');
  assert.equal(t.ritmo, 'classico');
  assert.equal(t.rodadas, 9);
  assert.equal(t.jogadores.find((j) => j.id === '36083534').rating, 2650);
  assert.equal(t.jogos[0].res, 1);
  const r = simularTorneio(t, MODELOS, { n: 50 });
  assert.equal(r.jogadores.length, 2);
});

test('rastro: uma temporada sorteada do torneio e do ranking', () => {
  const t = { id: 't', ritmo: 'classico', formato: 'todos', rodadas: 7, playoff: true, jogadores: jogadores(8), jogos: [] };
  const r = simularTorneio(t, MODELOS, { n: 1, rastro: true, semente: 9 });
  assert.equal(r.rastro.ordem.length, 8);
  assert.equal(r.rastro.partidas.length, 28);
  assert.equal(r.rastro.ordem.reduce((s, x) => s + x.pontos, 0), 28);
  const js = jogadores(6).map((j) => ({ ...j, jogosAno: 30 }));
  const rk = simularRanking(js, { modelo: INICIAL.classico, ritmo: 'classico', sigma: 20, fracao: 1, n: 1, rastro: true });
  assert.equal(rk.rastro.length, 6);
  assert.ok(rk.rastro[0].rating >= rk.rastro[5].rating);
});

import { chaveNome, circuitoDoWikitexto } from '../../engine/xadrez/pgn.mjs';
import { simularCorrida, mataMata } from '../../engine/xadrez/candidatos.mjs';

test('nomes escritos de jeitos diferentes casam', () => {
  assert.equal(chaveNome('Carlsen, Magnus'), chaveNome('Magnus Carlsen'));
  assert.equal(chaveNome('R Praggnanandhaa'), chaveNome('Praggnanandhaa R'));
  assert.equal(chaveNome('Firouzja, Alireza'), chaveNome('Alireza Firouzja'));
  assert.equal(chaveNome('Lê Quang Liêm'), chaveNome('Le Quang Liem'));
});

test('classificação do Circuit no wikitexto (amostra real da Wikipedia, 16/12/2026)', () => {
  const c = circuitoDoWikitexto(amostra('circuito.wiki'));
  assert.equal(c.data, '2026-12-15');
  assert.deepEqual(c.linhas.map((l) => [l.posicao, l.nome, l.federacao, l.eventos, l.pontos]), [
    [1, 'Javokhir Sindarov', 'UZB', 9, 93.89], [2, 'Wesley So', 'USA', 9, 93.11]]);
});

test('mata-mata: o mais forte vence mais e a ordem tem todos', () => {
  const F = { classico: Float64Array.from({ length: 16 }, (_, i) => 2800 - 30 * i) };
  F.rapido = F.classico; F.blitz = F.classico;
  const rnd = mulberry32(4);
  let v0 = 0;
  for (let s = 0; s < 400; s++) {
    const o = mataMata([...Array(16).keys()], F, MODELOS, rnd);
    assert.equal(new Set(o).size, 16);
    if (o[0] === 0) v0++;
  }
  assert.ok(v0 > 400 / 16 * 2);
});

test('corrida ao Candidates: oito vagas, campeão fora, chances somam 8', () => {
  const js = Array.from({ length: 140 }, (_, i) => ({
    id: `J${i}`, classico: 2800 - 2 * i, rapido: 2790 - 2 * i, blitz: 2800 - 2 * i,
    circuito: i < 40 ? 90 - 2 * i : 0, ritmoCircuito: i < 40 ? 80 - 2 * i : 0
  }));
  const r = simularCorrida(js, { campeao: 'J0', sigma: { classico: 20, rapido: 25, blitz: 40 }, modelos: MODELOS }, { n: 60 });
  const soma = r.reduce((s, x) => s + x.total, 0);
  assert.ok(Math.abs(soma - 8) < 1e-9, `soma ${soma}`);
  assert.equal(r[0].total, 0);
  assert.ok(Math.abs(r.reduce((s, x) => s + x.vence, 0) - 1) < 1e-9);
  for (const x of r) assert.ok(Math.abs(x.grand_swiss + x.total_chess + x.copa + x.circuito - x.total) < 1e-9);
});

import { fatorAtividade, chanceParada } from '../../engine/xadrez/ranking.mjs';

test('quem joga pouco: incerteza maior, chance de parar e saída do ranking', () => {
  assert.equal(fatorAtividade(20, 20), 1);
  assert.ok(fatorAtividade(3, 20) > 1.5 && fatorAtividade(3, 20) <= 1.8);
  assert.ok(fatorAtividade(200, 20) >= 0.8 && fatorAtividade(200, 20) < 1);
  const faixas = [{ ate: 5, taxa: 0.3 }, { ate: 15, taxa: 0.2 }, { ate: null, taxa: 0.04 }];
  assert.equal(chanceParada(faixas, 3), 0.3);
  assert.equal(chanceParada(faixas, 100), 0.04);
  const js = [{ id: 'a', rating: 2800, jogosAno: 5, parada: 1 }, { id: 'b', rating: 2700, jogosAno: 30, parada: 0 }];
  const r = simularRanking(js, { modelo: INICIAL.classico, ritmo: 'classico', sigma: 10, fracao: 1, n: 200 });
  assert.equal(r[0].inativo, 1);
  assert.equal(r[0].primeiro, 0);
  assert.equal(r[1].primeiro, 1);
});

test('corrida: quem não joga o mínimo fica fora da Copa e do Grand Swiss', () => {
  const js = Array.from({ length: 60 }, (_, i) => ({
    id: `J${i}`, classico: 2800 - 3 * i, rapido: 2790 - 3 * i, blitz: 2800 - 3 * i, circuito: 0, ritmoCircuito: 0,
    jogosClassico: i === 1 ? 2 : 30, jogosTotal: i === 1 ? 2 : 60
  }));
  const r = simularCorrida(js, { campeao: 'J0', sigma: { classico: 20, rapido: 25, blitz: 40 }, modelos: MODELOS }, { n: 40 });
  assert.equal(r[1].copa + r[1].grand_swiss + r[1].total_chess, 0);
});
