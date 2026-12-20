// Backtest do Oscar: para cada cerimônia dos filmes de 2000 a 2025 e cada uma das 8 categorias,
// prevê o vencedor em quatro momentos da temporada, com o modelo ajustado nos outros anos
// (deixa-um-ano-fora: são só 26 anos por categoria).
//
// Momentos (a ordem típica do calendário):
//   dezembro    indicações do Globo de Ouro e do Critics Choice
//   janeiro     + vencedores do Globo e do Critics Choice, indicações de SAG, DGA, PGA, WGA e BAFTA
//   indicações  + a lista do Oscar
//   véspera     + vencedores de SAG, DGA, PGA, WGA e BAFTA
//
// Medidas: perda logarítmica da chance dada ao vencedor real (média por categoria e ano), acerto
// do favorito, e Brier da chance de indicação (antes da lista). Comparação: chance igual para os
// candidatos (a referência sem informação: entre os indicados depois da lista; antes dela, entre
// todo o grupo de quem tem alguma indicação, mais as surpresas) e a pontuação de Nate Silver
// (prêmio pesa o quadrado do seu acerto histórico), nos momentos em que a lista do Oscar já saiu.
// Porteira: na véspera e nas indicações, o modelo não pode perder da pontuação de Silver; em
// dezembro e janeiro, não pode perder da chance igual entre os candidatos.
//
//   node eval/oscar_backtest.mjs             tabela por momento e por categoria
//   node eval/oscar_backtest.mjs --porteira  sai com erro se a porteira não fechar
//   node eval/oscar_backtest.mjs --lambda    varre a penalidade ridge
//   node eval/oscar_backtest.mjs --gravar    grava o resumo em data/oscar/backtest.json (a aba mostra)
import { readFileSync, writeFileSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { mulberry32 } from '../engine/rng.mjs';
import { CATEGORIAS } from '../engine/oscar/dados.mjs';
import { EXTRAS_FILME, eventosDoModelo, prepararBase, ajustar, candidatos, simularCategoria, chancesVitoria, pesosSilver, chancesSilver, vagas } from '../engine/oscar/modelo.mjs';

const lerDados = (f) => lerCsv(readFileSync(new URL(`../data/oscar/${f}`, import.meta.url), 'utf8'));
const base = prepararBase(lerDados('indicacoes.csv'), lerDados('filmes.csv'));
const ANOS = Array.from({ length: 26 }, (_, i) => 2000 + i);
// Momentos, com os extras escolhidos: festivais e críticos de dezembro (NYFCC, LAFCA, NBR) já em
// dezembro; o NSFC sai no começo de janeiro; nota e bilheteria valem desde o começo.
export function momentos(extras = EXTRAS_PADRAO, regra = true) {
  const tem = (e) => extras.includes(e);
  const DEZ = ['globo:ind', 'cca:ind', ...['festival:venc', 'tiff:venc', 'nyfcc:venc', 'lafca:venc', 'nbr:venc', 'filmes:nota', 'filmes:bilheteria'].filter(tem)];
  const JAN = [...DEZ, 'globo:venc', 'cca:venc', 'sag:ind', 'dga:ind', 'pga:ind', 'wga:ind', 'bafta:ind', ...['nsfc:venc'].filter(tem)];
  const IND = [...JAN, 'oscar:ind'];
  const VESP = [...IND, 'sag:venc', 'dga:venc', 'pga:venc', 'wga:venc', 'bafta:venc'];
  const m = { dezembro: DEZ, janeiro: JAN, 'indicações': IND, 'véspera': VESP };
  return regra ? Object.fromEntries(Object.entries(m).map(([k, v]) => [k, eventosDoModelo(v)])) : m;
}
const CRIT = ['nyfcc:venc', 'lafca:venc', 'nbr:venc', 'nsfc:venc'];
const EXTRAS_PADRAO = [...CRIT, 'festival:venc', 'tiff:venc', ...EXTRAS_FILME];
const PISO = 1e-3;
const N = 4000;

export function avaliar(opcoes = {}, { categorias = CATEGORIAS, extras = EXTRAS_PADRAO, regra = true } = {}) {
  const res = {};
  const MOMENTOS = momentos(extras, regra);
  for (const m of Object.keys(MOMENTOS)) {
    const ev = MOMENTOS[m];
    const comOscar = ev.includes('oscar:ind');
    const r = { ll: 0, llGrupo: 0, llIgual: 0, llSilver: 0, acerto: 0, acertoSilver: 0, brier: 0, nBrier: 0, n: 0, porCat: {} };
    for (const cat of categorias) {
      const rc = { ll: 0, llSilver: 0, llIgual: 0, llGrupo: 0, acerto: 0, n: 0 };
      for (const ano of ANOS) {
        const anosTreino = ANOS.filter((a) => a !== ano);
        const aj = ajustar(base, cat, ano, ev, { ...opcoes, anosTreino });
        const { lista, fora, foraVenceu } = candidatos(base, cat, ano, ev);
        const k = vagas(cat, ano, base);
        let pVenc, favoritoCerto;
        if (comOscar) {
          const p = chancesVitoria(aj, lista);
          const iv = lista.findIndex((c) => c.venceu);
          pVenc = p[iv];
          favoritoCerto = p[iv] === Math.max(...p);
          const ps = chancesSilver(pesosSilver(base, cat, anosTreino), lista);
          rc.llSilver -= Math.log(Math.max(PISO, ps[iv]));
          if (ps[iv] === Math.max(...ps)) r.acertoSilver++;
        } else {
          const sim = simularCategoria(aj, lista, { k, n: N, rnd: mulberry32(ano * 31 + cat.length) });
          const iv = lista.findIndex((c) => c.venceu);
          pVenc = iv >= 0 ? sim.cands[iv].venc : sim.foraVenc / Math.max(1, fora); // surpresa: a massa dividida pelas surpresas reais
          const maxP = Math.max(...sim.cands.map((c) => c.venc));
          favoritoCerto = iv >= 0 && sim.cands[iv].venc === maxP;
          for (let i = 0; i < lista.length; i++) { r.brier += (sim.cands[i].ind - (lista[i].indicado ? 1 : 0)) ** 2; r.nBrier++; }
          void foraVenceu;
        }
        rc.ll -= Math.log(Math.max(PISO, pVenc));
        rc.llIgual -= Math.log(1 / k);
        rc.llGrupo -= Math.log(1 / (comOscar ? k : lista.length + fora)); // chance igual para todo o grupo (e as surpresas)
        if (favoritoCerto) rc.acerto++;
        rc.n++;
      }
      r.ll += rc.ll; r.llGrupo += rc.llGrupo; r.llIgual += rc.llIgual; r.llSilver += rc.llSilver; r.acerto += rc.acerto; r.n += rc.n;
      r.porCat[cat] = { ll: rc.ll / rc.n, llIgual: rc.llIgual / rc.n, llSilver: comOscar ? rc.llSilver / rc.n : null, acerto: rc.acerto / rc.n };
    }
    res[m] = { ll: r.ll / r.n, llGrupo: r.llGrupo / r.n, llIgual: r.llIgual / r.n, llSilver: comOscar ? r.llSilver / r.n : null, acerto: r.acerto / r.n, acertoSilver: comOscar ? r.acertoSilver / r.n : null, brier: r.nBrier ? r.brier / r.nBrier : null, porCat: r.porCat, n: r.n };
  }
  return res;
}

const f = (x) => (x == null ? '   —  ' : x.toFixed(3).padStart(6));
const pc = (x) => (x == null ? '  — ' : `${Math.round(100 * x)}%`.padStart(4));

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--extras')) {
    const variantes = {
      'só prêmios': [], '+ críticos': CRIT, '+ festivais': ['festival:venc'], '+ Toronto': ['tiff:venc'],
      '+ nota (Metacritic)': ['filmes:nota'], '+ bilheteria': ['filmes:bilheteria'],
      'críticos + festivais + Toronto': [...CRIT, 'festival:venc', 'tiff:venc'],
      'tudo': [...CRIT, 'festival:venc', 'tiff:venc', 'filmes:nota', 'filmes:bilheteria']
    };
    console.log('variantes sem a regra de eventosDoModelo (cada extra em todos os momentos):');
    console.log('variante                        dezembro  janeiro  indicações  véspera');
    for (const [nome, ex] of Object.entries(variantes)) {
      const r = avaliar({}, { extras: ex, regra: false });
      console.log(nome.padEnd(30) + Object.values(r).map((x) => `${x.ll.toFixed(3)} (${Math.round(100 * x.acerto)}%)`.padStart(11)).join(' '));
    }
  } else if (process.argv.includes('--lambda')) {
    for (const l of [0.1, 0.3, 1, 3]) {
      const r = avaliar({ lambdaInd: l, lambdaVenc: l });
      console.log(`lambda ${l}: ` + Object.entries(r).map(([m, x]) => `${m} ${x.ll.toFixed(3)}`).join('  '));
    }
  } else {
    const r = avaliar();
    console.log('momento       perda  igual  Silver  acerto  Silver  Brier(ind)');
    for (const [m, x] of Object.entries(r)) console.log(`${m.padEnd(12)} ${f(x.ll)} ${f(x.llGrupo)} ${f(x.llSilver)}   ${pc(x.acerto)}   ${pc(x.acertoSilver)}   ${x.brier == null ? '—' : x.brier.toFixed(3)}`);
    console.log('\npor categoria (perda; acerto do favorito):');
    for (const cat of CATEGORIAS) console.log(cat.padEnd(17) + Object.keys(r).map((m) => `${f(r[m].porCat[cat].ll)} ${pc(r[m].porCat[cat].acerto)}`).join('  '));
    if (process.argv.includes('--gravar')) {
      const r3 = (x) => (x == null ? null : +x.toFixed(3));
      const resumo = Object.fromEntries(Object.entries(r).map(([m, x]) => [m, {
        perda: r3(x.ll), perda_igual: r3(x.llGrupo), perda_silver: r3(x.llSilver), acerto: r3(x.acerto), acerto_silver: r3(x.acertoSilver), brier_indicacao: r3(x.brier),
        por_categoria: Object.fromEntries(Object.entries(x.porCat).map(([c, y]) => [c, { perda: r3(y.ll), acerto: r3(y.acerto) }]))
      }]));
      writeFileSync(new URL('../data/oscar/backtest.json', import.meta.url), JSON.stringify({ anos: [ANOS[0], ANOS.at(-1)], categorias_anos: r['véspera'].n, momentos: resumo }, null, 1) + '\n');
      console.log('\ngravado em data/oscar/backtest.json');
    }
    if (process.argv.includes('--porteira')) {
      const falhas = [];
      for (const m of ['indicações', 'véspera']) if (r[m].ll > r[m].llSilver) falhas.push(`${m}: ${r[m].ll.toFixed(3)} > Silver ${r[m].llSilver.toFixed(3)}`);
      for (const m of ['dezembro', 'janeiro']) if (r[m].ll > r[m].llGrupo) falhas.push(`${m}: ${r[m].ll.toFixed(3)} > igual ${r[m].llGrupo.toFixed(3)}`);
      if (falhas.length) { console.error('Porteira do Oscar não fechou:\n  ' + falhas.join('\n  ')); process.exit(1); }
      console.log('\nPorteira do Oscar: ok');
    }
  }
}
