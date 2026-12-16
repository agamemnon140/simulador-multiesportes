// Ajustes visuais do aparelho: ordem e visibilidade das abas, tema, cor de destaque, fonte,
// tamanho do texto e escudos. Ficam no localStorage; nada vai para o servidor.
import { useEffect, useState } from 'react';
import { ABAS } from '../esportes.js';

const CHAVE = 'ajustes-v1';

export const ICONES = { nfl: '🏈', nba: '🏀', atp: '🎾', f1: '🏎️', 'copa-feminina': '🏆', futebol: '⚽', xadrez: '♟️' };

export const CORES = [
  ['#ff5a36', 'Laranja'], ['#2f6fdf', 'Azul'], ['#12855e', 'Verde'], ['#a347d1', 'Roxo'],
  ['#d6336c', 'Rosa'], ['#e0a100', 'Amarelo'], ['#00a3b4', 'Ciano'], ['#14202e', 'Grafite']
];

export const BARRAS = [['#0e1a2b', 'Marinho'], ['#000000', 'Preto'], ['acento', 'Cor de destaque']];

export const FONTES = {
  sistema: ['Padrão do sistema', "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"],
  arredondada: ['Arredondada', "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', -apple-system, 'Segoe UI', sans-serif"],
  serifada: ['Serifada', "ui-serif, 'New York', Georgia, 'Times New Roman', serif"],
  condensada: ['Condensada', "'Roboto Condensed', 'Arial Narrow', 'Helvetica Neue Condensed', sans-serif-condensed, sans-serif"],
  mono: ['Monoespaçada', "ui-monospace, 'SF Mono', Menlo, Consolas, 'Roboto Mono', monospace"]
};

export const TAMANHOS = [[0.9, 'Pequeno'], [1, 'Normal'], [1.12, 'Grande'], [1.25, 'Maior']];

export const PADRAO = {
  ordem: ABAS.map((a) => a.id),
  ocultas: [],
  tema: 'auto',
  acento: '#ff5a36',
  barra: '#0e1a2b',
  fonte: 'sistema',
  tamanho: 1,
  escudos: true
};

export function ler() {
  let salvo = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE)) ?? {}; } catch { /* sem localStorage */ }
  const a = { ...PADRAO, ...salvo };
  // abas novas entram no fim; abas que sumiram saem
  const ids = ABAS.map((x) => x.id);
  a.ordem = [...a.ordem.filter((id) => ids.includes(id)), ...ids.filter((id) => !a.ordem.includes(id))];
  a.ocultas = a.ocultas.filter((id) => ids.includes(id));
  if (!FONTES[a.fonte]) a.fonte = PADRAO.fonte;
  return a;
}

export function aplicar(a) {
  const r = document.documentElement;
  if (a.tema === 'auto') delete r.dataset.tema; else r.dataset.tema = a.tema;
  r.style.setProperty('--acento', a.acento);
  if (a.acento === PADRAO.acento) r.style.removeProperty('--cor-prob'); else r.style.setProperty('--cor-prob', a.acento);
  r.style.setProperty('--barra', a.barra === 'acento' ? a.acento : a.barra);
  r.style.setProperty('--fonte', FONTES[a.fonte][1]);
  r.style.setProperty('--escala', a.tamanho);
  r.classList.toggle('sem-escudos', !a.escudos);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a.barra === 'acento' ? a.acento : a.barra);
}

// Abas na ordem escolhida, sem as ocultas (nunca deixa a barra vazia).
export function abasVisiveis(a) {
  const lista = a.ordem.filter((id) => !a.ocultas.includes(id)).map((id) => ABAS.find((x) => x.id === id));
  return lista.length ? lista : ABAS.slice(0, 1);
}

const ouvintes = new Set();
let atual = typeof localStorage === 'undefined' ? PADRAO : ler();

export function salvar(novo) {
  atual = novo;
  try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch { /* modo privado */ }
  aplicar(novo);
  ouvintes.forEach((f) => f(novo));
}

export function useAjustes() {
  const [a, setA] = useState(atual);
  useEffect(() => {
    ouvintes.add(setA);
    return () => ouvintes.delete(setA);
  }, []);
  return [a, (mudanca) => salvar({ ...atual, ...(typeof mudanca === 'function' ? mudanca(atual) : mudanca) })];
}
