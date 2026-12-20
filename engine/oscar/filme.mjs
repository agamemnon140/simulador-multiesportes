// Lê do wikitexto do artigo de um filme a bilheteria mundial (quadro de informações) e as notas do
// Rotten Tomatoes e do Metacritic citadas no texto. Devolve campos vazios quando não acha.

const semRefs = (t) => t
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<ref[^>]*\/>/gi, '')
  .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
  .replace(/&nbsp;|\{\{\s*nbsp\s*\}\}/gi, ' ');

// "$213.2 million", "US$1.2 billion", "$59,300,000", "{{US$|371.6 million}}". Só dólar.
export function lerDinheiro(s) {
  const t = (s ?? '').replace(/\{\{\s*US\$\s*\|\s*/gi, '$').replace(/\{\{\s*(?:increase|decrease|steady)\s*\}\}/gi, '');
  const m = t.match(/(?:US)?\$\s*([\d.,]+)\s*(?:[-–]\s*[\d.,]+\s*)?(million|billion|mil\b|bn\b)?/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const u = (m[2] ?? '').toLowerCase();
  const mi = u.startsWith('b') ? n * 1000 : u.startsWith('m') ? n : n / 1e6;
  return mi > 0 && mi < 5000 ? +mi.toFixed(2) : null;
}

export function extrairDadosFilme(wikitexto) {
  const t = semRefs(wikitexto ?? '');
  const g = t.match(/^\s*\|\s*gross\s*=\s*([^\n]+)/im);
  const bilheteria = g ? lerDinheiro(g[1]) : null;
  const perto = (rotulo, re) => {
    for (const m of t.matchAll(new RegExp(rotulo, 'g'))) {
      const trecho = t.slice(m.index, m.index + 450);
      const x = trecho.match(re);
      if (x) return +x[1];
    }
    return null;
  };
  const rt = perto('Rotten Tomatoes', /(\d{1,3})\s*%/);
  const mc = perto('Metacritic', /(\d{1,3})\s*(?:out of|\/)\s*100/);
  return {
    bilheteria_mi: bilheteria ?? '',
    rt: rt != null && rt <= 100 ? rt : '',
    mc: mc != null && mc <= 100 ? mc : ''
  };
}
