// ライバルを作る：主要30人（data.ts）・開始資金に近い競争相手・新人・後継者。
// 初期の資産は、その日の市場の価格で実際に持てる形（株は発行済株式の5%まで等）にして作る。無い資産は持たせない
import { SECTOR_MAP } from '../data';
import type { SectorId } from '../types';
import { FOREIGN_NM, GIVEN_F, GIVEN_M, JOBS, RIVAL_DEFS, STYLE_MIX, SURN, TIER, type RivalDef } from './data';
import type { RCore } from './core';
import { clamp, hash01 } from './core';
import { bizEquity, fundNav } from './accounting';
import { stdMargin, bizName } from './business';
import { proposeProp } from './estate';
import { makeParams, makeWeights, pickStocks } from './strategy';
import { OWN_ONE } from './stocks';
import type { Abil, Av, RBiz, Rel, Rival, Style, Tier, Voice } from './types';

export function newRel(comp = 15): Rel {
  return { like: 0, trust: 30, comp, wary: 10, owe: 0, n: 0, last: -1, intel: 0, cd: {}, rec: {}, tags: [], deals: 0, fights: 0, coop: 0, log: [] };
}

export function makeAv(key: string, f: boolean): Av {
  const h = (k: number) => hash01(key, 100 + k);
  return { sk: Math.floor(h(1) * 8), hc: Math.floor(h(2) * 8), hs: Math.floor(h(3) * 5), f: f ? 1 : 0, gl: h(4) < 0.28 ? 1 + Math.floor(h(5) * 2) : 0, bd: !f && h(6) < 0.18 ? 1 + Math.floor(h(7) * 2) : 0, cl: Math.floor(h(8) * 8), ac: Math.floor(h(9) * 4), ey: Math.floor(h(10) * 3) };
}

const SAL: Record<Tier, [number, number]> = {
  rookie: [250_000, 190_000], indiv: [300_000, 260_000], young: [260_000, 220_000], estate: [0, 450_000], mid: [1_500_000, 1_100_000],
  large: [5_000_000, 3_500_000], vc: [3_000_000, 2_200_000], foreign: [10_000_000, 7_000_000], zaibatsu: [20_000_000, 14_000_000],
};

/** 人物の骨組み（資産は空） */
export function skeleton(core: RCore, id: string, d: Omit<RivalDef, 'no'> & { no?: number }): Rival {
  const ab: Abil = { inv: 50, mgmt: 50, nego: 50, info: 50, risk: 50, judge: 50, pat: 50, amb: 50, cred: 50, soc: 50, ...d.ab };
  const [sal0, liv0] = SAL[d.tier];
  const worker = /会社員|看護師|大学生|留学生|エンジニア/.test(d.job);
  const sal = worker ? (d.job.includes('大学生') || d.job.includes('留学生') ? 90_000 : d.job.includes('エンジニア') ? 450_000 : 320_000) : sal0;
  const liv = worker ? Math.round(sal * 0.72) : liv0;
  const r: Rival = {
    id, nm: d.nm, ...(d.no ? { no: d.no } : {}), age: d.age, nat: d.nat, job: d.job, title: d.title, prof: d.prof, bio: d.bio, goal: d.goal,
    pers: d.pers, style: d.style, voice: d.voice, fav: d.fav, weak: d.weak, tier: d.tier, av: makeAv(id + d.nm, !!d.f), st: 'active', since: core.day,
    cash: 0, dep: 0, pos: [], ord: [], fund: [], bond: [], prop: [], biz: [], vc: [], pf: [], loans: [], ap: 0,
    sal, liv, ab, pr: makeParams(id, d.style, ab), w: makeWeights(id, d.style, ab), rel: newRel(),
    rr: {}, mem: [], peak: 0, peakD: core.day, mdd: 0, real: 0, div: 0, salI: 0, bizI: 0, rent: 0, intr: 0, tax: 0, fee: 0, bk: 0,
    nw: 0, nw0: 0, y0: { d: core.day, nw: 0, fl: 0 }, m0: { d: core.day, nw: 0, fl: 0 }, fl: 0, ret: 0, mchg: 0, h: [], hy: [], rank: 0, prank: 0,
    tl: [], now: '', fame: Math.round(Math.log10(Math.max(1e5, d.nw)) * 6 - 30), bigD: core.day + 10 + Math.floor(hash01(id, 3) * 60),
  };
  return r;
}

