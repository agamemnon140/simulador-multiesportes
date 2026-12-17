import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segundos, idPiloto, idEquipe, gridInvertido, prepararRodadas } from '../../engine/f2/dados.mjs';

test('tempos da fonte viram segundos', () => {
  assert.equal(segundos('1:28.695'), 88.695);
  assert.equal(segundos('+0.216'), 0.216);
  assert.equal(segundos('+1:02.345'), 62.345);
  assert.equal(segundos('1:02:03.5'), 3723.5);
  assert.equal(segundos('1.28.695'), 88.695);
  assert.equal(segundos('39:09:726'), 2349.726);
  assert.equal(segundos('No time'), null);
  assert.equal(segundos(''), null);
});

test('nomes e equipes seguem a mesma linhagem', () => {
  assert.equal(idPiloto('Nico Varrone'), idPiloto('Nicolás Varrone'));
  assert.equal(idPiloto('Noah Strømsted'), 'noah_stromsted');
  for (const n of ['Russian Time', 'UNI-Virtuosi Racing', 'Invicta Virtuosi Racing', 'Invicta Racing']) assert.equal(idEquipe(n), 'invicta');
  for (const n of ['Carlin', 'Rodin Carlin', 'Rodin Motorsport']) assert.equal(idEquipe(n), 'rodin');
  assert.equal(idEquipe('Hitech TGR'), 'hitech');
  assert.equal(idEquipe('ART Grand Prix'), 'art');
});

test('grid da sprint inverte os 10 primeiros', () => {
  const ordem = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);
  assert.deepEqual(gridInvertido(ordem, 10), ['p10', 'p9', 'p8', 'p7', 'p6', 'p5', 'p4', 'p3', 'p2', 'p1', 'p11', 'p12']);
});

test('rodada: diferença em % do tempo do primeiro e grid reconstruído', () => {
  const cab = 'temporada,rodada,gp,data,sessao,pos,piloto,nome,numero,equipe,equipe_nome,tempo,situacao,pontos';
  const linhas = [cab];
  for (let i = 1; i <= 12; i++) {
    linhas.push(`2026,1,Melbourne,2026-03-08,quali,${i},p${i},P ${i},${i},e${Math.ceil(i / 2)},E,${i === 1 ? '1:30.000' : `+${(i * 0.09).toFixed(3)}`},finished,`);
    linhas.push(`2026,1,Melbourne,2026-03-08,sprint,${i},p${13 - i},P ${13 - i},${i},e${Math.ceil((13 - i) / 2)},E,${i === 1 ? '40:00.000' : `+${i}.000`},${i === 12 ? 'DNF' : 'finished'},0`);
  }
  const [r] = prepararRodadas(linhas.join('\n'));
  assert.equal(r.circuito, 'albert_park');
  const q = r.sessoes.find((s) => s.sessao === 'quali');
  assert.ok(Math.abs(q.obs[1].gap - (0.18 / 90) * 100) < 1e-9);
  const sp = r.sessoes.find((s) => s.sessao === 'sprint');
  assert.equal(sp.obs.find((o) => o.piloto === 'p10').grid, 1); // 10º da quali larga na frente
  assert.equal(sp.obs.find((o) => o.piloto === 'p1').grid, 10);
  assert.equal(sp.obs.find((o) => o.piloto === 'p11').grid, 11);
  assert.equal(sp.obs.at(-1).gap, null); // abandono não tem tempo
});
