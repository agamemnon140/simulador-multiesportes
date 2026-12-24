// Projeção da aba Bilheteria: bilheteria mundial final de cada filme em cartaz e dos que vão estrear até o
// fim do ano que vem, os maiores de cada ano e o draft do The Town.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { mulberry32, normal } from '../../engine/rng.mjs';
import {
  aplicarManual, prepararBase, treinar, visitasEm, anterioresDe, soStreaming, distribuidoraDe, diasEntre, curvaDeCartaz, comParcial, visitasAjudam, palpitesPassados, pesarPalpites, comPalpite
} from '../../engine/bilheteria/modelo.mjs';
import { simularDraft, lucroEsperado } from '../../engine/bilheteria/draft.mjs';

const DIR = new URL('../../data/bilheteria/', import.meta.url);
const ler = (f) => (existsSync(new URL(f, DIR)) ? lerCsv(readFileSync(new URL(f, DIR), 'utf8')) : []);
const r1 = (x) => +x.toFixed(1), r3 = (x) => +x.toFixed(3), r4 = (x) => +x.toFixed(4);
const EM_CARTAZ = 120; // dias
const Z80 = 1.2816;
// chance de passar de `v` numa normal do logaritmo
const cauda = (mu, sd, v) => {
  if (!sd) return Math.exp(mu) >= v ? 1 : 0;
  const z = (Math.log(v) - mu) / sd, t = 1 / (1 + 0.2316419 * Math.abs(z));
  const q = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? q : 1 - q;
};