/** 事業（会社）を、指定の株主価値になるように作る */
function seedBiz(core: RCore, r: Rival, sec: SectorId, value: number, kind: RBiz['kind'], debtK: number): RBiz {
  const v = core.view();
  const b: RBiz = {
    id: `${r.id}B${core.st.nid++}`, nm: bizName(core, r, sec, kind), sec, kind, rev: 1, mg: stdMargin(sec) * (0.8 + core.rnd() * 0.5), g: (SECTOR_MAP[sec]?.growth ?? 0.04) + (kind === 'group' ? 0 : 0.05),
    own: 1, pOwn: 0, xo: [], cash: 0, debt: 0, emp: 1, d: core.day - Math.floor(240 * (2 + core.rnd() * 15)), st: kind === 'group' ? 'listed' : 'run', val: 0, rh: [], fd: r.id,
  };
  b.cash = value * 0.12; b.debt = value * debtK;
  // 株主価値は売上に比例する（黒字のとき）ので、1円あたりの価値から売上を逆算する
  const e1 = bizEquity(v, { ...b, rev: 1e9, cash: 0, debt: 0 }) / 1e9;
  b.rev = Math.max(1e6, (value - b.cash + b.debt) / Math.max(1e-6, e1));
  b.emp = Math.max(1, Math.round(b.rev / (kind === 'solo' ? 6e6 : 2.5e7)));
  b.val = Math.round(bizEquity(v, b));
  b.rh = Array.from({ length: 6 }, () => Math.round(b.rev));
  return b;
}

/** 初期の資産を作る（純資産が nw になるように。スタイルの配分で、その日の価格で実際に持てる範囲） */
export function endow(core: RCore, r: Rival, nw: number, opt: { noBiz?: boolean; solo?: boolean } = {}) {
  const v = core.view();
  const mix = { ...STYLE_MIX[r.style] };
  if (opt.noBiz) { mix.cs += mix.bz; mix.bz = 0; }
  if (nw < 3e6) { mix.cs += mix.es + mix.vc + mix.bd; mix.es = 0; mix.vc = 0; mix.bd = 0; } // 少額では不動産・ベンチャー・債券は持たない
  // ---- 事業
  if (mix.bz > 0) {
    const total = nw * mix.bz;
    if (r.tier === 'zaibatsu' || r.tier === 'large' || r.tier === 'foreign') {
      const secs = r.fav.slice(0, 4);
      const parts = secs.map((_, i) => 1 / (i + 1.6));
      const sum = parts.reduce((a, x) => a + x, 0);
      secs.forEach((sec, i) => r.biz.push(seedBiz(core, r, sec, total * parts[i] / sum, r.tier === 'zaibatsu' ? 'group' : 'firm', 0.25)));
    } else {
      const kind: RBiz['kind'] = opt.solo || total < 3e7 ? 'solo' : 'firm';
      r.biz.push(seedBiz(core, r, r.fav[0], total, kind, kind === 'solo' ? 0 : 0.15));
    }
  }
  // ---- 不動産（自己資金は配分の額、残りは不動産ローン）
  if (mix.es > 0) {
    let eq = nw * mix.es;
    const ltv = r.tier === 'estate' || r.tier === 'large' ? 0.55 : 0.4;
    for (let k = 0; k < 12 && eq > nw * mix.es * 0.08; k++) {
      const p = proposeProp(core, r, Math.min(eq / (1 - ltv), (nw * mix.es) / (1 - ltv) * 0.6));
      if (!p) break;
      const own = p.price * (1 - ltv);
      if (own > eq * 1.15) continue;
      r.prop.push(p);
      const loan = p.price - own;
      if (loan > 0) r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: Math.round(loan), rate: Math.round((v.rate + 0.8 + (70 - r.ab.cred) / 40) * 100) / 100, pay: Math.ceil(loan / 360), kind: 'estate', prop: p.id });
      eq -= own;
    }
  }
  // ---- 株式（上位の銘柄に分ける。1社あたり発行済株式の5%まで）
  let stockBudget = nw * mix.st;
  if (stockBudget > 0) {
    const n = clamp(r.pr.nPos, 2, 16);
    const picks = pickStocks(core, r, n, new Set());
    const per = stockBudget / Math.max(1, picks.length);
    for (const x of picks) {
      const c = core.g.company(x.c.cid);
      if (!c) continue;
      const q = Math.floor(per / c.price);
      const qq = Math.min(q, Math.floor(c.shares * OWN_ONE * 0.6));
      if (qq <= 0) continue;
      r.pos.push({ cid: c.id, q: qq, cost: qq * c.price, d: core.day, hi: c.price });
      stockBudget -= qq * c.price;
    }
  }
  // ---- 投資信託・債券
  const fd = nw * mix.fd;
  if (fd > 0) {
    const wd = r.tier === 'foreign' ? 1 : r.style === 'index' ? 0.5 : 0.3;
    if (fd * (1 - wd) > 0) r.fund.push({ k: 'jp', u: fd * (1 - wd) / fundNav(v, 'jp'), cost: fd * (1 - wd) });
    if (fd * wd > 0) r.fund.push({ k: 'wd', u: fd * wd / fundNav(v, 'wd'), cost: fd * wd });
  }
  const bd = nw * mix.bd;
  if (bd > 1e5) r.bond.push({ face: Math.round(bd), cpn: v.y10, mat: core.day + 240 * (5 + Math.floor(core.rnd() * 6)), cost: Math.round(bd) });
  // ---- ベンチャー（活動中の会社の公表の評価額で持つ）
  if (mix.vc > 0 && core.g.vc) {
    const act = core.g.vc.active().filter((x) => x.mark > 0).sort(() => core.rnd() - 0.5).slice(0, 12);
    const per = nw * mix.vc / Math.max(1, act.length);
    for (const x of act) {
      const pps = x.mark / Math.max(1, x.shares);
      const amt = Math.min(per, x.mark * 0.08);
      if (amt < 1e5) continue;
      r.vc.push({ vid: x.id, sh: amt / pps, cost: amt, d: core.day - Math.floor(core.rnd() * 480) });
    }
  }
  // ---- 残りは現金と預金（純資産が目標になるよう合わせる）
  const sumAssets = (() => {
    let a = 0;
    for (const p of r.pos) { const c = core.g.company(p.cid); if (c) a += p.q * c.price; }
    for (const f of r.fund) a += f.u * fundNav(v, f.k);
    for (const b of r.bond) a += b.face;
    for (const p of r.prop) a += p.price;
    for (const b of r.biz) a += bizEquity(v, b) * b.own;
    for (const p of r.vc) { const x = core.g.vc?.co(p.vid); if (x) a += p.sh * x.mark / Math.max(1, x.shares); }
    return a;
  })();
  const debt = r.loans.reduce((a, l) => a + l.bal, 0);
  const rest = Math.max(0, nw - (sumAssets - debt));
  r.dep = Math.round(rest * (r.tier === 'rookie' ? 0.5 : 0.35));
  r.cash = Math.round(rest - r.dep);
  for (const p of r.pos) p.cost = Math.round(p.cost);
}

