import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerTabelasDePremio } from '../../engine/oscar/wikitabela.mjs';
import { chaveFilme, chavePessoa } from '../../engine/oscar/dados.mjs';

const pagina = `{| class="wikitable"
|+ Table key
|-
| style="background:#FAEB86;" | '''Indicates the winner'''
|}
{| class="wikitable sortable"
! scope="col" | Year
! scope="col" | Actor
! scope="col" | Film
|-
! rowspan="2" scope="row" | [[2025 in film|2025]]<br /><small>[[32nd Actor Awards|(32nd)]]</small>
| style="background:#FAEB86;"| '''[[Michael B. Jordan]]''' <ref>x</ref>
| style="background:#FAEB86;"| '''''[[Sinners (2025 film)|Sinners]]'''''
|-
| [[Timothée Chalamet]]
| ''[[Marty Supreme]]''
|-
! rowspan="2" | [[32nd Critics' Choice Awards|2026]]
| [[Matt Damon]] || [[The Odyssey (2026 film)|''The Odyssey'']]
|-
| [[Andrew Scott]] || ''[[Elsinore (film)|Elsinore]]''
|}`;

test('lê ano, pessoa, filme e vencedor (amarelo ou negrito) das tabelas da Wikipédia', () => {
  const r = lerTabelasDePremio(pagina);
  assert.deepEqual(r.map(({ pagina, ...x }) => x), [
    { ano: 2025, filme: 'Sinners', pessoa: 'Michael B. Jordan', venceu: true },
    { ano: 2025, filme: 'Marty Supreme', pessoa: 'Timothée Chalamet', venceu: false },
    { ano: 2026, filme: 'The Odyssey', pessoa: 'Matt Damon', venceu: false },
    { ano: 2026, filme: 'Elsinore', pessoa: 'Andrew Scott', venceu: false }
  ]);
  assert.equal(r[0].pagina, 'Sinners (2025 film)');
  assert.equal(r[2].pagina, 'The Odyssey (2026 film)');
});

test('a chave ignora acento, pontuação, artigo e subtítulo', () => {
  assert.equal(chavePessoa('Chloé Zhao'), chavePessoa('Chloe Zhao'));
  assert.equal(chaveFilme('Precious: Based on the Novel "Push" by Sapphire'), chaveFilme('Precious'));
  assert.equal(chaveFilme('The Odyssey'), 'odyssey');
});
