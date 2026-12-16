// Ingestão da Copa Feminina: todos os jogos de seleções femininas da base aberta de Mart
// Jürisoo (github.com/martj42/womens-international-results, CC0), que é atualizada a cada
// data FIFA e inclui eliminatórias, amistosos e os torneios. Grava data/copa-feminina/jogos.csv
// (um jogo por linha, com o vencedor dos pênaltis quando houve).
//
// Jogo com data passada e sem placar trava a ingestão (a projeção fica com os dados da véspera).
import { writeFileSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const BASE = 'https://raw.githubusercontent.com/martj42/womens-international-results/master';
const DIR = new URL('../../data/copa-feminina/', import.meta.url);
mkdirSync(DIR, { recursive: true });

async function baixar(url) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await fetch(url);
    if (r.ok) return r.text();
    if (tentativa === 3) throw new Error(`${url}: HTTP ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 2000 * tentativa));
  }
}

const brutos = lerCsv(await baixar(`${BASE}/results.csv`));
const penaltis = new Map(lerCsv(await baixar(`${BASE}/shootouts.csv`)).map((p) => [`${p.date}|${p.home_team}|${p.away_team}`, p.winner]));
const hoje = new Date().toISOString().slice(0, 10);

const jogos = [];
for (const b of brutos) {
  const temPlacar = b.home_score !== 'NA' && b.home_score !== '';
  if (!temPlacar && b.date < hoje) throw new Error(`jogo encerrado sem placar: ${b.date} ${b.home_team} x ${b.away_team}`);
  if (!temPlacar) continue;
  const gc = +b.home_score, gf = +b.away_score;
  if (!Number.isInteger(gc) || !Number.isInteger(gf)) throw new Error(`placar inválido: ${JSON.stringify(b)}`);
  jogos.push({
    data: b.date, casa: b.home_team, fora: b.away_team, gc, gf, torneio: b.tournament,
    pais: b.country, neutro: b.neutral === 'TRUE' ? 1 : 0,
    penaltis: penaltis.get(`${b.date}|${b.home_team}|${b.away_team}`) ?? ''
  });
}
jogos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
writeFileSync(new URL('jogos.csv', DIR), escreverCsv(jogos, ['data', 'casa', 'fora', 'gc', 'gf', 'torneio', 'pais', 'neutro', 'penaltis']));
console.log(`jogos.csv: ${jogos.length} jogos, de ${jogos[0].data} a ${jogos.at(-1).data}`);
