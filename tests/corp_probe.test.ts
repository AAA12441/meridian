// v40：企業グループ・SNS の長期運転（30年×3シード・100年×1）。CORP_PROBE=1 Y=30 SEEDS=1,2,3 OUT=docs/sim/corp_long.json
import { test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { testFlags } from '../src/engine/features';
import { sharesOut, entOf } from '../src/engine/corp/core';
import { marketIndex } from '../src/engine/market';

const env = (globalThis as any).process?.env ?? {};
const on = env.CORP_PROBE === '1';
test.skipIf(!on)('企業グループ・SNS の長期運転', () => {
  const Y = Number(env.Y ?? 30);
  const seeds = String(env.SEEDS ?? '1').split(',').map(Number);
  if (env.OFF === '1') { testFlags.corpOff = true; testFlags.snsOff = true; }
  const out: any = { y: Y, off: env.OFF === '1', runs: [] };
  for (const seed of seeds) {
    const g = new Game(newState('normal', seed), new SeededRng(seed + 1)); g.guardMs = 0;
    const years: any[] = [];
    const t0 = Date.now();
    let bad = 0;
    for (let y = 1; y <= Y; y++) {
      g.corp!.prof = {};
      const ty = Date.now();
      for (let i = 0; i < 8 * 240; i++) g.step();
      const st = g.s.corp!, sns = g.s.sns!;
      // 台帳の整合：保有の合計が発行済株式数以下、負の株・現金がない
      for (const [t, tab] of Object.entries(st.own)) {
        const e = entOf(st, t); if (!e) { bad++; continue; }
        const sum = Object.values(tab).reduce((a, h) => a + h.sh, 0);
        if (sum > sharesOut(g, e) + 1) bad++;
        for (const h of Object.values(tab)) if (!(h.sh > 0)) bad++;
      }
      const gs = env.OFF === '1' ? [] : g.corp!.groups();
      const home = g.s.wx?.countries.find((c) => c.id === 'mizuho');
      const w = g.s.wx!;
      const avgG = w.countries.reduce((a, c) => a + c.growth, 0) / w.countries.length;
      const avgI = w.countries.reduce((a, c) => a + c.infl, 0) / w.countries.length;
      const corpMs = Object.entries(g.corp!.prof ?? {}).filter(([k]) => k !== 'ctrlN').reduce((a, [, v]) => a + v, 0) / 240;
      years.push({
        y, sec: Math.round((Date.now() - ty) / 100) / 10, corpMs: Math.round(corpMs * 100) / 100,
        ents: st.ents.filter((e) => e.st === 'active').length, priv: st.ents.filter((e) => e.st === 'active' && e.p && !e.cid).length,
        groups: gs.length, mega: gs.filter((x) => x.mega.ok).length,
        top: gs.slice(0, 3).map((x) => ({ nm: x.nm, n: x.members.length, rev: Math.round(x.rev / 1e10) / 100, ctys: x.ctys.length, inds: x.inds.length, depth: x.depth })),
        stat: { ...st.stat }, prods: st.prods.filter((p) => p.st !== 'ended' && p.st !== 'failed').length, con: st.con.length,
        unions: st.unions.map((u) => `${u.nm}:${u.cur}`), tech: st.era.map((e) => `${e.id}:${e.origin ?? '-'}`),
        nat: Object.values(st.nat).reduce((a: any, n: any) => { a[n.tr] = (a[n.tr] ?? 0) + 1; return a; }, {}),
        sns: { ...sns.stat },
        wx: { g: Math.round(avgG * 100) / 100, inf: Math.round(avgI * 100) / 100, homeG: home?.growth, homeInf: home?.infl, idx: Math.round(marketIndex(g.s)), cos: g.s.companies.length,
          // 上場企業の売上（兆円）：合計と上位3社（機能オフとの比較用）
          coRev: Math.round(g.s.companies.filter((c) => c.status !== 'delisted').reduce((a, c) => a + c.revenue, 0) / 1e12), coTop: g.s.companies.filter((c) => c.status !== 'delisted').map((c) => c.revenue).sort((a, b) => b - a).slice(0, 3).map((v) => Math.round(v / 1e12)) },
      });
      console.log(`seed ${seed} year ${y} sec ${years[y - 1].sec} corpMs ${years[y - 1].corpMs} ents ${years[y - 1].ents} groups ${years[y - 1].groups} mega ${years[y - 1].mega} tob ${st.stat.tob}/${st.stat.tobOk} found ${st.stat.found} bank ${st.stat.bank} idx ${years[y - 1].wx.idx} g ${years[y - 1].wx.g}`);
    }
    const st = g.s.corp!;
    // 実例：上位のグループの成り立ち（頂点と子会社の沿革から）
    const ex = env.OFF === '1' ? [] : g.corp!.groups().slice(0, 4).map((gv) => ({
      nm: gv.nm, style: gv.style, members: gv.members.map((m) => `${'　'.repeat(m.depth)}${m.nm}（${m.listed ? '上場' : '未上場'}・${m.ind}・${m.cty}・直接${Math.round(m.direct * 100)}%・実質${Math.round(m.econ * 100)}%）`),
      rev: gv.rev, intra: gv.intra, nciNet: gv.nciNet, gw: gv.gw, mega: gv.mega.why,
      hist: (entOf(st, gv.root)?.hist ?? []).slice(0, 15).map((h) => `${Math.floor(h.d / 240) + 1}年目 ${h.t}`).reverse(),
    }));
    const deals = st.past.filter((d) => d.k === 'tob').slice(0, 6).map((d) => ({ id: d.id, st: d.st, log: d.log.map((l) => `${Math.floor(l.d / 240) + 1}年目 ${l.t}`), res: d.res }));
    const rumors = g.s.sns!.posts.filter((p) => p.k === 'rumor' && p.res).slice(0, 6).map((p) => ({ t: p.t, res: p.res, replies: g.s.sns!.posts.filter((q) => q.re === p.id).map((q) => q.t) }));
    out.runs.push({ seed, sec: Math.round((Date.now() - t0) / 1000), bad, years, ex, deals, rumors, tech: st.era, unions: st.unions });
  }
  const f = env.OUT ?? '/tmp/corp_long.json';
  mkdirSync(f.replace(/\/[^/]*$/, ''), { recursive: true });
  writeFileSync(f, JSON.stringify(out, null, 1));
}, 7_200_000);
