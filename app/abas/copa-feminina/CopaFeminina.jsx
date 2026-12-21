import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/copa-feminina/projecao.json';
import evolucao from '../../../data/copa-feminina/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import { Bandeira } from '../../comum/Escudo.jsx';
import Impacto from '../../comum/Impacto.jsx';
import './copa.css';

const N_E_SE = 4000;
const NOMES = projecao.nomes;
const rotuloVaga = (id) => {
  const r = projecao.repescagem.find((x) => x.id === id);
  return r ? `${NOMES[r.a].nome} ou ${NOMES[r.b].nome}` : id;
};
const Sel = ({ t, curto }) => (
  /^R\d$/.test(t)
    ? <span className="discreto">{rotuloVaga(t)}</span>
    : <span className="sel"><Bandeira emoji={NOMES[t].bandeira} />{curto ? null : ' '}{NOMES[t].nome}</span>
);
// Rótulo curto de um lado no impacto de um jogo (a ficha é estreita): a bandeira de quem vence.
const vence = (t) => (/^R\d$/.test(t) ? 'Repesc.' : <Bandeira emoji={NOMES[t].bandeira} />);
const METRICAS = { oitavas: 'passar de fase', primeiro: '1º do grupo' };
const mes = (m) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m.split('-')[1] - 1] + ' ' + m.split('-')[0];

