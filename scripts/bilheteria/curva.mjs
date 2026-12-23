// Quanto da bilheteria mundial final já entrou em cada dia de cartaz: lê o artigo de filmes que já saíram
// de cartaz como ele estava 4, 8, 15, 22, 36, 57 e 85 dias depois da estreia (o histórico de versões da
// Wikipédia). Base da projeção dos filmes em cartaz. Roda à mão, uma vez por ano (uns 40 min: a API limita).
//
//   node scripts/bilheteria/curva.mjs [--filmes 70]
//
// Grava data/bilheteria/curva.csv: pagina, estreia, dia (da versão), bilheteria_mi, final_mi.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { lerFilme } from '../../engine/bilheteria/artigo.mjs';
import { diasEntre } from '../../engine/bilheteria/modelo.mjs';
import { versaoEm } from './wikipedia.mjs';

const arq = (f) => new URL(`../../data/bilheteria/${f}`, import.meta.url);
const DIAS = [4, 8, 15, 22, 36, 57, 85];
const k = process.argv.indexOf('--filmes');
const N = k > 0 ? +process.argv[k + 1] : 70;
const dia = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const recente = dia(new Date().toISOString().slice(0, 10), -200);

// Metade dos filmes de novembro e dezembro, que têm pernas diferentes; espaçados no tempo.
const bons = lerCsv(readFileSync(arq('filmes.csv'), 'utf8')).filter((f) => +f.bilheteria_mi >= 150 && f.estreia >= '2014-01-01' && f.estreia < recente && !(f.estreia > '2020-01-15' && f.estreia < '2021-08-01'));
const espalhar = (l, n) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor(((i + 0.5) * l.length) / n)]));
const festas = bons.filter((f) => /-1[12]-/.test(f.estreia)), resto = bons.filter((f) => !/-1[12]-/.test(f.estreia));
const escolhidos = [...espalhar(festas, Math.round(N * 0.4)), ...espalhar(resto, Math.round(N * 0.6))];

const linhas = existsSync(arq('curva.csv')) ? lerCsv(readFileSync(arq('curva.csv'), 'utf8')) : [];
const feitos = new Set(linhas.map((l) => l.pagina));
for (const f of escolhidos) {
  if (feitos.has(f.pagina)) continue;
  for (const d of DIAS) {
    const v = await versaoEm(f.pagina, dia(f.estreia, d));
    const b = v && lerFilme(f.pagina, v.texto)?.bilheteria;
    if (b) linhas.push({ pagina: f.pagina, estreia: f.estreia, dia: diasEntre(f.estreia, v.em), bilheteria_mi: b, final_mi: f.bilheteria_mi });
  }
  writeFileSync(arq('curva.csv'), escreverCsv(linhas, ['pagina', 'estreia', 'dia', 'bilheteria_mi', 'final_mi']));
  console.log(f.pagina, linhas.filter((l) => l.pagina === f.pagina).map((l) => `${l.dia}d ${Math.round((100 * l.bilheteria_mi) / l.final_mi)}%`).join(' '));
}
