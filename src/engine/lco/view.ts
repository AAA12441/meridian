// v20：詳細銘柄（約200社）と標準銘柄（約570社）を同じ形の行にまとめる。検索・スクリーナー・ランキング・アドバイザーで使う
import type { Company, GameState, SectorId } from '../types';
import { SECTOR_MAP } from '../data';
import { dayChange, marketCap, per } from '../market';
import { yieldNow } from '../dividends';
import { DETAIL_ISO } from '../wx/world/registry';
import { ARCH_NAME, lcoDef, SUB_MAP, type Arch } from './catalog';
import { lcoFin, type LcoState } from './sim';

export interface StockRow {
  /** 詳細銘柄は企業 id、標準銘柄は L+通し番号（格上げ後も同じ） */
  id: string;
  kind: 'd' | 'l';
  /** 標準銘柄の通し番号 */
  i?: number;
  ticker: string; name: string; iso: string;
  sector: SectorId; subName: string; group: string; arch?: Arch; archName?: string;
  /** 世界経済の産業（ETFの組入に使う） */
  ind?: string;
  /** 株価（円）・前日比・時価総額（円） */
  price: number; chg: number; cap: number;
  per: number | null; pbr: number | null; roe: number | null;
  yld: number; g: number; rev: number; m: number;
  /** 財務の健全度（1〜5）・格付け（推定） */
  health: number; rating: string;
  distressed: boolean; listedDay?: number;
}

const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC'];
const ratingOf = (h: number, st: boolean, m: number) => RATINGS[Math.max(0, Math.min(7, 5 - h + (st ? 2 : 0) + (m < 0 ? 1 : 0)))];

export function detailRow(c: Company, fx: number): StockRow {
  const cap = marketCap(c);
  const ni = c.revenue * c.margin * 0.7;
  const eq = c.equity && c.equity > 0 ? c.equity : null;
  const sec = SECTOR_MAP[c.sector];
  const d = c.lidx !== undefined ? lcoDef(c.lidx) : null;
  return {
    id: c.id, kind: 'd', i: c.lidx, ticker: c.ticker, name: c.name,
    iso: c.iso ?? DETAIL_ISO[(c.cty ?? 'mizuho') as keyof typeof DETAIL_ISO] ?? 'JP',
    sector: c.sector, subName: d ? SUB_MAP[d.sub].name : sec.name, group: d ? SUB_MAP[d.sub].group : sec.name,
    arch: d?.arch, archName: d ? ARCH_NAME[d.arch] : undefined, ind: c.ind,
    price: c.price, chg: dayChange(c), cap,
    per: per(c), pbr: eq ? cap / eq : null, roe: eq && ni !== 0 ? ni / eq : null,
    yld: yieldNow(c, fx), g: c.growth, rev: c.revenue, m: c.margin,
    health: c.health, rating: ratingOf(c.health, c.status === 'distressed', c.margin), distressed: c.status === 'distressed', listedDay: c.listedDay,
  };
}

export function lcoRow(x: LcoState): StockRow {
  const d = lcoDef(x.i), sub = SUB_MAP[d.sub], f = lcoFin(x, d);
  return {
    id: d.id, kind: 'l', i: x.i, ticker: d.ticker, name: d.name, iso: d.iso,
    sector: sub.sec as SectorId, subName: sub.name, group: sub.group, arch: d.arch, archName: ARCH_NAME[d.arch], ind: sub.wx,
    price: x.p, chg: x.pc > 0 ? x.p / x.pc - 1 : 0, cap: f.cap,
    per: f.per, pbr: f.pbr, roe: f.roe, yld: f.yld, g: x.g, rev: x.rev, m: x.m,
    health: f.health, rating: f.rating, distressed: x.st === 1, listedDay: x.ld,
  };
}

