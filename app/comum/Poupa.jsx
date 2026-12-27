import { pct } from './formatos.js';

// Aviso na ficha do jogo: o time que deve chegar a ele com a posição já garantida costuma poupar
// titulares, e a chance do jogo já desconta isso (engine/*/travado.mjs).
//   travado: [chance do mandante, chance do visitante] de chegar travado
export default function Poupa({ travado, casa, fora, posicao }) {
  const times = [[fora, travado?.[1]], [casa, travado?.[0]]].filter(([, p]) => p >= 0.1);
  if (!times.length) return null;
  return (
    <div className="poupa">
      {times.map(([t, p]) => (
        <div key={t}><strong>{t}</strong> {p > 0.999 ? `já tem ${posicao}` : `pode chegar com ${posicao} (${pct(p)})`} e poupar titulares</div>
      ))}
    </div>
  );
}
