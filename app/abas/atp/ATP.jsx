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
  const [fora, setFora] = useState([]);
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  useEffect(() => {
    if (!fora.length) { setCenario(null); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    const indices = fora.map((id) => projecao.modelo.jogadores.findIndex((j) => j.id === id));
    worker.current.postMessage({ modelo: projecao.modelo, fora: indices, n: N_E_SE, pedido: id });
  }, [fora]);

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

      {fora.length > 0 && (
        <div className="aviso-cenario" role="status">
          <span>
            {calculando ? 'Recalculando…' : 'Seu cenário'}: {fora.map((id) => nomeDe[id]).join(', ')} fora da temporada.
          </span>
          <button onClick={() => setFora([])}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['temporada', 'Temporada'], ['torneios', 'Torneios'], ['elo', 'Elo'], ['saude', 'Lesões'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {vista === 'temporada' && <Temporada jogadores={jogadores} cenario={!!cenario} fora={fora} alternar={alternar} />}
      {vista === 'torneios' && <Torneios torneios={torneios} cenario={!!cenario} />}
      {vista === 'elo' && <Elo />}
      {vista === 'saude' && <Saude />}
      {vista === 'evolucao' && (
        <Evolucao serie={evolucao} chaves={Object.keys(evolucao.at(-1)?.valores ?? {})} campo="finals" titulo="Chance de ir ao ATP Finals" rotulo={(k) => sobrenome(nomeDe[k] ?? k)} />
      )}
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

function Torneios({ torneios, cenario }) {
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
      {atual && <Torneio t={atual} cenario={cenario} />}
      {chave && <ChavePublicada c={chave} />}
    </div>
  );
}

function Torneio({ t, cenario }) {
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
            <tr><th className="fixa">Jogador</th><th className="num">Joga</th><th className="num">Quartas</th><th className="num">Semi</th><th className="num">Final</th><th className="num">Título</th></tr>
          </thead>
          <tbody>
            {t.chances.map((c) => (
              <tr key={c.id}>
                <td className="fixa"><strong>{c.nome}</strong></td>
                <td className="num discreto">{c.jogar == null ? '–' : pct(c.jogar)}</td>
                <CelProb p={c.qf} /><CelProb p={c.sf} /><CelProb p={c.final} /><CelProb p={c.campeao} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'No seu cenário. ' : ''}
        Antes de a chave sair, quem joga é sorteado pela agenda do ano anterior e pelo ranking, e a chave é sorteada a cada simulação
        com as regras de cabeças de chave. As chances já contam com a chance de o jogador nem entrar no torneio ("Joga").
        Quando a chave oficial sai, o torneio passa a ser simulado com ela.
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

function Elo() {
  const [sup, setSup] = useState('elo');
  const lista = [...projecao.elo].sort((a, b) => b[sup] - a[sup]);
  return (
    <section className="cartao">
      <Segmentado opcoes={[['elo', 'Geral'], ['duro', 'Duro'], ['saibro', 'Saibro'], ['grama', 'Grama']]} valor={sup} mudar={setSup} />
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Jogador</th><th className="num">Idade</th><th className="num">Geral</th><th className="num">Duro</th><th className="num">Saibro</th><th className="num">Grama</th><th className="num">Ranking</th><th className="num">Partidas</th></tr></thead>
          <tbody>
            {lista.map((j, i) => (
              <tr key={j.id}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><strong>{j.nome}</strong></td>
                <td className="num discreto">{j.idade ?? '–'}</td>
                {['elo', 'duro', 'saibro', 'grama'].map((k) => <td key={k} className="num" style={k === sup ? { fontWeight: 700 } : undefined}>{Math.round(j[k])}</td>)}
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
        incluem o ajuste de idade da virada para {projecao.temporada}.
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
        Jeff Sackmann, uso não comercial), ranking e chaves da ESPN. Próxima etapa: modelo de pontos no saque.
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
