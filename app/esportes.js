// As abas do app, na ordem da barra. Cada esporte entra com UMA linha aqui e mora em
// app/abas/<id>/; `pronto: false` mostra a aba como "em breve".
import { lazy } from 'react';

export const ABAS = [
  { id: 'nfl', nome: 'NFL', pronto: true, Componente: lazy(() => import('./abas/nfl/NFL.jsx')) },
  { id: 'nba', nome: 'NBA', pronto: true, Componente: lazy(() => import('./abas/nba/NBA.jsx')) },
  { id: 'atp', nome: 'ATP', pronto: true, Componente: lazy(() => import('./abas/atp/ATP.jsx')) },
  { id: 'f1', nome: 'F1', pronto: true, Componente: lazy(() => import('./abas/f1/F1.jsx')) },
  { id: 'f2', nome: 'F2', pronto: true, Componente: lazy(() => import('./abas/f2/F2.jsx')) },
  { id: 'copa-feminina', nome: 'Copa Feminina', pronto: true, Componente: lazy(() => import('./abas/copa-feminina/CopaFeminina.jsx')) },
  { id: 'futebol', nome: 'Futebol europeu', pronto: true, Componente: lazy(() => import('./abas/futebol/Futebol.jsx')) },
  { id: 'xadrez', nome: 'Xadrez', pronto: true, Componente: lazy(() => import('./abas/xadrez/Xadrez.jsx')) },
  { id: 'aoe2', nome: 'AoE2', pronto: true, Componente: lazy(() => import('./abas/aoe2/AoE2.jsx')) },
  { id: 'oscar', nome: 'Oscar', pronto: true, Componente: lazy(() => import('./abas/oscar/Oscar.jsx')) },
  { id: 'bilheteria', nome: 'Bilheteria', pronto: true, Componente: lazy(() => import('./abas/bilheteria/Bilheteria.jsx')) }
];
