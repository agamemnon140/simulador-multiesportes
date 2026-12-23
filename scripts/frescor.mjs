// Frescor dos dados de cada aba, calculado no fim da Action Publicar.
//
//   node scripts/frescor.mjs [arquivo-do-alerta.md]
//
// Lê o resultado dos passos de coleta (variável PASSOS = toJSON(steps) da Action; o id de
// cada passo é coleta_<esporte> ou coleta_<esporte>_<parte>) e a data do último resultado de
// cada data/<id>/projecao.json. Grava app/public/frescor.json, que o site mostra no topo de
// cada aba (o arquivo não vai para o git: muda a cada rodada). Se algum esporte em temporada
// estiver sem resultado novo há mais dias do que o limite abaixo, escreve o alerta em
// Markdown no arquivo pedido; sem esporte parado, apaga o arquivo.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { ESPORTES } from './esportes.mjs';

// Meses em que o esporte costuma ter resultado toda semana e quantos dias sem resultado novo
// já é suspeito. Pausas longas conhecidas ficam fora dos meses (All-Star da NBA em fevereiro,
// intervalo entre Pro Bowl e Super Bowl).
export const LIMITES = {
  nfl: { meses: [9, 10, 11, 12, 1], dias: 9 },
  nba: { meses: [11, 12, 1, 3, 4], dias: 4 },
  futebol: { meses: [8, 9, 10, 11, 12, 1, 2, 3, 4, 5], dias: 16 },
  atp: { meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], dias: 10 },
  f1: { meses: [3, 4, 5, 6, 7, 8, 9, 10, 11], dias: 36 },
  f2: { meses: [3, 4, 5, 6, 7, 8, 9, 10, 11], dias: 70 },
  xadrez: { meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], dias: 45 },
  aoe2: { meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], dias: 4 },
  'copa-feminina': { meses: [6, 7], dias: 5 },
  oscar: { meses: [1, 2], dias: 25 },
  bilheteria: { meses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], dias: 5 }
};

const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

// passos: { id_do_passo: { outcome } }. Devolve, por esporte, a situação para o site e o alerta.
export function avaliar({ agora, passos, ultimos }) {
  const hoje = agora.slice(0, 10);
  const mes = +hoje.slice(5, 7);
  const coleta = {};
  for (const [id, p] of Object.entries(passos ?? {})) {
    const m = id.match(/^coleta_([a-z0-9-]+)/);
    if (!m) continue;
    const falhou = p.outcome === 'failure';
    coleta[m[1]] = coleta[m[1]] === 'falhou' || falhou ? 'falhou' : 'ok';
  }
  const esportes = {};
  const parados = [];
  for (const id of Object.keys(ultimos)) {
    const ultimo = ultimos[id];
    const lim = LIMITES[id];
    const dias = ultimo ? diasEntre(ultimo, hoje) : null;
    const emTemporada = !!lim && lim.meses.includes(mes);
    const parado = emTemporada && (dias === null || dias > lim.dias);
    esportes[id] = { ultimo_resultado: ultimo, coleta: coleta[id] ?? null, parado };
    if (parado) parados.push({ id, ultimo, dias, limite: lim.dias, coleta: coleta[id] ?? null });
  }
  return { gerado_em: agora, esportes, parados };
}

export function textoDoAlerta(parados, agora, link) {
  const linhas = parados.map((p) =>
    `- **${p.id}**: último resultado em ${p.ultimo ?? 'nenhum'}` +
    `${p.dias !== null ? ` (${p.dias} dias; o limite é ${p.limite})` : ''}` +
    `${p.coleta === 'falhou' ? ', e a coleta falhou nesta rodada' : ''}.`);
  return [
    'A Action Publicar achou esporte em temporada sem resultado novo há mais tempo que o normal.',
    '',
    ...linhas,
    '',
    `Rodada: ${link ?? agora}. Os limites ficam em \`scripts/frescor.mjs\`. Esta issue fecha sozinha quando os dados voltarem a andar.`
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arqAlerta = process.argv[2];
  const agora = new Date().toISOString();
  const passos = process.env.PASSOS ? JSON.parse(process.env.PASSOS) : {};
  const ultimos = {};
  for (const id of Object.keys(ESPORTES)) {
    const arq = new URL(`../data/${id}/projecao.json`, import.meta.url);
    ultimos[id] = existsSync(arq) ? JSON.parse(readFileSync(arq, 'utf8')).atualizado ?? null : null;
  }
  const { parados, ...site } = avaliar({ agora, passos, ultimos });
  writeFileSync(new URL('../app/public/frescor.json', import.meta.url), JSON.stringify(site) + '\n');
  for (const [id, e] of Object.entries(site.esportes)) {
    console.log(`${id.padEnd(14)} último resultado ${e.ultimo_resultado ?? '-'}, coleta ${e.coleta ?? '-'}${e.parado ? '  PARADO' : ''}`);
  }
  if (arqAlerta) {
    const link = process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : null;
    if (parados.length) writeFileSync(arqAlerta, textoDoAlerta(parados, agora, link) + '\n');
    else rmSync(arqAlerta, { force: true });
  }
}
