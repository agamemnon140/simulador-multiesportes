// O quanto cada prêmio antecedente "acerta" o Oscar, por categoria, nos anos dados. É a tabela que
// responde "qual prêmio mais se parece com o Oscar?", e o histórico de quem ganhou o quê.
import { CATEGORIAS, alvoDe } from './dados.mjs';
import { PRECURSORES, CRITICOS } from './modelo.mjs';

// Críticos e festivais que antecipam cada categoria (só o vencedor é conhecido).
export function extrasDe(cat) {
  const l = CRITICOS.map((g) => [g, cat.startsWith('roteiro') && g !== 'nbr' ? 'roteiro' : cat]);
  if (cat === 'filme') l.push(['festival', 'filme'], ['tiff', 'filme']);
  if (cat === 'ator' || cat === 'atriz') l.push(['festival', cat]);
  return l;
}

export function correlacoes(base, anos, { extras = false, categorias = CATEGORIAS } = {}) {
  const out = {};
  for (const cat of categorias) {
    out[cat] = (extras ? extrasDe(cat) : PRECURSORES[cat]).map(([p, cf]) => {
      let n = 0, venc = 0, vencOscar = 0, vencIndicado = 0, ind = 0, indIndicado = 0, oscarTinha = 0, oscarTinhaInd = 0;
      for (const a of anos) {
        const osc = base[alvoDe(cat)]?.[cat]?.[a];
        const pr = base[p]?.[cf]?.[a];
        if (!osc?.size || !pr?.size) continue;
        n++;
        for (const [k, r] of pr) {
          ind++;
          if (osc.has(k)) indIndicado++;
          if (!r.venceu) continue;
          venc++;
          if (osc.has(k)) vencIndicado++;
          if (osc.get(k)?.venceu) vencOscar++;
        }
        for (const [k, r] of osc) {
          if (!r.venceu) continue;
          if (pr.get(k)?.venceu) oscarTinha++;
          if (pr.has(k)) oscarTinhaInd++;
        }
      }
      const t = (a, b) => (b ? +(a / b).toFixed(4) : null);
      return {
        premio: p,
        anos: n,
        vencedor_leva: t(vencOscar, venc), // o vencedor do prêmio ganhou o Oscar
        vencedor_indicado: t(vencIndicado, venc), // o vencedor do prêmio foi indicado ao Oscar
        indicado_indicado: t(indIndicado, ind), // indicado ao prêmio também indicado ao Oscar
        oscar_tinha: t(oscarTinha, n), // o vencedor do Oscar tinha ganhado o prêmio
        oscar_tinha_ind: t(oscarTinhaInd, n) // ... ou ao menos sido indicado
      };
    });
  }
  return out;
}

// Para cada categoria e ano: o vencedor do Oscar e o que ele levou (ou só concorreu) antes.
export function historico(base, anos, categorias = CATEGORIAS) {
  const out = {};
  for (const cat of categorias) {
    out[cat] = [];
    for (const a of [...anos].reverse()) {
      const osc = base[alvoDe(cat)]?.[cat]?.[a];
      if (!osc) continue;
      const [k, r] = [...osc].find(([, x]) => x.venceu) ?? [];
      if (!k) continue;
      const premios = {};
      for (const [p, cf] of PRECURSORES[cat]) {
        const pr = base[p]?.[cf]?.[a];
        if (!pr?.size) continue;
        premios[p] = pr.get(k)?.venceu ? 'v' : pr.has(k) ? 'i' : '';
      }
      out[cat].push({ ano: a, filme: r.filme, pessoa: r.pessoa, premios });
    }
  }
  return out;
}

// Nota no Metacritic e bilheteria (mediana) do vencedor do Oscar e dos outros indicados, por categoria.
export function notasEBilheteria(base, anos, dadosDe, categorias = CATEGORIAS) {
  const out = {};
  const mediana = (l) => { const o = l.filter((x) => x != null).sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : null; };
  for (const cat of categorias) {
    const v = { mc: [], bi: [] }, o = { mc: [], bi: [] };
    for (const a of anos) {
      for (const r of base[alvoDe(cat)]?.[cat]?.[a]?.values() ?? []) {
        const d = dadosDe(a, r);
        const alvo = r.venceu ? v : o;
        alvo.mc.push(d.mc); alvo.bi.push(d.bilheteria);
      }
    }
    out[cat] = { mc_vencedor: mediana(v.mc), mc_outros: mediana(o.mc), bilheteria_vencedor: mediana(v.bi), bilheteria_outros: mediana(o.bi) };
  }
  return out;
}

// Emmy: quantas vezes o vencedor do ano anterior levou de novo (e o indicado foi indicado de novo).
export function repeticaoEmmy(base, anos, categorias) {
  const out = {};
  for (const cat of categorias) {
    let n = 0, venc = 0, repetiu = 0, ind = 0, indDeNovo = 0;
    for (const a of anos) {
      const antes = base.emmy?.[cat]?.[a - 1];
      const agora = base.emmy?.[cat]?.[a];
      if (!antes?.size || !agora?.size) continue;
      n++;
      for (const [k, r] of antes) {
        ind++;
        if (agora.has(k)) indDeNovo++;
        if (r.venceu) { venc++; if (agora.get(k)?.venceu) repetiu++; }
      }
    }
    const t = (x, y) => (y ? +(x / y).toFixed(4) : null);
    out[cat] = { premio: 'emmy', anos: n, vencedor_leva: t(repetiu, venc), indicado_indicado: t(indDeNovo, ind) };
  }
  return out;
}
