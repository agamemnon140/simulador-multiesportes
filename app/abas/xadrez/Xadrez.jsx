import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/xadrez/projecao.json';
import evolucao from '../../../data/xadrez/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import { inverterNome } from '../../../engine/xadrez/pgn.mjs';
import './xadrez.css';

const RITMOS = [['classico', 'Clássico'], ['rapido', 'Rápido'], ['blitz', 'Blitz']];
const NOME_RITMO = Object.fromEntries(RITMOS);
const NOME_FORMATO = { todos: 'todos contra todos', suico: 'sistema suíço', match: 'match' };
const N_E_SE = 3000;
const nome = (n) => inverterNome(n ?? '');
const dataDe = (ms) => (ms ? dataCurta(new Date(ms).toISOString().slice(0, 10)) : '');

export default function Xadrez() {
  const [vista, setVista] = useState('chances');
  return (
    <div className="aba">
      <section className="cabeca">
        <h1>Xadrez</h1>
        <p className="sub">
          Rating FIDE como força e um modelo de empate ajustado em partidas de elite, por diferença de rating, cor e ritmo.
          Torneios de elite quando saem os emparelhamentos e o ranking mundial projetado até o fim de {projecao.temporada}
          {projecao.atualizado ? `, com dados até ${dataCurta(projecao.atualizado)}` : ''}.
        </p>
      </section>
      <Segmentado
        opcoes={[['chances', 'Chances'], ['classificacao', 'Classificação'], ['torneios', 'Torneios'], ['temporada', 'Uma temporada'], ['candidatos', 'Candidates'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />
      {projecao.sem_dados && <SemDados />}
      {vista === 'chances' && <><ResumoCandidatos irPara={() => setVista('candidatos')} /><Ranking /></>}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'torneios' && <Torneios />}
      {vista === 'temporada' && <UmaTemporada />}
      {vista === 'candidatos' && <Candidatos />}
      {vista === 'evolucao' && <EvolucaoXadrez />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function SemDados() {
  return (
    <section className="cartao xz-vazio">
      <div className="icone" aria-hidden="true">♟</div>
      <p>Os dados da Lichess ainda não chegaram. A primeira ingestão da Action preenche esta aba.</p>
    </section>
  );
}

// ---------------------------------------------------------------- torneios
function Torneios() {
  const lista = projecao.torneios;
  const [id, setId] = useState(lista[0]?.id);
  if (!lista.length) {
    return (
      <section className="cartao xz-vazio">
        <div className="icone" aria-hidden="true">♞</div>
        <p>Nenhum torneio de elite com emparelhamento publicado agora.</p>
        <p className="nota">
          Entram aqui as transmissões oficiais da Lichess com média do topo a partir de 2650 (Candidatos, Grand Swiss, disputa do
          título, os grandes de rápido e blitz) assim que a primeira rodada é emparelhada. Enquanto isso, veja o ranking projetado.
        </p>
      </section>
    );
  }
  const t = lista.find((x) => x.id === id) ?? lista[0];
  return (
    <>
      {lista.length > 1 && (
        <div className="fichas">
          {lista.map((x) => (
            <button key={x.id} className={x.id === t.id ? 'ativo' : ''} onClick={() => setId(x.id)}>{x.nome}</button>
          ))}
        </div>
      )}
      <Torneio key={t.id} t={t} />
    </>
  );
}

function Torneio({ t }) {
  const [escolhas, setEscolhas] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);
  const mexeu = Object.keys(escolhas).length > 0;

  useEffect(() => {
    if (!mexeu) { setCenario(null); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const idp = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    const torneio = { ...t, jogos: t.jogos.map(({ id, rodada, b, p, res }) => ({ id, rodada, b, p, res })) };
    worker.current.postMessage({ tipo: 'torneio', torneio, modelos: projecao.modelos, escolhas, n: t.formato === 'suico' ? 800 : N_E_SE, pedido: idp });
  }, [escolhas]);
  useEffect(() => () => worker.current?.terminate(), []);

  const jogadores = useMemo(() => {
    if (!cenario) return t.jogadores;
    const por = Object.fromEntries(cenario.jogadores.map((j) => [j.id, j]));
    return t.jogadores.map((j) => ({ ...j, ...por[j.id], base: j })).sort((a, b) => b.titulo - a.titulo || b.pontos_esp - a.pontos_esp);
  }, [cenario]);
  const porId = Object.fromEntries(t.jogadores.map((j) => [j.id, j]));
  const escolher = (idj, r) => setEscolhas((e) => {
    const n = { ...e };
    if (n[idj] === r) delete n[idj]; else n[idj] = r;
    return n;
  });

  const proximos = t.jogos.filter((g) => g.res == null && g.rodada === t.proxima_rodada);
  const ultimaJogada = Math.max(0, ...t.jogos.filter((g) => g.res != null).map((g) => g.rodada ?? 0));
  const ultimos = t.jogos.filter((g) => g.res != null && g.rodada === ultimaJogada);

  return (
    <>
      <section className="cartao">
        <div className="xz-torneio-cab">
          <h2>{t.nome}</h2>
          <span className="selo">{NOME_RITMO[t.ritmo]}</span>
        </div>
        <p className="xz-meta">
          {[t.local, NOME_FORMATO[t.formato], `${t.rodadas} rodadas`, t.controle].filter(Boolean).join(' · ')}
          {t.url && <> · <a href={t.url} target="_blank" rel="noreferrer">transmissão</a></>}
        </p>
        {mexeu && (
          <div className="aviso-cenario" role="status">
            <span>{calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(escolhas).length} resultado(s) fixado(s).</span>
            <button onClick={() => setEscolhas({})}>Desfazer</button>
          </div>
        )}
        <div className="rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th className="fixa">Jogador</th>
                <th className="num">{t.formato === 'match' ? 'Título' : 'Vence'}</th>
                {t.formato !== 'match' && <th className="num">Pódio</th>}
                <th className="num">Pontos</th>
                <th className="num">Esperado</th>
                <th className="num">Rating</th>
              </tr>
            </thead>
            <tbody>
              {jogadores.map((j) => (
                <tr key={j.id}>
                  <td className="fixa"><strong>{nome(j.nome)}</strong></td>
                  <CelProb p={j.titulo} />
                  {t.formato !== 'match' && <CelProb p={j.top3} />}
                  <td className="num">{fmtPontos(j.pontos)} <span className="discreto">/ {j.jogos}</span></td>
                  <td className="num">{j.pontos_esp.toFixed(1)}</td>
                  <td className="num">{j.rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="nota">
          {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : `${t.n.toLocaleString('pt-BR')} simulações do que falta. `}
          {t.formato === 'suico'
            ? 'As rodadas futuras são emparelhadas a cada simulação pelo sistema suíço; desempate por Buchholz.'
            : 'Empate no primeiro lugar vai para o playoff (rápidas, blitz e Armagedom); os demais lugares, por Sonneborn–Berger.'}
        </p>
      </section>

      {proximos.length > 0 && (
        <section className="cartao">
          <h2>Rodada {t.proxima_rodada}</h2>
          <p className="nota">Toque em vitória das brancas, empate ou vitória das pretas para fixar o resultado e ver as chances mudarem.</p>
          {proximos.map((g) => <Partida key={g.id} g={g} porId={porId} escolha={escolhas[g.id]} escolher={escolher} />)}
        </section>
      )}

      {ultimos.length > 0 && (
        <section className="cartao">
          <h2>Rodada {ultimaJogada}</h2>
          {ultimos.map((g) => (
            <div key={g.id} className="xz-partida">
              <span className="xz-lado"><span className="xz-nome"><i className="xz-peca b" />{nome(porId[g.b]?.nome)}</span></span>
              <span className="xz-res">{g.res === 1 ? '1 – 0' : g.res === 0 ? '0 – 1' : '½ – ½'}</span>
              <span className="xz-lado pretas"><span className="xz-nome">{nome(porId[g.p]?.nome)}<i className="xz-peca p" style={{ marginLeft: 5, marginRight: 0 }} /></span></span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

const fmtPontos = (x) => (x % 1 ? `${Math.floor(x) || ''}½` : String(x));

function Partida({ g, porId, escolha, escolher }) {
  const b = porId[g.b], p = porId[g.p];
  const partes = [['v', 1, g.v, 'brancas vencem', '1–0'], ['e', 0.5, g.e, 'empate', '½'], ['d', 0, g.d, 'pretas vencem', '0–1']];
  return (
    <div className="xz-partida">
      <span className="xz-lado">
        <span className="xz-nome"><i className="xz-peca b" />{nome(b?.nome)}</span>
        <span className="discreto">{b?.rating}</span>
      </span>
      <div className="xz-meio">
        <div className="xz-barra-emp" aria-hidden="true">
          <span style={{ width: `${g.v * 100}%` }} /><span style={{ width: `${g.e * 100}%` }} /><span style={{ width: `${g.d * 100}%` }} />
        </div>
        <div className={`xz-tres ${escolha != null ? 'travado' : ''}`} role="group" aria-label="Fixar o resultado">
          {partes.map(([cl, r, prob, rot, curto]) => (
            <button key={cl} className={escolha === r ? 'fixo' : ''} aria-label={`${rot}, ${pct(prob)}`} aria-pressed={escolha === r}
              onClick={() => escolher(g.id, r)}>
              <span className="xz-curto">{curto}</span> {pct(prob)}
            </button>
          ))}
        </div>
      </div>
      <span className="xz-lado pretas">
        <span className="xz-nome">{nome(p?.nome)}<i className="xz-peca p" style={{ marginLeft: 5, marginRight: 0 }} /></span>
        <span className="discreto">{p?.rating}</span>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- ranking
function Ranking() {
  const [ritmo, setRitmo] = useRitmo();
  const [mostrar, setMostrar] = useState(25);
  const [ordem, setOrdem] = useState('posicao');
  const lista = projecao.rankings[ritmo] ?? [];
  const ordenada = useMemo(() => {
    const l = [...lista];
    if (ordem === 'posicao') return l;
    if (ordem === 'posicao_media') return l.sort((a, b) => a.posicao_media - b.posicao_media);
    return l.sort((a, b) => b[ordem] - a[ordem]);
  }, [ritmo, ordem]);
  const sig = projecao.sigmas[ritmo];
  const th = (k, r) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;

  return (
    <section className="cartao">
      <Segmentado opcoes={RITMOS} valor={ritmo} mudar={(r) => { setRitmo(r); setMostrar(25); }} />
      <h2>Ranking mundial no fim de {projecao.temporada}</h2>
      {!lista.length ? <p className="nota">Sem jogadores neste ritmo ainda.</p> : (
        <>
          <div className="rolagem">
            <table className="tabela">
              <thead>
                <tr>
                  {th('posicao', '#')}
                  <th className="fixa">Jogador</th>
                  <th className="num">Rating</th>
                  {th('primeiro', 'Nº 1')}
                  {th('topo', 'Top 10')}
                  {th('rating_esp', `Fim de ${projecao.temporada}`)}
                  {th('posicao_media', 'Posição média')}
                  <th className="num">Partidas/ano</th>
                  {th('inativo', 'Sai do ranking')}
                </tr>
              </thead>
              <tbody>
                {ordenada.slice(0, mostrar).map((j) => (
                  <tr key={j.id}>
                    <td className="num discreto">{j.posicao}</td>
                    <td className="fixa">
                      <strong>{nome(j.nome)}</strong> <span className="discreto">{[j.titulo, j.federacao].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="num">{j.rating}</td>
                    <CelProb p={j.primeiro} />
                    <CelProb p={j.topo} />
                    <td className="num">
                      {Math.round(j.rating_esp)} <span className={j.rating_esp - j.rating >= 0 ? 'pos' : 'neg'}>{sinal(j.rating_esp - j.rating, 0)}</span>
                      <div className="xz-faixa">{Math.round(j.p10)}–{Math.round(j.p90)}</div>
                    </td>
                    <td className="num">{j.posicao_media.toFixed(1)}</td>
                    <td className="num">{j.jogosAno}</td>
                    <td className="num discreto">{pct(j.inativo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mostrar < ordenada.length && <button className="mini xz-mais" onClick={() => setMostrar((m) => m + 25)}>Mostrar mais</button>}
          <p className="nota">
            {projecao.n_ranking.toLocaleString('pt-BR')} simulações até a lista do fim de {projecao.temporada}. Cada jogador repete a
            agenda dos últimos 12 meses (partidas transmitidas na Lichess); os jogos já emparelhados dos torneios acompanhados entram
            com o adversário real. O rating anda pela regra da FIDE (K = {RITMOS_K[ritmo]}), e a força verdadeira de cada um varia
            {sig ? ` cerca de ±${Math.round(sig.sigma)} pontos` : ''} em torno do rating atual, mais para quem joga pouco (rating menos
            atualizado) e menos para quem joga muito. Quem joga pouco também tem mais chance de parar: pelo histórico, um jogador do topo
            com até 5 partidas no ano tem {pct(projecao.paradas?.[ritmo]?.[0]?.taxa)} de chance de não jogar nenhuma no ano seguinte,
            contra {pct(projecao.paradas?.[ritmo]?.at(-1)?.taxa)} de quem joga mais de 30. Quem termina a temporada sem partida sai do
            ranking (coluna "Sai do ranking"), como na regra de inatividade da FIDE. A faixa embaixo do rating vai do 10º ao 90º percentil.
          </p>
        </>
      )}
    </section>
  );
}
const RITMOS_K = { classico: 10, rapido: 20, blitz: 20 };
// eval/xadrez_backtest.mjs, 16/12/2026: ajuste até nov/2025, teste de dez/2025 a nov/2026
const BACKTEST = [
  { ritmo: 'clássico', pub: '0,933', elo: '1,137' },
  { ritmo: 'rápido', pub: '1,035', elo: '1,140' },
  { ritmo: 'blitz', pub: '1,035', elo: '1,069' }
];

// O ritmo escolhido vale para todas as seções.
let ritmoAtual = 'classico';
function useRitmo() {
  const [r, setR] = useState(ritmoAtual);
  return [r, (x) => { ritmoAtual = x; setR(x); }];
}

const idade = (ano) => (ano ? new Date(`${projecao.atualizado ?? '2026-12-01'}T12:00:00Z`).getUTCFullYear() - ano : null);

// ---------------------------------------------------------------- classificação
function Classificacao() {
  const [ritmo, setRitmo] = useRitmo();
  const [mostrar, setMostrar] = useState(50);
  const lista = projecao.classificacao?.[ritmo] ?? [];
  return (
    <section className="cartao">
      <Segmentado opcoes={RITMOS} valor={ritmo} mudar={setRitmo} />
      <h2>Ranking mundial de hoje</h2>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="num">#</th><th className="fixa">Jogador</th><th>País</th><th className="num">Rating</th><th className="num">Idade</th><th className="num">Partidas/ano</th></tr>
          </thead>
          <tbody>
            {lista.slice(0, mostrar).map((j) => (
              <tr key={j.id} className={j.posicao === 10 ? 'xz-corte' : ''}>
                <td className="num discreto">{j.posicao}</td>
                <td className="fixa"><strong>{nome(j.nome)}</strong> <span className="discreto">{j.titulo}</span></td>
                <td>{j.federacao}</td>
                <td className="num"><strong>{j.rating}</strong></td>
                <td className="num">{idade(j.nascimento) ?? '–'}</td>
                <td className="num">{j.jogosAno}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mostrar < lista.length && <button className="mini xz-mais" onClick={() => setMostrar((m) => m + 50)}>Mostrar mais</button>}
      <p className="nota">
        Lista FIDE vigente, só com quem jogou partida transmitida neste ritmo nos últimos 12 meses (a FIDE tira do ranking quem fica
        um ano sem jogar). A linha marca o top 10. Partidas/ano conta só as partidas transmitidas pela Lichess.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- uma temporada
function UmaTemporada() {
  const [ritmo, setRitmo] = useRitmo();
  const [semente, setSemente] = useState(() => (Math.random() * 2 ** 31) >>> 0);
  const [res, setRes] = useState(null);
  const worker = useRef(null);
  const pedido = useRef(0);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const idp = ++pedido.current;
    worker.current.onmessage = ({ data }) => { if (data.pedido === pedido.current) setRes({ ...data, ritmo }); };
    const torneios = projecao.torneios.map((t) => ({ ...t, jogos: t.jogos.map(({ id, rodada, b, p, res: r }) => ({ id, rodada, b, p, res: r })) }));
    worker.current.postMessage({
      tipo: 'temporada', pedido: idp, ritmo, semente,
      jogadores: (projecao.rankings[ritmo] ?? []).map(({ id, rating, jogosAno }) => ({ id, rating, jogosAno })),
      modelos: projecao.modelos, sigma: projecao.sigmas[ritmo]?.sigma ?? 25, fracao: projecao.fracao,
      conhecidas: projecao.conhecidas?.[ritmo] ?? [], torneios
    });
  }, [ritmo, semente]);
  useEffect(() => () => worker.current?.terminate(), []);
  const porId = Object.fromEntries((projecao.rankings[ritmo] ?? []).map((j) => [j.id, j]));

  return (
    <>
      <Segmentado opcoes={RITMOS} valor={ritmo} mudar={setRitmo} />
      <section className="cartao">
        <div className="xz-torneio-cab">
          <h2>Uma lista de fim de {projecao.temporada} sorteada</h2>
          <button className="mini" onClick={() => setSemente((s) => (s * 1103515245 + 12345) >>> 0)}>Sortear outra temporada</button>
        </div>
        <p className="nota">Um futuro possível, não o mais provável: cada partida que falta sorteada uma vez. As chances estão em Chances.</p>
        {res?.ritmo === ritmo && (
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="num">#</th><th className="fixa">Jogador</th><th className="num">Rating</th><th className="num">Variação</th><th className="num">Hoje</th><th className="num">Partidas</th></tr></thead>
              <tbody>
                {res.ranking.slice(0, 20).map((x, i) => {
                  const j = porId[x.id];
                  return (
                    <tr key={x.id} className={i === 9 ? 'xz-corte' : ''}>
                      <td className="num discreto">{i + 1}</td>
                      <td className="fixa"><strong>{nome(j.nome)}</strong></td>
                      <td className="num"><strong>{Math.round(x.rating)}</strong></td>
                      <td className={`num ${x.rating - j.rating >= 0 ? 'pos' : 'neg'}`}>{sinal(x.rating - j.rating, 0)}</td>
                      <td className="num discreto">{j.posicao}º</td>
                      <td className="num">{x.partidas} <span className="discreto">({fmtPontos(x.pontos)})</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {res?.torneios?.map((tr) => {
        const t = projecao.torneios.find((x) => x.id === tr.id);
        const pj = Object.fromEntries(t.jogadores.map((j) => [j.id, j]));
        return (
          <section key={tr.id} className="cartao">
            <h2>{t.nome}: classificação final sorteada</h2>
            <ol className="xz-final">
              {tr.ordem.map((o, i) => <li key={o.id}><strong>{nome(pj[o.id]?.nome)}</strong> <span className="discreto">{fmtPontos(o.pontos)} pts{i === 0 ? ' · campeão' : ''}</span></li>)}
            </ol>
          </section>
        );
      })}
    </>
  );
}

// Resumo da corrida ao Candidates na primeira seção.
function ResumoCandidatos({ irPara }) {
  const c = projecao.candidatos;
  if (!c?.jogadores?.length) return null;
  const top = c.jogadores.slice(0, 10);
  return (
    <section className="cartao">
      <div className="xz-torneio-cab">
        <h2>Candidates 2028: quem chega</h2>
        <button className="mini" onClick={irPara}>Ver a corrida inteira</button>
      </div>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Jogador</th><th className="num">Vaga</th><th className="num">Vence</th><th className="num">Caminho mais provável</th></tr></thead>
          <tbody>
            {top.map((j) => {
              const [via] = CAMINHOS.slice(2).sort((a, b) => j[b[0]] - j[a[0]])[0];
              return (
                <tr key={j.id}>
                  <td className="fixa"><strong>{nome(j.nome)}</strong> <span className="discreto">{j.federacao}</span></td>
                  <CelProb p={j.total} />
                  <CelProb p={j.vence} />
                  <td className="num discreto">{Object.fromEntries(CAMINHOS)[via]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Chance total de vaga, por qualquer caminho, e de vencer o Candidates e desafiar {nome(c.campeao)}. Oito vagas decididas em 2027.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- candidatos
const CAMINHOS = [['total', 'Vaga'], ['vence', 'Vence'], ['grand_swiss', 'Grand Swiss'], ['total_chess', 'Total Chess'], ['copa', 'Copa'], ['circuito', 'Circuit']];

function Candidatos() {
  const c = projecao.candidatos;
  const [ordem, setOrdem] = useState('total');
  const [mostrar, setMostrar] = useState(30);
  if (!c) return <section className="cartao"><p className="nota">Sem dados de jogadores ainda.</p></section>;
  const lista = [...c.jogadores].sort((a, b) => b[ordem] - a[ordem] || b.total - a.total);
  return (
    <section className="cartao">
      <h2>Corrida ao Candidates 2028</h2>
      <p className="nota">
        Oito vagas, duas por caminho, todas decididas em 2027. A coluna Vaga é a chance total de chegar ao Candidates, por
        qualquer caminho; Vence é a chance de ganhar o Candidates e desafiar {nome(c.campeao)}, campeão mundial, que não disputa.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Jogador</th>
              {CAMINHOS.map(([k, r]) => (
                <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>
              ))}
              <th className="num">Rating</th>
              <th className="num">Pontos no Circuit</th>
            </tr>
          </thead>
          <tbody>
            {lista.slice(0, mostrar).map((j) => (
              <tr key={j.id}>
                <td className="fixa"><strong>{nome(j.nome)}</strong> <span className="discreto">{j.federacao}</span></td>
                {CAMINHOS.map(([k]) => <CelProb key={k} p={j[k]} />)}
                <td className="num">{j.classico || '–'}</td>
                <td className="num">{j.pontos_circuito ? <>{j.pontos_circuito.toFixed(1)} <span className="discreto">{j.posicao_circuito}º</span></> : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mostrar < lista.length && <button className="mini xz-mais" onClick={() => setMostrar((m) => m + 30)}>Mostrar mais</button>}
      <p className="nota">
        {c.n.toLocaleString('pt-BR')} simulações de 2027 inteiro. Em cada uma, a força de cada jogador é sorteada em torno do rating e
        vale para todos os eventos: a Copa do Mundo (mata-mata dos {c.parametros.copa} de maior rating; os finalistas se classificam),
        o Grand Swiss ({c.parametros.suico} jogadores, {c.parametros.suicoRodadas} rodadas; 1º e 2º), as três etapas do Total Chess
        ({c.parametros.totalChess} jogadores pelo rating médio dos três ritmos, grupos e chaves com a pontuação do regulamento, final entre
        os quatro primeiros) e o FIDE Circuit, que parte da pontuação{c.circuito_em ? ` de ${dataCurta(c.circuito_em)}` : ''} e soma
        o ritmo de pontos de 2026 com sorte; pelo Circuit só se classifica quem chega a 8 eventos no ciclo. Para entrar nos campos da
        Copa e do Grand Swiss é preciso ter jogado {c.parametros.minimoClassico} partidas clássicas transmitidas no último ano (no Total
        Chess, {c.parametros.minimoTotal} somando os três ritmos), e em cada simulação quem joga pouco pode parar e ficar de fora de tudo. Vaga de quem já está classificado passa adiante, como manda o regulamento. {c.nao_disputam.map(nome).join(', ')} joga
        o Total Chess, mas não fica com vaga: não disputa o ciclo do título desde 2023.
      </p>
      <p className="nota">
        Regras: <a href="https://handbook.fide.com/files/handbook/FIDE_Candidates_Tournament_2028_Qualification_Paths.pdf">regulamento da FIDE</a>,{' '}
        <a href="https://www.fide.com/wp-content/uploads/Total-Chess-WCT-Regulations.pdf">Total Chess</a>. Pontuação do Circuit pela{' '}
        <a href="https://en.wikipedia.org/wiki/2026%E2%80%932027_FIDE_Circuit">Wikipedia</a>, que reproduz a da FIDE.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- evolução
function EvolucaoXadrez() {
  const [ritmo, setRitmo] = useState(ritmoAtual);
  const [campo, setCampo] = useState('primeiro');
  const nomes = {};
  for (const r of RITMOS.map(([k]) => k)) for (const j of projecao.rankings[r] ?? []) nomes[`${r}:${j.id}`] = nome(j.nome).split(' ').at(-1);
  for (const j of projecao.candidatos?.jogadores ?? []) nomes[`cand:${j.id}`] = nome(j.nome).split(' ').at(-1);
  const grupo = ritmo === 'cand' ? 'cand' : ritmo;
  const chaves = Object.keys(nomes).filter((k) => k.startsWith(`${grupo}:`));
  const campos = grupo === 'cand' ? [['total', 'Vaga'], ['vence', 'Vence']] : [['primeiro', 'Nº 1'], ['topo', 'Top 10']];
  const campoOk = campos.some(([k]) => k === campo) ? campo : campos[0][0];
  return (
    <>
      <Segmentado opcoes={[...RITMOS, ['cand', 'Candidates']]} valor={ritmo} mudar={setRitmo} />
      <Segmentado opcoes={campos} valor={campoOk} mudar={setCampo} />
      <Evolucao key={ritmo + campoOk} serie={evolucao} chaves={chaves} campo={campoOk}
        titulo={grupo === 'cand'
          ? `Chance de ${campoOk === 'total' ? 'vaga no' : 'vencer o'} Candidates 2028`
          : `Chance de terminar ${projecao.temporada} ${campoOk === 'primeiro' ? 'como nº 1' : 'no top 10'} (${NOME_RITMO[ritmo].toLowerCase()})`} rotulo={(k) => nomes[k]} />
    </>
  );
}

// ---------------------------------------------------------------- modelo
function Modelo() {
  const { modelos, ajuste, curva } = projecao;
  return (
    <>
      <section className="cartao texto">
        <h2>Como funciona</h2>
        <p>
          A força de cada jogador é o rating FIDE do ritmo. O Elo diz quantos pontos se espera de uma partida, mas não diz como eles
          se repartem: no clássico de elite mais da metade das partidas termina empatada, no blitz só uma em quatro. O trabalho do
          modelo é o empate. Ele é um logit ordenado: a diferença de rating, somada à vantagem das brancas, empurra a partida para um
          dos lados, e um limiar de empate, que pode crescer com o nível médio dos dois, decide quanto fica no meio. Nos dados, o
          nível pesa no rápido e no blitz (a elite empata mais), mas quase nada no clássico entre jogadores de 2500 para cima.
        </p>
        <p>
          Os quatro parâmetros de cada ritmo são ajustados por máxima verossimilhança nas partidas transmitidas pela Lichess desde 2023
          entre jogadores de média a partir de 2500. O backtest ajusta até um ano antes da última partida e mede no ano seguinte, fora
          da amostra, contra o Elo puro com a taxa média de empates. Na perda logarítmica (quanto menor, melhor), o modelo publicado
          fica em {BACKTEST.map((b) => `${b.ritmo} ${b.pub} contra ${b.elo}`).join('; ')}. A maior parte do ganho vem da cor: as brancas
          valem de 25 a 60 pontos de rating, conforme o ritmo.
        </p>
        <p>
          Nos torneios, os ratings ficam fixos e o que falta é sorteado {projecao.n.toLocaleString('pt-BR')} vezes. No ranking, a força
          verdadeira de cada jogador é o rating mais um desvio medido no histórico: a variação de 12 meses dos jogadores do topo é maior
          do que a sorte das partidas explica, e a diferença é esse desvio.
        </p>
      </section>
      <div className="xz-curva">
        {RITMOS.map(([r, rot]) => (
          <section key={r} className="cartao">
            <h2>{rot}</h2>
            <p className="nota">
              {ajuste[r].partidas.toLocaleString('pt-BR')} partidas de elite{ajuste[r].taxa_empate != null ? `, ${pct(ajuste[r].taxa_empate)} de empates` : ''}.
              {' '}Vantagem das brancas: {Math.round(modelos[r].b)} pontos de rating.
              {!ajuste[r].ajustado && ' Ainda com os valores de partida, sem ajuste.'}
            </p>
            {curva[r].map((c) => (
              <div key={c.nivel}>
                <div className="xz-faixa">Dois jogadores de {c.nivel}: brancas {pct(c.v)} · empate {pct(c.e)} · pretas {pct(c.d)}</div>
                <div className="xz-barra-emp" aria-hidden="true">
                  <span style={{ width: `${c.v * 100}%` }} /><span style={{ width: `${c.e * 100}%` }} /><span style={{ width: `${c.d * 100}%` }} />
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
      <section className="cartao texto">
        <h2>Fontes</h2>
        <p>
          Partidas e emparelhamentos: <a href="https://database.lichess.org/#broadcasts">base de transmissões</a> e{' '}
          <a href="https://lichess.org/api#tag/Broadcasts">API de transmissões</a> da Lichess. Ratings: a lista mensal da FIDE, pelo espelho
          que a Lichess mantém (o site da FIDE não responde aos servidores do GitHub).
        </p>
      </section>
    </>
  );
}
