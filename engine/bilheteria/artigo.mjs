// Lê do wikitexto do artigo de um filme o que o modelo de bilheteria usa: estreia nos EUA,
// orçamento, bilheteria mundial, estúdio, gênero, obra de origem e os filmes anteriores da série.

// Tira as notas de rodapé {{efn|…}}, que podem ter outros modelos dentro.
function semNotas(t) {
  for (;;) {
    const i = t.search(/\{\{\s*efn\b/i);
    if (i < 0) return t;
    let n = 0, j = i;
    for (; j < t.length; j++) {
      const par = t.slice(j, j + 2);
      if (par === '{{') { n++; j++; } else if (par === '}}') { n--; j++; if (!n) break; }
    }
    t = t.slice(0, i) + t.slice(j + 1);
  }
}

const limpar = (t) => semNotas(t)
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<ref[^>]*\/>/gi, '')
  .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
  .replace(/&nbsp;|\{\{\s*nbsp\s*\}\}/gi, ' ')
  .replace(/&ndash;|\{\{\s*(?:en ?dash|ndash|snd)\s*\}\}/gi, '–');

const numero = (s) => parseFloat(s.replace(/,/g, ''));

// Valor em US$ milhões. Faixa ("$150–200 million") vira a média. Só dólar.
export function lerValor(s) {
  const t = (s ?? '')
    .replace(/\{\{\s*USD?\$?\s*(?:\|\s*|\}\}\s*)/gi, '$')
    .replace(/\{\{\s*(?:increase|decrease|steady|gain|loss)\s*\}\}/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  const m = t.match(/(?:US)?\$\s*([\d.,]*\d)\s*(million|billion)?\s*(?:(?:[-–—]|to)\s*(?:US)?\$?\s*([\d.,]*\d)\s*)?(million|billion)?/i);
  if (!m) return null;
  const uni = (u) => (/^b/i.test(u ?? '') ? 1000 : /^m/i.test(u ?? '') ? 1 : null);
  const u2 = uni(m[4]), u1 = uni(m[2]) ?? u2;
  const a = numero(m[1]) * (u1 ?? 1e-6);
  let v = a;
  if (m[3]) {
    const b = numero(m[3]) * (u2 ?? u1 ?? 1e-6);
    if (b >= a && b < a * 4) v = (a + b) / 2;
  }
  return v > 0 && v < 5000 ? +v.toFixed(3) : null;
}

// O quadro de informações do filme, campo a campo (contando chaves e colchetes aninhados).
export function quadro(texto) {
  const ini = texto.search(/\{\{\s*Infobox film\b/i);
  if (ini < 0) return { campos: {}, fim: 0 };
  let nivel = 0, i = ini, partes = [], atual = '';
  for (; i < texto.length; i++) {
    const par = texto.slice(i, i + 2);
    if (par === '{{' || par === '[[') { nivel++; atual += par; i++; continue; }
    if (par === '}}' || par === ']]') {
      nivel--; i++;
      if (nivel === 0) break;
      atual += par; continue;
    }
    if (texto[i] === '|' && nivel === 1) { partes.push(atual); atual = ''; continue; }
    atual += texto[i];
  }
  partes.push(atual);
  const campos = {};
  for (const p of partes.slice(1)) {
    const k = p.indexOf('=');
    if (k > 0) campos[p.slice(0, k).trim().toLowerCase()] = p.slice(k + 1).trim();
  }
  return { campos, fim: i + 1 };
}

const semLinks = (s) => (s ?? '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/<br\s*\/?>/gi, ', ')
  .replace(/\{\{\s*(?:ubl|unbulleted list|plainlist|plain list|hlist|flatlist)\s*\|?/gi, '')
  .replace(/<[^>]+>/g, '')
  .replace(/\}\}|\{\{/g, '')
  .replace(/'''?/g, '')
  .replace(/\s*[|*\n]\s*/g, ', ')
  .replace(/^[,\s]+|[,\s]+$/g, '').replace(/(, )+/g, ', ');

const MES = Object.fromEntries('january february march april may june july august september october november december'.split(' ').map((m, i) => [m, i + 1]));
const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Estreia comercial: a data dos EUA no {{Film date}}; sem ela, a última listada (as anteriores
// costumam ser festival e pré-estreia).
export function lerEstreia(s) {
  const t = s ?? '';
  const m = t.match(/\{\{\s*film date\s*\|([\s\S]*?)\}\}/i);
  const datas = [];
  if (m) {
    const p = m[1].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').split('|').map((x) => x.trim()).filter((x) => !/^(?:df|TBA|ref\d*|\w+)\s*=/i.test(x));
    for (let i = 0; i < p.length;) {
      if (!/^\d{4}$/.test(p[i])) { i++; continue; }
      const [a, me, d] = [p[i], p[i + 1], p[i + 2]];
      if (/^\d{1,2}$/.test(me ?? '') && /^\d{1,2}$/.test(d ?? '')) {
        const lugar = p[i + 3] && !/^\d{4}$/.test(p[i + 3]) ? p[i + 3] : '';
        datas.push({ data: iso(a, +me, +d), lugar });
        i += 3 + (p[i + 3] === '' || lugar ? 1 : 0);
      } else i++;
    }
  } else {
    for (const x of t.matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})/gi)) datas.push({ data: iso(x[3], MES[x[1].toLowerCase()], +x[2]), lugar: t.slice(x.index, x.index + 60) });
  }
  if (!datas.length) return null;
  return (datas.find((x) => /United States|North America|\bU\.?S\.?A?\b/i.test(x.lugar)) ?? datas.at(-1)).data;
}

// Artigos da obra de origem (jogo, livro, brinquedo) no campo based_on: {{Based on|obra|autor}}, em que só o
// primeiro parâmetro é a obra; sem o modelo, os links em itálico.
// Estúdio de animação que faz o filme, para os que têm público próprio.
const CASAS = [['pixar', /Pixar/i], ['disney', /Walt Disney Animation|Walt Disney Feature Animation/i], ['illumination', /Illumination/i], ['dreamworks', /DreamWorks Animation/i]];
export const lerCasa = (s) => CASAS.find(([, re]) => re.test(s ?? ''))?.[0] ?? '';

const NAO_E_OBRA = /^(?:(?:File|Category|:).*|(?:Marvel|DC|Image|Dark Horse) Comics|DC Entertainment|(?:The )?Walt Disney.*)$/i;
export function lerOrigem(s) {
  const t = s ?? '';
  const links = (x, re) => [...x.matchAll(re)].map((m) => m[1].trim()).filter((l) => !NAO_E_OBRA.test(l));
  const TODOS = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  const saida = [];
  for (const m of t.matchAll(/\{\{\s*based ?on\s*\|/gi)) {
    let nivel = 0, i = m.index + m[0].length;
    const ini = i;
    for (; i < t.length; i++) {
      const par = t.slice(i, i + 2);
      if (par === '{{' || par === '[[') { nivel++; i++; } else if (par === '}}' || par === ']]') { if (!nivel) break; nivel--; i++; } else if (t[i] === '|' && !nivel) break;
    }
    const obra = t.slice(ini, i);
    const italico = links(obra, new RegExp(`''+\\s*${TODOS.source}`, 'g'));
    saida.push(...(italico.length ? italico : links(obra, TODOS)));
  }
  if (!/\{\{\s*based ?on\s*\|/i.test(t)) saida.push(...links(t, new RegExp(`''+\\s*${TODOS.source}`, 'g')));
  return [...new Set(saida)].slice(0, 4);
}

const GENEROS = {
  animacao: /animated/i,
  heroi: /superhero|Marvel Cinematic|DC Extended|DC Universe|based on (?:Marvel|DC) Comics/i,
  terror: /horror|slasher/i,
  comedia: /comed/i,
  acao: /action|adventure|science[- ]fiction|fantasy|space opera|dystopian|epic\b|western|war film|spy|monster|disaster/i,
  drama: /drama|biographical|romance|historical/i,
  documentario: /documentar|concert film/i
};

export const nomeDe = (titulo) => titulo.replace(/\s*\([^)]*\bfilm\b[^)]*\)$/i, '');

const SERIE = /sequel|follow[- ]?up|installment|instalment|prequel|spin-?off|remake|reboot|reimagin|adaptation of (?:the )?[^.]*animated|based on (?:the )?[^.]*\bfilm\b|\bfilm in the\b|franchise|film series|successor/i;

export function lerFilme(titulo, wikitexto) {
  const t = limpar(wikitexto ?? '');
  const { campos, fim } = quadro(t);
  if (!fim) return null;
  const corpo = t.slice(fim);
  const lead = corpo.slice(0, Math.max(0, corpo.search(/\n==[^=]/)) || 4000);
  // O título sai antes: um ponto nele ("The Super Mario Bros. Movie") cortaria a primeira frase.
  const primeira = lead.trim().replace(/^'''''[\s\S]*?'''''|^''+[\s\S]*?'''+/, '').slice(0, 700);
  if (/^[^.]{0,200}\bis (?:a|the) [^.]{0,40}re-?release\b/i.test(lead.trim())) return null; // relançamento não é filme novo
  const generos = Object.entries(GENEROS).filter(([, re]) => re.test(primeira.split(/\. /)[0])).map(([g]) => g);
  // Filmes citados no resumo em frase que fala de continuação, série ou refilmagem.
  const anteriores = [];
  // O ponto dentro de um link ("The Super Mario Bros. Movie") não termina a frase.
  const frases = lead.replace(/\[\[[^\]]*\]\]/g, (l) => l.replace(/\./g, '\u0001')).split(/(?<=[a-z\])'"])\.\s|\n\n/).map((x) => x.replace(/\u0001/g, '.'));
  for (const frase of frases) {
    if (!SERIE.test(frase)) continue;
    // Em itálico, ou o nome do artigo diz que é filme ("[[Moana (2016 film)|animação de 2016]]").
    for (const m of frase.matchAll(/(''+\s*)?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
      const x = m[2].trim();
      if (!m[1] && !/\bfilm\)$/.test(x)) continue;
      if (x !== titulo && !anteriores.includes(x)) anteriores.push(x);
    }
  }
  const refilmagem = /remake|live-action (?:adaptation|reimagin|version)|reimagining/i.test(lead.slice(0, 1200)) ? 1 : 0;
  return {
    pagina: titulo,
    nome: nomeDe(titulo),
    estreia: lerEstreia(campos.released),
    distribuidora: semLinks(campos.distributor).slice(0, 120),
    orcamento: lerValor(campos.budget),
    bilheteria: lerValor(campos.gross),
    generos,
    refilmagem,
    anteriores,
    casa: lerCasa(campos.production_companies ?? campos['production companies'] ?? campos.studio ?? campos.production_company),
    origem: lerOrigem(campos.based_on ?? campos['based on']).filter((x) => x !== titulo)
  };
}
