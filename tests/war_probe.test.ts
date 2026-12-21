// 戦争（v42）の分布の測定（WAR_PROBE=1 のときだけ）。SEEDS・Y・OUT で指定
// 例：WAR_PROBE=1 Y=50 SEEDS=1,2,3 OUT=docs/sim/war_v5.json npx vitest run tests/war_probe.test.ts --silent=false
import { describe, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { newState, Game } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { stepEconomy, stepScheduled } from '../src/engine/news';
import { geoKind } from '../src/engine/wx/geopolitics/war/geo';
import type { IntlEv } from '../src/engine/wx/geopolitics/types';

const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const on = !!env.WAR_PROBE;

interface WarRec { id: number; d0: number; d1: number | null; mx: number; kind: string; out: string | null; joins: number; joinFar: number; joinNear: number; joinLand: number; re: number; terr: number; cf: number; fz: number }

function q(a: number[], p: number) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }

function probe(seed: number, Y: number) {
  const s = newState('normal', seed, 'standard');
  const g = new Game(s, new SeededRng(seed + 1));
  g.guardMs = 0;
  const wars = new Map<number, WarRec>();
  const joinsSeen = new Set<string>();
  const treaties = new Map<string, { ced: number; frz: number; swap: boolean; terms: string[] }>();
  const cededBy: Record<string, number> = {};
  const withdrawWhy: Record<string, number> = {};
  const wdSeen = new Set<string>();
  const crisisSeen = new Set<number>();
  const crisisKinds: Record<string, number> = {};
  let fsLowYears = 0, maxOcc = 0, occDays = 0;
  const t0 = performance.now();
  let geoMs = 0;
  const days = Y * 240;
  for (let d = 1; d <= days; d++) {
    s.tick += 8;
    stepEconomy(s, g.rng);
    stepScheduled(s, g.rng, d);
    const t1 = performance.now();
    g.wx.day(d);
    geoMs += performance.now() - t1;
    for (let k = 0; k < 8; k++) g.wx.tick();
    const geo = s.wx!.geo;
    const ws = geo?.war;
    if (!geo || !ws || d % 5) continue;
    for (const e of geo.ev) {
      if (e.t === 'i' && !crisisSeen.has(e.id)) { crisisSeen.add(e.id); const k = `lv${e.lv}_${geoKind(e.a[0], e.b[0])}`; crisisKinds[k] = (crisisKinds[k] ?? 0) + 1; }
      if (e.t !== 'i' || e.lv < 3 && !wars.has(e.id)) continue;
      const ie = e as IntlEv;
      const w = ws.w[e.id];
      let r = wars.get(e.id);
      if (!r) { r = { id: e.id, d0: e.d0, d1: null, mx: e.mx, kind: w ? geoKind(w.la, w.lb) : geoKind(ie.a[0], ie.b[0]), out: null, joins: 0, joinFar: 0, joinNear: 0, joinLand: 0, re: 0, terr: 0, cf: 0, fz: 0 }; wars.set(e.id, r); }
      r.mx = Math.max(r.mx, e.mx); r.d1 = e.d1; r.out = ie.out;
      r.re = Math.max(r.re, geo.arm?.[e.id]?.re ?? 0);
      if ((geo.arm?.[e.id]?.cs ?? 0) > 0 || e.ph === 'ceasefire') r.cf = 1;
      if (e.ph === 'frozen') r.fz = 1;
      if (w) for (const [iso, p] of Object.entries(w.p)) {
        if (p.m) continue;
        if ((p.r.includes('lim') || p.r.includes('full')) && !joinsSeen.has(`${e.id}:${iso}`)) {
          joinsSeen.add(`${e.id}:${iso}`); r.joins++;
          const lead = p.s === 'a' ? w.lb : w.la;
          const k = geoKind(iso, lead);
          if (k === 'far') r.joinFar++; else if (k === 'near') r.joinNear++; else r.joinLand++;
        }
        for (const [hd, , why] of p.h) { const key = `${e.id}:${iso}:${hd}`; if (!wdSeen.has(key) && p.d1 !== null && hd === p.d1) { wdSeen.add(key); withdrawWhy[why] = (withdrawWhy[why] ?? 0) + 1; } }
      }
    }
    for (const t of ws.tr) if (!treaties.has(t.id)) {
      treaties.set(t.id, { ced: t.ced.length, frz: t.frz.length, swap: t.terms.includes('swap'), terms: t.terms });
      for (const [, from] of t.ced) cededBy[from] = (cededBy[from] ?? 0) + 1;
      const r = wars.get(t.ev); if (r) r.terr = t.ced.length;
    }
    const occ = Object.values(ws.r).filter((x) => x.c !== x.o).length;
    maxOcc = Math.max(maxOcc, occ); occDays += occ * 5;
    if (d % 240 === 0) fsLowYears += Object.values(geo.c).filter((c) => c.fs < 8).length;
  }
  const ms = performance.now() - t0;
  const ws = s.wx!.geo!.war!;
  const all = [...wars.values()].filter((r) => r.mx >= 3);
  const ended = all.filter((r) => r.d1 !== null);
  const dur = ended.map((r) => r.d1! - r.d0);
  const joins = all.reduce((a, r) => a + r.joins, 0), far = all.reduce((a, r) => a + r.joinFar, 0), near = all.reduce((a, r) => a + r.joinNear, 0);
  const tr = [...treaties.values()];
  const cedeN = tr.filter((t) => t.ced > 0).length;
  const cedTot = Object.values(cededBy).reduce((a, b) => a + b, 0);
  const top = Object.entries(cededBy).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const outs: Record<string, number> = {};
  for (const r of ended) outs[r.out ?? '?'] = (outs[r.out ?? '?'] ?? 0) + 1;
  const kinds: Record<string, number> = {};
  for (const r of all) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
  const json = JSON.stringify(s.wx!.geo);
  return {
    seed, Y, ms: Math.round(ms), geoMsPerDay: Math.round(geoMs / days * 1000) / 1000,
    wars: all.length, warsPerDecade: Math.round(all.length / Y * 100) / 10, ended: ended.length,
    byMax: Object.fromEntries([3, 4, 5, 6, 7].map((l) => [`lv${l}`, all.filter((r) => r.mx === l).length])),
    openKind: kinds, startKinds: crisisKinds,
    combatJoins: joins, remoteJoinShare: joins ? Math.round(far / joins * 1000) / 1000 : null, nearJoinShare: joins ? Math.round(near / joins * 1000) / 1000 : null,
    durationDays: { p25: q(dur, 0.25), median: q(dur, 0.5), p75: q(dur, 0.75), max: q(dur, 1) },
    outcomes: outs,
    ceasefireShare: ended.length ? Math.round(ended.filter((r) => r.cf).length / ended.length * 1000) / 1000 : null,
    frozenShare: ended.length ? Math.round(ended.filter((r) => r.fz).length / ended.length * 1000) / 1000 : null,
    stalemateShare: ended.length ? Math.round(ended.filter((r) => r.out === 'frozen' || r.out === 'ceasefire').length / ended.length * 1000) / 1000 : null,
    relapseShare: ended.length ? Math.round(ended.filter((r) => r.re > 0).length / ended.length * 1000) / 1000 : null,
    treaties: tr.length, cessionTreaties: cedeN, cessionShare: tr.length ? Math.round(cedeN / tr.length * 1000) / 1000 : null, frozenTreaties: tr.filter((t) => t.frz > 0).length, swaps: tr.filter((t) => t.swap).length,
    regionsCeded: cedTot, cededTop3: top, top3Share: cedTot ? Math.round(top.reduce((a, x) => a + x[1], 0) / cedTot * 1000) / 1000 : null,
    occupiedMax: maxOcc, occupiedRegionYears: Math.round(occDays / 240 * 10) / 10,
    withdrawReasons: withdrawWhy, countryYearsFiscalLow: fsLowYears,
    counters: ws.cnt,
    saveBytes: { geo: json.length, war: JSON.stringify(ws).length, ledgerRegions: Object.keys(ws.r).length },
  };
}

describe.skipIf(!on)('戦争の測定', () => {
  it('分布', () => {
    const Y = Number(env.Y ?? 10);
    const rows = (env.SEEDS ?? '1').split(',').map(Number).map((seed) => { const r = probe(seed, Y); console.log(JSON.stringify(r)); return r; });
    if (env.OUT) writeFileSync(env.OUT, JSON.stringify({ note: '戦争 v42 の分布（ゲーム内の架空のシミュレーション。係数はゲームの仮定）', date: new Date().toISOString().slice(0, 10), rows }, null, 1));
  }, 7200000);
});
