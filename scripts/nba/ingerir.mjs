// Ingestão da NBA pela API pública da ESPN (site.api.espn.com), que não é oficial.
// O CDN e o stats.nba.com da liga recusam servidores de nuvem (sonda de 16/12/2026: 403 e
// tempo esgotado), e o PDF oficial de lesões também (403). A ESPN responde, tem box score com
// +/- de 2005 em diante e uma lista de lesões com status ("Out", "Day-To-Day").
//
// Grava em data/nba/:
//   jogos.csv               um jogo por linha, temporadas 2005 (2004-05) em diante
//   jogadores/<ano>.csv     a linha de box score de cada jogador em cada jogo (2016 em diante)
//   lesoes.json             a lista de lesões de agora
//   times.json              id da ESPN → sigla e nome atuais
//
// O time é identificado pelo id da ESPN, que atravessa mudanças de cidade (Seattle → OKC).
//
//   node scripts/nba/ingerir.mjs               temporada corrente (a Action a cada 3 horas)
//   node scripts/nba/ingerir.mjs --historico   tudo desde 2005 (uma vez; uns 15 minutos)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const DIR = new URL('../../data/nba/', import.meta.url);
mkdirSync(new URL('jogadores/', DIR), { recursive: true });
const PRIMEIRA = 2005;
const PRIMEIRA_BOX = 2016;
const PARALELO = 8;

const COL_JOGOS = ['id', 'temporada', 'tipo', 'data', 'casa', 'fora', 'placar_casa', 'placar_fora', 'neutro', 'nota'];
const COL_JOG = ['jogo', 'time', 'atleta', 'nome', 'pos', 'titular', 'min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta',
  'oreb', 'dreb', 'ast', 'tov', 'stl', 'blk', 'pf', 'pm'];

async function json(url) {
  for (let t = 1; t <= 4; t++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    await new Promise((ok) => setTimeout(ok, 1000 * t));
  }
  throw new Error(`falhou: ${url}`);
}

async function emLotes(itens, f) {
  const saida = [];
  for (let i = 0; i < itens.length; i += PARALELO) {
    saida.push(...(await Promise.all(itens.slice(i, i + PARALELO).map(f))));
  }
  return saida;
}

