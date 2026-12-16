// Leitura dos dados de AoE2 já ingeridos (data/aoe2/): nomes de mapas e civs normalizados.
import { DIMENSOES } from './modelo.mjs';

// "rm_arabian_desert", "rm_qs_arena", "Arabian Desert", "[[Four Lakes]]" → "arabian desert"
export function normalizarMapa(m) {
  return String(m ?? '')
    .replace(/^(rm|cm|sm|rwm|br)_(qs_)?/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Tabela de mapas (data/aoe2/mapas.csv) → { nomeNormalizado: { aberto, fechado, agua, hibrido } }
export function tabelaDeMapas(linhas) {
  const out = {};
  for (const l of linhas) {
    const pesos = {};
    let s = 0;
    for (const d of DIMENSOES) { pesos[d] = Number(l[d]) || 0; s += pesos[d]; }
    if (s > 0) for (const d of DIMENSOES) pesos[d] /= s;
    out[normalizarMapa(l.mapa)] = pesos;
  }
  return out;
}

export const pesosDoMapa = (tabela, m) => tabela[normalizarMapa(m)] ?? null;

export const normalizarCiv = (c) => String(c ?? '').trim().toLowerCase().replace(/\s+/g, '_');
