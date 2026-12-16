import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/atp/projecao.json';
import evolucao from '../../../data/atp/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import './atp.css';

const N_E_SE = 1500;
const NOME_SUP = { duro: 'Duro', saibro: 'Saibro', grama: 'Grama', carpete: 'Carpete' };
const NIVEL_CURTO = { G: 'Grand Slam', M: 'Masters 1000', '500': 'ATP 500', '250': 'ATP 250' };
const mil = (x) => Math.round(x).toLocaleString('pt-BR');
const nomeDe = Object.fromEntries(projecao.jogadores.map((j) => [j.id, j.nome]));

export default function ATP() {
  const [vista, setVista] = useState('temporada');
  const escolherCampeao = (k, id) => setCampeoes((c) => {
    const n = { ...c };
    if (n[k] === id) delete n[k]; else n[k] = id;
    return n;
  });
  const [fora, setFora] = useState([]);
  const [campeoes, setCampeoes] = useState({}); // índice do torneio → id do jogador
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  const mexeu = fora.length + Object.keys(campeoes).length > 0;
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
    const indice = (id) => projecao.modelo.jogadores.findIndex((j) => j.id === id);
    const camp = Object.fromEntries(Object.entries(campeoes).map(([k, id]) => [k, indice(id)]));
    worker.current.postMessage({ modelo: projecao.modelo, fora: fora.map(indice), campeoes: camp, n: N_E_SE, pedido: id });
  }, [fora, campeoes]);

  const jogadores = useMemo(() => {
    if (!cenario) return projecao.jogadores;
    const porId = Object.fromEntries(cenario.jogadores.map((j) => [j.id, j]));
    return projecao.jogadores.map((j) => ({ ...j, ...porId[j.id], fora: fora.includes(j.id) }));
  }, [cenario]);

  const torneios = useMemo(() => {
    if (!cenario) return projecao.torneios;
    return projecao.torneios.map((t, k) => ({ ...t, chances: cenario.torneios[k].chances.slice(0, 16).map((c) => ({ ...c, nome: nomeDe[c.id] })) }));
  }, [cenario]);

  const alternar = (id) => setFora((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>ATP {projecao.temporada}</h1>
        <p className="sub">
          Elo por superfície no modelo do FiveThirtyEight. {projecao.n.toLocaleString('pt-BR')} simulações da temporada inteira,
          torneio a torneio, com partidas até {dataCurta(projecao.atualizado)} e o ranking de {dataCurta(projecao.ranking_data)}.
        </p>
      </section>

      {mexeu && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}:{' '}
            {[
              ...fora.map((id) => `${sobrenome(nomeDe[id])} fora da temporada`),
              ...Object.entries(campeoes).map(([k, id]) => `${sobrenome(nomeDe[id])} campeão em ${projecao.torneios[k].nome}`)
            ].join('; ')}.
          </span>
          <button onClick={() => { setFora([]); setCampeoes({}); }}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['temporada', 'Chances'], ['classificacao', 'Classificação'], ['torneios', 'Torneios'], ['uma', 'Uma temporada'],
          ['elo', 'Elo'], ['saude', 'Lesões'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'temporada' && <Temporada jogadores={jogadores} cenario={!!cenario} fora={fora} alternar={alternar} />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'torneios' && <Torneios torneios={torneios} cenario={!!cenario} campeoes={campeoes} escolher={escolherCampeao} />}
      {vista === 'uma' && <UmaTemporada fora={fora} campeoes={campeoes} />}
      {vista === 'elo' && <Elo />}
      {vista === 'saude' && <Saude />}
      {vista === 'evolucao' && <EvolucaoATP />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

const sobrenome = (n) => n.split(' ').slice(-1)[0];

const COLUNAS = [['top10', 'Top 10'], ['top1', 'Nº 1'], ['finals', 'Vai ao Finals'], ['titulo_finals', 'Ganha o Finals']];

function Temporada({ jogadores, cenario, fora, alternar }) {
  const [ordem, setOrdem] = useState('pontos');
  const [todos, setTodos] = useState(false);
  const lista = [...jogadores].sort((a, b) => b[ordem] - a[ordem] || a.rank - b.rank);
  const mostrados = todos ? lista : lista.slice(0, 30);
  const top1 = [...jogadores].sort((a, b) => b.top1 - a.top1)[0];
  const slam = [...jogadores].sort((a, b) => b.slams - a.slams)[0];
  const cab = (k, r) => <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;
  return (
    <>
      <div className="atp-destaques">
        <div><span>Favorito a nº 1</span><strong>{sobrenome(top1.nome)}</strong><span>{pct(top1.top1)}</span></div>
        <div><span>Mais Slams</span><strong>{sobrenome(slam.nome)}</strong><span>{slam.slams.toFixed(2).replace('.', ',')} esperados</span></div>
        <div><span>Torneios</span><strong>{projecao.torneios.length}</strong><span>mais o ATP Finals</span></div>
      </div>
      <section className="cartao">
        <h2>Ranking de fim de ano e corrida ao ATP Finals</h2>
        <div className="rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th className="num">Hoje</th>
                <th className="fixa">Jogador</th>
                <th className="num">Idade</th>
                {cab('elo', 'Elo')}
                {cab('pontos', `Pontos ${projecao.temporada}`)}
                {COLUNAS.map(([k, r]) => cab(k, r))}
                {cab('slams', 'Slams')}
                <th>E se</th>
              </tr>
            </thead>
            <tbody>
              {mostrados.map((j) => (
                <tr key={j.id} className={j.fora ? 'atp-fora' : ''}>
                  <td className="num discreto">{j.rank}</td>
                  <td className="fixa"><strong>{j.nome}</strong></td>
                  <td className="num discreto">{j.idade ?? '–'}</td>
                  <td className="num">{Math.round(j.elo)} <Idade d={j.ajuste_idade} /></td>
                  <td className="num">{mil(j.pontos)} <span className="discreto">±{mil(j.pontos_dp)}</span></td>
                  {COLUNAS.map(([k]) => <CelProb key={k} p={j[k]} />)}
                  <td className="num">{j.slams >= 0.005 ? j.slams.toFixed(2).replace('.', ',') : '–'}</td>
                  <td><button className="mini" onClick={() => alternar(j.id)}>{fora.includes(j.id) ? 'Volta' : 'Tirar'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!todos && lista.length > 30 && <button className="mini" onClick={() => setTodos(true)}>Mostrar os {lista.length}</button>}
        <p className="nota">
          {cenario ? 'Chances do seu cenário, refeitas no aparelho com menos simulações. ' : ''}
          Pontos: média das simulações (± desvio). No fim do ano o ranking é a soma dos pontos da temporada, então "Nº 1" e "Top 10"
          são as chances de terminar {projecao.temporada} nessas posições. "Slams" é o número esperado de títulos de Grand Slam.
          O número pequeno ao lado do Elo é o ajuste de idade aplicado na virada para {projecao.temporada}.
          Toque em "Tirar" para ver o ano sem um jogador (lesão, por exemplo).
        </p>
      </section>
    </>
  );
}

function Torneios({ torneios, cenario, campeoes, escolher }) {
  const proximo = torneios.findIndex((t) => !t.terminado);
  const publicadas = projecao.chaves.filter((c) => c.publicada);
  const [sel, setSel] = useState(publicadas.length ? `chave:${publicadas[0].id}` : `t:${Math.max(0, proximo)}`);
  const atual = sel.startsWith('chave:') ? null : torneios[+sel.slice(2)];
  const chave = sel.startsWith('chave:') ? projecao.chaves.find((c) => `chave:${c.id}` === sel) : null;
  return (
    <div className="atp-g2">
      <section className="cartao">
        <h2>Calendário {projecao.temporada}</h2>
        <div className="atp-lista-wrap">
          <ul className="atp-lista">
            {publicadas.map((c) => (
              <li key={c.id}>
                <button className={sel === `chave:${c.id}` ? 'ativo' : ''} onClick={() => setSel(`chave:${c.id}`)}>
                  <span className="data">{dataCurta(c.inicio)}</span>
                  <span className="nome">{c.nome}<span className="nivel">chave publicada</span></span>
                  <span className="fav">{sobrenome(c.jogadores[0].nome)} {pct(c.jogadores[0].chances.at(-1))}</span>
                </button>
              </li>
            ))}
            {torneios.map((t, k) => {
              const f = t.chances[0];
              return (
                <li key={t.id}>
                  <button className={sel === `t:${k}` ? 'ativo' : ''} onClick={() => setSel(`t:${k}`)}>
                    <span className="data">{dataCurta(t.inicio)}</span>
                    <span className="nome"><i className={`atp-sup ${t.superficie}`} />{t.nome}<span className="nivel">{NIVEL_CURTO[t.nivel]}{t.terminado ? ' · terminado' : ''}</span></span>
                    <span className="fav">{f ? `${sobrenome(f.nome ?? '')} ${pct(f.campeao)}` : ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
      {atual && <Torneio t={atual} k={+sel.slice(2)} cenario={cenario} campeao={campeoes[+sel.slice(2)]} escolher={escolher} />}
      {chave && <ChavePublicada c={chave} />}
    </div>
  );
}

function Torneio({ t, k, cenario, campeao, escolher }) {
  return (
    <section className="cartao">
      <h2><i className={`atp-sup ${t.superficie}`} />{t.nome} <span className="discreto">· {NIVEL_CURTO[t.nivel]}</span></h2>
      <p className="nota">
        {NOME_SUP[t.superficie]}, chave de {t.tamanho}, melhor de {t.melhor_de} sets, a partir de {dataCurta(t.inicio)}.
        {t.campeao_anterior ? ` Campeão em ${projecao.temporada - 1}: ${t.campeao_anterior}.` : ''}
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr><th className="fixa">Jogador</th><th className="num">Joga</th><th className="num">Quartas</th><th className="num">Semi</th><th className="num">Final</th><th className="num">Título</th>{!t.terminado && <th>E se</th>}</tr>
          </thead>
          <tbody>
            {t.chances.map((c) => (
              <tr key={c.id}>
                <td className="fixa"><strong>{c.nome}</strong></td>
                <td className="num discreto">{c.jogar == null ? '–' : pct(c.jogar)}</td>
                <CelProb p={c.qf} /><CelProb p={c.sf} /><CelProb p={c.final} /><CelProb p={c.campeao} />
                {!t.terminado && <td><button className={`mini ${campeao === c.id ? 'ativo' : ''}`} onClick={() => escolher(k, c.id)}>{campeao === c.id ? 'Soltar' : 'Campeão'}</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'No seu cenário. ' : ''}
        Antes de a chave sair, quem joga é sorteado pela agenda do ano anterior e pelo ranking, e a chave é sorteada a cada simulação
        com as regras de cabeças de chave. As chances já contam com a chance de o jogador nem entrar no torneio ("Joga").
        Quando a chave oficial sai, o torneio passa a ser simulado com ela. Toque em "Campeão" para fixar quem ganha e ver o efeito no
        ranking e no ATP Finals.
      </p>
    </section>
  );
}

function ChavePublicada({ c }) {
  const nomes = { R64: '2ª rodada', R32: '3ª rodada', R16: 'Oitavas', QF: 'Quartas', SF: 'Semi', F: 'Final', V: 'Título' };
  const n = Math.min(5, c.rodadas.length);
  const cols = c.rodadas.slice(-n);
  return (
    <section className="cartao">
      <h2><i className={`atp-sup ${c.superficie}`} />{c.nome}</h2>
      <p className="nota">{c.local} · chave oficial, simulada 20 mil vezes. Chance de chegar a cada rodada.</p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Jogador</th><th className="num">Elo</th>{cols.map((r) => <th key={r} className="num">{nomes[r] ?? r}</th>)}</tr></thead>
          <tbody>
            {c.jogadores.filter((j) => j.nome && j.nome !== 'TBD').slice(0, 32).map((j) => (
              <tr key={j.nome}>
                <td className="fixa"><strong>{j.nome}</strong>{j.seed ? <span className="discreto"> ({j.seed})</span> : null}</td>
                <td className="num">{j.elo}</td>
                {j.chances.slice(-n).map((p, i) => <CelProb key={i} p={p} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const porIdJog = Object.fromEntries(projecao.jogadores.map((j) => [j.id, j]));
const pctS = (x) => (x == null ? '–' : `${(x * 100).toFixed(1).replace('.', ',')}%`);

function Elo() {
  const [sup, setSup] = useState('elo');
  const lista = [...projecao.elo].map((j) => ({ ...j, saque: porIdJog[j.id]?.saque ?? null, devolucao: porIdJog[j.id]?.devolucao ?? null }))
    .sort((a, b) => (b[sup] ?? 0) - (a[sup] ?? 0));
  return (
    <section className="cartao">
      <Segmentado opcoes={[['elo', 'Geral'], ['duro', 'Duro'], ['saibro', 'Saibro'], ['grama', 'Grama'], ['saque', 'Saque'], ['devolucao', 'Devolução']]} valor={sup} mudar={setSup} />
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Jogador</th><th className="num">Idade</th><th className="num">Geral</th><th className="num">Duro</th><th className="num">Saibro</th><th className="num">Grama</th><th className="num">Saque</th><th className="num">Devolução</th><th className="num">Ranking</th><th className="num">Partidas</th></tr></thead>
          <tbody>
            {lista.map((j, i) => (
              <tr key={j.id}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><strong>{j.nome}</strong></td>
                <td className="num discreto">{j.idade ?? '–'}</td>
                {['elo', 'duro', 'saibro', 'grama'].map((k) => <td key={k} className="num" style={k === sup ? { fontWeight: 700 } : undefined}>{Math.round(j[k])}</td>)}
                {['saque', 'devolucao'].map((k) => <td key={k} className="num" style={k === sup ? { fontWeight: 700 } : undefined}>{pctS(j[k])}</td>)}
                <td className="num discreto">{j.rank ?? '–'}</td>
                <td className="num discreto">{j.partidas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Nota Elo de quem jogou nos últimos 12 meses, com pelo menos 20 partidas no circuito. A previsão de uma partida usa a média
        da nota geral com a da superfície; 100 pontos de diferença dão uns 61% de chance ao favorito. As notas já
        incluem o ajuste de idade da virada para {projecao.temporada}. Saque e devolução: chance de ganhar um ponto sacando e devolvendo contra
        um jogador médio em quadra dura, pelo modelo de pontos (só para quem está no ranking).
      </p>
    </section>
  );
}

function Saude() {
  return (
    <section className="cartao">
      <p className="nota">
        Tirado só dos resultados dos últimos 12 meses: abandonos no meio da partida, W.O. dados e há quantas semanas o jogador não
        entra em quadra (contado até o último torneio do circuito). Quem está parado há mais de {projecao.parametros.semanasAfastado} semanas
        aparece como afastado e tem metade da chance de jogar até fevereiro. Cada abandono ou W.O. aumenta a chance de faltar a um torneio.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">Ranking</th><th className="fixa">Jogador</th><th>Situação</th><th className="num">Abandonos</th><th className="num">W.O.</th><th>Última partida</th><th className="num">Falta a um torneio</th><th>Ocorrências</th></tr></thead>
          <tbody>
            {projecao.saude.map((s) => (
              <tr key={s.id}>
                <td className="num discreto">{s.rank}</td>
                <td className="fixa"><strong>{s.nome}</strong></td>
                <td>{s.afastado ? <span className="selo">afastado {s.semanas_sem_jogar} sem.</span> : 'jogando'}</td>
                <td className="num">{s.abandonos || '–'}</td>
                <td className="num">{s.wo || '–'}</td>
                <td>{dataCurta(s.ultima)}</td>
                <td className="num">{pct(s.desistencia)}</td>
                <td className="atp-eventos">{s.eventos.map((e) => `${e.tipo} em ${e.torneio} (${dataCurta(e.data)})`).join('; ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Modelo() {
  const p = projecao.parametros;
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        Cada jogador tem uma nota Elo geral e uma para cada superfície (duro, saibro e grama). Depois de cada partida, o vencedor
        ganha pontos e o perdedor perde, mais quando o resultado surpreende. O tamanho do ajuste (K) cai com a experiência:
        K = {p.kBase} / (partidas + {p.kDesloc})^{String(p.kExpoente).replace('.', ',')}, como no Elo de tênis do FiveThirtyEight; nos Grand Slams o K é
        {' '}{String(p.multSlam).replace('.', ',')}× maior. W.O. não conta.
      </p>
      <p>
        A chance numa partida usa a média da nota geral com a da superfície. Como o Elo puro é confiante demais, a diferença de notas
        é encolhida em {Math.round((1 - p.escala) * 100)}% (medido de 2010 a 2017 e conferido de 2018 em diante). Nos Grand Slams, a chance é
        convertida de melhor de 3 para melhor de 5 sets, o que favorece o melhor jogador.
      </p>
      <h2>Pontos no saque</h2>
      <p>
        Além do Elo, cada jogador tem uma chance de ganhar um ponto no próprio saque e uma na devolução, tiradas das estatísticas de cada
        partida (pontos sacados e pontos ganhos com o primeiro e o segundo saque) e corrigidas pelo adversário e pela superfície. Com essas
        duas chances, uma conta fechada leva do ponto ao game, do game ao set (com tie-break; de 10 pontos no set decisivo dos Slams) e do
        set à partida. A chance publicada mistura essa conta com o Elo, com peso de {Math.round(p.saque.peso * 100)}% para os pontos, o peso
        que melhor previu 2010–2017. De 2018 em diante, fora da amostra, a mistura erra menos que o Elo sozinho, e ganha mais nos Slams.
      </p>
      <h2>Idade</h2>
      <p>
        Na virada de cada ano, a nota de cada jogador anda o que a idade dele costuma render no ano seguinte. A curva abaixo foi medida na
        base de 1990 a 2016 (variação média do Elo de 1º de janeiro a 1º de janeiro, por idade) e entra com {Math.round(p.fatorIdade * 100)}% do
        tamanho, a fração que melhor previu 2010–2017. Fora da amostra (2018 em diante), ela melhora a previsão mais que qualquer outro
        ajuste do modelo. Já com os 75%, quem tem 18 a 20 anos ganha de 20 a 60 pontos, o auge fica entre 24 e 25, e a partir dos 26 a
        nota cai de 5 a 20 pontos por ano.
      </p>
      <CurvaIdade curva={projecao.curva_idade} fator={p.fatorIdade} />
      <p>
        A temporada é simulada {projecao.n.toLocaleString('pt-BR')} vezes, com o calendário do ano anterior. Em cada simulação, cada
        jogador decide os torneios pela própria agenda do ano passado (Slams e Masters quase sempre), pode desistir, as chaves são
        sorteadas com as cabeças de chave, as vagas que sobram vão para qualifiers e convidados, e os pontos seguem a tabela da ATP. Os
        oito primeiros da corrida jogam o ATP Finals. A forma de cada jogador varia entre simulações (±{p.sigmaTemporada} pontos de Elo).
      </p>
      <p>
        No backtest de 2010 a 2026 (cerca de 48 mil partidas do circuito), o modelo acerta 67,0% dos vencedores, com perda logarítmica
        de 0,601 (0,605 sem a curva de idade; 0,609 sem a calibração; 0,607 só com a nota geral). Seguir o ranking da ATP acerta 65,5%.
      </p>
      <p>
        Dados: partidas da base <a href="https://stats.tennismylife.org/tennis-match-database">TennisMyLife</a> (formato da base de
        Jeff Sackmann, uso não comercial), ranking e chaves da ESPN. Próxima etapa: chance de cada placar e de cada game na partida.
      </p>
    </section>
  );
}

const Idade = ({ d }) => (d ? <span className={`discreto ${d > 0 ? 'pos' : 'neg'}`} style={{ fontSize: 12 }}>{d > 0 ? '+' : '−'}{Math.abs(Math.round(d))}</span> : null);

function CurvaIdade({ curva, fator }) {
  const idades = Object.keys(curva).map(Number).sort((a, b) => a - b);
  const L = 640, A = 200, m = { e: 40, d: 10, c: 10, b: 28 };
  const vals = idades.map((k) => curva[k] * fator);
  const max = Math.max(...vals), min = Math.min(...vals);
  const x = (i) => m.e + (i / (idades.length - 1)) * (L - m.e - m.d);
  const y = (v) => m.c + ((max - v) / (max - min)) * (A - m.c - m.b);
  const bw = (L - m.e - m.d) / idades.length * 0.7;
  return (
    <svg viewBox={`0 0 ${L} ${A}`} className="grafico" role="img" aria-label="Ajuste de Elo por idade">
      <line x1={m.e} x2={L - m.d} y1={y(0)} y2={y(0)} className="grade" />
      {[max, 0, min].map((v) => <text key={v} x={m.e - 6} y={y(v) + 4} textAnchor="end" className="eixo">{v > 0 ? '+' : ''}{Math.round(v)}</text>)}
      {idades.map((k, i) => (
        <g key={k}>
          <rect x={x(i) - bw / 2} width={bw} y={Math.min(y(0), y(vals[i]))} height={Math.abs(y(vals[i]) - y(0))} fill={vals[i] >= 0 ? 'var(--pos)' : 'var(--neg)'} rx="2" />
          {(k % 2 === 0) && <text x={x(i)} y={A - 8} textAnchor="middle" className="eixo">{k}</text>}
        </g>
      ))}
    </svg>
  );
}

function Classificacao() {
  const [ordem, setOrdem] = useState('rank');
  const proj = Object.fromEntries(projecao.jogadores.map((j) => [j.id, j]));
  const lista = projecao.classificacao.map((c) => ({ ...c, pontos: proj[c.id]?.pontos ?? 0, finals: proj[c.id]?.finals ?? 0 }))
    .sort((a, b) => (ordem === 'rank' ? a.rank - b.rank : b[ordem] - a[ordem] || a.rank - b.rank));
  const comecou = lista.some((j) => j.corrida > 0);
  const naCorrida = new Set([...lista].sort((a, b) => b.corrida - a.corrida || a.rank - b.rank).slice(0, 8).map((j) => j.id));
  const cab = (k, r) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;
  return (
    <section className="cartao">
      <h2>Ranking da ATP hoje e corrida {projecao.temporada}</h2>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              {cab('rank', 'Ranking')}
              <th className="fixa">Jogador</th>
              <th className="num">Idade</th>
              {cab('pontos_atp', 'Pontos ATP')}
              {cab('corrida', `Corrida ${projecao.temporada}`)}
              {cab('pontos', 'Projeção')}
              {cab('finals', 'Vai ao Finals')}
            </tr>
          </thead>
          <tbody>
            {lista.map((j) => (
              <tr key={j.id}>
                <td className="num discreto">{j.rank}</td>
                <td className="fixa"><strong>{j.nome}</strong></td>
                <td className="num discreto">{j.idade ?? '–'}</td>
                <td className="num">{mil(j.pontos_atp)}</td>
                <td className="num">{mil(j.corrida)} {comecou && naCorrida.has(j.id) ? <span className="selo">Finals</span> : null}</td>
                <td className="num">{mil(j.pontos)}</td>
                <CelProb p={j.finals} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Ranking e pontos da ATP de {dataCurta(projecao.ranking_data)} (ESPN), somando as últimas 52 semanas. A corrida conta só os pontos
        de {projecao.temporada} e é ela que leva ao ATP Finals; no fim do ano, ranking e corrida coincidem.
        {comecou ? ' O selo marca os oito que hoje iriam ao ATP Finals.' : ` A temporada ${projecao.temporada} ainda não começou: todos estão com zero.`} A projeção é a média de pontos
        nas simulações.
      </p>
    </section>
  );
}

function EvolucaoATP() {
  const [campo, setCampo] = useState('finals');
  const titulos = { finals: 'Chance de ir ao ATP Finals', top1: 'Chance de terminar o ano como nº 1', slams: 'Slams esperados no ano' };
  return (
    <>
      <Segmentado opcoes={[['finals', 'ATP Finals'], ['top1', 'Nº 1'], ['slams', 'Slams']]} valor={campo} mudar={setCampo} />
      <Evolucao key={campo} serie={evolucao} chaves={Object.keys(evolucao.at(-1)?.valores ?? {})} campo={campo} titulo={titulos[campo]}
        rotulo={(k) => sobrenome(nomeDe[k] ?? k)} />
      <p className="nota">Um ponto por dia com partida nova. Os Slams esperados aparecem na mesma escala de porcentagem (1,00 = 100%).</p>
    </>
  );
}

const NOMES_NIVEL = { G: 'Grand Slams', M: 'Masters 1000', '500': 'ATP 500', '250': 'ATP 250' };

function UmaTemporada({ fora, campeoes }) {
  const [res, setRes] = useState(null);
  const [rodada, setRodada] = useState(0);
  const worker = useRef(null);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setRes(data);
    const indice = (id) => projecao.modelo.jogadores.findIndex((j) => j.id === id);
    const camp = Object.fromEntries(Object.entries(campeoes).map(([k, id]) => [k, indice(id)]));
    setRes(null);
    worker.current.postMessage({ modelo: projecao.modelo, fora: fora.map(indice), campeoes: camp, n: 1, rastro: true,
      semente: Math.floor(Math.random() * 2 ** 31), pedido: rodada });
  }, [rodada]);
  useEffect(() => () => worker.current?.terminate(), []);

  const nomeI = (i) => (i == null || i < 0 ? 'qualifier/convidado' : projecao.modelo.jogadores[i] ? nomeDe[projecao.modelo.jogadores[i].id] : '?');
  if (!res) return <section className="cartao"><p className="nota">Sorteando uma temporada…</p></section>;
  const r = res.rastro;
  const porNivel = ['G', 'M', '500', '250'].map((nv) => [nv, r.torneios.filter((x) => projecao.torneios[x.k].nivel === nv)]);
  const f = r.finals;
  return (
    <>
      <div className="aviso-cenario" style={{ background: 'var(--cartao)', color: 'var(--texto)' }}>
        <span>Um futuro possível, sorteado agora, não o mais provável.{fora.length + Object.keys(campeoes).length ? ' Respeita o seu cenário.' : ''}</span>
        <button onClick={() => setRodada((x) => x + 1)}>Sortear outra temporada</button>
      </div>
      <section className="cartao">
        <h2>ATP Finals</h2>
        <p><strong>Campeão: {nomeI(f.campeao)}</strong> · final contra {nomeI(f.finalistas.find((x) => x !== f.campeao))}</p>
        <p className="nota">
          Grupo A: {f.grupos[0].map(nomeI).map(sobrenome).join(', ')} · Grupo B: {f.grupos[1].map(nomeI).map(sobrenome).join(', ')}.
          Semifinais: {sobrenome(nomeI(f.semifinalistas[0][0]))} × {sobrenome(nomeI(f.semifinalistas[1][1]))} e {sobrenome(nomeI(f.semifinalistas[1][0]))} × {sobrenome(nomeI(f.semifinalistas[0][1]))}.
        </p>
      </section>
      <section className="cartao">
        <h2>Ranking no fim de {projecao.temporada}</h2>
        <div className="rolagem">
          <table className="tabela">
            <thead><tr><th className="num">#</th><th className="fixa">Jogador</th><th className="num">Pontos</th><th className="num">Hoje</th></tr></thead>
            <tbody>
              {r.ranking.slice(0, 20).map((x, p) => (
                <tr key={x.i}>
                  <td className="num discreto">{p + 1}</td>
                  <td className="fixa"><strong>{nomeI(x.i)}</strong></td>
                  <td className="num">{mil(x.pontos)}</td>
                  <td className="num discreto">{projecao.modelo.jogadores[x.i].rank}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {porNivel.map(([nv, lista]) => (
        <section className="cartao" key={nv}>
          <h2>{NOMES_NIVEL[nv]}</h2>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th>Data</th><th className="fixa">Torneio</th><th>Campeão</th><th>Vice</th>{nv === 'G' || nv === 'M' ? <th>Semifinalistas</th> : null}</tr></thead>
              <tbody>
                {lista.map((x) => {
                  const t = projecao.torneios[x.k];
                  return (
                    <tr key={x.k}>
                      <td className="discreto">{dataCurta(t.inicio)}</td>
                      <td className="fixa"><i className={`atp-sup ${t.superficie}`} />{t.nome}</td>
                      <td><strong>{nomeI(x.campeao)}</strong>{x.real ? <span className="discreto"> (real)</span> : null}</td>
                      <td>{x.real ? '–' : nomeI(x.vice)}</td>
                      {nv === 'G' || nv === 'M' ? <td className="discreto">{x.real ? '–' : (x.semis ?? []).map((i) => sobrenome(nomeI(i))).join(', ')}</td> : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
