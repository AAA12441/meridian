// 政党・公約・選挙と経済（v41）の長期の分布。AGENDA_PROBE=1 Y=20 SEEDS=1,2,3 [OUT=docs/sim/politics_agenda.json]
import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { emptyEvAcc } from '../src/engine/wx/events';
import { emptyAcc } from '../src/engine/wx/model';
import { viewAll } from '../src/engine/wx/world/lite';
import { newPol } from '../src/engine/politics/init';
import { DEFAULT_POL_SETTINGS, polDay, type PolHost } from '../src/engine/politics/sim';
import { packPol } from '../src/engine/politics/pack';
import { deliveredFrac, ensureAg } from '../src/engine/politics/agenda/sim';
import type { WxState } from '../src/engine/wx/types';

const env = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}) as Record<string, string | undefined>;

test.runIf(!!env.AGENDA_PROBE)('分布（政権交代・連立・履行率・極端な値・財政・時間・容量）', async () => {
  const Y = +(env.Y ?? 20);
  const seeds = (env.SEEDS ?? '1,2,3').split(',').map(Number);
  const g0 = new Game(newState('normal', 5), new SeededRng(1));
  const vs = viewAll(g0.s.wx!);
  const out: Record<string, unknown>[] = [];
  for (const seed of seeds) {
    for (const on of [false, true]) {
      const econ = (iso: string) => { const v = vs.find((x) => x.iso === iso); return (v ? [v.growth, v.infl, v.unemp, v.debt] : [0, 0, 0, 0]) as [number, number, number, number]; };
      const st = newPol(seed, 100, econ);
      if (on) ensureAg(st, seed, 100);
      const w = { tension: 0.3, pol: st } as unknown as WxState;
      const host: PolHost = { views: () => vs, acc: emptyEvAcc(emptyAcc()), detail: () => undefined, lite: () => undefined, partnersOf: () => ['US'], tension: () => 0.3, recentLiteEvents: () => [], news: () => {}, notice: () => {}, homeShock: () => {}, settings: () => DEFAULT_POL_SETTINGS, live: () => {} };
      let turn = 0, coal = 0, minority = 0, govs = 0;
      const last: Record<string, string> = {};
      for (const pc of Object.values(st.c)) last[pc.iso] = pc.gov.parties[0] ?? '';
      const t0 = Date.now();
      let maxFx = 0;
      for (let d = 0; d < 240 * Y; d++) {
        host.acc = emptyEvAcc(emptyAcc());
        polDay(w, st, st.last + 1, host);
        if (d % 20 === 0) {
          for (const pc of Object.values(st.c)) {
            const L = pc.gov.parties[0] ?? '';
            if (L && L !== last[pc.iso]) { if (last[pc.iso]) turn++; last[pc.iso] = L; govs++; if (pc.gov.parties.length > 1) coal++; if (pc.gov.kind === 'minority') minority++; }
          }
          for (const f of Object.values(st.fx)) maxFx = Math.max(maxFx, Math.abs(f.inf), Math.abs(f.g));
        }
      }
      const ms = Date.now() - t0;
      const size = JSON.stringify(packPol(st)).length;
      if (!on) console.log('base parts', JSON.stringify(Object.fromEntries(Object.entries(packPol(st) as Record<string, unknown>).map(([k, x]) => [k, JSON.stringify(x).length]))), st.laws.length);
      const row: Record<string, unknown> = { seed, agenda: on, years: Y, msPerYear: Math.round(ms / Y), turnovers: turn, newGovs: govs, coalitionShare: govs ? +(coal / govs).toFixed(2) : 0, minorityShare: govs ? +(minority / govs).toFixed(2) : 0, polSaveChars: size, maxFx: +maxFx.toFixed(2) };
      if (on) {
        const ag = st.ag!;
        const by: Record<string, number> = {};
        for (const m of ag.ms) by[m.st] = (by[m.st] ?? 0) + 1;
        const rec = Object.values(ag.rec);
        const made = rec.reduce((a, x) => a + x.made, 0);
        const fis = Object.values(ag.c).map((c) => c.fis.cost);
        const lv = Object.values(ag.c).flatMap((c) => Object.values(c.lv).map((e) => e.by.reduce((a, x) => a + x.v, 0)));
        const hh = Object.values(ag.c).map((c) => c.hh);
        const evaluated = ag.pl.filter((x) => x.el !== undefined);
        const del = evaluated.length ? evaluated.reduce((a, x) => a + deliveredFrac(ag, x), 0) / evaluated.length : 0;
        Object.assign(row, {
          agSaveChars: JSON.stringify((packPol(st) as { ag: unknown }).ag).length, agParts: Object.fromEntries(Object.entries((packPol(st) as { ag: Record<string, unknown> }).ag).map(([k, x]) => [k, JSON.stringify(x).length])), laws: st.laws.length, lawsChars: JSON.stringify((packPol(st) as { laws: unknown }).laws).length, cChars: JSON.stringify((packPol(st) as { c: unknown }).c).length, pChars: JSON.stringify((packPol(st) as { p: unknown }).p).length,
          measures: by, deals: ag.deals.length,
          pledgeRecord: { made, kept: rec.reduce((a, x) => a + x.kept, 0), part: rec.reduce((a, x) => a + x.part, 0), broke: rec.reduce((a, x) => a + x.broke, 0) },
          deliveredAvg: +del.toFixed(2),
          fiscalCostMax: +Math.max(0, ...fis).toFixed(2), fiscalCostMin: +Math.min(0, ...fis).toFixed(2),
          levelShiftMaxAbs: +Math.max(0, ...lv.map(Math.abs)).toFixed(2),
          hhMin: Math.min(...hh), hhMax: Math.max(...hh),
          leaderModes: Object.values(ag.c).reduce((a, c) => { if (c.lead) a[c.lead.mode] = (a[c.lead.mode] ?? 0) + 1; return a; }, {} as Record<string, number>),
        });
        expect(Math.max(...fis.map(Math.abs))).toBeLessThan(80);
        for (const c of Object.values(ag.c)) expect(Math.abs(c.fis.cost - (c.fis.debt + c.fis.tax + c.fis.cut))).toBeLessThan(0.02);
      }
      console.log(JSON.stringify(row));
      out.push(row);
    }
  }
  if (env.OUT) { const fs = await import('node:fs' as string); fs.writeFileSync(env.OUT, JSON.stringify({ at: new Date().toISOString().slice(0, 10), rows: out }, null, 1)); }
}, 3600000);
