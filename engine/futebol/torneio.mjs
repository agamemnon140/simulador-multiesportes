// Peças de simulação sobre a força pronta: um jogo, uma fase de liga ou de grupo, a ordem da
// tabela e o mata-mata. Dentro de cada simulação a força anda ("quente", como no 538): o
// resultado simulado de hoje mexe na força do jogo seguinte daquela mesma simulação, com os
// mesmos alfas do replay.
import { poissonRandom, calcL, atualizar } from './nucleo.mjs';
import { normalizadores } from './forca.mjs';

// Cópia mutável da força para uma simulação.
export const copiar = (forca) => ({ atk: { ...forca.atk }, def: { ...forca.def } });

// Um jogo simulado (ou real, se `real` = [gc, gf]): devolve [gc, gf] e atualiza a força.
export function jogar(f, casa, fora, ctx, rnd, alfa, real = null, fator = 1) {
  const { Ka, Kd } = normalizadores(f, casa, fora, ctx);
  const { lC, lF } = calcL(f.atk[casa] / Ka, f.def[casa] / Kd, f.atk[fora] / Ka, f.def[fora] / Kd, ctx.mc, ctx.mf);
  const gc = real ? real[0] : poissonRandom(lC * fator, rnd), gf = real ? real[1] : poissonRandom(lF * fator, rnd);
  if (!real && alfa && fator === 1) {
    const a = { c: f.atk[casa] / Ka, f: f.atk[fora] / Ka }, d = { c: f.def[casa] / Kd, f: f.def[fora] / Kd };
    atualizar(a, d, 'c', 'f', gc, gf, lC, lF, alfa);
    f.atk[casa] = a.c * Ka; f.def[casa] = d.c * Kd; f.atk[fora] = a.f * Ka; f.def[fora] = d.f * Kd;
  }
  return [gc, gf];
}

export const novaLinha = () => ({ J: 0, V: 0, E: 0, D: 0, GP: 0, GC: 0, P: 0 });

export function somar(tab, casa, fora, gc, gf, h2h) {
  const c = tab[casa], f = tab[fora];
  c.J++; f.J++; c.GP += gc; c.GC += gf; f.GP += gf; f.GC += gc;
  if (gc > gf) { c.V++; f.D++; c.P += 3; } else if (gc < gf) { f.V++; c.D++; f.P += 3; } else { c.E++; f.E++; c.P++; f.P++; }
  if (h2h) h2h.push([casa, fora, gc, gf]);
}

