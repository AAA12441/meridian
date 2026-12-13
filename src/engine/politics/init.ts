// 政治の初期状態を作る（v30）。新しいゲーム・旧セーブとも、世界経済の準備（WorldEconomy.ensure）の中で1回だけ作る。
// ・実在のデータ（data_inst・data_parties）は「開始時点の状態」としてだけ使い、ここから先はゲーム内のシミュレーション。
// ・政党の資料がない国は、議席の構成を「勢力（推定）」で補う（政党名・支持率はゲーム内推定と明記）。
// ・同じシードからは同じ初期状態になる（乱数はこのシステム専用）。
import { SeededRng } from '../rng';
import { WORLD, WORLD_MAP } from '../wx/world/registry';
import { instDefs, POL_BASE, type InstDef } from './data_inst';
import { indepOf, leaderOf, partyRows, type PartyRow } from './data_parties';
import { hash01, vecOf } from './dims';
import { formGov } from './coalition';
import type { Chamber, Comp, Gov, Party, PCountry, PolState } from './types';

const MONTH = 20, YEAR = 240;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 'YYYY-MM' を基準月からの月数に */
export function monthsFromBase(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  const [by, bm] = POL_BASE.date.split('-').map(Number);
  return (y - by) * 12 + (m - bm);
}
export const dayOfYm = (start: number, ym: string | null) => (ym ? start + monthsFromBase(ym) * MONTH + 10 : null);

/** 一部改選の上院（改選の割合・間隔の年） */
const PARTIAL: Record<string, [number, number]> = { US: [1 / 3, 2], AR: [1 / 2, 2], JP: [1 / 2, 3], AU: [1 / 2, 3], BR: [1 / 2, 4], CL: [1 / 2, 4], PH: [1 / 2, 3], CZ: [1 / 3, 2], FR: [1 / 2, 3], IN: [1 / 3, 2], LR: [1 / 2, 3], PW: [1, 4], MX: [1, 6] };
/** 上院の前回の選挙（下院と時期が違う国） */
const UP_LAST: Record<string, string> = { JP: '2025-07', FR: '2026-09', CZ: '2026-10', IN: '2026-06', AR: '2025-10' };
/** 地域政党（小選挙区で地盤が集中する） */
const REGIONAL = new Set(['GB-SNP', 'GB-PC', 'GB-SF', 'GB-DUP', 'GB-_OTH', 'CA-BQ', 'IN-SP', 'IN-AITC', 'IN-DMK', 'IN-TDP', 'IN-JDU', 'ES-ERC', 'ES-JUNTS', 'ES-BILDU', 'ES-PNV', 'DE-SSW', 'MY-GPS', 'MY-_OTH', 'BE-NVA', 'BE-VB', 'BE-MR', 'BE-PSB', 'BE-LE', 'BE-VOORUIT', 'BE-CDV', 'IT-LEGA']);
/** 閣外協力（内閣に入らず政権を支える） */
const SUPPORT_ONLY = new Set(['JP-ISHIN', 'ES-ERC', 'ES-BILDU', 'ES-PNV', 'NO-SV', 'NO-R', 'NO-_OTH', 'KR-RKP', 'KR-PROG', 'CN-_UF', 'KP-_UF']);

export function compOf(d: InstDef): Comp {
  const f = new Set(d.feat);
  if (f.has('O') || d.rules === 'o') return 0;
  if (f.has('A') && !f.has('C')) return 0;
  if (f.has('J')) return 0;
  if (f.has('T') && !d.lo) return 0;
  if (d.rules === 'b' && !f.has('C')) return 0;
  if (f.has('D') || f.has('H') || f.has('T') || d.rules === 'l' || d.rules === 'b') return 1;
  return 2;
}