// Data do jogo no horário de Nova York (a da tabela da liga), tirada do horário de início. A
// consulta por dia da ESPN devolve também jogos que começam depois da meia-noite UTC.
const diaLocal = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
function datas(de, ate) {
  const out = [];
  for (let d = new Date(`${de}T12:00:00Z`); d <= new Date(`${ate}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) out.push(ymd(d));
  return out;
}

// Temporada S vai de outubro de S-1 a junho de S (a bolha de 2020 foi até outubro).
const janela = (s) => [`${s - 1}-09-25`, s === 2020 ? '2020-10-15' : `${s}-07-05`];
const tipoDe = (t) => ({ 1: 'PRE', 2: 'REG', 3: 'PO', 5: 'PLAYIN', 6: 'ALLSTAR' }[t] ?? String(t));

const times = existsSync(new URL('times.json', DIR)) ? JSON.parse(readFileSync(new URL('times.json', DIR), 'utf8')) : {};

async function placaresDoDia(dia) {
  const sb = await json(`${B}/scoreboard?dates=${dia}&limit=200`);
  if (!sb) return [];
  return (sb.events ?? []).flatMap((ev) => {
    const c = ev.competitions?.[0];
    const casa = c?.competitors?.find((x) => x.homeAway === 'home');
    const fora = c?.competitors?.find((x) => x.homeAway === 'away');
    if (!casa?.team || !fora?.team || !ev.season) return [];
    for (const x of [casa, fora]) times[x.team.id] = { sigla: x.team.abbreviation, nome: x.team.displayName };
    const fim = ev.status?.type?.completed;
    return [{
      id: ev.id, temporada: ev.season.year, tipo: tipoDe(ev.season.type),
      data: ev.date ? diaLocal(ev.date) : `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6)}`,
      casa: casa.team.id, fora: fora.team.id,
      placar_casa: fim ? casa.score : '', placar_fora: fim ? fora.score : '',
      neutro: c.neutralSite ? 1 : 0, nota: (c.notes?.[0]?.headline ?? '').slice(0, 80)
    }];
  });
}

async function boxDoJogo(id) {
  const s = await json(`${B}/summary?event=${id}`);
  const linhas = [];
  for (const p of s?.boxscore?.players ?? []) {
    const st = p.statistics?.[0];
    if (!st) continue;
    const k = st.keys;
    const at = (a, chave) => a.stats[k.indexOf(chave)] ?? '';
    for (const a of st.athletes) {
      if (a.didNotPlay || !a.stats?.length) continue;
      const par = (chave) => (at(a, chave) || '0-0').split('-').map(Number);
      const [fgm, fga] = par('fieldGoalsMade-fieldGoalsAttempted');
      const [tpm, tpa] = par('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
      const [ftm, fta] = par('freeThrowsMade-freeThrowsAttempted');
      const n = (chave) => +(at(a, chave) || 0) || 0;
      const min = n('minutes');
      if (!min) continue;
      linhas.push({
        jogo: id, time: p.team.id, atleta: a.athlete.id, nome: a.athlete.displayName, pos: a.athlete.position?.abbreviation ?? '',
        titular: a.starter ? 1 : 0, min, pts: n('points'), fgm, fga, tpm, tpa, ftm, fta,
        oreb: n('offensiveRebounds'), dreb: n('defensiveRebounds'), ast: n('assists'), tov: n('turnovers'),
        stl: n('steals'), blk: n('blocks'), pf: n('fouls'), pm: n('plusMinus')
      });
    }
  }
  return linhas;
}

const historico = process.argv.includes('--historico');
const hoje = new Date().toISOString().slice(0, 10);
const corrente = +hoje.slice(0, 4) + (+hoje.slice(5, 7) >= 8 ? 1 : 0);
const arqJogos = new URL('jogos.csv', DIR);
const antigos = existsSync(arqJogos) ? lerCsv(readFileSync(arqJogos, 'utf8')) : [];
const temporadas = historico || !antigos.length ? Array.from({ length: corrente - PRIMEIRA + 1 }, (_, i) => PRIMEIRA + i) : [corrente];

let jogos = antigos.filter((j) => !temporadas.includes(+j.temporada));
for (const s of temporadas) {
  const [de, ate] = janela(s);
  const dias = datas(de, ate);
  const doAno = (await emLotes(dias, placaresDoDia)).flat().filter((j) => +j.temporada === s && ['REG', 'PO', 'PLAYIN'].includes(j.tipo));
  const unicos = [...new Map(doAno.map((j) => [j.id, j])).values()];
  jogos.push(...unicos);
  console.log(`${s}: ${unicos.length} jogos, ${unicos.filter((j) => j.placar_casa !== '').length} disputados`);

  if (s >= PRIMEIRA_BOX) {
    const arq = new URL(`jogadores/${s}.csv`, DIR);
    const ja = existsSync(arq) ? lerCsv(readFileSync(arq, 'utf8')) : [];
    const tem = new Set(ja.map((l) => l.jogo));
    const faltam = unicos.filter((j) => j.placar_casa !== '' && !tem.has(j.id)).map((j) => j.id);
    const novas = (await emLotes(faltam, boxDoJogo)).flat();
    const todas = [...ja, ...novas].sort((a, b) => (a.jogo < b.jogo ? -1 : a.jogo > b.jogo ? 1 : 0));
    writeFileSync(arq, escreverCsv(todas, COL_JOG));
    console.log(`   box score: ${faltam.length} jogos novos, ${todas.length} linhas`);
  }
  gravarJogos();
}
function gravarJogos() {
  jogos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1));
  writeFileSync(arqJogos, escreverCsv(jogos, COL_JOGOS));
  writeFileSync(new URL('times.json', DIR), JSON.stringify(times, null, 1) + '\n');
}

// Lesões de agora.
const inj = await json(`${B}/injuries`);
const lesoes = [];
for (const t of inj?.injuries ?? []) {
  for (const l of t.injuries ?? []) {
    lesoes.push({
      time: String(t.id), atleta: l.athlete?.links?.[0]?.href?.match(/\/id\/(\d+)/)?.[1] ?? '', nome: l.athlete?.displayName,
      status: l.status, data: l.date?.slice(0, 10), nota: (l.shortComment ?? '').slice(0, 240),
      ...(l.details?.returnDate ? { volta: l.details.returnDate.slice(0, 10) } : {})
    });
  }
}
writeFileSync(new URL('lesoes.json', DIR), JSON.stringify({ atualizado: inj?.timestamp ?? null, lesoes }, null, 1) + '\n');
console.log(`lesões: ${lesoes.length}`);
