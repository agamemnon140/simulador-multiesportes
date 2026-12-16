// Corrida da F1 simulada volta a volta. Em cada volta, cada carro roda no seu ritmo (nota de
// corrida do modelo), mais o desgaste do pneu e um ruído de volta. Por cima disso:
//   tráfego       quem chega no carro da frente só passa se tiver ritmo de sobra para aquela
//                 pista (Mônaco pede muito, Monza pouco); senão fica preso atrás
//   pit stop      paradas planejadas, perda de tempo da pista e chance de parada lenta por equipe
//   erro          escapada que custa segundos; às vezes vira batida, que pode chamar safety car
//                 ou bandeira vermelha. Chuva e pista de rua aumentam a chance
//   quebra        falha mecânica sorteada volta a volta, na taxa de quebra da equipe
//   safety car    junta o pelotão e barateia o pit stop; bandeira vermelha junta e troca pneu
// Sem dependências; toda aleatoriedade vem de `rnd`.
import { normal } from '../rng.mjs';

export const PADRAO_VOLTAS = {
  sigmaVolta: 0.35,        // s: ruído de uma volta limpa
  sigmaLargada: 0.5,       // s: embaralhamento da primeira volta
  intervaloGrid: 0.22,     // s por posição de largada
  folgaUltrapassagem: 0.15,// s: largura da curva de chance de ultrapassar
  distanciaPreso: 0.35,    // s: quem não passa fica esse tanto atrás
  erroPorBatida: 4,        // erros (sem abandono) para cada batida
  perdaErro: [1.5, 6],     // s: faixa do tempo perdido num erro
  scPorBatida: 0.3,        // chance de uma batida chamar safety car
  vermelhaPorBatida: 0.05, // chance de uma batida virar bandeira vermelha
  scPorQuebra: 0.08,
  voltasSc: [3, 6],
  tempoSc: 1.4,            // volta de safety car = 1,4× a volta normal
  distanciaSc: 0.8,        // s entre carros na relargada
  fatorPitSc: 0.5,         // pit stop sob safety car custa metade
  paradaLenta: [2, 8],     // s a mais numa parada lenta
  chuvaRuido: 2.5,         // na chuva: ruído ×2,5
  chuvaErro: 3,            // erros e batidas ×3
  ruaErro: 1.5             // pista de rua: erros e batidas ×1,5
};

const unif = (rnd, [a, b]) => a + (b - a) * rnd();

