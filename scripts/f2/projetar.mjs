// Projeção da F2: replay de 2017 até a última rodada (com a F3 dando a nota de quem estreia),
// Monte Carlo da temporada (corrente ou, na pausa de fim de ano, a seguinte) e o que a tela
// precisa, inclusive o estado do modelo para o "e se" no navegador.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { prepararRodadas } from '../../engine/f2/dados.mjs';
import { PADRAO, replay, notasF3, notasF3AteData, virarTemporada, equipeDe, pilotoDe, chanceAbandono } from '../../engine/f2/modelo.mjs';
import { simularTemporada } from '../../engine/f2/temporada.mjs';

const arq = (f) => new URL(`../../data/f2/${f}`, import.meta.url);
const ler = (f) => readFileSync(arq(f), 'utf8');

const NOMES_EQUIPE = {
  art: 'ART Grand Prix', campos: 'Campos', dams: 'DAMS', hitech: 'Hitech', invicta: 'Invicta', ln4: 'LN4 Fusion', mp: 'MP Motorsport',
  prema: 'Prema', rodin: 'Rodin', trident: 'Trident', var: 'Van Amersfoort', aix: 'AIX Racing'
};
const CORES_EQUIPE = {
  art: '#64748b', campos: '#eab308', dams: '#2563eb', hitech: '#a1a1aa', invicta: '#16a34a', ln4: '#c026d3', mp: '#f97316',
  prema: '#dc2626', rodin: '#06b6d4', trident: '#1e40af', var: '#ec4899', aix: '#7c3aed'
};
// Nome da rodada (a F2 chama cada uma pela cidade).
const CIDADES = {
  Sakhir: 'Sakhir', Jeddah: 'Jeddah', Melbourne: 'Melbourne', Montreal: 'Montreal', Monaco: 'Mônaco', Silverstone: 'Silverstone',
  Spielberg: 'Spielberg', Monza: 'Monza', Madrid: 'Madri', Baku: 'Baku', Istanbul: 'Istambul', 'Mexico City': 'Cidade do México',
  Lusail: 'Lusail', 'Abu Dhabi': 'Abu Dhabi', 'Yas Island': 'Abu Dhabi', Budapest: 'Budapeste', 'Spa-Francorchamps': 'Spa',
  Barcelona: 'Barcelona', 'Miami Gardens, Florida': 'Miami'
};
const BANDEIRAS = { BH: '🇧🇭', SA: '🇸🇦', AU: '🇦🇺', CA: '🇨🇦', MC: '🇲🇨', GB: '🇬🇧', AT: '🇦🇹', IT: '🇮🇹', ES: '🇪🇸', AZ: '🇦🇿', TR: '🇹🇷', MX: '🇲🇽', QA: '🇶🇦', AE: '🇦🇪', HU: '🇭🇺', BE: '🇧🇪', US: '🇺🇸' };

const codigo = (nome) => {
  const s = nome.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').split(' ').filter((x) => !/^(van|de|da|jr\.?)$/i.test(x)).at(-1) ?? nome;
  return s.slice(0, 3).toUpperCase();
};
const r4 = (x) => +x.toFixed(4);

function carregar() {
  const rodadas = prepararRodadas(ler('sessoes.csv'));
  const rodadasF3 = existsSync(arq('f3_sessoes.csv')) ? prepararRodadas(ler('f3_sessoes.csv')) : [];
  const calendario = lerCsv(ler('calendario.csv'));
  return { rodadas, rodadasF3, calendario };
}

// Datas para a evolução retroativa: a véspera de cada rodada já disputada da temporada projetada.
export function datasDeCorte() {
  const { rodadas, calendario } = carregar();
  const t = temporadaProjetada(rodadas, calendario);
  return rodadas.filter((r) => r.temporada === t).map((r) => r.data);
}

function temporadaProjetada(rodadas, calendario) {
  const ultima = rodadas.at(-1);
  const total = calendario.filter((c) => +c.temporada === ultima.temporada).length;
  const feitas = rodadas.filter((r) => r.temporada === ultima.temporada).length;
  return total && feitas < total ? ultima.temporada : ultima.temporada + 1;
}

