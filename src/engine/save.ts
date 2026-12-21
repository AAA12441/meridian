import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { SAVE_VERSION } from './game';
import { inChildhood, lifeAgeOf } from './lifetime/age';
import { newConvState } from './conv/sim';
import type { GameState, Settings } from './types';
import { SPEEDS } from './types';

const DB = 'kabu-casino';
const STORE = 'saves';
const LS_PREFIX = 'kabu-casino:';
const SETTINGS_KEY = LS_PREFIX + 'settings';

// ===== セーブスロット（v17：3枠） =====
// 枠1は従来のキー（main / backup）をそのまま使う。既存のセーブは枠1として読める。
export const SLOT_COUNT = 3;
const SLOT_KEY = LS_PREFIX + 'slot';
let slot = 1;
try { const v = Number(localStorage.getItem(SLOT_KEY)); if (v >= 1 && v <= SLOT_COUNT) slot = v; } catch { /* noop */ }
const mainKey = (n = slot) => (n === 1 ? 'main' : `main${n}`);
const backupKey = (n = slot) => (n === 1 ? 'backup' : `backup${n}`);
const metaKey = (n: number) => `meta${n}`;
/** いま遊んでいる枠（1〜3） */
export const currentSlot = () => slot;
/** 遊ぶ枠を切り替える（保存先と読み込み元が変わる。データそのものは動かさない） */
export function setSlot(n: number) {
  if (!(n >= 1 && n <= SLOT_COUNT)) return;
  slot = n;
  lastCloudPacked = null; lastIdbPacked = null;
  try { localStorage.setItem(SLOT_KEY, String(n)); } catch { /* noop */ }
}
/** 枠の一覧に出す要約（保存のたびに更新する。本体を展開しなくても一覧を出せるように） */
export interface SlotMeta {
  savedAt: number; day: number; total: number; start: number; diff: GameState['difficulty']; rank: number;
  /** v33：モード（旧い要約には無い＝無限）・人生モードの年齢・仕事・完結 */
  mode?: 'endless' | 'lifetime'; age?: number; job?: string; done?: boolean; carried?: boolean;
}
function metaOf(st: GameState): SlotMeta {
  const h = st.assetHistory;
  const day = Math.floor(st.tick / 8);
  const m: SlotMeta = { savedAt: Date.now(), day, total: h.length ? h[h.length - 1].v : st.cash, start: st.startCash ?? 1_000_000, diff: st.difficulty, rank: st.rankIndex };
  if (st.mode === 'lifetime' && st.lt) {
    m.mode = 'lifetime';
    m.age = lifeAgeOf(st, day) ?? 20;
    m.done = !!st.lt.done;
    const j = st.career?.job;
    m.job = inChildhood(st) ? '子ども時代' : j ? '会社員' : st.career?.mode === 'freelance' ? 'フリーランス' : (st.firm?.firms ?? []).some((f) => f.state === 'active') ? '経営者' : st.solo?.biz.length ? '個人事業' : '仕事なし';
  } else { m.mode = 'endless'; if (st.lt) m.carried = true; }
  return m;
}
/** 枠の一覧の表示（「無限｜12年目」「人生｜34歳｜会社員」「人生｜完結｜80歳」）。要約に値がない旧データは無限 */
export function slotModeLabel(m: Pick<SlotMeta, 'mode' | 'age' | 'job' | 'done' | 'day' | 'carried'>): string {
  if (m.mode === 'lifetime') return m.done ? `人生｜完結｜${m.age ?? 80}歳` : `人生｜${m.age ?? 20}歳${m.job ? `｜${m.job}` : ''}`;
  return `無限｜${Math.floor((m.day ?? 0) / 240) + 1}年目${m.carried ? '（人生から継続）' : ''}`;
}
/** 各枠の要約（空の枠は null）。要約がない旧セーブは本体を読んで作る */
export async function slotInfos(): Promise<(SlotMeta | null)[]> {
  const out: (SlotMeta | null)[] = [];
  for (let n = 1; n <= SLOT_COUNT; n++) {
    let m: SlotMeta | null = null;
    try { m = JSON.parse(lsGet(metaKey(n)) ?? 'null'); } catch { m = null; }
    if (!m) {
      const raw = lsGet(mainKey(n)) ?? (await idbGetRaw(mainKey(n)));
      if (raw) {
        try { const st = deserialize(decompress(raw)); m = { ...metaOf(st), savedAt: savedAtOf(decompress(raw)) || 0 }; lsSet(metaKey(n), JSON.stringify(m)); } catch { m = null; }
      }
    }
    out.push(m);
  }
  return out;
}
/** 枠のデータを消す（いま遊んでいる枠は消さない） */
export async function deleteSlot(n: number) {
  if (n === slot) return;
  lsDel(metaKey(n));
  await idbDel(mainKey(n));
  await idbDel(backupKey(n));
}

