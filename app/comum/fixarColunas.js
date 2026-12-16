// Fixa à esquerda, nas tabelas que rolam de lado, a coluna do nome (a célula com className
// "fixa") e as colunas antes dela (posição, #), com os títulos de cada uma. Assim nada rola
// por trás do nome e o cabeçalho acompanha. Roda sozinho sobre `raiz`: cada aba só marca a
// célula do nome com "fixa", como já fazia.

function fixar(tabela) {
  const ref = tabela.querySelector('tbody tr td.fixa, tbody tr th.fixa');
  if (!ref) return;
  const linhaRef = ref.parentElement;
  const idx = [...linhaRef.children].indexOf(ref);
  // deslocamento de cada coluna = soma das larguras das anteriores
  const esq = [];
  let soma = 0;
  for (let i = 0; i <= idx; i++) { esq.push(soma); soma += linhaRef.children[i].offsetWidth; }
  for (const tr of tabela.rows) {
    const cels = [...tr.children];
    if (cels.some((c) => c.colSpan > 1 && cels.indexOf(c) <= idx)) continue;
    cels.forEach((c, i) => {
      const fixa = i <= idx;
      c.classList.toggle('fixa-col', fixa);
      c.classList.toggle('fixa-ult', i === idx);
      if (fixa) c.style.setProperty('--esq', `${esq[i]}px`); else c.style.removeProperty('--esq');
    });
  }
}

export function fixarColunas(raiz) {
  let pedido = 0;
  const rodar = () => {
    cancelAnimationFrame(pedido);
    pedido = requestAnimationFrame(() => raiz.querySelectorAll('table').forEach(fixar));
  };
  const obs = new MutationObserver(rodar);
  obs.observe(raiz, { childList: true, subtree: true, characterData: true });
  addEventListener('resize', rodar);
  rodar();
  return () => { obs.disconnect(); removeEventListener('resize', rodar); cancelAnimationFrame(pedido); };
}
