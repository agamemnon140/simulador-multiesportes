import { linhagem } from './modelo.mjs';

// Parâmetros de cada pista para a simulação volta a volta, medidos nos dados:
//   voltas, tempo (volta limpa mediana, s), perdaPit (tempo mediano no pit lane, s),
//   desgaste (s por volta de pneu), paradas (mediana por piloto), ultrapassagens observadas
//   por corrida (para calibrar a dificuldade), safety car e chuva por corrida.
// Pista sem voltas na base (Portimão, Istanbul) usa a pole × 1,07 e as médias das outras.
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// Medições de UMA corrida a partir das suas voltas e paradas.
export function medirCorrida(voltas, paradas) {
  const pit = new Set(paradas.map((p) => `${p.piloto}|${p.volta}`));
  const porVolta = {};
  for (const x of voltas) (porVolta[x.volta] ??= {})[x.piloto] = x;
  const medVolta = Object.fromEntries(Object.entries(porVolta).map(([k, o]) => [k, med(Object.values(o).map((x) => x.t))]));
  const medCorrida = med(Object.values(medVolta));
  const limpaVolta = (v) => medVolta[v] < medCorrida * 1.04;
  // desgaste: inclinação do tempo dentro de cada stint, em voltas limpas
  const porPiloto = {};
  for (const x of voltas) (porPiloto[x.piloto] ??= []).push(x);
  const incl = [];
  for (const [p, xs] of Object.entries(porPiloto)) {
    xs.sort((a, b) => a.volta - b.volta);
    let stint = [], idade = 0;
    const fechar = () => {
      if (stint.length >= 8) {
        const mx = media(stint.map((s) => s.i)), my = media(stint.map((s) => s.t));
        incl.push(stint.reduce((s, x) => s + (x.i - mx) * (x.t - my), 0) / stint.reduce((s, x) => s + (x.i - mx) ** 2, 0));
      }
      stint = [];
    };
    for (const x of xs) {
      idade++;
      if (pit.has(`${p}|${x.volta}`)) { fechar(); idade = 0; continue; }
      if (x.volta > 1 && limpaVolta(x.volta) && !pit.has(`${p}|${x.volta - 1}`) && x.t < medCorrida * 1.07) stint.push({ i: idade, t: x.t });
    }
    fechar();
  }
  // ultrapassagens na pista: pares que trocam de posição entre duas voltas limpas, sem pit
  let ultrapassagens = 0;
  const L = Math.max(...voltas.map((x) => x.volta));
  for (let v = 3; v <= L; v++) {
    const A = porVolta[v - 1], B = porVolta[v];
    if (!A || !B || !limpaVolta(v) || !limpaVolta(v - 1)) continue;
    const ps = Object.keys(B).filter((p) => A[p] && !pit.has(`${p}|${v}`) && !pit.has(`${p}|${v - 1}`));
    for (const i of ps) for (const j of ps) if (A[i].pos > A[j].pos && B[i].pos < B[j].pos) ultrapassagens++;
  }
  const limpas = Object.entries(medVolta).filter(([v, t]) => +v > 1 && t < medCorrida * 1.04).map(([, t]) => t);
  return { tempo: med(limpas), desgaste: med(incl), ultrapassagens, voltas: L };
}

// Chance de parada lenta (2,5 s acima da mediana da pista) de cada equipe, pelas paradas dos
// dois anos anteriores à temporada pedida, encolhida para a média.
export function paradaLentaPorEquipe(paradas, resultados) {
  const equipeDe = Object.fromEntries(resultados.map((r) => [`${r.corrida}|${r.piloto}`, linhagem(r.equipe)]));
  const porCorrida = {};
  for (const p of paradas) (porCorrida[p.corrida] ??= []).push(+p.duracao_ms / 1000);
  const mediana = Object.fromEntries(Object.entries(porCorrida).map(([k, a]) => [k, med(a.filter((x) => x > 10 && x < 60))]));
  return (temporada) => {
    const cont = {};
    let lentas = 0, total = 0;
    for (const p of paradas) {
      const t = +p.corrida.slice(0, 4);
      if (t < temporada - 2 || t >= temporada) continue;
      const d = +p.duracao_ms / 1000;
      if (!(d > 10 && d < 60)) continue;
      const lenta = d > mediana[p.corrida] + 2.5 ? 1 : 0;
      const e = equipeDe[`${p.corrida}|${p.piloto}`] ?? '';
      (cont[e] ??= [0, 0])[0] += lenta; cont[e][1]++;
      lentas += lenta; total++;
    }
    return { _liga: total ? lentas / total : 0.05, ...Object.fromEntries(Object.entries(cont).map(([e, [l, n]]) => [e, (l + 20 * (lentas / total)) / (n + 20)])) };
  };
}

// Costume de paradas de UMA pista: de cada corrida limpa (sem safety car, VSC, bandeira
// vermelha nem chuva, quando se sabe), quantas paradas fez cada piloto que terminou e em que
// fração da prova parou. Paradas na volta 1–2 ou com mais de 60 s são reparo, não estratégia.
// `corridas` = [{ voltas, chegaram: [piloto], paradas: [{ piloto, volta, duracao_ms }] }].
// Devolve { contagem: { k: pilotos }, janelas: { k: [[frações da 1ª], [da 2ª], ...] } }.
export function medirParadas(corridas) {
  const contagem = {}, janelas = {};
  for (const c of corridas) {
    const porPiloto = {};
    for (const p of c.paradas) {
      if (p.volta <= 2 || p.duracao_ms > 60000) continue;
      (porPiloto[p.piloto] ??= []).push(p.volta);
    }
    for (const pil of c.chegaram) {
      const vs = (porPiloto[pil] ?? []).sort((a, b) => a - b);
      const k = vs.length;
      if (k < 1 || k > 4) continue; // 0 parada só com chuva/vermelha; 5+ é corrida atípica
      contagem[k] = (contagem[k] ?? 0) + 1;
      const j = (janelas[k] ??= Array.from({ length: k }, () => []));
      vs.forEach((v, i) => j[i].push(v / c.voltas));
    }
  }
  return { contagem, janelas };
}

// Estratégias de uma pista em texto ("k:chance:fração1/fração2|..."), encolhendo a contagem da
// pista para a da liga com `kEncolhe` pilotos fictícios. Janela sem dado usa paradas iguais.
export function estrategiasDe(m, liga, kEncolhe = 15) {
  const total = Object.values(m.contagem).reduce((s, x) => s + x, 0);
  const totalLiga = Object.values(liga.contagem).reduce((s, x) => s + x, 0);
  const ks = [1, 2, 3];
  const ch = ks.map((k) => ((m.contagem[k] ?? 0) + kEncolhe * ((liga.contagem[k] ?? 0) / totalLiga)) / (total + kEncolhe));
  const soma = ch.reduce((s, x) => s + x, 0);
  return ks.map((k, i) => {
    const js = Array.from({ length: k }, (_, j) => {
      const xs = m.janelas[k]?.[j] ?? [];
      return xs.length >= 3 ? med(xs) : (j + 1) / (k + 1);
    });
    return `${k}:${(ch[i] / soma).toFixed(3)}:${js.map((x) => x.toFixed(2)).join('/')}`;
  }).join('|');
}

