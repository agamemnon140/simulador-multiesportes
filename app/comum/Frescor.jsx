import { useEffect, useState } from 'react';
import { dataCurta } from './formatos.js';

// Carimbo no topo de cada aba: quando a Action conferiu os dados pela última vez e a data do
// último resultado. Vem de frescor.json, escrito a cada rodada por scripts/frescor.mjs (no
// ambiente de desenvolvimento o arquivo não existe e o carimbo some).
let pedido = null;
const carregar = () =>
  (pedido ??= fetch('./frescor.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));

const hora = (iso) => {
  const d = new Date(iso);
  return `${dataCurta(d.toLocaleDateString('en-CA'))} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

export default function Frescor({ aba }) {
  const [f, setF] = useState(null);
  useEffect(() => {
    carregar().then(setF);
  }, []);
  const e = f?.esportes?.[aba];
  if (!f || !e) return null;
  const problema = e.coleta === 'falhou' ? 'a última coleta falhou' : e.parado ? 'sem resultado novo há mais tempo que o normal' : null;
  return (
    <p className={`frescor ${problema ? 'frescor-alerta' : ''}`}>
      Dados conferidos em {hora(f.gerado_em)}
      {e.ultimo_resultado ? ` · último resultado em ${dataCurta(e.ultimo_resultado)}` : ''}
      {problema ? ` · ${problema}` : ''}
    </p>
  );
}
