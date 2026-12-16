import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../engine/rng.mjs';
import { simularCorridaVoltas, lerEstrategias, lerCompostos } from '../../engine/f1/voltas.mjs';
import { medirPneus, estrategiasDaCorrida, resumirEstrategias } from '../../engine/f1/pistas_voltas.mjs';

const pista = { voltas: 50, tempo: 90, perdaPit: 22, desgaste: 0.08, paradas: 2, rua: 0, ultrapassar: 1, scAleatorio: 0.3, vscAleatorio: 0.3,
  estrategias: 'MH:0.5:0.45|SMH:0.5:0.30/0.65', compostos: 'S:-0.6:0.12|M:0:0.07|H:0.4:0.04' };
const carros = Array.from({ length: 20 }, (_, i) => ({ ritmo: i * 0.05, grid: i, quebra: 0.05, batida: 0.04, paradaLenta: 0.1 }));

test('lê estratégias (com compostos e no formato antigo) e compostos', () => {
  const e = lerEstrategias(pista.estrategias);
  assert.deepEqual(e[1], { compostos: 'SMH', paradas: 2, chance: 0.5, janelas: [0.3, 0.65] });
  assert.equal(lerEstrategias(e), e);
  assert.deepEqual(lerEstrategias('1:0.4:0.5')[0], { compostos: 'XX', paradas: 1, chance: 0.4, janelas: [0.5] });
  assert.deepEqual(lerCompostos(pista.compostos).S, { ritmo: -0.6, desgaste: 0.12 });
});

test('estratégia sai do costume da pista e o registro não muda a corrida', () => {
  const k = { MH: 0, SMH: 0 };
  for (let s = 1; s <= 300; s++) {
    const reg = {};
    const a = simularCorridaVoltas(carros, pista, mulberry32(s), undefined, reg);
    const b = simularCorridaVoltas(carros, pista, mulberry32(s));
    assert.deepEqual(a.ordem, b.ordem);
    reg.plano.forEach((x) => { k[x.pneus] = (k[x.pneus] ?? 0) + 1; });
    assert.equal(reg.voltas.length, pista.voltas);
    const fim = reg.voltas.at(-1);
    assert.deepEqual(fim.ordem, a.ordem.slice(0, a.chegaram));
    assert.equal(fim.dif[0], 0);
    assert.ok(fim.pneus.every((c) => 'SMHX'.includes(c)));
    const lances = reg.voltas.flatMap((v) => v.lances);
    assert.equal(lances.filter((l) => l.t === 'sc').length, a.eventos.sc);
    assert.equal(lances.filter((l) => l.t === 'vsc').length, a.eventos.vsc);
    assert.equal(lances.filter((l) => l.t === 'quebra').length, a.eventos.quebras);
    assert.equal(lances.filter((l) => l.t === 'passa').length, a.eventos.ultrapassagens);
  }
  assert.ok(Math.abs(k.MH / 300 / 20 - 0.5) < 0.05, JSON.stringify(k));
});

test('safety car compacta o pelotão em duas voltas; VSC mantém as diferenças', () => {
  let vistoSc = 0, vistoVsc = 0;
  for (let s = 1; s <= 200; s++) {
    const reg = {};
    simularCorridaVoltas(carros, { ...pista, scAleatorio: 2, vscAleatorio: 2 }, mulberry32(s), undefined, reg);
    const vs = reg.voltas;
    for (let k = 2; k < vs.length; k++) {
      const pit = new Set(vs[k].lances.filter((l) => l.t === 'parada').map((l) => l.i));
      // segunda volta de SC sem ninguém no box nesta nem na anterior: fila de 0,8 s
      if (vs[k].bandeira === 'sc' && vs[k - 1].bandeira === 'sc' && vs[k - 2].bandeira !== 'sc' && !pit.size
        && !vs[k - 1].lances.some((l) => l.t === 'parada')) {
        vistoSc++;
        vs[k].dif.forEach((d, j) => { if (j > 0) assert.ok(d - vs[k].dif[j - 1] <= 0.81, `${d}`); });
      }
      // VSC: quem não parou mantém a diferença para o líder (todos andam igual)
      if (vs[k].bandeira === 'vsc' && vs[k - 1].bandeira === 'vsc' && !pit.size && !vs[k - 1].lances.some((l) => l.t === 'parada') && vs[k].ordem[0] === vs[k - 1].ordem[0]) {
        vistoVsc++;
        const antes = Object.fromEntries(vs[k - 1].ordem.map((p, j) => [p, vs[k - 1].dif[j]]));
        vs[k].ordem.forEach((p, j) => { if (p in antes) assert.ok(Math.abs(vs[k].dif[j] - antes[p]) < 0.25); });
      }
    }
  }
  assert.ok(vistoSc > 20 && vistoVsc > 20, `${vistoSc} ${vistoVsc}`);
});

