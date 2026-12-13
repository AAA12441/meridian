// 政治家の画面・アドバイザー用の読み取り（状態を変えない・乱数を使わない）
// ・架空の人物の学歴・前職・生成前の経歴は人物 id から決まる（保存しない）。実在の人物には作らない
// ・経済指標は在任中の国全体の値で、指導者個人の成果・責任を示すものではない
import type { PCountry, PolState } from '../types';
import type { LRec, OfficeKey, Person, PeopleState } from './types';
import { FAC_DEFS, OFFICE_SHORT, execOffice, gdpRank, hosTerm, cbRule, isMonarchy, officeTitle, regimeOf, REALM } from './rules';
import { abilities, ageOf, candScore, holdings, nameOf } from './sim';
import { AXIS_SHORT, LAW_MAP } from '../dims';
import { realOf } from './data_real';

const YEAR = 240;
const hash = (s: string, k: number) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** 暦の年月（基準日 2026年12月 からの換算。ゲーム開始前の出来事の表示に使う） */
export function calOf(st: PolState, d: number): { y: number; m: number } {
  const t = 2026 * 12 + 11 + Math.floor((d - st.start) / 20);
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
}
export const yearsOf = (d: number) => Math.round(d / YEAR * 10) / 10;

export const KIND_LABEL: Record<Person['s'], string> = { r: '実在の人物（基準日時点）', g: 'ゲーム内の架空の人物', u: '基準日時点の資料なし' };
export const STATUS_LABEL: Record<Person['st'], string> = { a: '現役', o: '政界を離れている（復帰の可能性あり）', r: '引退', d: '死去（ゲーム内の架空の出来事）' };

// ---------- 経歴 ----------
const TIER_STEP_COMP = ['地方議員・党の地方組織で活動', '国会議員に初当選', '党の要職・副大臣などを歴任', '大臣・党の幹部を歴任'];
const TIER_STEP_ONE = ['地方の党・行政機関で勤務', '地方の党委員会の幹部', '党の中央委員', '党の最高指導部（政治局など）の一員'];
const TIER_STEP_MON = ['王族・政府の役職で活動', '政府の顧問', '政府の要職', '政府の要職を歴任'];
const EDU = ['法学', '経済学', '政治学', '国際関係論', '経営学', '工学', '公共政策', '歴史学', '医学', '農学', '社会学', '物理学'];
const JOB = ['弁護士', '地方公務員', '会社員', '企業経営者', '労働組合の役員', '教員', '医師', '記者', '中央官庁の職員', 'シンクタンクの研究員', 'NGOの職員', '議員秘書'];
const JOB_ONE = ['地方の行政機関の職員', '国有企業の管理職', '党の青年組織の幹部', '大学の研究者', '技術者', '軍の幹部'];
const JOB_TECH = ['中央銀行の職員', '財務省の職員', '国際機関のエコノミスト', '大学の経済学の教授', '金融機関のエコノミスト'];
const stepsFor = (pc: PCountry | undefined, iso: string) => (pc?.comp === 0 ? TIER_STEP_ONE : isMonarchy(iso) && pc?.feat.includes('A') ? TIER_STEP_MON : TIER_STEP_COMP);

