import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/futebol/projecao.json';
import evolucao from '../../../data/futebol/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import './futebol.css';

const N_E_SE = 3000;
const NOMES = projecao.nomes;
const BANDEIRA = { ENG: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', ESP: '🇪🇸', ITA: '🇮🇹', GER: '🇩🇪', FRA: '🇫🇷', POR: '🇵🇹', NED: '🇳🇱', BEL: '🇧🇪', TUR: '🇹🇷', SCO: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', GRE: '🇬🇷' };
const PAIS_DA_LIGA = Object.fromEntries(projecao.ligas.map((l) => [l.id, l.pais]));
const nome = (c) => NOMES[c]?.nome ?? c;
const curto = (c) => NOMES[c]?.curto ?? nome(c);
const decimal = (x, casas = 1) => x.toFixed(casas).replace('.', ',');
const ROTULO_UEFA = { champions: 'Champions', europa: 'Europa League', conference: 'Conference' };

export default function Futebol() {
  const [comp, setComp] = useState('champions');
  const [vista, setVista] = useState('tabela');
  const [escolhas, setEscolhas] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  const liga = projecao.ligas.find((l) => l.id === comp);
  const uefa = projecao.uefa.find((u) => u.id === comp);
  const minhas = Object.fromEntries(Object.entries(escolhas).filter(([, v]) => v.liga === comp).map(([k, v]) => [k, v.r]));
  const mexeu = Object.keys(minhas).length > 0;

  useEffect(() => {
    if (!liga || liga.travado || !mexeu) { setCenario(null); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    worker.current.postMessage({ estado: projecao.estado, liga: comp, escolhas: minhas, n: N_E_SE, pedido: id });
  }, [escolhas, comp]);

  const escolher = (id, r) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id]?.r === r) delete n[id]; else n[id] = { liga: comp, r };
    return n;
  });

  const opcoesComp = [
    ...projecao.uefa.filter((u) => !u.travado).map((u) => [u.id, ROTULO_UEFA[u.id]]),
    ...projecao.ligas.map((l) => [l.id, `${BANDEIRA[l.pais] ?? ''} ${l.nome.replace(/ \(.*\)/, '')}`]),
    ['ranking', 'Ranking europeu']
  ];

  return (
    <div className="aba futebol">
      <section className="cabeca">
        <h1>Futebol europeu {projecao.temporada}</h1>
        <p className="sub">
          Onze ligas e as três copas da UEFA num modelo só: o motor do Brasileirão, com força de ataque e defesa por clube
          alimentada por {projecao.jogos_base.toLocaleString('pt-BR')} jogos desde 2021-22. {projecao.n.toLocaleString('pt-BR')} simulações,
          com jogos até {dataCurta(projecao.atualizado)}.
        </p>
      </section>

      <Destaques />

      <div className="seletor-comp" role="tablist" aria-label="Competição">
        {opcoesComp.map(([id, r]) => (
          <button key={id} role="tab" aria-selected={id === comp} className={id === comp ? 'ativo' : ''} onClick={() => { setComp(id); setCenario(null); }}>
            {r}
          </button>
        ))}
      </div>

      {mexeu && liga && (
        <div className="aviso-cenario" role="status">
          <span>{calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(minhas).length} jogo(s) fixado(s) em {liga.nome}.</span>
          <button onClick={() => setEscolhas((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v.liga !== comp)))}>Desfazer</button>
        </div>
      )}

      {comp === 'ranking' && <Ranking />}
      {liga && liga.travado && <Travado c={liga} />}
      {uefa && uefa.travado && <Travado c={uefa} />}
      {(liga || uefa) && !(liga ?? uefa).travado && (
        <>
          <Segmentado
            opcoes={[['tabela', 'Chances'], ['jogos', 'Jogos'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
            valor={vista}
            mudar={setVista}
          />
          {vista === 'tabela' && liga && <TabelaLiga liga={liga} cenario={cenario?.liga === comp ? cenario : null} />}
          {vista === 'tabela' && uefa && <TabelaUefa c={uefa} />}
          {vista === 'jogos' && <Jogos c={liga ?? uefa} escolhas={liga ? minhas : null} escolher={liga ? escolher : null} probSim={cenario?.liga === comp ? cenario.jogos : null} />}
          {vista === 'evolucao' && (
            <Evolucao serie={evolucao} chaves={(liga ?? uefa).times.map((t) => t.clube)} campo={liga ? 'liga' : comp}
              titulo={`Chance de título: ${liga?.nome ?? uefa.nome}`} rotulo={curto} />
          )}
          {vista === 'modelo' && <Modelo />}
        </>
      )}
      {comp === 'ranking' && <Modelo />}
    </div>
  );
}

function Destaques() {
  const lideres = projecao.ligas.filter((l) => !l.travado).map((l) => ({ l, t: [...l.times].sort((a, b) => b.titulo - a.titulo)[0] }));
  const ucl = projecao.uefa.find((u) => u.id === 'champions');
  return (
    <section className="cartao destaques">
      {ucl && !ucl.travado && (
        <div className="favoritos-ucl">
          <h2>Quem ganha a Champions</h2>
          <div className="fichas-ucl">
            {ucl.times.slice(0, 6).map((t) => (
              <div key={t.clube} className="ficha-ucl">
                <span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span>
                <strong>{curto(t.clube)}</strong>
                <span className="p-grande">{pct(t.titulo)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <h2>Favorito ao título em cada liga</h2>
      <div className="lideres">
        {lideres.map(({ l, t }) => (
          <div key={l.id} className="lider">
            <span className="bandeira">{BANDEIRA[l.pais]}</span>
            <span className="lider-nome">{curto(t.clube)}</span>
            <span className="lider-p">{pct(t.titulo)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Travado({ c }) {
  return (
    <section className="cartao">
      <p className="selo">Publicação travada</p>
      <p className="nota">
        {c.nome}: a ingestão achou jogo encerrado sem placar ou placar que não confere entre a ESPN e o football-data.co.uk.
        A projeção dessa competição volta quando as fontes concordarem.
      </p>
      <ul className="nota">{[...(c.travado.sem_placar ?? []), ...(c.travado.conferencia ?? [])].slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>
    </section>
  );
}

function TabelaLiga({ liga, cenario }) {
  const [aberto, setAberto] = useState(null);
  const por = cenario ? Object.fromEntries(cenario.times.map((t) => [t.clube, t])) : null;
  const lista = liga.times.map((t) => (por ? { ...t, ...por[t.clube], atual: t.atual, forca: t.forca } : t)).sort((a, b) => b.pontos - a.pontos);
  const N = lista.length, z = liga.zonas;
  return (
    <section className="cartao">
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="num">#</th>
              <th className="fixa">Clube</th>
              <th className="num">J</th>
              <th className="num">Pts</th>
              <th className="num" title="Pontos projetados no fim">Proj.</th>
              <th className="num" title="Saldo de gols esperado contra o clube médio das 11 ligas, em campo neutro">Força</th>
              <th className="num">Título</th>
              <th className="num">Top {z.topo}</th>
              {z.rebaixa ? <th className="num">Cai</th> : null}
            </tr>
          </thead>
          <tbody>
            {lista.map((t, i) => (
              <Fragment key={t.clube}>
                <tr className={`clicavel ${i < z.topo ? 'zona-topo' : ''} ${z.rebaixa && i >= N - z.rebaixa ? 'zona-queda' : ''}`} onClick={() => setAberto(aberto === t.clube ? null : t.clube)}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><strong>{curto(t.clube)}</strong></td>
                  <td className="num">{t.atual.J}</td>
                  <td className="num">{t.atual.P}</td>
                  <td className="num">{Math.round(t.pontos)}</td>
                  <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                  <CelProb p={t.titulo} />
                  <CelProb p={t.topo} />
                  {z.rebaixa ? <CelProb p={t.rebaixa} /> : null}
                </tr>
                {aberto === t.clube && (
                  <tr className="detalhe">
                    <td colSpan={z.rebaixa ? 9 : 8}><Posicoes pos={t.pos} /></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        Toque num clube para ver a chance de cada posição. {liga.split ? 'Depois de 33 rodadas a liga se divide em duas metades de 6, que jogam mais 5 rodadas; a divisão é simulada. ' : ''}
        {liga.playoffs ? 'Esta liga tem uma fase final (playoffs) que o modelo ainda não simula: os números são da fase de liga. ' : ''}
        {liga.conferencia?.football_data ? `Placares conferidos com o football-data.co.uk (${liga.conferencia.football_data} jogos).` : ''}
      </p>
    </section>
  );
}

function Posicoes({ pos }) {
  const max = Math.max(...pos);
  return (
    <div className="posicoes" aria-label="Chance de cada posição">
      {pos.map((p, i) => (
        <div key={i} className="pos-col" title={`${i + 1}º: ${pct(p)}`}>
          <span className="pos-barra" style={{ height: `${Math.max(2, (p / max) * 48)}px`, opacity: p > 0.005 ? 1 : 0.25 }} />
          <span className="pos-n">{i + 1}</span>
        </div>
      ))}
    </div>
  );
}

const COL_UEFA = [['top8', 'Top 8'], ['oitavas', 'Oitavas'], ['quartas', 'Quartas'], ['semis', 'Semi'], ['final', 'Final'], ['titulo', 'Título']];

function TabelaUefa({ c }) {
  const [ordem, setOrdem] = useState('titulo');
  const lista = [...c.times].sort((a, b) => b[ordem] - a[ordem] || b.atual.P - a.atual.P);
  return (
    <section className="cartao">
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Clube</th>
              <th className="num">Pts</th>
              <th className="num">SG</th>
              <th className="num" title="Posição média no fim da fase de liga">Pos.</th>
              {COL_UEFA.map(([k, r]) => <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>)}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.clube}>
                <td className="fixa"><span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span> <strong>{curto(t.clube)}</strong></td>
                <td className="num">{t.atual.P}</td>
                <td className="num">{sinal(t.atual.GP - t.atual.GC, 0)}</td>
                <td className="num">{decimal(t.pos_media)}</td>
                {COL_UEFA.map(([k]) => <CelProb key={k} p={t[k]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Fase de liga de 36 clubes: os 8 primeiros vão direto às oitavas, do 9º ao 24º jogam o playoff, os outros saem. Mata-mata em ida e
        volta (o mais bem classificado decide em casa), final em campo neutro. Bandeira branca: clube de liga que o modelo não simula, com
        força de partida pelo coeficiente da UEFA.
      </p>
    </section>
  );
}

function Jogos({ c, escolhas, escolher, probSim }) {
  const grupos = useMemo(() => {
    const g = new Map();
    for (const j of c.proximos.slice(0, 40)) {
      if (!g.has(j.data)) g.set(j.data, []);
      g.get(j.data).push(j);
    }
    return [...g.entries()];
  }, [c]);
  return (
    <section className="cartao">
      {escolher && <p className="nota">Toque em vitória, empate ou derrota para fixar o resultado e ver como a tabela muda. Toque de novo para soltar.</p>}
      {grupos.length === 0 && <p className="nota">Nenhum jogo marcado no calendário publicado pela ESPN.</p>}
      {grupos.map(([data, js]) => (
        <div key={data} className="bloco-jogos">
          <h2>{dataCurta(data)}</h2>
          {js.map((j) => {
            const pr = probSim?.[j.id] ?? j.p;
            const Lado = ({ r, children, className }) => escolher
              ? <button className={`res ${className} ${escolhas?.[j.id] === r ? 'fixo' : ''}`} onClick={() => escolher(j.id, r)}>{children}</button>
              : <span className={`res ${className}`}>{children}</span>;
            return (
              <div key={j.id} className="jogo-fut">
                <Lado r="casa" className="casa"><span className="nome">{curto(j.casa)}</span> <span className="p">{pct(pr[0])}</span></Lado>
                <Lado r="empate" className="empate"><span className="p">{pct(pr[1])}</span></Lado>
                <Lado r="fora" className="fora"><span className="p">{pct(pr[2])}</span> <span className="nome">{curto(j.fora)}</span></Lado>
                <span className="gols discreto">{decimal(j.gols[0])} × {decimal(j.gols[1])} gols esperados</span>
              </div>
            );
          })}
        </div>
      ))}
      {c.ultimos.length > 0 && (
        <div className="bloco-jogos">
          <h2>Últimos resultados</h2>
          {c.ultimos.map((r) => (
            <div key={r.id} className="resultado-fut">
              <span className="discreto">{dataCurta(r.data)}</span>
              <span className={r.gc > r.gf ? 'venceu' : ''}>{curto(r.casa)}</span>
              <strong>{r.gc}–{r.gf}</strong>
              <span className={r.gf > r.gc ? 'venceu' : ''}>{curto(r.fora)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Ranking() {
  return (
    <section className="cartao">
      <p className="nota">
        Os 100 clubes mais fortes das 11 ligas e das copas da UEFA, num ranking só. Força é o saldo de gols esperado contra o clube médio
        das 11 ligas, em campo neutro; ataque e defesa são os gols esperados marcados e sofridos nesse jogo.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Clube</th><th className="num">Força</th><th className="num">Ataque</th><th className="num">Defesa</th></tr></thead>
          <tbody>
            {projecao.ranking.map((t, i) => (
              <tr key={t.clube}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span> <strong>{curto(t.clube)}</strong></td>
                <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                <td className="num">{decimal(t.ataque, 2)}</td>
                <td className="num">{decimal(t.defesa, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Modelo() {
  const p = projecao.estado.p;
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        É o motor do simulador do Brasileirão 2027, com os números dele. Cada clube tem um ataque e uma defesa; num jogo, os gols esperados
        de cada lado saem do ataque dele contra a defesa do outro (e da média de gols da competição), e o placar é sorteado por Poisson.
        Depois de cada jogo real, de qualquer competição, ataque e defesa andam na direção da surpresa (alfas
        {' '}{decimal(p.alfa.atk, 2)} e {decimal(p.alfa.def, 2)}). Não entram xG nem índices de terceiros.
      </p>
      <p>
        Como é a mesma força em todo lugar, a Champions, a Europa League e a Conference ligam as ligas: quando o Union St.-Gilloise vence
        um clube inglês, a Pro League inteira sobe um pouco em relação à Premier. O replay começa em 2021-22 e inclui as segundas
        divisões das cinco grandes (de onde vêm os promovidos) e as copas nacionais. Clube de liga não simulada parte do coeficiente da
        UEFA dos últimos cinco anos.
      </p>
      <p>
        O que falta de cada liga e das copas da UEFA é simulado {projecao.n.toLocaleString('pt-BR')} vezes, com a força andando dentro de
        cada simulação. Desempate de cada liga pelo regulamento (saldo ou confronto direto); na Escócia, a divisão depois da 33ª
        rodada. As copas nacionais e a cascata de vagas europeias de 2027-28 ainda não estão na tela.
      </p>
      <h2>Backtest</h2>
      <p>
        Cada jogo previsto com a força da véspera; parâmetros escolhidos com 2022-23 e 2023-24, conferência de 2024-25 em diante. Nas 11
        ligas (8.369 jogos da conferência), perda logarítmica de 0,983, igual à do motor do Brasileirão sem ajuste; nas copas da UEFA
        (2.482 jogos), 0,948 contra 0,976, porque os clubes de fora entram com força de partida pelo país e pelo coeficiente; nas copas
        nacionais, 0,943 contra 0,969. O mercado (odds médias do football-data.co.uk) ainda é melhor: 0,966 contra 0,984 nos mesmos
        4.883 jogos de liga.
      </p>
      <p>
        Dados: placares e calendário da ESPN, conferidos jogo a jogo com o football-data.co.uk; coeficiente de clubes da UEFA. Uma
        competição com jogo encerrado sem placar, ou com placar diferente nas duas fontes, tem a publicação travada.
      </p>
    </section>
  );
}
