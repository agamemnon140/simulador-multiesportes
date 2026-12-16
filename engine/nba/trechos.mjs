// Trechos de formação de um jogo da NBA: cada pedaço de jogo em que os mesmos 10 jogadores
// ficaram em quadra, com a duração e os pontos de cada lado. Base do plus/minus ajustado por
// formação (RAPM, ver rapm.mjs).
//
// Entrada: o resumo do jogo da ESPN (plays, boxscore, header). As substituições trazem quem
// entra e quem sai, mas as trocas no intervalo entre quartos não aparecem. Por isso a formação
// do início de cada quarto (menos o 1º, que são os titulares) é deduzida: quem aparece numa
// jogada do quarto antes de entrar por substituição estava em quadra desde o começo.

const segundos = (txt) => {
  const s = String(txt ?? '0');
  if (s.includes(':')) { const [m, x] = s.split(':'); return +m * 60 + +x; }
  return +s || 0;
};
const duracaoDoQuarto = (q) => (q <= 4 ? 720 : 300);
const ehSubstituicao = (p) => /substitution/i.test(p.type?.text ?? '');
// jogadas que podem envolver quem está no banco
const ignorar = (p) => /technical|ejection|timeout|delay|end period|end game|instant replay|challenge|review/i.test(p.type?.text ?? '');

export function trechosDoJogo(resumo) {
  const comps = resumo?.header?.competitions?.[0]?.competitors ?? [];
  const casa = comps.find((c) => c.homeAway === 'home')?.id;
  const fora = comps.find((c) => c.homeAway === 'away')?.id;
  const plays = resumo?.plays ?? [];
  if (!casa || !fora || !plays.length) return null;

  const timeDe = {};
  const titulares = { [casa]: [], [fora]: [] };
  for (const t of resumo.boxscore?.players ?? []) {
    for (const a of t.statistics?.[0]?.athletes ?? []) {
      timeDe[a.athlete.id] = t.team.id;
      if (a.starter && titulares[t.team.id]) titulares[t.team.id].push(a.athlete.id);
    }
  }
  if (titulares[casa].length !== 5 || titulares[fora].length !== 5) return null;

  const quartos = [...new Set(plays.map((p) => p.period?.number))].filter(Boolean).sort((a, b) => a - b);
  const trechos = [];
  let anterior = { [casa]: titulares[casa], [fora]: titulares[fora] };

  for (const q of quartos) {
    const doQuarto = plays.filter((p) => p.period?.number === q);
    // formação de início do quarto
    let emQuadra;
    if (q === 1) emQuadra = { [casa]: new Set(titulares[casa]), [fora]: new Set(titulares[fora]) };
    else {
      emQuadra = { [casa]: new Set(), [fora]: new Set() };
      const visto = new Set();
      for (const p of doQuarto) {
        if (ignorar(p)) continue;
        const ids = (p.participants ?? []).map((x) => x.athlete?.id).filter(Boolean);
        if (ehSubstituicao(p)) {
          const [entra, sai] = ids;
          if (sai && !visto.has(sai) && timeDe[sai]) emQuadra[timeDe[sai]]?.add(sai);
          if (sai) visto.add(sai);
          if (entra) visto.add(entra);
        } else {
          for (const a of ids) {
            if (!visto.has(a) && timeDe[a]) emQuadra[timeDe[a]]?.add(a);
            visto.add(a);
          }
        }
      }
      // quem jogou o quarto inteiro sem aparecer: completa com quem terminou o quarto anterior
      for (const t of [casa, fora]) {
        for (const a of anterior[t]) if (emQuadra[t].size < 5 && !visto.has(a)) emQuadra[t].add(a);
      }
    }

    let inicio = duracaoDoQuarto(q);
    let pc0 = null, pf0 = null;
    const ultimoPlacar = { c: null, f: null };
    const fechar = (relogio, pc, pf) => {
      const seg = inicio - relogio;
      if (emQuadra[casa].size === 5 && emQuadra[fora].size === 5 && (seg > 0 || pc !== pc0 || pf !== pf0)) {
        trechos.push({ casa: [...emQuadra[casa]].sort(), fora: [...emQuadra[fora]].sort(), seg, pc: pc - pc0, pf: pf - pf0 });
      }
      inicio = relogio; pc0 = pc; pf0 = pf;
    };
    for (const p of doQuarto) {
      const pc = +p.homeScore, pf = +p.awayScore;
      if (pc0 === null) {
        // placar antes da primeira jogada do quarto: desconta os pontos dela
        const v = p.scoringPlay ? +p.scoreValue || 0 : 0;
        pc0 = pc - (p.team?.id === casa ? v : 0); pf0 = pf - (p.team?.id === fora ? v : 0);
      }
      if (ehSubstituicao(p)) {
        const ids = (p.participants ?? []).map((x) => x.athlete?.id);
        const [entra, sai] = ids;
        const t = timeDe[entra] ?? timeDe[sai];
        // fecha o trecho com o placar de antes da troca (lances livres após a troca são raros)
        fechar(segundos(p.clock?.displayValue), ultimoPlacar.c ?? pc0, ultimoPlacar.f ?? pf0);
        if (t && emQuadra[t]) { emQuadra[t].delete(sai); emQuadra[t].add(entra); }
      }
      ultimoPlacar.c = pc; ultimoPlacar.f = pf;
    }
    fechar(0, ultimoPlacar.c ?? pc0, ultimoPlacar.f ?? pf0);
    anterior = { [casa]: [...emQuadra[casa]], [fora]: [...emQuadra[fora]] };
  }
  return trechos;
}