export interface CarLine { d: number; t: string; pre?: boolean }
/** 経歴の行（生成前の経歴は段階から作る。年齢と矛盾しない日付にする） */
export function careerLines(st: PolState, p: Person): CarLine[] {
  const pc = st.c[p.c];
  const out: CarLine[] = [];
  const first = p.car.find((x) => x[1] !== 'hist' && x[1] !== 'tech');
  for (const [d, k, x] of p.car) {
    if (k === 'hist' || k === 'tech') {
      const tier = Number(x ?? 0);
      const until = first ? first[0] : st.start;
      const span = Math.max(1, until - d);
      if (k === 'tech') { out.push({ d, t: `${JOB_TECH[Math.floor(hash(`${p.c}${p.i}`, 5) * JOB_TECH.length)]}として勤務`, pre: true }); continue; }
      const steps = stepsFor(pc, p.c);
      for (let i = 0; i <= Math.min(3, tier); i++) out.push({ d: Math.round(d + span * (i / (tier + 1)) * (0.9 + hash(`${p.i}`, i) * 0.1)), t: steps[i], pre: true });
      continue;
    }
    out.push({ d, t: carText(st, p, k, x) });
  }
  if (p.st !== 'a' && p.r !== undefined && !p.car.some((c) => c[0] === p.r && c[1] === 'out')) out.push({ d: p.r, t: p.st === 'd' ? `死去（${p.rs ?? ''}）` : `政界を引退（${p.rs ?? ''}）` });
  return out.sort((a, b) => a.d - b.d);
}
function carText(st: PolState, p: Person, k: string, x?: string): string {
  const off = (o: string) => officeTitle(p.c, o as OfficeKey);
  if (k === 'mp') return st.c[p.c]?.comp === 0 ? '地方の党委員会の幹部に' : '国会議員に初当選';
  if (k === 'cad') return st.c[p.c]?.comp === 0 ? '党の中央委員に' : '党の要職に就任';
  if (k === 'top') return st.c[p.c]?.comp === 0 ? '党の最高指導部の一員に' : '党の幹部・大臣の経験を重ね、指導者の候補に';
  if (k === 'pl') return `${st.p[x ?? '']?.ja ?? '政党'}の党首に就任`;
  if (k === '-pl') return `党首を退任（${x ?? ''}）`;
  if (k === 'move') return `${st.p[x ?? '']?.ja ?? '別の政党'}に移る`;
  if (k === 'out') return `政界を離れる（${x ?? ''}）`;
  if (k === 'back') return '政界に復帰';
  if (k === 're') return `${off(x ?? '')}に再任`;
  if (k === 'el') {
    const [kind, a, b] = (x ?? '').split(':');
    if (kind === 'pres') return a === 'w' ? `大統領選挙で当選（得票率 ${b}%）` : `大統領選挙で落選（得票率 ${b}%）`;
    return `議会選挙で党を率いる（${a}議席・${Number(b) > 0 ? '+' : ''}${b}）`;
  }
  if (k.startsWith('-')) return `${off(k.slice(1))}を退任（${x ?? ''}）`;
  if (k in OFFICE_SHORT) return `${off(k)}に就任${x ? `（${x}）` : ''}`;
  return k;
}

/** 学歴・前職（架空の人物だけ。人物 id から決まるゲーム内の設定） */
export function bioOf(st: PolState, p: Person): { edu: string; job: string } | null {
  if (p.s !== 'g') return null;
  const k = `${p.c}${p.i}`;
  const one = st.c[p.c]?.comp === 0;
  const jobs = p.tech ? JOB_TECH : one ? JOB_ONE : JOB;
  return { edu: `大学で${EDU[Math.floor(hash(k, 1) * EDU.length)]}を専攻`, job: jobs[Math.floor(hash(k, 2) * jobs.length)] };
}

// ---------- 人物 ----------
export interface OfficeView { o: OfficeKey; title: string; d: number; e: number | null; n: number; ac: boolean }
export function officesOf(pp: PeopleState, p: Person): OfficeView[] {
  const out: OfficeView[] = [];
  for (const iso of [p.c, ...(p.c === 'GB' ? [...REALM] : [])]) {
    const offs = pp.o[iso];
    if (!offs) continue;
    for (const [o, of] of Object.entries(offs)) if (of && of.p === p.i && (iso === p.c)) out.push({ o: o as OfficeKey, title: officeTitle(iso, o as OfficeKey), d: of.d, e: of.e ?? null, n: of.n ?? 1, ac: !!of.ac });
  }
  return out;
}
export function factionName(pp: PeopleState, p: Person): string | null {
  if (!p.p || !p.f) return null;
  const f = pp.fc[p.p]?.find((x) => x.i === p.f);
  return f ? FAC_DEFS[f.k].name : null;
}
/** 人物の記録（就任・退任・成立した法案・在任中の指標） */
export function recordsOf(pp: PeopleState, p: Person): LRec[] {
  return (pp.h[p.c] ?? []).filter((x) => x.p === p.i);
}
export const lawLabel = (k: string) => LAW_MAP[k]?.name ?? k;

