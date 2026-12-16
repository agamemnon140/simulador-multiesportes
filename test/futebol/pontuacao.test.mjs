import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararJogos } from '../../engine/futebol/modelo.mjs';
import { porId } from '../../engine/futebol/competicoes.mjs';
import { coeficienteDe } from '../../engine/futebol/coeficiente.mjs';
import { bonusDaFase, pontosReais, clubesPorPais, pontosFifaReais } from '../../engine/futebol/pontuacao.mjs';
import { novaLinha, somar, ordenar } from '../../engine/futebol/torneio.mjs';

const ler = (f) => readFileSync(new URL(`../../data/futebol/${f}`, import.meta.url), 'utf8');
const jogos = prepararJogos(ler('jogos.csv'));
const times = Object.fromEntries(lerCsv(ler('times.csv')).map((t) => [t.id, t]));
const coef = coeficienteDe(lerCsv(ler('coeficientes.csv')), times);
const paisLiga = new Map();
for (const j of jogos) { const c = porId[j.comp]; if (c?.pais && c.tipo !== 'uefa') for (const x of [j.casa, j.fora]) paisLiga.set(`${j.temporada}|${x}`, c.pais); }
const ordem = (T) => (comp) => {
  const fase = jogos.filter((j) => j.temporada === T && j.comp === comp && j.fase === 'league-phase');
  const cl = [...new Set(fase.flatMap((j) => [j.casa, j.fora]))];
  const tab = Object.fromEntries(cl.map((c) => [c, novaLinha()]));
  for (const j of fase) somar(tab, j.casa, j.fora, j.gc, j.gf);
  return ordenar(cl, tab, 'saldo', [], Object.fromEntries(cl.map((c) => [c, 0])));
};

test('bônus da fase de liga pelas regras de 2024-25', () => {
  assert.equal(bonusDaFase('champions', 1), 12);
  assert.equal(bonusDaFase('champions', 30), 6);
  assert.equal(bonusDaFase('europa', 24), 0.25);
  assert.equal(bonusDaFase('conference', 1), 4);
  assert.equal(bonusDaFase('conference', 9), 2);
});

test('coeficiente da Inglaterra em 2025-26 refeito dos jogos bate com o da UEFA (28,680)', () => {
  const T = 2025;
  const paisDe = (c) => paisLiga.get(`${T}|${c}`) ?? paisLiga.get(`${T - 1}|${c}`) ?? coef.pais(c);
  const pts = pontosReais(jogos, T, ordem(T));
  const ing = clubesPorPais(jogos, T, paisDe).ENG;
  assert.equal(ing.size, 9);
  const total = [...ing].reduce((a, c) => a + Object.values(pts[c] ?? {}).reduce((x, y) => x + y, 0), 0);
  assert.ok(Math.abs(total / ing.size - 28.68) < 0.05, `${total / ing.size}`);
});

test('ranking da FIFA para o Mundial de Clubes: Arsenal soma 105 em 2024-25 e 2025-26', () => {
  const arsenal = Object.keys(times).find((id) => times[id].nome === 'Arsenal');
  const soma = [2024, 2025].reduce((a, T) => a + (pontosFifaReais(jogos, T, ordem(T)('champions'))[arsenal] ?? 0), 0);
  assert.equal(soma, 105);
});