export interface SaveEnvelope { app: 'kabu-casino'; version: number; savedAt: number; checksum: string; data: GameState }

/** FNV-1a 32bit */
export function checksum(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * 小数は4桁に丸めて保存（容量を半分程度に。ゲーム上の誤差は無視できる）。
 * v24：1未満の小さな数は有効数字6桁で残す（以前は小数4桁で切っていたため、ETFの「1口あたりの株数」のような小さな値の
 * 相対誤差が大きくなり、保存→読み込みのたびに評価額が変わっていた）
 */
const round4 = (_k: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? (Math.abs(v) >= 1 ? Math.round(v * 1e4) / 1e4 : Number(v.toPrecision(6))) : v);

/**
 * チャート（日足・ティック）は列ごとの配列に詰め替えて保存する（キー名の繰り返しをなくし、時刻は差分で持つ）。
 * 圧縮後の容量が約4割減る。読み込み時に unpackSeries で元の形に戻す。旧形式のセーブはそのまま読める。
 */
const SERIES_KEYS = new Set(['candles', 'ticks']);
function packSeries(k: string, v: unknown): unknown {
  if (!SERIES_KEYS.has(k) || !Array.isArray(v) || v.length < 2 || typeof v[0] !== 'object' || v[0] === null || typeof v[0].t !== 'number') return round4(k, v);
  const keys = Object.keys(v[0]);
  if (!v.every((x) => x && typeof x === 'object' && Object.keys(x).length === keys.length)) return v;
  const cols = keys.map((key) => key === 't' ? v.map((x, i) => (i ? x.t - v[i - 1].t : x.t)) : v.map((x) => x[key]));
  return { $col: keys, d: cols };
}
function unpackSeries(o: any, depth = 0): void {
  if (!o || typeof o !== 'object' || depth > 6) return;
  if (Array.isArray(o)) { for (const x of o) unpackSeries(x, depth + 1); return; }
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.$col) && Array.isArray(v.d)) {
      const keys: string[] = v.$col; const n = v.d[0]?.length ?? 0; const out = new Array(n); let t = 0;
      for (let i = 0; i < n; i++) {
        const row: any = {};
        keys.forEach((key, j) => { if (key === 't') { t = i ? t + v.d[j][i] : v.d[j][i]; row.t = t; } else row[key] = v.d[j][i]; });
        out[i] = row;
      }
      o[k] = out;
    } else if (v && typeof v === 'object') unpackSeries(v, depth + 1);
  }
}
import { packPol, unpackPol } from './politics/pack';
import { packGeo, unpackGeo } from './wx/geopolitics/pack';

export function serialize(state: GameState): string {
  // v25：保有・注文していない海外銘柄の時間足（ティック）は保存しない。国内の未保有銘柄は直近10日分だけ（日足はすべて残す）。
  // 標準銘柄（約570社）を足した分のセーブ容量をここで空ける
  const keep = new Set<string>([...Object.keys(state.holdings ?? {}), ...((state as any).orders ?? []).map((o: any) => o.companyId)]);
  const data = JSON.stringify(state, function (this: any, k: string, v: unknown) {
    if (k === 'ticks' && this && typeof this.id === 'string' && !keep.has(this.id) && Array.isArray(v)) {
      if (typeof this.cty === 'string' && this.cty !== 'mizuho') return [];
      // 国内の未保有銘柄は直近10日分（80ティック）だけ保存する（読み込み後は30日分まで記録し直す）
      if (v.length > 80) return packSeries(k, v.slice(-80));
    }
    // v35：政治の状態は既定値の欄を省いて保存する（politics/pack.ts）
    if (k === 'pol' && v && typeof v === 'object' && (v as any).c && (v as any).p && !(v as any).pk) return packPol(v as any);
    // v38：世界情勢の国の指標は数値の並びで保存する（wx/geopolitics/pack.ts）
    if (k === 'geo' && v && typeof v === 'object' && (v as any).c && (v as any).ev && !(v as any).pk) return packGeo(v as any);
    return packSeries(k, v);
  });
  const env = { app: 'kabu-casino', version: SAVE_VERSION, savedAt: Date.now(), checksum: checksum(data) };
  return JSON.stringify({ ...env, data: '@@DATA@@' }).replace('"@@DATA@@"', data);
}

