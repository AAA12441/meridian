// 長期シミュレーション：プレイスタイル別に1・5・10・20・30年のキャリアと資産を比較する
// 実行：CAREER_LONG=1 npx vitest run tests/career_long.test.ts（結果は docs/sim/career_long.json）
// CAREER_YEARS=10 で年数を短縮できる
import { test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { JOB_MAP, type Field } from '../src/engine/career/jobs';
import { COURSE_DEFS, COURSE_MAP } from '../src/engine/career/courses';
import { CERT_MAP, type CertId } from '../src/engine/career/certs';
import type { SkillId } from '../src/engine/career/skills';

const ENV: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
type Style = 'stay' | 'it' | 'fin' | 'mgmt' | 'school' | 'side' | 'invest' | 'conv' | 'fire';
const NAME: Record<Style, string> = {
  stay: '学習せずに初級職を継続', it: 'IT専門職を目指す', fin: '金融専門職を目指す', mgmt: '管理職を目指す', school: '大学（夜間）に進学して金融職へ',
  side: '副業中心', invest: 'IT職＋給与の30%を積立投資', conv: 'IT職＋給与でコンビニ経営', fire: '積立投資→経済的自立で退職',
};
const PATH: Record<string, SkillId[]> = {
  it: ['itbasic', 'prog', 'network', 'db', 'cloud', 'security', 'stats', 'math', 'data', 'ai', 'pm'],
  fin: ['finance', 'office', 'accounting', 'invest', 'law', 'econ', 'corpfin', 'math', 'stats', 'risk', 'negotiation'],
  mgmt: ['comm', 'sales', 'leadership', 'office', 'accounting', 'pm', 'finance', 'corpfin', 'negotiation', 'mgmt'],
  side: ['office', 'comm', 'design', 'itbasic', 'prog', 'video', 'english', 'stats', 'data'],
};
const FIELDS: Record<string, Field[] | null> = { it: ['it', 'consulting', 'exec'], fin: ['finance', 'legal', 'exec'], mgmt: ['retail', 'exec', 'consulting', 'logistics', 'hospitality'], side: null };
const CERTS: Record<string, CertId[]> = { it: ['itp', 'fe', 'na', 'ap', 'ca', 'da', 'aie', 'np', 'sp'], fin: ['fp', 'sec', 'bk', 'cfa', 'bm'], mgmt: ['bm', 'pmp', 'mc', 'bk'], side: ['itp', 'web', 'eng'] };

function pathOf(s: Style) { return s === 'fin' ? 'fin' : s === 'mgmt' ? 'mgmt' : s === 'side' ? 'side' : 'it'; }

function policy(g: Game, style: Style) {
  const c = g.career, st = c.st;
  const p = pathOf(style);
  if (style === 'fire' && st.mode === 'retired') return;
  // 学習
  if (style !== 'stay') {
    const want = style === 'side' ? 1 : 2;
    for (const sk of PATH[p]) {
      if (st.courses.length >= want) break;
      const lv = c.level(sk);
      const cs = COURSE_DEFS.filter((x) => (x.gains[sk] ?? 0) >= 0.5 && x.cap > lv + 2 && c.courseEff(x) >= 0.75 && !st.courses.some((e) => e.id === x.id) && x.cost <= g.s.cash * 0.3)
        .sort((a, b) => a.cap - b.cap)[0];
      if (cs) c.enroll(cs.id);
    }
    // 資格対策講座：次に狙う資格の対策講座を1つ受ける
    const nextCert = CERTS[p].find((id) => !c.hasCert(id) && !c.certElig(CERT_MAP[id]).length && c.readiness(CERT_MAP[id]).ratio > 0.8);
    if (nextCert && st.courses.length < 3 && !st.done.some((d) => d.id === `p_${nextCert}`) && !st.courses.some((e) => e.id === `p_${nextCert}`) && COURSE_MAP[`p_${nextCert}`].cost < g.s.cash * 0.3) c.enroll(`p_${nextCert}`);
    for (const id of CERTS[p]) {
      const ct = CERT_MAP[id];
      if (c.hasCert(id) || st.exams.some((x) => x.id === id) || c.certElig(ct).length) continue;
      if (c.readiness(ct).expect >= ct.pass + 4 && ct.fee < g.s.cash * 0.2) c.registerExam(id);
    }
  }
  // 就職・転職：その系統で月給の高い求人へ
  const cur = c.monthlyPay();
  const tenure = st.job ? g.day - st.job.start : 999;
  if (!st.job || (style !== 'stay' && tenure > 240 && g.day % 60 < 5)) {
    const f = FIELDS[p];
    const cands = st.listings.filter((l) => {
      const j = JOB_MAP[l.job];
      if (style === 'stay' && j.tier > 1) return false;
      if (style === 'mgmt' && j.track !== 'mgmt' && j.field !== 'exec' && cur > 0) return false;
      if (f && st.job && !f.includes(j.field) && cur > 260_000) return false;
      if (st.apps.some((a) => a.listing.id === l.id)) return false;
      // 目指す分野で一段上の職なら、一時的な減給も受け入れてキャリアを積む
      const curTier = st.job ? JOB_MAP[st.job.job].tier : 0;
      const inPath = style !== 'stay' && (f ? f.includes(j.field) : style === 'mgmt' ? j.track === 'mgmt' : true);
      return c.chance(l) > 0.2 && (l.base > cur * 1.08 || (inPath && j.tier > curTier && l.base > cur * 0.85 && (!st.job || !(f ?? []).includes(JOB_MAP[st.job.job].field) || j.tier > curTier)));
    }).sort((a, b) => JOB_MAP[b.job].tier - JOB_MAP[a.job].tier || b.base * c.chance(b) - a.base * c.chance(a));
    for (const l of cands.slice(0, 3)) c.apply(l.id);
  }
  const offers = st.apps.filter((a) => a.stage === 'offer').sort((a, b) => b.offer!.pay - a.offer!.pay);
  const better = (a: typeof offers[0]) => a.offer!.pay > cur * 1.05 || (st.job && JOB_MAP[a.listing.job].tier > JOB_MAP[st.job.job].tier) || !st.job;
  if (offers[0] && better(offers[0])) c.accept(offers[0].id, true);
  // 副業
  if (style === 'side') for (const gg of [...st.gigs].sort((a, b) => b.pay / b.hours - a.pay / a.hours)) if (st.active.length < 3 && !c.gigCheck(gg).length) c.acceptGig(gg.id);
  // コンビニ経営に回す
  if (style === 'conv' && g.s.conv.stores.length < 4) {
    const cost = g.conv.openCost('small', 'residential');
    if (g.s.cash > cost * 1.6) g.conv.openStore('small', 'residential', { initialStock: true, hireStaff: true, manager: true });
  }
  // 経済的自立で退職
  if (style === 'fire' && c.fiRatio().ratio >= 1 && st.job) c.retire();
}

function run(style: Style, years: number, seed: number) {
  const g = new Game(newState('normal', seed), new SeededRng(seed));
  g.guardMs = 0;
  const c = g.career;
  c.st.casual = false;
  c.applyTemplate(style === 'side' ? 'side' : style === 'stay' ? 'rest' : 'balance');
  if (style === 'stay') c.setSchedule({ self: null, auto: true });
  if (style === 'invest' || style === 'fire') g.funds.createPlan({ name: '給与30%', mode: 'income', pct: 30, incomeSrc: ['salary', 'bonus'], freq: 'payday', items: [{ t: 'fund', id: 'gac', w: 100 }], start: g.day + 1, onShort: 'partial', enabled: true });
  if (style === 'fire') c.setLiving(150_000);
  const marks = [1, 5, 10, 20, 30].filter((y) => y <= years);
  const out: any[] = [];
  let schoolTried = false;
  for (let d = 0; d < years * 240; d++) {
    for (let t = 0; t < 8; t++) g.step();
    if (style === 'school' && !schoolTried && c.st.job && d > 60) {
      // 働きながら夜間の大学（経営学部）へ
      if (!c.st.schoolApps.length) c.applySchool('eu_mgmt', 'evening');
      const a = c.st.schoolApps.find((x) => x.result === 'pass');
      if (a) { c.enrollSchool('eu_mgmt'); schoolTried = true; }
      if (c.st.schoolApps.some((x) => x.result === 'fail')) { c.st.schoolApps = []; }
    }
    if (d % 5 === 0) policy(g, style === 'school' ? (c.degreeLevel() >= 2 || !schoolTried ? 'fin' : 'stay') : style);
    const y = (d + 1) / 240;
    if (marks.includes(y)) {
      const top = Object.entries(c.levels()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}:${v}`);
      out.push({
        year: y, job: c.st.job ? JOB_MAP[c.st.job.job].name : c.st.mode, rank: c.rankName(), monthly: c.monthlyPay(),
        lifeGross: Math.round(c.st.totals.gross), sideTotal: Math.round(c.st.totals.side), edu: Math.round(c.st.totals.edu),
        assets: Math.round(g.totalAssets()), wageIdx: Math.round(c.wageIdx() * 100) / 100, cash: Math.round(g.s.cash), funds: Math.round(g.funds.assets()), stores: g.s.conv.stores.length,
        certs: c.st.certs.map((h) => h.id), degree: c.degreeName(), top, fi: Math.round(c.fiRatio().ratio * 100) / 100, jobs: c.st.history.length + (c.st.job ? 1 : 0),
      });
    }
  }
  return out;
}

test.skipIf(!ENV.CAREER_LONG)('プレイスタイル別の長期シミュレーション', () => {
  const years = Number(ENV.CAREER_YEARS ?? 30);
  const styles = (ENV.CAREER_STYLES?.split(',') ?? Object.keys(NAME)) as Style[];
  const res: Record<string, any> = {};
  for (const s of styles) {
    const t0 = Date.now();
    res[s] = { name: NAME[s], marks: run(s, years, 101) };
    const last = res[s].marks[res[s].marks.length - 1];
    console.log(s.padEnd(7), NAME[s].padEnd(20), `${((Date.now() - t0) / 1000).toFixed(0)}s`, JSON.stringify(last));
  }
  mkdirSync('docs/sim', { recursive: true });
  const file = ENV.CAREER_OUT ?? 'docs/sim/career_long.json';
  writeFileSync(file, JSON.stringify({ years, seed: 101, styles: res }, null, 1));
}, 6 * 60 * 60 * 1000);
