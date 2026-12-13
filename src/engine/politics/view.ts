// 政治の画面・アドバイザー用の読み取り（v30）。状態を変えない・乱数を使わない
import { WORLD_MAP, flagEmoji, REGION_NAME } from '../wx/world/registry';
import type { CountryView } from '../wx/world/lite';
import type { SectorId } from '../types';
import { nameOf } from './people/sim';
import { DIMS, DIM_IDX, DIM_SECTOR, LAW_MAP, MAJOR_LAWS, AXIS_SHORT } from './dims';
import { FEAT_NAME, POL_BASE, PRES_SYS_NAME, RULE_NAME, SYS_NAME, instOf, type FeatCode, type SysCode } from './data_inst';
import { lowerOf, seatsOf } from './coalition';
import { majorityOf } from './seats';
import { GOV_KIND_NAME, govLabel, partyColor, partyName } from './init';
export { partyColor, partyName };
import { alivePartiesOf, partiesOf } from './sim';
import type { Chamber, ElRec, Law, PCountry, Party, PolState } from './types';

export const ctyName = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
export const ctyFlag = (iso: string) => flagEmoji(iso);
export const regionOf = (iso: string) => WORLD_MAP[iso]?.region;
export { REGION_NAME, POL_BASE, SYS_NAME, PRES_SYS_NAME, RULE_NAME, GOV_KIND_NAME, AXIS_SHORT, DIMS };

/** 体制の分類（絞り込み用。複数の特徴を持つ国もある） */
export type RegimeKey = 'parl' | 'pres' | 'semi' | 'one' | 'dom' | 'multi' | 'cmon' | 'amon' | 'mil' | 'other';
export const REGIME_NAME: Record<RegimeKey, string> = {
  parl: '議院内閣制', pres: '大統領制', semi: '半大統領制', one: '一党制', dom: '支配政党制', multi: '複数政党制', cmon: '立憲君主制', amon: '絶対君主制', mil: '軍事政権・暫定体制', other: 'その他の体制',
};
export function regimesOf(pc: PCountry): RegimeKey[] {
  const f = new Set(pc.feat);
  const out: RegimeKey[] = [];
  if (f.has('P')) out.push('parl'); if (f.has('R')) out.push('pres'); if (f.has('S')) out.push('semi');
  if (f.has('O')) out.push('one'); if (f.has('D')) out.push('dom'); if (f.has('M')) out.push('multi');
  if (f.has('C')) out.push('cmon'); if (f.has('A')) out.push('amon'); if (f.has('J') || f.has('T')) out.push('mil');
  if (f.has('H') || f.has('X') || f.has('N')) out.push('other');
  return out.length ? out : ['other'];
}
export const featLabel = (pc: PCountry) => pc.feat.map((x) => FEAT_NAME[x as FeatCode]).filter(Boolean).join('・');
export const compLabel = (pc: PCountry) => (pc.comp === 2 ? '競争的な選挙' : pc.comp === 1 ? '競争が限られた選挙' : '競争的な選挙は行われない');
export const sysLabel = (s: string) => SYS_NAME[s as SysCode] ?? s;

export const EL_KIND: Record<ElRec['k'], string> = { lo: '総選挙', up: '上院選挙', pres: '大統領選挙', snap: '解散総選挙', by: '補欠選挙', ref: '国民投票', lead: '与党の党首選挙', rerun: '再選挙' };

/** 次の選挙（下院・上院・大統領の早い方） */
export function nextElection(pc: PCountry): { d: number; k: 'lo' | 'up' | 'pres'; name: string; snap: boolean } | null {
  if (pc.comp === 0) return null;
  const xs: { d: number; k: 'lo' | 'up' | 'pres'; name: string; snap: boolean }[] = [];
  for (const ch of pc.ch) if (ch.next !== null && ch.sys !== 'ap') xs.push({ d: ch.next, k: ch.k, name: `${ch.name}選挙${ch.part && ch.part < 1 ? '（一部改選）' : ''}`, snap: !!ch.snap });
  if (pc.pres?.next != null && pc.pres.sys !== 'in') xs.push({ d: pc.pres.next, k: 'pres', name: '大統領選挙', snap: false });
  return xs.sort((a, b) => a.d - b.d)[0] ?? null;
}

export interface CountryRow {
  iso: string; name: string; flag: string; region: string; regimes: RegimeKey[]; comp: number;
  gov: string; kind: string; appr: number; unc: number; next: ReturnType<typeof nextElection>; lastChange: number | null; gdp: number; rank: number; q: string;
}
export function countryRows(st: PolState, views: CountryView[]): CountryRow[] {
  const gdp = new Map(views.map((v) => [v.iso, v.gdpUsd]));
  const order = [...views].sort((a, b) => b.gdpUsd - a.gdpUsd).map((v) => v.iso);
  return Object.values(st.c).map((pc) => {
    const ch = pc.govs.length > 1 ? pc.govs[pc.govs.length - 1].d0 : null;
    return {
      iso: pc.iso, name: ctyName(pc.iso), flag: ctyFlag(pc.iso), region: regionOf(pc.iso) ?? '', regimes: regimesOf(pc), comp: pc.comp,
      gov: govLabel(pc, st.p), kind: GOV_KIND_NAME[pc.gov.kind] ?? '', appr: pc.appr, unc: pc.unc, next: nextElection(pc), lastChange: ch,
      gdp: gdp.get(pc.iso) ?? 0, rank: order.indexOf(pc.iso) + 1, q: pc.q,
    };
  });
}