let cache: { key: string; rows: StockRow[] } | null = null;
/** 上場中の全銘柄（同じ時刻なら作り直さない） */
export function allStockRows(s: GameState, fxOf: (c: Company) => number): StockRow[] {
  const key = `${s.seed}:${s.tick}:${s.companies.length}:${s.lco?.c.length ?? 0}:${s.lco?.last ?? 0}`;
  if (cache && cache.key === key) return cache.rows;
  const rows: StockRow[] = [];
  for (const c of s.companies) if (c.status !== 'delisted') rows.push(detailRow(c, fxOf(c)));
  for (const x of s.lco?.c ?? []) rows.push(lcoRow(x));
  cache = { key, rows };
  return rows;
}
/** 画面で最新の値を見せたいとき（売買の直後など） */
export function clearRowCache() { cache = null; }

/** ランキング（10種） */
export const RANKINGS: { id: string; label: string; val: (r: StockRow) => number | null; asc?: boolean; fmt: 'cap' | 'pct' | 'x' | 'yen' | 'score' }[] = [
  { id: 'cap', label: '時価総額', val: (r) => r.cap, fmt: 'cap' },
  { id: 'up', label: '値上がり率', val: (r) => r.chg, fmt: 'pct' },
  { id: 'down', label: '値下がり率', val: (r) => r.chg, asc: true, fmt: 'pct' },
  { id: 'yld', label: '配当利回り', val: (r) => (r.yld > 0 ? r.yld : null), fmt: 'pct' },
  { id: 'per', label: '割安（低PER）', val: (r) => (r.per !== null && r.per >= 3 ? r.per : null), asc: true, fmt: 'x' },
  { id: 'pbr', label: '割安（低PBR）', val: (r) => (r.pbr !== null && r.pbr > 0.1 ? r.pbr : null), asc: true, fmt: 'x' },
  { id: 'roe', label: '高ROE', val: (r) => (r.roe !== null && r.pbr !== null ? r.roe : null), fmt: 'pct' },
  { id: 'growth', label: '売上成長率', val: (r) => r.g, fmt: 'pct' },
  { id: 'rev', label: '売上高', val: (r) => r.rev, fmt: 'cap' },
  { id: 'health', label: '財務の健全度（推定）', val: (r) => r.health, fmt: 'score' },
];
export function rankRows(rows: StockRow[], id: string, n = 50): StockRow[] {
  const R = RANKINGS.find((x) => x.id === id) ?? RANKINGS[0];
  const out = rows.filter((r) => { const v = R.val(r); return v !== null && Number.isFinite(v); });
  out.sort((a, b) => (R.asc ? R.val(a)! - R.val(b)! : R.val(b)! - R.val(a)!));
  return out.slice(0, n);
}

/** スクリーナーの条件（空欄は条件なし） */
export interface ScreenCond {
  q?: string; iso?: string; group?: string; arch?: string;
  capMin?: number; capMax?: number; perMax?: number; pbrMax?: number; roeMin?: number; yldMin?: number; gMin?: number;
  profit?: 'all' | 'profit' | 'loss'; healthMin?: number; kind?: 'all' | 'd' | 'l';
}
export function screen(rows: StockRow[], c: ScreenCond): StockRow[] {
  const q = c.q?.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !(r.ticker.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.subName.includes(c.q!.trim()) || r.group.includes(c.q!.trim()))) return false;
    if (c.iso && r.iso !== c.iso) return false;
    if (c.group && r.group !== c.group) return false;
    if (c.arch && r.arch !== c.arch) return false;
    if (c.kind && c.kind !== 'all' && r.kind !== c.kind) return false;
    if (c.capMin !== undefined && r.cap < c.capMin) return false;
    if (c.capMax !== undefined && r.cap > c.capMax) return false;
    if (c.perMax !== undefined && (r.per === null || r.per > c.perMax)) return false;
    if (c.pbrMax !== undefined && (r.pbr === null || r.pbr > c.pbrMax)) return false;
    if (c.roeMin !== undefined && (r.roe === null || r.roe < c.roeMin)) return false;
    if (c.yldMin !== undefined && r.yld < c.yldMin) return false;
    if (c.gMin !== undefined && r.g < c.gMin) return false;
    if (c.healthMin !== undefined && r.health < c.healthMin) return false;
    if (c.profit === 'profit' && !(r.m > 0)) return false;
    if (c.profit === 'loss' && !(r.m <= 0)) return false;
    return true;
  });
}
