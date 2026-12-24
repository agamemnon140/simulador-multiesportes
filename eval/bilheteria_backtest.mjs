// Backtest da aba Bilheteria. Para cada ano, treina só com os filmes estreados até a véspera e prevê a
// bilheteria mundial dos filmes daquele ano, como se faltassem 180, 60 e 7 dias para a estreia; depois, a
// previsão com o filme em cartaz (sem o próprio filme na curva). A base de comparação é a conta
// simples: repetir o filme anterior da série ou, sem série, multiplicar o orçamento pelo fator mediano.
//
//   node eval/bilheteria_backtest.mjs [--gravar] [--porteira]
//
// Ressalva: orçamento é o que o artigo diz hoje, nem sempre o que se sabia antes da estreia.
import { readFileSync, writeFileSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { aplicarManual, prepararBase, treinar, serveDeTreino, visitasEm, distribuidoraDe, anterioresDe, curvaDeCartaz, comParcial, visitasAjudam, palpitesPassados, pesarPalpites, comPalpite } from '../engine/bilheteria/modelo.mjs';

const ler = (f) => lerCsv(readFileSync(new URL(`../data/bilheteria/${f}`, import.meta.url), 'utf8'));
const linhas = aplicarManual(ler('filmes.csv'), ler('manual.csv'));
const base = prepararBase(linhas, ler('visitas.csv'), ler('origens.csv'));
const hoje = linhas.map((r) => r.revisado).filter(Boolean).sort().at(-1);
const ANOS = [];
for (let a = 2017; a <= +hoje.slice(0, 4); a++) ANOS.push(a);
const mediana = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

function medir(r) {
  const e = r.map((o) => Math.abs(o.y - o.mu));
  const s = { n: r.length, fator: Math.exp(mediana(e)), rmse: Math.sqrt(e.reduce((a, b) => a + b * b, 0) / r.length), vies: r.reduce((a, o) => a + o.y - o.mu, 0) / r.length };
  s.grandes = e.filter((x) => x > Math.log(3)).length / r.length;
  if (r[0].sd != null) s.cobertura = r.filter((o) => Math.abs(o.y - o.mu) <= 1.2816 * o.sd).length / r.length;
  return s;
}

export function antes({ dias, comOrcamento = true, params, orcMin = 30 } = {}) {
  const modelo = [], simples = [];
  for (const a of ANOS) {
    const ate = `${a}-01-01`;
    const m = treinar(base, ate, { dias: dias != null && visitasAjudam(dias, comOrcamento) ? dias : null, comOrcamento, params });
    const passado = [...base.values()].filter((f) => serveDeTreino(f, ate) && f.orcamento >= orcMin);
    const mult = Math.log(mediana(passado.map((f) => f.bilheteria / f.orcamento)));
    for (const f of base.values()) {
      if (!f.estreia?.startsWith(`${a}`) || !serveDeTreino(f, hoje) || !(f.orcamento >= orcMin) || (dias != null && visitasEm(f, dias) == null)) continue;
      const y = Math.log(f.bilheteria), ant = anterioresDe(f, base)[0];
      modelo.push({ f, y, serie: !!ant, ...m.prever(f) });
      simples.push({ f, y, serie: !!ant, mu: ant ? Math.log(ant.bilheteria) : Math.log(f.orcamento) + mult });
    }
  }
  return { modelo, simples };
}

export function emCartaz(opcoes) {
  const pontos = ler('curva.csv');
  const curva = curvaDeCartaz(pontos, opcoes);
  const m = treinar(base, '2017-01-01', { dias: null });
  const r = {};
  for (const [nome, de, ate] of [['1ª semana', 3, 9], ['3ª semana', 15, 24], ['2º mês', 32, 60]]) {
    r[nome] = pontos.filter((p) => +p.dia >= de && +p.dia <= ate && base.get(p.pagina)?.orcamento).map((p) => {
      const f = base.get(p.pagina);
      return { f, y: Math.log(+p.final_mi), ...comParcial(m.prever(f), +p.bilheteria_mi, curva(+p.dia, p.estreia, +p.bilheteria_mi, p.pagina)) };
    });
  }
  return r;
}

// Sem orçamento divulgado, como acontece com filme distante: lançamentos de estúdio grande sem filme anterior,
// 120 dias antes, dos que vêm de obra famosa.
export function semOrcamento(dias = 120) {
  const r = [];
  for (const a of ANOS.slice(1)) {
    const m = treinar(base, `${a}-01-01`, { dias, comOrcamento: false });
    for (const f of base.values()) {
      if (f.estreia?.startsWith(`${a}`) && serveDeTreino(f, hoje) && !['outra', 'indie'].includes(distribuidoraDe(f)) && !anterioresDe(f, base).length && visitasEm(f, dias) > 0 && f.fama > 1500) r.push({ f, y: Math.log(f.bilheteria), ...m.prever(f) });
    }
  }
  return r;
}

// Palpites publicados em dezembro para o ano seguinte: o palpite sozinho, o modelo treinado até aquela data e a
// mistura, com o viés e o peso medidos só nos outros anos.
export function comOsPalpites() {
  const passados = palpitesPassados(base, ler('palpites.csv'), hoje);
  return {
    modelo: passados,
    palpite: passados.map((o) => ({ y: o.y, mu: o.palpite })),
    mistura: passados.map((o) => ({ y: o.y, ...comPalpite(o, Math.exp(o.palpite), pesarPalpites(passados.filter((x) => x.data !== o.data))) }))
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r3 = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +v.toFixed(3)]));
  const linha = (nome, s) => console.log(`${nome.padEnd(34)} n ${String(s.n).padStart(4)}  erro típico ×${s.fator.toFixed(2)}  acima de ×3 ${Math.round(100 * s.grandes)}%  rmse ${s.rmse.toFixed(3)}  viés ${s.vies.toFixed(2)}  faixa de 80% cobre ${s.cobertura == null ? '—' : `${Math.round(100 * s.cobertura)}%`}`);
  const saida = { anos: [ANOS[0], ANOS.at(-1)], antes: {}, cartaz: {} };
  for (const dias of [180, 60, 7]) {
    const { modelo, simples } = antes({ dias });
    saida.antes[dias] = { modelo: r3(medir(modelo)), simples: r3(medir(simples)) };
    linha(`${dias} dias antes`, medir(modelo));
    linha('  conta simples', medir(simples));
    linha('  só continuações', medir(modelo.filter((o) => o.serie)));
    linha('  só continuações, conta simples', medir(simples.filter((o) => o.serie)));
    linha('  orçamento ≥ 100', medir(modelo.filter((o) => o.f.orcamento >= 100)));
  }
  const sem = medir(antes({ dias: 180, comOrcamento: false }).modelo);
  saida.antes.sem_orcamento_180 = r3(sem);
  linha('180 dias antes, sem orçamento', sem);
  linha('sem visitas', medir(antes({ dias: null }).modelo));
  for (const [k, l] of Object.entries(emCartaz())) { saida.cartaz[k] = r3(medir(l)); linha(`em cartaz, ${k}`, medir(l)); }
  linha('obra famosa sem orçamento, 120 d', medir(semOrcamento()));
  saida.palpites = {};
  for (const [k, l] of Object.entries(comOsPalpites())) { saida.palpites[k] = r3(medir(l)); linha(`filmes com palpite: ${k}`, medir(l)); }
  if (process.argv.includes('--gravar')) writeFileSync(new URL('../data/bilheteria/backtest.json', import.meta.url), JSON.stringify(saida, null, 1) + '\n');
  if (process.argv.includes('--porteira')) {
    const falhas = [];
    for (const d of [180, 60, 7]) {
      const { modelo: m, simples: s } = saida.antes[d];
      if (m.rmse >= s.rmse) falhas.push(`${d} dias: rmse ${m.rmse} não bate a conta simples (${s.rmse})`);
      if (m.cobertura < 0.7 || m.cobertura > 0.92) falhas.push(`${d} dias: a faixa de 80% cobre ${m.cobertura}`);
    }
    for (const [k, c] of Object.entries(saida.cartaz)) if (c.cobertura < 0.68 || c.rmse >= saida.antes[7].modelo.rmse) falhas.push(`em cartaz, ${k}: cobre ${c.cobertura}, rmse ${c.rmse}`);
    const pal = saida.palpites;
    if (pal.mistura.rmse >= pal.modelo.rmse || pal.mistura.cobertura < 0.65) falhas.push(`palpites: a mistura tem rmse ${pal.mistura.rmse} (modelo ${pal.modelo.rmse}) e cobre ${pal.mistura.cobertura}`);
    if (falhas.length) { console.error('Porteira da bilheteria não fechou:\n  ' + falhas.join('\n  ')); process.exit(1); }
    console.log('\nPorteira da bilheteria: ok');
  }
}
