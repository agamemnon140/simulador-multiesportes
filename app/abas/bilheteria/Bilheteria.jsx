import { useEffect, useMemo, useState } from 'react';
import projecao from '../../../data/bilheteria/projecao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { dataCurta, pct } from '../../comum/formatos.js';
import { mulberry32 } from '../../../engine/rng.mjs';
import { simularDraft, ESCOLHAS, ORCAMENTO_BOMBA } from '../../../engine/bilheteria/draft.mjs';
import './bilheteria.css';

const { ano, filmes, drafts, backtest, pesoPalpite } = projecao;
const por = new Map(filmes.map((f) => [f.pagina, f]));
const num = (x, casas = 0) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
// Acima de 100, arredonda de 5 em 5: a precisão do modelo não passa disso.
const redondo = (x) => (x >= 1000 ? Math.round(x / 10) * 10 : x >= 100 ? Math.round(x / 5) * 5 : Math.round(x));
const mi = (x) => num(redondo(x));
const dolar = (x) => {
  const a = Math.abs(x), s = x < 0 ? '−' : '';
  return a >= 1000 ? `${s}US$\u00a0${num(a / 1000, 2)}\u00a0bi` : `${s}US$\u00a0${num(a)}\u00a0mi`;
};
const saldo = (x) => (x < 0 ? '−' : '+') + num(Math.abs(x));
const mesAno = (iso) => `${dataCurta(iso)} ${iso.slice(0, 4)}`;
const quando = (f) => (f.sem_data ? `${f.estreia.slice(0, 4)}, sem data` : mesAno(f.estreia));
const NOME_DIST = { disney: 'Disney', universal: 'Universal', warner: 'Warner', sony: 'Sony', paramount: 'Paramount', lionsgate: 'Lionsgate', amazon: 'Amazon MGM', indie: 'independente', outra: 'outra' };

export default function Bilheteria() {
  const [vista, setVista] = useState('filmes');
  return (
    <div className="aba">
      <section className="cabeca">
        <h1>Bilheteria</h1>
        <p className="sub">
          Quanto cada filme deve faturar no mundo, em milhões de dólares, e a competição do podcast The Town, em que dois times
          de filmes disputam quem lucra mais.
        </p>
      </section>
      <Segmentado opcoes={[['filmes', 'Filmes'], ['town', 'The Town'], ['modelo', 'Modelo']]} valor={vista} mudar={setVista} />
      {vista === 'filmes' && <Filmes />}
      {vista === 'town' && <Town />}
      {vista === 'modelo' && <Modelo />}
    </div>
  );
}

function Chips({ opcoes, valor, mudar }) {
  return (
    <div className="bil-chips" role="tablist">
      {opcoes.map(([v, r]) => <button key={v} role="tab" aria-selected={v === valor} className={v === valor ? 'ativo' : ''} onClick={() => mudar(v)}>{r}</button>)}
    </div>
  );
}

function Destaques({ itens }) {
  return (
    <div className="bil-destaques">
      {itens.map(([r, v, n]) => <div key={r}><div className="r">{r}</div><div className="v">{v}</div><div className="n">{n}</div></div>)}
    </div>
  );
}

// ---------- Filmes ----------

const LISTAS = {
  estreia: { nome: 'Vão estrear', filtro: (f) => f.estado === 'estreia', ordem: (a, b) => b.mediana - a.mediana },
  cartaz: { nome: 'Em cartaz', filtro: (f) => f.estado === 'cartaz' && f.parcial, ordem: (a, b) => b.mediana - a.mediana },
  proximo: { nome: `Top ${ano + 1}`, filtro: (f) => f.estreia.startsWith(`${ano + 1}`) && f.top10 != null, ordem: (a, b) => b.mediana - a.mediana },
  atual: { nome: `Top ${ano}`, filtro: (f) => f.estreia.startsWith(`${ano}`) && f.mediana && (f.parcial || f.estado === 'estreia'), ordem: (a, b) => b.mediana - a.mediana }
};