/** 旧バージョンのデータを現行形式に変換する */
export function migrate(d: any, from: number): GameState {
  unpackSeries(d); // 列形式で保存したチャートを元の形に戻す（旧形式ならそのまま）
  if (d?.wx?.pol) unpackPol(d.wx.pol); // v35：政治の状態の省いた欄を戻す
  if (d?.wx?.geo) unpackGeo(d.wx.geo); // v38：世界情勢の国の指標を元の形に戻す
  if (from < 2) { d.pendingCasino ??= []; d.jackpotPool ??= 1_000_000; }
  if (from < 3) { d.rouletteHistory ??= []; d.indexHistory ??= []; }
  d.slotFree ??= null;
  if (from < 4) { d.rouletteRounds ??= []; d.conv ??= newConvState(); }
  if (from < 5) { d.ipos ??= []; d.delistedLog ??= []; }
  // v6：国債・金、v7：不動産・宝くじ・競馬・取引台帳は Game の初期化で追加される（既存データはそのまま）
  // v14：コンビニの現金の出入りを日次で取引履歴に記録するための集計欄（足りなければ0で追加）
  if (d.conv && typeof d.conv === 'object') d.conv.cashFlow ??= 0;
  // v15：配当（企業ごとの配当方針 c.dv・権利 divEnt・受取記録 divLog/divBook）、高配当企業・配当ファンドの追加は
  // Game の初期化（ensureDividends・addMissingCompanies・FundSim.ensure）で足りない項目だけを追加する
  // v16：パーソナルアドバイザー（s.advisor）は Game の初期化（AdvisorSim）で無料契約の初期状態を追加する
  // v17：売買提案（s.advisor.tp）は AdvisorSim の初期化で空の記録を追加する
  // v18：自動運用（s.advisor.auto）。項目がない旧セーブはオフとして扱う
  // v19：コンビニの契約形態・経費の内訳・開業ローン（項目がない店舗は自己物件型Aとして扱い、無い経費は0）、
  // 世界経済のテンプレート方式イベント（s.wx.flow。WorldEconomy.ensure が空の状態を追加）、ニュースの重要度・分類（無ければ種類から推定）。
  // 既存の値は書き換えない
  // v46：画面スタイル（s.ui.style）。項目がない旧セーブはスタンダード表示として扱い、何も追加しない（選択を強制しない）
  // v41：年次の軍事力（s.wx.geo.mil）と武力紛争の台帳（s.wx.geo.arm・乱数 ars）。世界情勢の日次の処理（ensureMil・openArm）が、
  //   読み込んだ日の時点から作る。進行中の武力紛争は「この日以降の推計」（late）として集計し、過去の死者・年次変動は作らない。
  //   過去の年表（GeoHist）は旧指標のまま（sum なし）。既存の値は変えない（ここでは何もしない）
  // v40：人生モードを0歳から（s.lt.a0・birth・kid・home・aid・loan）。旧データには追加しない（20歳から始めた人生はそのまま。
  //   出生家庭を後から抽選しない）。無限モードは何も変えない
  // v39：遊び方（s.mode）と人生モード（s.lt）。項目がない旧データは無限モードとして扱い、何も追加しない（選択を強制しない）
  // v38：世界情勢（s.wx.geo）は WorldEconomy.ensure で、読み込んだ時点の経済・政治から国の指標を作る。過去の紛争は作らず、
  //   導入から60日は発生を少なくする。既存の政権・政治の履歴・資産は変えない（ここでは何もしない）
  // v37：ライバルAI・資産家ランキング・人間関係（s.rv）は RivalSim の初期化で、参加の前の状態（活動なし・参加するかを聞く）を追加する。
  //   プレイヤーの資産・取引履歴・実績は変えない。参加した日から活動を始め、過去にさかのぼった計算はしない（ここでは何もしない）
  // v34：ベンチャー投資（s.vc）は VentureSim の初期化で、開始前の6年分の会社と空の保有を追加する（ここでは何もしない）
  // v35：選挙・政党・政治（s.wx.pol）は WorldEconomy.ensure で、現実の基準日（2026年12月）の初期データから作る（ここでは何もしない）
  // v32：キャリアロードマップ（s.career.road）は RoadmapSim の初期化で空の状態を追加する（目標なし・自動受講なし。ここでは何もしない）
  // v31：小さな個人事業（s.solo）は SoloSim の初期化で空の状態を追加する（ここでは何もしない）
  // v20：起業・企業経営（s.firm）は FirmSim の初期化で空の状態を追加する。コンビニの法人化の欄（conv.corp）は無ければ個人事業として扱う
  // v28：会社経営の経営アシストの設定と記録（firm.assist）。古いセーブにはないので、初めて使うときに「詳細アシスト」で作る
  // v27：カジノの世界（s.cw）とプレイヤーの記録・自己制限（s.cplay）。Game のコンストラクタが足りない分を作る（これまでの日別の記録はない）
  // v26：スロットのジャックポットを3種類（s.jp）に。旧セーブの単一ジャックポット（jackpotPool）は MAJOR に引き継ぐ（Game のコンストラクタの ensureJp）。ゲーム別の累計（cstats）はこれからの分だけ
  // v25：標準銘柄（s.lco）は次の日の処理で自動で作る（ここでは何もしない）。格上げした銘柄は id「L番号」の企業として companies に入る。
  // 保有・注文していない海外銘柄の当日のティックは保存しない（読み込み後は空から記録し直す）
  // v24：株価の変動率の集中（economy.vh・vhDay）は無ければ1として扱い、次の日から記録する（ここでは何もしない）。
  // v23：世界の国・地域（s.wx.lite）は次の日の処理で WorldEconomy が自動で作る（ここでは何もしない）。
  // v22：開始資金（旧セーブは100万円で始めたものとして扱う）
  d.startCash ??= 1_000_000;
  // v21：重要な判断（s.dq。未対応の判断カード・同じ出来事の間隔・判断の記録）。無ければ空の状態を追加する
  d.dq ??= { v: 1, seq: 1, q: [], cool: {}, log: [] };
  // v26.1：v26.0 の「施設」（s.firm.firms[].segs[].fac）は廃止した。帳簿価額（土地＋建物＋設備）を会社の現金に戻して取り除く（純資産は変わらない）
  if (from < 30) dropFacilities(d);
  d.version = SAVE_VERSION;
  return d as GameState;
}
/** v26.0 の施設を取り除き、帳簿価額を会社の現金に戻す（何度呼んでも同じ結果） */
export function dropFacilities(d: any): number {
  let back = 0;
  for (const f of d?.firm?.firms ?? []) {
    for (const s of f.segs ?? []) {
      if (!Array.isArray(s.fac)) { delete s.fac; continue; }
      for (const x of s.fac) back += (Number(x.land) || 0) + (Number(x.bldBook) || 0) + (Number(x.eqBook) || 0);
      const add = s.fac.reduce((a: number, x: any) => a + (Number(x.land) || 0) + (Number(x.bldBook) || 0) + (Number(x.eqBook) || 0), 0);
      f.cash = (Number(f.cash) || 0) + add;
      delete s.fac;
    }
  }
  return back;
}

