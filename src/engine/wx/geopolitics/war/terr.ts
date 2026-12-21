// 領土台帳（v42）：仮想地域ごとの帰属・実効支配・被害・係争と、国別の集計。
// ・世界マスター（world/data.ts）は変えない。変化はセーブ（s.wx.geo.war.r）に、変わった地域だけ保存する
// ・占領は実効支配だけを変える（帰属別の人口は変わらない）。占領中の地域は生産が下がる（支配が移った分の税源は誰にも入らない）
// ・割譲は帰属と実効支配を移し、地域の居住人口・生産能力（被害を差し引いた残り）・資源・税源を移す。人口の移管は死亡・移住に数えない
// ・国別の集計（人口・GDP）は、この台帳から一度に作り直す（viewAll の最後）。台帳が初期のままなら何もしない
// ・過去の GDP・国債・通貨・企業の所有権・プレイヤーの保有株は移さない
import type { CountryView } from '../../world/lite';
import { regionById, regionsOf } from './geo';
import type { RegSt, WarState } from './types';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
/** 占領中の地域の生産の低下（ゲームの仮定） */
export const OCC_LOSS = 0.6;
/** 占領側の維持費（地域の生産能力に対する年率。ゲームの仮定） */
export const OCC_UPKEEP = 0.12;

/** 地域の状態（初期のままなら既定値を返す。保存しない） */
export function regSt(ws: WarState | undefined, id: string): RegSt {
  const x = ws?.r[id];
  if (x) return x;
  const iso = id.split('-')[0];
  return { o: iso, c: iso, cd: 0, ew: 0, dm: 0, rc: 1, ds: 0, h: [] };
}
/** 書き換える地域の状態（初めてなら台帳に作る） */
export function regMut(ws: WarState, id: string): RegSt {
  return (ws.r[id] ??= { ...regSt(undefined, id), h: [] });
}
/** 初期の状態に戻った地域は台帳から消す（履歴があれば残す） */
export function regTidy(ws: WarState, id: string) {
  const x = ws.r[id];
  if (x && x.o === id.split('-')[0] && x.c === x.o && x.dm < 0.001 && !x.ds && !x.au && !x.dz && !x.h.length) delete ws.r[id];
}

/** 国が実効支配している地域（他国の地域を含む） */
export function controlled(ws: WarState | undefined, iso: string): string[] {
  const own = regionsOf(iso).map((r) => r.id).filter((id) => regSt(ws, id).c === iso);
  if (ws) for (const [id, x] of Object.entries(ws.r)) if (x.c === iso && !id.startsWith(`${iso}-`)) own.push(id);
  return own;
}
/** 国に帰属している地域（他国から割譲された地域を含む） */
export function owned(ws: WarState | undefined, iso: string): string[] {
  const own = regionsOf(iso).map((r) => r.id).filter((id) => regSt(ws, id).o === iso);
  if (ws) for (const [id, x] of Object.entries(ws.r)) if (x.o === iso && !id.startsWith(`${iso}-`)) own.push(id);
  return own;
}
/** 他国の地域・自国の地域の占領（帰属と支配が違う地域） */
export function occupied(ws: WarState | undefined): [string, RegSt][] {
  return Object.entries(ws?.r ?? {}).filter(([, x]) => x.c !== x.o);
}

/** 国別の集計の差分（人口：百万人、生産：元の国の GDP に対する割合で持つ）。台帳だけから計算する */
export interface TerrDelta { pop: Map<string, number>; gdp: Map<string, number> }
export function terrDelta(ws: WarState | undefined, raw: (iso: string) => { pop: number; gdp: number } | undefined): TerrDelta | null {
  if (!ws || !Object.keys(ws.r).length) return null;
  const pop = new Map<string, number>(), gdp = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => { if (v) m.set(k, (m.get(k) ?? 0) + v); };
  for (const [id, x] of Object.entries(ws.r)) {
    const d = regionById(id);
    if (!d) continue;
    const base = raw(d.iso);
    if (!base) continue;
    const keep = 1 - x.dm;
    if (x.o !== d.iso) {
      // 割譲：居住人口と、被害を差し引いた生産能力を移す（被害の分を再び差し引かない）
      add(pop, d.iso, -d.pop * base.pop); add(pop, x.o, d.pop * base.pop);
      add(gdp, d.iso, -d.prod * keep * base.gdp); add(gdp, x.o, d.prod * keep * base.gdp);
    }
    if (x.c !== x.o) {
      // 占領：帰属国の生産が下がる（支配国には入らない）。人口は動かさない
      add(gdp, x.o, -d.prod * keep * base.gdp * OCC_LOSS);
    }
  }
  return { pop, gdp };
}

/** viewAll の最後：国別の集計（人口・GDP・一人当たり）を台帳から作り直す。台帳が初期のままなら何もしない */
export function applyTerrViews(out: CountryView[], ws: WarState | undefined): void {
  if (!ws || !Object.keys(ws.r).length) return;
  const M = new Map(out.map((v) => [v.iso, v]));
  const d = terrDelta(ws, (iso) => { const v = M.get(iso); return v ? { pop: v.pop, gdp: v.gdpUsd } : undefined; });
  if (!d) return;
  for (const v of out) {
    const dp = d.pop.get(v.iso) ?? 0, dg = d.gdp.get(v.iso) ?? 0;
    if (!dp && !dg) continue;
    v.raw = [v.pop, v.gdpUsd];
    v.pop = Math.max(0.001, v.pop + dp);
    v.gdpUsd = Math.max(0.001, v.gdpUsd + dg);
    v.gdpPc = v.gdpUsd * 1e3 / v.pop;
  }
}

/** 国の領土の要約（画面・条約の戦前→戦後）：[人口（百万人）, 生産能力（十億米ドル）, 税源（十億米ドル）, 帰属する地域数] */
export function terrSummary(ws: WarState | undefined, iso: string, raw: (iso: string) => { pop: number; gdp: number; tax: number } | undefined): number[] {
  let pop = 0, prod = 0, tax = 0, n = 0;
  for (const id of owned(ws, iso)) {
    const d = regionById(id);
    if (!d) continue;
    const b = raw(d.iso);
    if (!b) continue;
    const x = regSt(ws, id);
    const k = (1 - x.dm) * (x.c !== x.o ? 1 - OCC_LOSS : 1);
    pop += d.pop * b.pop; prod += d.prod * b.gdp * k; tax += d.prod * b.gdp * k * b.tax / 100; n++;
  }
  return [r4(pop), r4(prod), r4(tax), n];
}

/** 支配を移す（占領・奪還・返還）。帰属は変えない */
export function setControl(ws: WarState, id: string, to: string, day: number, kind: string, ref: string, ew: number) {
  const x = regMut(ws, id);
  if (x.c === to) return;
  x.h.push([day, kind, x.c, to, ref]);
  if (x.h.length > 12) x.h.splice(0, x.h.length - 12);
  x.c = to; x.cd = day; x.ew = to === x.o ? 0 : ew;
  if (to === x.o && x.ds === 1) x.ds = 0;
  if (to !== x.o) x.ds = 1;
}
/** 帰属を移す（割譲・交換の一方）。支配も移す。条約 id を記録する */
export function transfer(ws: WarState, id: string, from: string, to: string, day: number, tid: string): boolean {
  const x = regMut(ws, id);
  if (x.o !== from || from === to) return false;
  x.h.push([day, '割譲', from, to, tid]);
  if (x.h.length > 12) x.h.splice(0, x.h.length - 12);
  x.o = to; x.c = to; x.cd = day; x.ew = 0; x.ds = 0;
  return true;
}
