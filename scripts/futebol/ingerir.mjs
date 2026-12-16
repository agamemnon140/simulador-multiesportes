// Ingestão do futebol europeu.
//
//   ESPN (JSON público do placar, um pedido por competição e mês): todos os jogos, com e sem
//   placar, de ligas, segundas divisões, copas da UEFA e copas nacionais. É o calendário que a
//   simulação usa e o espaço de identificação dos clubes (o id da ESPN).
//   football-data.co.uk: os resultados das 11 ligas da temporada corrente e da anterior, com
//   as odds médias do mercado. Conferem os placares da ESPN e servem ao backtest contra o
//   mercado.
//   UEFA: o coeficiente de clubes, ponto de partida de quem vem de liga não simulada.
//
// Grava em data/futebol/:
//   jogos.csv        um jogo por linha (id da ESPN), de todas as competições
//   times.csv        id, nome e sigla de cada clube
//   fd.csv           ligas pelo football-data, com o id da ESPN de cada lado e as odds
//   coeficientes.csv coeficiente UEFA de clubes
//   ingestao.json    o que veio de cada competição e quais estão travadas (jogo encerrado sem
//                    placar, ou placar que não confere entre as duas fontes)
//
// Uso:
//   node scripts/futebol/ingerir.mjs               temporada corrente (a Action, a cada 3 horas)
//   node scripts/futebol/ingerir.mjs --desde 2021  refaz o histórico desde 2021-22
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';
import { COMPETICOES, temporadaDe } from '../../engine/futebol/competicoes.mjs';

