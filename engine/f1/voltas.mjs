// Corrida da F1 simulada volta a volta. Em cada volta, cada carro roda no seu ritmo (nota de
// corrida do modelo), mais o pneu (composto e idade) e um ruído de volta. Por cima disso:
//   tráfego       quem chega no carro da frente só passa se tiver ritmo de sobra para aquela
//                 pista (Mônaco pede muito, Monza pouco); senão fica preso atrás
//   pneus         macio, médio e duro com ritmo e desgaste medidos em cada pista; na chuva, um
//                 pneu de chuva genérico
//   estratégia    cada carro sorteia a sequência de compostos e as voltas de parada no costume
//                 da pista (o que os pilotos fizeram nas corridas limpas), com parada lenta por equipe
//   reação        sob safety car ou VSC quem está perto da janela antecipa a parada (custa menos)
//                 e refaz o plano; sob safety car quem já parou pode trocar pneu; a bandeira
//                 vermelha vale como uma parada
//   erro          escapada que custa segundos; às vezes vira batida, que pode chamar safety car,
//                 VSC ou bandeira vermelha. Chuva e pista de rua aumentam a chance
//   quebra        falha mecânica sorteada volta a volta, na taxa de quebra da equipe
//   safety car    todos atrás do carro de segurança: o pelotão compacta na 1ª e 2ª volta e
//                 relarga junto; o pit custa metade
//   VSC           todos andam num tempo de volta mínimo: as diferenças ficam como estavam e o
//                 pit custa menos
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
  vermelhaPorBatida: 0.05, // o que uma batida chama: bandeira vermelha,
  scPorBatida: 0.3,        //   safety car
  vscPorBatida: 0.12,      //   ou VSC
  scPorQuebra: 0.06,       // o que um carro quebrado na pista chama
  vscPorQuebra: 0.15,
  voltasSc: [3, 6],
  voltasVsc: [1, 3],
  tempoSc: 1.4,            // volta de safety car = 1,4× a volta normal
  tempoVsc: 1.35,          // volta de VSC = 1,35× (o delta mínimo)
  compactaSc: [0.35, 0],   // fração da diferença que sobra após a 1ª e a 2ª volta de safety car
  distanciaSc: 0.8,        // s entre carros na fila do safety car
  fatorPitSc: 0.5,         // pit stop sob safety car custa metade
  fatorPitVsc: 0.6,        // sob VSC, 60%
  paradaLenta: [2, 8],     // s a mais numa parada lenta
  chuvaRuido: 2.5,         // na chuva: ruído ×2,5
  chuvaErro: 3,            // erros e batidas ×3
  ruaErro: 1.5,            // pista de rua: erros e batidas ×1,5
  janelaSc: 0.3,           // antecipa a parada sob SC/VSC se faltar até 30% do stint
  idadeMinSc: 0.5,         // e se o pneu já tiver feito metade de um stint
  extraSc: 0.5,            // chance de quem não tem parada pela frente trocar pneu sob SC
  sigmaJanela: 4           // voltas: espalhamento da parada em torno do costume (medido nas
                           // corridas limpas: desvio robusto 3, desvio padrão 5,6)
};

export const COMPOSTOS = { S: 'macio', M: 'médio', H: 'duro', X: 'pneu' };

// Estratégias da pista em texto ("compostos:chance:fração1/fração2|...", como em
// pistas_voltas.csv, p. ex. "MH:0.41:0.43|MHH:0.2:0.3/0.65") ou já lidas. Devolve
// [{ compostos: 'MH', paradas, chance, janelas: [fração da prova de cada parada] }]. O formato
// antigo, só com o número de paradas no lugar dos compostos, vira pneu genérico ('X').
export function lerEstrategias(e) {
  if (!e) return null;
  if (Array.isArray(e)) return e;
  return e.split('|').map((x) => {
    const [k, c, j] = x.split(':');
    const compostos = /^\d+$/.test(k) ? 'X'.repeat(+k + 1) : k;
    return { compostos, paradas: compostos.length - 1, chance: +c, janelas: j ? j.split('/').map(Number) : [] };
  });
}

// Pneus da pista em texto ("S:-0.6:0.11|M:0:0.07|H:0.35:0.05": composto, ritmo em s/volta em
// relação ao médio novo, desgaste em s por volta de idade) ou já lidos.
export function lerCompostos(e) {
  if (!e) return null;
  if (typeof e === 'object') return e;
  return Object.fromEntries(e.split('|').map((x) => { const [k, r, d] = x.split(':'); return [k, { ritmo: +r, desgaste: +d }]; }));
}