test('sob safety car, paradas antecipadas custam metade; sob VSC, 60%', () => {
  const vistas = { sc: 0, vsc: 0 };
  for (let s = 1; s <= 200; s++) {
    const reg = {};
    simularCorridaVoltas(carros, { ...pista, scAleatorio: 3, vscAleatorio: 3 }, mulberry32(s), undefined, reg);
    for (const l of reg.voltas.flatMap((v) => v.lances)) {
      if (l.t === 'parada' && (l.motivo === 'sc' || l.motivo === 'vsc') && !l.lenta) {
        vistas[l.motivo]++;
        assert.equal(l.s, l.motivo === 'sc' ? 11 : 13.2);
      }
    }
  }
  assert.ok(vistas.sc > 50 && vistas.vsc > 20, JSON.stringify(vistas));
});

test('mede ritmo e desgaste dos compostos', () => {
  // 10 pilotos, 40 voltas: macio 0,5 s mais rápido e gasta 0,1 s/volta; duro 0,3 s mais lento
  // e gasta 0,03; médio gasta 0,06; combustível tira 0,05 s por volta
  const voltas = [], stints = [];
  const pn = { S: [-0.5, 0.1], M: [0, 0.06], H: [0.3, 0.03] };
  for (let p = 0; p < 10; p++) {
    const seq = p % 2 ? [['SOFT', 1, 15], ['HARD', 16, 40]] : [['MEDIUM', 1, 20], ['HARD', 21, 30], ['SOFT', 31, 40]];
    seq.forEach(([c, a, b], k) => stints.push({ piloto: `p${p}`, stint: k + 1, composto: c, volta_ini: a, volta_fim: b, idade_ini: 0 }));
    for (let v = 1; v <= 40; v++) {
      const [c, a] = seq.find(([, a, b]) => v >= a && v <= b);
      const [r, d] = pn[c[0]];
      voltas.push({ piloto: `p${p}`, volta: v, t: 90 + p * 0.1 - 0.05 * v + r + d * (v - a) + ((v * 7 + p * 3) % 5 - 2) * 0.01 });
    }
  }
  const m = medirPneus(voltas, stints);
  assert.ok(Math.abs(m.S.ritmo + 0.5) < 0.05 && Math.abs(m.H.ritmo - 0.3) < 0.05, JSON.stringify(m));
  assert.ok(Math.abs(m.S.desgaste - 0.1) < 0.01 && Math.abs(m.M.desgaste - 0.06) < 0.01 && Math.abs(m.H.desgaste - 0.03) < 0.01);
});

test('estratégias da corrida e resumo encolhido para a liga', () => {
  const st = [
    { piloto: 'a', stint: 1, composto: 'MEDIUM', volta_ini: 1, volta_fim: 20 }, { piloto: 'a', stint: 2, composto: 'HARD', volta_ini: 21, volta_fim: 50 },
    { piloto: 'b', stint: 1, composto: 'SOFT', volta_ini: 1, volta_fim: 15 }, { piloto: 'b', stint: 2, composto: 'MEDIUM', volta_ini: 16, volta_fim: 32 },
    { piloto: 'b', stint: 3, composto: 'HARD', volta_ini: 33, volta_fim: 50 },
    { piloto: 'c', stint: 1, composto: 'INTERMEDIATE', volta_ini: 1, volta_fim: 50 }
  ];
  const e = estrategiasDaCorrida(st, ['a', 'b', 'c'], 50);
  assert.deepEqual(e, [{ compostos: 'MH', janelas: [0.4] }, { compostos: 'SMH', janelas: [0.3, 0.64] }]);
  const pistaE = Array(6).fill(e[0]);
  const liga = [...Array(50).fill(e[0]), ...Array(50).fill(e[1])];
  const r = lerEstrategias(resumirEstrategias(pistaE, liga, { kEncolhe: 6 }));
  assert.equal(r[0].compostos, 'MH');
  assert.equal(r[0].chance, 0.75);
  assert.deepEqual(r[0].janelas, [0.4]);
  assert.deepEqual(r[1].janelas, [0.3, 0.64]); // da liga
});