/** 推定の勢力の政策の位置（国の地域・所得から決める。ゲーム独自の値） */
function centerOf(iso: string): [number, number, number, number, number] {
  const w = WORLD_MAP[iso];
  const reg = w?.region ?? 'af';
  const rich = (w?.gdpPc ?? 3000) > 20000;
  const s0 = reg === 'me' || reg === 'af' || reg === 'sa' ? 0.9 : reg === 'eu' ? -0.1 : reg === 'la' ? 0.3 : reg === 'na' || reg === 'oc' ? 0.2 : 0.6;
  return [
    (rich ? 0.4 : -0.2) + hash01(iso, 1) * 0.6,
    s0 + hash01(iso, 2) * 0.4,
    0.4 + hash01(iso, 3) * 0.5,
    reg === 'eu' ? 1.0 : 0.4 + hash01(iso, 4) * 0.2,
    0.5 + hash01(iso, 5) * 0.4,
  ].map((x) => Math.round(clamp(x, -2, 2) * 10) / 10) as [number, number, number, number, number];
}

function basisOf(p: readonly number[]): string[] {
  const [e, s, n, g, d] = p;
  const b: string[] = [];
  if (e <= -0.6) b.push('労働組合・勤労者');
  if (e >= 0.8) b.push('企業経営者・自営業');
  if (s >= 1.0) b.push('地方・伝統的な価値観の層');
  if (s <= -0.9) b.push('都市部・若年層');
  if (n >= 1.3) b.push('国内産業・自国優先を求める層');
  if (n <= -0.9) b.push('国際派・輸出産業');
  if (g >= 1.5) b.push('環境団体');
  if (d >= 1.4) b.push('安全保障を重視する層');
  if (!b.length) b.push('中間層・無党派層');
  return b.slice(0, 3);
}

function mkParty(iso: string, id: string, r: Partial<Party> & { p: Party['p']; ja: string }): Party {
  return {
    id, iso, ja: r.ja, abbr: r.abbr ?? r.ja.slice(0, 2), founded: r.founded ?? 0,
    src: r.src ?? 'est', bloc: r.bloc ?? false, p: r.p, sup: r.sup ?? 1, base: r.sup ?? 1, sup0: r.sup ?? 1, geo: r.geo ?? 0,
    cash: r.cash ?? 50, coh: r.coh ?? 0.75, alive: true, leaders: 0, zero: 0,
    ...(r.born != null ? { born: r.born } : {}), ...(r.from?.length ? { from: r.from } : {}), ...(r.seat0 ? { seat0: r.seat0 } : {}),
  };
}
/** 政党の正式名称と色（保存せずに初期データ・id から作る） */
let REAL: Map<string, { name: string; color: string }> | null = null;
const realOf = (id: string) => (REAL ??= new Map(partyRows().map((r) => [`${r.iso}-${r.code}`, { name: r.name, color: r.color }]))).get(id);
export function partyName(p: Party): string {
  if (p.src === 'gen') return `${p.ja}（ゲーム内で結成された政党）`;
  return realOf(p.id)?.name ?? p.ja;
}
export function partyColor(p: Party): string { return realOf(p.id)?.color ?? colorOf(p.id); }
export function colorOf(id: string): string {
  const h = Math.round((hash01(id, 9) + 1) * 180) % 360;
  const l = 38 + Math.round((hash01(id, 10) + 1) * 8);
  return `hsl(${h} 55% ${l}%)`;
}

function chamberOf(k: 'lo' | 'up', d: NonNullable<InstDef['lo']>, start: number, last: string | null, next: string | null, iso: string): Chamber {
  const elected = d.sys !== 'ap';
  // 上院の改選が下院と別の時期の国（開発時に確認した前回の上院選挙）
  if (k === 'up' && UP_LAST[iso]) last = UP_LAST[iso];
  const ld = dayOfYm(start, last);
  let nd = dayOfYm(start, next);
  const term = d.term || 4;
  const part = k === 'up' ? PARTIAL[iso] : undefined;
  if (k === 'up' && elected) {
    if (part) nd = (ld ?? start - YEAR) + Math.round(part[1] * YEAR);
    else nd = (ld ?? start) + term * YEAR;
  }
  if (elected && nd !== null) while (nd <= start) nd += (part ? part[1] : term) * YEAR;
  if (elected && nd === null) nd = start + Math.round((0.3 + (hash01(iso, k === 'lo' ? 11 : 12) + 1) / 2) * term * YEAR * 0.8);
  return {
    k, name: d.name, n: d.seats, sys: d.sys, term: d.term, power: d.power, seats: {}, ind: 0, vac: 0, prev: null,
    last: ld, next: elected ? nd : null, ...(part ? { part: part[0], every: Math.round(part[1] * YEAR) } : {}),
  };
}