const unif = (rnd, [a, b]) => a + (b - a) * rnd();

// `carros`: [{ ritmo (s/volta em relação à média, menor é melhor), grid (0 = pole),
//              quebra (chance por corrida), batida (chance por corrida), paradaLenta (chance por parada) }]
// `pista`:  { voltas, tempo (s), perdaPit (s), desgaste (s/volta de pneu, sem compostos),
//             compostos, ultrapassar (s de ritmo para a chance de passar ser 50%), paradas,
//             estrategias, scAleatorio e vscAleatorio (chance por corrida sem batida), rua (0–1),
//             chuva (bool) }
// `reg` (opcional) recebe a corrida: { plano, grid, voltas: [{ v, ordem, dif, pneus, bandeira,
//             lances }] }.
// Devolve { ordem (índices, chegada e depois abandonos), chegaram, eventos: { sc, vsc, vermelha,
//           batidas, quebras, ultrapassagens } }.
export function simularCorridaVoltas(carros, pista, rnd, q = PADRAO_VOLTAS, reg = null) {
  const n = carros.length, N = pista.voltas;
  const fErro = (pista.chuva ? q.chuvaErro : 1) * (1 + (q.ruaErro - 1) * (pista.rua ?? 0));
  const sigma = q.sigmaVolta * (pista.chuva ? q.chuvaRuido : 1);
  const total = new Float64Array(n), idadePneu = new Int32Array(n), fora = new Uint8Array(n);
  // pneus: na chuva e sem medição, um pneu genérico com o desgaste da pista
  const comp = !pista.chuva && lerCompostos(pista.compostos);
  const pneu = (c) => (comp && comp[c]) || { ritmo: 0, desgaste: pista.desgaste };
  const estrategias = pista.paradas ? lerEstrategias(pista.estrategias) : null;
  const espalhar = (de, k) => Array.from({ length: k }, (_, j) => Math.round(de + ((j + 1) * (N - de)) / (k + 1)));

  // plano de cada carro: voltas de parada e compostos de cada stint
  const plano = carros.map(() => {
    if (!pista.paradas) return { paradas: [], pneus: ['M'] };
    if (estrategias) {
      let u = rnd(), e = estrategias[estrategias.length - 1];
      for (const x of estrategias) { if (u < x.chance) { e = x; break; } u -= x.chance; }
      let ant = 2;
      const js = e.janelas.length === e.paradas ? e.janelas : espalhar(0, e.paradas).map((v) => v / N);
      return {
        paradas: js.map((f) => (ant = Math.min(N - 2, Math.max(ant + 3, Math.round(f * N + normal(rnd) * q.sigmaJanela))))),
        pneus: [...e.compostos]
      };
    }
    const k = Math.max(1, pista.paradas + (rnd() < 0.25 ? (rnd() < 0.5 ? -1 : 1) : 0));
    return { paradas: Array.from({ length: k }, (_, j) => Math.round(((j + 1) * N) / (k + 1) + normal(rnd) * 3)), pneus: Array(k + 1).fill('X') };
  });
  if (pista.chuva) plano.forEach((p) => { p.pneus = p.pneus.map(() => 'X'); });
  if (reg) { reg.plano = plano.map((p) => ({ paradas: p.paradas.length, pneus: p.pneus.join('') })); reg.voltas = []; }
  const proxParada = new Int32Array(n);
  const pBatida = carros.map((c) => (c.batida * fErro) / N);
  const pErro = carros.map((c, i) => pBatida[i] * q.erroPorBatida);
  const pQuebra = carros.map((c) => c.quebra / N);
  const pScAleatorio = (pista.scAleatorio ?? 0) / N, pVscAleatorio = (pista.vscAleatorio ?? 0) / N;
  const ev = { sc: 0, vsc: 0, vermelha: 0, batidas: 0, quebras: 0, ultrapassagens: 0 };
  // neutralização em curso: { tipo: 'sc' | 'vsc', resta (voltas), feitas }
  let neutro = null, vermelha = false, ordemVolta = [];

  carros.forEach((c, i) => { total[i] = c.grid * q.intervaloGrid + q.sigmaLargada * Math.abs(normal(rnd)) * (c.grid > 0 ? 1 : 0.5); });
  if (reg) reg.grid = [...Array(n).keys()].sort((a, b) => carros[a].grid - carros[b].grid);
  let lances = [];
  const L = (x) => { if (reg) lances.push(x); };
  const registrar = (v, bandeira) => {
    if (!reg) return;
    const o = ordemVolta, l = total[o[0]];
    reg.voltas.push({ v, ordem: [...o], dif: o.map((i) => +(total[i] - l).toFixed(1)), pneus: o.map((i) => plano[i].pneus[proxParada[i]] ?? plano[i].pneus.at(-1)), bandeira, lances });
  };
  // incidente na pista: o que ele chama (sorteado com as chances dadas)
  const chamar = (w, vermelhaP, scP, vscP) => (w < vermelhaP ? 'vermelha' : w < vermelhaP + scP ? 'sc' : w < vermelhaP + scP + vscP ? 'vsc' : null);

  for (let v = 1; v <= N; v++) {
    const ordem = [...Array(n).keys()].filter((i) => !fora[i]).sort((a, b) => total[a] - total[b]);
    if (!ordem.length) break;
    const tVolta = new Float64Array(n), pitou = new Uint8Array(n);
    let chamado = null; // 'sc' | 'vsc' pedido nesta volta
    const pedir = (x) => { if (x === 'vermelha') vermelha = true; else if (x === 'sc' || (x === 'vsc' && chamado !== 'sc')) chamado = x; };
    if (reg) lances = [];
    for (const i of ordem) {
      const c = carros[i], p = plano[i];
      const atual = p.pneus[proxParada[i]] ?? p.pneus.at(-1);
      const pn = pneu(atual);
      let t = pista.tempo + c.ritmo + pn.ritmo + pn.desgaste * idadePneu[i] + sigma * normal(rnd);
      if (neutro) t = pista.tempo * (neutro.tipo === 'sc' ? q.tempoSc : q.tempoVsc);
      // pit stop do plano; sob safety car ou VSC antecipa quem está perto da janela e refaz o
      // plano, e sob safety car quem não tem parada pela frente pode trocar pneu
      const alvo = p.paradas[proxParada[i]];
      const stint = N / (p.paradas.length + 1);
      let pararAgora = alvo != null && v >= alvo, motivo = 'plano';
      if (!pararAgora && neutro && v < N - 3) {
        if (alvo != null && alvo - v <= Math.max(3, Math.round(q.janelaSc * stint)) && idadePneu[i] >= q.idadeMinSc * stint) { pararAgora = true; motivo = neutro.tipo; }
        else if (alvo == null && neutro.tipo === 'sc' && pista.paradas && idadePneu[i] > stint * 0.5 && N - v >= 8 && rnd() < q.extraSc) { pararAgora = true; motivo = 'extra'; }
      }
      if (pararAgora && v < N) {
        const lenta = rnd() < c.paradaLenta ? unif(rnd, q.paradaLenta) : 0;
        const fator = !neutro ? 1 : neutro.tipo === 'sc' ? q.fatorPitSc : q.fatorPitVsc;
        const perda = pista.perdaPit * fator + lenta;
        t += perda;
        if (motivo === 'extra') {
          // parada a mais: pneu mais macio para o fim da prova
          p.paradas.push(v);
          p.pneus.push(pista.chuva || !comp ? 'X' : N - v <= 0.3 * N ? 'S' : 'M');
        } else if (motivo !== 'plano') {
          const resto = p.paradas.length - proxParada[i] - 1;
          p.paradas.splice(proxParada[i], p.paradas.length, v, ...espalhar(v, resto));
        }
        L({ t: 'parada', i, s: +perda.toFixed(1), lenta: lenta > 0, motivo, pneu: idadePneu[i], de: atual, para: p.pneus[proxParada[i] + 1] ?? atual });
        idadePneu[i] = 0; proxParada[i]++; pitou[i] = 1;
      } else idadePneu[i]++;
      if (!neutro) {
        const u = rnd();
        if (u < pBatida[i]) {
          fora[i] = 1; ev.batidas++;
          const chama = chamar(rnd(), q.vermelhaPorBatida, q.scPorBatida, q.vscPorBatida);
          pedir(chama);
          L({ t: 'batida', i, chama });
          continue;
        }
        if (u < pBatida[i] + pErro[i]) { const e = unif(rnd, q.perdaErro); t += e; L({ t: 'erro', i, s: +e.toFixed(1) }); }
      }
      if (rnd() < pQuebra[i]) {
        fora[i] = 1; ev.quebras++;
        const chama = neutro ? null : chamar(rnd(), 0, q.scPorQuebra, q.vscPorQuebra);
        pedir(chama);
        L({ t: 'quebra', i, chama });
        continue;
      }
      tVolta[i] = t;
    }
    if (!neutro && !chamado) {
      const u = rnd();
      if (u < pScAleatorio) { chamado = 'sc'; L({ t: 'detrito', chama: 'sc' }); }
      else if (u < pScAleatorio + pVscAleatorio) { chamado = 'vsc'; L({ t: 'detrito', chama: 'vsc' }); }
    }

    // tráfego: na ordem do começo da volta, quem alcança o carro da frente só passa com ritmo
    // de sobra para a pista; senão fica preso logo atrás dele. Sob SC e VSC ninguém passa.
    const vivos = ordem.filter((i) => !fora[i]);
    let frente = -1;
    for (const i of vivos) {
      let novo = total[i] + tVolta[i];
      if (frente >= 0) {
        const alvo = total[frente]; // já com a volta somada
        if (neutro) { if (!pitou[i] && !pitou[frente]) novo = Math.max(novo, alvo + 0.2); }
        else if (novo < alvo + q.distanciaPreso) {
          const sobra = tVolta[frente] - tVolta[i];
          const pPassa = 1 / (1 + Math.exp(-(sobra - pista.ultrapassar) / q.folgaUltrapassagem));
          if (novo < alvo && rnd() < pPassa) { if (!pitou[i] && !pitou[frente]) { ev.ultrapassagens++; L({ t: 'passa', i, j: frente }); } }
          else novo = Math.max(novo, alvo + q.distanciaPreso);
        }
      }
      total[i] = novo;
      if (frente < 0 || total[i] > total[frente]) frente = i;
    }
    ordemVolta = vivos.sort((a, b) => total[a] - total[b]);

    if (vermelha) {
      // bandeira vermelha: ordem mantida, pelotão junto, pneu novo para todos
      // e a troca de pneu parada vale como a próxima parada do plano
      ev.vermelha++; vermelha = false; neutro = null;
      const l = total[ordemVolta[0]];
      ordemVolta.forEach((i, k) => {
        total[i] = l + k * q.distanciaSc; idadePneu[i] = 0;
        const p = plano[i], resto = p.paradas.length - proxParada[i];
        if (resto > 0 && v < N - 3) { p.paradas.splice(proxParada[i], p.paradas.length, v, ...espalhar(v, resto - 1)); proxParada[i]++; }
      });
      L({ t: 'vermelha' });
      registrar(v, 'vermelha');
      continue;
    }
    const bandeira = neutro?.tipo ?? null;
    if (neutro) {
      neutro.feitas++;
      if (neutro.tipo === 'sc') {
        // o pelotão alcança o carro de segurança: na 1ª volta sobra parte da diferença, na 2ª
        // a fila está formada
        const sobra = q.compactaSc[Math.min(neutro.feitas, q.compactaSc.length) - 1];
        for (let k = 1; k < ordemVolta.length; k++) {
          const a = ordemVolta[k - 1], b = ordemVolta[k];
          const gap = total[b] - total[a];
          if (gap > q.distanciaSc) total[b] = total[a] + q.distanciaSc + (gap - q.distanciaSc) * sobra;
          else total[b] = total[a] + Math.max(0.2, gap);
        }
      }
      if (--neutro.resta === 0) { L({ t: neutro.tipo === 'sc' ? 'relargada' : 'fimVsc' }); neutro = null; }
    } else if (chamado) {
      ev[chamado]++;
      neutro = { tipo: chamado, resta: Math.round(unif(rnd, chamado === 'sc' ? q.voltasSc : q.voltasVsc)), feitas: 0 };
      L({ t: chamado, voltas: neutro.resta });
    }
    registrar(v, bandeira);
  }
  const chegam = [...Array(n).keys()].filter((i) => !fora[i]).sort((a, b) => total[a] - total[b]);
  const abandonos = [...Array(n).keys()].filter((i) => fora[i]);
  return { ordem: [...chegam, ...abandonos], chegaram: chegam.length, eventos: ev };
}
