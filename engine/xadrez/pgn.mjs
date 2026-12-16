// Leitura dos cabeçalhos PGN das transmissões da Lichess e conversão de uma transmissão
// (torneio + partidas) no formato que engine/xadrez/torneio.mjs simula.

// Cabeçalhos de um bloco PGN: { White: '...', Result: '1-0', ... }
export function cabecalhos(texto) {
  const h = {};
  for (const m of texto.matchAll(/^\[(\w+) "((?:[^"\\]|\\.)*)"\]/gm)) h[m[1]] = m[2].replace(/\\(.)/g, '$1');
  return h;
}

// Divide um PGN com várias partidas e devolve os cabeçalhos de cada uma.
export function partidasPgn(texto) {
  return texto.split(/\n\n(?=\[Event )/).map(cabecalhos).filter((h) => h.White !== undefined);
}

export const RESULTADO = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5, '½-½': 0.5 };

// Ritmo pela regra da FIDE: tempo de 60 lances (base + 60 × incremento) de 60 min ou mais é
// clássico, acima de 10 min é rápido, até 10 min é blitz. Sem controle de tempo legível, o
// nome do evento decide; sem isso, null (a partida fica fora).
export function ritmoDoControle(tc, nome = '') {
  const min = minutosDoControle(tc ?? '');
  if (min != null) return min >= 60 ? 'classico' : min > 10 ? 'rapido' : 'blitz';
  if (/blitz/i.test(nome)) return 'blitz';
  if (/rapid|rápid|rapido/i.test(nome)) return 'rapido';
  return null;
}

