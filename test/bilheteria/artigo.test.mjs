import test from 'node:test';
import assert from 'node:assert/strict';
import { titulosDaLista } from '../../engine/bilheteria/lista.mjs';
import { lerValor, lerEstreia, lerFilme, lerOrigem, lerCasa } from '../../engine/bilheteria/artigo.mjs';
import { estreiaImpossivel } from '../../scripts/bilheteria/ingerir.mjs';

test('valores em dólar, com faixa, bilhão e por extenso', () => {
  assert.equal(lerValor('$1.08 billion'), 1080);
  assert.equal(lerValor('$150–200 million'), 175);
  assert.equal(lerValor('{{US$|85 million|long=no}}'), 85);
  assert.equal(lerValor('$2,540,458,670'), 2540.459);
  assert.equal(lerValor('{{USD|715.2 million|long=no}}'), 715.2);
  assert.equal(lerValor('₹200 crore'), null);
});

test('estreia comercial nos EUA, não a do festival', () => {
  assert.equal(lerEstreia('{{Film date|2026|9|1|[[Venice Film Festival|Venice]]|2026|12|18|United States}}'), '2026-12-18');
  assert.equal(lerEstreia('{{Film date|2027|5|7}}'), '2027-05-07');
  assert.equal(lerEstreia('{{Film date|2027}}'), null);
});

test('artigo com nota dentro do quadro e continuação no resumo', () => {
  const f = lerFilme('Shrek 5', `{{Infobox film
| based_on = {{Based on|''[[Shrek!]]''|[[William Steig]]{{efn|nota com {{lang|en|modelo}} dentro}}}}
| released = {{Film date|2027|6|30|United States}}
| budget = $150 million<ref>x</ref>
| distributor = [[Universal Pictures]]
}}
'''''Shrek 5''''' is an upcoming American [[animated film|animated]] comedy film. It is the sequel to ''[[Shrek Forever After]]'' (2010) and the fifth main installment.
==Plot==`);
  assert.equal(f.estreia, '2027-06-30');
  assert.equal(f.orcamento, 150);
  assert.deepEqual(f.anteriores, ['Shrek Forever After']);
  assert.deepEqual(f.generos, ['animacao', 'comedia']);
});

test('ponto dentro do nome do filme anterior não corta a frase', () => {
  const f = lerFilme('The Super Mario Galaxy Movie', `{{Infobox film
| gross = $1.013 billion
}}
'''''X''''' is a 2026 animated film. Written by Fogel, it is the sequel to ''[[The Super Mario Bros. Movie]]'' (2023). [[Chris Pratt]] stars.`);
  assert.deepEqual(f.anteriores, ['The Super Mario Bros. Movie']);
  assert.equal(f.bilheteria, 1013);
});

test('obra de origem, sem confundir com autor ou empresa', () => {
  assert.deepEqual(lerOrigem("{{Based on|''[[Mario (franchise)|Mario]]''|[[Nintendo]]}}"), ['Mario (franchise)']);
  assert.deepEqual(lerOrigem("{{Based on|[[Barbie]]|[[Mattel]]|[[Ruth Handler]]}}"), ['Barbie']);
  assert.deepEqual(lerOrigem("{{idp|\n* {{based on|[[Walt Disney Animation Studios|Disney]]'s ''[[Dumbo]]''|[[Joe Grant]]}}\n}}"), ['Dumbo']);
  assert.deepEqual(lerOrigem("[[Homer]]'s ''[[Odyssey]]''"), ['Odyssey']);
  assert.deepEqual(lerOrigem('[[Lists of DC Comics characters|Characters]] from [[DC Comics|DC]]'), []);
  assert.deepEqual(lerOrigem(undefined), []);
});

test('ponto no título não corta a frase do gênero, e o estúdio de animação é lido', () => {
  const f = lerFilme('The Super Mario Bros. Movie', `{{Infobox film
| production_companies = {{Plainlist|\n* [[Illumination (company)|Illumination]]\n* [[Nintendo]]\n}}
| gross = $1.361 billion
}}
'''''The Super Mario Bros. Movie''''' is a 2023 American [[animated film|animated]] adventure comedy film.`);
  assert.deepEqual(f.generos, ['animacao', 'comedia', 'acao']);
  assert.equal(f.casa, 'illumination');
  assert.equal(lerCasa('[[Warner Bros. Pictures Animation]]'), '');
});

test('lista anual: título provisório sem itálico entra; ligação para seção de outro artigo, não', () => {
  const t = `x
|-
| [[Untitled Ocean's Eleven prequel|Untitled ''Ocean's Eleven'' prequel]] || [[Warner Bros. Pictures]]
|-
| ''[[22 Jump Street#Future|24 Jump Street]]'' || [[Columbia Pictures]]
|-
| ''[[Shrek 5]]'' || [[Universal Pictures]]`;
  assert.deepEqual(titulosDaLista(t), ["Untitled Ocean's Eleven prequel", 'Shrek 5']);
});

test('artigo vandalizado não devolve ao futuro um filme que já estreou', () => {
  const antiga = { estreia: '2020-01-17', bilheteria_mi: '251' };
  assert.equal(estreiaImpossivel(antiga, { estreia: '2027-01-17' }, '2026-12-24'), true);
  assert.equal(estreiaImpossivel({ estreia: '2026-12-18', bilheteria_mi: '' }, { estreia: '2027-02-05' }, '2026-12-24'), false);
  assert.equal(estreiaImpossivel(undefined, { estreia: '2027-02-05' }, '2026-12-24'), false);
});