/** 主要30人を作る */
export function seedRoster(core: RCore): Rival[] {
  const out: Rival[] = [];
  for (const d of RIVAL_DEFS) {
    const id = `r${String(d.no).padStart(2, '0')}`;
    const r = skeleton(core, id, d);
    // 神崎は起業の準備中（事業はまだ持たない）。藤原はキッチンカー（個人事業）
    endow(core, r, d.nw, { noBiz: d.no === 1, solo: d.no === 5 });
    out.push(r);
  }
  // 初期の人間関係（ライバル同士）
  const link = (a: number, b: number, like: number, comp: number) => {
    const x = out.find((r) => r.no === a), y = out.find((r) => r.no === b);
    if (!x || !y) return;
    x.rr[y.id] = { like, comp }; y.rr[x.id] = { like, comp };
  };
  link(10, 30, -30, 90); link(8, 28, 10, 60); link(27, 1, -25, 45); link(6, 7, -10, 50); link(4, 12, 40, 10); link(3, 11, 30, 45);
  link(21, 22, 20, 20); link(25, 5, 35, 10); link(9, 29, 15, 40); link(6, 9, 5, 55); link(1, 3, 25, 50); link(14, 16, -20, 35);
  // 神崎はプレイヤーと同時期に起業するので、最初から競争意識がある
  const k = out.find((r) => r.no === 1); if (k) k.rel.comp = 45;
  return out;
}

const VOICES: Voice[] = ['polite', 'casual', 'rough', 'cool', 'gentle', 'energetic', 'blunt'];
const STYLES: Style[] = ['value', 'growth', 'contra', 'income', 'index', 'momentum', 'balanced', 'estate', 'business'];
const PERS = [['慎重', '堅実'], ['大胆', '楽観的'], ['冷静', '分析的'], ['社交的', '行動派'], ['負けず嫌い', '野心家'], ['温和', '粘り強い'], ['皮肉屋', '合理的'], ['熱血', '努力家']];
const SECS: SectorId[] = ['ai', 'semi', 'telecom', 'consumer', 'food', 'finance', 'realestate', 'industrial', 'pharma', 'logistics', 'energy', 'robotics', 'cyber', 'space', 'biotech'];