// Ordem de uma tabela. criterio:
//   'fifa'   pontos, saldo, gols; entre os ainda empatados, pontos, saldo e gols nos jogos
//            entre eles; sorteio (fair play não é simulado)
//   'saldo'  pontos, saldo, gols, vitórias, sorteio (Premier, Ligue 1, Bundesliga...)
//   'direto' pontos, confronto direto entre os empatados (pontos, saldo, gols), saldo, gols,
//            sorteio (LaLiga, Serie A, Portugal, Turquia, Grécia)
// `chave` é um número aleatório por time para o sorteio.
export function ordenar(times, tab, criterio, jogos, chave) {
  const geral = (a, b) => tab[b].P - tab[a].P || (tab[b].GP - tab[b].GC) - (tab[a].GP - tab[a].GC) || tab[b].GP - tab[a].GP;
  const entre = (grupo) => {
    const s = new Set(grupo), m = Object.fromEntries(grupo.map((t) => [t, [0, 0, 0]]));
    for (const [c, f, gc, gf] of jogos) {
      if (!s.has(c) || !s.has(f)) continue;
      m[c][1] += gc - gf; m[c][2] += gc; m[f][1] += gf - gc; m[f][2] += gf;
      if (gc > gf) m[c][0] += 3; else if (gc < gf) m[f][0] += 3; else { m[c][0]++; m[f][0]++; }
    }
    return m;
  };
  if (criterio === 'direto') {
    const ord = [...times].sort((a, b) => tab[b].P - tab[a].P);
    const out = [];
    for (let i = 0; i < ord.length;) {
      let j = i; while (j < ord.length && tab[ord[j]].P === tab[ord[i]].P) j++;
      const g = ord.slice(i, j);
      if (g.length > 1) {
        const m = entre(g);
        g.sort((a, b) => m[b][0] - m[a][0] || m[b][1] - m[a][1] || m[b][2] - m[a][2]
          || (tab[b].GP - tab[b].GC) - (tab[a].GP - tab[a].GC) || tab[b].GP - tab[a].GP || chave[a] - chave[b]);
      }
      out.push(...g); i = j;
    }
    return out;
  }
  const ord = [...times].sort((a, b) => geral(a, b) || (criterio === 'saldo' ? tab[b].V - tab[a].V : 0) || 0);
  if (criterio === 'fifa') {
    const out = [];
    for (let i = 0; i < ord.length;) {
      let j = i; while (j < ord.length && geral(ord[i], ord[j]) === 0) j++;
      const g = ord.slice(i, j);
      if (g.length > 1) {
        const m = entre(g);
        g.sort((a, b) => m[b][0] - m[a][0] || m[b][1] - m[a][1] || m[b][2] - m[a][2] || chave[a] - chave[b]);
      }
      out.push(...g); i = j;
    }
    return out;
  }
  return ord.sort((a, b) => geral(a, b) || tab[b].V - tab[a].V || chave[a] - chave[b]);
}

// Mata-mata em jogo único: 90 minutos; empate vai à prorrogação (um terço dos gols
// esperados) e, se seguir empatado, aos pênaltis, 50/50. `casa` só importa para o mando
// (em campo neutro, ctx com mc = mf). real: { gc, gf, penaltis: time } quando já foi jogado.
export function jogoUnico(f, casa, fora, ctx, rnd, alfa, real = null) {
  if (real) {
    const v = real.gc > real.gf ? casa : real.gc < real.gf ? fora : real.penaltis;
    return { vencedor: v, perdedor: v === casa ? fora : casa, gc: real.gc, gf: real.gf };
  }
  let [gc, gf] = jogar(f, casa, fora, ctx, rnd, alfa);
  let pen = null;
  if (gc === gf) {
    const [pc, pf] = jogar(f, casa, fora, ctx, rnd, null, null, 1 / 3);
    gc += pc; gf += pf;
    if (gc === gf) pen = rnd() < 0.5 ? casa : fora;
  }
  const v = pen ?? (gc > gf ? casa : fora);
  return { vencedor: v, perdedor: v === casa ? fora : casa, gc, gf, penaltis: pen };
}

// Mata-mata de ida e volta (a ida na casa de `ida`): soma dos placares; empate no agregado
// vai à prorrogação no segundo jogo e aos pênaltis. Sem gol fora (UEFA, desde 2021).
// reais: { ida: [gc, gf], volta: [gc, gf] (com a prorrogação), penaltis: time }.
export function idaEVolta(f, ida, volta, ctx, rnd, alfa, reais = {}) {
  const [a1, b1] = jogar(f, ida, volta, ctx, rnd, alfa, reais.ida);
  const [b2, a2] = jogar(f, volta, ida, ctx, rnd, alfa, reais.volta);
  let A = a1 + a2, B = b1 + b2, pa = 0, pb = 0;
  if (A === B && !reais.volta) {
    [pb, pa] = jogar(f, volta, ida, ctx, rnd, null, null, 1 / 3);
    A += pa; B += pb;
  }
  const v = A > B ? ida : B > A ? volta : reais.penaltis ?? (rnd() < 0.5 ? ida : volta);
  // placares: [gols de `ida`, gols de `volta`] em cada jogo, a volta com a prorrogação
  return { vencedor: v, perdedor: v === ida ? volta : ida, placares: [[a1, b1], [a2 + pa, b2 + pb]] };
}
