// 国家運営モード：保存（人生モード・無限モードのセーブとは別の保存先。IndexedDB の専用のデータベース）
// 本編のセーブは localStorage の上限に近いので、国家運営は localStorage を使わない（IndexedDB が使えない環境だけ、小さな控えとして使う）
import { NATION_SAVE_VERSION } from './setup';
import { migrateNation } from './sim';
import { N } from './core';
import type { ArmHold, Nation, NationArm, NationState } from './types';

export const NATION_SLOTS = 3;
// 評価の表（194×194が3つ）は 0.01 刻みの値なので、100倍した16ビット整数の並びを base64 にして詰める（元の値に戻る）
function b64(u8: Uint8Array): string { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(t); }
function unb64(t: string): Uint8Array { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
export function packMatrix(m: number[][]): string {
  const n = m.length, a = new Int16Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) a[i * n + j] = Math.round(m[i][j] * 100);
  return `${n}:${b64(new Uint8Array(a.buffer))}`;
}
export function unpackMatrix(t: string): number[][] {
  const i = t.indexOf(':'), n = Number(t.slice(0, i)), u = unb64(t.slice(i + 1));
  const a = new Int16Array(u.buffer, u.byteOffset, n * n);
  return Array.from({ length: n }, (_, r) => Array.from(a.subarray(r * n, r * n + n), (v) => v / 100));
}
const r3 = (v?: number) => (v ? String(Math.round(v * 1000) / 1000) : '');
export function packInv(inv: NationArm['inv']): string {
  return Object.entries(inv).map(([id, h]) => [id, h.n, h.dep, h.rep || '', h.src ?? '', h.up || '', h.ref || '', r3(h.c), r3(h.cr)].join(',').replace(/,+$/, '')).join(';');
}
export function unpackInv(t: string): NationArm['inv'] {
  const o: NationArm['inv'] = {};
  if (!t) return o;
  for (const row of t.split(';')) {
    const f = row.split(',');
    const h: ArmHold = { n: Number(f[1]) || 0, dep: Number(f[2]) || 0, rep: Number(f[3]) || 0 };
    if (f[4]) h.src = f[4] as ArmHold['src'];
    if (f[5]) h.up = Number(f[5]); if (f[6]) h.ref = Number(f[6]); if (f[7]) h.c = Number(f[7]); if (f[8]) h.cr = Number(f[8]);
    o[f[0]] = h;
  }
  return o;
}
export function packNation(s: NationState): string {
  const { op, trust, threat, ...rest } = s;
  // AIの国の決算の内訳は毎月作り直すので保存しない（合計は残す）
  // 兵器の保有は「機種id,保有,配備,修理中,出どころ,改修,改修の残り,端数,端数」の並びに詰める（静的なカタログは保存しない）
  rest.nations = s.nations.map((n) => {
    const o = n.id === s.player ? { ...n } : { ...n, fin: { ...n.fin, parts: {} } };
    if (n.arm) o.arm = { ...n.arm, inv: packInv(n.arm.inv) as unknown as NationArm['inv'] };
    return o;
  });
  return JSON.stringify({ k: 'meridian-nation', v: NATION_SAVE_VERSION, s: rest, mx: { op: packMatrix(op), trust: packMatrix(trust), threat: packMatrix(threat) } });
}
/** 旧い世界（v1：架空の24か国）のセーブ。実在の国の世界とは国の並びが違うので続きを遊べない */
export const OLD_WORLD_MSG = '架空の24か国だった頃（v36.0）のセーブです。世界を実在の国に作り直したため、この続きは遊べません（データは消していません）';
export function unpackNation(raw: string): NationState {
  const o = JSON.parse(raw);
  if (o?.k !== 'meridian-nation' || !o.s) throw new Error('国家運営モードのセーブデータではありません');
  if (o.v > NATION_SAVE_VERSION) throw new Error('新しい版で保存されたデータです');
  if ((o.v ?? 1) < 2) throw new Error(OLD_WORLD_MSG);
  let st = o.s as Record<string, unknown>;
  if (o.mx) {
    // 項目の並びを保存前と同じにする（nations の直後に評価の表）
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(st)) { out[k] = st[k]; if (k === 'nations') { out.op = unpackMatrix(o.mx.op); out.trust = unpackMatrix(o.mx.trust); out.threat = unpackMatrix(o.mx.threat); } }
    st = out;
  }
  for (const n of (st.nations ?? []) as Nation[]) if (n.arm && typeof n.arm.inv === 'string') n.arm.inv = unpackInv(n.arm.inv as unknown as string);
  migrateNation(st as unknown as NationState);
  return st as unknown as NationState;
}

