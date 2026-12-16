// Safety car, safety car virtual, bandeira vermelha e chuva de cada sessão, da OpenF1
// (https://openf1.org, dados de 2023 em diante). A Jolpica não traz isso.
//
// Grava data/f1/perturbacoes.csv: corrida (id da Jolpica), sessao (quali, sprint, corrida),
// safety_car, vsc, bandeira_vermelha (quantas vezes), chuva (fração das leituras com chuva).
//
// Uso:
//   node scripts/f1/ingerir_openf1.mjs               temporada corrente
//   node scripts/f1/ingerir_openf1.mjs --desde 2023  refaz tudo
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const BASE = 'https://api.openf1.org/v1';
const DIR = new URL('../../data/f1/', import.meta.url);
const COL = ['corrida', 'sessao', 'safety_car', 'vsc', 'bandeira_vermelha', 'chuva'];
const CAB = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function pedir(caminho) {
  for (let t = 1; t <= 5; t++) {
    await espera(1500);
    const r = await fetch(`${BASE}/${caminho}`, { headers: CAB });
    if (r.ok) return r.json();
    if (r.status === 404) return [];
    if (t === 5) throw new Error(`${caminho}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    await espera(r.status === 429 ? 15000 * t : 3000 * t);
  }
}

const SESSOES = { Race: 'corrida', Sprint: 'sprint', Qualifying: 'quali' };
const corridas = lerCsv(readFileSync(new URL('corridas.csv', DIR), 'utf8'));
const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;

const args = process.argv.slice(2);
const i = args.indexOf('--desde');
const corrente = Math.max(...corridas.filter((c) => c.data <= new Date().toISOString().slice(0, 10)).map((c) => +c.temporada));
const desde = i >= 0 ? +args[i + 1] : corrente;

const arq = new URL('perturbacoes.csv', DIR);
const linhas = existsSync(arq) ? lerCsv(readFileSync(arq, 'utf8')).filter((l) => +l.corrida.slice(0, 4) < desde) : [];

for (let ano = desde; ano <= corrente; ano++) {
  const sessoes = (await pedir(`sessions?year=${ano}`)).filter((s) => SESSOES[s.session_name]);
  // a corrida de cada fim de semana (meeting) dá o id da Jolpica
  const idPorMeeting = {};
  for (const s of sessoes.filter((x) => x.session_name === 'Race')) {
    const d = s.date_start.slice(0, 10);
    const c = corridas.find((x) => +x.temporada === ano && dias(x.data, d) <= 1);
    if (c) idPorMeeting[s.meeting_key] = c.id;
  }
  let n = 0;
  for (const s of sessoes) {
    const id = idPorMeeting[s.meeting_key];
    if (!id || new Date(s.date_end) > new Date()) continue;
    const rc = await pedir(`race_control?session_key=${s.session_key}`);
    const tempo = await pedir(`weather?session_key=${s.session_key}`);
    const msg = (m) => (m.message ?? '').toUpperCase();
    linhas.push({
      corrida: id, sessao: SESSOES[s.session_name],
      safety_car: rc.filter((m) => /^SAFETY CAR DEPLOYED/.test(msg(m))).length,
      vsc: rc.filter((m) => /VIRTUAL SAFETY CAR DEPLOYED/.test(msg(m))).length,
      // a OpenF1 marca uma bandeira vermelha antes da largada em quase toda sessão (pit lane
      // fechado): conta as voltas distintas com vermelha e descarta essa primeira
      bandeira_vermelha: Math.max(0, new Set(rc.filter((m) => m.flag === 'RED').map((m) => m.lap_number ?? m.date)).size - 1),
      chuva: tempo.length ? +(tempo.filter((w) => +w.rainfall > 0).length / tempo.length).toFixed(3) : ''
    });
    n++;
  }
  console.log(`${ano}: ${n} sessões`);
}
linhas.sort((a, b) => (a.corrida + a.sessao < b.corrida + b.sessao ? -1 : 1));
writeFileSync(arq, escreverCsv(linhas, COL));
console.log(`perturbacoes.csv: ${linhas.length} linhas`);