/** 推定の勢力をつくる（政党ごとの資料がない国） */
function estParties(iso: string, d: InstDef, comp: Comp): Party[] {
  const c = centerOf(iso);
  const nonpart = d.feat.includes('N');
  const mk = (n: number, ja: string, abbr: string, p: number[], sup: number) =>
    mkParty(iso, `${iso}-E${n}`, { ja, abbr, p: p.map((x) => Math.round(clamp(x, -2, 2) * 10) / 10) as Party['p'], sup, src: 'est', bloc: true });
  if (comp === 0) {
    if (d.feat.includes('J') || d.feat.includes('T')) return d.lo ? [mk(1, '軍・暫定政府を支持する勢力（推定）', '政府派', [c[0] - 0.3, c[1] + 0.3, c[2] + 0.6, c[3] * 0.5, c[4] + 0.8], 70), mk(2, 'その他の勢力（推定）', 'その他', [c[0], c[1] - 0.3, c[2] - 0.3, c[3], c[4] - 0.5], 30)] : [];
    return [];
  }
  if (nonpart) return [mk(1, '政府を支持する議員（無党派・推定）', '政府派', c, 55), mk(2, '政府に批判的な議員（無党派・推定）', '批判派', [c[0] - 0.4, c[1] - 0.3, c[2], c[3], c[4] - 0.3], 45)];
  if (comp === 1) {
    const lead = (hash01(iso, 21) + 1) / 2;
    return [
      mk(1, '支配政党（推定）', '支配党', [c[0] - 0.2, c[1] + 0.3, c[2] + 0.5, c[3] * 0.6, c[4] + 0.6], 62 + lead * 15),
      mk(2, '野党（推定）', '野党', [c[0] + 0.5, c[1] - 0.6, c[2] - 0.6, c[3] + 0.3, c[4] - 0.4], 25 - lead * 8),
      mk(3, 'その他の勢力（推定）', 'その他', [c[0] - 0.6, c[1] + 0.2, c[2] + 0.2, c[3], c[4]], 13 - lead * 7),
    ];
  }
  const a = (hash01(iso, 22) + 1) / 2, b = (hash01(iso, 23) + 1) / 2;
  const right = c[0] >= 0.1;
  return [
    mk(1, '勢力A（開始時の与党・推定）', '勢力A', c, 34 + a * 10),
    mk(2, '勢力B（開始時の第一野党・推定）', '勢力B', [c[0] + (right ? -1.0 : 1.0), c[1] + (right ? -0.6 : 0.4), c[2] - 0.3, c[3] + (right ? 0.4 : -0.2), c[4] - 0.3], 26 + b * 8),
    mk(3, '勢力C（開始時の第二野党・推定）', '勢力C', [c[0] + (right ? -1.5 : 1.4), c[1] - 0.8, c[2] - 0.6, c[3] + 0.7, c[4] - 0.6], 9 + a * 5),
    mk(4, '民族・地方の勢力（推定）', '地方勢力', [c[0], c[1] + 0.6, c[2] + 1.0, c[3] * 0.5, c[4] + 0.4], 8 + b * 4),
    mk(5, 'その他の小政党（推定）', 'その他', [c[0] - 0.3, c[1] - 0.2, c[2], c[3] + 0.3, c[4] - 0.2], 6),
  ];
}

