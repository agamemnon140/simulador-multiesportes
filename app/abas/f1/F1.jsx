import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/f1/projecao.json';
import evolucao from '../../../data/f1/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import Escudo, { logoF1 } from '../../comum/Escudo.jsx';
import './f1.css';

const N_E_SE = 800; // cada temporada é simulada volta a volta: o aparelho roda menos vezes
const VOLTA = 90; // segundos: as notas em % da volta viram segundos numa volta de 1min30
const NOMES_DIM = { aceleracao: 'Aceleração total', lentas: 'Curvas lentas', rapidas: 'Curvas rápidas', rua: 'Rua' };

const equipePorId = Object.fromEntries(projecao.equipes.map((e) => [e.equipe, e]));
const pilotoPorId = Object.fromEntries([...projecao.classificacao.pilotos, ...projecao.pilotos].map((p) => [p.piloto, p]));
const corClass = Object.fromEntries(projecao.classificacao.equipes.map((e) => [e.equipe, e.cor]));
const cor = (equipe) => equipePorId[equipe]?.cor ?? corClass[equipe] ?? '#888';
const nomeEquipe = (t) => equipePorId[t]?.nome ?? projecao.classificacao.equipes.find((e) => e.equipe === t)?.nome ?? t;
const seg = (pctVolta, casas = 2) => {
  const s = (pctVolta * VOLTA) / 100;
  const t = Math.abs(s).toFixed(casas).replace('.', ',');
  return s > 0.0005 ? `+${t}` : s < -0.0005 ? `−${t}` : t;
};
const num = (x, casas = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

function Piloto({ id, curto }) {
  const p = pilotoPorId[id];
  if (!p) return id;
  return (
    <span className="f1-piloto">
      <span className="f1-cor" style={{ background: cor(p.equipe) }} />
      {curto ? <strong>{p.codigo}</strong> : (
        <>
          <strong className="f1-longo">{p.nome}</strong>
          <strong className="f1-curto">{p.nome.split(' ').slice(-1)[0]}</strong>
          <span className="discreto f1-longo">{nomeEquipe(p.equipe)}</span>
        </>
      )}
    </span>
  );
}

export default function F1() {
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
      estado: projecao.estado, eventos: projecao.eventos_temporada, entrantes: projecao.entrantes,
      escolhas, ajustes, n: N_E_SE, pedido: id
    }), 120);
    return () => clearTimeout(t);
  }, [escolhas, ajustes]);

  const dados = useMemo(() => {
    if (!cenario) return { pilotos: projecao.pilotos, equipes: projecao.equipes, gps: projecao.gps };
    const pp = Object.fromEntries(cenario.pilotos.map((p) => [p.piloto, p]));
    const pe = Object.fromEntries(cenario.equipes.map((e) => [e.equipe, e]));
    const pg = Object.fromEntries(cenario.gps.map((g) => [g.id, g]));
    return {
      pilotos: projecao.pilotos.map((p) => ({ ...p, ...pp[p.piloto], equipe: p.equipe, base: p })).sort((a, b) => b.pontos - a.pontos),
      equipes: projecao.equipes.map((e) => ({ ...e, ...pe[e.equipe], base: e })).sort((a, b) => b.pontos - a.pontos),
      gps: projecao.gps.map((g) => (pg[g.id] ? { ...g, pilotos: pg[g.id].pilotos } : g))
    };
  }, [cenario]);

  const limpar = () => { setEscolhas({}); setAjustes({}); };
  const proximo = projecao.gps.find((g) => !g.resultado);
  const antesDaTemporada = projecao.gps.every((g) => !g.resultado);

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>F1 {projecao.temporada}</h1>
        <p className="sub">
          Carro e piloto separados, ritmo medido em tempo de volta, pistas em quatro dimensões.{' '}
          {num(projecao.n)} simulações da temporada, cada corrida volta a volta
          {antesDaTemporada
            ? `, antes da primeira largada (${proximo ? `${proximo.nome}, ${dataCurta(proximo.data)}` : ''}). Notas com os GPs até ${dataCurta(projecao.ultimo_gp.data)} de ${projecao.ultimo_gp.data.slice(0, 4)}.`
            : `, com resultados até ${dataCurta(projecao.atualizado)}.`}
        </p>
      </section>

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}: {nFixos ? `${nFixos} GP(s) com resultado fixado` : ''}
            {nFixos && nAjustes ? ', ' : ''}{nAjustes ? `${nAjustes} carro(s) ajustado(s)` : ''}.
          </span>
          <button onClick={limpar}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['corridas', 'Corridas'], ['simular', 'Uma temporada'], ['carros', 'Carros e pilotos'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'classificacao' && <Classificacao />}
      {vista === 'simular' && <Simular escolhas={escolhas} ajustes={ajustes} />}
      {vista === 'chances' && <Segmentado opcoes={[['pilotos', 'Pilotos'], ['construtores', 'Construtores']]} valor={lado} mudar={setLado} />}
      {vista === 'chances' && lado === 'pilotos' && <Pilotos pilotos={dados.pilotos} cenario={!!cenario} />}
      {vista === 'chances' && lado === 'construtores' && <Construtores equipes={dados.equipes} cenario={!!cenario} />}
      {vista === 'corridas' && <Corridas gps={dados.gps} escolhas={escolhas} setEscolhas={setEscolhas} />}
      {vista === 'carros' && <Carros ajustes={ajustes} setAjustes={setAjustes} />}
      {vista === 'evolucao' && <EvolucaoF1 />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function EvolucaoF1() {
  const [campo, setCampo] = useState('titulo');
  const [quem, setQuem] = useState('pilotos');
  const chaves = quem === 'pilotos' ? projecao.pilotos.map((p) => p.piloto) : projecao.equipes.map((e) => `eq_${e.equipe}`);
  const nomeCampo = { titulo: 'título', top3: 'top 3' };
  return (
    <>
      <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Construtores']]} valor={quem} mudar={(v) => { setQuem(v); setCampo('titulo'); }} />
      {quem === 'pilotos' && <Segmentado opcoes={[['titulo', 'Título'], ['top3', 'Top 3']]} valor={campo} mudar={setCampo} />}
      <Evolucao key={quem + campo} serie={evolucao} chaves={chaves} campo={campo}
        titulo={`Chance de ${nomeCampo[campo]} (${quem === 'pilotos' ? 'pilotos' : 'construtores'})`}
        rotulo={(k) => (k.startsWith('eq_') ? nomeEquipe(k.slice(3)) : pilotoPorId[k]?.codigo ?? k)} />
    </>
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
          ? `A temporada de ${projecao.temporada} ainda não começou: esta é a classificação final de ${c.temporada} (${c.gps} GPs). As chances de ${projecao.temporada} estão em Chances.`
          : `Depois de ${c.gps} GP(s).`}
      </p>
      <Segmentado opcoes={[['pilotos', 'Pilotos'], ['equipes', 'Construtores']]} valor={qual} mudar={setQual} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="num">#</th>
              <th className="fixa">{qual === 'pilotos' ? 'Piloto' : 'Equipe'}</th>
              <th className="num">Pontos</th>
              <th className="num">Vitórias</th>
              {qual === 'pilotos' && <th className="num">Pódios</th>}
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
                </tr>
              ))
              : c.equipes.map((e, i) => (
                <tr key={e.equipe}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><span className="f1-piloto"><span className="f1-cor" style={{ background: e.cor }} /><Escudo src={logoF1(e.equipe)} tam={20} larg={28} reserva={null} /><strong>{e.nome}</strong></span></td>
                  <td className="num"><strong>{e.pontos}</strong></td>
                  <td className="num">{e.vitorias}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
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
      estado: projecao.estado, eventos: projecao.eventos_temporada, entrantes: projecao.entrantes,
      escolhas, ajustes, n: 1, rastro: true, semente: 1 + Math.floor(Math.random() * 2 ** 31)
    });
  };
  const gpPorId = Object.fromEntries(projecao.gps.map((g) => [g.id, g]));
  const mexeu = Object.keys(escolhas).length + Object.values(ajustes).filter(Boolean).length > 0;
  return (
    <section className="cartao">
      <p className="nota">
        Sorteia o resto da temporada uma vez, GP a GP, com o mesmo modelo das chances{mexeu ? ' e o seu cenário' : ''}. É um futuro
        possível, não o mais provável: cada toque é um ano diferente.
      </p>
      <button className="f1-botao" onClick={sortear} disabled={rodando}>{rodando ? 'Sorteando…' : res ? 'Sortear outra temporada' : 'Simular temporada'}</button>
      {res && (
        <>
          <Destaques itens={[
            ['Campeão', res.pilotos[0].pontos, pilotoPorId[res.pilotos[0].piloto]?.nome],
            ['Vice', res.pilotos[1].pontos, pilotoPorId[res.pilotos[1].piloto]?.nome],
            ['Construtores', res.equipes[0].pontos, nomeEquipe(res.equipes[0].equipe)]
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
          <h2>GP a GP</h2>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="fixa">GP</th><th>Pódio</th><th>Pole</th><th>Corrida</th><th>Sprint</th><th>Abandonos</th></tr></thead>
              <tbody>
                {res.gps.map((g) => (
                  <tr key={g.id}>
                    <td className="fixa">{gpPorId[g.id]?.rodada}. {gpPorId[g.id]?.nome.replace(/^GP (d[aoe]s? |de )/, '')}</td>
                    <td>{g.podio.map((p) => pilotoPorId[p]?.codigo).join(' · ')}</td>
                    <td>{pilotoPorId[g.pole]?.codigo}</td>
                    <td className="discreto">
                      {[g.chuva && 'chuva', g.safety_car && `SC${g.safety_car > 1 ? ` ×${g.safety_car}` : ''}`, g.bandeira_vermelha && 'vermelha',
                        g.ultrapassagens != null && `${g.ultrapassagens} ultrap.`].filter(Boolean).join(' · ')}
                    </td>
                    <td>{g.sprint ? pilotoPorId[g.sprint]?.codigo : '–'}</td>
                    <td className="discreto">{g.abandonos.map((p) => pilotoPorId[p]?.codigo).join(' ') || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Construtores</h2>
          <div className="f1-barras">
            {res.equipes.map((e) => (
              <div key={e.equipe} className="f1-barra">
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

function Destaques({ itens }) {
  return (
    <div className="f1-destaques">
      {itens.map(([r, v, n]) => (
        <div key={r} className="f1-destaque"><div className="r">{r}</div><div className="v">{v}</div><div className="n">{n}</div></div>
      ))}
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
      <Destaques itens={[
        ['Favorito', pct(fav[0].titulo), fav[0].nome],
        ['2º', pct(fav[1].titulo), fav[1].nome],
        ['3º', pct(fav[2].titulo), fav[2].nome]
      ]} />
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
        Pontos e vitórias são a média das simulações{pilotos.some((p) => p.pontos_atuais) ? '; entre parênteses, os pontos já marcados' : ''}.
        A pontuação inclui as {projecao.gps.filter((g) => g.sprint).length} sprints.
      </p>
    </section>
  );
}

function Construtores({ equipes, cenario }) {
  const fav = [...equipes].sort((a, b) => b.titulo - a.titulo);
  return (
    <section className="cartao">
      <Destaques itens={fav.slice(0, 3).map((e, i) => [i ? `${i + 1}º` : 'Favorita', pct(e.titulo), e.nome])} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Equipe</th><th className="num">Pontos</th><th className="num">Volta única</th>
              <th className="num">Corrida</th><th className="num">Quebra/GP</th><th className="num">Top 3</th><th className="num">Título</th>
            </tr>
          </thead>
          <tbody>
            {equipes.map((e) => (
              <tr key={e.equipe}>
                <td className="fixa"><span className="f1-piloto"><span className="f1-cor" style={{ background: e.cor }} /><Escudo src={logoF1(e.equipe)} tam={20} larg={28} reserva={null} /><strong>{e.nome}</strong></span></td>
                <td className="num">{num(e.pontos)}</td>
                <td className="num">{seg(e.carro_q)}</td>
                <td className="num">{seg(e.carro_c)}</td>
                <td className="num">{pct(e.quebra)}</td>
                <CelProb p={e.posicoes[0] + e.posicoes[1] + e.posicoes[2]} />
                <CelProb p={e.titulo} casas={e.titulo > 0 && e.titulo < 0.1 ? 1 : 0} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário. ' : ''}
        Volta única e corrida: segundos atrás do melhor carro numa volta de 1min30, sem contar pista nem piloto.
        Quebra/GP: chance de abandono por falha do carro em cada corrida.
      </p>
    </section>
  );
}

function Corridas({ gps, escolhas, setEscolhas }) {
  const inicial = gps.find((g) => !g.resultado)?.id ?? gps[0].id;
  const [id, setId] = useState(inicial);
  const gp = gps.find((g) => g.id === id);
  const fixos = escolhas[id] ?? [];
  const [ordem, setOrdem] = useState('vitoria');

  const fixar = (piloto) => setEscolhas((e) => {
    const atual = e[id] ?? [];
    const novo = atual.includes(piloto) ? atual.filter((p) => p !== piloto) : [...atual, piloto].slice(0, 10);
    const n = { ...e };
    if (novo.length) n[id] = novo; else delete n[id];
    return n;
  });

  const efeitos = Object.entries(gp.efeito).sort((a, b) => a[1] - b[1]);
  const maxEf = Math.max(0.02, ...efeitos.map(([, v]) => Math.abs(v)));
  const faixa = (k) => {
    const vs = projecao.gps.map((g) => g.dimensoes?.[k]).filter((v) => v != null);
    return [Math.min(...vs), Math.max(...vs)];
  };
  const lista = gp.pilotos ? [...gp.pilotos].sort((a, b) => b[ordem] - a[ordem]) : [];
  const col = (k, r) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;

  return (
    <section className="cartao">
      <div className="f1-gps" role="tablist">
        {gps.map((g) => (
          <button key={g.id} className={`${g.id === id ? 'ativo' : ''} ${escolhas[g.id] ? 'fixado' : ''}`} onClick={() => setId(g.id)}>
            <strong>{g.rodada}. {g.nome.replace(/^GP (d[aoe]s? |de )/, '')}</strong>{dataCurta(g.data)}
          </button>
        ))}
      </div>

      <div className="f1-gp-topo">
        <h2>{gp.nome}{gp.sprint && <span className="f1-selo-sprint">SPRINT</span>}</h2>
        <span className="discreto">{gp.pista} · {dataCurta(gp.data)}</span>
      </div>

      {gp.dimensoes && (
        <div className="f1-dims">
          {projecao.dimensoes.map((k) => {
            const [a, b] = faixa(k);
            const v = gp.dimensoes[k];
            const f = b > a ? (v - a) / (b - a) : 0.5;
            return (
              <div key={k} className="f1-dim">
                <div className="rot"><span>{NOMES_DIM[k]}</span><span>{k === 'aceleracao' ? `${v}% da volta` : k === 'rua' ? (v >= 1 ? 'sim' : v > 0 ? 'misto' : 'não') : `${Math.round(v * 100)}/100`}</span></div>
                <div className="f1-trilho"><span style={{ width: `${Math.max(4, f * 100)}%` }} /></div>
              </div>
            );
          })}
        </div>
      )}

      {gp.corrida && (
        <>
          <h2>Como a corrida costuma ser</h2>
          <div className="f1-destaques f1-corrida">
            <div className="f1-destaque"><div className="r">Safety car</div><div className="v">{pct(gp.corrida.safety_car)}</div></div>
            <div className="f1-destaque"><div className="r">Chuva</div><div className="v">{pct(gp.corrida.chuva)}</div></div>
            <div className="f1-destaque"><div className="r">Bandeira vermelha</div><div className="v">{pct(gp.corrida.bandeira_vermelha)}</div></div>
            <div className="f1-destaque"><div className="r">Ultrapassagens</div><div className="v">{num(gp.corrida.ultrapassagens)}</div></div>
            <div className="f1-destaque"><div className="r">Abandonos</div><div className="v">{num(gp.corrida.abandonos, 1)}</div></div>
            {gp.pista_voltas && <div className="f1-destaque"><div className="r">Perda no pit</div><div className="v">{num(gp.pista_voltas.perdaPit, 0)} s</div></div>}
          </div>
          <p className="nota">
            Médias das simulações volta a volta{gp.pista_voltas ? ` (${gp.pista_voltas.voltas} voltas, ${gp.pista_voltas.paradas} parada(s) típica(s))` : ''}.
            Ultrapassagens contam só trocas de posição na pista, fora de pit stop e de safety car.
          </p>
        </>
      )}

      <h2>Quem a pista favorece</h2>
      <div className="f1-barras">
        {efeitos.map(([t, v]) => (
          <div key={t} className="f1-barra">
            <span>{equipePorId[t]?.nome ?? t}</span>
            <span className="trilho">
              <span className="meio" />
              <span style={{ background: v < 0 ? 'var(--pos)' : 'var(--neg)', left: v < 0 ? `${50 - (Math.abs(v) / maxEf) * 50}%` : '50%', width: `${(Math.abs(v) / maxEf) * 50}%` }} />
            </span>
            <span className="val">{seg(v, 3)} s</span>
          </div>
        ))}
      </div>
      <p className="nota">Ganho (verde) ou perda de cada carro nesta pista em relação ao seu ritmo médio, em segundos por volta, na classificação. Na corrida vale metade.</p>

      {gp.resultado ? (
        <>
          <h2>Resultado</h2>
          <ol>{gp.resultado.map((p) => <li key={p}><Piloto id={p} /></li>)}</ol>
        </>
      ) : (
        <>
          <h2>Chances</h2>
          <p className="nota">E se: toque nos pilotos na ordem de chegada que você quer (1º, 2º, 3º…) para fixar o resultado deste GP. Toque de novo para soltar.</p>
          {fixos.length > 0 && (
            <div className="f1-fixos">
              {fixos.map((p, i) => <span key={p}>{i + 1}º {pilotoPorId[p]?.codigo}</span>)}
              <button className="mini" onClick={() => setEscolhas((e) => { const n = { ...e }; delete n[id]; return n; })}>Soltar</button>
            </div>
          )}
          <div className="rolagem">
            <table className="tabela f1-tabela-gp">
              <thead>
                <tr>
                  <th className="fixa">Piloto</th>
                  {col('pole', 'Pole')}{col('vitoria', 'Vitória')}{col('podio', 'Pódio')}{col('pontos', 'Pontos')}
                  <th className="num">Pos. média</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((p) => {
                  const i = fixos.indexOf(p.piloto);
                  return (
                    <tr key={p.piloto} className={i >= 0 ? 'fixo' : ''}>
                      <td className="fixa clicavel" onClick={() => fixar(p.piloto)}>
                        <span className="f1-piloto">{i >= 0 && <span className="f1-pos">{i + 1}º</span>}<Piloto id={p.piloto} curto /><span className="discreto">{pilotoPorId[p.piloto]?.nome.split(' ').slice(-1)}</span></span>
                      </td>
                      <CelProb p={p.pole} />
                      <CelProb p={p.vitoria} />
                      <CelProb p={p.podio} />
                      <CelProb p={p.pontos} />
                      <td className="num">{num(p.pos_media, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Carros({ ajustes, setAjustes }) {
  const equipes = [...projecao.equipes].sort((a, b) => a.carro_q - b.carro_q);
  const maxQ = Math.max(...equipes.map((e) => Math.max(e.carro_q, e.carro_c)));
  const pilotos = [...projecao.pilotos].sort((a, b) => (a.contra_companheiro ?? 0) - (b.contra_companheiro ?? 0));
  const maxP = Math.max(0.1, ...pilotos.map((p) => Math.abs(p.contra_companheiro ?? 0)));
  const mudar = (t, d) => setAjustes((a) => ({ ...a, [t]: Math.round(((a[t] ?? 0) + d) * 100) / 100 }));

  return (
    <>
      <section className="cartao">
        <h2>Ritmo dos carros</h2>
        <p className="nota">Segundos atrás do melhor carro numa volta de 1min30. Barra cheia: volta única (classificação); clara: ritmo de corrida.</p>
        <div className="f1-barras">
          {equipes.map((e) => (
            <div key={e.equipe} className="f1-barra">
              <span>{e.nome}</span>
              <span className="trilho" style={{ height: 16 }}>
                <span style={{ left: 0, top: 0, height: 8, width: `${Math.max(1, (e.carro_q / maxQ) * 100)}%`, background: e.cor }} />
                <span style={{ left: 0, top: 8, height: 8, width: `${Math.max(1, (e.carro_c / maxQ) * 100)}%`, background: e.cor, opacity: 0.45 }} />
              </span>
              <span className="val">{seg(e.carro_q)}<br /><span className="discreto">{seg(e.carro_c)}</span></span>
            </div>
          ))}
        </div>
      </section>

      <section className="cartao">
        <h2>E se o carro mudar?</h2>
        <p className="nota">Mexa no ritmo de cada carro (em segundos por volta, negativo = mais rápido) e veja as chances refeitas nas seção Chances.</p>
        {equipes.map((e) => {
          const v = ajustes[e.equipe] ?? 0;
          return (
            <div key={e.equipe} className="f1-ajuste">
              <span className="f1-piloto"><span className="f1-cor" style={{ background: e.cor }} />{e.nome}</span>
              <button aria-label={`${e.nome} mais rápida`} onClick={() => mudar(e.equipe, -0.1)}>−</button>
              <span className="f1-trilho"><span style={{ width: `${50 - v * 100}%`, maxWidth: '100%', background: v ? 'var(--acento)' : 'var(--discreto)' }} /></span>
              <button aria-label={`${e.nome} mais lenta`} onClick={() => mudar(e.equipe, 0.1)}>+</button>
              <span className="val">{v ? `${seg(v)} s` : '–'}</span>
            </div>
          );
        })}
      </section>

      <section className="cartao">
        <h2>Pilotos contra o companheiro</h2>
        <p className="nota">Diferença de ritmo para o companheiro de equipe de {projecao.temporada}, em segundos por volta (média de volta única e corrida). Verde é mais rápido.</p>
        <div className="f1-barras">
          {pilotos.map((p) => {
            const v = p.contra_companheiro ?? 0;
            return (
              <div key={p.piloto} className="f1-barra">
                <span><Piloto id={p.piloto} curto /> {p.estreante && <span className="discreto">estreante</span>}</span>
                <span className="trilho">
                  <span className="meio" />
                  <span style={{ background: v < 0 ? 'var(--pos)' : 'var(--neg)', left: v < 0 ? `${50 - (Math.abs(v) / maxP) * 50}%` : '50%', width: `${(Math.abs(v) / maxP) * 50}%` }} />
                </span>
                <span className="val">{seg(v)} s</span>
              </div>
            );
          })}
        </div>
        <p className="nota">Abandono por batida, por GP: {[...projecao.pilotos].sort((a, b) => a.batida - b.batida).map((p) => `${p.codigo} ${pct(p.batida)}`).join(' · ')}.</p>
      </section>
    </>
  );
}

function Modelo() {
  const p = projecao.estado.p;
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        O FiveThirtyEight nunca teve modelo de F1, então este é próprio. Cada carro tem uma nota e cada piloto outra, as duas em
        tempo de volta, não em posição. A do carro anda rápido (cada sessão move {Math.round(p.aCarro * 100)}% da diferença entre
        o previsto e o real); a do piloto anda devagar ({Math.round(p.aPiloto * 100)}%) e só é medida contra o companheiro de equipe, que
        tem o mesmo carro.
      </p>
      <p>
        São duas notas de ritmo: volta única, tirada da classificação (diferença para a pole, com os tempos do Q1 e do Q2 levados à
        escala do Q3), e ritmo de corrida, tirado da diferença de tempo na chegada (volta a menos conta como fração da prova). A distância
        entre as duas é aprendida para cada equipe e piloto: há carros que rendem mais no treino que na corrida.
      </p>
      <p>
        Cada pista é um vetor de quatro dimensões (porcentagem da volta em aceleração total, peso das curvas lentas, das curvas rápidas e
        se é de rua), e cada carro aprende quanto ganha ou perde em cada uma. No backtest, a pista ajudou muito a prever a pole e pouco a
        corrida, por isso vale inteira na classificação e pela metade na prova.
      </p>
      <p>
        Corridas com chuva, safety car ou bandeira vermelha ensinam menos: a fonte não diz o que aconteceu, então a perturbação é lida dos
        tempos (corrida bem mais lenta que a volta mais rápida, ou pole bem acima da típica daquela pista) e a sessão perde peso. Abandonos
        saem da nota de ritmo e viram duas chances à parte: quebra, que é do carro, e batida, que é do piloto.
      </p>
      <p>
        Entre temporadas, o carro anda {Math.round(p.regressao * 100)}% do caminho para a média ({Math.round(p.regressaoRegra * 100)}% em ano de
        regulamento novo) e o piloto mantém a nota. Estreante começa um pouco atrás do piloto médio. Na simulação, cada carro sorteia
        quanto vai evoluir ou regredir no ano, e esse ritmo ainda passeia de GP em GP.
      </p>
      <p>
        Cada corrida é simulada volta a volta. Cada carro roda no seu ritmo mais o desgaste do pneu e um ruído de volta. Quem alcança o carro
        da frente só passa se tiver ritmo de sobra para aquela pista. A dificuldade de cada pista foi calibrada até a simulação reproduzir as
        ultrapassagens que de fato aconteceram de 2023 a 2026 (Mônaco tem 6 por corrida, Las Vegas mais de 70). Os pit stops têm a perda de tempo
        medida em cada pista e uma chance de parada lenta por equipe. Erros custam segundos e às vezes viram batida, que pode chamar safety car
        ou bandeira vermelha; chuva e pista de rua aumentam a chance. Quebras são sorteadas volta a volta. O safety car junta o pelotão e
        barateia o pit stop. A chance de chuva e de safety car de cada pista vem da OpenF1. Nos 93 GPs de 2023 a 2026, a corrida volta a volta
        acertou o vencedor melhor que a corrida sorteada de uma vez (perda logarítmica 1,57 contra 1,60) e empatou em pódio e pontos.
      </p>
      <p>
        No backtest de 2016 a 2026 (237 GPs, previsão feita antes do fim de semana), o modelo dá em média 21% de chance ao vencedor
        real (um sorteio daria 5%) e a calibração do pódio fica dentro de poucos pontos em todas as faixas. Os dados vêm da
        {' '}<a href="https://api.jolpi.ca">API Jolpica</a> (sucessora do Ergast); calendário e grid de {projecao.temporada} do site oficial da F1.
      </p>
    </section>
  );
}
