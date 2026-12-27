import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/nfl/projecao.json';
import evolucao from '../../../data/nfl/evolucao.json';
import { CelProb, BarraJogo, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import { simularPlayoffs, probPlayoff } from '../../../engine/nfl/temporada.mjs';
import Escudo, { logoNFL } from '../../comum/Escudo.jsx';
import Impacto from '../../comum/Impacto.jsx';
import Poupa from '../../comum/Poupa.jsx';

const METRICAS = { playoffs: 'playoffs', divisao: 'título da divisão', bye: 'bye (seed 1)' };

const nome = (t) => projecao.times.find((x) => x.time === t)?.nome ?? t;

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
          Elo com ajuste de quarterback. {projecao.n.toLocaleString('pt-BR')} simulações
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
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['playoffs', 'Playoffs'], ['jogos', 'Jogos'], ['temporada', 'Uma temporada'], ['qbs', 'Quarterbacks'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'chances' && <Chances times={times} cenario={!!cenario} />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'playoffs' && <><ChanceSeeds times={times} cenario={!!cenario} /><SimPlayoffs /></>}
      {vista === 'temporada' && <UmaTemporada escolhas={escolhas} qbs={qbs} />}
      {vista === 'jogos' && <Jogos escolhas={escolhas} setEscolhas={setEscolhas} qbs={qbs} />}
      {vista === 'qbs' && <Quarterbacks qbs={qbs} setQbs={setQbs} />}
      {vista === 'evolucao' && (
        <Evolucao serie={evolucao} chaves={projecao.times.map((t) => t.time)} campos={[['titulo', 'Título'], ['playoffs', 'Playoffs']]} rotulo={(k) => k} />
      )}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

// Filtro de conferência das tabelas; 'Todos' mostra a liga inteira.
const CONFS = [['AFC', 'AFC'], ['NFC', 'NFC'], ['Todos', 'Todos']];
const daConf = (conf, c) => conf === 'Todos' || c === conf;

const reg = (a) => `${a[0]}-${a[1]}${a[2] ? `-${a[2]}` : ''}`;

function Classificacao() {
  const [conf, setConf] = useState('AFC');
  const c = projecao.classificacao;
  return (
    <section className="cartao">
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <p className="nota">Só jogos disputados. O número à esquerda é o seed se a temporada acabasse hoje (1 a 4: líderes de divisão; 5 a 7: wild cards).</p>
      {Object.entries(c.divisoes).filter(([d]) => daConf(conf, d.split(' ')[0])).map(([d, linhas]) => (
        <div key={d} className="rolagem">
          <h2 style={{ marginTop: 14 }}>{d}</h2>
          <table className="tabela">
            <thead>
              <tr><th className="num">Seed</th><th className="fixa">Time</th><th className="num">V</th><th className="num">D</th><th className="num">E</th><th className="num">%</th>
                <th>Casa</th><th>Fora</th><th>Div.</th><th>Conf.</th><th className="num">PP</th><th className="num">PC</th><th className="num">Saldo</th><th>Seq.</th></tr>
            </thead>
            <tbody>
              {linhas.map((r) => (
                <tr key={r.time} className={r.seed ? 'zona-boa' : ''}>
                  <td className="num">{r.seed ?? ''}</td>
                  <td className="fixa"><Escudo src={logoNFL(r.time)} /><strong>{r.time}</strong> <span className="discreto">{r.nome}</span></td>
                  <td className="num">{r.v}</td><td className="num">{r.d}</td><td className="num">{r.e}</td>
                  <td className="num">{r.pct.toFixed(3).replace(/^0/, '')}</td>
                  <td>{reg(r.casa)}</td><td>{reg(r.fora)}</td><td>{reg(r.div)}</td><td>{reg(r.conf)}</td>
                  <td className="num">{r.pp}</td><td className="num">{r.pc}</td>
                  <td className={`num ${r.pp - r.pc >= 0 ? 'pos' : 'neg'}`}>{sinal(r.pp - r.pc, 0)}</td>
                  <td>{r.seq}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

const FASES = { WC: 'Wild card', DIV: 'Divisional', CON: 'Final de conferência', SB: 'Super Bowl' };

function UmaTemporada({ escolhas, qbs }) {
  const [semente, setSemente] = useState(() => Math.floor(Math.random() * 1e9));
  const [r, setR] = useState(null);
  const worker = useRef(null);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setR(data.rastro);
    worker.current.postMessage({ estado: projecao.estado, jogos: projecao.jogos_temporada, escolhas, qbs, n: 1, rastro: true, semente });
  }, [semente]);
  const [conf, setConf] = useState('AFC');
  return (
    <section className="cartao">
      <p className="nota">
        Uma temporada sorteada, do próximo jogo ao Super Bowl. É um dos futuros possíveis, não o mais provável: as chances saem de
        {' '}{projecao.n.toLocaleString('pt-BR')} destas. Respeita o seu cenário de "e se".
      </p>
      <button className="botao" onClick={() => setSemente(Math.floor(Math.random() * 1e9))}>Sortear outra temporada</button>
      {r && (
        <>
          <div className="campeao">🏆 Campeão: <Escudo src={logoNFL(r.campeao)} tam={24} /><strong>{nome(r.campeao)}</strong></div>
          <h2>Playoffs</h2>
          <div className="chave">
            {['WC', 'DIV', 'CON', 'SB'].map((f) => (
              <div key={f} className="fase">
                <h3>{FASES[f]}</h3>
                {r.mata_mata.filter((j) => j.fase === f).map((j) => (
                  <div key={j.casa + j.fora} className="confronto">
                    <span className={j.vencedor === j.fora ? 'venceu' : ''}><Escudo src={logoNFL(j.fora)} tam={16} />{j.fora}</span>
                    <span className="discreto">{Math.abs(j.margem)} pts</span>
                    <span className={j.vencedor === j.casa ? 'venceu' : ''}><Escudo src={logoNFL(j.casa)} tam={16} />{j.casa}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <h2>Classificação final</h2>
          <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
          <div className="grade-divisoes">
            {Object.entries(r.divisoes).filter(([d]) => daConf(conf, d.split(' ')[0])).map(([d, l]) => (
              <table key={d} className="tabela">
                <thead><tr><th>{conf === 'Todos' ? d : d.split(' ')[1]}</th><th className="num">V-D</th><th className="num">Seed</th></tr></thead>
                <tbody>
                  {l.map((t) => (
                    <tr key={t}>
                      <td><Escudo src={logoNFL(t)} tam={16} /><strong>{t}</strong></td>
                      <td className="num">{r.tabela[t].v}-{r.tabela[t].d}{r.tabela[t].e ? `-${r.tabela[t].e}` : ''}</td>
                      <td className="num">{(r.seeds[d.split(' ')[0]].indexOf(t) + 1 || 99) <= 7 ? r.seeds[d.split(' ')[0]].indexOf(t) + 1 : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const COLUNAS = [
  ['vitorias', 'Vitórias'], ['divisao_p', 'Divisão'], ['playoffs', 'Playoffs'], ['bye', 'Bye'],
  ['super_bowl', 'Super Bowl'], ['titulo', 'Título']
];

function Chances({ times, cenario }) {
  const [conf, setConf] = useState('AFC');
  const [ordem, setOrdem] = useState('titulo');
  const lista = times.filter((t) => daConf(conf, t.conf)).sort((a, b) => b[ordem] - a[ordem] || b.elo - a.elo);
  return (
    <section className="cartao">
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Time</th>
              <th>Campanha</th>
              <th className="num">Elo</th>
              {COLUNAS.map(([k, r]) => (
                <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time}>
                <td className="fixa">
                  <strong>{t.time}</strong> <span className="discreto">{conf === 'Todos' ? t.divisao : t.divisao.split(' ')[1]}</span>
                </td>
                <td>{t.recorde.v}-{t.recorde.d}{t.recorde.e ? `-${t.recorde.e}` : ''}</td>
                <td className="num">{Math.round(t.elo)}</td>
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
        O Elo já inclui o QB titular; o valor de cada QB está em Quarterbacks.
      </p>
    </section>
  );
}

// Simulador da chave: escolha quem fica em cada seed (começa com os seeds se a temporada
// acabasse hoje), fixe vencedores clicando nos times e veja as chances de cada um.
const QBS_TITULARES = Object.fromEntries(projecao.times.filter((t) => t.qb?.id).map((t) => [t.time, t.qb.id]));

function seedsMaisProvaveis() {
  const out = {};
  for (const c of ['AFC', 'NFC']) {
    const usados = new Set();
    out[c] = [];
    for (let i = 0; i < 7; i++) {
      const t = projecao.times.filter((x) => x.conf === c && !usados.has(x.time)).sort((a, b) => b.seeds[i] - a.seeds[i])[0];
      usados.add(t.time);
      out[c].push(t.time);
    }
  }
  return out;
}

// Chance de cada time terminar em cada seed (simulação da temporada inteira).
function ChanceSeeds({ times, cenario }) {
  const [conf, setConf] = useState('AFC');
  const lista = times.filter((t) => daConf(conf, t.conf) && t.playoffs > 0.0005)
    .sort((a, b) => b.seeds.reduce((s, p, i) => s + p * (7 - i), 0) - a.seeds.reduce((s, p, i) => s + p * (7 - i), 0));
  return (
    <section className="cartao">
      <h2>Chance de cada seed</h2>
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Time</th><th>Campanha</th>
              {[1, 2, 3, 4, 5, 6, 7].map((i) => <th key={i} className="num">{i}º</th>)}
              <th className="num">Fora</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time}>
                <td className="fixa"><Escudo src={logoNFL(t.time)} /><strong>{t.time}</strong></td>
                <td>{t.recorde.v}-{t.recorde.d}{t.recorde.e ? `-${t.recorde.e}` : ''}</td>
                {t.seeds.map((p, i) => <CelProb key={i} p={p} />)}
                <td className="num discreto">{pct(1 - t.playoffs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário (jogos fixados em Jogos e QBs trocados). ' : ''}
        Seeds 1 a 4 são os campeões de divisão; 5 a 7, os wild cards. Só o seed 1 folga na primeira rodada.
      </p>
    </section>
  );
}

function SimPlayoffs() {
  const deHoje = projecao.classificacao.seeds;
  const [seeds, setSeeds] = useState(deHoje);
  const [escolhas, setEscolhas] = useState({});
  const chances = useMemo(() => simularPlayoffs(projecao.estado, seeds, { n: 20000, escolhas, qbs: QBS_TITULARES }), [seeds, escolhas]);

  const trocar = (c, i, t) => {
    const novo = [...seeds[c]];
    const j = novo.indexOf(t);
    if (j >= 0) novo[j] = novo[i];
    novo[i] = t;
    setSeeds({ ...seeds, [c]: novo });
    setEscolhas({});
  };
  const fixar = (id, lado) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id] === lado) delete n[id]; else n[id] = lado;
    return n;
  });

  // Chave com o que já está decidido pelas escolhas; rodada sem todos os times fica "a definir".
  const idJogo = (tipo, casa, fora) => `PO_${tipo}_${casa}_${fora}`;
  const vencedor = (tipo, casa, fora) => {
    const e = escolhas[idJogo(tipo, casa, fora)];
    return e === 'casa' ? casa : e === 'fora' ? fora : null;
  };
  const rodadas = { AFC: {}, NFC: {} };
  const finalistas = {};
  for (const c of ['AFC', 'NFC']) {
    const s = seeds[c];
    const seed = (t) => s.indexOf(t);
    const wc = [[s[1], s[6]], [s[2], s[5]], [s[3], s[4]]];
    rodadas[c].WC = wc;
    const vWc = wc.map(([a, b]) => vencedor('WC', a, b));
    if (vWc.every(Boolean)) {
      const v = [s[0], ...vWc].sort((a, b) => seed(a) - seed(b));
      const div = [[v[0], v[3]], [v[1], v[2]]];
      rodadas[c].DIV = div;
      const vDiv = div.map(([a, b]) => vencedor('DIV', a, b));
      if (vDiv.every(Boolean)) {
        const [a, b] = vDiv.sort((x, y) => seed(x) - seed(y));
        rodadas[c].CON = [[a, b]];
        finalistas[c] = vencedor('CON', a, b);
      }
    }
  }
  const sb = finalistas.AFC && finalistas.NFC ? [finalistas.AFC, finalistas.NFC] : null;

  const Jogo = ({ tipo, casa, fora }) => {
    const id = idJogo(tipo, casa, fora);
    const p = probPlayoff(projecao.estado, casa, fora, tipo, QBS_TITULARES);
    return (
      <div className="confronto">
        <button className={`mini ${escolhas[id] === 'fora' ? 'fixo' : ''}`} onClick={() => fixar(id, 'fora')}><Escudo src={logoNFL(fora)} tam={16} />{fora} {pct(1 - p)}</button>
        <button className={`mini ${escolhas[id] === 'casa' ? 'fixo' : ''}`} onClick={() => fixar(id, 'casa')}><Escudo src={logoNFL(casa)} tam={16} />{casa} {pct(p)}</button>
      </div>
    );
  };
  const Fase = ({ titulo, jogos, tipo }) => (
    <div className="fase">
      <h3>{titulo}</h3>
      {jogos ? jogos.map(([a, b]) => <Jogo key={a + b} tipo={tipo} casa={a} fora={b} />) : <p className="discreto">a definir</p>}
    </div>
  );
  const opcoes = (c) => projecao.times.filter((t) => t.conf === c).sort((a, b) => a.time.localeCompare(b.time));

  return (
    <section className="cartao">
      <p className="sub">
        Monte a chave: escolha o time de cada seed e clique num time para fixá-lo como vencedor. As chances usam o Elo de hoje
        com o QB titular, {(20000).toLocaleString('pt-BR')} simulações.
      </p>
      <div className="fichas">
        <button onClick={() => { setSeeds(deHoje); setEscolhas({}); }}>Seeds de hoje</button>
        <button onClick={() => { setSeeds(seedsMaisProvaveis()); setEscolhas({}); }}>Seeds mais prováveis</button>
        {Object.keys(escolhas).length > 0 && <button onClick={() => setEscolhas({})}>Desfazer vencedores</button>}
      </div>
      {['AFC', 'NFC'].map((c) => (
        <div key={c}>
          <h2 style={{ marginTop: 16 }}>{c}</h2>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th>Seed</th><th className="fixa">Time</th><th className="num">Divisional</th><th className="num">Final conf.</th><th className="num">Super Bowl</th><th className="num">Título</th></tr></thead>
              <tbody>
                {seeds[c].map((t, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td className="fixa">
                      <Escudo src={logoNFL(t)} />
                      <select value={t} onChange={(ev) => trocar(c, i, ev.target.value)}>
                        {opcoes(c).map((x) => <option key={x.time} value={x.time}>{x.time}</option>)}
                      </select>
                    </td>
                    <CelProb p={chances[t].divisional} />
                    <CelProb p={chances[t].final_conf} />
                    <CelProb p={chances[t].super_bowl} />
                    <CelProb p={chances[t].titulo} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="chave" style={{ marginTop: 10 }}>
            <Fase titulo="Wild card" jogos={rodadas[c].WC} tipo="WC" />
            <Fase titulo="Divisional" jogos={rodadas[c].DIV} tipo="DIV" />
            <Fase titulo="Final de conferência" jogos={rodadas[c].CON} tipo="CON" />
            <div className="fase"><h3>Bye</h3><div className="confronto"><span><Escudo src={logoNFL(seeds[c][0])} tam={16} />{seeds[c][0]}</span></div></div>
          </div>
        </div>
      ))}
      <h2 style={{ marginTop: 16 }}>Super Bowl</h2>
      <div className="chave"><Fase titulo="Campo neutro" jogos={sb ? [sb] : null} tipo="SB" /></div>
      <p className="nota">
        Na rodada divisional o seed 1 enfrenta o pior seed que sobrou (reclassificação). O Elo anda dentro de cada simulação, então
        quem vence com folga chega mais forte à rodada seguinte.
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
      <p className="nota">
        Toque num time para fixar a vitória dele e ver como as chances mudam. Toque de novo para soltar. Embaixo de cada jogo, a
        chance dos times que mais dependem dele (playoffs, título da divisão ou bye, o que mais muda para cada um) hoje e em cada
        resultado, na projeção publicada.
      </p>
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
                  <Escudo src={logoNFL(j.fora)} /><strong>{j.fora}</strong> <span className="discreto">{j.qb_fora}</span>
                  <span className="p">{pct(pFora)}</span>
                </button>
                <BarraJogo pFora={pFora} />
                <button className={`lado casa ${escolhas[j.id] === 'casa' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'casa')}>
                  <span className="p">{pct(j.prob_elo)}</span>
                  <Escudo src={logoNFL(j.casa)} /><strong>{j.casa}</strong> <span className="discreto">{j.qb_casa}</span>
                </button>
                <span className="linha" title="Linha do Elo e de Las Vegas">
                  {fav} {sinal(-Math.abs(j.linha_elo), 1)}
                  {j.linha_vegas != null && <span className="discreto"> · LV {sinal(-Math.abs(j.linha_vegas), 1)}</span>}
                </span>
                <Poupa travado={j.travado} casa={j.casa} fora={j.fora} posicao="o seed garantido" />
                <Impacto impacto={j.impacto} colunas={[[1, `${j.fora} vence`], [0, `${j.casa} vence`]]} metricas={METRICAS} />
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
              <span className={r.placar_fora > r.placar_casa ? 'venceu' : ''}><Escudo src={logoNFL(r.fora)} tam={16} />{r.fora} {r.placar_fora}</span>
              <span className="discreto">@</span>
              <span className={r.placar_casa > r.placar_fora ? 'venceu' : ''}><Escudo src={logoNFL(r.casa)} tam={16} />{r.casa} {r.placar_casa}</span>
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
      {p.travado > 0 && (
        <p>
          Quem chega a uma semana com o seed já garantido costuma poupar titulares: de 2002 a 2025, rendeu cerca de{' '}
          {Math.round(p.travado / p.pontosPorElo)} pontos a menos que o previsto, e a linha de Las Vegas desconta quase o mesmo. O modelo
          tira {p.travado} pontos de Elo desse time ({p.travadoQb} se o reserva já foi anunciado) em cada simulação em que isso
          acontece. Time eliminado não perde nada, porque no histórico ele quase não cai.
        </p>
      )}
      <p>
        No backtest de 2005 a 2025 (5.698 jogos), o Elo com QB acerta 64,9% dos vencedores, contra 64,5% do Elo puro e 66,6% da linha
        de Las Vegas. Os dados vêm do <a href="https://github.com/nflverse/nflverse-data">nflverse</a>.
      </p>
    </section>
  );
}
