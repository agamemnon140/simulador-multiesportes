import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import projecao from '../../../data/futebol/projecao.json';
import evolucao from '../../../data/futebol/evolucao.json';
import { CelProb, Segmentado } from '../../comum/Prob.jsx';
import { pct, dataCurta, sinal } from '../../comum/formatos.js';
import Evolucao from '../../comum/Evolucao.jsx';
import './futebol.css';
import Escudo, { logoClube } from '../../comum/Escudo.jsx';
import Impacto from '../../comum/Impacto.jsx';

// Métricas do impacto de cada resultado (ligas e fase de liga das copas da UEFA).
const METRICAS = { titulo: 'título', champions: 'vaga na Champions', europeu: 'vaga europeia', rebaixa: 'rebaixamento', top8: 'top 8 (direto às oitavas)', mata_mata: 'mata-mata' };

const N_E_SE = 3000;
const NOMES = projecao.nomes;
const BANDEIRA = { ENG: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', ESP: '🇪🇸', ITA: '🇮🇹', GER: '🇩🇪', FRA: '🇫🇷', POR: '🇵🇹', NED: '🇳🇱', BEL: '🇧🇪', TUR: '🇹🇷', SCO: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', GRE: '🇬🇷' };
// Países da UEFA fora das 11 ligas, para a vaga extra e o Mundial de Clubes.
const PAISES = {
  ENG: 'Inglaterra', ESP: 'Espanha', ITA: 'Itália', GER: 'Alemanha', FRA: 'França', POR: 'Portugal', NED: 'Holanda', BEL: 'Bélgica',
  TUR: 'Turquia', SCO: 'Escócia', GRE: 'Grécia', POL: 'Polônia', CZE: 'Tchéquia', NOR: 'Noruega', DEN: 'Dinamarca', AUT: 'Áustria',
  SUI: 'Suíça', SRB: 'Sérvia', CRO: 'Croácia', ISR: 'Israel', CYP: 'Chipre', SWE: 'Suécia', UKR: 'Ucrânia', HUN: 'Hungria', SVN: 'Eslovênia', ROU: 'Romênia',
  BUL: 'Bulgária', AZE: 'Azerbaijão', KAZ: 'Cazaquistão', SVK: 'Eslováquia', MDA: 'Moldávia', ARM: 'Armênia', BIH: 'Bósnia', SCG: 'Sérvia',
  ISL: 'Islândia', IRL: 'Irlanda', WAL: 'País de Gales', NIR: 'Irlanda do Norte', FIN: 'Finlândia', LTU: 'Lituânia', LVA: 'Letônia', EST: 'Estônia',
  ALB: 'Albânia', KOS: 'Kosovo', MKD: 'Macedônia do Norte', MNE: 'Montenegro', GEO: 'Geórgia', BLR: 'Belarus', LUX: 'Luxemburgo', MLT: 'Malta',
  GIB: 'Gibraltar', AND: 'Andorra', SMR: 'San Marino', FRO: 'Ilhas Faroe', LIE: 'Liechtenstein'
};
const BANDEIRA_PAIS = {
  ...{ POL: '🇵🇱', CZE: '🇨🇿', NOR: '🇳🇴', DEN: '🇩🇰', AUT: '🇦🇹', SUI: '🇨🇭', SRB: '🇷🇸', CRO: '🇭🇷', ISR: '🇮🇱', CYP: '🇨🇾', SWE: '🇸🇪', UKR: '🇺🇦', HUN: '🇭🇺', SVN: '🇸🇮', ROU: '🇷🇴',
    BUL: '🇧🇬', AZE: '🇦🇿', KAZ: '🇰🇿', SVK: '🇸🇰', MDA: '🇲🇩', ARM: '🇦🇲', BIH: '🇧🇦', ISL: '🇮🇸', IRL: '🇮🇪', FIN: '🇫🇮', LTU: '🇱🇹', LVA: '🇱🇻',
    EST: '🇪🇪', ALB: '🇦🇱', KOS: '🇽🇰', MKD: '🇲🇰', MNE: '🇲🇪', GEO: '🇬🇪', BLR: '🇧🇾', LUX: '🇱🇺', MLT: '🇲🇹', GIB: '🇬🇮', AND: '🇦🇩', FRO: '🇫🇴', LIE: '🇱🇮' }
};
const bandeiraPais = (p) => BANDEIRA[p] ?? BANDEIRA_PAIS[p] ?? '🏳️';
const PAIS_DA_LIGA = Object.fromEntries(projecao.ligas.map((l) => [l.id, l.pais]));
const nome = (c) => NOMES[c]?.nome ?? c;
const curto = (c) => NOMES[c]?.curto ?? nome(c);
const sigla = (c) => NOMES[c]?.sigla || curto(c);
const decimal = (x, casas = 1) => x.toFixed(casas).replace('.', ',');
const ROTULO_UEFA = { champions: 'Champions', europa: 'Europa League', conference: 'Conference' };