/** 今後の選挙（日付順） */
export function upcoming(st: PolState, views: CountryView[], n = 20, majorOnly = false) {
  const rows = countryRows(st, views).filter((r) => r.next && (!majorOnly || r.rank <= 20));
  return rows.sort((a, b) => a.next!.d - b.next!.d).slice(0, n);
}

/** 最近の政権交代 */
export function recentChanges(st: PolState, n = 10) {
  return st.feed.filter((e) => e.k === 'change' || e.k === 'noconf' || e.k === 'collapse' || e.k === 'transit').slice(0, n);
}
/** 最近成立した主要な法案 */
export function recentLaws(st: PolState, n = 10): Law[] {
  return st.laws.filter((l) => (l.st === 'passed' || l.st === 'active') && MAJOR_LAWS.has(l.k)).sort((a, b) => b.dv - a.dv).slice(0, n);
}
/** 政治の不確実性が高い国（主要国を優先） */
export function uncertainRanking(st: PolState, views: CountryView[], n = 10) {
  return countryRows(st, views).filter((r) => r.comp >= 1).sort((a, b) => b.unc * (r0(b.rank)) - a.unc * r0(a.rank)).slice(0, n);
}
const r0 = (rank: number) => (rank <= 20 ? 1.4 : rank <= 50 ? 1 : 0.6);
export const uncLabel = (u: number) => (u >= 0.6 ? '非常に高い' : u >= 0.4 ? '高い' : u >= 0.25 ? 'やや高い' : '低い');

/** 議会の構成：政権（内閣）→閣外協力→野党の順。議席の多い順 */
export interface SeatRow { id: string; name: string; abbr: string; color: string; seats: number; prev: number | null; role: 'gov' | 'sup' | 'opp' | 'ind' | 'vac'; pct: number; party?: Party }
export function chamberRows(st: PolState, pc: PCountry, ch: Chamber): SeatRow[] {
  const gov = new Set(pc.gov.parties), sup = new Set(pc.gov.support);
  const role = (id: string): SeatRow['role'] => (gov.has(id) ? 'gov' : sup.has(id) ? 'sup' : 'opp');
  const rank = { gov: 0, sup: 1, opp: 2, ind: 3, vac: 4 } as const;
  const rows: SeatRow[] = Object.entries(ch.seats).filter(([, n]) => n > 0).map(([id, n]) => {
    const p = st.p[id];
    return { id, name: p?.ja ?? id, abbr: p?.abbr ?? id, color: p ? partyColor(p) : '#888', seats: n, prev: ch.prev ? ch.prev[id] ?? 0 : null, role: role(id), pct: n / ch.n * 100, party: p };
  });
  rows.sort((a, b) => rank[a.role] - rank[b.role] || b.seats - a.seats);
  if (ch.ind > 0) rows.push({ id: '_ind', name: '無所属・内訳不明', abbr: '無所属等', color: '#9aa3ad', seats: ch.ind, prev: null, role: 'ind', pct: ch.ind / ch.n * 100 });
  if (ch.vac > 0) rows.push({ id: '_vac', name: '欠員', abbr: '欠員', color: 'transparent', seats: ch.vac, prev: null, role: 'vac', pct: ch.vac / ch.n * 100 });
  return rows;
}
export function chamberSummary(pc: PCountry, ch: Chamber) {
  const maj = majorityOf(ch.n - ch.vac);
  const g = seatsOf(pc, pc.gov.parties, ch.k), s = seatsOf(pc, pc.gov.support, ch.k);
  const opp = Object.values(ch.seats).reduce((a, x) => a + x, 0) - g - s;
  return { maj, gov: g, sup: s, opp, ind: ch.ind, vac: ch.vac, hasMaj: g >= maj, withSup: g + s >= maj };
}

/** 政権の顔ぶれの説明（人物はゲーム開始時点の実在の人物のみ。ゲーム内で交代したら名前を出さない） */
export function leadersOf(pc: PCountry, st?: PolState) {
  const d = instOf(pc.iso);
  const hosT = d?.hos ?? '国家元首', hogT = d?.hog === '=' || d?.hog === d?.hos ? hosT : d?.hog ?? '政府首脳';
  const same = d?.hog === '=' || d?.hog === d?.hos;
  // v30.1：政治家がいれば、いまの在任者の名前（ゲーム内で交代した後も）
  const offs = st?.pp?.o[pc.iso];
  const who = (k: 'hos' | 'hog') => { const p = offs?.[k] ? st!.pp!.p[offs[k]!.p] : undefined; return p ? nameOf(p) : null; };
  const hos = who('hos') ?? (pc.gov.hosName || (pc.gov.leaders > 0 ? '（ゲーム内で交代）' : '不明'));
  const hog = same ? hos : who('hog') ?? (pc.gov.hogName || (pc.gov.leaders > 0 ? '（ゲーム内で交代）' : '不明'));
  return { hosT, hogT, hos, hog, same };
}

