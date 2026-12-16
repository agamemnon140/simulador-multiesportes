// Lê data/f1/ em eventos prontos para o motor: um GP por item, em ordem, com a classificação
// (quali), a corrida e a sprint já convertidas em diferença de TEMPO, em % da volta.
// Funciona no Node e no navegador (recebe o texto dos CSVs).
import { lerCsv } from '../csv.mjs';

const LIMITE_GAP = 4; // % — acima disso é volta sem tempo representativo
const mediana = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

// Situação da Jolpica → tipo de chegada. A partir de 2024 a Jolpica resume a situação
// ("Retired"); antes trazia o motivo ("Engine", "Collision"...).
// "Retired" (sem motivo) vira 'abandono': metade conta como quebra, metade como batida.
const MECANICO = /engine|gearbox|hydraulic|brake|electr|power|suspension|transmission|clutch|turbo|oil|water|fuel|exhaust|wheel|tyre|puncture|overheat|mechanical|driveshaft|battery|ers|mgu|differential|steering|cooling|radiator|pneumatic|vibration|throttle|spark|halfshaft|axle|technical|damage|undertray|seat|launch|out of fuel/i;
const ACIDENTE = /accident|collision|spun|crash|debris|contact/i;
export function tipoChegada(sit, posTexto) {
  if (/^\d+$/.test(posTexto) || sit === 'Finished' || /^\+\d+ Laps?$/.test(sit) || sit === 'Lapped') return 'chegou';
  if (posTexto === 'D' || /disqualif|excluded/i.test(sit)) return 'desclassificado';
  if (posTexto === 'W' || posTexto === 'F' || /did not|withdr|not classified|107|injur|illness/i.test(sit)) return 'nao_largou';
  if (ACIDENTE.test(sit)) return 'acidente';
  if (MECANICO.test(sit)) return 'mecanico';
  return 'abandono';
}

// Diferença de cada piloto para o mais rápido da quali, em % da volta. Quem caiu no Q1 ou no
// Q2 tem o tempo levado à escala do Q3 pela melhora mediana de quem fez as duas sessões.
export function gapsQuali(linhas) {
  const ses = ['q1_ms', 'q2_ms', 'q3_ms'];
  const fator = [1, 1, 1];
  for (let s = 1; s < 3; s++) {
    const r = linhas.filter((l) => l[ses[s]] && l[ses[s - 1]]).map((l) => l[ses[s]] / l[ses[s - 1]]);
    fator[s] = r.length >= 3 ? mediana(r) : 1;
  }
  const tempos = linhas.map((l) => {
    for (let s = 2; s >= 0; s--) {
      if (!l[ses[s]]) continue;
      let t = l[ses[s]];
      for (let k = s + 1; k < 3; k++) t *= fator[k];
      return t;
    }
    return null;
  });
  const pole = Math.min(...tempos.filter((t) => t));
  return linhas.map((l, i) => ({
    piloto: l.piloto, equipe: l.equipe, posicao: +l.posicao,
    gap: tempos[i] && pole ? Math.min(LIMITE_GAP, (tempos[i] / pole - 1) * 100) : null,
    tempo: tempos[i]
  }));
}

// Diferença na chegada em % do tempo do vencedor (é a mesma escala da % da volta). Volta
// a menos vira (voltas atrás + 0,5) / voltas.
export function gapsCorrida(linhas) {
  const venc = linhas.find((l) => +l.posicao === 1);
  const tVenc = venc && venc.tempo_ms ? +venc.tempo_ms : null;
  const vVenc = venc ? +venc.voltas : 0;
  return linhas.map((l) => {
    const tipo = tipoChegada(l.situacao, l.pos_texto);
    let gap = null;
    if (tipo === 'chegou' && tVenc) {
      if (vVenc && +l.voltas < vVenc) gap = ((vVenc - +l.voltas + 0.5) / vVenc) * 100;
      else if (l.tempo_ms) gap = (+l.tempo_ms / tVenc - 1) * 100;
      if (gap != null) gap = Math.min(LIMITE_GAP, gap);
    }
    return {
      piloto: l.piloto, equipe: l.equipe, grid: +l.grid || null, posicao: +l.posicao, tipo, gap,
      voltas: +l.voltas, pontos: +l.pontos, volta_rapida: l.volta_rapida_ms ? +l.volta_rapida_ms : null,
      tempo: l.tempo_ms ? +l.tempo_ms : null
    };
  });
}