// `carros`: [{ ritmo (s/volta em relação à média, menor é melhor), grid (0 = pole),
//              quebra (chance por corrida), batida (chance por corrida), paradaLenta (chance por parada) }]
// `pista`:  { voltas, tempo (s), perdaPit (s), desgaste (s/volta de pneu), ultrapassar (s de
//             ritmo para a chance de passar ser 50%), paradas, scAleatorio (chance por corrida
//             de safety car sem batida), rua (0–1), chuva (bool) }
// Devolve { ordem (índices, chegada e depois abandonos), chegaram, eventos: { sc, vermelha,
//           batidas, quebras, ultrapassagens } }.
export function simularCorridaVoltas(carros, pista, rnd, q = PADRAO_VOLTAS) {
  const n = carros.length, N = pista.voltas;
  const fErro = (pista.chuva ? q.chuvaErro : 1) * (1 + (q.ruaErro - 1) * (pista.rua ?? 0));
  const sigma = q.sigmaVolta * (pista.chuva ? q.chuvaRuido : 1);
  const total = new Float64Array(n), idadePneu = new Int32Array(n), fora = new Uint8Array(n);
  const plano = carros.map(() => {
    if (!pista.paradas) return [];
    const k = Math.max(1, pista.paradas + (rnd() < 0.25 ? (rnd() < 0.5 ? -1 : 1) : 0));
    return Array.from({ length: k }, (_, j) => Math.round(((j + 1) * N) / (k + 1) + normal(rnd) * 3));
  });
  const proxParada = new Int32Array(n);
  const pBatida = carros.map((c) => (c.batida * fErro) / N);
  const pErro = carros.map((c, i) => pBatida[i] * q.erroPorBatida);
  const pQuebra = carros.map((c) => c.quebra / N);
  const pScAleatorio = (pista.scAleatorio ?? 0) / N;
  const ev = { sc: 0, vermelha: 0, batidas: 0, quebras: 0, ultrapassagens: 0 };
  let sc = 0, vermelha = false, ordemVolta = [];

  carros.forEach((c, i) => { total[i] = c.grid * q.intervaloGrid + q.sigmaLargada * Math.abs(normal(rnd)) * (c.grid > 0 ? 1 : 0.5); });

  for (let v = 1; v <= N; v++) {
    const ordem = [...Array(n).keys()].filter((i) => !fora[i]).sort((a, b) => total[a] - total[b]);
    if (!ordem.length) break;
    const tVolta = new Float64Array(n), pitou = new Uint8Array(n);
    let novoSc = false;
    for (const i of ordem) {
      const c = carros[i];
      let t = pista.tempo + c.ritmo + pista.desgaste * idadePneu[i] + sigma * normal(rnd);
      if (sc > 0) t = pista.tempo * q.tempoSc;
      // pit stop planejado (ou adiantado se o safety car barateia)
      const alvo = plano[i][proxParada[i]];
      const pararAgora = alvo != null && (v >= alvo || (sc > 0 && alvo - v <= 6));
      if (pararAgora && v < N) {
        t += pista.perdaPit * (sc > 0 ? q.fatorPitSc : 1) + (rnd() < c.paradaLenta ? unif(rnd, q.paradaLenta) : 0);
        idadePneu[i] = 0; proxParada[i]++; pitou[i] = 1;
      } else idadePneu[i]++;
      if (sc === 0) {
        const u = rnd();
        if (u < pBatida[i]) {
          fora[i] = 1; ev.batidas++;
          const w = rnd();
          if (w < q.vermelhaPorBatida) vermelha = true;
          else if (w < q.vermelhaPorBatida + q.scPorBatida) novoSc = true;
          continue;
        }
        if (u < pBatida[i] + pErro[i]) t += unif(rnd, q.perdaErro);
      }
      if (rnd() < pQuebra[i]) {
        fora[i] = 1; ev.quebras++;
        if (rnd() < q.scPorQuebra) novoSc = true;
        continue;
      }
      tVolta[i] = t;
    }
    if (sc === 0 && rnd() < pScAleatorio) novoSc = true;

    // tráfego: na ordem do começo da volta, quem alcança o carro da frente só passa com ritmo
    // de sobra para a pista; senão fica preso logo atrás dele
    const vivos = ordem.filter((i) => !fora[i]);
    let frente = -1;
    for (const i of vivos) {
      let novo = total[i] + tVolta[i];
      if (frente >= 0 && sc === 0) {
        const alvo = total[frente]; // já com a volta somada
        if (novo < alvo + q.distanciaPreso) {
          const sobra = tVolta[frente] - tVolta[i];
          const pPassa = 1 / (1 + Math.exp(-(sobra - pista.ultrapassar) / q.folgaUltrapassagem));
          if (novo < alvo && rnd() < pPassa) { if (!pitou[i] && !pitou[frente]) ev.ultrapassagens++; }
          else novo = Math.max(novo, alvo + q.distanciaPreso);
        }
      }
      total[i] = novo;
      if (frente < 0 || total[i] > total[frente]) frente = i;
    }
    ordemVolta = vivos.sort((a, b) => total[a] - total[b]);

    if (vermelha) {
      // bandeira vermelha: ordem mantida, pelotão junto, pneu novo para todos
      ev.vermelha++; vermelha = false;
      const l = total[ordemVolta[0]];
      ordemVolta.forEach((i, k) => { total[i] = l + k * q.distanciaSc; idadePneu[i] = 0; });
      continue;
    }
    if (sc > 0) {
      sc--;
      if (sc === 0) {
        const l = total[ordemVolta[0]];
        ordemVolta.forEach((i, k) => { total[i] = l + k * q.distanciaSc; });
      }
    } else if (novoSc) {
      ev.sc++;
      sc = Math.round(unif(rnd, q.voltasSc));
    }
  }
  const chegam = [...Array(n).keys()].filter((i) => !fora[i]).sort((a, b) => total[a] - total[b]);
  const abandonos = [...Array(n).keys()].filter((i) => fora[i]);
  return { ordem: [...chegam, ...abandonos], chegaram: chegam.length, eventos: ev };
}
