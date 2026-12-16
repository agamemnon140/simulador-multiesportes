import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/nfl/projecao.json';
import evolucao from '../../../data/nfl/evolucao.json';
import { CelProb, BarraJogo, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';

const NOMES_TIPO = { REG: 'Semana', WC: 'Wild card', DIV: 'Divisional', CON: 'Final de conferência', SB: 'Super Bowl' };
const N_E_SE = 4000;

export default function NFL() {
  const [vista, setVista] = useState('chances');
  const [escolhas, setEscolhas] = useState({});
  const [qbs, setQbs] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  const mexeu = Object.keys(escolhas).length + Object.keys(qbs).length > 0;

  useEffect(() => {
    if (!mexeu) { setCenario(null); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    worker.current.postMessage({ estado: projecao.estado, jogos: projecao.jogos_temporada, escolhas, qbs, n: N_E_SE, pedido: id });
  }, [escolhas, qbs]);

  const times = useMemo(() => {
    if (!cenario) return projecao.times;
    const porTime = Object.fromEntries(cenario.times.map((t) => [t.time, t]));
    return projecao.times.map((t) => ({ ...t, ...porTime[t.time], base: t }));
  }, [cenario]);

  const limpar = () => { setEscolhas({}); setQbs({}); };

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>NFL {projecao.temporada}</h1>
        <p className="sub">
          Elo com ajuste de quarterback, no modelo do FiveThirtyEight. {projecao.n.toLocaleString('pt-BR')} simulações
          da temporada, com resultados até {dataCurta(projecao.atualizado)}.
        </p>
      </section>

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(escolhas).length} jogo(s) fixado(s)
            {Object.keys(qbs).length ? `, ${Object.keys(qbs).length} QB(s) trocado(s)` : ''}.
          </span>
          <button onClick={limpar}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['jogos', 'Jogos'], ['qbs', 'Quarterbacks'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'chances' && <Chances times={times} cenario={!!cenario} />}
      {vista === 'jogos' && <Jogos escolhas={escolhas} setEscolhas={setEscolhas} qbs={qbs} />}
      {vista === 'qbs' && <Quarterbacks qbs={qbs} setQbs={setQbs} />}
      {vista === 'evolucao' && (
        <Evolucao serie={evolucao} chaves={projecao.times.map((t) => t.time)} campo="titulo" titulo="Chance de título" rotulo={(k) => k} />
      )}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

const COLUNAS = [
  ['vitorias', 'Vitórias'], ['divisao_p', 'Divisão'], ['playoffs', 'Playoffs'], ['bye', 'Bye'],
  ['super_bowl', 'Super Bowl'], ['titulo', 'Título']
];

function Chances({ times, cenario }) {
  const [conf, setConf] = useState('AFC');
  const [ordem, setOrdem] = useState('titulo');
  const lista = times.filter((t) => t.conf === conf).sort((a, b) => b[ordem] - a[ordem] || b.elo - a.elo);
  return (
    <section className="cartao">
      <Segmentado opcoes={[['AFC', 'AFC'], ['NFC', 'NFC']]} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Time</th>
              <th>Campanha</th>
              <th className="num">Elo</th>
              <th>QB titular</th>
              {COLUNAS.map(([k, r]) => (
                <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time}>
                <td className="fixa">
                  <strong>{t.time}</strong> <span className="discreto">{t.divisao.split(' ')[1]}</span>
                </td>
                <td>{t.recorde.v}-{t.recorde.d}{t.recorde.e ? `-${t.recorde.e}` : ''}</td>
                <td className="num">{Math.round(t.elo)}</td>
                <td className="qb">
                  {t.qb ? <>{t.qb.nome} <span className={t.qb.ajuste >= 0 ? 'pos' : 'neg'}>{sinal(t.qb.ajuste, 0)}</span></> : '–'}
                </td>
                <td className="num">{t.vitorias.toFixed(1)}</td>
                {COLUNAS.slice(1).map(([k]) => (
                  <CelProb key={k} p={t[k]} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        O número ao lado do QB é quanto ele soma ou tira do Elo do time em relação ao QB médio do time.
      </p>
    </section>
  );
}

function Jogos({ escolhas, setEscolhas }) {
  const grupos = useMemo(() => {
    const g = new Map();
    for (const j of projecao.proximos) {
      const k = j.tipo === 'REG' ? `Semana ${j.semana}` : NOMES_TIPO[j.tipo];
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(j);
    }
    return [...g.entries()];
  }, []);
  const escolher = (id, lado) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id] === lado) delete n[id]; else n[id] = lado;
    return n;
  });
  const ultimos = projecao.resultados.filter((r) => r.semana === Math.max(...projecao.resultados.map((x) => x.semana)));

  return (
    <section className="cartao">
      <p className="nota">Toque num time para fixar a vitória dele e ver como as chances mudam. Toque de novo para soltar.</p>
      {grupos.map(([nome, jogos]) => (
        <div key={nome} className="bloco-jogos">
          <h2>{nome}</h2>
          {jogos.map((j) => {
            const pFora = 1 - j.prob_elo;
            const fav = j.linha_elo > 0 ? j.casa : j.fora;
            return (
              <div key={j.id} className="jogo">
                <span className="data">{dataCurta(j.data)}</span>
                <button className={`lado ${escolhas[j.id] === 'fora' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'fora')}>
                  <strong>{j.fora}</strong> <span className="discreto">{j.qb_fora}</span>
                  <span className="p">{pct(pFora)}</span>
                </button>
                <BarraJogo pFora={pFora} />
                <button className={`lado casa ${escolhas[j.id] === 'casa' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'casa')}>
                  <span className="p">{pct(j.prob_elo)}</span>
                  <strong>{j.casa}</strong> <span className="discreto">{j.qb_casa}</span>
                </button>
                <span className="linha" title="Linha do Elo e de Las Vegas">
                  {fav} {sinal(-Math.abs(j.linha_elo), 1)}
                  {j.linha_vegas != null && <span className="discreto"> · LV {sinal(-Math.abs(j.linha_vegas), 1)}</span>}
                </span>
              </div>
            );
          })}
        </div>
      ))}
      {ultimos.length > 0 && (
        <div className="bloco-jogos">
          <h2>Últimos resultados (semana {ultimos[0].semana})</h2>
          {ultimos.map((r) => (
            <div key={r.id} className="jogo resultado">
              <span className="data">{dataCurta(r.data)}</span>
              <span className={r.placar_fora > r.placar_casa ? 'venceu' : ''}>{r.fora} {r.placar_fora}</span>
              <span className="discreto">@</span>
              <span className={r.placar_casa > r.placar_fora ? 'venceu' : ''}>{r.casa} {r.placar_casa}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Quarterbacks({ qbs, setQbs }) {
  const titulares = Object.fromEntries(projecao.times.map((t) => [t.time, t.qb?.id]));
  return (
    <section className="cartao">
      <p className="nota">
        Valor de QB do 538: média móvel do desempenho por jogo (passes, jardas, TDs, interceptações, sacks e corridas),
        corrigida pela defesa adversária. Em relação ao QB médio da liga. Troque o titular de um time para ver o efeito nas chances.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="num">#</th><th className="fixa">Quarterback</th><th>Time</th><th className="num">Valor</th><th className="num">Jogos</th><th>Titular no cenário</th></tr>
          </thead>
          <tbody>
            {projecao.qbs.slice(0, 64).map((q, i) => (
              <tr key={q.id}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><strong>{q.nome}</strong></td>
                <td>{q.time}</td>
                <td className={`num ${q.relativo >= 0 ? 'pos' : 'neg'}`}>{sinal(q.relativo)}</td>
                <td className="num">{q.jogos}</td>
                <td>
                  {titulares[q.time] === q.id || qbs[q.time] === q.id ? (
                    <span className="selo">{qbs[q.time] === q.id ? 'escolhido' : 'titular'}</span>
                  ) : q.time ? (
                    <button className="mini" onClick={() => setQbs((s) => ({ ...s, [q.time]: q.id }))}>Pôr de titular</button>
                  ) : null}
                </td>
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
        Cada time tem uma nota Elo que sobe quando ele vence e desce quando perde, mais ou menos conforme a margem e a surpresa
        do resultado (K = {p.k}). Entre temporadas a nota volta 1/3 do caminho para a média. O mandante ganha {p.mando} pontos e, nos
        playoffs, a diferença de Elo vale {p.playoffs}× mais.
      </p>
      <p>
        Por cima do Elo entra o quarterback: cada QB tem um valor móvel tirado das estatísticas de cada jogo, e o time ganha ou perde
        {' '}{p.kQb} pontos de Elo por ponto de diferença entre o titular do dia e o QB médio dele. É por isso que a chance de um time
        despenca quando o titular se machuca.
      </p>
      <p>
        A temporada é simulada {projecao.n.toLocaleString('pt-BR')} vezes. O Elo anda dentro de cada simulação, os desempates
        seguem as regras da NFL e os playoffs têm 7 times por conferência, com reclassificação na rodada divisional.
      </p>
      <p>
        No backtest de 2005 a 2025 (5.698 jogos), o Elo com QB acerta 64,7% dos vencedores, contra 64,4% do Elo puro e 66,6% da linha
        de Las Vegas. Os dados vêm do <a href="https://github.com/nflverse/nflverse-data">nflverse</a>.
      </p>
    </section>
  );
}
