import { pct } from './formatos.js';

// O que um jogo muda: para os times mais afetados, a chance de hoje na métrica que mais mexe
// para cada um (playoffs, título, rebaixamento...) e a chance em cada resultado. Vem da projeção
// publicada (engine/impacto.mjs).
//   impacto: { linhas: [{ time, metrica, hoje, se: [p por resultado] }] }
//   colunas: [[índice do resultado em `se`, rótulo]], na ordem da ficha
//   metricas: { chave: rótulo } ; ruins: métricas em que subir é pior (rebaixamento)
//   nome: time -> o que mostrar na linha
export default function Impacto({ impacto, colunas, metricas, ruins = [], nome = (t) => t }) {
  if (!impacto?.linhas?.length) return null;
  const cor = (x, hoje, ruim) => {
    if (x == null || Math.abs(x - hoje) < 0.01) return '';
    return (x > hoje) !== ruim ? 'pos' : 'neg';
  };
  return (
    <div className="impacto">
      <table>
        <thead>
          <tr>
            <th>O que muda</th>
            <th className="num">Hoje</th>
            {colunas.map(([k, r]) => <th key={k} className="num">{r}</th>)}
          </tr>
        </thead>
        <tbody>
          {impacto.linhas.map((l) => {
            const ruim = ruins.includes(l.metrica);
            return (
              <tr key={l.time}>
                <td><span className="quem">{nome(l.time)}</span> <span className="discreto">{metricas[l.metrica] ?? l.metrica}</span></td>
                <td className="num discreto">{pct(l.hoje)}</td>
                {colunas.map(([k]) => <td key={k} className={`num ${cor(l.se[k], l.hoje, ruim)}`}>{pct(l.se[k])}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
