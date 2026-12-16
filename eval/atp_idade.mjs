// Curva de idade da ATP: quanto o Elo de um jogador muda, em média, de 1º de janeiro de um ano
// para o seguinte, pela idade dele (jogadores com 30+ partidas na carreira e 15+ no ano).
// A curva é medida com 1990–2016 (amostra de ajuste) e testada no backtest de 2018 em diante.
//
//   node eval/atp_idade.mjs            mostra a curva e grava engine/atp/curva_idade.mjs
import { writeFileSync } from 'node:fs';
import { carregarHistorico } from '../engine/atp/historico.mjs';
import { novoEstado, jogador, atualizar, nascimento, PADRAO } from '../engine/atp/modelo.mjs';
import { tipoPlacar } from '../engine/atp/dados.mjs';

const partidas = carregarHistorico(new URL('../data/atp/', import.meta.url), { comTemporada: false });
const DE = 1990, ATE = 2016;
const e = novoEstado({ ...PADRAO, fatorIdade: 0 });
const nasc = {}, foto = {};
let ano = null;
for (const m of partidas) {
  const y = +m.data.slice(0, 4);
  if (y !== ano) { foto[y] = Object.fromEntries(Object.values(e.jog).map((j) => [j.id, { elo: j.elo, n: j.n, idade: nasc[j.id] == null ? null : y - nasc[j.id] }])); ano = y; }
  if (m.v_idade && nasc[m.vencedor_id] == null) nasc[m.vencedor_id] = nascimento(m.data, m.v_idade);
  if (m.p_idade && nasc[m.perdedor_id] == null) nasc[m.perdedor_id] = nascimento(m.data, m.p_idade);
  if (tipoPlacar(m.placar) === 'wo') continue;
  atualizar(e, jogador(e, m.vencedor_id), jogador(e, m.perdedor_id), { superficie: m.superficie, melhorDe: m.melhor_de, nivel: m.nivel });
}
const soma = {};
for (let y = DE; y <= ATE; y++) {
  const a = foto[y], b = foto[y + 1];
  for (const id in a) {
    const x = a[id], z = b[id];
    if (!z || x.n < 30 || z.n - x.n < 15 || !x.idade) continue;
    const k = Math.min(36, Math.max(18, Math.floor(x.idade)));
    (soma[k] ??= []).push(z.elo - x.elo);
  }
}
const bruta = {};
for (let k = 18; k <= 36; k++) bruta[k] = soma[k]?.length ? soma[k].reduce((s, v) => s + v, 0) / soma[k].length : 0;
// suaviza com a vizinhança (pesos pelo número de jogadores)
const curva = {};
for (let k = 18; k <= 36; k++) {
  let s = 0, w = 0;
  for (const d of [-1, 0, 1]) {
    const v = soma[k + d];
    if (!v) continue;
    const peso = v.length * (d === 0 ? 2 : 1);
    s += bruta[k + d] * peso; w += peso;
  }
  curva[k] = Math.round((w ? s / w : 0) * 10) / 10;
}
console.log(`idade  jogadores  bruta  suavizada (Elo por ano, ${DE}–${ATE})`);
for (let k = 18; k <= 36; k++) console.log(String(k).padStart(5), String(soma[k]?.length ?? 0).padStart(10), bruta[k].toFixed(1).padStart(6), curva[k].toFixed(1).padStart(9));
writeFileSync(new URL('../engine/atp/curva_idade.mjs', import.meta.url),
  `// Gerado por eval/atp_idade.mjs: variação média do Elo no ano seguinte, por idade em 1º de janeiro (${DE}–${ATE}).\nexport const CURVA_IDADE = ${JSON.stringify(curva)};\n`);
