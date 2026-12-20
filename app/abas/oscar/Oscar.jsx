import { useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/oscar/projecao.json';
import evolucao from '../../../data/oscar/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import './oscar.css';

const N_E_SE = 4000;
const NOMES = projecao.nomes_premio;
const CURTO = { globo: 'Globo', cca: 'Critics', sag: 'SAG', dga: 'DGA', pga: 'PGA', wga: 'WGA', bafta: 'BAFTA', oscar: 'Oscar', nyfcc: 'NY', lafca: 'LA', nbr: 'NBR', nsfc: 'NSFC', festival: 'Festival', tiff: 'Toronto' };
const NOME_EXTRA = { nyfcc: 'Críticos de Nova York', lafca: 'Críticos de Los Angeles', nbr: 'National Board of Review', nsfc: 'National Society of Film Critics', festival: 'festivais (Cannes, Veneza, Berlim)', tiff: 'prêmio do público de Toronto' };
const NOME_CAT_FONTE = {
  filme: 'Filme', direcao: 'Direção', ator: 'Ator', atriz: 'Atriz', ator_coadj: 'Ator coadjuvante', atriz_coadj: 'Atriz coadjuvante',
  roteiro_original: 'Roteiro original', roteiro_adaptado: 'Roteiro adaptado', roteiro: 'Roteiro'
};
const SUB = { drama: 'drama', comedia: 'comédia ou musical' };
const PESSOAIS = new Set(['ator', 'atriz', 'ator_coadj', 'atriz_coadj']);
const catPorId = Object.fromEntries(projecao.categorias.map((c) => [c.id, c]));
const candPor = Object.fromEntries(projecao.categorias.map((c) => [c.id, Object.fromEntries(c.candidatos.map((x) => [x.chave, x]))]));
const mi = (x) => (x >= 1000 ? `$${num(x / 1000, 1)} bi` : x >= 10 ? `$${num(x)} mi` : `$${num(x, 1)} mi`);
const num = (x, casas = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const nomeEvento = (e) => {
  const [p, t] = e.split(':');
  if (p === 'oscar') return t === 'ind' ? 'indicações ao Oscar' : 'cerimônia do Oscar';
  if (NOME_EXTRA[p]) return NOME_EXTRA[p];
  return `${t === 'ind' ? 'indicações' : 'vencedores'} do ${NOMES[p].replace(/ \(.*\)/, '')}`;
};
const precursoresDe = (cat) => projecao.correlacoes[cat].map((x) => x.premio);

function Destaques({ itens }) {
  return (
    <div className="osc-destaques">
      {itens.map(([r, v, n]) => (
        <div key={r} className="osc-destaque"><div className="r">{r}</div><div className="v">{v}</div><div className="n">{n}</div></div>
      ))}
    </div>
  );
}

function Selos({ premios, extras = {} }) {
  const lista = Object.entries(premios ?? {}).filter(([, s]) => s);
  const ex = [];
  if (extras.criticos) ex.push(['criticos', `Críticos ×${extras.criticos}`, true, 'grupos de críticos dos EUA que o premiaram']);
  if (extras.festival) ex.push(['festival', 'Festival', true, 'prêmio principal (ou de atuação) em Cannes, Veneza ou Berlim']);
  if (extras.tiff) ex.push(['tiff', 'Toronto', extras.tiff === 'v', extras.tiff === 'v' ? 'venceu o prêmio do público de Toronto' : 'segundo ou terceiro no prêmio do público de Toronto']);
  if (!lista.length && !ex.length) return <span className="discreto">nenhuma</span>;
  return (
    <span className="osc-selos">
      {lista.map(([p, s]) => <span key={p} className={`osc-selo ${s === 'v' ? 'venceu' : ''}`} title={`${NOMES[p]}: ${s === 'v' ? 'venceu' : 'indicado'}`}>{CURTO[p]}</span>)}
      {ex.map(([k, r, cheio, t]) => <span key={k} className={`osc-selo extra ${cheio ? 'venceu' : ''}`} title={t}>{r}</span>)}
    </span>
  );
}

function Candidato({ c, cat }) {
  const pessoal = PESSOAIS.has(cat);
  return (
    <span className="osc-cand">
      <strong>{c.nome || c.filme}</strong>
      {pessoal && c.filme ? <span className="discreto"><em>{c.filme}</em></span> : null}
      {cat === 'direcao' && c.pessoa ? <span className="discreto">{c.pessoa}</span> : null}
    </span>
  );
}

function Categorias({ valor, mudar }) {
  return (
    <div className="osc-cats" role="tablist">
      {projecao.categorias.map((c) => (
        <button key={c.id} role="tab" aria-selected={valor === c.id} className={valor === c.id ? 'ativo' : ''} onClick={() => mudar(c.id)}>{c.nome}</button>
      ))}
    </div>
  );
}

function Momento() {
  const feitos = projecao.calendario.filter((c) => c.feito);
  const proximo = projecao.calendario.find((c) => !c.feito);
  return (
    <p className="sub">
      {feitos.length
        ? <>Já saíram: {feitos.map((c, i) => <span key={c.evento}>{i ? (i === feitos.length - 1 ? ' e ' : ', ') : ''}{nomeEvento(c.evento)} ({dataCurta(c.data)})</span>)}.</>
        : 'Nenhum prêmio da temporada saiu ainda.'}
      {proximo ? <> Próximo: {nomeEvento(proximo.evento)}, {dataCurta(proximo.data)}{proximo.estimada ? ' (data estimada)' : ''}.</> : null}
    </p>
  );
}

export default function Oscar() {
  const [vista, setVista] = useState('chances');
  const [cat, setCat] = useState('filme');
  const [escolhas, setEscolhas] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);
  const nFixos = Object.keys(escolhas).length;

  useEffect(() => {
    if (!nFixos) { setCenario(null); setCalculando(false); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(Object.fromEntries(data.categorias.map((c) => [c.id, c])));
      setCalculando(false);
    };
    const t = setTimeout(() => worker.current.postMessage({ ano: projecao.ano_filmes, eventos: projecao.eventos, escolhas, n: N_E_SE, pedido: id }), 100);
    return () => clearTimeout(t);
  }, [escolhas]);

  const categorias = useMemo(() => projecao.categorias.map((c) => {
    if (!cenario?.[c.id]) return c;
    const novo = Object.fromEntries(cenario[c.id].candidatos.map((x) => [x.chave, x]));
    return {
      ...c,
      surpresa: cenario[c.id].surpresa,
      candidatos: c.candidatos.map((x) => ({ ...x, ...novo[x.chave] })).sort((a, b) => b.venc - a.venc || b.ind - a.ind)
    };
  }), [cenario]);

  return (
    <div className="aba">
      <section className="cabeca">
        <h1>Oscar {projecao.temporada}</h1>
        <p className="sub">
          {projecao.cerimonia}ª cerimônia, filmes de {projecao.ano_filmes}. A chance de cada um sai do que os prêmios anteriores
          (Globo de Ouro, Critics Choice, SAG, DGA, PGA, WGA e BAFTA), os críticos, os festivais, a nota da crítica e a bilheteria disseram
          até agora, pesados pelo quanto acertaram o Oscar desde 2000.
        </p>
        <Momento />
      </section>

      {nFixos > 0 && (
        <div className="aviso-cenario" role="status">
          <span>{calculando ? 'Recalculando…' : 'Seu cenário'}: {nFixos} vencedor(es) escolhido(s) em Prêmios.</span>
          <button onClick={() => setEscolhas({})}>Desfazer</button>
        </div>
      )}

      <Segmentado
        opcoes={[['chances', 'Chances'], ['premios', 'Prêmios'], ['correlacoes', 'Correlações'], ['simular', 'Uma cerimônia'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
        valor={vista}
        mudar={setVista}
      />

      {['chances', 'evolucao'].includes(vista) && <Categorias valor={cat} mudar={setCat} />}
      {vista === 'chances' && <Chances c={categorias.find((x) => x.id === cat)} cenario={!!cenario} />}
      {vista === 'premios' && <Premios escolhas={escolhas} setEscolhas={setEscolhas} />}
      {vista === 'correlacoes' && <Correlacoes />}
      {vista === 'simular' && <Simular escolhas={escolhas} />}
      {vista === 'evolucao' && <EvolucaoOscar cat={cat} />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function Chances({ c, cenario }) {
  const antes = !projecao.com_oscar;
  const [ordem, setOrdem] = useState('venc');
  const lista = [...c.candidatos].filter((x) => x.ind >= 0.005 || x.venc >= 0.0005).sort((a, b) => (b[ordem] ?? -1) - (a[ordem] ?? -1) || b.venc - a.venc);
  const resto = c.candidatos.length - lista.length;
  const col = (k, r) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>;
  const fav = [...c.candidatos].sort((a, b) => b.venc - a.venc).slice(0, 3);
  return (
    <section className="cartao">
      <Destaques itens={fav.map((x, i) => [i ? `${i + 1}º` : 'Favorito', pct(x.venc), x.nome || x.filme])} />
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">{PESSOAIS.has(c.id) ? 'Quem' : c.id === 'direcao' ? 'Filme' : 'Filme'}</th>
              {antes && col('ind', 'Indicação')}
              {col('venc', 'Vitória')}
              <th>Prêmios até aqui</th>
              {col('mc', 'Crítica')}
              {col('bilheteria', 'Bilheteria')}
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.chave}>
                <td className="fixa"><Candidato c={x} cat={c.id} /></td>
                {antes && <CelProb p={x.ind} />}
                <CelProb p={x.venc} casas={x.venc > 0 && x.venc < 0.1 ? 1 : 0} />
                <td><Selos premios={x.premios} extras={x.extras} /></td>
                <td className="num">{x.mc ?? <span className="discreto">—</span>}</td>
                <td className="num">{x.bilheteria != null ? mi(x.bilheteria) : <span className="discreto">—</span>}</td>
              </tr>
            ))}
            {antes && (
              <tr className="osc-surpresa">
                <td className="fixa"><span className="osc-cand"><strong>Surpresa</strong><span className="discreto">alguém sem nenhuma indicação até aqui</span></span></td>
                <td className="num">{num(c.surpresa.ind, 1)} vaga(s)</td>
                <CelProb p={c.surpresa.venc} casas={1} />
                <td className="discreto">—</td>
                <td /><td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        {antes
          ? `Indicação: chance de estar entre os ${c.vagas} indicados ao Oscar (a lista sai em ${dataCurta(projecao.calendario.find((e) => e.evento === 'oscar:ind')?.data)}). Vitória: chance de levar a estatueta, já contando o risco de nem ser indicado. `
          : 'Chance de levar a estatueta entre os indicados. '}
        Selo cheio: venceu o prêmio; contorno: indicado. Crítica: nota no Metacritic (0 a 100). Bilheteria: mundial, em dólares, até hoje.{resto > 0 ? ` ${resto} candidato(s) com menos de 1% de chance de indicação ficaram de fora da lista.` : ''}
      </p>
    </section>
  );
}

function Premios({ escolhas, setEscolhas }) {
  const escolher = (id, chave) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id] === chave) delete n[id]; else n[id] = chave;
    return n;
  });
  const porPremio = {};
  for (const l of projecao.premios) (porPremio[l.premio] ??= []).push(l);
  return (
    <>
      <section className="cartao">
        <h2>Calendário</h2>
        <ul className="osc-calendario">
          {projecao.calendario.map((c) => (
            <li key={c.evento} className={c.feito ? 'feito' : ''}>
              <span className="data">{dataCurta(c.data)}{c.estimada ? '*' : ''}</span>
              <span>{nomeEvento(c.evento)}</span>
              <span className="discreto">{c.feito ? 'já saiu' : ''}</span>
            </li>
          ))}
        </ul>
        <p className="nota">* data estimada. Cada prêmio que sai entra no modelo na atualização seguinte do site.</p>
      </section>
      <section className="cartao">
        <h2>E se…</h2>
        <p className="nota">
          Toque em quem você acha que vai ganhar um prêmio que ainda não saiu e veja o efeito nas chances do Oscar (aba Chances).
          Um prêmio escolhido conta como decidido: os outros indicados dele não venceram. No Globo de Ouro, drama e comédia são
          prêmios separados; escolha os dois.
        </p>
        {Object.entries(porPremio).map(([p, listas]) => (
          <div key={p} className="osc-premio">
            <h3>{NOMES[p]}</h3>
            {listas.map((l) => {
              const id = `${l.premio}|${l.categoria}|${l.sub}`;
              return (
                <div key={id} className="osc-lista">
                  <div className="titulo">{NOME_CAT_FONTE[l.categoria]}{l.sub ? ` (${SUB[l.sub]})` : ''}{l.decidido ? ' · já saiu' : ''}</div>
                  <div className="osc-opcoes">
                    {l.indicados.map((x) => {
                      const ativo = l.decidido ? x.venceu : escolhas[id] === x.chave;
                      return (
                        <button key={x.chave} disabled={l.decidido} className={ativo ? 'ativo' : ''} onClick={() => escolher(id, x.chave)}>
                          {x.nome || x.filme}{PESSOAIS.has(l.categoria) && x.filme ? <span className="discreto"> · {x.filme}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {!Object.keys(porPremio).length && <p className="nota">Nenhum prêmio desta temporada tem indicados ainda.</p>}
      </section>
    </>
  );
}

function Correlacoes() {
  const [cat, setCat] = useState('filme');
  const [a0, a1] = projecao.anos_historico;
  const premios = ['globo', 'cca', 'sag', 'dga', 'pga', 'wga', 'bafta'];
  const linhas = projecao.correlacoes[cat];
  const modelo = catPorId[cat].modelo.completo;
  const hist = projecao.historico[cat];
  const precs = precursoresDe(cat);
  const nb = projecao.notas_bilheteria[cat];
  return (
    <>
      <section className="cartao">
        <h2>Qual prêmio mais acerta o Oscar</h2>
        <p className="nota">Quantas vezes o vencedor de cada prêmio levou também o Oscar, filmes de {a0} a {a1}. Vazio: o prêmio não tem essa categoria.</p>
        <div className="rolagem">
          <table className="tabela osc-mapa">
            <thead>
              <tr><th className="fixa">Categoria</th>{premios.map((p) => <th key={p} className="num">{CURTO[p]}</th>)}</tr>
            </thead>
            <tbody>
              {projecao.categorias.map((c) => {
                const por = Object.fromEntries(projecao.correlacoes[c.id].map((x) => [x.premio, x]));
                return (
                  <tr key={c.id}>
                    <td className="fixa"><strong>{c.nome}</strong></td>
                    {premios.map((p) => (por[p] ? <CelProb key={p} p={por[p].vencedor_leva} /> : <td key={p} />))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="nota">
          No Globo de Ouro de filme, ator e atriz há dois vencedores por ano (drama e comédia), então no máximo um deles acerta; o DGA
          aparece em Melhor filme porque diretor e filme costumam andar juntos.
        </p>
      </section>
      <section className="cartao">
        <Categorias valor={cat} mudar={setCat} />
        <h2>{catPorId[cat].nome}: prêmio a prêmio</h2>
        <div className="rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th className="fixa">Prêmio</th>
                <th className="num">Vencedor levou o Oscar</th>
                <th className="num">Vencedor do Oscar tinha levado</th>
                <th className="num">Indicado foi indicado ao Oscar</th>
                <th className="num">Peso no modelo</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((x) => (
                <tr key={x.premio}>
                  <td className="fixa"><strong>{NOMES[x.premio]}</strong></td>
                  <CelProb p={x.vencedor_leva} />
                  <CelProb p={x.oscar_tinha} />
                  <CelProb p={x.indicado_indicado} />
                  <td className="num">{modelo[`${x.premio}_venc`] != null ? `×${num(Math.exp(modelo[`${x.premio}_venc`]), 1)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="nota">
          Peso no modelo: por quanto vencer o prêmio multiplica a chance relativa de levar o Oscar, entre os indicados, na véspera
          da cerimônia (com todos os prêmios já entregues e o resto já contado). Prêmios que dizem a mesma coisa dividem o peso: por
          isso um prêmio que acerta muito sozinho pode pesar pouco se outro, mais certeiro, já disse o mesmo.
        </p>
      </section>
      <section className="cartao">
        <h2>Críticos e festivais</h2>
        <p className="nota">Esses só anunciam o vencedor. Filmes de {a0} a {a1}.</p>
        <div className="rolagem">
          <table className="tabela">
            <thead><tr><th className="fixa">Quem premia</th><th className="num">Vencedor levou o Oscar</th><th className="num">Vencedor foi indicado</th></tr></thead>
            <tbody>
              {projecao.correlacoes_extras[cat].map((x) => (
                <tr key={x.premio}>
                  <td className="fixa"><strong>{x.premio === 'festival' ? (cat === 'filme' ? 'Palma, Leão ou Urso de Ouro' : 'Prêmio de atuação em Cannes ou Veneza') : x.premio === 'tiff' ? 'Público de Toronto (vencedor)' : NOMES[x.premio]}</strong></td>
                  <CelProb p={x.vencedor_leva} />
                  <CelProb p={x.vencedor_indicado} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2>Crítica e bilheteria</h2>
        <div className="rolagem">
          <table className="tabela">
            <thead><tr><th className="fixa">Mediana de</th><th className="num">Vencedor do Oscar</th><th className="num">Outros indicados</th></tr></thead>
            <tbody>
              <tr><td className="fixa">Nota no Metacritic</td><td className="num">{nb.mc_vencedor ?? '—'}</td><td className="num">{nb.mc_outros ?? '—'}</td></tr>
              <tr><td className="fixa">Bilheteria mundial</td><td className="num">{nb.bilheteria_vencedor != null ? mi(nb.bilheteria_vencedor) : '—'}</td><td className="num">{nb.bilheteria_outros != null ? mi(nb.bilheteria_outros) : '—'}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="nota">
          Os grupos de críticos acertam bem quem vai ser indicado, mas erram muito o vencedor: premiam filmes e atuações que os
          sindicatos e a Academia deixam de lado. Os festivais quase nunca dão o vencedor do Oscar; o prêmio do público de Toronto é o que
          mais se aproxima. Bilheteria de hoje, inclusive o que veio depois do Oscar.
        </p>
      </section>
      <section className="cartao">
        <h2>Quem ganhou o quê</h2>
        <div className="rolagem">
          <table className="tabela osc-hist">
            <thead>
              <tr><th className="num">Ano</th><th className="fixa">Vencedor do Oscar</th>{precs.map((p) => <th key={p} className="num">{CURTO[p]}</th>)}</tr>
            </thead>
            <tbody>
              {hist.map((h) => (
                <tr key={h.ano}>
                  <td className="num discreto">{h.ano}</td>
                  <td className="fixa"><span className="osc-cand"><strong>{PESSOAIS.has(cat) ? h.pessoa : h.filme}</strong>{PESSOAIS.has(cat) ? <span className="discreto"><em>{h.filme}</em></span> : null}</span></td>
                  {precs.map((p) => <td key={p} className={`num osc-marca ${h.premios[p] === 'v' ? 'v' : ''}`}>{h.premios[p] === 'v' ? '●' : h.premios[p] === 'i' ? '○' : h.premios[p] === '' ? '·' : ''}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="nota">● venceu o prêmio · ○ foi indicado · · nem indicado. Ano dos filmes (a cerimônia é no ano seguinte).</p>
      </section>
    </>
  );
}

function Simular({ escolhas }) {
  const [res, setRes] = useState(null);
  const [rodando, setRodando] = useState(false);
  const worker = useRef(null);
  const sortear = () => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    setRodando(true);
    worker.current.onmessage = ({ data }) => { setRes(data.categorias); setRodando(false); };
    worker.current.postMessage({ ano: projecao.ano_filmes, eventos: projecao.eventos, escolhas, n: 1, rastro: true, semente: 1 + Math.floor(Math.random() * 2 ** 31) });
  };
  useEffect(() => { sortear(); }, []);
  return (
    <section className="cartao">
      <button className="osc-botao" onClick={sortear} disabled={rodando}>{rodando ? 'Sorteando…' : 'Sortear outra cerimônia'}</button>
      <p className="nota">Uma cerimônia possível, sorteada com as chances de hoje: não é a mais provável. Em negrito, quem leva.</p>
      {res && (
        <div className="osc-cerimonia">
          {res.map((c) => {
            const r = c.rastro;
            const nomeDe = (k) => { const x = candPor[c.id][k]; return x ? x.nome || x.filme : k; };
            return (
              <div key={c.id} className="osc-cerim-cat">
                <h3>{catPorId[c.id].nome}</h3>
                <ol>
                  {r.indicados.map((k) => <li key={k} className={k === r.vencedor ? 'venceu' : ''}>{nomeDe(k)}{PESSOAIS.has(c.id) && candPor[c.id][k]?.filme ? <span className="discreto"> · {candPor[c.id][k].filme}</span> : null}</li>)}
                  {Array.from({ length: r.surpresas ?? 0 }, (_, i) => <li key={`s${i}`} className={i === 0 && !r.vencedor ? 'venceu' : 'discreto'}>surpresa (sem indicação até aqui)</li>)}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function EvolucaoOscar({ cat }) {
  const chaves = catPorId[cat].candidatos.slice(0, 12).map((x) => `${cat}|${x.chave}`);
  const campos = projecao.com_oscar ? [['venc', 'Vitória']] : [['venc', 'Vitória'], ['ind', 'Indicação']];
  return (
    <Evolucao key={cat} serie={evolucao} chaves={chaves} campos={campos}
      rotulo={(k) => { const x = candPor[cat][k.split('|')[1]]; return x ? (x.nome || x.filme).split(' ').slice(-1)[0] : k; }} />
  );
}

function Modelo() {
  const b = projecao.backtest;
  const M = b?.momentos ?? {};
  return (
    <section className="cartao texto">
      <h2>Como funciona</h2>
      <p>
        O Oscar se parece com um esporte de temporada: antes da final (a cerimônia) há uma série de "jogos" que dizem muito sobre ela.
        Os sindicatos de Hollywood (atores no SAG, diretores no DGA, produtores no PGA, roteiristas no WGA) têm muitos membros que também
        votam no Oscar; o BAFTA tem muitos votantes em comum; o Globo de Ouro e o Critics Choice saem cedo e marcam quem está no páreo.
      </p>
      <p>
        A ideia vem do modelo de Oscar de Nate Silver no FiveThirtyEight (2009 a 2013): cada prêmio vale o quanto ele acertou o Oscar no
        passado. Aqui o peso sai de uma regressão nos anos de 2000 até o ano passado, refeita a cada momento da temporada só com os prêmios
        que já saíram, para a chance de dezembro ser honesta para dezembro.
      </p>
      <p>
        São duas etapas. Antes da lista do Oscar, uma regressão logística dá a chance de <strong>indicação</strong> de cada candidato (quem já
        tem alguma indicação) a partir de onde ele foi indicado ou venceu e do tamanho do filme nos prêmios (quantas indicações soma em todas
        as categorias). Uma parte das vagas costuma ir para quem não tinha nada (a "surpresa"), sorteada pelo histórico. Depois, um logit
        condicional dá a chance de <strong>vitória</strong> entre os indicados. Com a lista do Oscar, entram também as outras indicações do
        filme (direção, roteiro, atuações). As 10.000 simulações sorteiam a lista e o vencedor de cada categoria.
      </p>
      <p>
        Em dezembro, quando só se conhecem as indicações do Globo e do Critics Choice, entram também os <strong>grupos de críticos</strong> dos
        EUA (Nova York, Los Angeles, National Board of Review e, em janeiro, a National Society of Film Critics: quantos deles premiaram o
        candidato), os <strong>festivais</strong> (Palma, Leão ou Urso de Ouro; prêmio de atuação em Cannes ou Veneza), a <strong>nota da
        crítica</strong> no Metacritic e a <strong>bilheteria</strong> mundial, tiradas do artigo de cada filme. Com isso, o favorito de dezembro
        passa a acertar 45% das vezes, contra 30% só com os prêmios. Quando saem os vencedores do Globo e do Critics Choice e as indicações dos
        sindicatos, esses dados passam a atrapalhar no backtest e saem; o prêmio do público de <strong>Toronto</strong> fica até o fim.
        Cuidado com a bilheteria: é a de hoje, então nos filmes antigos inclui o que eles faturaram depois do Oscar, e parte do ganho no
        backtest pode vir daí.
      </p>
      <p>
        As duas regressões têm penalidade (ridge): com uns 25 anos por categoria, um prêmio que quase sempre acerta (o DGA em direção acertou
        85%) teria peso infinito. E prêmios que dizem a mesma coisa dividem o peso, por isso o "peso no modelo" da aba Correlações não é a
        taxa de acerto de cada um.
      </p>
      <h2>Backtest</h2>
      <p>
        Cada categoria de cada ano de {b?.anos?.[0]} a {b?.anos?.[1]} ({b?.categorias_anos} previsões por momento), com o modelo ajustado nos
        outros anos (deixa um ano de fora). Perda logarítmica da chance dada ao vencedor real (menor é melhor) e quantas vezes o favorito
        levou. Referências: chance igual para todos os candidatos e a pontuação de Silver (cada prêmio pesa o quadrado do seu acerto; vencer
        vale 2 pontos e ser indicado, 1).
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="fixa">Momento</th><th className="num">Perda</th><th className="num">Chance igual</th><th className="num">Silver</th><th className="num">Favorito levou</th></tr></thead>
          <tbody>
            {[['dezembro', 'Dezembro (indicações do Globo e do Critics Choice)'], ['janeiro', 'Janeiro (+ vencedores deles e indicações dos sindicatos e do BAFTA)'], ['indicações', 'Lista do Oscar'], ['véspera', 'Véspera (todos os prêmios entregues)']].map(([k, r]) => M[k] && (
              <tr key={k}>
                <td className="fixa">{r}</td>
                <td className="num"><strong>{num(M[k].perda, 2)}</strong></td>
                <td className="num">{num(M[k].perda_igual, 2)}</td>
                <td className="num">{M[k].perda_silver != null ? num(M[k].perda_silver, 2) : '—'}</td>
                <td className="num">{pct(M[k].acerto)}{M[k].acerto_silver != null ? <span className="discreto"> (Silver {pct(M[k].acerto_silver)})</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Em dezembro quase não dá para separar os favoritos: só se sabe quem está no páreo, e o favorito leva em pouco mais de um caso em
        quatro. Em janeiro, com o Globo, o Critics Choice e as indicações dos sindicatos, o favorito já acerta perto de dois em três, e na
        véspera, quatro em cinco. A calibração confere: na véspera, quem o modelo dá entre 80% e 100% levou 92% das vezes.
      </p>
      <h2>Limites</h2>
      <p>
        O modelo só enxerga prêmios: não lê críticas, bilheteria, campanha nem a narrativa do ano ("ele merece um Oscar pela carreira").
        Os votantes da Academia mudaram muito desde 2016 (mais membros de fora dos EUA), e o histórico pesa os anos por igual. Filmes que
        os sindicatos ignoram por regra (o WGA só aceita roteiros feitos sob as regras dele, por isso muitos estrangeiros ficam de fora)
        aparecem como "não indicados".
      </p>
      <h2>Fontes</h2>
      <p>
        Indicados e vencedores do Oscar, dos sete prêmios, dos quatro grupos de críticos e dos festivais, de 1990 até hoje, nas páginas de
        cada categoria da Wikipédia em inglês; bilheteria e notas (Metacritic) no artigo de cada filme (só os fatos; texto em CC BY-SA 4.0). Datas da temporada: AwardsWatch, WGA e TheWrap. Os dados são conferidos a cada atualização do site.
      </p>
    </section>
  );
}
