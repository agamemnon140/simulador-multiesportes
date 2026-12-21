// Impacto de cada resultado: para cada jogo acompanhado, a chance de cada time em cada métrica
// (playoffs, título, rebaixamento...) nas simulações em que o jogo deu cada resultado. É a
// "o que este jogo muda" do 538: a mesma simulação da projeção, só separada por resultado.
//
// Uso, dentro do laço de simulações:
//   const imp = criarImpacto(ids, times, ['playoffs', 'bye'], 2);
//   imp.resultado(id, r);          // r: índice do resultado (0 = mandante vence, ...)
//   imp.valor(time, 'playoffs');   // o time alcançou a métrica nesta simulação
//   imp.fechar();                  // fim da simulação
//   imp.resumir({ participantes }) // { [id]: { linhas: [{ time, metrica, hoje, se: [...] }] } }
export function criarImpacto(ids, times, metricas, resultados = 2) {
  const G = ids.length, T = times.length, M = metricas.length, R = resultados, TM = T * M;
  const iJogo = new Map(ids.map((id, k) => [id, k]));
  const iTime = new Map(times.map((t, k) => [t, k]));
  const iMet = new Map(metricas.map((m, k) => [m, k]));
  const cont = new Float64Array(G * R);
  const soma = new Float64Array(G * R * TM);
  const res = new Int8Array(G).fill(-1);
  const buf = new Float64Array(TM);
  const marcados = [];

  return {
    resultado(id, r) {
      const g = iJogo.get(id);
      if (g === undefined) return;
      if (res[g] < 0) marcados.push(g);
      res[g] = r;
    },
    valor(time, metrica, v = 1) {
      const t = iTime.get(time), m = iMet.get(metrica);
      if (t !== undefined && m !== undefined) buf[t * M + m] += v;
    },
    fechar() {
      for (const g of marcados) {
        const gr = g * R + res[g];
        cont[gr]++;
        const base = gr * TM;
        for (let i = 0; i < TM; i++) if (buf[i]) soma[base + i] += buf[i];
        res[g] = -1;
      }
      marcados.length = 0;
      buf.fill(0);
    },
    // participantes: { id: [times do jogo] }, sempre mostrados (com a métrica que mais muda para
    // eles). extras: quantos outros times entram, os de maior variação acima de `minimo`.
    // Um time do jogo só entra se a variação passar de 2 erros de Monte Carlo; um extra, de 3.
    // Resultado com menos de `amostra` simulações fica null (raro demais para medir).
    resumir({ participantes = {}, extras = 2, minimo = 0.03, amostra = 200, casas = 3 } = {}) {
      const r = (x) => +x.toFixed(casas);
      const out = {};
      for (const [id, g] of iJogo) {
        const n = Array.from({ length: R }, (_, k) => cont[g * R + k]);
        const total = n.reduce((a, b) => a + b, 0);
        if (!total) continue;
        const validos = n.map((c) => c >= amostra);
        if (validos.filter(Boolean).length < 2) continue;
        const candidatos = [];
        for (let t = 0; t < T; t++) {
          let melhor = null;
          for (let m = 0; m < M; m++) {
            const se = n.map((c, k) => (validos[k] ? soma[((g * R + k) * TM) + t * M + m] / c : null));
            const hoje = n.reduce((s, c, k) => s + soma[((g * R + k) * TM) + t * M + m], 0) / total;
            let ma = -1, mi = -1;
            se.forEach((x, k) => { if (x === null) return; if (ma < 0 || x > se[ma]) ma = k; if (mi < 0 || x < se[mi]) mi = k; });
            const variacao = se[ma] - se[mi];
            // Erro da diferença entre os dois extremos: ruído de Monte Carlo, não efeito do jogo.
            const erro = Math.sqrt((se[ma] * (1 - se[ma])) / n[ma] + (se[mi] * (1 - se[mi])) / n[mi]);
            if (!melhor || variacao > melhor.variacao) melhor = { time: times[t], metrica: metricas[m], hoje, se, variacao, erro };
          }
          candidatos.push(melhor);
        }
        const doJogo = new Set(participantes[id] ?? []);
        const fixos = candidatos.filter((c) => doJogo.has(c.time) && c.variacao >= 0.005 && c.variacao >= 2 * c.erro);
        const outros = candidatos.filter((c) => !doJogo.has(c.time) && c.variacao >= minimo && c.variacao >= 3 * c.erro)
          .sort((a, b) => b.variacao - a.variacao).slice(0, extras);
        const linhas = [...fixos.sort((a, b) => [...doJogo].indexOf(a.time) - [...doJogo].indexOf(b.time)), ...outros]
          .map((c) => ({ time: c.time, metrica: c.metrica, hoje: r(c.hoje), se: c.se.map((x) => (x === null ? null : r(x))) }));
        if (linhas.length) out[id] = { linhas };
      }
      return out;
    }
  };
}
