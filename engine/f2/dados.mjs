// Lê data/f2/sessoes.csv (e f3_sessoes.csv) em rodadas prontas para o motor: cada rodada com
// as sessões na ordem em que aconteceram, os tempos já convertidos em diferença para o
// primeiro, em % da volta, e o grid de cada corrida reconstruído pela regra da época.
// Funciona no Node e no navegador (recebe o texto do CSV).
import { lerCsv } from '../csv.mjs';

// ---- identificadores --------------------------------------------------------------------

const semAcento = (s) => s.replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const slug = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// O mesmo piloto escrito de dois jeitos na fonte.
const APELIDOS = { kimi_antonelli: 'andrea_kimi_antonelli', nico_varrone: 'nicolas_varrone' };
export const idPiloto = (nome) => { const s = slug(nome); return APELIDOS[s] ?? s; };

// Linhagem das equipes: a nota segue a estrutura quando ela troca de nome ou de patrocinador.
const EQUIPES = [
  [/virtuosi|russian time|invicta/i, 'invicta'],
  [/charouz|phm|aix/i, 'aix'],
  [/carlin|rodin/i, 'rodin'],
  [/hwa/i, 'hwa'],
  [/arden/i, 'arden'],
  [/prema/i, 'prema'],
  [/campos/i, 'campos'],
  [/dams/i, 'dams'],
  [/hitech/i, 'hitech'],
  [/\bart\b/i, 'art'],
  [/mp motorsport/i, 'mp'],
  [/trident/i, 'trident'],
  [/van amersfoort/i, 'var'],
  [/ln4/i, 'ln4'],
  [/jenzer/i, 'jenzer'],
  [/rapax/i, 'rapax'],
  [/racing engineering/i, 'racing_engineering']
];
export const idEquipe = (nome) => EQUIPES.find(([re]) => re.test(nome))?.[1] ?? slug(nome);

// Cidade da rodada → id do circuito (os mesmos ids da F1, de data/f1/pistas.csv).
const CIRCUITOS = {
  sakhir: 'bahrain', bahrain: 'bahrain', '2nd sakhir': 'bahrain', jeddah: 'jeddah', melbourne: 'albert_park',
  montreal: 'villeneuve', monaco: 'monaco', 'monte carlo': 'monaco', silverstone: 'silverstone', '2nd silverstone': 'silverstone',
  spielberg: 'red_bull_ring', '2nd spielberg': 'red_bull_ring', 'red bull ring': 'red_bull_ring', monza: 'monza',
  madrid: 'madring', baku: 'baku', istanbul: 'istanbul', 'mexico city': 'rodriguez', lusail: 'losail', 'abu dhabi': 'yas_marina',
  'yas island': 'yas_marina', 'yas marina': 'yas_marina', budapest: 'hungaroring', hungaroring: 'hungaroring',
  'spa-francorchamps': 'spa', barcelona: 'catalunya', catalunya: 'catalunya', sochi: 'sochi', imola: 'imola',
  'miami gardens, florida': 'miami', 'paul ricard': 'ricard', 'le castellet': 'ricard', zandvoort: 'zandvoort', jerez: 'jerez', mugello: 'mugello', miami: 'miami'
};
export const circuitoDe = (local) => CIRCUITOS[local.toLowerCase()] ?? slug(local);

// ---- tempos -----------------------------------------------------------------------------

// "1:28.695", "56:05.248", "1:02:03.123", "1.28.695" → segundos. "+2.139", "+1:02.345" → a
// diferença em segundos (com `dif`). Outra coisa (voltas atrás, "No time") → null.
export function segundos(txt) {
  if (!txt) return null;
  let s = txt.trim().replace(/^\+/, '');
  if (/^\d+\.\d\d\.\d+$/.test(s)) s = s.replace('.', ':'); // 1.28.695
  if (/^\d+:\d\d:\d\d\d$/.test(s)) s = s.replace(/:(\d{3})$/, '.$1'); // 39:09:726
  if (!/^(\d+:)?(\d+:)?\d+(\.\d+)?$/.test(s)) return null;
  return s.split(':').reduce((acc, p) => acc * 60 + +p, 0);
}

const LIMITE_GAP = 4; // % — acima disso a volta ou a corrida não representa o ritmo

// Diferença de cada linha para a primeira, em % do tempo do primeiro (na corrida, o tempo
// total: a diferença média por volta, em % da volta).
function gaps(linhas) {
  const lider = linhas.find((l) => +l.pos === 1 && l.tempo && !l.tempo.startsWith('+'));
  const t0 = lider ? segundos(lider.tempo) : null;
  return linhas.map((l) => {
    if (!t0 || l.situacao !== 'finished' || !l.tempo) return null;
    if (l === lider) return 0;
    const v = segundos(l.tempo);
    if (v == null) return null;
    const g = (l.tempo.startsWith('+') ? v : v - t0) / t0 * 100;
    return g >= 0 && g <= LIMITE_GAP ? g : null;
  });
}