export default function Futebol() {
  const [comp, setComp] = useState('champions');
  const [vista, setVista] = useState('tabela');
  const [escolhas, setEscolhas] = useState({});
  const [cenario, setCenario] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const worker = useRef(null);
  const pedido = useRef(0);

  const liga = projecao.ligas.find((l) => l.id === comp);
  const uefa = projecao.uefa.find((u) => u.id === comp);
  const minhas = Object.fromEntries(Object.entries(escolhas).filter(([, v]) => v.liga === comp).map(([k, v]) => [k, v.r]));
  const mexeu = Object.keys(minhas).length > 0;

  useEffect(() => {
    if (!liga || liga.travado || !mexeu) { setCenario(null); return; }
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    const id = ++pedido.current;
    setCalculando(true);
    worker.current.onmessage = ({ data }) => {
      if (data.pedido !== pedido.current) return;
      setCenario(data);
      setCalculando(false);
    };
    worker.current.postMessage({ estado: projecao.estado, liga: comp, escolhas: minhas, n: N_E_SE, pedido: id });
  }, [escolhas, comp]);

  const escolher = (id, r) => setEscolhas((e) => {
    const n = { ...e };
    if (n[id]?.r === r) delete n[id]; else n[id] = { liga: comp, r };
    return n;
  });

  const opcoesComp = [
    ...projecao.uefa.filter((u) => !u.travado).map((u) => [u.id, ROTULO_UEFA[u.id]]),
    ...projecao.ligas.map((l) => [l.id, `${BANDEIRA[l.pais] ?? ''} ${l.nome.replace(/ \(.*\)/, '')}`]),
    ['vagas', 'Vagas UEFA'],
    ['ranking', 'Ranking europeu']
  ];

  return (
    <div className="aba futebol">
      <section className="cabeca">
        <h1>Futebol europeu {projecao.temporada}</h1>
        <p className="sub">
          Onze ligas e as três copas da UEFA num modelo só: o motor do Brasileirão, com força de ataque e defesa por clube
          alimentada por {projecao.jogos_base.toLocaleString('pt-BR')} jogos desde 2021-22. {projecao.n.toLocaleString('pt-BR')} simulações,
          com jogos até {dataCurta(projecao.atualizado)}.
        </p>
      </section>

      <Destaques />

      <div className="seletor-comp" role="tablist" aria-label="Competição">
        {opcoesComp.map(([id, r]) => (
          <button key={id} role="tab" aria-selected={id === comp} className={id === comp ? 'ativo' : ''} onClick={() => { setComp(id); setCenario(null); }}>
            {r}
          </button>
        ))}
      </div>

      {mexeu && liga && (
        <div className="aviso-cenario" role="status">
          <span>{calculando ? 'Recalculando…' : 'Seu cenário'}: {Object.keys(minhas).length} jogo(s) fixado(s) em {liga.nome}.</span>
          <button onClick={() => setEscolhas((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v.liga !== comp)))}>Desfazer</button>
        </div>
      )}

      {comp === 'ranking' && <Ranking />}
      {comp === 'vagas' && <Vagas />}
      {liga && liga.travado && <Travado c={liga} />}
      {uefa && uefa.travado && <Travado c={uefa} />}
      {(liga || uefa) && !(liga ?? uefa).travado && (
        <>
          <Segmentado
            opcoes={[['tabela', 'Chances'], ['classificacao', 'Classificação'], ['jogos', 'Jogos'], ['temporada', 'Uma temporada'], ['evolucao', 'Evolução'], ['modelo', 'Modelo']]}
            valor={vista}
            mudar={setVista}
          />
          {vista === 'tabela' && liga && <TabelaLiga liga={liga} cenario={cenario?.liga === comp ? cenario : null} />}
          {vista === 'tabela' && uefa && <TabelaUefa c={uefa} />}
          {vista === 'classificacao' && <Classificacao comp={comp} />}
          {vista === 'temporada' && <UmaTemporada key={comp} comp={comp} escolhas={liga ? minhas : {}} />}
          {vista === 'jogos' && <Jogos c={liga ?? uefa} escolhas={liga ? minhas : null} escolher={liga ? escolher : null} probSim={cenario?.liga === comp ? cenario.jogos : null} />}
          {vista === 'evolucao' && (
            <Evolucao key={comp} serie={evolucao} chaves={(liga ?? uefa).times.map((t) => t.clube)} campos={[[liga ? 'liga' : comp, `título (${liga?.nome ?? uefa.nome})`]]} rotulo={curto} />
          )}
          {vista === 'modelo' && <Modelo />}
        </>
      )}
      {(comp === 'ranking' || comp === 'vagas') && <Modelo />}
    </div>
  );
}