export interface KV { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<boolean>; del(k: string): Promise<void>; keys(): Promise<string[]> }
export function memoryKV(): KV {
  const m = new Map<string, string>();
  return { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); return true; }, del: async (k) => { m.delete(k); }, keys: async () => [...m.keys()] };
}
const DB = 'meridian-nation', OS = 'kv', LS = 'meridian.nation.';
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(OS); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}
/** ブラウザの保存先。IndexedDB が使えないときだけ localStorage（別のキー）に書く */
export function browserKV(): KV {
  let dbp: Promise<IDBDatabase | null> | null = null;
  const db = () => (dbp ??= openDb());
  const tx = async <T>(mode: IDBTransactionMode, fn: (os: IDBObjectStore) => IDBRequest<T>): Promise<{ ok: boolean; v?: T }> => {
    const d = await db();
    if (!d) return { ok: false };
    return new Promise((resolve) => {
      try {
        const t = d.transaction(OS, mode), rq = fn(t.objectStore(OS));
        t.oncomplete = () => resolve({ ok: true, v: rq.result });
        t.onerror = t.onabort = () => resolve({ ok: false });
      } catch { resolve({ ok: false }); }
    });
  };
  const ls = { get: (k: string) => { try { return localStorage.getItem(LS + k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(LS + k, v); return true; } catch { return false; } }, del: (k: string) => { try { localStorage.removeItem(LS + k); } catch { /* noop */ } } };
  return {
    async get(k) { const r = await tx<string | undefined>('readonly', (os) => os.get(k)); return r.ok ? r.v ?? null : ls.get(k); },
    async set(k, v) { const r = await tx('readwrite', (os) => os.put(v, k)); return r.ok || ls.set(k, v); },
    async del(k) { const r = await tx('readwrite', (os) => os.delete(k)); if (!r.ok) ls.del(k); },
    async keys() { const r = await tx<IDBValidKey[]>('readonly', (os) => os.getAllKeys()); if (r.ok) return (r.v ?? []).map(String); const out: string[] = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(LS)) out.push(k.slice(LS.length)); } } catch { /* noop */ } return out; },
  };
}

export interface NationMeta { slot: number; name: string; nation: string; leader: string; m: number; diff: string; savedAt: number; at: string; war: boolean; over: boolean }
export interface BackupMeta extends NationMeta { key: string; label: string }
export function metaOf(s: NationState, slot: number, name: string): NationMeta {
  const n = N(s, s.player);
  return { slot, name, nation: n.name, leader: n.leader.name, m: s.m, diff: s.diff, savedAt: Date.now(), at: new Date().toISOString(), war: s.wars.some((w) => w.end === null && w.sides.some((x) => x.id === s.player)), over: !!s.over };
}
const MAX_BACKUPS = 6;

/** 3枠の保存と、枠ごとの世代バックアップ（手動・自動・開戦直前） */
export class NationSaves {
  constructor(private kv: KV) {}
  private async index(): Promise<{ slots: (NationMeta | null)[]; backups: BackupMeta[] }> {
    try { const raw = await this.kv.get('index'); if (raw) { const o = JSON.parse(raw); o.slots ??= []; o.backups ??= []; return o; } } catch { /* 壊れていたら作り直す */ }
    return { slots: [], backups: [] };
  }
  private putIndex(ix: { slots: (NationMeta | null)[]; backups: BackupMeta[] }) { return this.kv.set('index', JSON.stringify(ix)); }
  async list(): Promise<(NationMeta | null)[]> { const ix = await this.index(); return Array.from({ length: NATION_SLOTS }, (_, i) => ix.slots[i] ?? null); }
  async backups(slot: number): Promise<BackupMeta[]> { return (await this.index()).backups.filter((b) => b.slot === slot).sort((a, b) => b.savedAt - a.savedAt); }
  async save(slot: number, s: NationState, name?: string): Promise<boolean> {
    const ix = await this.index();
    const nm = name ?? ix.slots[slot - 1]?.name ?? `国家${slot}`;
    if (!(await this.kv.set(`slot:${slot}`, packNation(s)))) return false;
    ix.slots[slot - 1] = metaOf(s, slot, nm);
    return this.putIndex(ix);
  }
  async load(slot: number): Promise<NationState | null> { const raw = await this.kv.get(`slot:${slot}`); return raw ? unpackNation(raw) : null; }
  /** 世代バックアップを足す（古いものから消す。開戦直前の控えは別に2つまで残す） */
  async backup(slot: number, label: string, packed: string, s: NationState): Promise<boolean> {
    const ix = await this.index();
    const key = `bak:${slot}:${Date.now()}:${Math.floor(s.m)}`;
    if (!(await this.kv.set(key, packed))) return false;
    ix.backups.push({ ...metaOf(s, slot, ix.slots[slot - 1]?.name ?? `国家${slot}`), key, label });
    const mine = ix.backups.filter((b) => b.slot === slot).sort((a, b) => b.savedAt - a.savedAt);
    const war = mine.filter((b) => b.label.includes('開戦')), rest = mine.filter((b) => !b.label.includes('開戦'));
    const drop = [...war.slice(2), ...rest.slice(MAX_BACKUPS - 2)];
    for (const d of drop) await this.kv.del(d.key);
    ix.backups = ix.backups.filter((b) => !drop.some((d) => d.key === b.key));
    return this.putIndex(ix);
  }
  async loadBackup(key: string): Promise<NationState | null> { const raw = await this.kv.get(key); return raw ? unpackNation(raw) : null; }
  async rename(slot: number, name: string) { const ix = await this.index(); if (ix.slots[slot - 1]) { ix.slots[slot - 1]!.name = name.slice(0, 24) || `国家${slot}`; await this.putIndex(ix); } }
  async copy(from: number, to: number): Promise<boolean> {
    const raw = await this.kv.get(`slot:${from}`);
    if (!raw) return false;
    const ix = await this.index();
    if (!(await this.kv.set(`slot:${to}`, raw))) return false;
    ix.slots[to - 1] = { ...ix.slots[from - 1]!, slot: to, name: `${ix.slots[from - 1]!.name}の複製`.slice(0, 24), savedAt: Date.now() };
    return this.putIndex(ix);
  }
  async remove(slot: number) {
    const ix = await this.index();
    await this.kv.del(`slot:${slot}`);
    for (const b of ix.backups.filter((x) => x.slot === slot)) await this.kv.del(b.key);
    ix.backups = ix.backups.filter((x) => x.slot !== slot);
    ix.slots[slot - 1] = null;
    await this.putIndex(ix);
  }
}
