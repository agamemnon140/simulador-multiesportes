import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/f2/projecao.json';
import evolucao from '../../../data/f2/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import { Bandeira } from '../../comum/Escudo.jsx';
import './f2.css';

const N_E_SE = 3000;
const VOLTA = 95; // segundos: as notas em % da volta viram segundos numa volta de 1min35
const PASSO = 0.05; // % da volta por toque no ajuste de equipe

const equipePorId = Object.fromEntries(projecao.equipes.map((e) => [e.equipe, e]));
const pilotoPorId = Object.fromEntries([...projecao.classificacao.pilotos, ...projecao.pilotos].map((p) => [p.piloto, p]));
const corClass = Object.fromEntries(projecao.classificacao.equipes.map((e) => [e.equipe, e.cor]));
const cor = (t) => equipePorId[t]?.cor ?? corClass[t] ?? '#888';
const nomeEquipe = (t) => equipePorId[t]?.nome ?? projecao.classificacao.equipes.find((e) => e.equipe === t)?.nome ?? t;
const rodadaPorId = Object.fromEntries(projecao.rodadas.map((r) => [r.id, r]));
const num = (x, casas = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const seg = (pctVolta, casas = 2) => {
  const s = (pctVolta * VOLTA) / 100;
  const t = Math.abs(s).toFixed(casas).replace('.', ',');
  return s > 0.0005 ? `+${t}` : s < -0.0005 ? `−${t}` : t;
};
const codigo = (id) => pilotoPorId[id]?.codigo ?? id;
const curtoDe = (p) => (p.piloto.startsWith('a_definir') ? p.nome : p.nome.split(' ').slice(-1)[0]);

function Piloto({ id, curto }) {
  const p = pilotoPorId[id];
  if (!p) return id;
  return (
    <span className="f2-piloto">
      <span className="f2-cor" style={{ background: cor(p.equipe) }} />
      {curto ? <strong>{p.codigo}</strong> : (
        <>
          <strong className="f2-longo">{p.nome}</strong>
          <strong className="f2-curto">{curtoDe(p)}</strong>
          <span className="discreto f2-longo">{nomeEquipe(p.equipe)}</span>
        </>
      )}
      {p.estreante && <span className="f2-selo" title="Estreia na F2">novo</span>}
    </span>
  );
}

function Equipe({ id }) {
  return <span className="f2-piloto"><span className="f2-cor" style={{ background: cor(id) }} /><strong>{nomeEquipe(id)}</strong></span>;
}

function Destaques({ itens }) {
  return (
    <div className="f2-destaques">
      {itens.map(([r, v, n]) => (
        <div key={r} className="f2-destaque"><div className="r">{r}</div><div className="v">{v}</div><div className="n">{n}</div></div>
      ))}
    </div>
  );
}

export default function F2() {
  const [vista, setVista] = useState('chances');
  const [lado, setLado] = useState('pilotos');
  const [escolhas, setEscolhas] = useState({});
  const [ajustes, setAjustes] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  const nFixos = Object.keys(escolhas).length;
  const nAjustes = Object.values(ajustes).filter((v) => v !== 0).length;
  const mexeu = nFixos + nAjustes > 0;

  useEffect(() => {
    if (!mexeu) { setCenario(null); setCalculando(false); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    const t = setTimeout(() => worker.current.postMessage({
      estado: projecao.estado, rodadas: projecao.rodadas_temporada, entrantes: projecao.entrantes, escolhas, ajustes, n: N_E_SE, pedido: id
    }), 120);
    return () => clearTimeout(t);
  }, [escolhas, ajustes]);

  const dados = useMemo(() => {
    if (!cenario) return { pilotos: projecao.pilotos, equipes: projecao.equipes, rodadas: projecao.rodadas };
    const pp = Object.fromEntries(cenario.pilotos.map((p) => [p.piloto, p]));
    const pe = Object.fromEntries(cenario.equipes.map((e) => [e.equipe, e]));
    const pr = Object.fromEntries(cenario.rodadas.map((r) => [r.id, r]));
    return {
      pilotos: projecao.pilotos.map((p) => ({ ...p, ...pp[p.piloto], equipe: p.equipe })).sort((a, b) => b.pontos - a.pontos),
      equipes: projecao.equipes.map((e) => ({ ...e, ...pe[e.equipe] })).sort((a, b) => b.pontos - a.pontos),
      rodadas: projecao.rodadas.map((r) => (pr[r.id] ? { ...r, pilotos: pr[r.id].pilotos } : r))
    };
  }, [cenario]);

  const proxima = projecao.rodadas.find((r) => !r.resultado);
  const antes = projecao.rodadas.every((r) => !r.resultado);

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>F2 {projecao.temporada}</h1>
        <p className="sub">
          Equipe e piloto separados, ritmo medido em tempo de volta, sprint com grid invertido e estreantes com a nota da F3.{' '}
          {num(projecao.n)} simulações da temporada
          {antes
            ? `, antes da primeira largada (${proxima ? `${proxima.nome}, ${dataCurta(proxima.data)}` : ''}). Notas com as rodadas até ${dataCurta(projecao.ultima_rodada.data)} de ${projecao.ultima_rodada.data.slice(0, 4)}.`
            : `, com resultados até ${dataCurta(projecao.atualizado)}.`}
        </p>
      </section>

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}: {nFixos ? `${nFixos} rodada(s) com resultado fixado` : ''}
            {nFixos && nAjustes ? ', ' : ''}{nAjustes ? `${nAjustes} equipe(s) ajustada(s)` : ''}.
          </span>
          <button onClick={() => { setEscolhas({}); setAjustes({}); }}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['rodadas', 'Rodadas'], ['simular', 'Uma temporada'], ['notas', 'Pilotos e equipes'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'chances' && <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Equipes']]} valor={lado} mudar={setLado} />}
      {vista === 'chances' && lado === 'pilotos' && <Pilotos pilotos={dados.pilotos} cenario={!!cenario} />}
      {vista === 'chances' && lado === 'equipes' && <Equipes equipes={dados.equipes} cenario={!!cenario} />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'rodadas' && <Rodadas rodadas={dados.rodadas} escolhas={escolhas} setEscolhas={setEscolhas} ajustes={ajustes} />}
      {vista === 'simular' && <Simular escolhas={escolhas} ajustes={ajustes} />}
      {vista === 'notas' && <Notas ajustes={ajustes} setAjustes={setAjustes} />}
      {vista === 'evolucao' && <EvolucaoF2 />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function Pilotos({ pilotos, cenario }) {
  const [ordem, setOrdem] = useState('pontos');
  const lista = [...pilotos].sort((a, b) => b[ordem] - a[ordem] || b.pontos - a.pontos);
  const fav = [...pilotos].sort((a, b) => b.titulo - a.titulo);
  const col = (k, r) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;
  return (
    <section className="cartao">
      <Destaques itens={fav.slice(0, 3).map((p, i) => [i ? `${i + 1}º` : 'Favorito', pct(p.titulo), p.nome])} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Piloto</th>
              {col('pontos', 'Pontos')}
              {col('vitorias', 'Vitórias')}
              {col('top3', 'Top 3')}
              {col('titulo', 'Título')}
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.piloto}>
                <td className="fixa"><Piloto id={p.piloto} /></td>
                <td className="num">{num(p.pontos)}{p.pontos_atuais ? <span className="discreto"> ({p.pontos_atuais})</span> : null}</td>
                <td className="num">{num(p.vitorias, 1)}</td>
                <CelProb p={p.top3} />
                <CelProb p={p.titulo} casas={p.titulo > 0 && p.titulo < 0.1 ? 1 : 0} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        Pontos e vitórias (da corrida longa) são a média das simulações{pilotos.some((p) => p.pontos_atuais) ? '; entre parênteses, os pontos já marcados' : ''}.
        Contam a sprint, a corrida longa, a pole (2 pontos) e a volta mais rápida (1 ponto, se terminar entre os 10).
        A F2 é aberta: o grid troca quase todo a cada ano e a sprint embaralha o pelotão.
      </p>
    </section>
  );
}

function Equipes({ equipes, cenario }) {
  const fav = [...equipes].sort((a, b) => b.titulo - a.titulo);
  return (
    <section className="cartao">
      <Destaques itens={fav.slice(0, 3).map((e, i) => [i ? `${i + 1}º` : 'Favorita', pct(e.titulo), e.nome])} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="fixa">Equipe</th><th className="num">Pontos</th><th className="num">Volta única</th><th className="num">Corrida</th><th className="num">Top 3</th><th className="num">Título</th></tr>
          </thead>
          <tbody>
            {equipes.map((e) => (
              <tr key={e.equipe}>
                <td className="fixa"><Equipe id={e.equipe} /></td>
                <td className="num">{num(e.pontos)}</td>
                <td className="num">{seg(e.nota_q)}</td>
                <td className="num">{seg(e.nota_c)}</td>
                <CelProb p={e.posicoes[0] + e.posicoes[1] + e.posicoes[2]} />
                <CelProb p={e.titulo} casas={e.titulo > 0 && e.titulo < 0.1 ? 1 : 0} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário. ' : ''}
        Volta única e corrida: segundos por volta contra a média das equipes (numa volta de 1min35), sem contar os pilotos.
        O carro é o mesmo para todos; a diferença é acerto, engenharia e operação.
      </p>
    </section>
  );
}

function Classificacao() {
  const c = projecao.classificacao;
  const [qual, setQual] = useState('pilotos');
  const anterior = c.temporada !== projecao.temporada;
  return (
    <section className="cartao">
      <p className="nota">
        {anterior
          ? `A temporada de ${projecao.temporada} ainda não começou: esta é a classificação final de ${c.temporada} (${c.rodadas} rodadas). As chances de ${projecao.temporada} estão em Chances.`
          : `Depois de ${c.rodadas} rodada(s).`}
      </p>
      <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Equipes']]} valor={qual} mudar={setQual} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="num">#</th>
              <th className="fixa">{qual === 'pilotos' ? 'Piloto' : 'Equipe'}</th>
              <th className="num">Pontos</th>
              <th className="num">Vitórias</th>
              {qual === 'pilotos' && <><th className="num">Pódios</th><th className="num">Poles</th></>}
            </tr>
          </thead>
          <tbody>
            {qual === 'pilotos'
              ? c.pilotos.map((p, i) => (
                <tr key={p.piloto}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><Piloto id={p.piloto} /></td>
                  <td className="num"><strong>{p.pontos}</strong></td>
                  <td className="num">{p.vitorias}</td>
                  <td className="num">{p.podios}</td>
                  <td className="num">{p.poles}</td>
                </tr>
              ))
              : c.equipes.map((e, i) => (
                <tr key={e.equipe}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><Equipe id={e.equipe} /></td>
                  <td className="num"><strong>{e.pontos}</strong></td>
                  <td className="num">{e.vitorias}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="nota">Vitórias e pódios contam a corrida longa. Na classificação de pilotos entram todos que correram no ano.</p>
    </section>
  );
}

function Rodadas({ rodadas, escolhas, setEscolhas, ajustes }) {
  const [id, setId] = useState(rodadas.find((r) => !r.resultado)?.id ?? rodadas[0].id);
  const [ordem, setOrdem] = useState('vitoria');
  const r = rodadas.find((x) => x.id === id);
  const fixos = escolhas[id] ?? [];
  const fixar = (piloto) => setEscolhas((e) => {
    const atual = e[id] ?? [];
    const novo = atual.includes(piloto) ? atual.filter((p) => p !== piloto) : [...atual, piloto].slice(0, 10);
    const n = { ...e };
    if (novo.length) n[id] = novo; else delete n[id];
    return n;
  });
  const lista = r.pilotos ? [...r.pilotos].sort((a, b) => b[ordem] - a[ordem]) : [];
  const col = (k, t) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{t}</th>;

  return (
    <section className="cartao">
      <div className="f2-rodadas" role="tablist">
        {rodadas.map((x) => (
          <button key={x.id} className={`${x.id === id ? 'ativo' : ''} ${escolhas[x.id] ? 'fixado' : ''}`} onClick={() => setId(x.id)}>
            <strong>{x.rodada}. {x.nome}</strong>{dataCurta(x.data)}
          </button>
        ))}
      </div>
      <div className="f2-topo">
        <h2>{r.bandeira && <Bandeira emoji={r.bandeira} />} {r.nome}</h2>
        <span className="discreto">{r.pista} · sprint {dataCurta(r.data_sprint || r.data)}, longa {dataCurta(r.data)}</span>
      </div>

      {r.resultado ? (
        <>
          <h2>Resultado</h2>
          <p>Pole: <Piloto id={r.resultado.pole} curto /> · Sprint: {r.resultado.sprint?.map(codigo).join(' · ')}</p>
          <ol>{r.resultado.longa.map((p) => <li key={p}><Piloto id={p} /></li>)}</ol>
        </>
      ) : (
        <>
          <p className="nota">
            E se: toque nos pilotos na ordem de chegada da corrida longa que você quer (1º, 2º, 3º…) para fixar o resultado. Toque de novo para soltar.
            Abandonos esperados na longa: {r.abandonos != null ? num(r.abandonos, 1) : '–'}.
          </p>
          {fixos.length > 0 && (
            <div className="f2-fixos">
              {fixos.map((p, i) => <span key={p}>{i + 1}º {codigo(p)}</span>)}
              <button className="mini" onClick={() => setEscolhas((e) => { const n = { ...e }; delete n[id]; return n; })}>Soltar</button>
            </div>
          )}
          <div className="rolagem">
            <table className="tabela f2-tabela-rodada">
              <thead>
                <tr>
                  <th className="fixa">Piloto</th>
                  {col('pole', 'Pole')}{col('sprint', 'Sprint')}{col('vitoria', 'Longa')}{col('podio', 'Pódio')}{col('pontos', 'Pontos')}
                </tr>
              </thead>
              <tbody>
                {lista.map((p) => {
                  const i = fixos.indexOf(p.piloto);
                  return (
                    <tr key={p.piloto} className={i >= 0 ? 'fixo' : ''}>
                      <td className="fixa clicavel" onClick={() => fixar(p.piloto)}>
                        <span className="f2-piloto">{i >= 0 && <span className="f2-pos">{i + 1}º</span>}<Piloto id={p.piloto} curto /><span className="discreto">{pilotoPorId[p.piloto] ? curtoDe(pilotoPorId[p.piloto]) : ''}</span></span>
                      </td>
                      <CelProb p={p.pole} />
                      <CelProb p={p.sprint} />
                      <CelProb p={p.vitoria} />
                      <CelProb p={p.podio} />
                      <CelProb p={p.pontos} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="nota">Sprint e Longa: chance de vencer cada corrida. Pódio e Pontos: na corrida longa (10 primeiros pontuam).</p>
          <FimDeSemana key={r.id} ajustes={ajustes} />
        </>
      )}
    </section>
  );
}

// Um fim de semana sorteado: a classificação, o grid invertido da sprint e as duas corridas.
function FimDeSemana({ ajustes }) {
  const [res, setRes] = useState(null);
  const worker = useRef(null);
  const sortear = () => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setRes(data.rodada);
    worker.current.postMessage({ estado: projecao.estado, entrantes: projecao.entrantes, ajustes, rodada: true, semente: 1 + Math.floor(Math.random() * 2 ** 31) });
  };
  return (
    <>
      <h2>Um fim de semana sorteado</h2>
      <button className="f2-botao" onClick={sortear}>{res ? 'Sortear outro' : 'Sortear um fim de semana'}</button>
      {res && (
        <div className="f2-fds">
          <div>
            <h3>Classificação</h3>
            <ol>{res.quali.slice(0, 10).map(([p, g], i) => <li key={p}><Piloto id={p} curto /> <span className="discreto">{i ? seg(g, 3) : 'pole'}</span></li>)}</ol>
          </div>
          <div>
            <h3>Sprint</h3>
            <ol>{res.sprint.ordem.slice(0, 10).map((p, i) => {
              const g = res.sprint.grid.indexOf(p) + 1;
              return <li key={p} className={i >= res.sprint.chegaram ? 'f2-fora' : ''}><Piloto id={p} curto /> <span className="discreto">{i >= res.sprint.chegaram ? 'abandonou' : `largou ${g}º`}{res.sprint.vr === p ? ' · VR' : ''}</span></li>;
            })}</ol>
          </div>
          <div>
            <h3>Longa</h3>
            <ol>{res.longa.ordem.slice(0, 10).map((p, i) => (
              <li key={p} className={i >= res.longa.chegaram ? 'f2-fora' : ''}><Piloto id={p} curto /> <span className="discreto">{i >= res.longa.chegaram ? 'abandonou' : `largou ${res.longa.grid.indexOf(p) + 1}º`}{res.longa.vr === p ? ' · VR' : ''}</span></li>
            ))}</ol>
          </div>
        </div>
      )}
      {res && <p className="nota">Abandonos na longa: {res.longa.ordem.slice(res.longa.chegaram).map(codigo).join(' ') || 'nenhum'}. Os 10 primeiros de cada sessão. Na sprint, os 10 primeiros da classificação largam na ordem inversa. VR: volta mais rápida. Um sorteio é um fim de semana possível, não o mais provável.</p>}
    </>
  );
}

// Uma temporada sorteada, do jeito que poderia acontecer: cada toque sorteia outra.
function Simular({ escolhas, ajustes }) {
  const [res, setRes] = useState(null);
  const [rodando, setRodando] = useState(false);
  const worker = useRef(null);
  const sortear = () => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    setRodando(true);
    worker.current.onmessage = ({ data }) => { setRes(data.rastro); setRodando(false); };
    worker.current.postMessage({
      estado: projecao.estado, rodadas: projecao.rodadas_temporada, entrantes: projecao.entrantes,
      escolhas, ajustes, n: 1, rastro: true, semente: 1 + Math.floor(Math.random() * 2 ** 31)
    });
  };
  const mexeu = Object.keys(escolhas).length + Object.values(ajustes).filter(Boolean).length > 0;
  return (
    <section className="cartao">
      <p className="nota">
        Sorteia o resto da temporada uma vez, rodada a rodada, com o mesmo modelo das chances{mexeu ? ' e o seu cenário' : ''}. É um futuro
        possível, não o mais provável: cada toque é um ano diferente.
      </p>
      <button className="f2-botao" onClick={sortear} disabled={rodando}>{rodando ? 'Sorteando…' : res ? 'Sortear outra temporada' : 'Simular temporada'}</button>
      {res && (
        <>
          <Destaques itens={[
            ['Campeão', res.pilotos[0].pontos, pilotoPorId[res.pilotos[0].piloto]?.nome],
            ['Vice', res.pilotos[1].pontos, pilotoPorId[res.pilotos[1].piloto]?.nome],
            ['Equipes', res.equipes[0].pontos, nomeEquipe(res.equipes[0].equipe)]
          ]} />
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="num">#</th><th className="fixa">Piloto</th><th className="num">Pontos</th><th className="num">Vitórias</th><th className="num">Pódios</th></tr></thead>
              <tbody>
                {res.pilotos.map((p, i) => (
                  <tr key={p.piloto}>
                    <td className="num discreto">{i + 1}</td>
                    <td className="fixa"><Piloto id={p.piloto} /></td>
                    <td className="num"><strong>{p.pontos}</strong></td>
                    <td className="num">{p.vitorias}</td>
                    <td className="num">{p.podios}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Rodada a rodada</h2>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="fixa">Rodada</th><th>Pole</th><th>Sprint</th><th>Longa (pódio)</th><th>Abandonos</th></tr></thead>
              <tbody>
                {res.rodadas.map((x) => (
                  <tr key={x.id}>
                    <td className="fixa">{rodadaPorId[x.id]?.rodada}. {rodadaPorId[x.id]?.nome}</td>
                    <td>{codigo(x.pole)}</td>
                    <td>{x.sprint ? codigo(x.sprint[0]) : '–'}</td>
                    <td>{x.podio.map(codigo).join(' · ')}</td>
                    <td className="discreto">{x.abandonos.map(codigo).join(' ') || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Equipes</h2>
          <div className="f2-barras">
            {res.equipes.map((e) => (
              <div key={e.equipe} className="f2-barra">
                <span>{nomeEquipe(e.equipe)}</span>
                <span className="trilho"><span style={{ left: 0, width: `${(e.pontos / Math.max(1, res.equipes[0].pontos)) * 100}%`, background: cor(e.equipe) }} /></span>
                <span className="val">{e.pontos}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

// Notas do modelo: pilotos (contra a média do grid e contra o companheiro) e equipes, com o
// ajuste do "e se" por equipe.
function Notas({ ajustes, setAjustes }) {
  const [qual, setQual] = useState('pilotos');
  const pilotos = [...projecao.pilotos].sort((a, b) => a.nota - b.nota);
  const max = Math.max(...pilotos.map((p) => Math.abs(p.nota)), 0.05);
  const mudar = (t, d) => setAjustes((a) => ({ ...a, [t]: +(((a[t] ?? 0) + d)).toFixed(3) }));
  return (
    <section className="cartao">
      <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Equipes']]} valor={qual} mudar={setQual} />
      {qual === 'pilotos' ? (
        <>
          <div className="f2-barras">
            {pilotos.map((p) => (
              <div key={p.piloto} className="f2-barra">
                <span><Piloto id={p.piloto} curto /></span>
                <span className="trilho">
                  <span className="meio" />
                  <span style={{ background: p.nota < 0 ? 'var(--pos)' : 'var(--neg)', left: p.nota < 0 ? `${50 - (Math.abs(p.nota) / max) * 50}%` : '50%', width: `${(Math.abs(p.nota) / max) * 50}%` }} />
                </span>
                <span className="val">{seg(p.nota)} s</span>
              </div>
            ))}
          </div>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="fixa">Piloto</th><th className="num">Nota</th><th className="num">x companheiro</th><th className="num">Sessões na F2</th><th className="num">Abandono</th><th>De onde vem</th></tr></thead>
              <tbody>
                {pilotos.map((p) => (
                  <tr key={p.piloto}>
                    <td className="fixa"><Piloto id={p.piloto} /></td>
                    <td className="num">{seg(p.nota)}</td>
                    <td className="num">{p.contra_companheiro != null ? seg(p.contra_companheiro) : '–'}</td>
                    <td className="num">{p.sessoes}</td>
                    <td className="num">{pct(p.abandono)}</td>
                    <td className="discreto">{p.sessoes > 0 ? 'F2' : p.f3 != null ? `F3 (${seg(p.f3)} s na F3)` : 'sem histórico: estreante médio'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">
            Nota do piloto: segundos por volta contra a média dos pilotos do grid (verde é mais rápido), metade volta única, metade ritmo de corrida, sem a equipe.
            x companheiro: contra o outro carro da mesma equipe. Quem estreia herda três quartos da nota da F3 (contra a média da F3 no último ano dele lá);
            quem não correu F3 começa um pouco atrás da média.
          </p>
        </>
      ) : (
        <>
          <p className="nota">E se: deixe uma equipe mais rápida (−) ou mais lenta (+), em segundos por volta. Chances, rodadas e temporada sorteada refazem com o ajuste.</p>
          {projecao.equipes.map((e) => (
            <div key={e.equipe} className="f2-ajuste">
              <span><Equipe id={e.equipe} /></span>
              <button onClick={() => mudar(e.equipe, -PASSO)} aria-label="mais rápida">−</button>
              <span className="discreto">{seg(e.nota_q)} / {seg(e.nota_c)}{e.nova ? ' · nova' : ''}</span>
              <button onClick={() => mudar(e.equipe, PASSO)} aria-label="mais lenta">+</button>
              <span className="val"><strong>{ajustes[e.equipe] ? `${seg(ajustes[e.equipe])} s` : '–'}</strong></span>
            </div>
          ))}
          <p className="nota">Ao lado do nome: volta única / corrida, segundos contra a média das equipes. Cada toque soma {seg(PASSO)} s por volta.</p>
        </>
      )}
    </section>
  );
}

function EvolucaoF2() {
  const [quem, setQuem] = useState('pilotos');
  const chaves = quem === 'pilotos' ? projecao.pilotos.map((p) => p.piloto) : projecao.equipes.map((e) => `eq_${e.equipe}`);
  return (
    <>
      <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Equipes']]} valor={quem} mudar={setQuem} />
      <Evolucao key={quem} serie={evolucao} chaves={chaves}
        campos={quem === 'pilotos' ? [['titulo', 'Título'], ['top3', 'Top 3']] : [['titulo', 'Título']]}
        rotulo={(k) => (k.startsWith('eq_') ? nomeEquipe(k.slice(3)) : codigo(k))} />
    </>
  );
}

function Modelo() {
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        O mesmo desenho da aba da F1, adaptado à F2. Cada resultado vira diferença de <strong>tempo</strong>, não de posição: na
        classificação, a diferença para a pole; nas corridas, a diferença na chegada dividida pelo tempo de prova (o quanto cada um
        perdeu por volta). Os abandonos saem da conta e viram uma chance à parte, metade do piloto e metade da equipe.
      </p>
      <p>
        Há duas notas, uma da <strong>equipe</strong> e outra do <strong>piloto</strong>, cada uma em volta única e em ritmo de corrida.
        Como o carro é igual para todos, a nota da equipe é acerto e operação; a do piloto sai da comparação com o companheiro, que tem o
        mesmo equipamento. A equipe aprende rápido, o piloto devagar. Entre temporadas a equipe volta 30% para a média e o piloto, 40%.
      </p>
      <p>
        Duas coisas são só da F2. A <strong>sprint</strong> larga com os 10 primeiros da classificação invertidos, então o modelo
        desconta a posição de largada antes de julgar o ritmo (e, na simulação, a largada pesa na chegada). E o grid troca quase
        inteiro todo ano: quem chega da <strong>F3</strong> herda a nota que tinha lá, rodando o mesmo modelo na F3. Quem vem de
        fora (Super Formula, por exemplo) começa como um estreante médio, com mais incerteza.
      </p>
      <p>
        A simulação faz, em cada rodada, a classificação (pole vale 2 pontos), a sprint (10, 8, 6, 5, 4, 3, 2, 1) e a corrida longa
        (25 a 1 para os 10 primeiros), com 1 ponto da volta mais rápida em cada corrida. A forma do fim de semana liga a volta de
        classificação às corridas. A temporada sorteia, a cada simulação, quanto cada equipe e cada piloto estão melhores ou piores que a
        nota (os estreantes variam mais) e deixa a equipe evoluir rodada a rodada.
      </p>
      <h2>Backtest</h2>
      <p>
        Antes de cada uma das 99 rodadas de 2019 a 2026, com o grid real e só o que se sabia até ali (2017 e 2018 aquecem as notas).
        Perda logarítmica (menor é melhor; sortear entre 22 dá 3,09):
      </p>
      <div className="rolagem">
        <table className="tabela" data-sem-ordem>
          <thead><tr><th className="fixa">Modelo</th><th className="num">Pole</th><th className="num">Sprint</th><th className="num">Longa</th><th className="num">Soma</th></tr></thead>
          <tbody>
            <tr><td className="fixa">Base: uma nota só, sem grid, sem F3</td><td className="num">2,592</td><td className="num">2,937</td><td className="num">2,695</td><td className="num">8,224</td></tr>
            <tr><td className="fixa">Com volta única x corrida e grid</td><td className="num">2,630</td><td className="num">2,917</td><td className="num">2,690</td><td className="num">8,237</td></tr>
            <tr><td className="fixa"><strong>Publicado</strong>: + nota da F3</td><td className="num">2,604</td><td className="num">2,922</td><td className="num">2,679</td><td className="num"><strong>8,205</strong></td></tr>
          </tbody>
        </table>
      </div>
      <p>
        A F2 é imprevisível: o favorito de uma corrida longa costuma ter perto de 10% a 20%, e a sprint, com grid invertido, é quase um
        sorteio entre os 10 primeiros. A porteira do CI (<code>node eval/f2_backtest.mjs --porteira</code>) não deixa o publicado ficar pior que a base.
      </p>
      <p>
        O título é ainda mais aberto. Antes de cada temporada de 2019 a 2026, o modelo deu ao futuro campeão: De Vries 24% (era o
        favorito), Schumacher 1%, Piastri 6%, Drugovich 2%, Pourchaire 7%, Bortoleto 3%, Fornaroli 10% e Dunne 4%. Para não prometer o
        que não sabe, a simulação deixa a forma de cada piloto andar bastante ao longo do ano (calibrado nessas oito temporadas: perda
        de 3,02 contra 3,09 de sortear entre 22). Por isso nenhum favorito passa muito de 15% em março.
      </p>
      <h2>Fontes</h2>
      <p>
        Resultados, tempos e calendário: <a href="https://github.com/open-sports-data/formula2">Open Sports Data, Formula 2</a> e{' '}
        <a href="https://github.com/open-sports-data/formula3">Formula 3</a> (domínio público, CC0), compilados da Wikipédia (CC BY-SA 4.0).
        Grid de {projecao.temporada}: anúncios das equipes reunidos na Wikipédia e na imprensa até 13/12/2026; a segunda vaga da LN4 Fusion
        ainda está aberta e entra como "A definir".
      </p>
    </section>
  );
}
