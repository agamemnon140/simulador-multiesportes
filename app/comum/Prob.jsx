import { pct, corProb, textoProb } from './formatos.js';

// Célula de probabilidade com fundo proporcional.
export function CelProb({ p, casas }) {
  return (
    <td className="num prob" style={{ background: corProb(p), color: textoProb(p) }}>
      {pct(p, { casas })}
    </td>
  );
}

// Barra de duas cores para um jogo: mandante à direita, visitante à esquerda.
export function BarraJogo({ pFora }) {
  return (
    <div className="barra-jogo" aria-hidden="true">
      <span style={{ width: `${pFora * 100}%` }} />
    </div>
  );
}

export function Segmentado({ opcoes, valor, mudar }) {
  return (
    <div className="segmentado" role="tablist">
      {opcoes.map(([v, rotulo]) => (
        <button key={v} role="tab" aria-selected={v === valor} className={v === valor ? 'ativo' : ''} onClick={() => mudar(v)}>
          {rotulo}
        </button>
      ))}
    </div>
  );
}
