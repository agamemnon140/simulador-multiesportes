import { useMemo, useState } from 'react';
import { pct, dataCurta } from './formatos.js';

const CORES = ['#ff5a36', '#2f6fdf', '#16a374', '#a347d1', '#e0a100', '#00a3b4', '#d6336c', '#6b7a90'];

// Linhas da chance de cada um ao longo das datas de atualização. Mostra os 8 de maior chance
// hoje; os outros ficam no seletor.
export default function Evolucao({ serie, chaves, campo, titulo, rotulo }) {
  const ultimo = serie.at(-1)?.valores ?? {};
  const topo = useMemo(() => [...chaves].sort((a, b) => (ultimo[b]?.[campo] ?? 0) - (ultimo[a]?.[campo] ?? 0)).slice(0, 8), [serie]);
  const [marcados, setMarcados] = useState(topo);

  if (serie.length < 2) {
    return (
      <section className="cartao">
        <p className="nota">
          A evolução aparece a partir da segunda atualização. Cada dia com resultado novo vira um ponto do gráfico.
        </p>
      </section>
    );
  }

  const L = 640, A = 260, m = { e: 40, d: 70, c: 12, b: 26 };
  const max = Math.max(0.05, ...serie.flatMap((s) => marcados.map((k) => s.valores[k]?.[campo] ?? 0)));
  const x = (i) => m.e + (i / (serie.length - 1)) * (L - m.e - m.d);
  const y = (v) => A - m.b - (v / max) * (A - m.c - m.b);
  const marcas = [0, max / 2, max];

  return (
    <section className="cartao">
      <h2>{titulo}</h2>
      <svg viewBox={`0 0 ${L} ${A}`} className="grafico" role="img" aria-label={titulo}>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={m.e} x2={L - m.d} y1={y(v)} y2={y(v)} className="grade" />
            <text x={m.e - 6} y={y(v) + 4} textAnchor="end" className="eixo">{pct(v)}</text>
          </g>
        ))}
        <text x={m.e} y={A - 6} className="eixo">{dataCurta(serie[0].data)}</text>
        <text x={L - m.d} y={A - 6} textAnchor="end" className="eixo">{dataCurta(serie.at(-1).data)}</text>
        {marcados.map((k, i) => {
          const pts = serie.map((s, j) => `${x(j)},${y(s.valores[k]?.[campo] ?? 0)}`).join(' ');
          const yf = y(ultimo[k]?.[campo] ?? 0);
          return (
            <g key={k}>
              <polyline points={pts} fill="none" stroke={CORES[i % CORES.length]} strokeWidth="2.2" />
              <text x={L - m.d + 6} y={yf + 4} className="rotulo" fill={CORES[i % CORES.length]}>{rotulo(k)}</text>
            </g>
          );
        })}
      </svg>
      <div className="fichas">
        {[...chaves].sort().map((k) => (
          <button key={k} className={marcados.includes(k) ? 'ativo' : ''}
            onClick={() => setMarcados((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k].slice(-8)))}>
            {rotulo(k)}
          </button>
        ))}
      </div>
    </section>
  );
}
