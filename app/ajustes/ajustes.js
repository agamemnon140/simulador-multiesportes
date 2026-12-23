// Ajustes visuais do aparelho: ordem e visibilidade das abas, tema, cor de destaque, fonte,
// tamanho do texto e escudos. Ficam no localStorage; nada vai para o servidor.
import { useEffect, useState } from 'react';
import { ABAS } from '../esportes.js';

const CHAVE = 'ajustes-v1';

// Nome curto na barra (o nome inteiro fica no título da aba e nos Ajustes), para todas as
// abas terem mais ou menos a mesma largura.
export const CURTOS = { 'copa-feminina': 'Copa', futebol: 'Futebol' };

export const ICONES = { nfl: '🏈', nba: '🏀', atp: '🎾', f1: '🏎️', f2: '🏁', 'copa-feminina': '🏆', futebol: '⚽', xadrez: '♟️', aoe2: '🏰', oscar: '🎬', bilheteria: '🍿' };

// Esquemas de cores (as variáveis de cada um estão no topo de app/estilo.css). As amostras
// são a estrutura, a marca e as pontas da escala de chance, para a tela de Ajustes.
export const ESQUEMAS = [
  ['sumula', 'Súmula', 'Preto e branco, verde nas chances (como o Brasileirão)', ['#0b0c0e', '#ffffff', '#00704a', '#e8f4ee']],
  ['gramado', 'Gramado', 'Verde de campo com linhas de cal', ['#0e4a33', '#f5f8ee', '#177245', '#e2f1e4']],
  ['canarinho', 'Canarinho', 'Azul-marinho com amarelo', ['#0f2260', '#f5c400', '#b38f00', '#fff6cc']],
  ['laranja', 'Noite e laranja', 'O visual da primeira versão', ['#0e1a2b', '#ff5a36', '#f0541c', '#fff1ea']],
  ['vinho', 'Vinho', 'Bordô com rosa', ['#5c1130', '#ffffff', '#8c1d45', '#f8e9ef']]
];

export const FONTES = {
  archivo: ['Archivo (padrão)', "'Archivo Variable', Archivo, system-ui, sans-serif"],
  sistema: ['Do aparelho', "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif"],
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
  esquema: 'sumula',
  fonte: 'archivo',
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
  if (!ESQUEMAS.some(([id]) => id === a.esquema)) a.esquema = PADRAO.esquema;
  delete a.acento; delete a.barra; // da primeira versão dos Ajustes
  return a;
}

const escuroDoAparelho = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function aplicar(a) {
  const r = document.documentElement;
  const escuro = a.tema === 'escuro' || (a.tema === 'auto' && escuroDoAparelho?.matches);
  r.dataset.tema = escuro ? 'escuro' : 'claro';
  if (a.esquema === PADRAO.esquema) delete r.dataset.esquema; else r.dataset.esquema = a.esquema;
  r.style.setProperty('--fonte', FONTES[a.fonte][1]);
  r.style.setProperty('--escala', a.tamanho);
  r.classList.toggle('sem-escudos', !a.escudos);
  const cor = getComputedStyle(r).getPropertyValue('--marinho').trim();
  if (cor) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', cor);
}

// Abas na ordem escolhida, sem as ocultas (nunca deixa a barra vazia).
export function abasVisiveis(a) {
  const lista = a.ordem.filter((id) => !a.ocultas.includes(id)).map((id) => ABAS.find((x) => x.id === id));
  return lista.length ? lista : ABAS.slice(0, 1);
}

const ouvintes = new Set();
let atual = typeof localStorage === 'undefined' ? PADRAO : ler();
// no automático, acompanha o aparelho trocando de claro para escuro
escuroDoAparelho?.addEventListener?.('change', () => aplicar(atual));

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
