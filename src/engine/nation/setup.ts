// 国家運営モード：新しい世界を作る（同じシードなら同じ世界）
import { SeededRng } from '../rng';
import { NATIONS, NDEF, NIDX, PROV_N, INIT_DISPUTES, INIT_TREATIES, INIT_TENSION, LEADER_BG, partiesFor, JOBS, MINISTER_POSTS, TERM, REGION_IDS, dist, personName, provNation, worldMap } from './data';
import { WORLD_MAP } from '../wx/world/registry';
import { ORGS } from '../wx/world/orgs';
import { BUDGETS, NDIFF } from './content';
import { clamp, pk, q2, rnd, rndInt, pickR, N } from './core';
import { ensureArms } from './arms/init';
import type { Leader, Nation, NationSetup, NationState, Fin } from './types';

/** 3：兵器の機種別の保有・戦線の指示・内政の自動運営（v37。2 からは読み込み時に足す）。2：実在の国（v36.1）。1 は架空の24か国の世界（読み込めないので、画面で知らせる） */
export const NATION_SAVE_VERSION = 3;
const emptyFin = (tre: number): Fin => ({ prev: tre, rev: 0, exp: 0, borrow: 0, repay: 0, fundNet: 0, parts: {} });

export function makeLeader(s: NationState, since: number, bg?: string, id = s.player): Leader {
  const sex = rnd(s) < 0.4 ? 'f' : 'm';
  const b = bg ?? pickR(s, Object.keys(LEADER_BG));
  const base = LEADER_BG[b];
  const sk = (d: number) => clamp(Math.round(40 + rnd(s) * 30 + d), 5, 95);
  return { name: personName(id, sex === 'f', (a) => pickR(s, a)), age: 42 + rndInt(s, 26), sex, bg: b, party: pickR(s, partiesFor(id, s.nations.find((x) => x.id === id)?.gov ?? NDEF[id]?.gov ?? 'parl')), skill: { econ: sk(base.econ), dip: sk(base.dip), mil: sk(base.mil), adm: sk(base.adm) }, since, hue: rndInt(s, 360) };
}

