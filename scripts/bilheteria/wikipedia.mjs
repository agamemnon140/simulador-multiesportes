// Acesso à Wikipédia em inglês para a aba Bilheteria: wikitexto de muitos artigos por vez (50 por
// pedido, com pausa) e de uma versão antiga de um artigo. O User-Agent não leva contato.
const CABECALHO = { 'User-Agent': 'simulador-multiesportes (+https://github.com/agamemnon140/simulador-multiesportes)' };
const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&maxlag=5&';
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PAUSA = 6000; // sem identificação a API aceita uns 10 pedidos por minuto

async function pedir(params) {
  for (let t = 1; t <= 6; t++) {
    const r = await fetch(API + new URLSearchParams(params), { headers: CABECALHO });
    const txt = await r.text();
    if (r.ok) {
      const j = JSON.parse(txt);
      if (!j.error) { await espera(PAUSA); return j; }
      if (j.error.code !== 'maxlag' && j.error.code !== 'ratelimited') throw new Error(`Wikipédia: ${j.error.info}`);
    } else if (r.status !== 429 && r.status < 500) throw new Error(`Wikipédia: HTTP ${r.status}`);
    await espera((+r.headers.get('retry-after') || 10 * t) * 1000);
  }
  throw new Error('Wikipédia: recusou depois de 6 tentativas');
}

// Devolve Map(título pedido → { titulo final, texto, revisado }). Artigo que não existe fica de fora.
// `resumo`: só o quadro de informações e a abertura (seção 0), que é bem mais leve.
export async function artigos(titulos, { resumo = false, aviso = () => {} } = {}) {
  const saida = new Map();
  for (let i = 0; i < titulos.length; i += 50) {
    const grupo = titulos.slice(i, i + 50);
    const final = new Map(grupo.map((t) => [t, t]));
    const texto = new Map();
    let cont = {};
    do {
      const j = await pedir({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', ...(resumo ? { rvsection: 0 } : {}), redirects: 1, titles: grupo.join('|'), ...cont });
      for (const lista of [j.query.normalized ?? [], j.query.redirects ?? []]) {
        for (const n of lista) for (const [k, v] of final) if (v === n.from) final.set(k, n.to);
      }
      for (const p of j.query.pages ?? []) {
        if (p.revisions) texto.set(p.title, { titulo: p.title, texto: p.revisions[0].slots.main.content, revisado: p.revisions[0].timestamp.slice(0, 10) });
      }
      cont = j.continue ?? null;
    } while (cont);
    for (const t of grupo) if (texto.has(final.get(t))) saida.set(t, texto.get(final.get(t)));
    aviso(Math.min(i + 50, titulos.length), titulos.length);
  }
  return saida;
}

// Map(título pedido → título final) dos que são redirecionamento. Só os nomes, sem o texto.
export async function redirecionamentos(titulos) {
  const saida = new Map();
  for (let i = 0; i < titulos.length; i += 50) {
    const grupo = titulos.slice(i, i + 50);
    const j = await pedir({ action: 'query', redirects: 1, titles: grupo.join('|') });
    const passo = new Map([...(j.query.normalized ?? []), ...(j.query.redirects ?? [])].map((n) => [n.from, n.to]));
    for (const t of grupo) {
      let x = t;
      for (let k = 0; k < 3 && passo.has(x); k++) x = passo.get(x);
      if (x !== t) saida.set(t, x);
    }
  }
  return saida;
}

// Wikitexto de um artigo como estava no fim do dia `data` (AAAA-MM-DD), ou null.
export async function versaoEm(titulo, data) {
  const j = await pedir({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', rvsection: 0, rvlimit: 1, rvdir: 'older', rvstart: `${data}T23:59:59Z`, redirects: 1, titles: titulo });
  const r = j.query.pages?.[0]?.revisions?.[0];
  return r ? { texto: r.slots.main.content, em: r.timestamp.slice(0, 10) } : null;
}
