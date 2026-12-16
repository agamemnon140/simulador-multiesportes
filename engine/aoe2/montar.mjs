// Da coleta da Liquipedia (texto cru das páginas) ao Elo de torneio e aos torneios simuláveis.
//
// paginas: { paginas: { titulo: { revid, quando, texto } }, categorias: {...} }
// Torneio = página com infobox (jogo AoE2, tier 1 = S ou 2 = A); as subpáginas (grupos,
// playoffs) pertencem ao ancestral mais próximo com infobox.
import { infoboxDaPagina, seriesDaPagina, premiosDaPagina, ligarChaveSimples } from './liquipedia.mjs';
import { replay, forca as forcaElo } from './elo.mjs';
import { simularTorneio } from './torneio.mjs';
import { chancePartida } from './modelo.mjs';
import { normalizarMapa } from './dados.mjs';

const ehAoe2 = (ib) => !ib.jogo || /aoe2|aoe ?ii|age of empires ii|de$/i.test(ib.jogo);

export function lerColeta(paginas) {
  const titulos = Object.keys(paginas.paginas ?? {}).sort();
  const infos = {};
  for (const t of titulos) {
    const ib = infoboxDaPagina(paginas.paginas[t].texto);
    if (ib) infos[t] = ib;
  }
  const dono = (t) => {
    const partes = t.split('/');
    for (let k = partes.length; k > 0; k--) { const p = partes.slice(0, k).join('/'); if (infos[p]) return p; }
    return null;
  };
  const torneios = {};
  for (const t of titulos) {
    const d = dono(t);
    if (!d) continue;
    const ib = infos[d];
    if (!ehAoe2(ib) || !['1', '2'].includes(String(ib.tier))) continue;
    const tor = (torneios[d] ??= { id: d, ...ib, premios: {}, series: [] });
    const texto = paginas.paginas[t].texto;
    Object.assign(tor.premios, premiosDaPagina(texto));
    for (const s of seriesDaPagina(texto)) tor.series.push({ ...s, pagina: t, id: `${t}#${s.bracket ?? ''}#${s.chave ?? tor.series.length}` });
  }
  return Object.values(torneios);
}

// Jogos para o Elo: cada jogo de cada série terminada, na ordem das datas.
export function jogosParaElo(torneios) {
  const out = [];
  for (const t of torneios) {
    for (const s of t.series) {
      if (s.walkover) continue;
      const a = s.a?.jogadores ?? [], b = s.b?.jogadores ?? [];
      if (!a.length || !b.length) continue;
      const data = s.data ?? t.inicio ?? t.fim;
      if (!data) continue;
      for (const j of s.jogos) {
        if (!j.vence) continue;
        out.push({ data, a, b, y: j.vence === 'a' ? 1 : 0, mapa: normalizarMapa(j.mapa), civA: j.civsA?.[0], civB: j.civsB?.[0], serie: s.id, torneio: t.id, tier: t.tier });
      }
    }
  }
  return out.sort((x, y) => x.data.localeCompare(y.data));
}