const DIR = new URL('../../data/futebol/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const FD = 'https://www.football-data.co.uk/mmz4281';
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function baixar(url, { json = false, tolerar = false } = {}) {
  for (let t = 1; t <= 4; t++) {
    let r;
    try { r = await fetch(url, { headers: { 'user-agent': 'simulador-multiesportes (github.com/agamemnon140/simulador-multiesportes)' } }); }
    catch (e) { if (t === 4) throw e; await espera(1500 * t); continue; }
    if (r.ok) return json ? r.json() : r.text();
    if ((r.status === 404 || r.status === 400) && tolerar) return null;
    if (t === 4) throw new Error(`${url}: HTTP ${r.status}`);
    await espera(1500 * t);
  }
}

const args = process.argv.slice(2);
const hoje = new Date();
const corrente = temporadaDe(hoje.toISOString().slice(0, 10));
const desde = args.includes('--desde') ? +args[args.indexOf('--desde') + 1] : corrente;
const meses = (ano) => Array.from({ length: 12 }, (_, i) => { const m = (i + 6) % 12 + 1, a = m >= 7 ? ano : ano + 1; return `${a}${String(m).padStart(2, '0')}`; });

const COL = ['id', 'data', 'hora', 'comp', 'temporada', 'fase', 'casa', 'fora', 'gc', 'gf', 'estado', 'pen_casa', 'pen_fora', 'neutro', 'nota'];
const arqJogos = new URL('jogos.csv', DIR), arqTimes = new URL('times.csv', DIR);
const antigos = existsSync(arqJogos) ? lerCsv(readFileSync(arqJogos, 'utf8')).filter((j) => +j.temporada < desde) : [];
const times = new Map(existsSync(arqTimes) ? lerCsv(readFileSync(arqTimes, 'utf8')).map((t) => [t.id, t]) : []);
const relatorio = {};
const novos = new Map();

for (const c of COMPETICOES) {
  const rel = (relatorio[c.id] = { slug: c.slug, eventos: 0, encerrados: 0, sem_placar: [], travado: false, erro: null });
  try {
    for (let ano = desde; ano <= corrente; ano++) {
      for (const ym of meses(ano)) {
        const j = await baixar(`${ESPN}/${c.slug}/scoreboard?dates=${ym}`, { json: true, tolerar: true });
        await espera(100);
        if (!j) { if (ano === corrente) rel.erro = `sem resposta em ${ym}`; continue; }
        for (const e of j.events ?? []) {
          const k = e.competitions?.[0];
          if (!k) continue;
          const casa = k.competitors.find((x) => x.homeAway === 'home'), fora = k.competitors.find((x) => x.homeAway === 'away');
          if (!casa || !fora) continue;
          const data = e.date.slice(0, 10);
          const temp = temporadaDe(data);
          if (temp !== ano) continue;
          for (const x of [casa, fora]) {
            const t = x.team;
            times.set(t.id, { id: t.id, nome: t.displayName, sigla: t.abbreviation ?? '', curto: t.shortDisplayName ?? t.displayName });
          }
          const st = k.status?.type ?? e.status?.type ?? {};
          const encerrado = st.completed === true && st.state === 'post';
          const placar = (x) => (x.score === undefined || x.score === '' ? '' : +x.score);
          let gc = '', gf = '', estado = st.state === 'post' ? (encerrado ? 'fim' : 'cancelado') : st.state === 'in' ? 'andamento' : 'agendado';
          if (/POSTPONED|CANCELED|ABANDONED|SUSPENDED/.test(st.name ?? '')) estado = 'adiado';
          if (encerrado) {
            gc = placar(casa); gf = placar(fora);
            if (gc === '' || gf === '' || Number.isNaN(gc) || Number.isNaN(gf)) { rel.sem_placar.push(`${data} ${casa.team.displayName} x ${fora.team.displayName}`); gc = gf = ''; }
          }
          rel.eventos++; if (encerrado) rel.encerrados++;
          novos.set(e.id, {
            id: e.id, data, hora: e.date.slice(11, 16), comp: c.id, temporada: temp, fase: e.season?.slug ?? '',
            casa: casa.team.id, fora: fora.team.id, gc, gf, estado,
            pen_casa: casa.shootoutScore ?? '', pen_fora: fora.shootoutScore ?? '',
            neutro: k.neutralSite ? 1 : 0, nota: (k.notes ?? []).map((n) => n.headline).filter(Boolean).join(' / ').slice(0, 120)
          });
        }
      }
    }
  } catch (e) { rel.erro = e.message; }
  if (rel.sem_placar.length) rel.travado = true;
  console.log(`${c.id.padEnd(16)} ${String(rel.eventos).padStart(5)} jogos, ${rel.encerrados} encerrados${rel.erro ? `, ERRO: ${rel.erro}` : ''}${rel.travado ? ', TRAVADO' : ''}`);
}

// Conferência e odds: football-data.co.uk, temporada corrente e anterior.
const fd = [];
const temporadaFd = (a) => `${String(a % 100).padStart(2, '0')}${String((a + 1) % 100).padStart(2, '0')}`;
const dataFd = (d) => { const [dd, mm, aa] = d.split('/'); return `${aa.length === 2 ? '20' + aa : aa}-${mm}-${dd}`; };
const porDia = new Map();
for (const j of novos.values()) { const k = `${j.comp}|${j.data}`; if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(j); }
const somaDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
for (const c of COMPETICOES.filter((x) => x.fd)) {
  for (const a of [corrente - 1, corrente]) {
    const txt = await baixar(`${FD}/${temporadaFd(a)}/${c.fd}.csv`, { tolerar: true });
    if (!txt) continue;
    for (const r of lerCsv(txt.replace(/^﻿/, ''))) {
      if (!r.HomeTeam || r.FTHG === '') continue;
      fd.push({ div: c.fd, comp: c.id, temporada: a, data: dataFd(r.Date), casa_fd: r.HomeTeam, fora_fd: r.AwayTeam, gc: +r.FTHG, gf: +r.FTAG,
        odd_c: r.AvgH || r.BbAvH || '', odd_e: r.AvgD || r.BbAvD || '', odd_f: r.AvgA || r.BbAvA || '' });
    }
  }
}
// Pareia cada jogo do football-data com o da ESPN do mesmo dia (±1) e mesmo placar; o par de
// nomes que mais aparece junto vira o mapa.
const votos = new Map();
for (const f of fd) {
  for (const d of [f.data, somaDias(f.data, -1), somaDias(f.data, 1)]) {
    for (const e of porDia.get(`${f.comp}|${d}`) ?? []) {
      if (e.gc === '' || +e.gc !== f.gc || +e.gf !== f.gf) continue;
      for (const [n, id] of [[f.casa_fd, e.casa], [f.fora_fd, e.fora]]) {
        const k = `${f.comp}|${n}`; if (!votos.has(k)) votos.set(k, new Map());
        votos.get(k).set(id, (votos.get(k).get(id) ?? 0) + 1);
      }
    }
  }
}
const nomeFd = new Map();
for (const [k, m] of votos) nomeFd.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
const divergencias = {};
for (const f of fd) {
  f.casa_id = nomeFd.get(`${f.comp}|${f.casa_fd}`) ?? ''; f.fora_id = nomeFd.get(`${f.comp}|${f.fora_fd}`) ?? '';
  if (f.temporada !== corrente) continue;
  const e = [f.data, somaDias(f.data, -1), somaDias(f.data, 1)].flatMap((d) => porDia.get(`${f.comp}|${d}`) ?? []).find((x) => x.casa === f.casa_id && x.fora === f.fora_id);
  if (!e) (divergencias[f.comp] ??= []).push({ tipo: 'ausente', txt: `${f.data} ${f.casa_fd} ${f.gc}-${f.gf} ${f.fora_fd}: não achado na ESPN` });
  else if (e.gc === '') (divergencias[f.comp] ??= []).push({ tipo: 'aberto', txt: `${f.data} ${f.casa_fd} x ${f.fora_fd}: sem placar na ESPN, ${f.gc}-${f.gf} no football-data` });
  else if (+e.gc !== f.gc || +e.gf !== f.gf) (divergencias[f.comp] ??= []).push({ tipo: 'placar', txt: `${f.data} ${f.casa_fd} x ${f.fora_fd}: ESPN ${e.gc}-${e.gf}, football-data ${f.gc}-${f.gf}` });
}
for (const c of COMPETICOES.filter((x) => x.fd)) {
  const d = divergencias[c.id] ?? [];
  const n = fd.filter((f) => f.comp === c.id && f.temporada === corrente).length;
  relatorio[c.id].football_data = n;
  relatorio[c.id].conferencia = d.slice(0, 20).map((x) => x.txt);
  // Placar diferente entre as fontes trava a liga; jogo que só uma fonte tem fica no relatório.
  if (d.some((x) => x.tipo === 'placar')) relatorio[c.id].travado = true;
  console.log(`conferência ${c.id.padEnd(12)} ${n} jogos no football-data, ${d.length} divergências${d.length ? ': ' + d[0].txt : ''}`);
}

// Coeficiente UEFA de clubes.
try {
  const u = await baixar(`https://comp.uefa.com/v2/coefficients?coefficientRange=OVERALL&coefficientType=MEN_CLUB&language=EN&page=1&pagesize=500&seasonYear=${corrente + 1}`, { json: true });
  const coef = u.data.members.map((m) => ({ nome: m.member.displayName, oficial: m.member.displayOfficialName, pais: m.member.countryCode, pontos: m.overallRanking.totalValue }));
  writeFileSync(new URL('coeficientes.csv', DIR), escreverCsv(coef, ['nome', 'oficial', 'pais', 'pontos']));
  console.log(`coeficientes.csv: ${coef.length} clubes`);
} catch (e) { console.log(`coeficiente UEFA: ${e.message} (mantido o anterior)`); }

const jogos = [...antigos, ...novos.values()].sort((a, b) => (a.data + a.hora < b.data + b.hora ? -1 : a.data + a.hora > b.data + b.hora ? 1 : a.id < b.id ? -1 : 1));
writeFileSync(arqJogos, escreverCsv(jogos, COL));
writeFileSync(arqTimes, escreverCsv([...times.values()].sort((a, b) => +a.id - +b.id), ['id', 'nome', 'sigla', 'curto']));
writeFileSync(new URL('fd.csv', DIR), escreverCsv(fd, ['div', 'comp', 'temporada', 'data', 'casa_fd', 'fora_fd', 'casa_id', 'fora_id', 'gc', 'gf', 'odd_c', 'odd_e', 'odd_f']));
writeFileSync(new URL('ingestao.json', DIR), JSON.stringify({ temporada: corrente, competicoes: relatorio }, null, 1) + '\n');
console.log(`jogos.csv: ${jogos.length} jogos; times.csv: ${times.size} clubes`);
