// 国家運営モード：画面側の状態（人生モード・無限モードの store とは別。時間・入力・通知・保存先を分ける）
import { signal } from '@preact/signals';
import { NationSim } from '../../engine/nation/sim';
import { NationSaves, browserKV, packNation, type NationMeta, type BackupMeta } from '../../engine/nation/store';
import type { NationSetup, WarGoal } from '../../engine/nation/types';
import { declareWar } from '../../engine/nation/war';
import type { Res } from '../../engine/nation/diplomacy';
import { navigate, route, tabInactive } from '../store';

export let sim: NationSim | null = null;
/** 描画のトリガー（状態が変わるたびに増える） */
export const nrev = signal(0);
export const nslot = signal(1);
/** 保存していない変更があるか */
export const ndirty = signal(false);
export const nbusy = signal(false);
/** 自動進行（0＝停止。1か月あたりのミリ秒） */
export const nauto = signal(0);
export interface NToast { id: number; text: string; tone: 'pos' | 'neg' | 'neu'; why?: string[] }
export const ntoasts = signal<NToast[]>([]);
/** 自動保存：手動・毎月・毎年（端末の設定。セーブデータには入れない） */
export type AutoSave = 'manual' | 'month' | 'year';
const PREF = 'meridian.nation.pref';
function loadPref(): { auto: AutoSave; last: number; right: boolean } { try { return { auto: 'month', last: 1, right: true, ...JSON.parse(localStorage.getItem(PREF) ?? '{}') }; } catch { return { auto: 'month', last: 1, right: true }; } }
export const npref = signal(loadPref());
export function setPref(p: Partial<ReturnType<typeof loadPref>>) { npref.value = { ...npref.value, ...p }; try { localStorage.setItem(PREF, JSON.stringify(npref.value)); } catch { /* noop */ } }

export const saves = new NationSaves(browserKV());
export const slotList = signal<(NationMeta | null)[]>([null, null, null]);
export async function refreshSlots() { slotList.value = await saves.list(); }

let tid = 1;
export function ntoast(text: string, tone: NToast['tone'] = 'neu', why?: string[]) {
  if (!text) return;
  const t = { id: tid++, text, tone, why };
  ntoasts.value = [...ntoasts.value.slice(-2), t];
  setTimeout(() => { ntoasts.value = ntoasts.value.filter((x) => x.id !== t.id); }, why?.length ? 9000 : 4500);
}
export const bump = () => { nrev.value++; };

function attach(s: NationSim, slot: number) {
  stopAuto();
  sim = s; nslot.value = slot; setPref({ last: slot });
  s.onBackup = (label, snap) => { void saves.backup(slot, label, snap, s.s); };
  ndirty.value = false;
  bump();
}
export async function saveNation(): Promise<boolean> {
  if (!sim || tabInactive.value) return false;
  const ok = await saves.save(nslot.value, sim.s);
  if (ok) { ndirty.value = false; void refreshSlots(); } else ntoast('保存できませんでした。端末の空き容量を確認してください', 'neg');
  return ok;
}
export async function startNation(setup: NationSetup, slot: number, name: string) {
  const s = NationSim.create(setup);
  attach(s, slot);
  await saves.save(slot, s.s, name);
  await refreshSlots();
  navigate('/nation/play/home');
}
export async function loadNation(slot: number): Promise<boolean> {
  try {
    const st = await saves.load(slot);
    if (!st) return false;
    attach(new NationSim(st), slot);
    return true;
  } catch (e) { ntoast(`読み込めませんでした（${(e as Error).message}）`, 'neg'); return false; }
}
export async function loadBackup(b: BackupMeta): Promise<boolean> {
  try {
    const st = await saves.loadBackup(b.key);
    if (!st) return false;
    attach(new NationSim(st), b.slot);
    ndirty.value = true;
    return true;
  } catch (e) { ntoast(`読み込めませんでした（${(e as Error).message}）`, 'neg'); return false; }
}
/** いまの状態の控えを取る（世代バックアップ） */
export async function backupNow(label: string) { if (sim) await saves.backup(nslot.value, label, packNation(sim.s), sim.s); }

