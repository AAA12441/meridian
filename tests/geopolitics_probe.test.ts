// 世界情勢の分布の測定（GEO_PROBE=1 のときだけ）。SEEDS・Y で指定
import { describe, it } from 'vitest';
import { runEngine } from './wx_harness';
import { testFlags } from '../src/engine/features';
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const on = !!env.GEO_PROBE;
describe.skipIf(!on)('世界情勢の測定', () => {
  it('分布', () => {
    testFlags.geoOff = !!env.GEO_OFF;
    const Y = Number(env.Y ?? 10);
    for (const seed of (env.SEEDS ?? '1').split(',').map(Number)) {
      const t0 = performance.now();
      const { g } = runEngine(seed, Y);
      const geo = g.s.wx!.geo!;
      if (testFlags.geoOff) { console.log(JSON.stringify({ seed, off: 1, ms: Math.round(performance.now() - t0), tension: g.s.wx!.tension, crude: g.s.wx!.comms.find((c) => c.id === 'crude')!.price, wstk: g.s.wx!.world.stk })); continue; }
      const cnt: Record<string, number> = { ...geo.cnt };
      for (const e of geo.ev) if (e.d1 === null) cnt[`${e.t === 'd' ? 'd' : 'i'}${e.mx}`] = (cnt[`${e.t === 'd' ? 'd' : 'i'}${e.mx}`] ?? 0) + 1;
      const per = Object.fromEntries(Object.entries(cnt).sort().map(([k, v]) => [k, Math.round(v / Y * (k[0] === 'd' ? 1000 / 199 : 100)) / (k[0] === 'd' ? 1000 : 100)]));
      const dis = Object.values(geo.c).map((c) => c.dis).sort((a, b) => a - b);
      const pol = g.s.wx!.pol!;
      console.log(Object.fromEntries(Object.entries(geo).map(([k, v]) => [k, JSON.stringify(v).length])));
      console.log(JSON.stringify({ seed, Y, ms: Math.round(performance.now() - t0), perYear: per, dis: [dis[0], dis[Math.floor(dis.length / 4)], dis[Math.floor(dis.length / 2)], dis[Math.floor(dis.length * 3 / 4)], dis[dis.length - 1]], tension: g.s.wx!.tension, tn: geo.tn, act: geo.ev.filter((e) => e.d1 === null).length, rec: geo.rec.length, hist: geo.hist.length, size: JSON.stringify(geo).length, gq: pol.gq?.length ?? 0, crude: g.s.wx!.comms.find((c) => c.id === 'crude')!.price, wstk: g.s.wx!.world.stk }));
    }
  }, 600000);
});
