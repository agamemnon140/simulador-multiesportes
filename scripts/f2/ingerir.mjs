// Ingestão da F2 (e da F3, para a nota de quem estreia) a partir do Open Sports Data:
// github.com/open-sports-data/formula2 e .../formula3, domínio público (CC0), compilado da
// Wikipédia (CC BY-SA 4.0). Jolpica e OpenF1 só cobrem a F1.
//
// Grava em data/f2/:
//   sessoes.csv      uma linha por piloto em cada classificação, sprint e corrida longa da F2
//                    desde 2017: posição, tempo (como publicado), situação e pontos
//   f3_sessoes.csv   o mesmo para a F3 (desde 2019, a F3 da FIA)
//   calendario.csv   as rodadas da temporada seguinte (ou corrente) da F2, com datas
//
// O grid da temporada nova (data/f2/grid_<ano>.csv) é mantido à mão, de fonte citada no arquivo.
//
// Uso:
//   node scripts/f2/ingerir.mjs            tudo (cerca de 25 arquivos JSON pequenos)
import { writeFileSync, mkdirSync } from 'node:fs';
import { escreverCsv } from '../../engine/csv.mjs';
import { idPiloto, idEquipe, circuitoDe } from '../../engine/f2/dados.mjs';

const BASE = 'https://raw.githubusercontent.com/open-sports-data';
const DIR = new URL('../../data/f2/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function pedir(url, { opcional = false } = {}) {
  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    const r = await fetch(url, { headers: CABECALHO });
    if (r.ok) return r.json();
    if (r.status === 404 && opcional) return null;
    if (tentativa === 4) throw new Error(`${url}: HTTP ${r.status}`);
    await espera(2000 * tentativa);
  }
}

const COLUNAS = ['temporada', 'rodada', 'gp', 'data', 'sessao', 'pos', 'piloto', 'nome', 'numero', 'equipe', 'equipe_nome', 'tempo', 'situacao', 'pontos'];

// Sessões que entram: classificação, sprint(s) e corrida longa. QUALIFYING2/FEATURE2 (Baku 2026,
// rodada dividida) entram como sessões a mais da mesma rodada.
const SESSOES = { QUALIFYING: 'quali', QUALIFYING2: 'quali2', SPRINT: 'sprint', SPRINT1: 'sprint1', SPRINT2: 'sprint2', FEATURE: 'longa', FEATURE2: 'longa2' };

async function resultados(serie, desde) {
  const ano = new Date().getUTCFullYear();
  const linhas = [];
  for (let t = desde; t <= ano + 1; t++) {
    const d = await pedir(`${BASE}/${serie}/main/results/${t}.json`, { opcional: true });
    if (!d) continue;
    for (const r of d.rounds) {
      for (const [chave, s] of Object.entries(r.sessions)) {
        const sessao = SESSOES[chave];
        if (!sessao) { console.warn(`${serie} ${t} r${r.round}: sessão ${chave} ignorada`); continue; }
        for (const c of s.classification) {
          linhas.push({
            temporada: t, rodada: r.round, gp: r.grand_prix, data: r.date, sessao, pos: c.pos ?? '',
            piloto: idPiloto(c.driver), nome: c.driver, numero: c.number ?? '', equipe: idEquipe(c.team), equipe_nome: c.team,
            tempo: c.time ?? '', situacao: c.status ?? '', pontos: c.points ?? ''
          });
        }
      }
    }
    console.log(`${serie} ${t}: ${d.rounds.length} rodadas`);
  }
  return linhas;
}

async function calendario() {
  const ano = new Date().getUTCFullYear();
  const linhas = [];
  for (const t of [ano, ano + 1]) {
    const d = await pedir(`${BASE}/formula2/main/json/${t}.json`, { opcional: true });
    if (!d) continue;
    for (const r of d.rounds) {
      const dia = (k) => r.sessions.find((s) => s.session === k)?.date ?? '';
      linhas.push({
        temporada: t, rodada: r.round, gp: r.grand_prix, circuito: circuitoDe(r.location), pista: r.circuit, local: r.location,
        pais: r.country, sprint: r.sprint ? 1 : 0, data_quali: dia('Q'), data_sprint: dia('SPRINT'), data: dia('RACE')
      });
    }
  }
  return linhas;
}

// Fonte fora do ar (os arquivos somem e cada pedido dá 404): não apaga o que já temos. Grava só
// o que veio; o resto fica como estava e o carimbo de frescor da aba mostra que os dados pararam.
const gravar = (arquivo, linhas, colunas) => {
  if (linhas.length) writeFileSync(new URL(arquivo, DIR), escreverCsv(linhas, colunas));
  else console.warn(`${arquivo}: a fonte não devolveu nada; mantido o arquivo anterior`);
};
const f2 = await resultados('formula2', 2017);
gravar('sessoes.csv', f2, COLUNAS);
const f3 = await resultados('formula3', 2019);
gravar('f3_sessoes.csv', f3, COLUNAS);
const cal = await calendario();
gravar('calendario.csv', cal, ['temporada', 'rodada', 'gp', 'circuito', 'pista', 'local', 'pais', 'sprint', 'data_quali', 'data_sprint', 'data']);
console.log(`F2: ${f2.length} linhas; F3: ${f3.length}; calendário: ${cal.length} rodadas`);