export default function CopaFeminina() {
  const [vista, setVista] = useState('chances');
  const [escolhas, setEscolhas] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);
  const mexeu = Object.keys(escolhas).length > 0;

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
    worker.current.postMessage({ estado: projecao.estado, escolhas, n: N_E_SE, pedido: id });
  }, [escolhas]);

  const times = useMemo(() => {
    if (!cenario) return projecao.times;
    const por = Object.fromEntries(cenario.times.map((t) => [t.time, t]));
    return projecao.times.map((t) => ({ ...t, ...por[t.time] }));
  }, [cenario]);
  const probJogos = cenario?.jogos ?? null;
  const finais = cenario?.finais ?? projecao.finais;

  const escolher = (id, v) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id] === v) delete n[id]; else n[id] = v;
    return n;
  });

  return (
    <div className="aba copa">
      <section className="cabeca">
        <h1>Copa do Mundo Feminina 2027</h1>
        <p className="sub">
          No Brasil, de {dataCurta(projecao.torneio.inicio)} a {dataCurta(projecao.torneio.fim)}. Força de cada seleção pelo
          motor do futebol, alimentado por {projecao.jogos_base.toLocaleString('pt-BR')} jogos de seleções desde 1956.
          {' '}{projecao.n.toLocaleString('pt-BR')} simulações, com jogos até {dataCurta(projecao.atualizado)}.
        </p>
      </section>

      <Podio times={times} finais={finais} />

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>{calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(escolhas).length} resultado(s) fixado(s).</span>
          <button onClick={() => setEscolhas({})}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['grupos', 'Jogos'], ['temporada', 'Uma Copa'], ['repescagem', 'Repescagem'], ['selecoes', 'Seleções'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'chances' && <Chances times={times} cenario={!!cenario} />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'temporada' && <UmaCopa escolhas={escolhas} />}
      {vista === 'grupos' && <Grupos times={times} escolhas={escolhas} escolher={escolher} probJogos={probJogos} />}
      {vista === 'repescagem' && <Repescagem times={times} escolhas={escolhas} escolher={escolher} />}
      {vista === 'selecoes' && <Selecoes />}
      {vista === 'evolucao' && (
        <>
          <Evolucao serie={evolucao} chaves={projecao.times.map((t) => t.time)} campos={[['titulo', 'Título'], ['oitavas', 'Oitavas']]} rotulo={(k) => NOMES[k]?.nome ?? k} />
          <p className="nota">Os pontos antes do sorteio (11/12/2026) já usam os grupos sorteados: mostram como a força de cada seleção andou nas janelas de amistosos, não o que se previa na época.</p>
        </>
      )}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function Classificacao() {
  const c = projecao.classificacao;
  const disputados = Object.values(c).flat().some((l) => l.J > 0);
  return (
    <>
      <p className="nota">
        {disputados
          ? 'Só jogos disputados. Os dois primeiros de cada grupo vão às oitavas.'
          : `A Copa começa em ${dataCurta(projecao.torneio.inicio)}; até lá as tabelas estão zeradas, na ordem do sorteio. Os dois primeiros de cada grupo vão às oitavas.`}
      </p>
      <section className="cartao">
        <h2>Repescagem intercontinental</h2>
        {projecao.repescagem_real.map((r) => (
          <div key={r.id} className="confronto">
            <span><Sel t={r.a} /></span>
            <span className="discreto">{r.real ? `${r.real.gc}–${r.real.gf}` : `vaga ${r.id}, ${mes(projecao.repescagem.find((x) => x.id === r.id).mes)}`}</span>
            <span><Sel t={r.b} /></span>
          </div>
        ))}
      </section>
      <div className="grade-grupos">
        {Object.entries(c).map(([g, linhas]) => (
          <section key={g} className="cartao grupo">
            <h2>Grupo {g}</h2>
            <table className="tabela compacta">
              <thead><tr><th className="num">#</th><th>Seleção</th><th className="num">J</th><th className="num">V</th><th className="num">E</th><th className="num">D</th><th className="num">SG</th><th className="num">Pts</th></tr></thead>
              <tbody>
                {linhas.map((t) => (
                  <tr key={t.time} className={t.zona ? 'zona-boa' : ''}>
                    <td className="num">{t.pos}</td>
                    <td><Sel t={t.time} /></td>
                    <td className="num">{t.J}</td><td className="num">{t.V}</td><td className="num">{t.E}</td><td className="num">{t.D}</td>
                    <td className="num">{sinal(t.GP - t.GC, 0)}</td><td className="num"><strong>{t.P}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </>
  );
}

const FASES_MM = [['oitavas', 'Oitavas', (j) => j <= 56], ['quartas', 'Quartas', (j) => j >= 57 && j <= 60], ['semis', 'Semifinais', (j) => j === 61 || j === 62], ['final', 'Final', (j) => j === 64]];

function UmaCopa({ escolhas }) {
  const [semente, setSemente] = useState(() => Math.floor(Math.random() * 1e9));
  const [r, setR] = useState(null);
  const worker = useRef(null);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setR(data.rastro);
    worker.current.postMessage({ estado: projecao.estado, escolhas, n: 1, rastro: true, semente });
  }, [semente]);
  const placar = (j) => `${j.gc}–${j.gf}${j.penaltis ? ' (pên.)' : ''}`;
  return (
    <section className="cartao">
      <p className="nota">
        Uma Copa sorteada inteira, da repescagem à final. É um dos futuros possíveis, não o mais provável: as chances saem de
        {' '}{projecao.n.toLocaleString('pt-BR')} destas. Respeita os resultados que você fixou.
      </p>
      <button className="botao" onClick={() => setSemente(Math.floor(Math.random() * 1e9))}>Sortear outra Copa</button>
      {r && (
        <>
          <div className="campeao">🏆 Campeã: <strong><Sel t={r.campeao} /></strong></div>
          <h2>Mata-mata</h2>
          <div className="chave">
            {FASES_MM.map(([k, nomeFase, filtro]) => (
              <div key={k} className="fase">
                <h3>{nomeFase}</h3>
                {r.mata_mata.filter((j) => filtro(j.jogo)).map((j) => (
                  <div key={j.jogo} className="confronto">
                    <span className={j.vencedor === j.a ? 'venceu' : ''}><Sel t={j.a} curto /></span>
                    <span className="discreto">{placar(j)}</span>
                    <span className={j.vencedor === j.b ? 'venceu' : ''}><Sel t={j.b} curto /></span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <h2>Grupos</h2>
          <div className="grade-grupos">
            {Object.entries(r.classificacao).map(([g, l]) => (
              <div key={g}>
                <table className="tabela compacta">
                  <thead><tr><th>Grupo {g}</th><th className="num">Pts</th><th className="num">SG</th></tr></thead>
                  <tbody>
                    {l.map((t, i) => (
                      <tr key={t.time} className={i < 2 ? 'zona-boa' : ''}>
                        <td><Sel t={t.time} /></td><td className="num">{t.P}</td><td className="num">{sinal(t.GP - t.GC, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="jogos-sorteados">
                  {r.grupos.filter((j) => j.grupo === g).map((j) => (
                    <div key={j.id} className="discreto">{NOMES[j.casa]?.nome} {j.gc}–{j.gf} {NOMES[j.fora]?.nome}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <h2>Repescagem</h2>
          {r.repescagem.map((j) => (
            <div key={j.id} className="confronto">
              <span className={j.vencedor === j.a ? 'venceu' : ''}><Sel t={j.a} /></span>
              <span className="discreto">{j.placar ? `${j.placar[0]}–${j.placar[1]}${j.penaltis ? ' (pên.)' : ''}` : 'fixado'}</span>
              <span className={j.vencedor === j.b ? 'venceu' : ''}><Sel t={j.b} /></span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function Podio({ times, finais }) {
  const top = [...times].sort((a, b) => b.titulo - a.titulo).slice(0, 4);
  const brasil = times.find((t) => t.time === 'Brazil');
  return (
    <section className="cartao podio">
      <div className="favoritas">
        {top.map((t, i) => (
          <div key={t.time} className={`favorita ${i === 0 ? 'primeira' : ''}`}>
            <Bandeira emoji={t.bandeira} tam={26} grande />
            <strong>{t.nome}</strong>
            <span className="p-titulo">{pct(t.titulo)}</span>
            <span className="discreto">de título</span>
          </div>
        ))}
      </div>
      <div className="linha-podio">
        <span>🇧🇷 <strong>Brasil</strong>, em casa: {pct(brasil.oitavas)} nas oitavas, {pct(brasil.semis)} na semifinal, {pct(brasil.titulo, { casas: 1 }).replace('.', ',')} de título.</span>
      </div>
      <div className="linha-podio discreto">
        Final mais provável: <Sel t={finais[0].times[0]} /> × <Sel t={finais[0].times[1]} /> ({pct(finais[0].p)})
      </div>
    </section>
  );
}

const COLUNAS = [['oitavas', 'Oitavas'], ['quartas', 'Quartas'], ['semis', 'Semi'], ['final', 'Final'], ['titulo', 'Título']];

function Chances({ times, cenario }) {
  const [ordem, setOrdem] = useState('titulo');
  const lista = [...times].sort((a, b) => b[ordem] - a[ordem] || b.forca - a.forca);
  return (
    <section className="cartao">
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Seleção</th>
              <th>Grupo</th>
              <th className="num clicavel" onClick={() => setOrdem('forca')} title="Saldo de gols esperado contra uma seleção média da Copa, em campo neutro">Força</th>
              <th className={`num clicavel ${ordem === 'vaga' ? 'ordem' : ''}`} onClick={() => setOrdem('vaga')}>Na Copa</th>
              {COLUNAS.map(([k, r]) => (
                <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.time} className={t.vaga < 1 ? 'repescada' : ''}>
                <td className="fixa"><Sel t={t.time} /></td>
                <td>{t.grupo}{t.repescagem ? <span className="discreto"> rep.</span> : null}</td>
                <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                <CelProb p={t.vaga} />
                {COLUNAS.map(([k]) => <CelProb key={k} p={t[k]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        Força é o saldo de gols esperado contra uma seleção média da Copa em campo neutro. "Na Copa" só é menor que 100% para
        as seis seleções da repescagem de fevereiro. Toque no título de uma coluna para ordenar.
      </p>
    </section>
  );
}

function Grupos({ times, escolhas, escolher, probJogos }) {
  const por = Object.fromEntries(times.map((t) => [t.time, t]));
  const grupos = Object.entries(projecao.torneio.grupos);
  return (
    <>
      <p className="nota">
        Toque no resultado de um jogo (vitória de um lado ou empate) para fixá-lo e ver como as chances mudam. Embaixo de cada jogo, a
        chance das seleções que mais dependem dele (passar de fase ou ganhar o grupo) hoje e em cada resultado.
      </p>
      <div className="grade-grupos">
        {grupos.map(([g, ts]) => {
          const membros = ts.flatMap((t) => (/^R\d$/.test(t) ? projecao.repescagem.find((r) => r.id === t) : null) ? [projecao.repescagem.find((r) => r.id === t).a, projecao.repescagem.find((r) => r.id === t).b] : [t]);
          const linhas = membros.map((t) => por[t]).sort((a, b) => (b.pos[0] + b.pos[1]) - (a.pos[0] + a.pos[1]));
          return (
            <section key={g} className="cartao grupo">
              <h2>Grupo {g}</h2>
              <table className="tabela compacta">
                <thead><tr><th>Seleção</th><th className="num">Pts</th><th className="num">1º</th><th className="num">2º</th><th className="num">Passa</th></tr></thead>
                <tbody>
                  {linhas.map((t) => (
                    <tr key={t.time}>
                      <td><Sel t={t.time} />{t.repescagem ? <span className="discreto"> ({pct(t.vaga)} de vaga)</span> : null}</td>
                      <td className="num">{t.pontos.toFixed(1)}</td>
                      <CelProb p={t.pos[0]} />
                      <CelProb p={t.pos[1]} />
                      <CelProb p={t.oitavas} />
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="jogos-grupo">
                {projecao.jogos.filter((j) => j.grupo === g).map((j) => {
                  const k = `${j.grupo}${j.pos[0]}${j.pos[1]}`;
                  const pr = probJogos?.[k] ?? j.sim;
                  return (
                    <div key={j.id} className="jogo-grupo">
                      <span className="rodada">{j.rodada}ª</span>
                      <button className={`res ${escolhas[j.id] === 'casa' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'casa')}>
                        <Sel t={j.casa} /> <span className="p">{pct(pr.casa)}</span>
                      </button>
                      <button className={`res empate ${escolhas[j.id] === 'empate' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'empate')}>
                        <span className="p">{pct(pr.empate)}</span>
                      </button>
                      <button className={`res fora ${escolhas[j.id] === 'fora' ? 'fixo' : ''}`} onClick={() => escolher(j.id, 'fora')}>
                        <span className="p">{pct(pr.fora)}</span> <Sel t={j.fora} />
                      </button>
                      {j.real && <span className="placar-real">{j.real.gc}–{j.real.gf}</span>}
                      <Impacto impacto={j.impacto} colunas={[[0, vence(j.casa)], [1, 'Empate'], [2, vence(j.fora)]]} metricas={METRICAS} nome={(t) => <Sel t={t} />} />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <section className="cartao">
        <h2>Chave do mata-mata</h2>
        <p className="nota">
          Oitavas em jogo único, com prorrogação e pênaltis: {projecao.torneio.oitavas.map((o) => `${o.a}×${o.b}`).join(', ')}.
          Os vencedores de 1A×2B e 1C×2D se cruzam nas quartas, e assim por diante; Brasil e Espanha, se vencerem os grupos, só se
          encontram na semifinal.
        </p>
      </section>
    </>
  );
}

function Repescagem({ times, escolhas, escolher }) {
  const por = Object.fromEntries(times.map((t) => [t.time, t]));
  return (
    <section className="cartao">
      <p className="nota">
        Repescagem intercontinental em {mes(projecao.repescagem[0].mes)}: jogo único em campo neutro, com prorrogação e pênaltis.
        Toque numa seleção para dar a vaga a ela.
      </p>
      {projecao.repescagem.map((r) => (
        <div key={r.id} className="repescagem">
          <div className="rep-titulo">Vaga no grupo {r.vaga[0]}</div>
          <div className="rep-lados">
            {[r.a, r.b].map((t) => (
              <button key={t} className={`rep-lado ${escolhas[r.id] === t ? 'fixo' : ''}`} onClick={() => escolher(r.id, t)}>
                <Bandeira emoji={NOMES[t].bandeira} tam={26} grande />
                <strong>{NOMES[t].nome}</strong>
                <span className="p-titulo">{pct(por[t].vaga)}</span>
                <span className="discreto">de vaga · {pct(por[t].oitavas)} nas oitavas</span>
              </button>
            ))}
          </div>
          <div className="discreto rep-90">
            Nos 90 minutos: {NOMES[r.a].nome} {pct(r.chance.casa)}, empate {pct(r.chance.empate)}, {NOMES[r.b].nome} {pct(r.chance.fora)}.
            Gols esperados {r.chance.gols_casa.toFixed(1)} a {r.chance.gols_fora.toFixed(1)}.
          </div>
        </div>
      ))}
    </section>
  );
}

function Selecoes() {
  const [aberta, setAberta] = useState(null);
  const lista = [...projecao.times].sort((a, b) => b.forca - a.forca);
  return (
    <section className="cartao">
      <p className="nota">
        Ataque e defesa em gols esperados contra uma seleção média da Copa, em campo neutro. Toque numa seleção para ver os
        últimos jogos.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="num">#</th><th className="fixa">Seleção</th><th className="num">Força</th><th className="num">Ataque</th><th className="num">Defesa</th><th>Últimos 5</th></tr>
          </thead>
          <tbody>
            {lista.map((t, i) => (
              <Fragment key={t.time}>
                <tr className="clicavel" onClick={() => setAberta(aberta === t.time ? null : t.time)}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><Sel t={t.time} /></td>
                  <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                  <td className="num">{t.ataque.toFixed(2)}</td>
                  <td className="num">{t.defesa.toFixed(2)}</td>
                  <td className="forma">
                    {t.ultimos.map((u, k) => (
                      <span key={k} className={`ponto ${u.gp > u.gs ? 'v' : u.gp < u.gs ? 'd' : 'e'}`} title={`${u.gp}–${u.gs} ${u.adversario_nome}`} />
                    ))}
                  </td>
                </tr>
                {aberta === t.time && (
                  <tr className="detalhe">
                    <td colSpan={6}>
                      {[...t.ultimos].reverse().map((u, k) => (
                        <div key={k} className="ultimo">
                          <span className="discreto">{dataCurta(u.data)} {u.data.slice(0, 4)}</span>{' '}
                          <strong>{u.gp}–{u.gs}</strong> {u.adversario_nome} <span className="discreto">· {u.torneio}</span>
                        </div>
                      ))}
                    </td>
                  </tr>
                )}
              </Fragment>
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
        É o motor do simulador do Brasileirão 2027, o mesmo da aba de futebol europeu. Cada seleção tem um ataque e uma defesa.
        Num jogo, os gols esperados de cada lado saem do ataque dele contra a defesa do outro, e o placar é sorteado por Poisson.
        Depois de cada jogo real, ataque e defesa andam na direção da surpresa (alfas {String(p.alfa.atk).replace('.', ',')} e {String(p.alfa.def).replace('.', ',')}).
      </p>
      <p>
        A força parte do zero para todas e é construída com todos os jogos de seleções femininas desde 1956, amistosos inclusive,
        da base aberta de Mart Jürisoo. O ranking da FIFA não é publicado em formato aberto; como ele também é um Elo tirado dos
        mesmos resultados, a força aqui faz o papel dele.
      </p>
      <p>
        Uma diferença para o Brasileirão: entre seleções, a distância entre a Espanha e Malawi é muito maior que entre dois clubes
        da Série A, e as melhores ficavam presas no teto do motor. Por isso cada jogo é medido pela razão entre os dois lados (a
        média dos dois vira a referência), e não pela distância até uma média geral.
      </p>
      <p>
        O Brasil joga em casa ({Math.round(p.pesoCasa * 100)}% dos gols esperados de um jogo equilibrado); os outros jogos são em
        campo neutro. Grupos com o desempate da FIFA (pontos, saldo, gols, confronto direto, sorteio); mata-mata em jogo único, com
        prorrogação de um terço dos gols esperados e pênaltis 50/50. A força anda dentro de cada simulação.
      </p>
      <h2>Backtest</h2>
      <p>
        Cada jogo previsto com a força da véspera. Nos torneios finais (Copa, Olimpíada, Euro, Copa da Ásia, Copa América, Copa
        Ouro, Copa da África) de 2018 a 2025, perda logarítmica de 0,791, contra 0,805 do motor do Brasileirão sem ajuste e 1,012
        de chutar as frequências de vitória, empate e derrota. Nas Copas de 2019 e 2023: 0,835, contra 0,869 e 0,983. Os
        parâmetros foram escolhidos com 2007–2017; 2018 em diante é conferência.
      </p>
    </section>
  );
}
