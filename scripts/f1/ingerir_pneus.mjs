// Pneus de cada corrida, da OpenF1 (dados de 2023 em diante): o composto e as voltas de cada
// stint de cada piloto. A Jolpica não traz isso.
//
// Grava data/f1/stints.csv: corrida (id da Jolpica), piloto (id da Jolpica), stint, composto
// (SOFT, MEDIUM, HARD, INTERMEDIATE, WET), volta_ini, volta_fim, idade_ini (voltas que o pneu
// já tinha ao sair do box).
//
// Uso:
//   node scripts/f1/ingerir_pneus.mjs               temporada corrente
//   node scripts/f1/ingerir_pneus.mjs --desde 2023  refaz tudo
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lerCsv, escreverCsv } from '../../engine/csv.mjs';

const BASE = 'https://api.openf1.org/v1';
const DIR = new URL('../../data/f1/', import.meta.url);
const COL = ['corrida', 'piloto', 'stint', 'composto', 'volta_ini', 'volta_fim', 'idade_ini'];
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

const corridas = lerCsv(readFileSync(new URL('corridas.csv', DIR), 'utf8'));
const resultados = lerCsv(readFileSync(new URL('resultados.csv', DIR), 'utf8')).filter((r) => r.sessao === 'corrida');
const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;

const args = process.argv.slice(2);
const i = args.indexOf('--desde');
const corrente = Math.max(...corridas.filter((c) => c.data <= new Date().toISOString().slice(0, 10)).map((c) => +c.temporada));
const desde = i >= 0 ? +args[i + 1] : corrente;

const arq = new URL('stints.csv', DIR);
const linhas = existsSync(arq) ? lerCsv(readFileSync(arq, 'utf8')).filter((l) => +l.corrida.slice(0, 4) < desde) : [];

for (let ano = desde; ano <= corrente; ano++) {
  const sessoes = (await pedir(`sessions?year=${ano}&session_name=Race`)).filter((s) => new Date(s.date_end) < new Date());
  let n = 0;
  for (const s of sessoes) {
    const c = corridas.find((x) => +x.temporada === ano && dias(x.data, s.date_start.slice(0, 10)) <= 1);
    if (!c) continue;
    // número do carro → piloto da Jolpica, pela sigla de três letras do resultado da corrida
    const porCodigo = Object.fromEntries(resultados.filter((r) => r.corrida === c.id).map((r) => [r.codigo, r.piloto]));
    const pilotos = Object.fromEntries((await pedir(`drivers?session_key=${s.session_key}`))
      .map((d) => [d.driver_number, porCodigo[d.name_acronym]]).filter(([, p]) => p));
    for (const st of await pedir(`stints?session_key=${s.session_key}`)) {
      const piloto = pilotos[st.driver_number];
      if (!piloto || !st.compound || st.lap_start == null) continue;
      linhas.push({
        corrida: c.id, piloto, stint: st.stint_number, composto: st.compound.toUpperCase(),
        volta_ini: st.lap_start, volta_fim: st.lap_end ?? '', idade_ini: st.tyre_age_at_start ?? ''
      });
    }
    n++;
  }
  console.log(`${ano}: ${n} corridas`);
}
linhas.sort((a, b) => (a.corrida < b.corrida ? -1 : a.corrida > b.corrida ? 1 : a.piloto < b.piloto ? -1 : a.piloto > b.piloto ? 1 : a.stint - b.stint));
writeFileSync(arq, escreverCsv(linhas, COL));
console.log(`stints.csv: ${linhas.length} linhas`);