/** 支持率の推移（政党 id → 系列）。ゲーム内の推定値 */
export function supportSeries(st: PolState, pc: PCountry, max = 6): { id: string; abbr: string; color: string; pts: [number, number][] }[] {
  const ps = alivePartiesOf(st, pc.iso).sort((a, b) => b.sup - a.sup).slice(0, max);
  return ps.map((p) => ({ id: p.id, abbr: p.abbr, color: partyColor(p), pts: pc.sh.filter((x) => x.v[p.id.slice(3)] !== undefined).map((x) => [x.d, x.v[p.id.slice(3)] / 10] as [number, number]) }));
}
export function approvalSeries(pc: PCountry): [number, number][] { return pc.sh.filter((x) => x.v._a !== undefined).map((x) => [x.d, x.v._a / 10]); }

/** 政策の水準（主な分野）。正＝引き上げ・拡大・強化 */
export function policyRows(pc: PCountry) {
  return DIMS.map((d, i) => ({ k: d.k, name: d.name, g: d.g, v: pc.pol[i], label: pc.pol[i] >= 25 ? d.plus : pc.pol[i] <= -25 ? d.minus : '中立' }));
}

export const LAW_STAGE: Record<Law['st'], string> = { prop: '提出', debate: '審議中', vote: '採決待ち', passed: '成立（施行待ち）', failed: '否決', active: '施行中', ended: '終了' };
export function lawsOf(st: PolState, iso: string): Law[] { return st.laws.filter((l) => l.iso === iso).sort((a, b) => b.d0 - a.d0); }
export const lawName = (l: Law) => LAW_MAP[l.k]?.name ?? l.k;
export const lawDesc = (l: Law) => LAW_MAP[l.k]?.desc ?? '';
/** 法案が影響する業種（株式のセクター）と向き（＋は売上・利益の追い風になりやすい） */
export function lawSectors(l: Law): { s: SectorId; dir: number }[] {
  const def = LAW_MAP[l.k];
  if (!def) return [];
  const out = new Map<SectorId, number>();
  for (const s of DIM_SECTOR[def.dim] ?? []) out.set(s, (out.get(s) ?? 0) + def.dir);
  return [...out].map(([s, dir]) => ({ s, dir: Math.sign(dir) }));
}

/** 政党の系譜（結成・分裂・合併・解散）。履歴に残った政党も含む */
export function lineage(st: PolState, iso: string) {
  return partiesOf(st, iso).filter((p) => p.from?.length || !p.alive || p.src === 'gen').map((p) => ({
    p, from: (p.from ?? []).map((id) => st.p[id]).filter(Boolean) as Party[], into: p.end?.into ? st.p[p.end.into] : null,
  })).sort((a, b) => (b.p.born ?? 0) - (a.p.born ?? 0));
}

/** 政党の説明に使う支持基盤（政策の位置から） */
export function basisOf(p: Party): string[] {
  if (p.basis?.length) return p.basis;
  const x = p.p, out: string[] = [];
  if (x[0] <= -0.6) out.push('労働組合・勤労者'); if (x[0] >= 0.8) out.push('企業経営者・自営業'); if (x[1] >= 1) out.push('地方・伝統的な価値観の層');
  if (x[1] <= -0.9) out.push('都市部・若年層'); if (x[2] >= 1.3) out.push('自国優先を求める層'); if (x[3] >= 1.5) out.push('環境を重視する層');
  return out.length ? out.slice(0, 3) : ['無党派層'];
}
export const srcLabel = (p: Party) => (p.src === 'real' ? `実在の政党（${POL_BASE.label}の資料）` : p.src === 'est' ? '政党ごとの資料がないため、勢力をまとめたゲーム内の推定' : 'ゲーム内で結成された政党（架空）');
export const roleOf = (pc: PCountry, id: string) => (pc.gov.parties[0] === id ? '政権の中心' : pc.gov.parties.includes(id) ? '連立与党' : pc.gov.support.includes(id) ? '閣外協力' : pc.gov.pres === id ? '大統領の政党' : '野党');
export const lowerChamber = lowerOf;
export const govText = govLabel;
export const axisPos = (v: number) => (v >= 1 ? '強く' : v >= 0.4 ? 'やや' : v <= -1 ? '強く' : v <= -0.4 ? 'やや' : '');
export const AXIS_ENDS: [string, string][] = [['政府の役割を重視', '市場を重視'], ['改革的', '伝統的'], ['国際協調', '自国優先'], ['環境より成長', '環境を重視'], ['対話を重視', '安全保障を重視']];
export const dimIdx = DIM_IDX;