export function validate(d: any): d is GameState {
  return d && typeof d === 'object' && typeof d.cash === 'number' && Number.isFinite(d.cash) && d.cash >= 0
    && Array.isArray(d.companies) && d.companies.length > 0 && typeof d.tick === 'number'
    && d.holdings && typeof d.holdings === 'object' && d.economy && typeof d.economy.rate === 'number'
    && Array.isArray(d.rngState) && d.rngState.length === 4
    // v33：モードは無い（旧データ＝無限）か、決まった値だけ。人生モードは状態がそろっていること（そろっていなければ破損として扱う）
    && (d.mode === undefined || d.mode === 'endless' || (d.mode === 'lifetime' && validLt(d.lt)));
}
function validLt(lt: any): boolean {
  return !!lt && typeof lt === 'object' && typeof lt.day0 === 'number' && typeof lt.last === 'number' && typeof lt.months === 'number'
    && Number.isFinite(lt.arrears) && lt.arrears >= 0 && Array.isArray(lt.rs) && lt.rs.length === 4 && Array.isArray(lt.people) && Array.isArray(lt.chains) && Array.isArray(lt.ask) && !!lt.goal
    // v40：0歳から始めた人生は、出生家庭（抽選済み）と子ども時代の台帳がそろっていること
    && (lt.a0 === undefined || lt.a0 === 20 || (lt.a0 === 0 && !!lt.birth && lt.birth.drawn === true && !!lt.kid && Number.isFinite(lt.kid.d) && Number.isFinite(lt.kid.sav) && lt.kid.sav >= 0));
}

