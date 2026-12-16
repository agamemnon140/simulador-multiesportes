// Leitura do wikitexto da Liquipedia (wiki de Age of Empires): predefinições aninhadas
// ({{Nome|a=b|c}}) viram objetos, e dali saem o infobox do torneio e as séries (Match2):
// oponentes, melhor de N, data, vencedor e cada jogo com mapa, vencedor e civilizações.
//
// A leitura é tolerante: chave desconhecida é ignorada; série sem oponentes é descartada.
// Os formatos exatos foram escritos antes de ver a coleta real e são conferidos nos testes com
// amostras; quando a coleta chegar, as amostras viram páginas reais.

// ---- Predefinições -------------------------------------------------------------------------
// Devolve uma lista de nós: string ou { nome, pos: [..], par: { chave: valor } }, em que cada
// valor é também uma lista de nós (texto e predefinições misturados).
export function lerPredefinicoes(texto) {
  let i = 0;
  function lerValor(fim) {
    const nos = [];
    let buf = '';
    while (i < texto.length) {
      if (texto.startsWith('{{', i)) {
        if (buf) { nos.push(buf); buf = ''; }
        i += 2;
        nos.push(lerPredef());
        continue;
      }
      if (texto.startsWith('[[', i)) {
        const f = texto.indexOf(']]', i);
        if (f > 0) { buf += texto.slice(i, f + 2); i = f + 2; continue; }
      }
      if (texto.startsWith('<!--', i)) {
        const f = texto.indexOf('-->', i);
        i = f < 0 ? texto.length : f + 3;
        continue;
      }
      if (fim && fim.some((f) => texto.startsWith(f, i))) break;
      buf += texto[i++];
    }
    if (buf) nos.push(buf);
    return nos;
  }
  function lerPredef() {
    const nomeNos = lerValor(['|', '}}']);
    const nome = nomeNos.filter((n) => typeof n === 'string').join('').trim();
    const pos = [], par = {};
    while (i < texto.length && texto[i] === '|') {
      i++;
      const inicio = i;
      // chave = ... só se o '=' vier antes de qualquer '{{', '|' ou '}}'
      let chave = null;
      for (let k = i; k < texto.length; k++) {
        if (texto.startsWith('{{', k) || texto[k] === '|' || texto.startsWith('}}', k) || texto.startsWith('[[', k)) break;
        if (texto[k] === '=') { chave = texto.slice(i, k).trim(); i = k + 1; break; }
      }
      if (chave == null) i = inicio;
      const v = lerValor(['|', '}}']);
      if (chave != null) par[chave] = v; else pos.push(v);
    }
    if (texto.startsWith('}}', i)) i += 2;
    return { nome, pos, par };
  }
  return lerValor(null);
}

// Texto simples de um valor (lista de nós): junta as strings e ignora predefinições.
export function texto(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  return v.filter((n) => typeof n === 'string').join('').replace(/\[\[([^|\]]*\|)?([^\]]*)\]\]/g, '$2').trim();
}

// Todas as predefinições de um nome (ou que casam com um teste), em qualquer profundidade.
export function encontrar(nos, teste) {
  const out = [];
  const t = typeof teste === 'string' ? (n) => n.nome.toLowerCase() === teste.toLowerCase() : teste;
  const andar = (lista) => {
    for (const n of lista ?? []) {
      if (typeof n === 'string') continue;
      if (t(n)) out.push(n);
      for (const p of n.pos) andar(p);
      for (const v of Object.values(n.par)) andar(v);
    }
  };
  andar(nos);
  return out;
}

const pred = (v) => (Array.isArray(v) ? v.find((n) => typeof n !== 'string') : null);

// ---- Oponentes, jogos e séries ------------------------------------------------------------
// Oponente: {{1Opponent|Hera}} / {{1Opponent|p1=Hera}} / {{2Opponent|p1=A|p2=B}} /
// {{TeamOpponent|nome}} / {{Opponent|type=solo|...}}. Devolve { jogadores: [nomes], time }.
export function lerOponente(v) {
  const p = pred(v);
  if (!p) { const t = texto(v); return t ? { jogadores: [t], time: null } : null; }
  const nome = p.nome.toLowerCase();
  if (nome.includes('teamopponent')) return { jogadores: [], time: texto(p.pos[0]) || texto(p.par.template) };
  const jogadores = [];
  if (p.pos[0] && texto(p.pos[0])) jogadores.push(texto(p.pos[0]));
  for (let k = 1; k <= 8; k++) if (p.par[`p${k}`]) jogadores.push(texto(p.par[`p${k}`]));
  if (!jogadores.length && p.par.name) jogadores.push(texto(p.par.name));
  return jogadores.length ? { jogadores, time: null } : null;
}

// Civilizações de um lado: "Franks", "Franks,Mayans" (times) ou {{Civ|Franks}}.
function lerCivs(v) {
  if (!v) return [];
  const pr = Array.isArray(v) ? v.filter((n) => typeof n !== 'string') : [];
  const nomes = pr.length ? pr.map((n) => texto(n.pos[0]) || texto(n.par.civ)) : texto(v).split(',');
  return nomes.map((s) => s.trim().toLowerCase().replace(/\s+/g, '_')).filter(Boolean);
}