// Torneio em andamento ou futuro com chave de eliminação simples montável.
function chaveSimulavel(t, perfilDe, hoje) {
  if (t.fim && t.fim < hoje && t.series.every((s) => s.vencedor)) return null;
  const porBracket = {};
  for (const s of t.series) if (s.bracket && /^R\d+M\d+$/.test(s.chave ?? '')) (porBracket[s.bracket] ??= []).push(s);
  const brackets = Object.values(porBracket).sort((a, b) => b.length - a.length);
  if (!brackets.length) return null;
  const lista = brackets[0];
  const lig = ligarChaveSimples(lista.map((s) => s.chave));
  const idDa = Object.fromEntries(lista.map((s) => [s.chave, s.id]));
  const fonte = {};
  for (const [k, { proxima, lado }] of Object.entries(lig)) (fonte[proxima] ??= {})[lado] = { vencedor: idDa[k] };
  const jogadores = {};
  const series = [];
  const rodadas = Math.max(...lista.map((s) => Number(/^R(\d+)/.exec(s.chave)[1])));
  for (const s of lista) {
    const r = Number(/^R(\d+)/.exec(s.chave)[1]);
    const lado = (op, l) => {
      if (fonte[s.chave]?.[l]) return fonte[s.chave][l];
      const nome = op?.jogadores?.[0];
      if (!nome) return null;
      jogadores[nome] ??= perfilDe(nome);
      return { jogador: nome };
    };
    const a = lado(s.a, 'a'), b = lado(s.b, 'b');
    if (!a || !b) return null; // primeira rodada incompleta: ainda não dá para simular
    const fase = r === rodadas ? 'Final' : r === rodadas - 1 ? 'Semifinal' : r === rodadas - 2 ? 'Quartas' : `Rodada ${r}`;
    series.push({
      id: s.id, chave: s.chave, fase, ordem: r, a, b, bestof: s.bestof ?? 5, regra: 'perdedor', semRepetir: true,
      pool: null, jogos: s.jogos.map((j) => ({ mapa: normalizarMapa(j.mapa), civA: j.civsA?.[0], civB: j.civsB?.[0], vence: j.vence })),
      vencedor: s.vencedor, placar: s.placar, colocacaoPerdedor: r === rodadas ? '2' : `${2 ** (rodadas - r) + 1}-${2 ** (rodadas - r + 1)}`
    });
  }
  return { jogadores, series, rodadas };
}

export function montarTorneios(coleta, { jogadores = [], mapas = {}, civs = {}, n = 4000, hoje = null } = {}) {
  const torneios = lerColeta(coleta);
  const jogos = jogosParaElo(torneios);
  const ladderDe = Object.fromEntries(jogadores.map((j) => [j.id.toLowerCase(), j]));
  const ladder = {};
  for (const j of jogos) for (const id of [...j.a, ...j.b]) if (ladderDe[id.toLowerCase()]) ladder[id] = ladderDe[id.toLowerCase()].rating;
  const { estado, previsoes } = replay(jogos, { mapas: Object.fromEntries(Object.entries(mapas)), ladderEm: () => ladder });
  const dia = hoje ?? jogos.at(-1)?.data ?? '2026-12-16';

  const elo = [...estado.um.entries()]
    .map(([id, j]) => ({ id, elo: Math.round(j.elo), forca: Math.round(forcaElo(estado, id, { ladder: ladder[id] ?? null })), jogos: j.jogos, ultima: j.ultima, mapas: Object.fromEntries(Object.entries(j.mapas).map(([k, v]) => [k, Math.round(v)])) }))
    .filter((j) => j.jogos >= 10)
    .sort((a, b) => b.forca - a.forca);

  const perfilDe = (nome) => {
    const lad = ladderDe[nome.toLowerCase()];
    return {
      id: nome, nome,
      forca: forcaElo(estado, nome, { ladder: lad?.rating ?? null }),
      mapas: lad?.mapas ?? {}, afinidade: lad?.afinidade ?? {}, prefs: lad?.prefs ?? {}
    };
  };
  const ctx = { mapas, civs };
  const ativos = [];
  for (const t of torneios.filter((x) => String(x.tier) === '1')) {
    const chave = chaveSimulavel(t, perfilDe, dia);
    if (!chave) continue;
    const sim = simularTorneio({ jogadores: chave.jogadores, series: chave.series, premios: t.premios }, ctx, { n });
    const series = chave.series.map((s) => {
      const A = s.a.jogador ? chave.jogadores[s.a.jogador] : null, B = s.b.jogador ? chave.jogadores[s.b.jogador] : null;
      return { ...s, chanceJogo: A && B && !s.vencedor ? chancePartida(A, B) : null };
    });
    ativos.push({ id: t.id, nome: t.nome ?? t.id, tier: 'S', inicio: t.inicio, fim: t.fim, premio: t.premio, modo: t.modo, premios: t.premios, jogadores: sim.jogadores, series, torneio: { jogadores: chave.jogadores, series: chave.series, premios: t.premios } });
  }
  return {
    torneios: ativos,
    elo,
    eloPrevisoes: previsoes.length,
    historicoTorneios: torneios.filter((t) => String(t.tier) === '1').map((t) => ({ id: t.id, nome: t.nome, inicio: t.inicio, fim: t.fim, premio: t.premio, series: t.series.length }))
  };
}