export function deserialize(text: string): GameState {
  let env: any;
  try { env = JSON.parse(text); } catch { throw new Error('セーブデータの形式が正しくありません'); }
  if (!env || env.app !== 'kabu-casino' || !env.data) throw new Error('このゲームのセーブデータではありません');
  if (env.version > SAVE_VERSION) throw new Error('新しいバージョンで作成されたセーブデータです');
  const raw = JSON.stringify(env.data);
  if (checksum(raw) !== env.checksum) throw new Error('セーブデータが破損しています（チェックサム不一致）');
  const st = migrate(env.data, env.version ?? 1);
  if (!validate(st)) throw new Error('セーブデータの内容が不完全です');
  return st;
}

// ===== IndexedDB（使えない環境では localStorage にフォールバック） =====
let dbp: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return lsGet(key);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as string) ?? lsGet(key));
      req.onerror = () => resolve(lsGet(key));
    } catch { resolve(lsGet(key)); }
  });
}

/** 書き込みが終わらない環境（iPhone の Safari で IndexedDB が応答しなくなる・容量不足で中断する）でも、保存の処理が止まり続けないように時間を区切る */
const IDB_TIMEOUT = 8_000;
async function idbSet(key: string, val: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return lsSet(key, val);
  return new Promise((resolve) => {
    let done = false;
    const end = (ok: boolean) => { if (done) return; done = true; clearTimeout(t); resolve(ok); };
    const t = setTimeout(() => end(false), IDB_TIMEOUT);
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => end(true);
      // 容量不足は error ではなく abort だけが来ることがある
      tx.onerror = () => end(false);
      tx.onabort = () => end(false);
    } catch {
      // 接続が切れた（iPhone でアプリを切り替えたあとなど）：次の保存で開き直す
      dbp = null;
      end(false);
    }
  });
}

