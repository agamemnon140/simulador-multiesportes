// Quanto tempo cada lesionado fica fora. A lista da ESPN não traz data de volta na maior parte
// dos casos, mas a nota quase sempre diz o prazo em inglês ("re-evaluated in 10-to-14 days",
// "will miss at least two weeks", "expected to miss the 2026-27 season"). A ordem de leitura:
// data de volta da ESPN, fim de temporada, prazo escrito, um jogo só, sem prazo, padrão.

const NUMEROS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, couple: 2, 'a couple of': 2, few: 3, 'a few': 3, several: 4
};
const DIAS_DA_UNIDADE = { day: 1, week: 7, month: 30 };
const NUM = '(\\d+|a couple of|a few|couple|few|several|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const PRAZO = new RegExp(`${NUM}(?:\\s*(?:-|to|-to-|or)\\s*${NUM})?\\s*(?:more\\s+)?(day|week|month)s?`, 'i');

export const FIM_DE_TEMPORADA = /season-ending|(rest|remainder) of the (\d{4}-\d{2} )?season|miss the (\d{4}-\d{2} )?season|out for the season|stepping away from basketball/i;
// ruptura de Aquiles ou de LCA sem prazo escrito: a temporada acabou
const LESAO_GRAVE = /(torn|ruptured|tear of|tear in|repair)[^.]{0,40}(achilles|acl)|(achilles|acl) (tear|rupture)/i;
const UM_JOGO = /(\w+day|tonight)'?s? (game|tilt|matchup|contest|meeting)|\b(mon|tues|wednes|thurs|fri|satur|sun)day (against|versus|vs\.?|in|at)\b|(is|was|been) (ruled )?out for (\w+day|tonight)|won't play/i;
const SEM_PRAZO = /without a timetable|no timetable|indefinitely|extended period/i;
const MESES = /\bmonths\b/i;
const ANTES_DO_FIM = /before the end of the regular season/i;

const num = (s) => (/^\d+$/.test(s) ? +s : NUMEROS[s.toLowerCase()] ?? null);

// Dias fora a contar da data da nota. Infinity = resto da temporada.
export function diasFora(l) {
  const nota = l.nota ?? '';
  if (FIM_DE_TEMPORADA.test(nota)) return Infinity;
  if (/day-to-day/i.test(l.status ?? '')) return /doubtful|ruled out|won't play/i.test(nota) ? 2 : 0;
  if (ANTES_DO_FIM.test(nota)) return 120;
  const m = nota.match(PRAZO);
  if (m) {
    const a = num(m[1]), b = m[2] ? num(m[2]) : null;
    if (a !== null) {
      const media = b !== null ? (a + b) / 2 : a;
      // reavaliação e "pelo menos" marcam o mínimo; a volta costuma vir depois
      const folga = /re-?evaluat|at least|re-?assess/i.test(nota) ? 1.25 : 1;
      return Math.round(media * DIAS_DA_UNIDADE[m[3].toLowerCase()] * folga);
    }
  }
  if (LESAO_GRAVE.test(nota)) return Infinity;
  if (MESES.test(nota)) return 90;
  if (SEM_PRAZO.test(nota)) return 30;
  if (UM_JOGO.test(nota)) return 2;
  return 7;
}

function dataMais(d, dias) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return x.toISOString().slice(0, 10);
}

// Data prevista de volta (primeiro dia em que joga), ou 'fim' para o resto da temporada.
// Quem continua na lista depois do prazo previsto perde pelo menos o próximo jogo.
export function dataDeVolta(l, hoje) {
  if (l.volta) return l.volta.slice(0, 10) > hoje ? l.volta.slice(0, 10) : dataMais(hoje, 2);
  const dias = diasFora(l);
  if (dias === Infinity) return 'fim';
  if (dias === 0) return hoje;
  const prevista = dataMais(l.data ?? hoje, dias);
  return prevista > hoje ? prevista : dataMais(hoje, 2);
}