/** 議席の割合から支持率（ゲーム内推定）を作る：小選挙区の上乗せを割り引く */
function supFromSeats(ps: Party[], seats: Record<string, number>, sys: string): void {
  const k = sys === 'fp' || sys === 'bv' || sys === 'tr' || sys === 'av' ? 0.7 : sys === 'mp' ? 0.85 : 0.97;
  const tot = ps.reduce((a, p) => a + (seats[p.id] ?? 0), 0) || 1;
  let s = 0;
  for (const p of ps) { p.sup = Math.pow(Math.max(0.3, (seats[p.id] ?? 0) / tot * 100), k); s += p.sup; }
  for (const p of ps) { p.sup = Math.round(p.sup / s * 1000) / 10; p.base = p.sup0 = p.sup; }
}

function distribute(ch: Chamber, ps: Party[], shares: number[]): void {
  const free = ch.n - ch.ind - ch.vac;
  const tot = shares.reduce((a, x) => a + x, 0) || 1;
  let used = 0;
  ps.forEach((p, i) => { const n = Math.floor(free * shares[i] / tot); if (n > 0) ch.seats[p.id] = n; used += n; });
  for (let i = 0; used < free && ps.length; i = (i + 1) % ps.length) { ch.seats[ps[i].id] = (ch.seats[ps[i].id] ?? 0) + 1; used++; }
}

