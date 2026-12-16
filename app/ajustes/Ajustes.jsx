import { ABAS } from '../esportes.js';
import { Segmentado } from '../comum/Prob.jsx';
import { useAjustes, PADRAO, ICONES, ESQUEMAS, FONTES, TAMANHOS } from './ajustes.js';
import Escudo, { logoClube, logoNBA } from '../comum/Escudo.jsx';
import './ajustes.css';

const nomeAba = (id) => ABAS.find((a) => a.id === id)?.nome ?? id;

export default function Ajustes() {
  const [a, mudar] = useAjustes();

  const mover = (i, d) => mudar(({ ordem }) => {
    const o = [...ordem];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    return { ordem: o };
  });
  const alternar = (id) => mudar(({ ocultas, ordem }) => {
    const n = ocultas.includes(id) ? ocultas.filter((x) => x !== id) : [...ocultas, id];
    return n.length >= ordem.length ? {} : { ocultas: n };
  });

  return (
    <div className="ajustes">
      <header className="cabeca">
        <h1>Ajustes</h1>
        <p className="sub">Valem só neste aparelho e ficam salvos no navegador.</p>
      </header>

      <section className="cartao">
        <h2>Abas</h2>
        <p className="nota">A primeira aba visível é a que abre quando você entra no site.</p>
        <ol className="aj-abas">
          {a.ordem.map((id, i) => {
            const oculta = a.ocultas.includes(id);
            return (
              <li key={id} className={oculta ? 'oculta' : ''}>
                <span className="aj-icone" aria-hidden="true">{ICONES[id] ?? '•'}</span>
                <span className="aj-nome">{nomeAba(id)}{i === a.ordem.findIndex((x) => !a.ocultas.includes(x)) && <span className="selo">abre primeiro</span>}</span>
                <button aria-label={`Subir ${nomeAba(id)}`} disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
                <button aria-label={`Descer ${nomeAba(id)}`} disabled={i === a.ordem.length - 1} onClick={() => mover(i, 1)}>↓</button>
                <button className="aj-ver" aria-pressed={!oculta} onClick={() => alternar(id)}>{oculta ? 'Oculta' : 'Visível'}</button>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="cartao">
        <h2>Tema</h2>
        <Segmentado opcoes={[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']]} valor={a.tema} mudar={(tema) => mudar({ tema })} />

        <h2 style={{ marginTop: 16 }}>Esquema de cores</h2>
        <div className="aj-esquemas">
          {ESQUEMAS.map(([id, nome, desc, amostra]) => (
            <button key={id} className="aj-esquema" aria-pressed={a.esquema === id} onClick={() => mudar({ esquema: id })}>
              <span className="amostra">{amostra.map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span className="nome">{nome}<small>{desc}</small></span>
            </button>
          ))}
        </div>
      </section>

      <section className="cartao">
        <h2>Fonte</h2>
        <div className="aj-fontes">
          {Object.entries(FONTES).map(([id, [nome, familia]]) => (
            <button key={id} className={a.fonte === id ? 'ativo' : ''} style={{ fontFamily: familia }} onClick={() => mudar({ fonte: id })}>
              {nome}<span className="discreto">Bulls 62% · 1.234</span>
            </button>
          ))}
        </div>
        <p className="nota">As fontes são as do próprio aparelho; se ele não tiver a família pedida, usa a mais parecida.</p>

        <h2 style={{ marginTop: 16 }}>Tamanho do texto</h2>
        <Segmentado opcoes={TAMANHOS} valor={a.tamanho} mudar={(tamanho) => mudar({ tamanho })} />
      </section>

      <section className="cartao">
        <h2>Escudos e bandeiras</h2>
        <label className="aj-chave">
          <input type="checkbox" checked={a.escudos} onChange={(e) => mudar({ escudos: e.target.checked })} />
          Mostrar escudos, logos e bandeiras ao lado dos nomes
          <span className="aj-exemplo"><Escudo src={logoClube('83')} /><Escudo src={logoNBA('CHI')} /></span>
        </label>
      </section>

      <button className="botao" onClick={() => mudar(PADRAO)}>Voltar ao padrão</button>
    </div>
  );
}
