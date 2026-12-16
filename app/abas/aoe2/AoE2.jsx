import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/aoe2/projecao.json';
import evolucao from '../../../data/aoe2/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import { chanceSerie } from '../../../engine/aoe2/serie.mjs';
import { chancePartida, sigmoide, DIMENSOES } from '../../../engine/aoe2/modelo.mjs';
import { mulberry32 } from '../../../engine/rng.mjs';
import './aoe2.css';

const NOME_DIM = { aberto: 'Aberto', fechado: 'Fechado', agua: 'Água', hibrido: 'Híbrido' };
const civNome = (c) => (c ? c.split('_').map((p) => p[0].toUpperCase() + p.slice(1)).join(' ') : '–');
const dolar = (v) => (v == null ? '–' : `US$ ${Math.round(v).toLocaleString('pt-BR')}`);
const N_E_SE = 3000;

export default function AoE2() {
  const [vista, setVista] = useState('torneios');
  return (
    <div className="aba">
      <section className="cabeca">
        <h1>Age of Empires II</h1>
        <p className="sub">
          Torneios S-Tier quando a chave sai, a ladder 1v1 projetada até o fim de {projecao.temporada} e a força das civilizações por
          tipo de mapa, medida nas partidas de alto nível{projecao.atualizado ? `, com dados até ${dataCurta(projecao.atualizado)}` : ''}.
        </p>
      </section>
      <Segmentado
        opcoes={[['torneios', 'Torneios'], ['chances', 'Chances'], ['classificacao', 'Classificação'], ['jogos', 'Jogos'], ['temporada', 'Uma temporada'],
          ['civs', 'Civs'], ['confronto', 'Confronto'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />
      {vista === 'torneios' && <Torneios />}
      {vista === 'chances' && <Chances />}
      {vista === 'classificacao' && <Classificacao />}
      {vista === 'jogos' && <Jogos />}
      {vista === 'temporada' && <UmaTemporada />}
      {vista === 'civs' && <Civs />}
      {vista === 'confronto' && <Confronto />}
      {vista === 'evolucao' && <EvolucaoAoe />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

// ---------------------------------------------------------------- worker
function useWorker() {
  const ref = useRef(null);
  const pend = useRef(new Map());
  useEffect(() => {
    const w = new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { pend.current.get(data.pedido)?.(data); pend.current.delete(data.pedido); };
    ref.current = w;
    return () => w.terminate();
  }, []);
  return (msg) => new Promise((ok) => {
    const pedido = Math.random();
    pend.current.set(pedido, ok);
    ref.current?.postMessage({ ...msg, pedido });
  });
}

// ---------------------------------------------------------------- torneios
function Torneios() {
  const lista = projecao.torneios ?? [];
  const [id, setId] = useState(lista[0]?.id);
  if (!lista.length) return <SemTorneios />;
  const t = lista.find((x) => x.id === id) ?? lista[0];
  return (
    <>
      <div className="fichas aoe-subabas">
        {lista.map((x) => (
          <button key={x.id} className={x.id === t.id ? 'ativo' : ''} onClick={() => setId(x.id)}>{x.nome}</button>
        ))}
      </div>
      <Torneio key={t.id} t={t} />
    </>
  );
}

function SemTorneios() {
  const hist = projecao.historicoTorneios ?? [];
  return (
    <>
      <Calendario />
      <TemporadaS />
      {hist.length > 0 && (
        <section className="cartao">
          <h2>S-Tier já disputados</h2>
          <ul className="aoe-hist">{hist.slice(-12).reverse().map((h) => <li key={h.id}>{h.nome} <span className="nota">{dataCurta(h.inicio)}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}

function Calendario() {
  const cal = projecao.calendario ?? [];
  if (!cal.length) return null;
  return (
    <section className="cartao">
      <h2>Próximos S-Tier</h2>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Torneio</th><th>Datas</th><th className="num">Prêmio</th><th>Local</th><th className="num">Jogadores</th></tr></thead>
          <tbody>{cal.map((e) => (
            <tr key={e.id}>
              <td className="fixa">{e.nome}</td>
              <td>{dataCurta(e.inicio)}{e.fim !== e.inicio ? ` a ${dataCurta(e.fim)}` : ''}</td>
              <td className="num">{e.premio ? dolar(e.premio) : 'a anunciar'}</td>
              <td>{e.local}</td>
              <td className="num">{e.participantes ?? 'a anunciar'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="nota">
        Cada torneio vira uma subseção aqui, com chave, chances e "e se", quando a lista de jogadores e a chave saem. Até lá ele entra na
        temporada abaixo com o campo estimado.
      </p>
    </section>
  );
}

function TemporadaS() {
  const lista = projecao.temporadaS ?? [];
  const cal = projecao.calendario ?? [];
  if (!lista.length) return null;
  const curto = (nome) => nome.replace(/: .*$/, '').replace(/ \(.*\)$/, '').replace('T90 Titans League 6', 'TTL 6');
  return (
    <section className="cartao">
      <h2>Temporada S-Tier {projecao.temporada}</h2>
      <p className="nota">
        Campo estimado: 3/4 das vagas para os mais fortes (com a forma variando), o resto de qualificatória; 16 jogadores quando o número
        não saiu. Chave simples, melhor de 5 e final melhor de 7. Prêmio pela divisão típica (40% ao campeão, 20% ao vice, 10% e 5%) quando a
        oficial não saiu. Por enquanto a força é a da ladder; o Elo de torneio entra com a coleta da Liquipedia.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Jogador</th>{cal.map((e) => <th key={e.id} className="num">{curto(e.nome)}</th>)}<th className="num">Algum título</th><th className="num">Títulos esp.</th><th className="num">Prêmio esp.</th></tr></thead>
          <tbody>{lista.slice(0, 25).map((j) => (
            <tr key={j.id}>
              <td className="fixa">{j.nome}</td>
              {cal.map((e) => <CelProb key={e.id} p={j.porEvento?.[e.id] ?? 0} />)}
              <CelProb p={j.algum} />
              <td className="num">{j.titulos.toFixed(2).replace('.', ',')}</td>
              <td className="num">{dolar(j.premio)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function Torneio({ t }) {
  const pedir = useWorker();
  const [escolhas, setEscolhas] = useState({});
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (!Object.keys(escolhas).length) { setRes(null); return; }
    let vivo = true;
    pedir({ tipo: 'torneio', torneio: t.torneio, ctx: { mapas: projecao.mapas, civs: projecao.civs.tabela }, escolhas, n: N_E_SE })
      .then((r) => vivo && setRes(r));
    return () => { vivo = false; };
  }, [escolhas]);
  const jogadores = res?.jogadores ?? t.jogadores;
  const fases = [...new Set(t.series.map((s) => s.fase))];
  const fixar = (s, lado) => setEscolhas((e) => {
    const quem = lado === 'a' ? s.a.jogador : s.b.jogador;
    const n = { ...e };
    if (n[s.id] === quem) delete n[s.id]; else n[s.id] = quem;
    return n;
  });
  return (
    <>
      <section className="cartao">
        <div className="aoe-torneio-cab">
          <h2>{t.nome}</h2>
          <span className="nota">{dataCurta(t.inicio)}{t.fim ? ` a ${dataCurta(t.fim)}` : ''} · {dolar(t.premio)}</span>
        </div>
        {Object.keys(escolhas).length > 0 && (
          <p className="nota">Com o seu "e se" ({Object.keys(escolhas).length} série{Object.keys(escolhas).length > 1 ? 's' : ''} fixada{Object.keys(escolhas).length > 1 ? 's' : ''}). <button className="link" onClick={() => setEscolhas({})}>Limpar</button></p>
        )}
        <div className="rolagem">
          <table className="tabela">
            <thead><tr><th className="fixa">Jogador</th>{fases.slice(1).map((f) => <th key={f} className="num">{f}</th>)}<th className="num">Título</th><th className="num">Prêmio esp.</th></tr></thead>
            <tbody>
              {jogadores.map((j) => (
                <tr key={j.id}>
                  <td className="fixa">{j.nome}</td>
                  {fases.slice(1).map((f) => <CelProb key={f} p={j.fases?.[f] ?? 0} />)}
                  <CelProb p={j.titulo} />
                  <td className="num">{dolar(j.premio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="cartao">
        <h2>Chave</h2>
        <p className="nota">Toque num jogador para fixá-lo como vencedor da série.</p>
        {fases.map((f) => (
          <div key={f} className="aoe-fase">
            <h3>{f}</h3>
            {t.series.filter((s) => s.fase === f).map((s) => <Serie key={s.id} s={s} escolhido={escolhas[s.id]} fixar={fixar} />)}
          </div>
        ))}
      </section>
    </>
  );
}

function Serie({ s, escolhido, fixar }) {
  const nomeLado = (f) => f?.jogador ?? (f?.vencedor ? 'a definir' : '–');
  const pa = s.chanceJogo;
  const feito = Boolean(s.vencedor);
  return (
    <div className={`aoe-serie ${feito ? 'feita' : ''}`}>
      {['a', 'b'].map((l) => {
        const f = s[l];
        const ganhou = feito && s.vencedor === l;
        const fix = escolhido && escolhido === f?.jogador;
        return (
          <button key={l} disabled={feito || !f?.jogador} className={`aoe-lado ${ganhou || fix ? 'ganhou' : ''}`} onClick={() => fixar(s, l)}>
            <span>{nomeLado(f)}</span>
            <span className="num">{feito ? s.placar?.[l === 'a' ? 0 : 1] ?? '' : pa != null ? pct(l === 'a' ? pa : 1 - pa) : ''}</span>
          </button>
        );
      })}
      <span className="nota aoe-bo">melhor de {s.bestof}{pa != null && !feito ? ' · chance por jogo' : ''}</span>
    </div>
  );
}

// ---------------------------------------------------------------- chances (ladder)
function Chances() {
  const l = projecao.ladder;
  return (
    <>
      <TemporadaS />
      <TabelaLadder l={l} ano={projecao.temporada} />
      {l.atual && <TabelaLadder l={l.atual} ano={Number(l.atual.fim.slice(0, 4))} curta />}
    </>
  );
}

function TabelaLadder({ l, ano, curta = false }) {
  const [ord, setOrd] = useState('primeiro');
  const lista = useMemo(() => [...l.contas].sort((a, b) => b[ord] - a[ord]), [ord]);
  if (!lista.length) return <section className="cartao aoe-vazio"><p>A ladder ainda não foi coletada.</p></section>;
  const Th = ({ k, children }) => <th className={`num ${ord === k ? 'ordenado' : ''}`} onClick={() => setOrd(k)}>{children}</th>;
  return (
    <section className="cartao">
      <h2>Quem termina {ano} em 1º da ladder 1v1</h2>
      {curta ? <p className="nota">Faltam {l.semanas} semana{l.semanas > 1 ? 's' : ''} para a foto de {dataCurta(l.fim)}.</p> : <p className="nota">
        Foto da ladder 1v1 Random Map em {dataCurta(l.fim)} de {l.fim.slice(0, 4)} ({l.semanas} semanas). Só a conta principal de cada jogador. A força é a média
        dos ratings das últimas semanas; o ritmo, as partidas por semana recentes. Toque no cabeçalho para ordenar.
      </p>}
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Jogador</th><th className="num">Rating</th><th className="num">Força</th><th className="num">Jogos/sem</th><Th k="final">Rating final</Th><Th k="top10">Top 10</Th><Th k="top5">Top 5</Th><Th k="primeiro">1º</Th></tr></thead>
          <tbody>
            {lista.slice(0, curta ? 10 : 40).map((c) => (
              <tr key={c.id}>
                <td className="fixa"><span className="aoe-nome">{c.nome}</span>{c.conta && c.conta !== c.nome && <span className="nota aoe-conta">{c.conta}</span>}</td>
                <td className="num">{c.rating}</td>
                <td className="num">{c.forca}</td>
                <td className="num">{c.ritmo.toFixed(1)}</td>
                <td className="num">{c.final}</td>
                <CelProb p={c.top10} />
                <CelProb p={c.top5} />
                <CelProb p={c.primeiro} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- classificação
function Classificacao() {
  const elo = projecao.elo ?? [];
  const ladder = projecao.ladder.ranking ?? [];
  return (
    <>
      <section className="cartao">
        <h2>Elo de torneio</h2>
        {elo.length ? (
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th>#</th><th className="fixa">Jogador</th><th className="num">Elo</th><th className="num">Força</th><th className="num">Jogos</th></tr></thead>
              <tbody>{elo.slice(0, 50).map((j, i) => <tr key={j.id}><td>{i + 1}</td><td className="fixa">{j.id}</td><td className="num">{j.elo}</td><td className="num">{j.forca}</td><td className="num">{j.jogos}</td></tr>)}</tbody>
            </table>
          </div>
        ) : (
          <p className="nota">O Elo de torneio (jogo a jogo, desde 2015) nasce da coleta da Liquipedia, que ainda não chegou.</p>
        )}
      </section>
      <section className="cartao">
        <h2>Ladder 1v1 Random Map hoje</h2>
        <div className="rolagem">
          <table className="tabela">
            <thead><tr><th>#</th><th>Conta</th><th className="num">Rating</th><th className="num">Máximo</th><th className="num">Jogos</th><th className="num">Vitórias</th></tr></thead>
            <tbody>{ladder.slice(0, 50).map((r) => (
              <tr key={r.perfil}><td>{r.posicao}</td><td className="fixa">{r.nome} <span className="nota">{r.pais?.toUpperCase()}</span></td><td className="num">{r.rating}</td><td className="num">{r.maximo}</td><td className="num">{r.jogos}</td><td className="num">{pct(r.vitorias / r.jogos)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- jogos
function Jogos() {
  const series = (projecao.torneios ?? []).flatMap((t) => t.series.map((s) => ({ ...s, torneio: t.nome })));
  const proximas = series.filter((s) => !s.vencedor && s.a?.jogador && s.b?.jogador);
  const feitas = series.filter((s) => s.vencedor).slice(-20).reverse();
  if (!series.length) {
    return <section className="cartao aoe-vazio"><p>As séries dos torneios S-Tier aparecem aqui quando chega a coleta da Liquipedia.</p><p className="nota">Para medir dois jogadores quaisquer agora, use Confronto.</p></section>;
  }
  return (
    <>
      <section className="cartao">
        <h2>Próximas séries</h2>
        {proximas.length ? proximas.map((s) => <Serie key={s.id} s={s} fixar={() => {}} />) : <p className="nota">Nenhuma série com os dois lados definidos.</p>}
      </section>
      <section className="cartao">
        <h2>Últimos resultados</h2>
        {feitas.map((s) => <Serie key={s.id} s={s} fixar={() => {}} />)}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- uma temporada
function UmaTemporada() {
  const pedir = useWorker();
  const [semente, setSemente] = useState(() => Math.floor(Math.random() * 1e9));
  const [r, setR] = useState(null);
  useEffect(() => {
    let vivo = true;
    setR(null);
    pedir({ tipo: 'temporada', contas: projecao.ladder.contas, semanas: projecao.ladder.semanas, gap: projecao.ladder.gap,
      torneios: (projecao.torneios ?? []).map((t) => t.torneio), ctx: { mapas: projecao.mapas, civs: projecao.civs.tabela }, semente })
      .then((x) => vivo && setR(x));
    return () => { vivo = false; };
  }, [semente]);
  return (
    <section className="cartao">
      <h2>Uma temporada sorteada</h2>
      <p className="nota">Um futuro possível, não o mais provável: cada jogo que falta sorteado uma vez.</p>
      <button className="botao" onClick={() => setSemente(Math.floor(Math.random() * 1e9))}>Sortear outra temporada</button>
      {!r ? <p className="nota">Sorteando…</p> : (
        <>
          {r.torneios.map((t, i) => t && (
            <div key={i} className="aoe-fase">
              <h3>{projecao.torneios[i].nome}: campeão {t.campeao}</h3>
              <ol className="aoe-caminho">{t.series.map((s) => <li key={s.id}>{s.fase}: {s.a} {s.placar.join('–')} {s.b}</li>)}</ol>
            </div>
          ))}
          <h3>Ladder em {dataCurta(projecao.ladder.fim)} de {projecao.ladder.fim.slice(0, 4)}</h3>
          <ol className="aoe-caminho">{r.ladder.slice(0, 10).map((c) => <li key={c.id}>{c.nome} <span className="nota">{c.final}</span></li>)}</ol>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- civs
function Civs() {
  const tab = projecao.civs.tabela ?? {};
  const tipos = DIMENSOES.filter((d) => tab[d] && Object.keys(tab[d]).length);
  const [tipo, setTipo] = useState(tipos[0] ?? 'aberto');
  const linhas = Object.entries(tab[tipo] ?? {}).sort((a, b) => b[1] - a[1]);
  const uso = projecao.civs.geral?.[tipo] ?? {};
  if (!tipos.length) return <section className="cartao aoe-vazio"><p>As partidas da ladder ainda não foram coletadas.</p></section>;
  return (
    <section className="cartao">
      <h2>Força das civilizações</h2>
      <Segmentado opcoes={tipos.map((d) => [d, `${NOME_DIM[d]} (${(projecao.civs.porTipo?.[d] ?? 0).toLocaleString('pt-BR')})`])} valor={tipo} mudar={setTipo} />
      <p className="nota">
        Chance de vitória contra uma civ média com ratings iguais, nas partidas 1v1 das contas do topo da ladder (patch {projecao.civs.patch},
        puxado para os anteriores quando tem poucos jogos). Uso = quanto o topo escolhe a civ nesse tipo de mapa.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th>Civ</th><th className="num">Vitória</th><th className="num">Efeito</th><th className="num">Uso</th></tr></thead>
          <tbody>{linhas.map(([c, v]) => (
            <tr key={c}><td className="fixa">{civNome(c)}</td><td className="num">{pct(sigmoide(v), { casas: 1 })}</td><td className="num">{sinal(v * 400 / Math.log(10), 0)}</td><td className="num">{pct(uso[c] ?? 0, { casas: 1 })}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className="nota">Efeito em pontos de Elo equivalentes.</p>
    </section>
  );
}

// ---------------------------------------------------------------- confronto
function Confronto() {
  const jogs = projecao.jogadores ?? [];
  const nomesMapas = Object.keys(projecao.mapas).sort();
  const [a, setA] = useState(jogs[0]?.id);
  const [b, setB] = useState(jogs[1]?.id);
  const [mapa, setMapa] = useState('arabia');
  const [civA, setCivA] = useState('');
  const [civB, setCivB] = useState('');
  const [bestof, setBestof] = useState(5);
  const [placar, setPlacar] = useState([0, 0]);
  const A = jogs.find((j) => j.id === a), B = jogs.find((j) => j.id === b);
  const civs = Object.keys(projecao.civs.tabela?.aberto ?? {}).sort();
  const ctx = { mapas: projecao.mapas, civs: projecao.civs.tabela };
  const pesos = projecao.mapas[mapa];
  const p = A && B ? chancePartida(A, B, { mapa: pesos, civA: civA || null, civB: civB || null, civs: ctx.civs }) : null;
  const serie = useMemo(() => {
    if (!A || !B) return null;
    const jogos = [...Array(placar[0]).fill({ vence: 'a' }), ...Array(placar[1]).fill({ vence: 'b' })];
    return chanceSerie(A, B, { bestof, pool: nomesMapas.filter((m) => m === mapa || ['arabia', 'arena', 'nomad', 'four lakes', 'hideout', 'golden pit', 'islands'].includes(m)), regra: 'perdedor', semRepetir: true, jogos }, ctx, mulberry32(1), 3000);
  }, [a, b, bestof, placar.join(), mapa]);
  if (jogs.length < 2) return <section className="cartao aoe-vazio"><p>Os jogadores entram quando a ladder é coletada.</p></section>;
  const alvo = Math.floor(bestof / 2) + 1;
  const sel = (v, set, lista, rotulo = (x) => x) => (
    <select value={v} onChange={(e) => set(e.target.value)}>{lista.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select>
  );
  return (
    <section className="cartao aoe-confronto">
      <h2>Confronto</h2>
      <div className="aoe-lados">
        <label>Jogador A {sel(a, setA, jogs.map((j) => j.id), (id) => jogs.find((j) => j.id === id).nome)}</label>
        <label>Jogador B {sel(b, setB, jogs.map((j) => j.id), (id) => jogs.find((j) => j.id === id).nome)}</label>
        <label>Mapa {sel(mapa, setMapa, nomesMapas, (m) => m.replace(/\b\w/g, (c) => c.toUpperCase()))}</label>
        <label>Melhor de {sel(String(bestof), (v) => { setBestof(Number(v)); setPlacar([0, 0]); }, ['1', '3', '5', '7', '9'])}</label>
        <label>Civ de A {sel(civA, setCivA, ['', ...civs], (c) => (c ? civNome(c) : 'a definir'))}</label>
        <label>Civ de B {sel(civB, setCivB, ['', ...civs], (c) => (c ? civNome(c) : 'a definir'))}</label>
      </div>
      {p != null && (
        <>
          <div className="aoe-placar-grande">
            <div><strong>{pct(p)}</strong><span>{A.nome}</span></div>
            <div className="nota">neste jogo</div>
            <div><strong>{pct(1 - p)}</strong><span>{B.nome}</span></div>
          </div>
          <div className="aoe-parcial">
            <span>Placar da série:</span>
            {[0, 1].map((k) => (
              <span key={k} className="aoe-contador">
                <button onClick={() => setPlacar((x) => x.map((v, i) => (i === k ? Math.max(0, v - 1) : v)))}>−</button>
                <b>{placar[k]}</b>
                <button onClick={() => setPlacar((x) => x.map((v, i) => (i === k && v < alvo - 1 ? v + 1 : v)))}>+</button>
              </span>
            ))}
          </div>
          {serie && (
            <>
              <p>Série: <strong>{A.nome} {pct(serie.a)}</strong> · {B.nome} {pct(1 - serie.a)}</p>
              <div className="rolagem">
                <table className="tabela">
                  <thead><tr><th>Placar final</th><th className="num">Chance</th></tr></thead>
                  <tbody>{Object.entries(serie.placares).sort((x, y) => y[1] - x[1]).map(([k, v]) => <tr key={k}><td>{k.replace('-', '–')}</td><CelProb p={v} /></tr>)}</tbody>
                </table>
              </div>
              <p className="nota">Nos jogos seguintes, quem perde escolhe o mapa (do pool mais comum) e ninguém repete civ; sem civ escolhida, sai das preferências de cada um.</p>
            </>
          )}
          <h3>Perfil</h3>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th></th><th className="num">Rating</th><th className="num">Força</th>{DIMENSOES.map((d) => <th key={d} className="num">{NOME_DIM[d]}</th>)}</tr></thead>
              <tbody>{[A, B].map((j) => (
                <tr key={j.id}><td className="fixa">{j.nome}</td><td className="num">{j.rating}</td><td className="num">{j.forca}</td>{DIMENSOES.map((d) => <td key={d} className="num">{sinal(j.mapas?.[d] ?? 0, 0)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          <p className="nota">Mapas: quanto o jogador rende a mais (ou a menos) em cada tipo de mapa, em pontos, pelas partidas da ladder.</p>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- evolução
function EvolucaoAoe() {
  const chaves = useMemo(() => [...new Set(evolucao.flatMap((e) => Object.keys(e.valores)))], []);
  return (
    <>
      <p className="nota">Chance de terminar o ano em curso em 1º (ou no top 5) da ladder 1v1, semana a semana. A partir de janeiro, a corrida do novo ano.</p>
      <Evolucao serie={evolucao} chaves={chaves} campos={[['ladder1', '1º da ladder'], ['top5', 'Top 5 da ladder']]} rotulo={(k) => k} />
    </>
  );
}

// ---------------------------------------------------------------- modelo
function Modelo() {
  const bt = projecao.backtest;
  return (
    <section className="cartao aoe-modelo">
      <h2>Como funciona</h2>
      <p>
        A chance de um jogo sai da diferença de força dos dois jogadores, do mapa e das civilizações. A força é um Elo de torneio contado
        jogo a jogo (cada jogo de uma série melhor de N conta) misturado ao rating da ladder 1v1, que serve de termômetro de forma. Cada
        jogador tem um desvio por tipo de mapa (aberto, fechado, água, híbrido), e cada mapa é uma mistura desses tipos.
      </p>
      <p>
        As civilizações têm uma força por tipo de mapa, medida nas partidas 1v1 das contas do topo da ladder no patch atual e puxada para
        os patches anteriores enquanto há poucos jogos. Cada jogador tem ainda uma afinidade com cada civ, encolhida para zero quando há
        pouco jogo. Antes do draft, a civ de cada jogo é sorteada das preferências do jogador naquele tipo de mapa, sem repetir na série.
      </p>
      <p>
        A ladder é projetada semana a semana: cada conta joga no ritmo recente, contra adversários de rating parecido, e o resultado sai da
        força verdadeira dela, não do rating. Quem para de jogar fica parado.
      </p>
      {bt && (
        <>
          <h2>Backtest</h2>
          <p className="nota">{bt.descricao}</p>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th>Modelo</th><th className="num">Perda log.</th><th className="num">Acerto</th></tr></thead>
              <tbody>{bt.linhas.map((l) => <tr key={l.nome}><td>{l.nome}</td><td className="num">{l.perda.toFixed(4)}</td><td className="num">{pct(l.acerto, { casas: 1 })}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      <h2>Fontes</h2>
      <p className="nota">
        Ladder e partidas: API pública do aoe2companion, que espelha a ladder oficial e liga as contas aos jogadores da Liquipedia.
        Torneios: Liquipedia (CC-BY-SA 3.0). Rótulos dos mapas por tipo: estimativa nossa (data/aoe2/mapas.csv).
      </p>
    </section>
  );
}