// ---- rodadas ----------------------------------------------------------------------------

// Ordem das sessões no fim de semana, pela época.
function ordemSessoes(t) {
  if (t <= 2020) return ['quali', 'longa', 'sprint'];
  if (t === 2021) return ['quali', 'sprint1', 'sprint2', 'longa'];
  return ['quali', 'sprint', 'longa', 'quali2', 'longa2'];
}

// Grid invertido: os `k` primeiros da ordem de referência largam ao contrário; o resto na ordem.
export function gridInvertido(ordem, k) {
  return [...ordem.slice(0, k).reverse(), ...ordem.slice(k)];
}

// De onde vem o grid de cada corrida, pela época: [sessão de referência, quantos invertem].
function regraGrid(t, sessao) {
  if (sessao === 'longa') return ['quali', 0];
  if (sessao === 'longa2') return ['quali2', 0];
  if (t <= 2020) return ['longa', 8];
  if (sessao === 'sprint2') return ['sprint1', 10];
  return ['quali', 10];
}

const TIPO = { quali: 'q', quali2: 'q', sprint: 'sprint', sprint1: 'sprint', sprint2: 'sprint', longa: 'longa', longa2: 'longa' };

// `texto` = CSV de sessões. Devolve as rodadas em ordem, cada uma com
//   { id, temporada, rodada, gp, data, sessoes: [{ sessao, tipo, obs }] }
// e obs = [{ piloto, equipe, pos, gap, situacao, pontos, grid }] (grid = posição de largada, 1 =
// pole; null se não há como saber).
export function prepararRodadas(texto) {
  const porRodada = new Map();
  for (const l of lerCsv(texto)) {
    const id = `${l.temporada}-${String(l.rodada).padStart(2, '0')}`;
    if (!porRodada.has(id)) porRodada.set(id, { id, temporada: +l.temporada, rodada: +l.rodada, gp: l.gp, data: l.data, circuito: circuitoDe(l.gp), brutas: {}, nomes: {} });
    const r = porRodada.get(id);
    (r.brutas[l.sessao] ??= []).push(l);
    r.nomes[l.piloto] = { nome: l.nome, equipe_nome: l.equipe_nome, numero: l.numero };
  }
  const rodadas = [...porRodada.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const r of rodadas) {
    const ordem = ordemSessoes(r.temporada).filter((s) => r.brutas[s]);
    const extra = Object.keys(r.brutas).filter((s) => !ordem.includes(s));
    r.sessoes = [];
    const chegada = {}; // sessão → pilotos na ordem de chegada
    for (const sessao of [...ordem, ...extra]) {
      const linhas = [...r.brutas[sessao]].sort((a, b) => (+a.pos || 99) - (+b.pos || 99));
      const g = gaps(linhas);
      chegada[sessao] = linhas.filter((l) => l.situacao !== 'DSQ' || sessao.startsWith('quali')).map((l) => l.piloto);
      let grid = null;
      if (TIPO[sessao] !== 'q') {
        const [ref, k] = regraGrid(r.temporada, sessao);
        if (chegada[ref]) grid = Object.fromEntries(gridInvertido(chegada[ref], k).map((p, i) => [p, i + 1]));
      }
      r.sessoes.push({
        sessao, tipo: TIPO[sessao] ?? sessao,
        // corrida cancelada: a fonte guarda só quem ganhou ponto (Melbourne 2025, os 2 da pole)
        cancelada: linhas.length < 5,
        obs: linhas.map((l, i) => ({
          piloto: l.piloto, equipe: l.equipe, pos: +l.pos || null, gap: g[i], situacao: l.situacao,
          pontos: l.pontos === '' ? 0 : +l.pontos, grid: grid?.[l.piloto] ?? null
        }))
      });
    }
    delete r.brutas;
  }
  preencherSemTempo(rodadas);
  return rodadas;
}

// Sessão publicada sem tempos (só a ordem): cada posição ganha a diferença mediana daquela
// posição nas sessões do mesmo tipo com tempo, marcada como `estimado`.
function preencherSemTempo(rodadas) {
  const porPos = {};
  const sessoes = rodadas.flatMap((r) => r.sessoes);
  const comTempo = (s) => s.obs.filter((o) => o.gap != null).length >= 6;
  for (const s of sessoes.filter(comTempo)) {
    for (const o of s.obs) if (o.gap != null && o.pos) ((porPos[s.tipo] ??= [])[o.pos] ??= []).push(o.gap);
  }
  const med = {};
  for (const [tipo, lista] of Object.entries(porPos)) med[tipo] = lista.map((xs) => (xs ? mediana(xs) : null));
  for (const s of sessoes) {
    if (comTempo(s)) continue;
    s.estimado = true;
    for (const o of s.obs) if (o.situacao === 'finished' && o.pos) o.gap = med[s.tipo]?.[o.pos] ?? null;
  }
}

function mediana(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}