export interface PersonView {
  p: Person; name: string; kind: string; status: string; age: number | null; birth: string; sex: string;
  party: string | null; partyId: string | null; faction: string | null;
  offices: OfficeView[]; partyLead: string[]; career: CarLine[]; bio: { edu: string; job: string } | null;
  stance: { axis: string; v: number }[] | null; abil: ReturnType<typeof abilities>; recs: LRec[]; laws: string[];
  approval: [number, number][]; realNote: string | null;
}
export function personView(st: PolState, id: number): PersonView | null {
  const pp = st.pp;
  const p = pp?.p[id];
  if (!pp || !p) return null;
  const day = st.last;
  const age = p.st === 'd' && p.r !== undefined ? ageOf(p, p.r) : ageOf(p, day);
  const cal = p.b === null ? null : calOf(st, p.b);
  const recs = recordsOf(pp, p);
  const laws = [...new Set(recs.flatMap((r) => r.law))];
  const real = p.s === 'r' ? realOf(p.k ?? '') : undefined;
  return {
    p, name: nameOf(p), kind: KIND_LABEL[p.s], status: STATUS_LABEL[p.st], age: age === null ? null : Math.floor(age),
    birth: cal ? (p.s === 'r' ? `${cal.y}年生まれ` : `${cal.y}年${cal.m}月生まれ（ゲーム内の設定）`) : '不明（公表資料で確認できず）',
    sex: p.x === 'm' ? '男性' : p.x === 'f' ? '女性' : '不明',
    party: p.p ? st.p[p.p]?.ja ?? null : null, partyId: p.p, faction: factionName(pp, p),
    offices: officesOf(pp, p), partyLead: Object.entries(pp.pl).filter(([, v]) => v.p === p.i).map(([k]) => st.p[k]?.ja ?? k),
    career: careerLines(st, p), bio: bioOf(st, p),
    stance: p.s === 'g' && p.v ? p.v.map((v, i) => ({ axis: AXIS_SHORT[i], v })) : null,
    abil: abilities(p), recs, laws, approval: p.sh ?? [],
    realNote: p.s === 'r' ? `${real?.note ? `${real.note}。` : ''}基準日（2026年12月）時点の公表資料による。能力・性格・個人の政策方針は付けていません。ゲーム開始後の出来事はすべてゲーム内の架空の出来事です` : p.s === 'u' ? '基準日時点の資料が見つからなかった役職です。名前・年齢は不明のまま表示します' : null,
  };
}

// ---------- 国 ----------
export interface OfficeRow { o: OfficeKey; title: string; p: Person | null; name: string; d: number; e: number | null; n: number; ac: boolean }
const ORDER: OfficeKey[] = ['hos', 'heir', 'vp', 'sec', 'hog', 'fin', 'econ', 'for', 'def', 'cb'];
export function officeRows(st: PolState, iso: string): OfficeRow[] {
  const pp = st.pp;
  if (!pp) return [];
  const offs = pp.o[iso] ?? {};
  return ORDER.filter((o) => offs[o]).map((o) => {
    const of = offs[o]!;
    const p = pp.p[of.p] ?? null;
    return { o, title: officeTitle(iso, o), p, name: nameOf(p ?? undefined), d: of.d, e: of.e ?? null, n: of.n ?? 1, ac: !!of.ac };
  });
}
/** 国の指導者（画面の見出し用。人物がいなければ従来の名前） */
export function leaderIds(st: PolState, pc: PCountry): { hos: number | null; hog: number | null; sec: number | null; ex: OfficeKey } {
  const offs = st.pp?.o[pc.iso] ?? {};
  return { hos: offs.hos?.p ?? null, hog: offs.hog?.p ?? null, sec: offs.sec?.p ?? null, ex: execOffice(pc.iso, pc.feat, pc.gov.pres === pc.gov.parties[0]) };
}
export function partyLeaders(st: PolState, iso: string): { party: string; abbr: string; p: Person | null; name: string; d: number; sup: number }[] {
  const pp = st.pp;
  if (!pp) return [];
  return Object.values(st.p).filter((x) => x.iso === iso && x.alive && !x.bloc).sort((a, b) => b.sup - a.sup).map((x) => {
    const v = pp.pl[x.id];
    const p = v && v.p > 0 ? pp.p[v.p] ?? null : null;
    return { party: x.id, abbr: x.abbr, p, name: p ? nameOf(p) : '選出中', d: v?.d ?? 0, sup: x.sup };
  });
}
export function factionsOf(st: PolState, party: string): { name: string; short: string; w: number; dw: number }[] {
  return (st.pp?.fc[party] ?? []).map((f) => ({ name: FAC_DEFS[f.k].name, short: FAC_DEFS[f.k].short, w: f.w, dw: f.w - f.w0 })).sort((a, b) => b.w - a.w);
}
/** 将来の指導者の候補（架空の人物だけ。点数は乱数なし。実在の人物は順位付けしない） */
export function successors(st: PolState, iso: string, n = 6): { p: Person; name: string; score: number; age: number | null; party: string }[] {
  const pp = st.pp;
  if (!pp) return [];
  const pc = st.c[iso];
  const lead = pc?.gov.parties[0];
  return Object.values(pp.p).filter((p) => p.c === iso && p.s === 'g' && p.st === 'a' && !p.tech && p.t >= 1 && !(['hos', 'hog', 'sec'] as string[]).some((o) => holdings(pp, p.i).includes(o)))
    .map((p) => ({ p, name: nameOf(p), score: Math.round(candScore(pp, p, st.last) + (p.p === lead ? 8 : 0)), age: ageOf(p, st.last) === null ? null : Math.floor(ageOf(p, st.last)!), party: p.p ? st.p[p.p]?.abbr ?? '' : '無所属' }))
    .sort((a, b) => b.score - a.score).slice(0, n);
}

