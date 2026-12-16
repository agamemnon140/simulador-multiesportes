// Replay dos GPs disputados, em ordem: atualiza as notas e devolve o estado final.
// `antes(estado, ev)` é chamado antes de cada GP (o backtest usa para prever).
import { novoEstado, processarEvento, PADRAO } from './modelo.mjs';

export function replay(eventos, pistas, p = PADRAO, { antes, registrarDesde = Infinity } = {}) {
  const estado = novoEstado(p, pistas);
  for (const ev of eventos) {
    if (!ev.corrida && !ev.quali) continue;
    if (antes) antes(estado, ev);
    processarEvento(estado, ev, ev.temporada >= registrarDesde);
  }
  return estado;
}

// Vetor de cada pista padronizado (média 0, desvio 1 em cada dimensão).
export function prepararPistas(linhas) {
  const dims = ['aceleracao', 'lentas', 'rapidas', 'rua'];
  const cols = dims.map((k) => linhas.map((l) => +l[k]));
  const mu = cols.map((c) => c.reduce((s, x) => s + x, 0) / c.length);
  const dp = cols.map((c, k) => Math.sqrt(c.reduce((s, x) => s + (x - mu[k]) ** 2, 0) / c.length) || 1);
  return Object.fromEntries(linhas.map((l) => [l.circuito, dims.map((k, j) => (+l[k] - mu[j]) / dp[j])]));
}