export function newPol(seed: number, day: number, econ: (iso: string) => [number, number, number, number]): PolState {
  const r = new SeededRng((seed ^ 0x706f6c) >>> 0 || 7);
  const st: PolState = { v: 1, rs: r.s, start: day, last: day, nid: 1, base: POL_BASE.date, c: {}, p: {}, laws: [], sent: {}, feed: [], live: null, top: [], fx: {} };
  const rows = partyRows();
  for (const w of WORLD) {
    const d = instDefs().find((x) => x.iso === w.iso);
    if (!d) continue;
    const comp = compOf(d);
    const ch: Chamber[] = [];
    if (d.lo) ch.push(chamberOf('lo', d.lo, day, d.lastLo, d.nextLo, d.iso));
    if (d.up) ch.push(chamberOf('up', d.up, day, d.lastLo, null, d.iso));
    const mine: PartyRow[] = rows.filter((x) => x.iso === d.iso);
    let ps: Party[];
    const ind = indepOf(d.iso);
    if (mine.length) {
      ps = mine.map((x) => mkParty(d.iso, `${d.iso}-${x.code}`, {
        name: x.name, ja: x.ja, abbr: x.abbr, color: x.color, founded: x.founded, src: 'real', bloc: x.bloc, p: x.p,
        geo: REGIONAL.has(`${d.iso}-${x.code}`) ? 0.75 : 0, seat0: { lo: x.lo, up: x.up },
      }));
      for (const c of ch) {
        c.ind = c.k === 'lo' ? ind.loI : ind.upI; c.vac = c.k === 'lo' ? ind.loV : ind.upV;
        mine.forEach((x) => { const n = c.k === 'lo' ? x.lo : x.up; if (n > 0) c.seats[`${d.iso}-${x.code}`] = n; });
        // 合計が定数と合わない分は「無所属・内訳不明」で調整する（資料の端数・会派の移動）
        const s = Object.values(c.seats).reduce((a, v) => a + v, 0) + c.ind + c.vac;
        if (s !== c.n) c.ind = Math.max(0, c.ind + c.n - s);
        if (Object.values(c.seats).reduce((a, v) => a + v, 0) + c.ind + c.vac > c.n) { c.ind = 0; c.vac = 0; c.n = Object.values(c.seats).reduce((a, v) => a + v, 0); }
      }
      const lo = ch.find((c) => c.k === 'lo');
      supFromSeats(ps, lo ? lo.seats : {}, lo?.sys ?? 'pr');
    } else {
      ps = estParties(d.iso, d, comp);
      const tot = ps.reduce((a, p) => a + p.sup, 0) || 1;
      for (const p of ps) { p.sup = Math.round(p.sup / tot * 1000) / 10; p.base = p.sup0 = p.sup; }
      for (const c of ch) {
        if (!ps.length || c.sys === 'ap' && comp === 0) { c.ind = c.n; continue; }
        if (c.sys === 'ap' || c.sys === 'in') c.ind = Math.round(c.n * (c.sys === 'ap' ? 0.5 : 0.2));
        distribute(c, ps, ps.map((p, i) => Math.pow(p.sup, i === 0 ? 1.15 : 1)));
      }
    }
    for (const p of ps) st.p[p.id] = p;
    const e = econ(d.iso);
    const gov = initGov(d, comp, ps, ch);
    const pc: PCountry = {
      iso: d.iso, comp, feat: d.feat, q: d.q, ch,
      pres: d.pres ? { term: d.pres.term, sys: d.pres.sys, last: dayOfYm(day, d.lastPres), next: null } : null,
      gov, pol: [], appr: Math.round((comp === 2 ? 44 + hash01(d.iso, 31) * 8 : 55 + hash01(d.iso, 31) * 10) * 10) / 10, mood: 50, unc: 0.15,
      want: [0, 0, 0, 0, 0], ev: [], govs: [], els: [], sh: [], talks: null, budgetY: -1,
      congress: comp === 0 ? day + Math.round((1 + (hash01(d.iso, 32) + 1) * 1.5) * YEAR) : null, ref: null, exp: null, pulse: null, note: '',
    };
    if (pc.pres) {
      const last = pc.pres.last ?? day - YEAR;
      let nx = last + pc.pres.term * YEAR;
      while (nx <= day) nx += pc.pres.term * YEAR;
      pc.pres.next = nx;
    }
    // 政権が確認できなかった国は、議席から連立交渉の結果を推定する
    if (gov.est && comp >= 1 && ps.length) {
      const g2 = formGov(pc, st.p, r, day, true);
      if (g2) Object.assign(gov, g2, { est: true, hosName: gov.hosName, hogName: gov.hogName });
    }
    pc.pol = policyOf(pc, st.p, d.iso);
    pc.want = wantOf(ps);
    pc.govs.push({ d0: gov.since, d1: null, parties: [...gov.parties], kind: gov.kind, label: govLabel(pc, st.p), e0: e, e1: null, end: '' });
    pc.ev.push({ d: day, k: 'start', t: `ゲーム開始時点（${POL_BASE.label}）の政治の状況：${govLabel(pc, st.p)}${d.q === 'E' ? '（資料が乏しく、一部はゲーム内の推定）' : ''}`, imp: 1, tone: 'neu' });
    st.c[d.iso] = pc;
  }
  st.rs = r.s;
  return st;
}

function initGov(d: InstDef, comp: Comp, ps: Party[], ch: Chamber[]): Gov {
  const L = leaderOf(d.iso);
  const f = new Set(d.feat);
  const g: Gov = { kind: 'single', parties: [], support: [], since: 0, pres: null, presSince: null, hosName: L?.hos ?? '', hogName: L?.hog ?? '', est: false, leaders: 0 };
  const core = ps.filter((p) => ps.length && rowsRole(p) === 'g');
  const part = ps.filter((p) => rowsRole(p) === 'c');
  const unknown = ps.some((p) => rowsRole(p) === '?');
  if (comp === 0) {
    g.kind = f.has('O') ? 'party' : f.has('J') ? 'junta' : f.has('T') ? 'transit' : 'monarch';
    g.parties = ps.length && f.has('O') ? [ps[0].id] : [];
    return g;
  }
  if (f.has('X')) { g.kind = 'council'; g.parties = ps.filter((p) => rowsRole(p) === 'g').map((p) => p.id); return g; }
  if (f.has('N')) { g.kind = 'nonpart'; g.parties = ps.length ? [ps[0].id] : []; return g; }
  if (!core.length) {
    if (unknown || ps.length) { g.est = true; g.parties = ps.length ? [ps[0].id] : []; }
  } else {
    g.parties = [core[0].id, ...part.filter((p) => !SUPPORT_ONLY.has(p.id)).map((p) => p.id)];
    g.support = part.filter((p) => SUPPORT_ONLY.has(p.id)).map((p) => p.id);
  }
  if (f.has('R') || f.has('S')) { g.pres = g.parties[0] ?? null; g.presSince = 0; }
  const lo = ch.find((c) => c.k === 'lo');
  if (lo) {
    const s = g.parties.reduce((a, id) => a + (lo.seats[id] ?? 0), 0);
    g.kind = g.parties.length > 1 ? (s > lo.n / 2 ? 'coal' : 'minority') : s > lo.n / 2 ? 'single' : 'minority';
  }
  return g;
}
const ROLE = new Map<string, string>();
function rowsRole(p: Party): string {
  if (!ROLE.size) for (const r of partyRows()) ROLE.set(`${r.iso}-${r.code}`, r.role);
  return ROLE.get(p.id) ?? (p.src === 'est' ? (/E1$/.test(p.id) ? 'g' : 'o') : 'o');
}

