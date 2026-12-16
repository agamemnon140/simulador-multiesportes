// Formatos e cores comuns a todas as abas.
export function pct(p, { casas = 0 } = {}) {
  if (p == null) return '–';
  if (p >= 0.995 && p < 1) return '>99%';
  if (p > 0 && p < 0.005) return '<1%';
  return `${(p * 100).toFixed(casas)}%`;
}

// Fundo de célula de probabilidade, do transparente ao acento (como as tabelas do 538).
export function corProb(p) {
  if (p == null || p <= 0.005) return undefined;
  const a = Math.min(1, Math.sqrt(p)) * 0.85;
  // --cor-prob segue a cor de destaque escolhida em Ajustes
  return `color-mix(in srgb, var(--cor-prob) ${(a * 100).toFixed(1)}%, transparent)`;
}

export function textoProb(p) {
  return p != null && p > 0.55 ? '#fff' : undefined;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function dataCurta(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${+d} ${MESES[+m - 1]}`;
}

export const sinal = (x, casas = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(casas);