async function idbDel(key: string) {
  const db = await openDb();
  lsDel(key);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

function lsGet(k: string): string | null { try { return localStorage.getItem(LS_PREFIX + k); } catch { return null; } }
function lsSet(k: string, v: string): boolean { try { localStorage.setItem(LS_PREFIX + k, v); return true; } catch { return false; } }
function lsDel(k: string) { try { localStorage.removeItem(LS_PREFIX + k); } catch { /* noop */ } }

// ===== 圧縮（JSONは繰り返しが多く1/6〜1/10になる） =====
export function compress(text: string): string {
  const bin = deflateSync(strToU8(text), { level: 6 });
  let out = '';
  for (let i = 0; i < bin.length; i += 0x8000) out += String.fromCharCode(...bin.subarray(i, i + 0x8000));
  return 'z1:' + btoa(out);
}
export function decompress(packed: string): string {
  if (!packed.startsWith('z1:')) return packed; // 旧形式（非圧縮JSON）
  const raw = atob(packed.slice(3));
  const bin = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
  return strFromU8(inflateSync(bin));
}
function savedAtOf(text: string): number {
  const m = /"savedAt":(\d+)/.exec(text.slice(0, 200));
  return m ? Number(m[1]) : 0;
}

// ===== クラウド保存（公開ページ上では Claude の保存領域に本人専用で保存） =====
export interface CloudStore { save(packed: string, savedAt: number): Promise<boolean>; load(): Promise<string | null>; clear(): Promise<void> }
let cloud: CloudStore | null = null;
export function setCloudStore(c: CloudStore | null) { cloud = c; }
export function hasCloud() { return !!cloud; }

let lastLocal = 0;
/** 端末内の保存の状態（画面で「保存できていない」と知らせるため） */
export interface SaveHealth { localOk: boolean; idbOk: boolean | null; at: number; size: number }
let health: SaveHealth = { localOk: true, idbOk: null, at: 0, size: 0 };
export const saveHealth = () => health;

/** 状態を保存用の文字列（圧縮済み）にする */
export function packState(state: GameState): string { return compress(serialize(state)); }

/**
 * localStorage の空きを作る。v30.1 までは同じセーブを2つ（本体と1つ前のバックアップ）localStorage に置いており、
 * セーブが大きくなると（長く遊ぶと2MB前後）iPhone の Safari の上限（約5MB＝250万文字）を超えて本体が書けなくなっていた。
 * バックアップは IndexedDB に置くので、localStorage のバックアップはすべて消してよい
 */
function freeLocalSpace() {
  for (let n = 1; n <= SLOT_COUNT; n++) lsDel(backupKey(n));
}

/**
 * 同期保存：ブラウザを閉じる直前でも確実に書き込めるよう、圧縮して localStorage に保存する。
 * v30.1.1：1つ前のデータ（破損時の復旧用）は localStorage ではなく IndexedDB に置く（saveGame）。
 * 書けなかったときも、作ったデータは saveGame が IndexedDB に書く（以前は最後に書けた古いデータを書いていた）
 */
export function saveLocalSync(state: GameState, packed?: string): boolean {
  let ok = false;
  try {
    packed ??= packState(state);
    ok = lsSet(mainKey(), packed);
    if (!ok) { freeLocalSpace(); ok = lsSet(mainKey(), packed); }
    if (ok) lastLocal = Date.now();
    lsSet(metaKey(slot), JSON.stringify(metaOf(state)));
    health = { ...health, localOk: ok, at: Date.now(), size: packed.length };
  } catch { health = { ...health, localOk: false, at: Date.now() }; }
  return ok;
}

let saving = false;
let idbIdle: Promise<void> = Promise.resolve();
let lastCloud = 0;
let lastCloudPacked: string | null = null;
let cloudBusy = false;
let lastIdbPacked: string | null = null;
let lastBackupAt = 0;
const CLOUD_TIMEOUT = 30_000;
/**
 * 保存：localStorage（同期）→ IndexedDB → クラウド。cloudForce でクラウドの間隔制限を無視。
 * どこか1か所に書けたら true。v30.1.1：
 * - IndexedDB に書く途中でも localStorage には毎回書く（以前は前の保存が終わるまで何も保存しなかった）
 * - クラウドへの保存は待たない（応答がないと、その後の自動保存がすべて止まっていた）
 */
export async function saveGame(state: GameState, cloudForce = false): Promise<boolean> {
  let packed: string;
  try { packed = packState(state); } catch { health = { ...health, localOk: false, at: Date.now() }; return false; }
  const localOk = saveLocalSync(state, packed);
  // 枠の切り替え・新しいゲームの前（cloudForce）は、書き込み中の保存が終わるのを待ってから必ず書く
  if (saving && cloudForce) await idbIdle;
  if (saving) return localOk;
  saving = true;
  let idle!: () => void;
  idbIdle = new Promise<void>((r) => { idle = r; });
  const n = slot;
  let idbOk = false;
  try {
    // 1つ前のデータを1分に1回だけ控えとして残す（破損したときの復旧用）
    if (lastIdbPacked && lastIdbPacked !== packed && Date.now() - lastBackupAt > 60_000) {
      if (await idbSet(backupKey(n), lastIdbPacked)) lastBackupAt = Date.now();
    }
    idbOk = await idbSet(mainKey(n), packed);
    if (idbOk) { lastIdbPacked = packed; if (await openDb()) lsDel(backupKey(n)); } // 控えは IndexedDB にあるので、localStorage の古い控えは消して空きを作る
    health = { ...health, idbOk, at: Date.now() };
  } finally { saving = false; idle(); }
  // クラウド保存は枠1だけ（従来の保存先）。終わるのを待たない
  if (cloud && n === 1 && !cloudBusy && packed !== lastCloudPacked && (cloudForce || Date.now() - lastCloud > 20_000)) {
    lastCloud = Date.now();
    cloudBusy = true;
    const c = cloud;
    void Promise.race([c.save(packed, savedAtOf(decompressHead(packed)) || Date.now()).catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), CLOUD_TIMEOUT))])
      .then((done) => { if (done) lastCloudPacked = packed; })
      .finally(() => { cloudBusy = false; });
  }
  return localOk || idbOk;
}
function decompressHead(packed: string) { try { return decompress(packed).slice(0, 200); } catch { return ''; } }

