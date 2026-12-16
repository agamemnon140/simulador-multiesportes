// Toda tabela do app pode ser reordenada tocando no título de uma coluna: o primeiro toque
// ordena (número do maior para o menor, texto de A a Z), o segundo inverte, o terceiro volta à
// ordem original. Roda sozinho sobre `raiz`, como fixarColunas: a aba não precisa fazer nada.
// Colunas que a aba já ordena (th.clicavel) continuam com a aba; aqui só ganham o segundo
// toque, que inverte. Ficam de fora tabelas com data-sem-ordem e as que têm célula juntando
// colunas no corpo.

const estado = new WeakMap(); // tabela -> { col, dir }

// "93%" 93 · ">99%" 99.5 · "<1%" 0.5 · "+1,2" 1.2 · "−0,3" -0.3 · "10.687" 10687 · "53.2" 53.2 ·
// "15-9" 0.625 (aproveitamento) · "–" vazio · resto é texto
export function valor(texto) {
  const t = texto.replace(/\s+/g, ' ').trim().replace(/−/g, '-');
  if (!t || /^[–—-]$/.test(t)) return null;
  const vd = t.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
  if (vd) { const [v, d, e] = vd.slice(1).map((x) => Number(x ?? 0)); return (v + e / 2) / Math.max(1, v + d + e); }
  const m = t.match(/^([<>])?\s*([+-])?\s*(\d+(?:[.,]\d+)*)/);
  if (!m) return t.toLocaleLowerCase('pt-BR');
  let n = m[3];
  if (n.includes(',')) n = n.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
  let x = Number(n) * (m[2] === '-' ? -1 : 1);
  if (m[1] === '<') x -= 0.5; else if (m[1] === '>') x += 0.5;
  return x;
}

// índice de coluna de cada célula, contando colSpan
const colunas = (tr) => { let c = 0; return [...tr.children].map((td) => { const i = c; c += td.colSpan || 1; return i; }); };
const celula = (tr, col) => { const cs = colunas(tr); const i = cs.indexOf(col); return i < 0 ? null : tr.children[i]; };

function podeOrdenar(tabela) {
  if (!tabela.tHead || tabela.dataset.semOrdem != null) return false;
  const linhas = [...tabela.tBodies].flatMap((b) => [...b.rows]);
  return linhas.length > 2 && !linhas.some((tr) => [...tr.children].some((c) => c.colSpan > 1));
}

function aplicar(tabela) {
  const st = estado.get(tabela);
  const cab = tabela.tHead.rows[tabela.tHead.rows.length - 1];
  const cols = colunas(cab);
  [...cab.children].forEach((th, i) => {
    th.classList.add('ordenavel');
    th.classList.toggle('ord-desc', !!st && cols[i] === st.col && st.dir < 0);
    th.classList.toggle('ord-asc', !!st && cols[i] === st.col && st.dir > 0);
  });
  if (!st) return; // sem coluna escolhida, a ordem é a da aba
  for (const corpo of tabela.tBodies) {
    const linhas = [...corpo.rows];
    const orig = (tr) => +(tr.dataset.ordemOrig ?? 1e6);
    const v = new Map(linhas.map((tr) => [tr, valor(celula(tr, st.col)?.textContent ?? '')]));
    const alvo = [...linhas].sort((a, b) => {
      const x = v.get(a), y = v.get(b);
      if (x == null || y == null) return (x == null) - (y == null) || orig(a) - orig(b);
      if (typeof x !== typeof y) return typeof x === 'number' ? -1 : 1;
      const d = typeof x === 'number' ? x - y : x.localeCompare(y, 'pt-BR');
      return d * st.dir || orig(a) - orig(b);
    });
    reordenar(corpo, linhas, alvo);
  }
}

function reordenar(corpo, linhas, alvo) {
  if (alvo.some((tr, i) => tr !== linhas[i])) alvo.forEach((tr) => corpo.appendChild(tr));
}

function tocar(ev) {
  const th = ev.target.closest('thead th');
  const tabela = th?.closest('table');
  if (!tabela || !th.classList.contains('ordenavel')) return;
  const cab = tabela.tHead.rows[tabela.tHead.rows.length - 1];
  if (th.parentElement !== cab) return;
  const col = colunas(cab)[[...cab.children].indexOf(th)];
  const st = estado.get(tabela);
  const guardar = () => { for (const corpo of tabela.tBodies) [...corpo.rows].forEach((tr, i) => { tr.dataset.ordemOrig = i; }); };
  const voltar = () => {
    estado.delete(tabela);
    for (const corpo of tabela.tBodies) {
      const linhas = [...corpo.rows];
      reordenar(corpo, linhas, [...linhas].sort((a, b) => +(a.dataset.ordemOrig ?? 1e6) - +(b.dataset.ordemOrig ?? 1e6)));
      linhas.forEach((tr) => delete tr.dataset.ordemOrig);
    }
  };
  if (th.classList.contains('clicavel')) {
    // coluna que a aba ordena: outra coluna dela devolve o controle à aba; a mesma de novo inverte
    if (!th.classList.contains('ordem')) { if (st) voltar(); }
    else if (!st || st.col !== col) {
      if (st) voltar();
      guardar();
      // inverte o que a aba fez: se a coluna está crescente, passa a decrescente, e vice-versa
      const vs = [...tabela.tBodies[0].rows].map((tr) => valor(celula(tr, col)?.textContent ?? '')).filter((x) => typeof x === 'number');
      estado.set(tabela, { col, dir: vs.length > 1 && vs[0] <= vs[vs.length - 1] ? -1 : 1 });
    }
    else voltar();
    aplicar(tabela);
    return;
  }
  // a ordem da aba fica guardada na primeira vez que a tabela é mexida
  if (!st) guardar();
  const amostra = [...tabela.tBodies[0].rows].slice(0, 8).map((tr) => valor(celula(tr, col)?.textContent ?? ''));
  const primeira = amostra.some((x) => typeof x === 'number') ? -1 : 1;
  if (!st || st.col !== col) estado.set(tabela, { col, dir: primeira });
  else if (st.dir === primeira) estado.set(tabela, { col, dir: -primeira });
  else voltar(); // terceiro toque: volta à ordem da aba
  aplicar(tabela);
}

export function ordenarTabelas(raiz) {
  let pedido = 0;
  const rodar = () => {
    cancelAnimationFrame(pedido);
    pedido = requestAnimationFrame(() => raiz.querySelectorAll('table').forEach((t) => {
      if (podeOrdenar(t)) aplicar(t);
    }));
  };
  const obs = new MutationObserver(rodar);
  obs.observe(raiz, { childList: true, subtree: true, characterData: true });
  raiz.addEventListener('click', tocar);
  rodar();
  return () => { obs.disconnect(); raiz.removeEventListener('click', tocar); cancelAnimationFrame(pedido); };
}