function Filmes() {
  const [lista, setLista] = useState('estreia');
  const [aberto, setAberto] = useState(null);
  const [todos, setTodos] = useState(false);
  const L = LISTAS[lista];
  const completa = useMemo(() => filmes.filter(L.filtro).sort(L.ordem), [lista]);
  const linhas = todos ? completa : completa.slice(0, 25);
  const top = lista === 'proximo' || lista === 'atual';
  const comPalpite = lista !== 'atual' && linhas.some((f) => f.palpite);
  const comParcial = lista === 'cartaz' || lista === 'atual';
  return (
    <>
      <Chips opcoes={Object.entries(LISTAS).map(([k, v]) => [k, v.nome])} valor={lista} mudar={(k) => { setLista(k); setAberto(null); setTodos(false); }} />
      {aberto && <Ficha f={por.get(aberto)} fechar={() => setAberto(null)} />}
      <section className="cartao">
        <Destaques itens={completa.slice(0, 3).map((f, i) => [`${i + 1}º`, dolar(redondo(f.mediana)), f.nome])} />
        <div className="rolagem">
          <table className="tabela" key={lista}>
            <thead>
              <tr>
                <th className="num">#</th>
                <th className="fixa">Filme</th>
                {comParcial && <th className="num">Até hoje</th>}
                <th className="num">Previsão</th>
                <th className="num">Faixa de 80%</th>
                {top && <th className="num">Nº 1</th>}
                {top && <th className="num">Top 10</th>}
                {!top && <th className="num">500 mi</th>}
                <th className="num">1 bi</th>
                <th className="num">Orçamento</th>
                {comPalpite && <th className="num">The Direct</th>}
              </tr>
            </thead>
            <tbody>
              {linhas.map((f, i) => (
                <tr key={f.pagina}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa">
                    <button className="bil-filme" onClick={() => { setAberto(f.pagina); scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      <strong>{f.nome}</strong><span className="discreto">{quando(f)}</span>
                    </button>
                  </td>
                  {comParcial && <td className="num">{f.parcial ? num(f.parcial) : '–'}</td>}
                  <td className="num"><strong>{f.sd ? mi(f.mediana) : num(f.mediana)}</strong></td>
                  <td className="num bil-faixa">{f.sd ? `${mi(f.baixo)} a ${mi(f.alto)}` : 'final'}</td>
                  {top && <CelProb p={f.numero1} />}
                  {top && <CelProb p={f.top10} />}
                  {!top && <CelProb p={f.p500} />}
                  <CelProb p={f.p1000} />
                  <td className="num">{num(f.orc)}{f.sdOrc ? '*' : ''}</td>
                  {comPalpite && <td className="num">{f.palpite ? num(f.palpite.valor) : '–'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {completa.length > linhas.length && <button className="bil-botao fraco" onClick={() => setTodos(true)}>Mostrar os {completa.length} filmes</button>}
        <p className="nota">
          Milhões de dólares, bilheteria mundial. A previsão é o valor do meio: metade das vezes o filme faz mais, metade faz menos; em 8 de
          cada 10 casos fica dentro da faixa. Toque no filme para ver de onde sai o número.
          {linhas.some((f) => f.sdOrc) ? ' * orçamento ainda não divulgado, estimado pelo modelo.' : ''}
          {comPalpite ? ' The Direct: palpite publicado pelo site em dezembro do ano anterior à estreia; entra na previsão com o peso que o histórico dele merece.' : ''}
        </p>
      </section>
    </>
  );
}

function Ficha({ f, fechar }) {
  const itens = [];
  if (f.parcial) itens.push(['Faturou até agora', dolar(f.parcial)]);
  if (f.antes && f.sd) itens.push(['A previsão antes da estreia', dolar(redondo(f.antes))]);
  if (f.anterior) itens.push([`Filme anterior: ${f.anterior.nome} (${f.anterior.ano})`, dolar(redondo(f.anterior.bilheteria))]);
  itens.push([f.sdOrc ? 'Orçamento estimado (não divulgado)' : 'Orçamento', dolar(f.orc)]);
  if (f.interesse != null) itens.push(['Interesse na Wikipédia', `${num(f.visitas)} visitas por dia, acima de ${Math.max(0, Math.round(100 * f.interesse) - 1)}% dos que vão estrear`]);
  if (f.palpite && f.estado === 'estreia') itens.push(['Só pelo modelo', dolar(redondo(f.palpite.modelo))]);
  if (f.palpite) itens.push([`Palpite do ${f.palpite.fonte}`, dolar(f.palpite.valor)]);
  itens.push(['Bilheteria menos orçamento, em média', dolar(f.lucro)]);
  return (
    <section className="cartao bil-ficha" aria-live="polite">
      <button className="fechar" onClick={fechar} aria-label="Fechar ficha">✕</button>
      <h2>{f.nome}</h2>
      <p className="discreto">{quando(f)} · {NOME_DIST[f.distribuidora]}</p>
      <p className="bil-grande">{dolar(f.sd ? redondo(f.mediana) : f.mediana)}{f.sd ? <span> de {mi(f.baixo)} a {mi(f.alto)} mi em 80% dos casos</span> : <span> bilheteria final</span>}</p>
      <dl>{itens.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

// ---------- The Town ----------

function Town() {
  const anos = drafts.map((d) => d.ano).sort((a, b) => b - a);
  const temProximo = anos.includes(ano + 1);
  const opcoes = [...anos.map((a) => [`${a}`, `Draft ${a}`]), ...(temProximo ? [] : [['montar', `Montar o ${ano + 1}`]])];
  const [qual, setQual] = useState(opcoes[0][0]);
  return (
    <>
      <Chips opcoes={opcoes} valor={qual} mudar={setQual} />
      {qual === 'montar' ? <Montar /> : <Placar d={drafts.find((x) => `${x.ano}` === qual)} />}
    </>
  );
}

function Placar({ d }) {
  const lados = [...d.lados].sort((a, b) => b.media - a.media);
  const [lider, outro] = lados;
  return (
    <>
      <section className="cartao">
        <h2>{lider.vence > 0.99 ? `${lider.nome} praticamente já ganhou` : `${lider.nome} é o favorito`}</h2>
        <div className="bil-placar">
          {lados.map((l) => (
            <div key={l.nome}>
              <div className="r">{l.nome}</div>
              <div className="v">{dolar(l.media)}</div>
              <div className="n">projeção final · hoje {dolar(l.hoje)}</div>
              <div className="n">chance de vencer <strong>{pct(l.vence)}</strong></div>
            </div>
          ))}
        </div>
        <p className="nota">
          Matt Belloni e Lucas Shaw escolhem {ESCOLHAS} filmes cada e cada um empurra para o outro uma bomba, um filme de US$ {ORCAMENTO_BOMBA} milhões
          ou mais que deve fracassar. Vence quem somar mais bilheteria mundial menos orçamento de produção. A diferença projetada
          é de {dolar(lider.media - outro.media)}. O podcast não diz se a conta para em 31 de dezembro; aqui vale a bilheteria final de cada filme.
        </p>
      </section>
      {lados.map((l) => <TimeOficial key={l.nome} nome={l.nome} escolhas={d.escolhas.filter((e) => e.quem === l.nome)} />)}
    </>
  );
}

function TimeOficial({ nome, escolhas }) {
  return (
    <section className="cartao">
      <h2>Time do {nome}</h2>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">Escolha</th><th className="fixa">Filme</th><th className="num">Saldo final</th><th className="num">Até hoje</th><th className="num">Bilheteria final</th><th className="num">Orçamento</th></tr></thead>
          <tbody>
            {escolhas.map((e) => {
              const f = por.get(e.pagina);
              return (
                <tr key={e.pagina}>
                  <td className="num">{e.tipo === 'bomba' ? '💣' : `${e.ordem}ª`}</td>
                  <td className="fixa"><span className="bil-filme"><strong>{f.nome}</strong><span className="discreto">{e.tipo === 'bomba' ? 'bomba recebida' : f.estado === 'fim' ? 'fora de cartaz' : f.estado === 'cartaz' ? 'em cartaz' : `estreia ${dataCurta(f.estreia)}`}</span></span></td>
                  <td className={`num ${f.lucro < 0 ? 'bil-neg' : 'bil-pos'}`}><strong>{saldo(f.lucro)}</strong></td>
                  <td className="num">{f.parcial ? num(f.parcial) : '–'}</td>
                  <td className="num">{f.sd ? mi(f.mediana) : num(f.mediana)}</td>
                  <td className="num">{num(f.orc)}{f.sdOrc ? '*' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="nota">Milhões de dólares.{escolhas.some((e) => por.get(e.pagina).sdOrc) ? ' * orçamento estimado.' : ''} Saldo: bilheteria menos orçamento.</p>
    </section>
  );
}

const CHAVE = `bilheteria-draft-${ano + 1}`;
const LADOS = ['Matt', 'Lucas'];
const elegiveis = filmes.filter((f) => f.estreia.startsWith(`${ano + 1}`) && f.estado === 'estreia');
const ordenados = [...elegiveis].sort((a, b) => b.lucro - a.lucro);
const bombas = elegiveis.filter((f) => f.orc >= ORCAMENTO_BOMBA).sort((a, b) => a.lucro - b.lucro);

// Escolhas em ordem: 14 alternadas e, no fim, uma bomba de cada um para o outro.
function situacao(e, comeca) {
  const lado = (i) => LADOS[(LADOS.indexOf(comeca) + i) % 2];
  const i = e.length, total = 2 * ESCOLHAS;
  if (i < total) return { fase: 'escolha', quem: lado(i), rotulo: `Vez do ${lado(i)}: escolha ${Math.floor(i / 2) + 1} de ${ESCOLHAS}` };
  if (i < total + 2) return { fase: 'bomba', quem: lado(i), rotulo: `Vez do ${lado(i)}: a bomba para o ${lado(i + 1)}` };
  return { fase: 'fim', rotulo: 'Draft completo' };
}

function Montar() {
  const [estado, setEstado] = useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem(CHAVE));
      if (s && LADOS.includes(s.comeca) && s.escolhas.every((p) => por.has(p))) return s;
    } catch { /* sem localStorage */ }
    return { comeca: 'Matt', escolhas: [] };
  });
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* modo privado */ } }, [estado]);
  const { comeca, escolhas } = estado;
  const s = situacao(escolhas, comeca);
  const livres = (s.fase === 'bomba' ? bombas : ordenados).filter((f) => !escolhas.includes(f.pagina));
  const escolher = (p) => setEstado((e) => ({ ...e, escolhas: [...e.escolhas, p] }));
  const times = useMemo(() => {
    const t = { Matt: [], Lucas: [] };
    escolhas.forEach((p, i) => {
      const vez = situacao(escolhas.slice(0, i), comeca);
      const dono = vez.fase === 'bomba' ? LADOS.find((l) => l !== vez.quem) : vez.quem;
      t[dono].push({ ...por.get(p), bomba: vez.fase === 'bomba' });
    });
    return t;
  }, [estado]);
  const sim = useMemo(() => (escolhas.length >= 2 && times.Matt.length && times.Lucas.length ? simularDraft(times, { n: 8000, rnd: mulberry32(2027) }) : null), [times]);
  const completar = () => setEstado((e) => {
    const lista = [...e.escolhas];
    for (let v = situacao(lista, e.comeca); v.fase !== 'fim'; v = situacao(lista, e.comeca)) {
      const f = (v.fase === 'bomba' ? bombas : ordenados).find((x) => !lista.includes(x.pagina));
      if (!f) break;
      lista.push(f.pagina);
    }
    return { ...e, escolhas: lista };
  });
  return (
    <>
      <section className="cartao">
        <h2>{s.rotulo}</h2>
        <p className="nota">
          O draft de {ano + 1} vai ser gravado ao vivo em Los Angeles em 5 de janeiro. Monte os dois times antes: toque em um filme da lista
          para dar a escolha a quem está na vez. A lista vem na ordem do que o modelo escolheria.
        </p>
        <div className="bil-acoes">
          {!escolhas.length && LADOS.map((l) => <button key={l} className={comeca === l ? 'ativo' : ''} onClick={() => setEstado({ comeca: l, escolhas: [] })}>{l} começa</button>)}
          {s.fase !== 'fim' && <button onClick={completar}>Completar pelo modelo</button>}
          {escolhas.length > 0 && <button onClick={() => setEstado((e) => ({ ...e, escolhas: e.escolhas.slice(0, -1) }))}>Desfazer</button>}
          {escolhas.length > 0 && <button onClick={() => setEstado((e) => ({ ...e, escolhas: [] }))}>Recomeçar</button>}
        </div>
        <div className="bil-placar">
          {LADOS.map((l) => (
            <div key={l}>
              <div className="r">{l}</div>
              <div className="v">{sim ? pct(sim[l].vence) : '–'}</div>
              <div className="n">{sim ? `saldo médio ${dolar(sim[l].media)}` : 'chance de vencer'}</div>
              <ol>{times[l].map((f) => <li key={f.pagina}>{f.bomba ? '💣 ' : ''}{f.nome} <span className="discreto">{saldo(redondo(Math.abs(f.lucro)) * Math.sign(f.lucro))}</span></li>)}</ol>
            </div>
          ))}
        </div>
      </section>
      {s.fase !== 'fim' && (
        <section className="cartao">
          <h2>{s.fase === 'bomba' ? 'Melhores bombas' : 'Melhores escolhas'}</h2>
          <div className="rolagem">
            <table className="tabela" key={s.fase}>
              <thead><tr><th className="num">#</th><th className="fixa">Filme</th><th className="num">Saldo médio</th><th className="num">Bilheteria</th><th className="num">Faixa de 80%</th><th className="num">Orçamento</th></tr></thead>
              <tbody>
                {livres.slice(0, 30).map((f, i) => (
                  <tr key={f.pagina}>
                    <td className="num discreto">{i + 1}</td>
                    <td className="fixa"><button className="bil-filme" onClick={() => escolher(f.pagina)} aria-label={`Escolher ${f.nome}`}><strong>+ {f.nome}</strong><span className="discreto">{f.sem_data ? 'sem data' : dataCurta(f.estreia)}</span></button></td>
                    <td className={`num ${f.lucro < 0 ? 'bil-neg' : 'bil-pos'}`}><strong>{saldo(redondo(Math.abs(f.lucro)) * Math.sign(f.lucro))}</strong></td>
                    <td className="num">{mi(f.mediana)}</td>
                    <td className="num bil-faixa">{mi(f.baixo)} a {mi(f.alto)}</td>
                    <td className="num">{num(f.orc)}{f.sdOrc ? '*' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">
            Milhões de dólares. Saldo médio: bilheteria menos orçamento, na média das simulações; fica acima da previsão do meio porque um
            estouro puxa a média. {s.fase === 'bomba' ? `Só filmes de US$ ${ORCAMENTO_BOMBA} milhões ou mais. ` : ''}* orçamento estimado.
          </p>
        </section>
      )}
    </>
  );
}

// ---------- Modelo ----------

function Modelo() {
  const b = backtest;
  const linha = (nome, s, simples) => (
    <tr key={nome}>
      <td className="fixa"><strong>{nome}</strong></td>
      <td className="num">×{num(s.fator, 2)}</td>
      <td className="num">{simples ? `×${num(simples.fator, 2)}` : '–'}</td>
      <td className="num">{pct(s.grandes)}</td>
      <td className="num">{simples ? pct(simples.grandes) : '–'}</td>
      <td className="num">{pct(s.cobertura)}</td>
      <td className="num">{s.n}</td>
    </tr>
  );
  return (
    <>
      <section className="cartao">
        <h2>Como a previsão é feita</h2>
        <p>
          Antes da estreia, o modelo compara o filme com os lançamentos de estúdio desde 2005 e pesa o orçamento, quanto fez o filme
          anterior da série e há quanto tempo, o gênero, o estúdio e a época do ano. Entra também o interesse: as visitas ao artigo do filme na
          Wikipédia, comparadas com as de outros filmes à mesma distância da estreia. No teste, elas só ajudam nos últimos 90 dias ou quando
          não há orçamento divulgado.
        </p>
        <p>
          Se o orçamento não foi divulgado, conta também a fama da obra de origem (jogo, livro, brinquedo): as visitas ao artigo dela na
          Wikipédia seis meses antes da estreia. É o que diz ao modelo que Zelda não é um roteiro desconhecido.
        </p>
        <p>
          Todo dezembro o site The Direct publica quanto espera dos maiores filmes do ano seguinte.
          {b?.palpites ? ` Nos ${b.palpites.modelo.n} que já saíram, de 2023 para cá, o erro típico dele foi ×${num(b.palpites.palpite.fator, 2)}, o do modelo ×${num(b.palpites.modelo.fator, 2)} e o da mistura dos dois ×${num(b.palpites.mistura.fator, 2)}.` : ''} Por
          isso, nos filmes que estão na lista, a previsão é a mistura{pesoPalpite ? `, com ${pct(pesoPalpite)} de peso para o palpite, descontado o quanto ele costuma exagerar` : ''}. Os outros ficam só com o modelo.
        </p>
        <p>
          Quando o filme estreia, entra o que ele já faturou e a parte do total que filmes parecidos costumam fazer até aquele dia. Lançamentos
          de fim de ano usam a curva de outros lançamentos de fim de ano, que duram mais.
        </p>
        <p>
          Orçamento não divulgado é estimado do mesmo jeito, e a faixa fica mais larga. Se o filme anterior da série ainda está em cartaz,
          vale a bilheteria final projetada dele: a de Avengers: Secret Wars depende da de Doomsday.
        </p>
      </section>
      {b && (
        <section className="cartao">
          <h2>Quanto ele erra</h2>
          <div className="rolagem">
            <table className="tabela" data-sem-ordem>
              <thead><tr><th className="fixa">Quando</th><th className="num">Erro típico</th><th className="num">Conta simples</th><th className="num">Erro acima de 3×</th><th className="num">Conta simples</th><th className="num">Dentro da faixa</th><th className="num">Filmes</th></tr></thead>
              <tbody>
                {[['180', '6 meses antes'], ['60', '2 meses antes'], ['7', '1 semana antes']].map(([d, n]) => linha(n, b.antes[d].modelo, b.antes[d].simples))}
                {b.palpites && linha('Com o The Direct', b.palpites.mistura)}
                {Object.entries(b.cartaz).map(([k, s]) => linha(`${k} em cartaz`, s))}
              </tbody>
            </table>
          </div>
          <p className="nota">
            Filmes de {b.anos[0]} a {b.anos[1]} com orçamento de US$ 30 milhões ou mais, cada ano previsto só com os anteriores. Erro típico
            ×1,50 quer dizer que, na metade dos casos, o resultado ficou entre a previsão dividida por 1,50 e multiplicada por 1,50. Conta
            simples: repetir o filme anterior ou multiplicar o orçamento pelo fator mediano. No caso típico ela empata com o modelo de longe da
            estreia; o ganho está em errar feio menos vezes e em saber o tamanho da dúvida. Dentro da faixa: o ideal é 80%.
          </p>
        </section>
      )}
      <section className="cartao">
        <h2>O que ele não sabe</h2>
        <p>
          Trailer, crítica, pré-venda e mudança de data só aparecem pelo interesse na Wikipédia. O modelo também não sabe quando um filme é o
          encerramento de uma saga ou volta com o elenco original. Nos filmes que o The Direct acompanha, o palpite do site cobre parte
          disso; nos outros, desconfie mais.
        </p>
        <p className="nota">
          Fontes: artigos de cada filme na Wikipédia em inglês (que citam Box Office Mojo e The Numbers) e visualizações da Wikimedia. Escolhas do
          draft de 2026: resumo do episódio de 19 de janeiro de 2026 do The Town.
        </p>
      </section>
    </>
  );
}