export interface LoadResult { state: GameState | null; recovered: boolean; error?: string; source?: string }

/** 端末内（localStorage・IndexedDB）とクラウドの保存から、壊れていない最新のものを選ぶ */
export async function loadGame(): Promise<LoadResult> {
  const cands: { src: string; text: string }[] = [];
  const push = (src: string, v: string | null) => { if (!v) return; try { cands.push({ src, text: decompress(v) }); } catch { /* 壊れたデータは候補から外す */ } };
  push('local', lsGet(mainKey()));
  push('idb', await idbGetRaw(mainKey()));
  if (cloud && slot === 1) {
    const c = await Promise.race([cloud.load().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 10_000))]);
    push('cloud', c);
  }
  push('local-backup', lsGet(backupKey()));
  push('idb-backup', await idbGetRaw(backupKey()));
  if (!cands.length) return { state: null, recovered: false };
  cands.sort((a, b) => savedAtOf(b.text) - savedAtOf(a.text));
  let firstErr = '';
  for (const c of cands) {
    try {
      const st = deserialize(c.text);
      return { state: st, recovered: !!firstErr || c.src.endsWith('backup'), error: firstErr || undefined, source: c.src };
    } catch (e) { firstErr ||= (e as Error).message; }
  }
  return { state: null, recovered: false, error: firstErr };
}

async function idbGetRaw(key: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    let done = false;
    const end = (v: string | null) => { if (done) return; done = true; clearTimeout(t); resolve(v); };
    const t = setTimeout(() => end(null), IDB_TIMEOUT);
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => end((req.result as string) ?? null);
      req.onerror = () => end(null);
    } catch { dbp = null; end(null); }
  });
}

export async function clearSave() {
  lastCloudPacked = null; lastIdbPacked = null;
  lsDel(metaKey(slot));
  await idbDel(mainKey());
  await idbDel(backupKey());
  if (slot === 1) await cloud?.clear().catch(() => undefined);
}

export const lastLocalSave = () => lastLocal;

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.6, muted: false, reduceMotion: false, skipAnimations: false, noFlash: false, speed: 1, favorites: [], theme: 'light', popups: 'important',
};

export function loadSettings(): Settings {
  let reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* noop */ }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as Settings;
      // v16：速さは 停止・1・2・5・10倍。旧設定の 0.5→1、4→5、8・16→10 に読み替える
      const OLD_SPEED: Record<number, number> = { 0.5: 1, 4: 5, 8: 10, 16: 10 };
      if (OLD_SPEED[s.speed as number] !== undefined) s.speed = OLD_SPEED[s.speed as number] as typeof s.speed;
      if (s.speed !== 0 && !(SPEEDS as readonly number[]).includes(s.speed)) s.speed = 1; // 不正な値（手で書き換えた等）は1倍速に
      if (s.resume !== undefined && !(SPEEDS as readonly number[]).includes(s.resume)) delete s.resume; // v41.1：再開の速さ（無い・不正なら通常）
      return s;
    }
  } catch { /* noop */ }
  return { ...DEFAULT_SETTINGS, reduceMotion: reduce };
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* noop */ }
}
