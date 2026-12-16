// Formatos e cores comuns a todas as abas.
export function pct(p, { casas = 0 } = {}) {
  if (p == null) return '–';
  if (p >= 0.995 && p < 1) return '>99%';
  if (p > 0 && p < 0.005) return '<1%';
  return `${(p * 100).toFixed(casas)}%`;
}

// Fundo de célula de probabilidade, do transparente ao acento (como as tabelas do 538).
// Escala de chance como no Brasileirão: de --bom-lo (quase nada) a --bom-hi (certeza), nas
// cores do esquema escolhido em Ajustes.
export function corProb(p) {
  if (p == null || p <= 0.005) return undefined;
  const f = Math.min(1, Math.sqrt(p)) * 100;
  return `color-mix(in oklab, var(--bom-hi) ${f.toFixed(1)}%, var(--bom-lo))`;
}

export function textoProb(p) {
  return p != null && p > 0.4 ? 'var(--sobre-hi)' : undefined;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function dataCurta(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${+d} ${MESES[+m - 1]}`;
}

export const sinal = (x, casas = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(casas);