/** 新人（駆け出し・個人投資家・若手起業家）または開始資金に近い競争相手を作る */
export function rookie(core: RCore, tier: Tier, nw?: number, near = false): Rival {
  const rnd = () => core.rnd();
  const foreign = rnd() < 0.15;
  const nat = foreign ? Object.keys(FOREIGN_NM)[Math.floor(rnd() * Object.keys(FOREIGN_NM).length)] : 'JP';
  const f = rnd() < 0.45;
  let nm: string;
  for (let k = 0; ; k++) {
    nm = foreign ? FOREIGN_NM[nat][Math.floor(rnd() * FOREIGN_NM[nat].length)] : `${SURN[Math.floor(rnd() * SURN.length)]} ${(f ? GIVEN_F : GIVEN_M)[Math.floor(rnd() * 20)]}`;
    if (!core.st.list.some((r) => r.nm === nm) || k > 20) break;
  }
  const style = tier === 'young' ? 'business' : STYLES[Math.floor(rnd() * STYLES.length)];
  const pers = PERS[Math.floor(rnd() * PERS.length)];
  const fav = [SECS[Math.floor(rnd() * SECS.length)], SECS[Math.floor(rnd() * SECS.length)]].filter((x, i, a) => a.indexOf(x) === i) as SectorId[];
  const job = tier === 'young' ? '起業家' : JOBS[Math.floor(rnd() * JOBS.length)].job;
  const range = TIER[tier];
  const w = nw ?? Math.exp(Math.log(range.lo) + rnd() * (Math.log(range.hi) - Math.log(range.lo)));
  const age = tier === 'rookie' ? 20 + Math.floor(rnd() * 12) : 24 + Math.floor(rnd() * 22);
  const abil = (b: number) => clamp(Math.round(b + core.gauss() * 14), 10, 95);
  const id = `g${core.st.nid++}`;
  const d = {
    nm, age, nat, tier, job, title: tier === 'young' ? '新進の起業家' : near ? '同じ時期に投資を始めた投資家' : '新進の投資家', nw: w,
    pers, style, voice: VOICES[Math.floor(rnd() * VOICES.length)], fav, weak: ['焦り', '情報不足', '過信', '慎重すぎる'][Math.floor(rnd() * 4)],
    prof: tier === 'young' ? `${SECTOR_MAP[fav[0]]?.name ?? '新しい分野'}で事業を始めた起業家。` : `${job}として働きながら投資をしている。${SECTOR_MAP[fav[0]]?.name ?? ''}の銘柄に関心がある。`,
    bio: foreign ? '海外から日本の市場に挑戦しに来た。' : '最近になって頭角を現してきた新顔。', goal: ['資産1億円', '自分の会社を持つ', '早期退職', '家族を楽にする'][Math.floor(rnd() * 4)],
    ab: { inv: abil(48), mgmt: abil(48), nego: abil(48), info: abil(50), risk: abil(55), judge: abil(50), pat: abil(50), amb: abil(60), cred: abil(50), soc: abil(55) }, f,
  };
  const r = skeleton(core, id, d);
  endow(core, r, w, { solo: tier === 'young' && w < 3e7 });
  return r;
}

/** 後継者（引退した人の事業と資産を引き継ぐ） */
export function heirOf(core: RCore, old: Rival): Rival {
  const f = core.rnd() < 0.5;
  const sur0 = old.nm.includes(' ') ? old.nm.split(' ')[0] : old.nm.split('・').pop()!;
  const given = (f ? GIVEN_F : GIVEN_M)[Math.floor(core.rnd() * 20)];
  const nm = old.nat === 'JP' ? `${sur0} ${given}` : `${old.nm.split('・')[0]}・ジュニア`;
  const id = `g${core.st.nid++}`;
  const r = skeleton(core, id, {
    nm, age: Math.max(25, old.age - 28 - Math.floor(core.rnd() * 8)), nat: old.nat, tier: old.tier, job: old.job, title: `${old.title.replace(/会長|社長|代表|CEO|理事長/, '')}（二代目）`.replace('（二代目）（二代目）', '（三代目）'), nw: 0,
    pers: core.rnd() < 0.5 ? ['改革派', '野心家'] : ['慎重', '真面目'], style: old.style, voice: core.rnd() < 0.5 ? 'polite' : 'cool', fav: old.fav, weak: '経験不足',
    prof: `${old.nm}の事業を引き継いだ後継者。`, bio: `${old.nm}のもとで経営を学んできた。`, goal: '先代を超える', ab: { ...old.ab, judge: clamp(old.ab.judge - 15, 20, 90), pat: clamp(old.ab.pat - 10, 20, 90), amb: clamp(old.ab.amb + 10, 20, 95) }, f,
  });
  r.from = old.id;
  return r;
}