// `perturbacoes` (opcional): texto de data/f1/perturbacoes.csv (OpenF1, 2023+). Onde houver,
// o peso da sessão sai do que aconteceu de fato; antes disso, dos tempos.
export function prepararEventos({ corridas, resultados, quali, perturbacoes = '' }) {
  const cs = lerCsv(corridas);
  const porCorrida = (linhas) => {
    const m = new Map();
    for (const l of linhas) (m.get(l.corrida) ?? m.set(l.corrida, []).get(l.corrida)).push(l);
    return m;
  };
  const res = lerCsv(resultados);
  const rC = porCorrida(res.filter((r) => r.sessao === 'corrida'));
  const rS = porCorrida(res.filter((r) => r.sessao === 'sprint'));
  const qs = porCorrida(lerCsv(quali));
  const eventos = cs.map((c) => ({
    id: c.id, temporada: +c.temporada, rodada: +c.rodada, nome: c.nome, circuito: c.circuito,
    data: c.data, sprint: c.sprint === '1',
    quali: qs.has(c.id) ? gapsQuali(qs.get(c.id)) : null,
    corrida: rC.has(c.id) ? gapsCorrida(rC.get(c.id)) : null,
    sprint_res: rS.has(c.id) ? gapsCorrida(rS.get(c.id)) : null,
    nomes: Object.fromEntries((rC.get(c.id) ?? []).map((r) => [r.piloto, { nome: r.nome, codigo: r.codigo, equipe_nome: r.equipe_nome }]))
  })).sort((a, b) => (a.id < b.id ? -1 : 1));
  marcarPerturbacoes(eventos);
  if (perturbacoes) aplicarPerturbacoes(eventos, lerCsv(perturbacoes));
  return eventos;
}

// Peso de cada sessão: corridas com chuva, safety car ou bandeira vermelha ficam mais lentas
// em relação à volta mais rápida; quali com chuva fica mais lenta em relação à pole típica do
// circuito. Sem dado de clima na fonte, a perturbação é lida dos próprios tempos.
export function marcarPerturbacoes(eventos) {
  const razaoCorrida = (ev) => {
    const v = ev.corrida?.find((r) => r.posicao === 1);
    const vr = Math.min(...(ev.corrida ?? []).map((r) => r.volta_rapida).filter(Boolean));
    return v?.tempo && v.voltas && Number.isFinite(vr) ? v.tempo / v.voltas / vr : null;
  };
  const pole = (ev) => {
    const t = (ev.quali ?? []).map((q) => q.tempo).filter(Boolean);
    return t.length ? Math.min(...t) : null;
  };
  const porCirc = {};
  for (const ev of eventos) {
    const c = (porCirc[ev.circuito] ??= { corrida: [], pole: [] });
    const rc = razaoCorrida(ev); if (rc) c.corrida.push(rc);
    const p = pole(ev); if (p) c.pole.push({ t: ev.temporada, p });
  }
  // fator de temporada das poles (mudança de regulamento muda o tempo de volta de todos)
  const razoesTemp = {};
  for (const ev of eventos) {
    const p = pole(ev); if (!p) continue;
    const base = mediana(porCirc[ev.circuito].pole.map((x) => x.p));
    (razoesTemp[ev.temporada] ??= []).push(p / base);
  }
  const fatorTemp = Object.fromEntries(Object.entries(razoesTemp).map(([t, r]) => [t, mediana(r)]));
  for (const ev of eventos) {
    const c = porCirc[ev.circuito];
    const rc = razaoCorrida(ev);
    ev.perturbacao_corrida = rc && c.corrida.length >= 2 ? rc / mediana(c.corrida) - 1 : 0;
    const p = pole(ev);
    ev.perturbacao_quali = p && c.pole.length >= 2 ? p / mediana(c.pole.map((x) => x.p)) / fatorTemp[ev.temporada] - 1 : 0;
    ev.peso_corrida = pesoPorPerturbacao(ev.perturbacao_corrida, 0.012, 0.06);
    ev.peso_quali = pesoPorPerturbacao(ev.perturbacao_quali, 0.02, 0.06);
  }
}

function pesoPorPerturbacao(x, de, ate, minimo = 0.3) {
  if (x <= de) return 1;
  if (x >= ate) return minimo;
  return 1 - ((x - de) / (ate - de)) * (1 - minimo);
}

export function aplicarPerturbacoes(eventos, linhas) {
  const por = {};
  for (const l of linhas) por[`${l.corrida}|${l.sessao}`] = {
    sc: +l.safety_car || 0, vsc: +l.vsc || 0, vermelha: +l.bandeira_vermelha || 0, chuva: l.chuva === '' ? 0 : +l.chuva
  };
  for (const ev of eventos) {
    const c = por[`${ev.id}|corrida`], q = por[`${ev.id}|quali`];
    if (c) {
      ev.fatos_corrida = c;
      ev.caotica = c.sc > 0 || c.vermelha > 0 || c.chuva >= 0.1;
      ev.peso_corrida = Math.max(0.3, 1 - 0.2 * c.sc - 0.07 * c.vsc - 0.4 * c.vermelha - 0.6 * c.chuva);
    }
    if (q) {
      ev.fatos_quali = q;
      ev.peso_quali = Math.max(0.3, 1 - 0.7 * Math.min(1, q.chuva * 2) - 0.1 * q.vermelha);
    }
  }
}