// `ate` (AAAA-MM-DD): trata como não disputada toda rodada dessa data em diante.
export function projetar({ n = 10000, ate = null } = {}) {
  const { rodadas: todas, rodadasF3, calendario } = carregar();
  const rodadas = ate ? todas.filter((r) => r.data < ate) : todas;
  const temporada = temporadaProjetada(todas, calendario);
  const cal = calendario.filter((c) => +c.temporada === temporada);
  if (!cal.length) throw new Error(`F2: sem calendário de ${temporada} em data/f2/calendario.csv`);

  // F3 de cada ano: a nota de quem sai da F3 vale para a estreia na F2 do ano seguinte
  const estado = replay(rodadas, PADRAO, { f3: notasF3AteData(rodadasF3, PADRAO) });
  virarTemporada(estado, temporada);
  estado.f3 = notasF3(rodadasF3, PADRAO, cal[0].data_quali || cal[0].data);

  const ultima = rodadas.at(-1);
  const porId = Object.fromEntries(rodadas.map((r) => [r.id, r]));
  const idDe = (c) => `${temporada}-${String(c.rodada).padStart(2, '0')}`;
  const daTemporada = cal.map((c) => ({ id: idDe(c), rodada: +c.rodada, sprint: c.sprint !== '0', data: c.data, sessoes: porId[idDe(c)]?.sessoes ?? null }));
  const feitasT = daTemporada.filter((r) => r.sessoes);

  // Grid: o da última rodada da temporada; antes da primeira, o arquivo do grid.
  const gridArq = existsSync(arq(`grid_${temporada}.csv`)) ? lerCsv(ler(`grid_${temporada}.csv`)) : [];
  const nomes = {};
  for (const r of rodadas) for (const [d, x] of Object.entries(r.nomes)) nomes[d] = x;
  for (const g of gridArq) nomes[g.piloto] = { nome: g.nome, equipe_nome: g.equipe_nome, numero: g.numero };
  const entrantes = feitasT.length
    ? feitasT.at(-1).sessoes.filter((s) => s.tipo !== 'q' && !s.cancelada).at(-1).obs.filter((o) => o.situacao !== 'DNS').map((o) => ({ piloto: o.piloto, equipe: o.equipe }))
    : gridArq.map((g) => ({ piloto: g.piloto, equipe: g.equipe }));
  if (!entrantes.length) throw new Error(`F2: sem grid de ${temporada} (data/f2/grid_${temporada}.csv)`);
  for (const e of entrantes) { pilotoDe(estado, e.piloto); equipeDe(estado, e.equipe); }

  const sim = simularTemporada(estado, daTemporada, entrantes, { n });

  // Notas para a tela: em % da volta, contra a média do grid de agora (menor é melhor).
  const equipesIds = [...new Set(entrantes.map((e) => e.equipe))];
  const mediaEq = (k) => equipesIds.reduce((s, t) => s + (k === 'q' ? equipeDe(estado, t).q : equipeDe(estado, t).q + equipeDe(estado, t).dc), 0) / equipesIds.length;
  const notaP = (d) => { const x = pilotoDe(estado, d); return x.q + x.dc / 2; };
  const mediaP = entrantes.reduce((s, e) => s + notaP(e.piloto), 0) / entrantes.length;
  const equipeDoPiloto = Object.fromEntries(entrantes.map((e) => [e.piloto, e.equipe]));

  const pilotos = sim.pilotos.map((p) => {
    const x = pilotoDe(estado, p.piloto);
    const nome = nomes[p.piloto]?.nome ?? p.piloto;
    const comp = entrantes.find((e) => e.piloto !== p.piloto && e.equipe === equipeDoPiloto[p.piloto]);
    return {
      ...p, equipe: equipeDoPiloto[p.piloto], nome, codigo: p.piloto.startsWith('a_definir') ? '???' : codigo(nome), numero: nomes[p.piloto]?.numero ?? '',
      nota: r4(notaP(p.piloto) - mediaP), nota_q: r4(x.q), nota_c: r4(x.q + x.dc),
      contra_companheiro: comp ? r4(notaP(p.piloto) - notaP(comp.piloto)) : null,
      abandono: r4(chanceAbandono(estado, p.piloto, p.equipe)), sessoes: x.sessoes, corridas: x.largadas,
      estreante: x.sessoes === 0, f3: x.sessoes === 0 && estado.f3?.[p.piloto] ? r4(estado.f3[p.piloto].q) : null
    };
  }).sort((a, b) => b.pontos - a.pontos);

  const equipes = sim.equipes.map((e) => {
    const c = equipeDe(estado, e.equipe);
    return {
      ...e, nome: NOMES_EQUIPE[e.equipe] ?? e.equipe, cor: CORES_EQUIPE[e.equipe] ?? '#888',
      nota_q: r4(c.q - mediaEq('q')), nota_c: r4(c.q + c.dc - mediaEq('c')), abandono: r4(c.aband), nova: c.ultima == null
    };
  }).sort((a, b) => b.pontos - a.pontos);

  const porRodada = Object.fromEntries(sim.rodadas.map((r) => [r.id, r]));
  const lista = cal.map((c) => {
    const id = idDe(c);
    const feita = porId[id];
    const sessao = (k) => feita?.sessoes.find((s) => s.sessao === k);
    const top = (s, k) => s ? s.obs.filter((o) => o.situacao === 'finished' || s.tipo === 'q').slice(0, k).map((o) => o.piloto) : null;
    return {
      id, rodada: +c.rodada, nome: CIDADES[c.local] ?? c.local, bandeira: BANDEIRAS[c.pais] ?? '', pista: c.pista, circuito: c.circuito,
      data: c.data, data_sprint: c.data_sprint, sprint: c.sprint !== '0',
      resultado: feita ? { pole: top(sessao('quali'), 1)?.[0] ?? null, sprint: top(sessao('sprint'), 3), longa: top(sessao('longa'), 10) } : null,
      abandonos: porRodada[id] ? +porRodada[id].abandonos.toFixed(2) : null,
      pilotos: porRodada[id]?.pilotos.map((x) => ({ piloto: x.piloto, vitoria: r4(x.vitoria), podio: r4(x.podio), pontos: r4(x.pontos), pole: r4(x.pole), sprint: r4(x.sprint), pos_media: +x.pos_media.toFixed(2) })) ?? null
    };
  });

  // Classificação atual: a da temporada projetada; antes da primeira largada, a final da anterior.
  const tClass = feitasT.length ? temporada : ultima.temporada;
  const cp = {}, ce = {};
  const rodsClass = rodadas.filter((r) => r.temporada === tClass);
  for (const r of rodsClass) {
    for (const s of r.sessoes) {
      for (const o of s.obs) {
        const x = (cp[o.piloto] ??= { piloto: o.piloto, equipe: o.equipe, pontos: 0, vitorias: 0, podios: 0, poles: 0 });
        x.equipe = o.equipe; x.pontos += o.pontos;
        if (s.tipo === 'longa' && o.situacao === 'finished' && o.pos === 1) x.vitorias++;
        if (s.tipo === 'longa' && o.situacao === 'finished' && o.pos <= 3) x.podios++;
        if (s.tipo === 'q' && o.pos === 1) x.poles++;
        const y = (ce[o.equipe] ??= { equipe: o.equipe, nome: NOMES_EQUIPE[o.equipe] ?? o.equipe, cor: CORES_EQUIPE[o.equipe] ?? '#888', pontos: 0, vitorias: 0 });
        y.pontos += o.pontos;
        if (s.tipo === 'longa' && o.situacao === 'finished' && o.pos === 1) y.vitorias++;
      }
    }
  }
  const ordemClass = (a, b) => b.pontos - a.pontos || b.vitorias - a.vitorias;
  const classificacao = {
    temporada: tClass, rodadas: rodsClass.length,
    pilotos: Object.values(cp).map((x) => ({ ...x, nome: nomes[x.piloto]?.nome ?? x.piloto, codigo: codigo(nomes[x.piloto]?.nome ?? x.piloto) })).sort(ordemClass),
    equipes: Object.values(ce).sort(ordemClass)
  };

  const proxima = lista.find((r) => !r.resultado);
  const estadoEnxuto = {
    p: estado.p, temporada,
    equipe: Object.fromEntries(equipesIds.map((t) => [t, equipeDe(estado, t)])),
    piloto: Object.fromEntries(entrantes.map((e) => [e.piloto, pilotoDe(estado, e.piloto)]))
  };

  return {
    esporte: 'f2', temporada, atualizado: ultima.data, n: sim.n,
    ultima_rodada: { id: ultima.id, nome: CIDADES[ultima.gp] ?? ultima.gp, data: ultima.data },
    pilotos, equipes, rodadas: lista, classificacao,
    estado: estadoEnxuto, entrantes,
    rodadas_temporada: daTemporada,
    previsoes: proxima?.pilotos ? proxima.pilotos.map((x) => ({ jogo: `${proxima.id}:${x.piloto}`, data_jogo: proxima.data, vitoria: x.vitoria, podio: x.podio, pole: x.pole, sprint: x.sprint })) : [],
    evolucao: {
      ...Object.fromEntries(pilotos.map((p) => [p.piloto, { titulo: r4(p.titulo), top3: r4(p.top3), pontos: +p.pontos.toFixed(1) }])),
      ...Object.fromEntries(equipes.map((e) => [`eq_${e.equipe}`, { titulo: r4(e.titulo), pontos: +e.pontos.toFixed(1) }]))
    }
  };
}