export function minutosDoControle(tc) {
  const t = tc.trim();
  let m = t.match(/^(\d+)\s*\+\s*(\d+)$/);
  if (m) {
    const base = +m[1] > 120 ? +m[1] / 60 : +m[1];
    return base + +m[2];
  }
  m = t.match(/^(?:\d+\/)?(\d+)(?::\d+)*(?:\+(\d+))?$/); // 40/5400:1800+30, 5400+30 já tratado
  if (m && +m[1] >= 60) return +m[1] / 60 + (+m[2] || 0);
  m = t.match(/G\s*\/?\s*(\d+)(?:\s*[;+d]\s*(\d+))?/i);
  if (m) return +m[1] + (+m[2] || 0);
  const base = t.match(/(\d+)\s*(?:min|minutes|minutos|m\b|')/i);
  if (!base) return null;
  const inc = t.match(/(\d+)\s*(?:s\b|sec|seg|seconds|segundos|")/i);
  return +base[1] + (inc ? +inc[1] : 0);
}

export const RITMO_FIDE = { standard: 'classico', rapid: 'rapido', blitz: 'blitz' };

// Formato pela descrição da transmissão ("10-player round-robin", "11-round Swiss",
// "2-player match (14 games)"). Mata-mata e por equipes ficam de fora (null).
export function formatoDe(texto = '') {
  if (/team|equipe|knock|elimina|armageddon|960|freestyle/i.test(texto)) return null;
  if (/match/i.test(texto)) return 'match';
  if (/swiss|suíço|suizo/i.test(texto)) return 'suico';
  if (/round.?robin|todos contra todos/i.test(texto)) return 'todos';
  return null;
}

// Número da rodada pelo cabeçalho Round ("3.1" → 3) ou pelo nome da rodada ("Round 3").
export function numeroRodada(r) {
  const m = String(r ?? '').match(/(\d+)/);
  return m ? +m[1] : null;
}

// Monta o torneio a partir do JSON da transmissão (/api/broadcast/{id}) e das partidas do PGN.
// `ratings(id, ritmo)` devolve o rating FIDE atual do jogador no ritmo (ou null).
export function torneioDaTransmissao(tr, partidas, ratings = () => null) {
  const info = tr.tour.info ?? {};
  const ritmo = RITMO_FIDE[info.fideTC] ?? ritmoDoControle(info.tc, tr.tour.name);
  const formato = formatoDe(info.format);
  const jogadores = new Map();
  const jogos = [];
  const ent = (id, nome, elo) => {
    if (!jogadores.has(id)) jogadores.set(id, { id, nome, elo_pgn: elo });
    return id;
  };
  for (const h of partidas) {
    const b = ent(h.WhiteFideId || h.White, h.White, +h.WhiteElo || null);
    const p = ent(h.BlackFideId || h.Black, h.Black, +h.BlackElo || null);
    jogos.push({
      id: (h.GameURL ?? '').split('/').at(-1) || `${tr.tour.id}:${h.Round}:${b}:${p}`,
      rodada: numeroRodada(h.Round), b, p, res: RESULTADO[h.Result] ?? null
    });
  }
  const js = [...jogadores.values()].map((j) => ({
    id: j.id, nome: inverterNome(j.nome),
    rating: ratings(j.id, ritmo) ?? j.elo_pgn,
    rapido: ratings(j.id, 'rapido') ?? j.elo_pgn,
    blitz: ratings(j.id, 'blitz') ?? j.elo_pgn
  })).filter((j) => j.rating);
  const n = js.length;
  let rodadas = tr.rounds?.length ?? 0;
  const f = info.format ?? '';
  const nRod = f.match(/(\d+)\s*-?\s*rounds?/i), nJog = f.match(/(\d+)\s*-?\s*(?:player|jogador)/i), nPart = f.match(/(\d+)\s*(?:games|partidas)/i);
  if (nRod) rodadas = Math.max(rodadas, +nRod[1]);
  if (formato === 'todos') {
    const porCiclo = n % 2 ? n : n - 1;
    rodadas = Math.max(rodadas, porCiclo * (/double/i.test(f) ? 2 : 1));
    if (nJog && +nJog[1] !== n) return null; // jogadores ainda não todos emparelhados
  }
  if (formato === 'match') rodadas = nPart ? +nPart[1] : rodadas;
  return {
    id: tr.tour.id, nome: tr.tour.name, url: tr.tour.url, ritmo, formato, rodadas,
    playoff: formato !== 'suico', inicio: tr.tour.dates?.[0] ?? null, fim: tr.tour.dates?.at(-1) ?? null,
    ultima_rodada: Math.max(0, ...(tr.rounds ?? []).map((r) => r.finishedAt ?? 0)) || null,
    local: info.location ?? null, controle: info.tc ?? null, descricao: f,
    jogadores: js, jogos: jogos.filter((j) => js.some((x) => x.id === j.b) && js.some((x) => x.id === j.p))
  };
}

// "Carlsen, Magnus" → "Magnus Carlsen"
export function inverterNome(n = '') {
  const m = n.match(/^([^,]+),\s*(.+)$/);
  return m ? `${m[2]} ${m[1]}` : n;
}

// Chave para casar nomes escritos de jeitos diferentes ("Carlsen, Magnus", "Magnus Carlsen",
// "R Praggnanandhaa" × "Praggnanandhaa R"): sem acento, minúsculas, palavras em ordem alfabética.
export function chaveNome(n = '') {
  return n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ')
    .split(/\s+/).filter((p) => p.length > 1).sort().join(' ');
}

// Classificação geral do FIDE Circuit no wikitexto da página da Wikipedia ("Top 50 Standings as
// of 8 November 2026"): [{ posicao, nome, federacao, eventos, pontos }] e a data.
export function circuitoDoWikitexto(texto) {
  const MESES = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  const ini = texto.search(/Standings as of/i);
  if (ini < 0) return null;
  const cab = texto.slice(ini, ini + 80).match(/as of (\d{1,2}) (\w+) (\d{4})/i);
  const data = cab ? `${cab[3]}-${String(MESES[cab[2].toLowerCase()]).padStart(2, '0')}-${cab[1].padStart(2, '0')}` : null;
  const fim = texto.indexOf('\n|}', ini);
  const tabela = texto.slice(ini, fim > 0 ? fim : undefined);
  const linhas = [];
  for (const bloco of tabela.split(/\n\|-/).slice(1)) {
    const nome = bloco.match(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/)?.[1];
    if (!nome) continue;
    const fed = bloco.match(/\{\{[^}|]*\|[^}]*?\b([A-Z]{3})\b[^}]*\}\}/)?.[1] ?? bloco.match(/\b([A-Z]{3})\b/)?.[1] ?? '';
    const celulas = bloco.replace(/\{\{[^}]*\}\}/g, ' ').replace(/\[\[[^\]]*\]\]/g, ' ').split(/\|\||\n\|/).map((c) => c.replace(/^[\s|!]+|\s+$/g, ''));
    const nums = celulas.filter((c) => /^\d+(\.\d+)?$/.test(c));
    const pontos = [...nums].reverse().find((c) => c.includes('.'));
    if (!pontos) continue;
    const inteiros = nums.filter((c) => !c.includes('.'));
    linhas.push({ posicao: +inteiros[0] || linhas.length + 1, nome: nome.trim(), federacao: fed, eventos: +inteiros[1] || null, pontos: +pontos });
  }
  return linhas.length ? { data, linhas } : null;
}