/** 歴代の指導者（元首・首脳・党の最高職・中央銀行。党首は主要国だけ） */
export interface HistRow { r: LRec; p: Person | null; name: string; title: string; years: number; dG: number | null; dI: number | null; dU: number | null; dS: number | null }
export function leaderHistory(st: PolState, iso: string, o?: LRec['o']): HistRow[] {
  const pp = st.pp;
  if (!pp) return [];
  return (pp.h[iso] ?? []).filter((x) => !o || x.o === o).map((r) => {
    const p = pp.p[r.p] ?? null;
    const e1 = r.e1 ?? null;
    return {
      r, p, name: nameOf(p ?? undefined), title: r.o === 'pl' ? `${st.p[r.pt ?? '']?.abbr ?? ''}の党首` : officeTitle(iso, r.o),
      years: yearsOf((r.d1 ?? st.last) - Math.max(r.d0, st.start)),
      dG: e1 ? Math.round((e1[0] - r.e0[0]) * 10) / 10 : null, dI: e1 ? Math.round((e1[1] - r.e0[1]) * 10) / 10 : null,
      dU: e1 ? Math.round((e1[2] - r.e0[2]) * 10) / 10 : null, dS: e1 && r.e0[3] ? Math.round((e1[3] / r.e0[3] - 1) * 1000) / 10 : null,
    };
  }).reverse();
}

/** 制度の説明（正式な制度とゲーム用の設定を分けて出す） */
export function ruleNotes(st: PolState, iso: string): { formal: string[]; game: string[] } {
  const pc = st.c[iso];
  if (!pc) return { formal: [], game: [] };
  const reg = regimeOf(iso, pc.feat);
  const formal: string[] = [], game: string[] = [];
  if (pc.pres || pc.feat.includes('S') || pc.feat.includes('R')) {
    const t = hosTerm(iso, pc.pres?.term ?? null);
    formal.push(`元首の任期：${t.years}年・${t.limit === null ? (t.known ? '再選の上限なし' : '再選の上限は資料で確認できず') : `${t.consec ? '連続' : '通算'}${t.limit}期まで`}${t.est ? '（推定）' : ''}`);
  }
  const cb = cbRule(iso, pc.feat);
  if (st.pp?.o[iso]?.cb) formal.push(`中央銀行総裁の任期：${cb.years}年${cb.max ? `・再任は${cb.max - 1}回まで` : ''}${cb.est ? '（推定）' : ''}`);
  if (reg.formal && !reg.est) formal.push(reg.formal);
  if (reg.norm && reg.norm !== '—') formal.push(`慣行：${reg.norm}`);
  if (reg.sel) formal.push(`後継の選び方：${reg.sel}${reg.est ? '（体制の特徴から作ったゲーム内の設定）' : ''}`);
  game.push(`党大会・指導部の見直しの間隔：約${reg.game.cong}年、指導者の平均的な在任：約${reg.game.tenure}年、内閣・党の人事：${reg.game.reshuffle[0]}〜${reg.game.reshuffle[1]}年ごと（ゲームの調整用の設定で、制度上の任期ではありません）`);
  return { formal, game };
}
export { OFFICE_SHORT, gdpRank };