/** 政権の政策（内閣の政党の議席で重み付けした平均＝連立の妥協） */
export function policyOf(pc: PCountry, P: Record<string, Party>, iso: string): number[] {
  const lo = pc.ch.find((c) => c.k === 'lo');
  const ids = pc.gov.parties.filter((id) => P[id]);
  if (!ids.length) return vecOf(centerOf(iso), iso);
  const w = ids.map((id) => Math.max(1, lo?.seats[id] ?? P[id].sup));
  const tot = w.reduce((a, x) => a + x, 0);
  const vs = ids.map((id) => vecOf(P[id].p, id));
  return vs[0].map((_, i) => Math.round(vs.reduce((a, v, j) => a + v[i] * w[j], 0) / tot));
}
export function wantOf(ps: Party[]): [number, number, number, number, number] {
  const tot = ps.reduce((a, p) => a + (p.alive ? p.sup : 0), 0) || 1;
  const o = [0, 0, 0, 0, 0];
  for (const p of ps) if (p.alive) for (let i = 0; i < 5; i++) o[i] += p.p[i] * p.sup / tot;
  return o.map((x) => Math.round(x * 100) / 100) as [number, number, number, number, number];
}

export const GOV_KIND_NAME: Record<string, string> = {
  single: '単独過半数政権', coal: '連立政権', minority: '少数与党政権', grand: '大連立政権', caretaker: '暫定政権（組閣中）', party: '一党支配', monarch: '君主制の政府',
  junta: '軍事政権', council: '合議制（主要政党が閣僚を分担）', nonpart: '無党派の政府', transit: '暫定・移行政府',
};
export function govLabel(pc: PCountry, P: Record<string, Party>): string {
  const g = pc.gov;
  const names = g.parties.map((id) => P[id]?.abbr ?? id);
  const kind = GOV_KIND_NAME[g.kind] ?? g.kind;
  if (g.kind === 'monarch' || g.kind === 'junta' || g.kind === 'transit') return kind;
  if (!names.length) return kind;
  // 大統領制：行政は大統領の政党。議会の多数派と違えば「ねじれ（分割政府）」
  if (pc.feat.includes('R') && g.pres && (g.kind === 'minority' || g.kind === 'single' || g.kind === 'coal')) {
    const lo = pc.ch.find((c) => c.k === 'lo');
    const own = lo ? g.parties.reduce((a, id) => a + (lo.seats[id] ?? 0), 0) : 0;
    const maj = lo ? Math.floor((lo.n - lo.vac) / 2) + 1 : 0;
    return `大統領：${P[g.pres]?.abbr ?? names[0]}${lo ? (own >= maj ? '（議会も与党が多数）' : '（議会は野党が多数・ねじれ）') : ''}`;
  }
  return `${kind}（${names.join('・')}）`;
}

export { clamp, MONTH, YEAR };
