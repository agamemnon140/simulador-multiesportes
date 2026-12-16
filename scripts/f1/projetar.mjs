// Projeção da F1: replay de 2014 até o último GP, Monte Carlo da temporada (corrente ou, na
// pausa de fim de ano, a seguinte) e o que a tela precisa, inclusive o estado do modelo para
// o "e se" no navegador.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararEventos } from '../../engine/f1/dados.mjs';
import { replay, prepararPistas } from '../../engine/f1/replay.mjs';
import { virarTemporada, carroDe, pilotoDe, efeitoPista, linhagem, DIMENSOES } from '../../engine/f1/modelo.mjs';
import { simularTemporada } from '../../engine/f1/temporada.mjs';
import { paradaLentaPorEquipe } from '../../engine/f1/pistas_voltas.mjs';

const arq = (f) => new URL(`../../data/f1/${f}`, import.meta.url);
const ler = (f) => readFileSync(arq(f), 'utf8');

const NOMES_EQUIPE = {
  mercedes: 'Mercedes', ferrari: 'Ferrari', red_bull: 'Red Bull', mclaren: 'McLaren', rb: 'Racing Bulls',
  alpine: 'Alpine', haas: 'Haas', audi: 'Audi', williams: 'Williams', aston_martin: 'Aston Martin', cadillac: 'Cadillac'
};
const CORES_EQUIPE = {
  mercedes: '#27f4d2', ferrari: '#e8002d', red_bull: '#3671c6', mclaren: '#ff8000', rb: '#6692ff',
  alpine: '#ff87bc', haas: '#b6babd', audi: '#bb0a30', williams: '#64c4ff', aston_martin: '#229971', cadillac: '#a7a9ac'
};