export function lerJogo(v) {
  const p = pred(v);
  if (!p) return null;
  const mapa = texto(p.par.map) || texto(p.pos[0]);
  const w = texto(p.par.winner);
  const civsA = lerCivs(p.par.civs1 ?? p.par.p1civ ?? p.par.civ1);
  const civsB = lerCivs(p.par.civs2 ?? p.par.p2civ ?? p.par.civ2);
  if (!mapa && !w) return null;
  return { mapa: mapa || null, vence: w === '1' ? 'a' : w === '2' ? 'b' : null, civsA, civsB };
}

// Datas como "October 3, 2024 - 14:00 {{Abbr/CEST}}" ou "2024-10-03".
export function lerData(v) {
  const t = texto(v).replace(/ - .*$/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const d = new Date(`${t} UTC`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function lerSerie(m, chave = null) {
  // Série futura da chave pode não ter oponentes ainda (vêm das séries anteriores).
  const a = lerOponente(m.par.opponent1), b = lerOponente(m.par.opponent2);
  if ((!a || !b) && !chave) return null;
  const jogos = [];
  for (let k = 1; k <= 15; k++) {
    if (!m.par[`map${k}`]) continue;
    const j = lerJogo(m.par[`map${k}`]);
    if (j) jogos.push(j);
  }
  const w = texto(m.par.winner);
  const va = jogos.filter((j) => j.vence === 'a').length, vb = jogos.filter((j) => j.vence === 'b').length;
  let vencedor = w === '1' ? 'a' : w === '2' ? 'b' : null;
  const bestof = Number(texto(m.par.bestof)) || null;
  if (!vencedor && bestof && (va > bestof / 2 || vb > bestof / 2)) vencedor = va > vb ? 'a' : 'b';
  const s1 = Number(texto(m.par.opponent1score ?? m.par.score1)), s2 = Number(texto(m.par.opponent2score ?? m.par.score2));
  return {
    chave, a, b, bestof, data: lerData(m.par.date), vencedor,
    placar: jogos.length ? [va, vb] : Number.isFinite(s1) && Number.isFinite(s2) && (s1 || s2) ? [s1, s2] : null,
    jogos, walkover: Boolean(texto(m.par.walkover))
  };
}

// Todas as séries de uma página, com a posição na chave (R1M1...) quando houver.
export function seriesDaPagina(wikitexto) {
  const nos = lerPredefinicoes(wikitexto);
  const out = [];
  const visto = new Set();
  for (const caixa of encontrar(nos, (n) => /^(bracket|matchlist|singlematch)/i.test(n.nome))) {
    const bracket = caixa.par.id ? texto(caixa.par.id) : null;
    for (const [k, v] of Object.entries(caixa.par)) {
      const m = pred(v);
      if (!m || !/^match$/i.test(m.nome)) continue;
      visto.add(m);
      const s = lerSerie(m, k);
      if (s) out.push({ ...s, caixa: caixa.nome, bracket, titulo: texto(caixa.par.title) || null });
    }
  }
  // Match solto, fora de caixa
  for (const m of encontrar(nos, (n) => /^match$/i.test(n.nome))) {
    if (visto.has(m)) continue;
    const s = lerSerie(m);
    if (s) out.push({ ...s, caixa: null, bracket: null });
  }
  return out;
}

// Infobox do torneio: nome, tier, datas, prêmio, jogo, modo (1v1, 2v2...).
export function infoboxDaPagina(wikitexto) {
  const nos = lerPredefinicoes(wikitexto);
  const ib = encontrar(nos, (n) => /^infobox (league|tournament)/i.test(n.nome))[0];
  if (!ib) return null;
  const g = (k) => texto(ib.par[k]) || null;
  return {
    nome: g('name'), serie: g('series'), tier: g('liquipediatier'), tipoTier: g('liquipediatiertype'),
    jogo: g('game'), modo: g('mode'), inicio: lerData(ib.par.sdate ?? ib.par.date), fim: lerData(ib.par.edate ?? ib.par.date),
    premio: Number((g('prizepoolusd') ?? g('prizepool') ?? '').replace(/[^\d.]/g, '')) || null,
    mapas: encontrar(ib.par.maps ?? [], () => true).map((n) => n.nome)
  };
}

// Tabela de prêmios: {{Slot|place=1|usdprize=...}} ou {{prize pool slot|place=1|usdprize=...}}
export function premiosDaPagina(wikitexto) {
  const nos = lerPredefinicoes(wikitexto);
  const out = {};
  for (const s of encontrar(nos, (n) => /^(slot|prize pool slot)$/i.test(n.nome))) {
    const lugar = texto(s.par.place);
    const v = Number(texto(s.par.usdprize ?? s.par.usd ?? s.par.localprize).replace(/[^\d.]/g, ''));
    if (lugar && Number.isFinite(v)) out[lugar] = v;
  }
  return out;
}

// Ligações de uma chave de eliminação simples pela posição (RxMy): o vencedor de R{x}M{y}
// vai para R{x+1}M{ceil(y/2)}. Devolve { [chave]: { proxima, lado } }.
export function ligarChaveSimples(chaves) {
  const out = {};
  const rx = /^R(\d+)M(\d+)$/;
  const existentes = new Set(chaves);
  for (const k of chaves) {
    const m = rx.exec(k);
    if (!m) continue;
    const r = Number(m[1]), y = Number(m[2]);
    const prox = `R${r + 1}M${Math.ceil(y / 2)}`;
    if (existentes.has(prox)) out[k] = { proxima: prox, lado: y % 2 ? 'a' : 'b' };
  }
  return out;
}
