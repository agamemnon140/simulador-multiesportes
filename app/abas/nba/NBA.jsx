import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/nba/projecao.json';
import evolucao from '../../../data/nba/evolucao.json';
import { CelProb, BarraJogo, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import Escudo, { logoNBA } from '../../comum/Escudo.jsx';
import Impacto from '../../comum/Impacto.jsx';
import Poupa from '../../comum/Poupa.jsx';

const METRICAS = { playoffs: 'playoffs', top6: 'top 6 (sem play-in)' };
import { simularChave, probSerie, probJogo, idSerie } from '../../../engine/nba/chave.mjs';

const N_E_SE = 3000;
const sigla = Object.fromEntries(projecao.times.map((t) => [t.time, t.sigla]));
const temporadaTxt = `${projecao.temporada - 1}-${String(projecao.temporada).slice(2)}`;

export default function NBA() {
  const [vista, setVista] = useState('chances');
  const [escolhas, setEscolhas] = useState({});
  const [tirados, setTirados] = useState([]);
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);
  const mexeu = Object.keys(escolhas).length + tirados.length > 0;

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
    worker.current.postMessage({ estado: projecao.estado, jogos: projecao.jogos_temporada, escolhas, tirados, n: N_E_SE, pedido: id });
  }, [escolhas, tirados]);

  const times = useMemo(() => {
    if (!cenario) return projecao.times;
    const por = Object.fromEntries(cenario.times.map((t) => [t.time, t]));
    return projecao.times.map((t) => ({ ...t, ...por[t.time] }));
  }, [cenario]);

  const alternarJogador = (a) => setTirados((l) => (l.includes(a) ? l.filter((x) => x !== a) : [...l, a]));

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>NBA {temporadaTxt}</h1>
        <p className="sub">
          Elo do time misturado a uma nota por jogador tirada do box score, com a rotação projetada e a lista de
          lesões. {projecao.n.toLocaleString('pt-BR')} simulações, com resultados até {dataCurta(projecao.atualizado)}.
        </p>
      </section>

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(escolhas).length} jogo(s) fixado(s)
            {tirados.length ? `, ${tirados.length} jogador(es) fora` : ''}.
          </span>
          <button onClick={() => { setEscolhas({}); setTirados([]); }}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['playoffs', 'Playoffs'], ['jogos', 'Jogos'], ['temporada', 'Uma temporada'], ['elencos', 'Elencos'], ['jogadores', 'Jogadores'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />
      {vista === 'chances' && <Chances times={times} cenario={!!cenario} />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'playoffs' && <><ChanceSeeds times={times} cenario={!!cenario} /><SimChave /></>}
      {vista === 'temporada' && <UmaTemporada escolhas={escolhas} tirados={tirados} />}
      {vista === 'jogos' && <Jogos escolhas={escolhas} setEscolhas={setEscolhas} />}
      {vista === 'elencos' && <Elencos tirados={tirados} alternar={alternarJogador} />}
      {vista === 'jogadores' && <Jogadores />}
      {vista === 'evolucao' && (
        <Evolucao serie={evolucao} chaves={projecao.times.map((t) => t.sigla)} campos={[['titulo', 'Título'], ['playoffs', 'Playoffs']]} rotulo={(k) => k} />
      )}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

// Filtro de conferência das tabelas; 'Todos' mostra a liga inteira.
const CONFS = [['Leste', 'Leste'], ['Oeste', 'Oeste'], ['Todos', 'Todos']];
const daConf = (conf, c) => conf === 'Todos' || c === conf;

// Liga inteira por aproveitamento; a faixa (playoffs/play-in) segue a posição na própria conferência
// e JA passa a contar a partir do melhor time da liga.
function linhasDaLiga() {
  const todas = ['Leste', 'Oeste'].flatMap((c) => projecao.classificacao[c].map((r, i) => ({ ...r, posConf: i })));
  todas.sort((a, b) => b.pct - a.pct || (b.pp - b.pc) - (a.pp - a.pc));
  const l = todas[0];
  return todas.map((r) => ({ ...r, atras: (l.v - r.v + r.d - l.d) / 2 }));
}

const vd = (a) => `${a[0]}-${a[1]}`;

function Classificacao() {
  const [conf, setConf] = useState('Leste');
  const linhas = conf === 'Todos' ? linhasDaLiga() : projecao.classificacao[conf].map((r, i) => ({ ...r, posConf: i }));
  return (
    <section className="cartao">
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="num">#</th><th className="fixa">Time</th><th className="num">V</th><th className="num">D</th><th className="num">%</th><th className="num">JA</th>
              <th>Casa</th><th>Fora</th><th>Conf.</th><th>Últ. 10</th><th>Seq.</th><th className="num">Saldo</th></tr>
          </thead>
          <tbody>
            {linhas.map((r, i) => (
              <tr key={r.time} className={r.posConf < 6 ? 'zona-boa' : r.posConf < 10 ? 'zona-media' : ''}>
                <td className="num">{i + 1}</td>
                <td className="fixa"><Escudo src={logoNBA(r.sigla)} /><strong>{r.sigla}</strong> <span className="discreto">{r.nome}</span></td>
                <td className="num">{r.v}</td><td className="num">{r.d}</td>
                <td className="num">{r.pct.toFixed(3).replace(/^0/, '')}</td>
                <td className="num">{r.atras ? r.atras.toFixed(1) : '–'}</td>
                <td>{vd(r.casa)}</td><td>{vd(r.fora)}</td><td>{vd(r.conf)}</td><td>{vd(r.u10)}</td><td>{r.seq}</td>
                <td className={`num ${r.pp - r.pc >= 0 ? 'pos' : 'neg'}`}>{sinal((r.pp - r.pc) / Math.max(1, r.v + r.d))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">Só jogos disputados. JA: jogos atrás do líder. Saldo por jogo. Faixa laranja: 1º a 6º da conferência (playoffs direto); cinza: 7º a 10º (play-in).{conf === 'Todos' ? ' Em Todos, JA conta do melhor time da liga.' : ''} A final da Copa da NBA não conta.</p>
    </section>
  );
}

function UmaTemporada({ escolhas, tirados }) {
  const [semente, setSemente] = useState(() => Math.floor(Math.random() * 1e9));
  const [r, setR] = useState(null);
  const worker = useRef(null);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setR(data.rastro);
    worker.current.postMessage({ estado: projecao.estado, jogos: projecao.jogos_temporada, escolhas, tirados, n: 1, rastro: true, semente });
  }, [semente]);
  const nome = (t) => projecao.times.find((x) => x.time === t)?.nome ?? t;
  const fases = r ? [...new Set(r.mata_mata.map((x) => x.fase))] : [];
  return (
    <section className="cartao">
      <p className="nota">
        Uma temporada sorteada, do próximo jogo às Finais. É um dos futuros possíveis, não o mais provável: as chances saem de
        {' '}{projecao.n.toLocaleString('pt-BR')} destas. Respeita o seu cenário de "e se".
      </p>
      <button className="botao" onClick={() => setSemente(Math.floor(Math.random() * 1e9))}>Sortear outra temporada</button>
      {r && (
        <>
          <div className="campeao">🏆 Campeão: <Escudo src={logoNBA(sigla[r.campeao])} tam={24} /><strong>{nome(r.campeao)}</strong></div>
          <div className="chave chave-nba">
            {fases.map((f) => (
              <div key={f} className="fase">
                <h3>{f}</h3>
                {r.mata_mata.filter((x) => x.fase === f).map((x, i) => x.serie ? (
                  <div key={i} className="confronto">
                    <span className={x.vencedor === x.alto ? 'venceu' : ''}><Escudo src={logoNBA(sigla[x.alto])} tam={16} />{sigla[x.alto]}</span>
                    <span className="discreto">{x.placar}</span>
                    <span className={x.vencedor === x.baixo ? 'venceu' : ''}><Escudo src={logoNBA(sigla[x.baixo])} tam={16} />{sigla[x.baixo]}</span>
                  </div>
                ) : (
                  <div key={i} className="confronto">
                    <span className={x.vencedor === x.fora ? 'venceu' : ''}><Escudo src={logoNBA(sigla[x.fora])} tam={16} />{sigla[x.fora]}</span>
                    <span className="discreto">{Math.abs(x.margem)} pts</span>
                    <span className={x.vencedor === x.casa ? 'venceu' : ''}><Escudo src={logoNBA(sigla[x.casa])} tam={16} />{sigla[x.casa]}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <h2>Classificação final</h2>
          <div className="grade-divisoes">
            {['Leste', 'Oeste'].map((c) => (
              <table key={c} className="tabela">
                <thead><tr><th className="num">#</th><th>{c}</th><th className="num">V-D</th></tr></thead>
                <tbody>
                  {r.ordens[c].map((t, i) => (
                    <tr key={t} className={r.posConf < 6 ? 'zona-boa' : r.posConf < 10 ? 'zona-media' : ''}>
                      <td className="num">{i + 1}</td><td><Escudo src={logoNBA(sigla[t])} tam={16} /><strong>{sigla[t]}</strong></td>
                      <td className="num">{r.tabela[t].v}-{82 - r.tabela[t].v}</td>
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

const COLUNAS = [['vitorias', 'Vitórias'], ['top6', 'Top 6'], ['playoffs', 'Playoffs'], ['final_conf', 'Final conf.'], ['final', 'Final'], ['titulo', 'Título']];

function Chances({ times, cenario }) {
  const [conf, setConf] = useState('Leste');
  const [ordem, setOrdem] = useState('titulo');
  const lista = times.filter((t) => daConf(conf, t.conf)).sort((a, b) => b[ordem] - a[ordem] || b.vitorias - a.vitorias);
  return (
    <section className="cartao">
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Time</th><th>Campanha</th><th className="num">Elo</th><th className="num" title="Saldo esperado por 48 minutos com a rotação de agora">Força</th>
              {COLUNAS.map(([k, r]) => <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>)}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time}>
                <td className="fixa"><Escudo src={logoNBA(t.sigla)} /><strong>{t.sigla}</strong>{conf === 'Todos' && <span className="discreto"> {t.conf}</span>}</td>
                <td>{t.recorde.v}-{t.recorde.d}</td>
                <td className="num">{Math.round(t.elo)}</td>
                <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca)}</td>
                <td className="num">{t.vitorias.toFixed(1)}</td>
                {COLUNAS.slice(1).map(([k]) => <CelProb key={k} p={t[k]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        Força: saldo de pontos por 48 minutos esperado com a rotação de agora, sem quem está fora. Top 6 entra direto nos playoffs;
        do 7º ao 10º joga o play-in.
      </p>
    </section>
  );
}

function Jogos({ escolhas, setEscolhas }) {
  const porDia = useMemo(() => {
    const g = new Map();
    for (const j of projecao.proximos.slice(0, 60)) {
      if (!g.has(j.data)) g.set(j.data, []);
      g.get(j.data).push(j);
    }
    return [...g.entries()];
  }, []);
  const escolher = (id, lado) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id] === lado) delete n[id]; else n[id] = lado;
    return n;
  });
  return (
    <section className="cartao">
      <p className="nota">Toque num time para fixar a vitória dele. Os jogos dos próximos 7 dias já contam com os desfalques da lista de lesões.
        Embaixo de cada jogo, a chance de playoffs (ou de ficar no top 6, fugindo do play-in) dos times que mais dependem dele, hoje e
        em cada resultado.</p>
      {porDia.map(([dia, jogos]) => (
        <div key={dia} className="bloco-jogos">
          <h2>{dataCurta(dia)}</h2>
          {jogos.map((j) => {
            const pFora = 1 - j.prob;
            return (
              <div key={j.id} className="jogo">
                <span className="data">{j.nota ? <span title={j.nota}>Copa</span> : ''}</span>
                <button className={`lado ${escolhas[j.id] === 'fora' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'fora')}>
                  <Escudo src={logoNBA(sigla[j.fora])} /><strong>{sigla[j.fora]}</strong><span className="p">{pct(pFora)}</span>
                </button>
                <BarraJogo pFora={pFora} />
                <button className={`lado casa ${escolhas[j.id] === 'casa' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'casa')}>
                  <span className="p">{pct(j.prob)}</span><Escudo src={logoNBA(sigla[j.casa])} /><strong>{sigla[j.casa]}</strong>
                </button>
                <span className="linha">{j.linha > 0 ? sigla[j.casa] : sigla[j.fora]} {sinal(-Math.abs(j.linha))}</span>
                <Poupa travado={j.travado} casa={sigla[j.casa]} fora={sigla[j.fora]} posicao="a posição garantida" />
                <Impacto impacto={j.impacto} colunas={[[1, `${sigla[j.fora]} vence`], [0, `${sigla[j.casa]} vence`]]} metricas={METRICAS} nome={(t) => sigla[t] ?? t} />
              </div>
            );
          })}
        </div>
      ))}
      <div className="bloco-jogos">
        <h2>Últimos resultados</h2>
        {projecao.resultados.slice(-15).reverse().map((r) => (
          <div key={r.id} className="jogo resultado">
            <span className="data">{dataCurta(r.data)}</span>
            <span className={r.placar_fora > r.placar_casa ? 'venceu' : ''}><Escudo src={logoNBA(sigla[r.fora])} tam={16} />{sigla[r.fora]} {r.placar_fora}</span>
            <span className="discreto">@</span>
            <span className={r.placar_casa > r.placar_fora ? 'venceu' : ''}><Escudo src={logoNBA(sigla[r.casa])} tam={16} />{sigla[r.casa]} {r.placar_casa}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// "Fora até 18/01", "Fora da temporada", "Dúvida".
function situacao(l) {
  if (l.volta_prevista === 'fim') return 'Fora da temporada';
  if (l.status === 'Day-To-Day' && (!l.volta_prevista || l.volta_prevista <= (projecao.lesoes_em ?? '').slice(0, 10))) return 'Dúvida';
  return l.volta_prevista ? `Fora até ${dataCurta(l.volta_prevista)}` : 'Fora';
}

function Elencos({ tirados, alternar }) {
  const ordenados = [...projecao.times].sort((a, b) => a.sigla.localeCompare(b.sigla));
  const [time, setTime] = useState(ordenados[0].time);
  const t = projecao.times.find((x) => x.time === time);
  return (
    <section className="cartao">
      <div className="fichas">
        {ordenados.map((x) => <button key={x.time} className={x.time === time ? 'ativo' : ''} onClick={() => setTime(x.time)}>{x.sigla}</button>)}
      </div>
      <h2 style={{ marginTop: 14 }}><Escudo src={logoNBA(t.sigla)} tam={28} />{t.nome}</h2>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Jogador</th><th className="num">Min. proj.</th><th className="num">Nota</th><th>Situação</th><th>E se</th></tr></thead>
          <tbody>
            {t.rotacao.map((r) => {
              const les = t.lesoes.find((l) => l.atleta === r.atleta);
              const fora = tirados.includes(r.atleta);
              return (
                <tr key={r.atleta} style={{ opacity: fora || r.fora ? 0.55 : 1 }}>
                  <td className="fixa"><strong>{r.nome}</strong></td>
                  <td className="num">{r.min.toFixed(0)}</td>
                  <td className={`num ${r.nota >= 0 ? 'pos' : 'neg'}`}>{sinal(r.nota)}</td>
                  <td className="discreto" title={les?.nota}>{les ? situacao(les) : ''}</td>
                  <td><button className="mini" onClick={() => alternar(r.atleta)}>{fora ? 'Voltar' : 'Tirar'}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {t.lesoes.length > 0 && (
        <ul className="nota">
          {t.lesoes.map((l) => <li key={l.atleta}><strong>{l.nome}</strong> ({situacao(l)}; nota de {dataCurta(l.data)}): {l.nota}</li>)}
        </ul>
      )}
      <p className="nota">
        Nota: saldo por 48 minutos que o jogador produz em quadra, tirado do box score. Minutos projetados: média recente no time.
        "Tirar" deixa o jogador fora do resto da temporada no seu cenário. A volta prevista sai do prazo escrito na nota da ESPN (reavaliação e "pelo menos" ganham 25% de folga; sem prazo, 7 dias; ruptura de Aquiles ou LCA, fim da temporada). Lesões segundo a ESPN, em {dataCurta(projecao.lesoes_em?.slice(0, 10))}.
      </p>
    </section>
  );
}

function Jogadores() {
  return (
    <section className="cartao">
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Jogador</th><th>Time</th><th className="num">Minutos</th><th className="num">Nota</th></tr></thead>
          <tbody>
            {projecao.jogadores.slice(0, 100).map((j, i) => (
              <tr key={j.atleta}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><strong>{j.nome}</strong></td>
                <td>{j.sigla}</td>
                <td className="num">{j.min}</td>
                <td className={`num ${j.nota >= 0 ? 'pos' : 'neg'}`}>{sinal(j.nota)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">Jogadores com 200 minutos ou mais na temporada. Com poucos minutos, a nota ainda pesa a da temporada anterior.</p>
    </section>
  );
}

function Modelo() {
  const p = projecao.estado.elo.p;
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        A base é o Elo da NBA do FiveThirtyEight: cada time tem uma nota que anda com cada resultado, conforme a margem e a surpresa
        (K = {p.k}), o mandante ganha {p.mando} pontos e {p.manter * 100}% da nota passa de uma temporada para a outra.
      </p>
      <p>
        Por cima entra uma nota por jogador, no espírito do BPM: uma soma ponderada das estatísticas de box score por 48 minutos, com os
        pesos ajustados para prever o saldo do time enquanto o jogador está em quadra. A força do time é a média dessas notas ponderada
        pelos minutos projetados, sem quem está fora pela lista de lesões (cada um volta na data prevista pela nota da ESPN). A diferença
        do jogo é {p.pesoElo} × Elo + {p.eloPorForca} × força + mando.
      </p>
      <p>
        Por fim, um ajuste por time aprende o que os resultados mostram além do Elo e dos jogadores, como uma defesa que o box score não
        vê: ele anda com o erro da previsão completa (K = {p.kResiduo}) e {p.manterResiduo * 100}% dele passa para a temporada seguinte.
      </p>
      {p.travado > 0 && (
        <p>
          Na reta final, quem já não pode mudar de posição na conferência costuma poupar titulares: rendeu de 6 a 7 pontos a menos que o
          previsto. O modelo tira {p.travado} pontos de Elo desse time em cada simulação em que isso acontece.
        </p>
      )}
      <p>
        A temporada é simulada {projecao.n.toLocaleString('pt-BR')} vezes, com o Elo andando dentro de cada simulação, o play-in do 7º ao
        10º e playoffs em melhor de sete. Os dados vêm da API pública da ESPN, porque os servidores da NBA recusam acesso de nuvem.
      </p>
    </section>
  );
}

// ---- Playoffs: chance de cada seed e simulador da chave ----
const porId = Object.fromEntries(projecao.times.map((t) => [t.time, t]));
const siglaDe = (id) => porId[id]?.sigla ?? id;
const Time = ({ id, tam = 16 }) => <><Escudo src={logoNBA(siglaDe(id))} tam={tam} />{siglaDe(id)}</>;

function ChanceSeeds({ times, cenario }) {
  const [conf, setConf] = useState('Leste');
  const peso = (t) => t.seeds.slice(0, 10).reduce((s, p, i) => s + p * (10 - i), 0);
  const lista = times.filter((t) => daConf(conf, t.conf)).sort((a, b) => peso(b) - peso(a));
  return (
    <section className="cartao">
      <h2>Chance de cada seed</h2>
      <Segmentado opcoes={CONFS} valor={conf} mudar={setConf} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Time</th><th>Campanha</th>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => <th key={i} className="num">{i}º</th>)}
              <th className="num">Fora</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time}>
                <td className="fixa"><strong><Time id={t.time} /></strong></td>
                <td>{t.recorde.v}-{t.recorde.d}</td>
                {t.seeds.slice(0, 10).map((p, i) => <CelProb key={i} p={p} />)}
                <td className="num discreto">{pct(1 - t.seeds.slice(0, 10).reduce((s, p) => s + p, 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário. ' : ''}
        Do 1º ao 6º entra direto nos playoffs; do 7º ao 10º vai para o play-in.
      </p>
    </section>
  );
}

function SimChave() {
  const forca = useMemo(() => Object.fromEntries(projecao.times.map((t) => [t.time, t.forca_playoff ?? t.forca_cheio])), []);
  const vitorias = useMemo(() => Object.fromEntries(projecao.times.map((t) => [t.time, t.vitorias])), []);
  const elo = projecao.estado.elo;
  const deHoje = useMemo(() => Object.fromEntries(['Leste', 'Oeste'].map((c) => [c, projecao.classificacao[c].slice(0, 10).map((r) => r.time)])), []);
  const provaveis = () => {
    const out = {};
    for (const c of ['Leste', 'Oeste']) {
      const usados = new Set();
      out[c] = [];
      for (let i = 0; i < 10; i++) {
        const t = projecao.times.filter((x) => x.conf === c && !usados.has(x.time)).sort((a, b) => b.seeds[i] - a.seeds[i])[0];
        usados.add(t.time);
        out[c].push(t.time);
      }
    }
    return out;
  };
  const [seeds, setSeeds] = useState(deHoje);
  const [escolhas, setEscolhas] = useState({});
  const chances = useMemo(() => simularChave(elo, forca, seeds, { n: 5000, escolhas, vitorias }), [seeds, escolhas]);
  const trocar = (c, i, t) => {
    const novo = [...seeds[c]];
    const j = novo.indexOf(t);
    if (j >= 0) novo[j] = novo[i];
    novo[i] = t;
    setSeeds({ ...seeds, [c]: novo });
    setEscolhas({});
  };
  const fixar = (chave, t) => setEscolhas((e) => {
    const n = { ...e };
    if (n[chave] === t) delete n[chave]; else n[chave] = t;
    return n;
  });

  // Chave com o que já está decidido; o resto fica "a definir".
  const Confronto = ({ chave, alto, baixo, serie }) => {
    const p = serie ? probSerie(elo, forca, alto, baixo) : probJogo(elo, forca, alto, baixo);
    return (
      <div className="confronto">
        <button className={`mini ${escolhas[chave] === alto ? 'fixo' : ''}`} onClick={() => fixar(chave, alto)}><Time id={alto} /> {pct(p)}</button>
        <button className={`mini ${escolhas[chave] === baixo ? 'fixo' : ''}`} onClick={() => fixar(chave, baixo)}><Time id={baixo} /> {pct(1 - p)}</button>
      </div>
    );
  };
  const Fase = ({ titulo, itens }) => (
    <div className="fase">
      <h3>{titulo}</h3>
      {itens.length ? itens.map((x) => <Confronto key={x.chave} {...x} />) : <p className="discreto">a definir</p>}
    </div>
  );
  const S = (a, b) => ({ chave: idSerie(a, b), alto: a, baixo: b, serie: true });
  const finalistas = {};
  const blocos = ['Leste', 'Oeste'].map((c) => {
    const s = seeds[c];
    const pi = [{ chave: `PI78|${c}`, alto: s[6], baixo: s[7] }, { chave: `PI910|${c}`, alto: s[8], baixo: s[9] }];
    const v78 = escolhas[`PI78|${c}`], v910 = escolhas[`PI910|${c}`];
    if (v78 && v910) pi.push({ chave: `PI8|${c}`, alto: v78 === s[6] ? s[7] : s[6], baixo: v910 });
    const oitavo = escolhas[`PI8|${c}`];
    const fases = { r1: [], r2: [], cf: [] };
    if (v78 && oitavo) {
      const oito = [...s.slice(0, 6), v78, oitavo];
      const sd = (t) => oito.indexOf(t);
      const par = (a, b) => (sd(a) < sd(b) ? S(a, b) : S(b, a));
      fases.r1 = [par(oito[0], oito[7]), par(oito[3], oito[4]), par(oito[2], oito[5]), par(oito[1], oito[6])];
      const v1 = fases.r1.map((x) => escolhas[x.chave]);
      if (v1.every(Boolean)) {
        fases.r2 = [par(v1[0], v1[1]), par(v1[2], v1[3])];
        const v2 = fases.r2.map((x) => escolhas[x.chave]);
        if (v2.every(Boolean)) {
          fases.cf = [par(v2[0], v2[1])];
          finalistas[c] = escolhas[fases.cf[0].chave];
        }
      }
    } else {
      // primeira rodada sem o play-in decidido: mostra só os confrontos já definidos
      fases.r1 = [S(s[3], s[4]), S(s[2], s[5])];
    }
    return { c, pi, fases };
  });
  let finais = [];
  if (finalistas.Leste && finalistas.Oeste) {
    const [a, b] = [finalistas.Leste, finalistas.Oeste];
    const alto = (vitorias[a] ?? 0) >= (vitorias[b] ?? 0) ? a : b;
    finais = [S(alto, alto === a ? b : a)];
  }
  const opcoes = (c) => projecao.times.filter((t) => t.conf === c).sort((a, b) => a.sigla.localeCompare(b.sigla));

  return (
    <section className="cartao">
      <h2>Simulador da chave</h2>
      <p className="sub">
        Escolha o time de cada seed e clique num time para fixá-lo como vencedor do jogo ou da série. Chances de série em melhor de
        sete (mando 2-2-1-1-1), com o Elo de hoje e a força de playoff de cada elenco (rotação mais curta, quem volta de lesão).
      </p>
      <div className="fichas">
        <button onClick={() => { setSeeds(deHoje); setEscolhas({}); }}>Seeds de hoje</button>
        <button onClick={() => { setSeeds(provaveis()); setEscolhas({}); }}>Seeds mais prováveis</button>
        {Object.keys(escolhas).length > 0 && <button onClick={() => setEscolhas({})}>Desfazer vencedores</button>}
      </div>
      {blocos.map(({ c, pi, fases }) => (
        <div key={c}>
          <h2 style={{ marginTop: 16 }}>{c}</h2>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th>Seed</th><th className="fixa">Time</th><th className="num">Playoffs</th><th className="num">Semifinal</th><th className="num">Final conf.</th><th className="num">Finais</th><th className="num">Título</th></tr></thead>
              <tbody>
                {seeds[c].map((t, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td className="fixa">
                      <Escudo src={logoNBA(siglaDe(t))} />
                      <select value={t} onChange={(ev) => trocar(c, i, ev.target.value)}>
                        {opcoes(c).map((x) => <option key={x.time} value={x.time}>{x.sigla}</option>)}
                      </select>
                    </td>
                    <CelProb p={chances[t].playoffs} />
                    <CelProb p={chances[t].semis} />
                    <CelProb p={chances[t].final_conf} />
                    <CelProb p={chances[t].final} />
                    <CelProb p={chances[t].titulo} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="chave" style={{ marginTop: 10 }}>
            <Fase titulo="Play-in" itens={pi} />
            <Fase titulo="1ª rodada" itens={fases.r1} />
            <Fase titulo="Semifinal" itens={fases.r2} />
            <Fase titulo={`Final do ${c}`} itens={fases.cf} />
          </div>
        </div>
      ))}
      <h2 style={{ marginTop: 16 }}>Finais da NBA</h2>
      <div className="chave"><Fase titulo="Melhor de sete" itens={finais} /></div>
      <p className="nota">
        Play-in: 7º x 8º (quem vence é o seed 7), 9º x 10º, e o perdedor do primeiro enfrenta o vencedor do segundo pelo seed 8.
        Nas Finais, o mando é de quem tem mais vitórias projetadas. Nos playoffs as estrelas jogam mais: quem tem 28+ minutos ganha
        de 1 a 3, e o banco perde de 3 a 4 (box scores de 2016 a 2026).
      </p>
    </section>
  );
}