// `ate` (AAAA-MM-DD): trata como não disputado todo GP dessa data em diante (evolução retroativa).
export function projetar({ n = 10000, ate = null } = {}) {
  const eventos = prepararEventos({ corridas: ler('corridas.csv'), resultados: ler('resultados.csv'), quali: ler('quali.csv'), perturbacoes: existsSync(arq('perturbacoes.csv')) ? ler('perturbacoes.csv') : '' });
  if (ate) for (const e of eventos) if (e.data >= ate) { e.corrida = null; e.quali = null; e.sprint_res = null; }
  const pistasBrutas = lerCsv(ler('pistas.csv'));
  const pistas = prepararPistas(pistasBrutas);
  const estado = replay(eventos, pistas);
  const disputados = eventos.filter((e) => e.corrida);
  const ultimo = disputados.at(-1);

  // Temporada a projetar: a do último GP, ou a seguinte se aquela acabou.
  const daUltima = eventos.filter((e) => e.temporada === ultimo.temporada);
  const acabou = daUltima.every((e) => e.corrida);
  const temporada = acabou ? ultimo.temporada + 1 : ultimo.temporada;
  const calOficial = existsSync(arq(`calendario_${temporada}.csv`)) ? lerCsv(ler(`calendario_${temporada}.csv`)) : [];
  const nomePt = Object.fromEntries(calOficial.map((c) => [c.circuito, c.nome]));
  let calendario = eventos.filter((e) => e.temporada === temporada);
  if (!calendario.length) {
    calendario = calOficial.map((c) => ({ id: c.id, temporada, rodada: +c.rodada, circuito: c.circuito, data: c.data, sprint: c.sprint === '1', corrida: null }));
  }
  if (!calendario.length) throw new Error(`F1: sem calendário de ${temporada} (Jolpica ou data/f1/calendario_${temporada}.csv)`);
  virarTemporada(estado, temporada);

  // Corrida volta a volta: parâmetros medidos de cada pista e parada lenta de cada equipe.
  if (existsSync(arq('pistas_voltas.csv'))) {
    estado.pistasVoltas = Object.fromEntries(lerCsv(ler('pistas_voltas.csv')).map((l) =>
      [l.circuito, Object.fromEntries(Object.entries(l).map(([k, v]) => [k, ['circuito', 'estrategias', 'compostos'].includes(k) ? v : +v]))]));
    estado.paradaLenta = paradaLentaPorEquipe(lerCsv(ler('pitstops.csv')), lerCsv(ler('resultados.csv')).filter((r) => r.sessao === 'corrida'))(temporada);
  }

  // Grid: o do último GP da temporada; antes do primeiro, o arquivo oficial.
  const feitosT = calendario.filter((e) => e.corrida);
  const gridArq = existsSync(arq(`grid_${temporada}.csv`)) ? lerCsv(ler(`grid_${temporada}.csv`)) : [];
  const nomes = {};
  for (const ev of disputados) Object.assign(nomes, ev.nomes);
  for (const g of gridArq) nomes[g.piloto] = { nome: g.nome, codigo: g.codigo, equipe_nome: g.equipe_nome };
  const entrantes = feitosT.length
    ? feitosT.at(-1).corrida.filter((r) => r.tipo !== 'nao_largou').map((r) => ({ piloto: r.piloto, equipe: r.equipe }))
    : gridArq.map((g) => ({ piloto: g.piloto, equipe: g.equipe }));

  const sim = simularTemporada(estado, calendario, entrantes, { n });

  // Notas para a tela: carro em % da volta atrás do melhor carro; piloto contra a média.
  const equipesIds = [...new Set(entrantes.map((e) => linhagem(e.equipe)))];
  const melhorQ = Math.min(...equipesIds.map((t) => carroDe(estado, t).q));
  const melhorC = Math.min(...equipesIds.map((t) => carroDe(estado, t).q + carroDe(estado, t).dc));
  const equipeDoPiloto = Object.fromEntries(entrantes.map((e) => [e.piloto, linhagem(e.equipe)]));

  const pilotos = sim.pilotos.map((p) => {
    const pi = pilotoDe(estado, p.piloto);
    const companheiro = entrantes.find((e) => e.piloto !== p.piloto && linhagem(e.equipe) === equipeDoPiloto[p.piloto]);
    return {
      ...p, equipe: equipeDoPiloto[p.piloto], nome: nomes[p.piloto]?.nome ?? p.piloto, codigo: nomes[p.piloto]?.codigo || p.piloto.slice(0, 3).toUpperCase(),
      nota_q: +pi.q.toFixed(4), nota_c: +(pi.q + pi.dc).toFixed(4), batida: +pi.batida.toFixed(4), estreante: pi.sessoes === 0,
      contra_companheiro: companheiro ? +(pi.q + pi.dc / 2 - pilotoDe(estado, companheiro.piloto).q - pilotoDe(estado, companheiro.piloto).dc / 2).toFixed(4) : null,
      gps: pi.largadas
    };
  }).sort((a, b) => b.pontos - a.pontos);

  const equipes = sim.equipes.map((e) => {
    const c = carroDe(estado, e.equipe);
    return {
      ...e, nome: NOMES_EQUIPE[e.equipe] ?? e.equipe, cor: CORES_EQUIPE[e.equipe] ?? '#888',
      carro_q: +(c.q - melhorQ).toFixed(4), carro_c: +(c.q + c.dc - melhorC).toFixed(4), distancia: +c.dc.toFixed(4),
      pesos: c.w.map((x) => +x.toFixed(4)), quebra: +c.quebra.toFixed(4)
    };
  }).sort((a, b) => b.pontos - a.pontos);

  const brutas = Object.fromEntries(pistasBrutas.map((l) => [l.circuito, l]));
  const porGp = Object.fromEntries(sim.gps.map((g) => [g.id, g]));
  const gps = calendario.map((ev) => {
    const b = brutas[ev.circuito];
    return {
      id: ev.id, rodada: ev.rodada, data: ev.data, sprint: ev.sprint, circuito: ev.circuito,
      nome: nomePt[ev.circuito] ?? ev.nome, pista: b?.nome ?? ev.circuito,
      dimensoes: b ? Object.fromEntries(DIMENSOES.map((k) => [k, +b[k]])) : null,
      efeito: Object.fromEntries(equipesIds.map((t) => [t, +(efeitoPista(estado, t, ev.circuito)).toFixed(4)])),
      resultado: ev.corrida ? ev.corrida.slice(0, 10).map((r) => r.piloto) : null,
      corrida: porGp[ev.id] ? { safety_car: +porGp[ev.id].safety_car.toFixed(3), bandeira_vermelha: +porGp[ev.id].bandeira_vermelha.toFixed(3),
        chuva: +porGp[ev.id].chuva.toFixed(3), ultrapassagens: +porGp[ev.id].ultrapassagens.toFixed(1), abandonos: +porGp[ev.id].abandonos.toFixed(2) } : null,
      pista_voltas: estado.pistasVoltas?.[ev.circuito] ?? null,
      pilotos: porGp[ev.id]?.pilotos.map(({ piloto, vitoria, podio, pontos, pole, pos_media }) =>
        ({ piloto, vitoria: +vitoria.toFixed(4), podio: +podio.toFixed(4), pontos: +pontos.toFixed(4), pole: +pole.toFixed(4), pos_media: +pos_media.toFixed(2) })) ?? null
    };
  });

  // Classificação atual: a da temporada projetada; antes da primeira largada, a final da anterior.
  const tClass = feitosT.length ? temporada : ultimo.temporada;
  const cp = {}, ce = {};
  for (const ev of eventos.filter((e) => e.temporada === tClass && e.corrida)) {
    for (const [sessao, lista] of [['corrida', ev.corrida], ['sprint', ev.sprint_res ?? []]]) {
      for (const r of lista) {
        const t = linhagem(r.equipe);
        const x = (cp[r.piloto] ??= { piloto: r.piloto, equipe: t, pontos: 0, vitorias: 0, podios: 0, gps: 0 });
        x.equipe = t; x.pontos += r.pontos;
        if (sessao === 'corrida') {
          x.gps++;
          if (r.tipo === 'chegou' && r.posicao === 1) x.vitorias++;
          if (r.tipo === 'chegou' && r.posicao <= 3) x.podios++;
        }
        const y = (ce[t] ??= { equipe: t, nome: NOMES_EQUIPE[t] ?? r.equipe_nome ?? t, cor: CORES_EQUIPE[t] ?? '#888', pontos: 0, vitorias: 0 });
        y.pontos += r.pontos;
        if (sessao === 'corrida' && r.tipo === 'chegou' && r.posicao === 1) y.vitorias++;
      }
    }
  }
  const ordemClass = (a, b) => b.pontos - a.pontos || b.vitorias - a.vitorias;
  const classificacao = {
    temporada: tClass, gps: eventos.filter((e) => e.temporada === tClass && e.corrida).length,
    pilotos: Object.values(cp).map((x) => ({ ...x, nome: nomes[x.piloto]?.nome ?? x.piloto, codigo: nomes[x.piloto]?.codigo || x.piloto.slice(0, 3).toUpperCase() })).sort(ordemClass),
    equipes: Object.values(ce).sort(ordemClass)
  };

  const proximo = gps.find((g) => !g.resultado);
  const atualizado = ultimo.data;

  // Estado enxuto para o "e se": só as equipes, pilotos e pistas desta temporada.
  const circs = new Set(calendario.map((e) => e.circuito));
  const estadoEnxuto = {
    p: estado.p, temporada,
    carro: Object.fromEntries(equipesIds.map((t) => [t, carroDe(estado, t)])),
    piloto: Object.fromEntries(entrantes.map((e) => [e.piloto, pilotoDe(estado, e.piloto)])),
    pistas: Object.fromEntries([...circs].map((c) => [c, pistas[c] ?? [0, 0, 0, 0]])),
    pistasVoltas: estado.pistasVoltas ? Object.fromEntries([...circs].map((c) => [c, estado.pistasVoltas[c]]).filter(([, v]) => v)) : undefined,
    paradaLenta: estado.paradaLenta, caos: estado.caos
  };

  return {
    esporte: 'f1', temporada, atualizado, n: sim.n, ultimo_gp: { id: ultimo.id, nome: ultimo.nome, data: ultimo.data },
    pilotos, equipes, gps, dimensoes: DIMENSOES, classificacao,
    estado: estadoEnxuto, entrantes,
    eventos_temporada: calendario.map(({ id, circuito, sprint, corrida, sprint_res }) => ({ id, circuito, sprint, corrida: corrida ?? null, sprint_res: sprint_res ?? null })),
    previsoes: proximo ? proximo.pilotos.map((p) => ({ jogo: `${proximo.id}:${p.piloto}`, data_jogo: proximo.data, vitoria: p.vitoria, podio: p.podio, pontos: p.pontos })) : [],
    evolucao: {
      ...Object.fromEntries(pilotos.map((p) => [p.piloto, { titulo: +p.titulo.toFixed(4), top3: +p.top3.toFixed(4), pontos: +p.pontos.toFixed(1) }])),
      ...Object.fromEntries(equipes.map((e) => [`eq_${e.equipe}`, { titulo: +e.titulo.toFixed(4), pontos: +e.pontos.toFixed(1) }]))
    }
  };
}