function Destaques() {
  const lideres = projecao.ligas.filter((l) => !l.travado).map((l) => ({ l, t: [...l.times].sort((a, b) => b.titulo - a.titulo)[0] }));
  const ucl = projecao.uefa.find((u) => u.id === 'champions');
  return (
    <section className="cartao destaques">
      {ucl && !ucl.travado && (
        <div className="favoritos-ucl">
          <h2>Quem ganha a Champions</h2>
          <div className="fichas-ucl">
            {ucl.times.slice(0, 6).map((t) => (
              <div key={t.clube} className="ficha-ucl">
                <Escudo src={logoClube(t.clube)} tam={32} reserva={<span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span>} />
                <strong>{curto(t.clube)}</strong>
                <span className="p-grande">{pct(t.titulo)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <h2>Favorito ao título em cada liga</h2>
      <div className="lideres">
        {lideres.map(({ l, t }) => (
          <div key={l.id} className="lider">
            <span className="bandeira">{BANDEIRA[l.pais]}</span>
            <span className="lider-nome"><Escudo src={logoClube(t.clube)} tam={18} />{curto(t.clube)}</span>
            <span className="lider-p">{pct(t.titulo)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Travado({ c }) {
  return (
    <section className="cartao">
      <p className="selo">Publicação travada</p>
      <p className="nota">
        {c.nome}: a ingestão achou jogo encerrado sem placar ou placar que não confere entre a ESPN e o football-data.co.uk.
        A projeção dessa competição volta quando as fontes concordarem.
      </p>
      <ul className="nota">{[...(c.travado.sem_placar ?? []), ...(c.travado.conferencia ?? [])].slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>
    </section>
  );
}

function TabelaLiga({ liga, cenario }) {
  const [aberto, setAberto] = useState(null);
  const por = cenario ? Object.fromEntries(cenario.times.map((t) => [t.clube, t])) : null;
  const [ordem, setOrdem] = useState('pontos');
  const base = liga.times.map((t) => (por ? { ...t, ...por[t.clube], atual: t.atual, forca: t.forca } : t));
  const lista = [...base].sort((a, b) => (ordem === 'atual' ? b.atual.P - a.atual.P : (b[ordem] ?? 0) - (a[ordem] ?? 0)) || b.pontos - a.pontos);
  const N = lista.length, z = liga.zonas;
  const V = { champions: z.champions, europa: z.champions + z.europa, conference: z.champions + z.europa + z.conference };
  const porProj = [...base].sort((a, b) => b.pontos - a.pontos).map((t) => t.clube);
  const Th = ({ k, children, title }) => <th className={`num clicavel ${ordem === k ? 'ordem' : ''}`} title={title} onClick={() => setOrdem(k)}>{children}</th>;
  const extra = projecao.vagas_extra?.find((x) => x.pais === liga.pais);
  const acesso = projecao.acesso_2028?.find((x) => x.pais === liga.pais);
  const vagas28 = acesso && Object.entries(acesso.champions).sort((x, y) => y[1] - x[1])[0];
  return (
    <section className="cartao">
      <div className="resumo-pais">
        <span><strong>2027-28:</strong> {z.champions} vagas na Champions, {z.europa} na Europa League, {z.conference} na Conference
          {extra ? <> · vaga extra na Champions: <strong>{pct(extra.vaga)}</strong></> : null}</span>
        {vagas28 && <span><strong>2028-29:</strong> {vagas28[0]} vagas na Champions ({pct(vagas28[1])}), {decimal(acesso.pos_media, 1)}º no ranking de países, em média</span>}
      </div>
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="num">#</th>
              <th className="fixa">Clube</th>
              <th className="num">J</th>
              <Th k="atual">Pts</Th>
              <Th k="pontos" title="Pontos projetados no fim">Proj.</Th>
              <Th k="forca" title="Saldo de gols esperado contra o clube médio das 11 ligas, em campo neutro">Força</Th>
              <Th k="titulo">Título</Th>
              <Th k="champions" title="Vaga na Champions 2027-28 pela liga, fases prévias incluídas">Champions</Th>
              <Th k="europa" title="Vaga na Europa League 2027-28 pela liga (sem vaga na Champions)">Europa L.</Th>
              <Th k="conference" title="Vaga na Conference 2027-28 pela liga (sem vaga nas outras duas)">Conference</Th>
              {z.rebaixa ? <Th k="rebaixa">Cai</Th> : null}
            </tr>
          </thead>
          <tbody>
            {lista.map((t, i) => (
              <Fragment key={t.clube}>
                <tr className={`clicavel ${zonaProj(porProj.indexOf(t.clube), V, N, z)}`} onClick={() => setAberto(aberto === t.clube ? null : t.clube)}>
                  <td className="num discreto">{i + 1}</td>
                  <td className="fixa"><Escudo src={logoClube(t.clube)} tam={18} /><strong>{curto(t.clube)}</strong></td>
                  <td className="num">{t.atual.J}</td>
                  <td className="num">{t.atual.P}</td>
                  <td className="num">{Math.round(t.pontos)}</td>
                  <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                  <CelProb p={t.titulo} />
                  <CelProb p={t.champions} />
                  <CelProb p={t.europa} />
                  <CelProb p={t.conference} />
                  {z.rebaixa ? <CelProb p={t.rebaixa} /> : null}
                </tr>
                {aberto === t.clube && (
                  <tr className="detalhe">
                    <td colSpan={z.rebaixa ? 11 : 10}><Posicoes pos={t.pos} /></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {cenario ? 'Chances do seu cenário, refeitas no aparelho. ' : ''}
        Toque num clube para ver a chance de cada posição; toque no título de uma coluna para ordenar por ela. Vagas de 2027-28 pela
        posição na liga ({V.champions === 4 ? '1º ao 4º' : `1º ao ${V.champions}º`} Champions, até o {V.europa}º Europa League, até o {V.conference}º
        Conference), pela lista de acesso de 2027-28, já fechada pelo ranking de países até 2025-26, contando a vaga do campeão da copa nacional como a próxima posição da liga
        (a cascata das copas ainda não é simulada); com a vaga extra na Champions quando o país a leva na simulação.{' '} {liga.split ? 'Depois de 33 rodadas a liga se divide em duas metades de 6, que jogam mais 5 rodadas; a divisão é simulada. ' : ''}
        {liga.playoffs ? 'Esta liga tem uma fase final (playoffs) que o modelo ainda não simula: os números são da fase de liga. ' : ''}
        {liga.conferencia?.football_data ? `Placares conferidos com o football-data.co.uk (${liga.conferencia.football_data} jogos).` : ''}
      </p>
    </section>
  );
}

// Faixa de cor pela posição projetada: Champions, Europa League e Conference em verde,
// rebaixamento em vermelho.
function zonaProj(i, V, N, z) {
  if (i < V.champions) return 'zona-topo';
  if (i < V.conference) return 'zona-meio';
  if (z.rebaixa && i >= N - z.rebaixa) return 'zona-queda';
  return '';
}

function Posicoes({ pos }) {
  const max = Math.max(...pos);
  return (
    <div className="posicoes" aria-label="Chance de cada posição">
      {pos.map((p, i) => (
        <div key={i} className="pos-col" title={`${i + 1}º: ${pct(p)}`}>
          <span className="pos-barra" style={{ height: `${Math.max(2, (p / max) * 48)}px`, opacity: p > 0.005 ? 1 : 0.25 }} />
          <span className="pos-n">{i + 1}</span>
        </div>
      ))}
    </div>
  );
}

const COL_UEFA = [['top8', 'Top 8'], ['oitavas', 'Oitavas'], ['quartas', 'Quartas'], ['semis', 'Semi'], ['final', 'Final'], ['titulo', 'Título']];

function TabelaUefa({ c }) {
  const [ordem, setOrdem] = useState('titulo');
  const lista = [...c.times].sort((a, b) => b[ordem] - a[ordem] || b.atual.P - a.atual.P);
  return (
    <section className="cartao">
      <div className="rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th className="fixa">Clube</th>
              <th className="num">Pts</th>
              <th className="num">SG</th>
              <th className="num" title="Posição média no fim da fase de liga">Pos.</th>
              {COL_UEFA.map(([k, r]) => <th key={k} className={`num clicavel ${ordem === k ? 'ordem' : ''}`} onClick={() => setOrdem(k)}>{r}</th>)}
            </tr>
          </thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.clube}>
                <td className="fixa"><span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span> <Escudo src={logoClube(t.clube)} tam={18} /><strong>{curto(t.clube)}</strong></td>
                <td className="num">{t.atual.P}</td>
                <td className="num">{sinal(t.atual.GP - t.atual.GC, 0)}</td>
                <td className="num">{decimal(t.pos_media)}</td>
                {COL_UEFA.map(([k]) => <CelProb key={k} p={t[k]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Fase de liga de 36 clubes: os 8 primeiros vão direto às oitavas, do 9º ao 24º jogam o playoff, os outros saem. Mata-mata em ida e
        volta (o mais bem classificado decide em casa), final em campo neutro. Bandeira branca: clube de liga que o modelo não simula, com
        força de partida pelo coeficiente da UEFA.
      </p>
    </section>
  );
}

function Jogos({ c, escolhas, escolher, probSim }) {
  const grupos = useMemo(() => {
    const g = new Map();
    for (const j of c.proximos.slice(0, 40)) {
      if (!g.has(j.data)) g.set(j.data, []);
      g.get(j.data).push(j);
    }
    return [...g.entries()];
  }, [c]);
  return (
    <section className="cartao">
      {escolher && <p className="nota">Toque em vitória, empate ou derrota para fixar o resultado e ver como a tabela muda. Toque de novo para soltar.</p>}
      <p className="nota">
        Embaixo de cada jogo, a chance dos clubes que mais dependem dele hoje e em cada resultado, na métrica que mais muda para cada um
        ({c.zonas ? 'título, vaga na Champions, vaga europeia ou rebaixamento' : 'top 8, mata-mata ou título'}).
      </p>
      {grupos.length === 0 && <p className="nota">Nenhum jogo marcado no calendário publicado pela ESPN.</p>}
      {grupos.map(([data, js]) => (
        <div key={data} className="bloco-jogos">
          <h2>{dataCurta(data)}</h2>
          {js.map((j) => {
            const pr = probSim?.[j.id] ?? j.p;
            const Lado = ({ r, children, className }) => escolher
              ? <button className={`res ${className} ${escolhas?.[j.id] === r ? 'fixo' : ''}`} onClick={() => escolher(j.id, r)}>{children}</button>
              : <span className={`res ${className}`}>{children}</span>;
            return (
              <div key={j.id} className="jogo-fut">
                <Lado r="casa" className="casa"><span className="nome"><Escudo src={logoClube(j.casa)} tam={18} />{curto(j.casa)}</span> <span className="p">{pct(pr[0])}</span></Lado>
                <Lado r="empate" className="empate"><span className="p">{pct(pr[1])}</span></Lado>
                <Lado r="fora" className="fora"><span className="p">{pct(pr[2])}</span> <span className="nome"><Escudo src={logoClube(j.fora)} tam={18} />{curto(j.fora)}</span></Lado>
                <span className="gols discreto">{decimal(j.gols[0])} × {decimal(j.gols[1])} gols esperados</span>
                <Impacto impacto={j.impacto} colunas={[[0, `${sigla(j.casa)} vence`], [1, 'Empate'], [2, `${sigla(j.fora)} vence`]]}
                  metricas={METRICAS} ruins={['rebaixa']} nome={curto} />
              </div>
            );
          })}
        </div>
      ))}
      {c.ultimos.length > 0 && (
        <div className="bloco-jogos">
          <h2>Últimos resultados</h2>
          {c.ultimos.map((r) => (
            <div key={r.id} className="resultado-fut">
              <span className="discreto">{dataCurta(r.data)}</span>
              <span className={r.gc > r.gf ? 'venceu' : ''}><Escudo src={logoClube(r.casa)} tam={16} />{curto(r.casa)}</span>
              <strong>{r.gc}–{r.gf}</strong>
              <span className={r.gf > r.gc ? 'venceu' : ''}><Escudo src={logoClube(r.fora)} tam={16} />{curto(r.fora)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const ZONA_CLASSE = { titulo: 'zona-topo', champions: 'zona-topo', europa: 'zona-meio', conference: 'zona-meio', oitavas: 'zona-topo', playoff: 'zona-meio', rebaixa: 'zona-queda' };

function Classificacao({ comp }) {
  const c = projecao.classificacao;
  const linhas = c.ligas[comp] ?? c.uefa[comp] ?? [];
  const uefa = !!c.uefa[comp];
  return (
    <section className="cartao">
      <p className="nota">
        Só jogos disputados, até {dataCurta(projecao.atualizado)}.{' '}
        {uefa
          ? 'Fase de liga: do 1º ao 8º direto às oitavas (verde), do 9º ao 24º no playoff (amarelo), do 25º em diante fora.'
          : 'Verde: vaga na Champions; amarelo: Europa League e Conference (pela lista de acesso de 2027-28, sem a cascata das copas); vermelho: rebaixamento.'}
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Clube</th><th className="num">Pts</th><th className="num">J</th><th className="num">V</th><th className="num">E</th><th className="num">D</th><th className="num">GP</th><th className="num">GC</th><th className="num">SG</th></tr></thead>
          <tbody>
            {linhas.map((t) => (
              <tr key={t.clube} className={ZONA_CLASSE[t.zona] ?? ''}>
                <td className="num">{t.pos}</td>
                <td className="fixa"><Escudo src={logoClube(t.clube)} tam={18} /><strong>{curto(t.clube)}</strong></td>
                <td className="num"><strong>{t.P}</strong></td>
                <td className="num">{t.J}</td><td className="num">{t.V}</td><td className="num">{t.E}</td><td className="num">{t.D}</td>
                <td className="num">{t.GP}</td><td className="num">{t.GC}</td>
                <td className={`num ${t.GP - t.GC >= 0 ? 'pos' : 'neg'}`}>{sinal(t.GP - t.GC, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const FASE_MM = { playoff: 'Playoff', oitavas: 'Oitavas', quartas: 'Quartas', semis: 'Semifinais', final: 'Final' };

function UmaTemporada({ comp, escolhas }) {
  const [semente, setSemente] = useState(() => Math.floor(Math.random() * 1e9));
  const [r, setR] = useState(null);
  const worker = useRef(null);
  useEffect(() => {
    worker.current ??= new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
    worker.current.onmessage = ({ data }) => setR(data.rastro);
    worker.current.postMessage({ estado: projecao.estado, liga: comp, escolhas, n: 1, rastro: true, semente });
    return () => { worker.current?.terminate(); worker.current = null; };
  }, [semente, comp]);
  const uefa = !!projecao.estado.uefa?.[comp];
  const placar = (pl) => pl.map(([a, b]) => `${a}–${b}`).join(', ');
  return (
    <section className="cartao">
      <p className="nota">
        Uma temporada sorteada inteira, do próximo jogo ao campeão. É um dos futuros possíveis, não o mais provável: as chances saem de
        {' '}{projecao.n.toLocaleString('pt-BR')} destas.{uefa ? '' : ' Respeita os jogos que você fixou.'}
      </p>
      <button className="botao" onClick={() => setSemente(Math.floor(Math.random() * 1e9))}>Sortear outra temporada</button>
      {r && (
        <>
          <div className="campeao">🏆 Campeão: <Escudo src={logoClube(r.campeao)} tam={24} /><strong>{nome(r.campeao)}</strong></div>
          {uefa && (
            <>
              <h2>Mata-mata</h2>
              <div className="chave chave-5">
                {Object.entries(FASE_MM).map(([f, rot]) => (
                  <div key={f} className="fase">
                    <h3>{rot}</h3>
                    {r.mata_mata.filter((j) => j.fase === f).map((j) => (
                      <div key={j.a + j.b} className="confronto">
                        <span className={j.vencedor === j.a ? 'venceu' : ''}><Escudo src={logoClube(j.a)} tam={16} />{curto(j.a)}</span>
                        <span className="discreto">{f === 'final' ? `${j.placares[0][0]}–${j.placares[0][1]}${j.penaltis ? ' pên.' : ''}` : ''}</span>
                        <span className={j.vencedor === j.b ? 'venceu' : ''}><Escudo src={logoClube(j.b)} tam={16} />{curto(j.b)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}
          <h2>{uefa ? 'Fase de liga, final' : 'Classificação final'}</h2>
          <div className="rolagem">
            <table className="tabela compacta">
              <thead><tr><th className="num">#</th><th className="fixa">Clube</th><th className="num">Pts</th><th className="num">V</th><th className="num">E</th><th className="num">D</th><th className="num">SG</th></tr></thead>
              <tbody>
                {r.classificacao.map((t, i) => (
                  <tr key={t.clube}>
                    <td className="num">{i + 1}</td>
                    <td className="fixa"><Escudo src={logoClube(t.clube)} tam={18} /><strong>{curto(t.clube)}</strong></td>
                    <td className="num"><strong>{t.P}</strong></td>
                    <td className="num">{t.V}</td><td className="num">{t.E}</td><td className="num">{t.D}</td>
                    <td className="num">{sinal(t.GP - t.GC, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="nota">
            <summary>Os {r.jogos.length} jogos sorteados</summary>
            {r.jogos.map((j) => <div key={j.id}>{curto(j.casa)} {j.gc}–{j.gf} {curto(j.fora)}</div>)}
            {uefa && r.mata_mata.filter((j) => j.fase !== 'final').map((j) => <div key={`mm${j.a}${j.b}`}>{FASE_MM[j.fase]}: {curto(j.b)} × {curto(j.a)} {placar(j.placares)}</div>)}
          </details>
        </>
      )}
    </section>
  );
}

function Vagas() {
  const v = projecao.vagas_extra ?? [];
  const m = projecao.mundial_clubes;
  const [vista, setVista] = useState('extra');
  return (
    <>
      <Segmentado opcoes={[['extra', 'Vaga extra'], ['acesso', 'Acesso 2028-29'], ['mundial', 'Mundial 2029'], ['evolucao', 'Evolução']]} valor={vista} mudar={setVista} />
      {vista === 'extra' && (
        <section className="cartao">
          <p className="nota">
            Os dois países com o maior coeficiente da UEFA nesta temporada ganham uma vaga a mais na Champions de 2027-28, para o clube
            mais bem colocado na liga que não se classificou. O coeficiente é a soma dos pontos de todos os clubes do país nas três copas
            (vitória 2, empate 1, prévias pela metade, mais os bônus de fase) dividida pelo número de clubes. "Hoje" conta só o que já foi
            jogado; "Projetado" é a média das simulações, com a faixa de 80%.
          </p>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="fixa">País</th><th className="num">Clubes</th><th className="num">Hoje</th><th className="num">Projetado</th><th className="num">Faixa</th><th className="num">1º</th><th className="num">Vaga extra</th></tr></thead>
              <tbody>
                {v.map((x) => (
                  <tr key={x.pais}>
                    <td className="fixa"><span className="bandeira">{bandeiraPais(x.pais)}</span> <strong>{PAISES[x.pais] ?? x.pais}</strong></td>
                    <td className="num">{x.vivos < x.clubes ? `${x.vivos}/${x.clubes}` : x.clubes}</td>
                    <td className="num">{decimal(x.atual, 2)}</td>
                    <td className="num"><strong>{decimal(x.projetado, 2)}</strong></td>
                    <td className="num discreto">{decimal(x.faixa[0], 1)}–{decimal(x.faixa[1], 1)}</td>
                    <CelProb p={x.primeiro} />
                    <CelProb p={x.vaga} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">Clubes: os que disputaram alguma das três copas nesta temporada (x/y: ainda vivos na fase de liga / total). Em 2025-26 as vagas foram da Inglaterra e da Espanha.</p>
        </section>
      )}
      {vista === 'acesso' && projecao.acesso_2028 && (
        <section className="cartao">
          <p className="nota">
            Quantas vagas cada país terá em 2028-29 sai do ranking de países de cinco anos no fim desta temporada (2022-23 a 2026-27): do
            1º ao 5º, 4 vagas na Champions; o 6º, 3; do 7º em diante, 2. As quatro temporadas fechadas vêm da UEFA; esta é a simulada.
            A lista de 2027-28 já está fechada: Portugal (6º) tem 3 vagas, Holanda (7º) 2.
          </p>
          <div className="rolagem">
            <table className="tabela">
              <thead><tr><th className="num">#</th><th className="fixa">País</th><th className="num" title="2022-23 a 2025-26">4 anos</th><th className="num">Hoje</th><th className="num">Projetado</th><th className="num">4 vagas</th><th className="num">3 vagas</th><th className="num">2 vagas</th></tr></thead>
              <tbody>
                {projecao.acesso_2028.slice(0, 16).map((x, i) => (
                  <tr key={x.pais} className={x.pos_media <= 5.5 ? 'zona-topo' : x.pos_media <= 6.5 ? 'zona-meio' : ''}>
                    <td className="num discreto">{decimal(x.pos_media, 1)}</td>
                    <td className="fixa"><span className="bandeira">{bandeiraPais(x.pais)}</span> <strong>{PAISES[x.pais] ?? x.pais}</strong></td>
                    <td className="num">{decimal(x.anteriores, 1)}</td>
                    <td className="num">{decimal(x.atual, 1)}</td>
                    <td className="num"><strong>{decimal(x.projetado, 1)}</strong></td>
                    <CelProb p={x.champions[4]} />
                    <CelProb p={x.champions[3]} />
                    <CelProb p={x.champions[2]} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota"># é a posição média no ranking nas simulações. "Hoje" soma o que esta temporada já rendeu; "Projetado", a média das simulações até o fim das três copas.</p>
        </section>
      )}
      {vista === 'mundial' && m && (
        <section className="cartao">
          <p className="nota">
            A UEFA tem 12 vagas no Mundial de Clubes de 2029. Os campeões da Champions de 2024-25 a 2027-28 entram direto
            ({m.campeoes.map(nome).join(' e ')} já garantido); as outras saem do ranking da FIFA, só com a Champions dessas quatro
            temporadas: vitória 3, empate 1 e 3 por fase alcançada (12 para quem vai direto às oitavas), no máximo dois clubes por país.
            Ordem pelos pontos projetados; "Vaga" já conta o limite por país e a chance de o clube ganhar a Champions.
            {m.com_2027_28
              ? ' As temporadas que faltam, 2026-27 e 2027-28, são simuladas. Para 2027-28, os 36 da fase de liga saem da lista de acesso da UEFA a partir da tabela final simulada de cada liga, dos campeões europeus desta temporada e da vaga extra; depois vêm o sorteio, a fase de liga e o mata-mata, com a força de hoje. A Champions de 2028-29 termina perto do Mundial e não conta.'
              : ' Aqui, o ranking como ficaria se fechasse no fim de 2026-27, guardando uma vaga para o campeão de 2027-28, que ainda vai pesar.'}
            {' '}"Real" soma 2024-25 e 2025-26, já disputadas. A FIFA deve levar o Mundial a 48 clubes, mas ainda não publicou as vagas; até lá vale a regra de 12.{(m.cenarios ?? []).map((V) => ` "Com ${V}" é um cenário: a chance se a UEFA tiver ${V} vagas (a mesma fatia de 12 em 32), com as mesmas regras, inclusive o limite de dois por país.`)}
          </p>
          <div className="rolagem alta">
            <table className="tabela">
              <thead><tr><th className="num">#</th><th className="fixa">Clube</th><th className="num">Real</th><th className="num">Projetado</th><th className="num">Vaga</th>{(m.cenarios ?? []).map((V) => <th key={V} className="num" title={`Chance se a UEFA tiver ${V} vagas`}>Com {V}</th>)}<th className="num" title="Chance de ganhar a Champions 2026-27">Título 26-27</th>{m.com_2027_28 && <><th className="num" title="Chance de jogar a fase de liga da Champions 2027-28">Joga 27-28</th><th className="num" title="Chance de ganhar a Champions 2027-28">Título 27-28</th></>}</tr></thead>
              <tbody>
                {m.clubes.map((c, i) => (
                  <tr key={c.clube}>
                    <td className="num discreto">{i + 1}</td>
                    <td className="fixa"><span className="bandeira">{bandeiraPais(c.pais)}</span> <Escudo src={logoClube(c.clube)} tam={18} /><strong>{curto(c.clube)}</strong>{c.ja ? <span className="discreto"> campeão</span> : null}</td>
                    <td className="num">{c.real}</td>
                    <td className="num"><strong>{decimal(c.pontos, 1)}</strong></td>
                    <CelProb p={c.ja ? 1 : c.vaga} />
                    {(m.cenarios ?? []).map((V) => <CelProb key={V} p={c.ja ? 1 : c[`vaga_${V}`]} />)}
                    <CelProb p={c.campeao} />
                    {m.com_2027_28 && <><CelProb p={c.joga_2027_28} /><CelProb p={c.campeao_2027_28} /></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">
            A pontuação foi refeita aqui a partir dos jogos, pela regra publicada, e fica perto da tabela da FIFA (aqui, Arsenal 105 e
            PSG 99 ao fim de 2025-26; a FIFA mostrava 103 e 97 em abril, antes das semifinais), mas não é a tabela oficial. Clubes de um país no limite de dois ficam de fora mesmo com mais pontos.
          </p>
        </section>
      )}
      {vista === 'evolucao' && (
        <>
          <Evolucao serie={evolucao} chaves={v.map((x) => `pais:${x.pais}`)} campos={[['vaga_extra', 'vaga extra na Champions']]}
            rotulo={(k) => PAISES[k.slice(5)] ?? k.slice(5)} />
          {m && <Evolucao serie={evolucao} chaves={m.clubes.map((c) => c.clube)} campos={[['mundial', 'vaga no Mundial de Clubes']]} rotulo={curto} />}
        </>
      )}
    </>
  );
}

function Ranking() {
  return (
    <section className="cartao">
      <p className="nota">
        Os 100 clubes mais fortes das 11 ligas e das copas da UEFA, num ranking só. Força é o saldo de gols esperado contra o clube médio
        das 11 ligas, em campo neutro; ataque e defesa são os gols esperados marcados e sofridos nesse jogo.
      </p>
      <div className="rolagem">
        <table className="tabela">
          <thead><tr><th className="num">#</th><th className="fixa">Clube</th><th className="num">Força</th><th className="num">Ataque</th><th className="num">Defesa</th></tr></thead>
          <tbody>
            {projecao.ranking.map((t, i) => (
              <tr key={t.clube}>
                <td className="num discreto">{i + 1}</td>
                <td className="fixa"><span className="bandeira">{BANDEIRA[PAIS_DA_LIGA[t.liga]] ?? '🏳️'}</span> <Escudo src={logoClube(t.clube)} tam={18} /><strong>{curto(t.clube)}</strong></td>
                <td className={`num ${t.forca >= 0 ? 'pos' : 'neg'}`}>{sinal(t.forca, 2)}</td>
                <td className="num">{decimal(t.ataque, 2)}</td>
                <td className="num">{decimal(t.defesa, 2)}</td>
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
        É o motor do simulador do Brasileirão 2027, com os números dele. Cada clube tem um ataque e uma defesa; num jogo, os gols esperados
        de cada lado saem do ataque dele contra a defesa do outro (e da média de gols da competição), e o placar é sorteado por Poisson.
        Depois de cada jogo real, de qualquer competição, ataque e defesa andam na direção da surpresa (alfas
        {' '}{decimal(p.alfa.atk, 2)} e {decimal(p.alfa.def, 2)}). Não entram xG nem índices de terceiros.
      </p>
      <p>
        Como é a mesma força em todo lugar, a Champions, a Europa League e a Conference ligam as ligas: quando o Union St.-Gilloise vence
        um clube inglês, a Pro League inteira sobe um pouco em relação à Premier. O replay começa em 2021-22 e inclui as segundas
        divisões das cinco grandes (de onde vêm os promovidos) e as copas nacionais. Clube de liga não simulada parte do coeficiente da
        UEFA dos últimos cinco anos.
      </p>
      <p>
        O que falta de cada liga e das copas da UEFA é simulado {projecao.n.toLocaleString('pt-BR')} vezes, com a força andando dentro de
        cada simulação. Desempate de cada liga pelo regulamento (saldo ou confronto direto); na Escócia, a divisão depois da 33ª
        rodada. As copas nacionais e a cascata de vagas europeias de 2027-28 ainda não estão na tela.
      </p>
      <h2>Backtest</h2>
      <p>
        Cada jogo previsto com a força da véspera; parâmetros escolhidos com 2022-23 e 2023-24, conferência de 2024-25 em diante. Nas 11
        ligas (8.369 jogos da conferência), perda logarítmica de 0,983, igual à do motor do Brasileirão sem ajuste; nas copas da UEFA
        (2.482 jogos), 0,948 contra 0,976, porque os clubes de fora entram com força de partida pelo país e pelo coeficiente; nas copas
        nacionais, 0,943 contra 0,969. O mercado (odds médias do football-data.co.uk) ainda é melhor: 0,966 contra 0,984 nos mesmos
        4.883 jogos de liga.
      </p>
      <p>
        Dados: placares e calendário da ESPN, conferidos jogo a jogo com o football-data.co.uk; coeficiente de clubes da UEFA. Uma
        competição com jogo encerrado sem placar, ou com placar diferente nas duas fontes, tem a publicação travada.
      </p>
    </section>
  );
}