export function projetar({ n = 20000 } = {}) {
  const linhas = aplicarManual(ler('filmes.csv'), ler('manual.csv'));
  const base = prepararBase(linhas, ler('visitas.csv'), ler('origens.csv'));
  const revisado = new Map(linhas.map((r) => [r.pagina, r.revisado]));
  const semData = new Set(linhas.filter((r) => r.sem_data).map((r) => r.pagina));
  const semanas = ler('semanas.csv');
  // "Hoje" sai dos dados, para a mesma base dar sempre o mesmo arquivo.
  const hoje = [...revisado.values(), ...semanas.map((s) => s.data)].filter(Boolean).sort().at(-1);
  const ano = +hoje.slice(0, 4);
  const curva = curvaDeCartaz(ler('curva.csv'));
  const listaPalpites = ler('palpites.csv');
  const palpites = new Map(listaPalpites.map((p) => [p.pagina, p]));
  const histPalpites = pesarPalpites(palpitesPassados(base, listaPalpites, hoje));
  const draft = ler('draft.csv');
  const noDraft = new Set(draft.map((d) => d.pagina));

  // Um modelo por antecedência e por haver ou não orçamento e visitas.
  const modelos = new Map();
  const modelo = (dias, comOrcamento, alvo = 'bilheteria') => {
    const k = `${dias}|${comOrcamento}|${alvo}`;
    if (!modelos.has(k)) modelos.set(k, treinar(base, hoje, { dias, comOrcamento, alvo }));
    return modelos.get(k);
  };
  const faixaDias = (d) => (d <= 10 ? 7 : d <= 21 ? 14 : d <= 45 ? 30 : d <= 75 ? 60 : d <= 105 ? 90 : d <= 150 ? 120 : d <= 225 ? 180 : d <= 315 ? 270 : 360);

  const finais = new Map();
  const prever = (f) => {
    const falta = diasEntre(hoje, f.estreia);
    const dias = faixaDias(Math.max(1, falta));
    const vis = falta > 0 ? f.visitas?.hoje : visitasEm(f, 7);
    const comVis = vis != null && vis > 0 && visitasAjudam(dias, !!f.orcamento);
    const op = { finais, visitas: comVis ? vis : null };
    const so = modelo(comVis ? dias : null, !!f.orcamento).prever(f, op);
    const p = comPalpite(so, +palpites.get(f.pagina)?.mundial_mi, histPalpites);
    let orc = f.orcamento, sdOrc = 0;
    if (!orc) { const o = modelo(vis > 0 ? dias : null, false, 'orcamento').prever(f, { finais, visitas: vis > 0 ? vis : null }); orc = Math.exp(o.mu); sdOrc = o.sd; }
    let { mu, sd } = p, piso = 0;
    const cartaz = -falta;
    if (cartaz >= 0 && f.bilheteria) {
      piso = f.bilheteria;
      if (cartaz > EM_CARTAZ) { mu = Math.log(piso); sd = 0; }
      else ({ mu, sd } = comParcial(p, piso, curva(diasEntre(f.estreia, revisado.get(f.pagina)), f.estreia, piso)));
    }
    return { mu, sd, piso, orc, sdOrc, antes: p.mu, so: so.mu, vis: falta > 0 && vis > 0 ? vis : null };
  };

  const interessam = [...base.values()]
    .filter((f) => f.estreia >= `${ano}-01-01` && f.estreia <= `${ano + 1}-12-31` && !f.generos.has('documentario'))
    .filter((f) => noDraft.has(f.pagina) || (!soStreaming(f) && (f.bilheteria || (f.estreia > hoje && distribuidoraDe(f) !== 'outra') || f.orcamento >= 40)))
    .sort((a, b) => a.estreia.localeCompare(b.estreia)); // em ordem de estreia: a série usa a final projetada do anterior
  const filmes = [];
  for (const f of interessam) {
    const p = prever(f);
    finais.set(f.pagina, Math.exp(p.mu));
    const estado = f.estreia > hoje ? 'estreia' : diasEntre(f.estreia, hoje) <= EM_CARTAZ ? 'cartaz' : 'fim';
    const ant = anterioresDe(f, base, finais);
    const pal = palpites.get(f.pagina);
    filmes.push({
      pagina: f.pagina, nome: f.nome, estreia: f.estreia, ...(semData.has(f.pagina) ? { sem_data: 1 } : {}), estado, distribuidora: distribuidoraDe(f),
      parcial: p.piso || null, mediana: r1(Math.exp(p.mu)), baixo: r1(Math.max(p.piso, Math.exp(p.mu - Z80 * p.sd))), alto: r1(Math.exp(p.mu + Z80 * p.sd)),
      p500: r4(cauda(p.mu, p.sd, 500)), p1000: r4(cauda(p.mu, p.sd, 1000)),
      mu: r4(p.mu), sd: r4(p.sd), piso: p.piso, orc: r1(p.orc), sdOrc: r3(p.sdOrc), lucro: r1(lucroEsperado(p)),
      antes: estado === 'estreia' ? null : r1(Math.exp(p.antes)),
      anterior: ant[0] ? { nome: ant[0].nome, ano: +ant[0].estreia.slice(0, 4), bilheteria: r1(ant[0].bilheteria) } : null,
      n_serie: ant.length, refilmagem: f.refilmagem, generos: [...f.generos],
      visitas: p.vis == null ? null : Math.round(p.vis),
      palpite: pal ? { fonte: pal.fonte, data: pal.data, valor: +pal.mundial_mi, modelo: r1(Math.exp(p.so)) } : null
    });
  }

  // Maiores de cada ano: chance de ser o nº 1 e de ficar no top 10.
  for (const a of [ano, ano + 1]) {
    const doAno = filmes.filter((f) => f.estreia.startsWith(`${a}`)).sort((x, y) => y.mediana - x.mediana).slice(0, 60);
    const rnd = mulberry32(7700 + a);
    const um = new Map(), dez = new Map();
    for (let i = 0; i < n; i++) {
      const s = doAno.map((f) => [f.pagina, f.sd ? Math.max(f.piso, Math.exp(f.mu + f.sd * normal(rnd))) : f.piso]).sort((x, y) => y[1] - x[1]);
      um.set(s[0][0], (um.get(s[0][0]) ?? 0) + 1);
      for (const [p] of s.slice(0, 10)) dez.set(p, (dez.get(p) ?? 0) + 1);
    }
    for (const f of doAno) { f.numero1 = r4((um.get(f.pagina) ?? 0) / n); f.top10 = r4((dez.get(f.pagina) ?? 0) / n); }
  }

  // Percentil do interesse entre os que vão estrear.
  const comVis = filmes.filter((f) => f.estado === 'estreia' && f.visitas != null).sort((a, b) => a.visitas - b.visitas);
  comVis.forEach((f, i) => { f.interesse = r3((i + 1) / comVis.length); });

  // Draft do The Town.
  const por = new Map(filmes.map((f) => [f.pagina, f]));
  const drafts = [...new Set(draft.map((d) => d.ano))].map((a) => {
    const escolhas = draft.filter((d) => d.ano === a);
    const faltam = escolhas.filter((d) => !por.has(d.pagina));
    if (faltam.length) throw new Error(`draft ${a}: sem dados de ${faltam.map((d) => d.pagina).join(', ')}`);
    const lados = [...new Set(escolhas.map((d) => d.quem))];
    const times = Object.fromEntries(lados.map((l) => [l, escolhas.filter((d) => d.quem === l).map((d) => por.get(d.pagina))]));
    const sim = simularDraft(times, { n, rnd: mulberry32(5500 + +a) });
    return {
      ano: +a,
      escolhas: escolhas.map((d) => ({ ordem: +d.ordem, quem: d.quem, tipo: d.tipo, pagina: d.pagina })),
      lados: lados.map((l) => ({
        nome: l,
        hoje: r1(times[l].reduce((s, f) => s + (f.parcial ? f.parcial - f.orc : 0), 0)),
        media: r1(sim[l].media), p10: r1(sim[l].p10), p90: r1(sim[l].p90), vence: r4(sim[l].vence)
      }))
    };
  });

  const visiveis = filmes.filter((f) => noDraft.has(f.pagina) || f.mediana >= 20 || f.palpite);
  const backtest = existsSync(new URL('backtest.json', DIR)) ? JSON.parse(readFileSync(new URL('backtest.json', DIR), 'utf8')) : null;
  return {
    esporte: 'bilheteria', temporada: `${ano}-${ano + 1}`, atualizado: hoje, n, ano,
    filmes: visiveis, drafts, backtest, pesoPalpite: histPalpites ? r3(histPalpites.peso) : null,
    // Guarda o que interessa para medir depois: os 90 dias antes da estreia e o tempo em cartaz.
    previsoes: visiveis.filter((f) => f.estado !== 'fim' && f.mediana >= 50 && diasEntre(hoje, f.estreia) <= 90).map((f) => ({ jogo: f.pagina, data_jogo: f.estreia, mediana: f.mediana, baixo: f.baixo, alto: f.alto, parcial: f.parcial })),
    evolucao: Object.fromEntries(visiveis.filter((f) => f.estado !== 'fim' && f.mediana >= 100).map((f) => [f.pagina, { mediana: f.mediana }]))
  };
}
