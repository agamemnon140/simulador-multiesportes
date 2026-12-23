// Lê as tabelas de "lista de indicados por ano" das páginas de prêmio da Wikipédia em inglês
// (wikitexto cru). Cada página de categoria (ex.: "Actor Award for Outstanding Performance by a
// Male Actor in a Leading Role") tem tabelas com um grupo de linhas por ano (a célula do ano com
// rowspan) e o vencedor destacado em amarelo (#FAEB86) ou em negrito.
// Devolve [{ ano, filme, pessoa, pagina, venceu, tabela, secao }], com `ano` = ano dos filmes (não o da cerimônia)
// e `pagina` = o artigo do filme na Wikipédia (de onde saem bilheteria e notas da crítica).

const limpar = (t) => t
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\{\{\s*sortname\s*\|([^|}]+)\|([^|}]+)(?:\|([^|}]*))?[^}]*\}\}/gi, (_, a, b, alvo) => `[[${alvo?.trim() || `${a.trim()} ${b.trim()}`}|${a.trim()} ${b.trim()}]]`)
  .replace(/<ref[^>]*\/>/gi, '')
  .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');

// Separa "atributos | conteúdo" de uma célula, sem confundir com o | de [[a|b]] ou {{a|b}}.
function separarCelula(c) {
  let prof = 0;
  for (let i = 0; i < c.length; i++) {
    const d = c.slice(i, i + 2);
    if (d === '[[' || d === '{{') { prof++; i++; continue; }
    if (d === ']]' || d === '}}') { prof--; i++; continue; }
    if (c[i] === '|' && prof === 0) {
      const attrs = c.slice(0, i);
      if (/=|^\s*$/.test(attrs) && !/\[\[|''/.test(attrs)) return { attrs, texto: c.slice(i + 1) };
      return { attrs: '', texto: c };
    }
  }
  return { attrs: '', texto: c };
}

// Quebra a linha em células por || (ou !!) fora de [[ ]] e {{ }}.
function quebrar(linha, sep) {
  const out = []; let prof = 0, ini = 0;
  for (let i = 0; i < linha.length; i++) {
    const d = linha.slice(i, i + 2);
    if (d === '[[' || d === '{{') { prof++; i++; continue; }
    if (d === ']]' || d === '}}') { prof = Math.max(0, prof - 1); i++; continue; }
    if (d === sep && prof === 0) { out.push(linha.slice(ini, i)); ini = i + 2; i++; }
  }
  out.push(linha.slice(ini));
  return out;
}

function celulasDaLinha(bloco) {
  const cels = [];
  for (const bruta of bloco.split('\n')) {
    const l = bruta.trimEnd();
    if (!l) continue;
    if (l[0] === '!' || (l[0] === '|' && !/^\|[}+-]/.test(l))) {
      const cab = l[0] === '!';
      for (const p of quebrar(l.slice(1), cab ? '!!' : '||').flatMap((x) => (cab ? quebrar(x, '||') : [x]))) {
        cels.push({ cab, ...separarCelula(p) });
      }
    } else if (cels.length) cels.at(-1).texto += '\n' + l; // continuação da célula anterior
  }
  return cels;
}

const RE_LINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
const ehMeta = (alvo) => /in film|Awards?\b|^\d{4}$|^File:|^Image:|Category:|ceremony/i.test(alvo);
const tirarParenteses = (s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim();
const textoPuro = (s) => s.replace(RE_LINK, (_, a, b) => b ?? a).replace(/\{\{[^{}]*\}\}/g, '').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').trim();

// Ano: texto de link "[[31st ... Awards|2025]]", "[[2024 in film|2024]]" ou "2024<br />".
function anoDe(texto) {
  const t = texto.replace(/<ref[\s\S]*$/i, '');
  let m = t.match(/\[\[(\d{4}) in film(?:\|[^\]]*)?\]\]/) || t.match(/\|\s*(\d{4})(?:\/\d{2,4})?\s*\]\]/) || t.match(/^\s*(?:'''|\{\{[^|}]*\|)*\s*(\d{4})(?:\/\d{2,4})?\b/);
  return m ? +m[1] : null;
}

// Filme: link em itálico (''[[X|Y]]'' ou [[X|''Y'']]); pessoa: primeiro link que não é filme nem meta.
function entidades(texto) {
  const filmes = [], pessoas = [], paginas = [];
  for (const m of texto.matchAll(RE_LINK)) {
    const [todo, alvo, rot] = m;
    // Itálico = sequência de 2 ou 5 apóstrofos colada no link (3 é só negrito).
    const antes = texto.slice(0, m.index).match(/'*$/)[0].length;
    const ital = antes === 2 || antes === 5 || /^'{2}[^'].*''$|^'{5}/.test((rot ?? '').trim());
    if (ehMeta(alvo)) continue;
    const nome = textoPuro(rot ?? tirarParenteses(alvo)) || tirarParenteses(alvo);
    if (ital) { filmes.push(nome); paginas.push(alvo.trim()); } else pessoas.push(nome);
  }
  if (!filmes.length) { // filme sem link: ''Título''
    const m = texto.match(/''([^'\[\]{}|]+)''/);
    if (m) filmes.push(m[1].trim());
  }
  return { filmes, pessoas, paginas };
}

export function lerTabelasDePremio(wikitexto) {
  const txt = limpar(wikitexto);
  const out = [];
  const tabelas = [...txt.matchAll(/\{\|[\s\S]*?\n\|\}/g)];
  for (const [iTab, achado] of tabelas.entries()) {
    const tab = achado[0];
    if (/Table key|Indicates the winner/i.test(tab.slice(0, 600))) continue;
    // Seção da página em que a tabela está: as de pré-selecionados ("Shortlisted finalists") não são indicações.
    const secaoPagina = [...txt.slice(0, achado.index).matchAll(/^==+\s*(.+?)\s*==+\s*$/gm)].at(-1)?.[1] ?? '';
    if (/shortlist|finalist/i.test(secaoPagina)) continue;
    let ano = null, secao = '';
    for (const bloco of tab.split(/\n\|-[^\n]*/).slice(1)) {
      const cels = celulasDaLinha(bloco);
      if (!cels.length) continue;
      if (cels.every((c) => c.cab && /scope="?col|^\s*$/.test(c.attrs + (c.texto.trim() ? '' : ' ')))) continue;
      const vencedor = /FAEB86|B0C4DE/i.test(bloco); // amarelo ou azul-claro: as duas cores de vencedor
      let dados = cels;
      const prim = cels[0];
      const a = anoDe(prim.texto);
      const soAno = /^\s*(?:\[\[[^\]|]*\|)?\s*\d{4}(?:\/\d{2,4})?\s*(?:\]\])?\s*(?:\(\d+\w*\)|<br\s*\/?>.*)?\s*$/s.test(textoPuro(prim.texto) === String(a) ? String(a) : prim.texto);
      // Filme em itálico que é um ano ("1917", "2046") não é a célula do ano.
      const italico = /^\s*'{2}(?!')|^\s*'{5}/.test(prim.texto);
      if (a && !italico && (prim.cab || soAno || /rowspan/i.test(prim.attrs) || /\[\[\d{4} in film|Awards?\|/.test(prim.texto))) {
        if (a !== ano) secao = '';
        ano = a; dados = cels.slice(1);
      }
      if (!ano || !dados.length) continue;
      // Subtítulo dentro do ano ("Best Sound Mixing" / "Best Sound Editing"): vale até o próximo.
      if (dados.every((c) => c.cab && /colspan/i.test(c.attrs))) { secao = textoPuro(dados[0].texto); continue; }
      const texto = dados.map((c) => c.texto).join(' || ');
      const { filmes, pessoas, paginas } = entidades(texto);
      if (!filmes.length && !pessoas.length) continue;
      const negrito = /'''/.test(dados[0].texto.replace(/^'{2}(?!')|(?<!')'{2}$/g, ''));
      out.push({ ano, filme: filmes[0] ?? '', pessoa: pessoas[0] ?? '', pagina: paginas[0] ?? '', venceu: vencedor || negrito, tabela: iTab, secao });
    }
  }
  return out;
}

// Uma página às vezes tem, além da tabela de indicados, outras que também têm ano e filme
// (recordes, prêmios especiais, filmes estrangeiros indicados). Em cada ano fica só uma tabela: das com
// vencedor naquele ano (se houver) e, entre elas, a com mais linhas (no empate, a primeira).
export function soTabelaPrincipal(lidas) {
  const grupos = new Map();
  for (const x of lidas) {
    const k = `${x.ano}|${x.tabela}`;
    const g = grupos.get(k) ?? { ano: x.ano, t: x.tabela, n: 0, venc: false };
    g.n++; g.venc ||= x.venceu;
    grupos.set(k, g);
  }
  const ficam = new Set();
  for (const gs of Map.groupBy([...grupos.values()], (g) => g.ano).values()) {
    const comVenc = gs.filter((g) => g.venc);
    const m = (comVenc.length ? comVenc : gs).reduce((a, b) => (b.n > a.n || (b.n === a.n && b.t < a.t) ? b : a));
    ficam.add(`${m.ano}|${m.t}`);
  }
  return lidas.filter((x) => ficam.has(`${x.ano}|${x.tabela}`));
}