/** 操作を実行して結果を知らせる。成功したら描き直し、保存していない変更として印を付ける */
export function act(fn: () => Res | void, quiet = false): Res {
  if (!sim) return { ok: false, msg: '' };
  let r: Res;
  try { r = fn() ?? { ok: true, msg: '' }; } catch (e) { r = { ok: false, msg: `処理に失敗しました（${(e as Error).message}）` }; }
  if (r.ok) ndirty.value = true;
  if (!quiet || !r.ok) ntoast(r.msg, r.ok ? 'pos' : 'neg', r.why);
  bump();
  return r;
}

// ───── 時間の進行（国家運営の時間だけ。本編のゲームの時間は NationRoot が止めている）
let autoTimer: ReturnType<typeof setInterval> | null = null;
let stepping = false;
export const nprogress = signal<null | { done: number; total: number }>(null);
function afterMonth() {
  if (!sim) return;
  const m = sim.s.m, p = npref.value.auto;
  if (p === 'month' || (p === 'year' && m % 12 === 0)) { void saves.save(nslot.value, sim.s).then((ok) => { if (ok) { ndirty.value = false; void refreshSlots(); } }); if (m % 12 === 0) void backupNow(`${Math.floor(m / 12) + 1}年目の年初（自動）`); }
  else ndirty.value = true;
}
/** 月を進める。各月を順に処理し、判断が必要になったら止まる。進めた月数を返す */
export function advance(months: number) {
  if (!sim || stepping || tabInactive.value) return;
  if (!sim.canAdvance()) { ntoast(sim.s.over ? 'この国の歴史は終わっています。記録から続け方を選んでください' : '先に「要対応」の判断を行ってください（判断するまで時間は進みません）', 'neu'); return; }
  const s = sim;
  stepping = true;
  let done = 0;
  nprogress.value = months > 1 ? { done: 0, total: months } : null;
  const chunk = () => {
    if (sim !== s || tabInactive.value) { stepping = false; nprogress.value = null; return; }
    const t0 = performance.now();
    while (done < months && performance.now() - t0 < 24) {
      if (!s.step()) { months = done; break; }
      done++; afterMonth();
    }
    bump();
    if (done < months) { nprogress.value = { done, total: months }; setTimeout(chunk, 0); return; }
    stepping = false; nprogress.value = null;
    if (!s.canAdvance()) { stopAuto(); if (months > 1 || done === 0) ntoast('判断が必要な案件があるため、進行を止めました', 'neu'); }
  };
  chunk();
}
export function stopAuto() { if (autoTimer) clearInterval(autoTimer); autoTimer = null; nauto.value = 0; }
export function setAuto(ms: number) {
  stopAuto();
  if (!ms || !sim) return;
  nauto.value = ms;
  autoTimer = setInterval(() => { if (!sim || !sim.canAdvance() || tabInactive.value) { stopAuto(); bump(); return; } if (!stepping) advance(1); }, ms);
}

/** 国家運営から離れるとき：時間の進行を止め、購読を解く。保存は呼び出し側が決める */
export function detachNation() { stopAuto(); nprogress.value = null; }
export function closeNation() { detachNation(); sim = null; bump(); }
if (typeof location !== 'undefined' && location.search.includes('debug')) {
  Object.defineProperty(window, '__nation', { get: () => sim, configurable: true });
  // ブラウザ確認用（?debug のときだけ）：ほかの国どうし・相手からの宣戦を起こす、描き直す
  Object.defineProperty(window, '__nationDbg', { value: { war: (a: string, b: string, goal: WarGoal = 'demand') => { sim!.s.auth[`${a}:${b}`] = sim!.s.m + 1; const r = declareWar(sim!.s, a, b, goal); bump(); return { ok: r.ok, msg: r.msg }; }, bump }, configurable: true });
}
export const inNation = () => route.value === '/nation' || route.value.startsWith('/nation/');