export function newNationState(setup: NationSetup): NationState {
  const seed = setup.seed >>> 0 || 1;
  const s: NationState = {
    v: NATION_SAVE_VERSION, seed, rs: new SeededRng(seed).s, m: 0, player: setup.player, diff: setup.diff, sandbox: setup.sandbox,
    nations: [], op: [], trust: [], threat: [], bi: {}, rg: REGION_IDS.map(() => 8), wd: 14,
    owner: Array.from({ length: PROV_N }, (_, p) => provNation(p)), ctrl: Array.from({ length: PROV_N }, (_, p) => provNation(p)), dmg: Array.from({ length: PROV_N }, () => 0),
    treaties: [], sanctions: [], repar: [], disputes: [], wars: [], tlog: [], done: {}, pending: [], news: [], hist: [], cd: {}, auth: {},
    ministers: [], citizens: [], stats: [], statsY: [], rank: [], leaders: [], ach: {}, ids: 0, tut: setup.tutorial ? { step: 0, done: false } : null, over: null, fav: [],
  };
  const df = NDIFF[setup.diff] ?? NDIFF.normal;
  const aiAggr = setup.sandbox?.aiAggr ?? df.aggr;
  for (const d of NATIONS) {
    const pop = d.pop * 1e4, gdp = pop * d.pc * 1e4;
    const isP = d.id === setup.player;
    const bud: Record<string, number> = {};
    for (const b of BUDGETS) bud[b.k] = b.ref * (d.pc > 300 ? 1.05 : d.pc < 80 ? 0.75 : 0.9);
    bud.defense = clamp(d.milShare * 4, 0.008, 0.09);
    const tax = d.resInc > 0.15 ? { income: 0.04, corp: 0.1, cons: 0.05, tariff: 0.05, asset: 0.02, sin: 0.05 } : { income: d.pc > 300 ? 0.22 : 0.14, corp: 0.25, cons: d.pc > 300 ? 0.12 : 0.1, tariff: 0.06, asset: 0.1, sin: 0.2 };
    const stock = 3 + rnd(s) * 3;
    const n: Nation = {
      id: d.id, alive: true, name: d.name, capital: d.capital, cur: d.cur, c1: d.c1, c2: d.c2, sym: d.sym, gov: d.gov,
      pop, gdp, growth: 0.02, infl: 0.02, unemp: d.pc > 300 ? 0.045 : 0.07, priceLv: 1,
      treasury: gdp * 0.03 * (isP ? (setup.sandbox?.funds ?? df.funds) : 1), debt: gdp * d.debt, fund: 0, rate: 0.02,
      tax, bud, approval: clamp(50 + rnd(s) * 10 + (isP ? df.appr : 0), 20, 80), stability: clamp(45 + d.pc / 20 + rnd(s) * 10 - (d.gov === 'dict' ? 8 : 0), 20, 90), happy: clamp(40 + d.pc / 18 + rnd(s) * 6, 20, 85),
      edu: clamp(24 * Math.log(1 + (bud.edu * d.pc * 1e4) / 6000), 5, 98), health: clamp(24 * Math.log(1 + (bud.health * d.pc * 1e4) / 7000), 5, 98), infra: clamp(24 * Math.log(1 + (bud.infra * d.pc * 1e4) / 4000), 5, 98), tech: clamp(15 + d.pc / 9, 8, 92),
      leader: null as unknown as Leader, aggr: clamp((d.aggr + (rnd(s) - 0.5) * 0.2) * (isP ? 1 : aiAggr), 0.02, 1), coop: clamp(d.coop + (rnd(s) - 0.5) * 0.12, 0.05, 0.95),
      mil: { active: d.milAct, reserve: d.milRes, train: clamp(45 + d.milShare * 2500 + rnd(s) * 10, 30, 90), equip: clamp(35 + d.pc / 14 + d.milShare * 1500, 25, 90), morale: 60 },
      mob: 0, mobTo: 0, mobT: 0, stock: { food: stock + 1, fuel: stock, med: stock, arms: stock }, exh: 0,
      dead: 0, wounded: 0, displaced: 0, emigrated: 0, nextElect: TERM[d.gov] ? 12 + rndInt(s, TERM[d.gov] - 12) : 0,
      pol: {}, res: {}, build: [], built: {}, recon: null, fin: emptyFin(0), one: {}, lastWar: -999, decl: [],
    };
    n.fin = emptyFin(n.treasury);
    n.leader = makeLeader(s, -rndInt(s, 60), d.gov === 'dict' ? 'military' : undefined, d.id);
    s.nations.push(n);
  }
  // 評価の初期値：距離・地域・政体の近さ・同じ国際組織・協調性から（現実の対立を固定値で入れない。本編の世界情勢と同じ方針）
  const demo = (g: string) => (g === 'parl' || g === 'pres' || g === 'cmon' ? 1 : 0);
  const orgOf: Record<string, Set<string>> = {};
  for (const o of ORGS) for (const m of o.members) (orgOf[m] ??= new Set()).add(o.id);
  const ORG_W: Record<string, number> = { eu: 18, asean: 10, g7: 14, usmca: 12, brics: 8, opec: 4, opecplus: 2, rcep: 5, cptpp: 6, g20: 2 };
  for (const a of NATIONS) {
    const o: number[] = [], t: number[] = [], th: number[] = [];
    const oa = orgOf[a.id];
    for (const b of NATIONS) {
      if (a.id === b.id) { o.push(0); t.push(0); th.push(0); continue; }
      const near = clamp(1 - dist(a.id, b.id) / 30, 0, 1);
      const same = demo(a.gov) === demo(b.gov) ? 10 : -8;
      let og = 0;
      if (oa) for (const id of orgOf[b.id] ?? []) if (oa.has(id)) og += ORG_W[id] ?? 0;
      const reg = WORLD_MAP[a.id].region === WORLD_MAP[b.id].region ? 4 : 0;
      o.push(clamp(Math.round(4 + same + Math.min(28, og) + reg + a.coop * 12 - b.aggr * 16 + (rnd(s) - 0.5) * 14), -60, 70));
      t.push(clamp(Math.round(40 + same * 0.8 + Math.min(20, og * 0.6) + b.coop * 14 - b.aggr * 12 + (rnd(s) - 0.5) * 10), 5, 90));
      th.push(clamp(Math.round(near * 26 * (0.4 + b.aggr) + (b.milShare > 0.008 ? 8 * near : 0) - Math.min(20, og)), 0, 80));
    }
    s.op.push(o); s.trust.push(t); s.threat.push(th);
  }
  for (const x of INIT_TREATIES) {
    s.treaties.push({ id: ++s.ids, kind: x.kind, a: x.a, b: x.b, start: 0, end: 0 });
    const d = x.kind === 'alliance' || x.kind === 'defense' ? 24 : 10;
    for (const [p, q] of [[x.a, x.b], [x.b, x.a]]) { s.op[NIDX[p]][NIDX[q]] = clamp(s.op[NIDX[p]][NIDX[q]] + d, -100, 100); s.trust[NIDX[p]][NIDX[q]] = clamp(s.trust[NIDX[p]][NIDX[q]] + d * 0.7, 0, 100); }
  }
  for (const x of INIT_DISPUTES) s.disputes.push({ prov: NIDX[x.of] * 3 + x.p, by: x.by });
  const m = worldMap();
  for (const a of NATIONS) for (const b of m.reach[a.id]) if (NIDX[a.id] < NIDX[b]) s.bi[pk(a.id, b)] = Math.round(rnd(s) * 12);
  for (const [a, b, v] of INIT_TENSION) {
    s.bi[pk(a, b)] = v;
    for (const [p, q] of [[a, b], [b, a]]) { s.op[NIDX[p]][NIDX[q]] = clamp(s.op[NIDX[p]][NIDX[q]] - v * 0.9, -100, 100); s.trust[NIDX[p]][NIDX[q]] = clamp(s.trust[NIDX[p]][NIDX[q]] - v * 0.5, 0, 100); s.threat[NIDX[p]][NIDX[q]] = clamp(s.threat[NIDX[p]][NIDX[q]] + v * 0.6, 0, 100); }
  }
  // プレイヤーの国：編集した表示項目と指導者
  const me = N(s, setup.player), def = NDEF[setup.player];
  if (setup.custom) Object.assign(me, Object.fromEntries(Object.entries(setup.custom).filter(([, v]) => v !== undefined && v !== '')));
  if (setup.custom && (setup.custom.c1 || setup.custom.c2 || setup.custom.sym !== undefined)) me.flagEdited = true;
  const L = setup.leader ?? {};
  me.leader = makeLeader(s, 0, L.bg, me.id);
  if (L.name) me.leader.name = L.name;
  if (L.age) me.leader.age = clamp(Math.round(L.age), 25, 90);
  if (L.sex) me.leader.sex = L.sex;
  if (L.party && partiesFor(me.id, me.gov).includes(L.party)) me.leader.party = L.party;
  if (me.leader.bg === 'citizen') me.approval = clamp(me.approval + 5, 0, 100);
  if (me.leader.bg === 'military') { me.mil.train = clamp(me.mil.train + 6, 0, 100); for (const b of m.reach[me.id]) s.threat[NIDX[b]][NIDX[me.id]] = clamp(s.threat[NIDX[b]][NIDX[me.id]] + 6, 0, 100); }
  if (TERM[me.gov]) me.nextElect = TERM[me.gov];
  for (const post of MINISTER_POSTS) s.ministers.push({ post, name: personName(me.id, rnd(s) < 0.4, (a) => pickR(s, a)), skill: 40 + rndInt(s, 45), loyal: 40 + rndInt(s, 50), deleg: false });
  for (let i = 0; i < 12; i++) {
    const f = rnd(s) < 0.5;
    const job = JOBS[i % JOBS.length];
    s.citizens.push({ id: i + 1, name: personName(me.id, f, (a) => pickR(s, a)), age: job === '学生' ? 19 : job === '年金生活者' ? 71 : 24 + rndInt(s, 36), job, region: i % 3, income: Math.round(def.pc * 1e4 * (0.5 + rnd(s) * 1.1) * (job === '学生' ? 0.15 : job === '年金生活者' ? 0.45 : 1)), family: pickR(s, ['独身', '夫婦と子ども2人', '夫婦', '親と同居', '子ども1人を育てるひとり親', '夫婦と子ども1人']), view: clamp(me.approval + (rnd(s) - 0.5) * 30, 5, 95), log: [] });
  }
  for (const M of [s.op, s.trust, s.threat]) for (const r of M) for (let j = 0; j < r.length; j++) r[j] = q2(r[j]);
  s.leaders.push({ name: me.leader.name, from: 0, to: -1, why: '', title: '', gdp0: me.gdp, gdp1: me.gdp, appr: me.approval, wars: 0 });
  s.ach.first = 0;
  s.hist.push({ m: 0, t: `${me.leader.name}が${me.name}の指導者に就任`, kind: 'leader' });
  s.news.push({ m: 0, t: `${me.name}で新しい政権が発足。${def.issue}への対応が問われる`, cat: 'pol', lv: 2, who: me.id });
  // v37：機種別の保有装備（全国家）。プレイヤーの国は調達を自分で決める（委任は軍備の画面で）。内政の自動運営は開始時の指定
  for (const n of s.nations) ensureArms(s, n, false);
  me.arm!.auto.buy = false;
  if (setup.auto) s.auto = { on: true, plan: setup.auto, lock: {}, rep: [] };
  s.ui = {};
  if (setup.tutorial) {
    // チュートリアル：隣国との危機を交渉でしずめる
    const rival = m.reach[me.id].slice().sort((a, b) => (s.bi[pk(me.id, b)] ?? 0) - (s.bi[pk(me.id, a)] ?? 0))[0];
    s.bi[pk(me.id, rival)] = 64;
    s.op[NIDX[rival]][NIDX[me.id]] = -30; s.trust[NIDX[rival]][NIDX[me.id]] = 30; s.threat[NIDX[rival]][NIDX[me.id]] = 45;
    s.tut = { step: 0, done: false, rival };
  }
  return s;
}
