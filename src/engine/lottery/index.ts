// 宝くじシステム：販売・抽選（ゲーム内時間で自動）・照合・未受取賞金の管理
import { gambleBlock } from '../lifetime/age';
import type { CalEvent } from '../calendar';
import type { ExtHost, Extension } from '../ext';
import {
  DRAW_GAMES, LOTTERIES, LOTTERY_MAP, MAX_BARA_PER_DRAW, MAX_LINES_PER_PURCHASE, MAX_PER_DRAW, MAX_PER_PURCHASE, SCHEDULED, TICK_CLOCK, DRAW_TICK,
  drawDay, drawTick, drawsBetween, firstDrawFrom, saleAt, openTick, fmtGroup, fmtNumber,
  type LotteryDef, type LotteryId,
} from './games';
import { NUMS, drawWinning, makeBara, makeBlock, matchTickets, ticketCount } from './draw';
import { allSame, lotoTier, type NumBet } from './math';
import { NUM_NPC, drawLotoNumbers, npcScale, numWinKind, pickDistinct, settleLoto, settleNumbers, type LotoResult, type NumPick, type NumPool, type NumbersResult } from './pari';
import { SCRATCH_TIERS, drawScratchTier, scratchLayout } from './scratch';
import { randInt } from '../rng';

export * from './games';
export type { LotoResult, NumbersResult, NumPick } from './pari';

/** 抽選結果（回号ごと） */
export interface DrawRecord {
  g: LotteryId;
  /** 回（0始まり。表示は第n+1回） */
  n: number;
  day: number;
  /** 組＋番号くじの当選番号（draw.ts の表現） */
  w?: number[][];
  /** 全国の発売ユニット数 */
  units?: number;
  loto?: LotoResult;
  num?: NumbersResult;
}

export type BuyMode = 'bara' | 'renban' | 'free' | 'manual' | 'quick';

/** 購入した券（回号ごと・購入1回ごと） */
export interface Purchase {
  id: number;
  g: LotteryId;
  n: number;
  day: number;
  tick: number;
  cost: number;
  /** 枚数・口数 */
  qty: number;
  mode: BuyMode;
  /** 連番ブロック [組, 開始インデックス, 枚数]... */
  blocks?: number[];
  /** バラ：組×100000＋番号インデックス */
  bara?: number[];
  /** ロト：選んだ数字（昇順） */
  lines?: number[][];
  /** ナンバーズ：買い目 */
  picks?: NumPick[];
  /** open=抽選前、won=当選、lost=はずれ */
  st: 'open' | 'won' | 'lost';
  prize: number;
  /** 等級ごとの当選（tier：等級インデックス、kind：ナンバーズの払戻種類） */
  wins?: { tier: number; kind?: string; count: number; amount: number }[];
  /** 高額当選した券（組×100000＋番号）／当たったロトの口インデックス */
  hits?: { code: number; tier: number }[];
  claimed: boolean;
  /** 古い記録のため番号の詳細を省略した */
  compact?: boolean;
}

export interface ScratchCard {
  id: number;
  day: number;
  tick: number;
  /** 等級（-1＝はずれ） */
  tier: number;
  prize: number;
  /** 3×3の絵柄 */
  cells: number[];
  revealed: boolean;
  claimed: boolean;
}

export interface LotteryStats { spent: number; won: number; claimed: number; biggest: number; tickets: number; byGame: Partial<Record<LotteryId, { spent: number; won: number }>> }

export interface LotteryState {
  v: 2;
  nextId: number;
  /** 次に処理する回（これより前の回は処理済み） */
  next: Partial<Record<LotteryId, number>>;
  /** 抽選結果（新しい順） */
  draws: Partial<Record<LotteryId, DrawRecord[]>>;
  /** キャリーオーバー（ロト：1等へ、ナンバーズ：種類ごと） */
  carry: { loto6: number; loto7: number; n3: Record<NumPool, number>; n4: Record<NumPool, number> };
  tickets: Purchase[];
  scratch: ScratchCard[];
  stats: LotteryStats;
}

export const newLotteryState = (): LotteryState => ({
  v: 2, nextId: 1, next: {}, draws: {},
  carry: { loto6: 0, loto7: 0, n3: { S: 0, B: 0, M: 0 }, n4: { S: 0, B: 0, M: 0 } },
  tickets: [], scratch: [],
  stats: { spent: 0, won: 0, claimed: 0, biggest: 0, tickets: 0, byGame: {} },
});

const KEEP_DRAWS: Record<string, number> = { mini: 60, n3: 60, n4: 60, loto6: 80, loto7: 60, normal: 36, jumbo: 24, super: 24, millionaire: 16, mega: 16 };
const KEEP_SETTLED = 300;
const KEEP_DETAIL = 60;
const KEEP_SCRATCH = 120;

export type BuyResult = { ok: true; p: Purchase } | { ok: false; msg: string };

export const drawLabel = (d: LotteryDef, n: number) => `第${n + 1}回`;
export const ticketLabel = (d: LotteryDef, code: number) => `${fmtGroup(d, Math.floor(code / NUMS))} ${fmtNumber(code % NUMS)}番`;

export class LotterySim implements Extension {
  constructor(private h: ExtHost) {
    const s = h.s as any;
    const old = s.lottery;
    if (!old || typeof old !== 'object' || old.v !== 2) s.lottery = { ...newLotteryState(), ...(old && old.v === 2 ? old : {}) };
    const st = this.st;
    // 欠けている項目を補う（旧セーブ・将来の追加）
    const base = newLotteryState();
    st.next ??= {}; st.draws ??= {}; st.tickets ??= []; st.scratch ??= [];
    st.carry = { ...base.carry, ...(st.carry ?? {}) };
    st.stats = { ...base.stats, ...(st.stats ?? {}), byGame: { ...(st.stats?.byGame ?? {}) } };
    st.nextId ??= 1;
    // 導入時点より後の回から抽選する（過去の回は抽選しない）
    for (const d of SCHEDULED) if (st.next[d.id] === undefined) st.next[d.id] = firstDrawFrom(d, h.tick + 1);
  }
  get st(): LotteryState { return (this.h.s as any).lottery; }
  get tick() { return this.h.tick; }

  // ===== 本体からの呼び出し =====
  stepDay(_day: number) { this.process(); }
  stepTick() { this.process(); }

  /** 抽選時刻を過ぎた回をすべて（順番に1回ずつ）抽選する。最後に処理した回を保存するので倍速でも漏れ・重複がない */
  process() {
    const now = this.tick;
    let changed = false;
    for (const d of SCHEDULED) {
      let n = this.st.next[d.id] ?? firstDrawFrom(d, now + 1);
      while (drawTick(d, n) <= now) {
        this.runDraw(d, n);
        n++;
        this.st.next[d.id] = n;
        changed = true;
      }
    }
    if (changed) this.prune();
  }

  assets() { return this.unclaimedTotal(); }
  liabilities() { return 0; }

  calendar(from: number, to: number): CalEvent[] {
    const out: CalEvent[] = [];
    const daily = new Set<number>();
    for (const d of SCHEDULED) {
      for (const n of drawsBetween(d, from, to)) {
        const day = drawDay(d, n);
        if (d.sched!.period === 1) { daily.add(day); continue; }
        const big = d.kind === 'draw' && d.id !== 'normal';
        const carry = d.id === 'loto6' || d.id === 'loto7' ? this.st.carry[d.id] : 0;
        out.push({
          day, tick: DRAW_TICK, kind: 'lottery', label: `${d.name} 抽選`,
          sub: `${drawLabel(d, n)}・${TICK_CLOCK[DRAW_TICK]}抽選${carry > 0 && n === this.st.next[d.id] ? '・キャリーオーバー発生中' : ''}`,
          route: d.kind === 'draw' ? `/lottery/draw/${d.id}` : d.kind === 'loto' ? `/lottery/loto/${d.id}` : '/lottery/results', important: big,
        });
        if (d.kind === 'draw') {
          const oDay = Math.floor(openTick(d, n) / 8);
          if (oDay >= from && oDay <= to && d.sched!.saleDays < d.sched!.period + 1) {
            out.push({ day: oDay, kind: 'lotterySale', label: `${d.name} 発売開始`, sub: `${drawLabel(d, n)}・締切 抽選日の${TICK_CLOCK[DRAW_TICK - 1]}`, route: `/lottery/draw/${d.id}` });
          }
        }
      }
    }
    for (const day of daily) out.push({ day, tick: DRAW_TICK, kind: 'lottery', label: 'ミニ・デジット3/4 抽選', sub: `毎日${TICK_CLOCK[DRAW_TICK]}抽選`, route: '/lottery/results' });
    return out.sort((a, b) => a.day - b.day);
  }

  // ===== 照会 =====
  def(id: LotteryId) { return LOTTERY_MAP[id]; }
  sale(id: LotteryId) { return saleAt(LOTTERY_MAP[id], this.tick); }
  history(id: LotteryId): DrawRecord[] { return this.st.draws[id] ?? []; }
  record(id: LotteryId, n: number): DrawRecord | undefined { return this.history(id).find((r) => r.n === n); }
  /** 確定済みで未受取の賞金（抽選済みの当選＋開示済みスクラッチ） */
  unclaimedTotal(): number {
    let v = 0;
    for (const p of this.st.tickets) if (p.st === 'won' && !p.claimed) v += p.prize;
    for (const c of this.st.scratch) if (c.revealed && !c.claimed) v += c.prize;
    return v;
  }
  /** ダッシュボード用 */
  stats() {
    const s = this.st.stats;
    return { spent: s.spent, won: s.won, net: s.won - s.spent, unclaimed: this.unclaimedTotal() };
  }
  openTickets(id?: LotteryId) { return this.st.tickets.filter((p) => p.st === 'open' && (!id || p.g === id)); }
  /** 回号に購入済みの枚数 */
  qtyFor(id: LotteryId, n: number) { return this.st.tickets.filter((p) => p.g === id && p.n === n).reduce((a, p) => a + p.qty, 0); }

  // ===== 購入 =====
  private check(d: LotteryDef): { n: number } | string {
    const s = saleAt(d, this.tick);
    { const ab = gambleBlock(this.h.s); if (ab) return ab; }
    if (!s.onSale) return `${d.name}は現在販売していません（次回 ${drawLabel(d, s.n)} の発売を待ってください）`;
    return { n: s.n };
  }
  private charge(d: LotteryDef, cost: number, label: string): boolean {
    if (!this.h.pay(cost, 'lottery', label)) return false;
    const st = this.st.stats;
    st.spent += cost;
    const b = (st.byGame[d.id] ??= { spent: 0, won: 0 });
    b.spent += cost;
    return true;
  }
  private add(p: Omit<Purchase, 'id' | 'day' | 'tick' | 'st' | 'prize' | 'claimed'>): Purchase {
    const full: Purchase = { id: this.st.nextId++, day: this.h.day, tick: this.tick, st: 'open', prize: 0, claimed: false, ...p };
    this.st.tickets.unshift(full);
    this.st.stats.tickets += full.qty;
    this.h.changed();
    return full;
  }

  /** 組＋番号くじ：mode=bara（10枚1組・下1桁0〜9）/renban（連続番号）/free（枚数指定・番号はランダム） */
  buyDraw(id: LotteryId, mode: 'bara' | 'renban' | 'free', qty: number): BuyResult {
    const d = LOTTERY_MAP[id];
    if (!d || d.kind !== 'draw') return { ok: false, msg: '種類が正しくありません' };
    const c = this.check(d);
    if (typeof c === 'string') return { ok: false, msg: c };
    qty = Math.floor(qty);
    if (!(qty >= 1) || qty > MAX_PER_PURCHASE) return { ok: false, msg: `1回の購入は1〜${MAX_PER_PURCHASE.toLocaleString()}枚です` };
    if (mode !== 'free' && qty % 10 !== 0) return { ok: false, msg: 'バラ・連番は10枚単位です' };
    const mine = this.st.tickets.filter((p) => p.g === id && p.n === c.n);
    const already = mine.reduce((a, p) => a + p.qty, 0);
    if (already + qty > MAX_PER_DRAW) return { ok: false, msg: `1回号あたり${MAX_PER_DRAW.toLocaleString()}枚までです（購入済み ${already.toLocaleString()}枚）` };
    const baraNow = mine.reduce((a, p) => a + (p.bara?.length ?? 0), 0);
    if (mode !== 'renban' && baraNow + qty > MAX_BARA_PER_DRAW) return { ok: false, msg: `バラ・枚数指定は1回号あたり${MAX_BARA_PER_DRAW.toLocaleString()}枚までです（連番なら${MAX_PER_DRAW.toLocaleString()}枚まで）` };
    const cost = qty * d.price;
    if (cost > this.h.s.cash) return { ok: false, msg: '現金が足りません' };
    // 重複しない番号を用意（券番号の選択は結果に影響しないが、念のため賭けの乱数を使う）
    const r = this.h.casinoRng;
    const blocks: number[] = [], baraTaken = new Set<number>();
    for (const p of mine) { if (p.blocks) blocks.push(...p.blocks); if (p.bara) for (const x of p.bara) baraTaken.add(x); }
    const inBlocks = (g: number, i: number) => { for (let b = 0; b < blocks.length; b += 3) if (blocks[b] === g && i >= blocks[b + 1] && i < blocks[b + 1] + blocks[b + 2]) return true; return false; };
    let newBlocks: number[] | undefined, bara: number[] | undefined;
    if (mode === 'renban') {
      const blk = makeBlock(d, r, qty, (g, a, len) => {
        for (let b = 0; b < blocks.length; b += 3) if (blocks[b] === g && a < blocks[b + 1] + blocks[b + 2] && blocks[b + 1] < a + len) return true;
        for (const x of baraTaken) if (Math.floor(x / NUMS) === g && x % NUMS >= a && x % NUMS < a + len) return true;
        return false;
      });
      if (!blk) return { ok: false, msg: '連番の空きが見つかりませんでした' };
      newBlocks = blk;
    } else {
      bara = makeBara(d, r, qty, mode === 'bara', (g, i) => baraTaken.has(g * NUMS + i) || inBlocks(g, i));
      if (bara.length !== qty) return { ok: false, msg: '番号の割り当てに失敗しました' };
    }
    if (!this.charge(d, cost, `${d.name} ${drawLabel(d, c.n)} ${qty.toLocaleString()}枚`)) return { ok: false, msg: '現金が足りません' };
    return { ok: true, p: this.add({ g: id, n: c.n, cost, qty, mode, blocks: newBlocks, bara }) };
  }

  /** ロト：lines は各口の数字（重複なし・範囲内） */
  buyLoto(id: LotteryId, lines: number[][], mode: 'manual' | 'quick' = 'manual'): BuyResult {
    const d = LOTTERY_MAP[id];
    if (!d || d.kind !== 'loto') return { ok: false, msg: '種類が正しくありません' };
    const c = this.check(d);
    if (typeof c === 'string') return { ok: false, msg: c };
    const L = d.loto!;
    if (!lines.length || lines.length > MAX_LINES_PER_PURCHASE) return { ok: false, msg: `1回の購入は1〜${MAX_LINES_PER_PURCHASE}口です` };
    const clean: number[][] = [];
    for (const l of lines) {
      const u = [...new Set(l.map((x) => Math.floor(x)))].sort((a, b) => a - b);
      if (u.length !== L.pick || u.some((x) => !(x >= 1 && x <= L.max))) return { ok: false, msg: `1〜${L.max}から異なる${L.pick}個の数字を選んでください` };
      clean.push(u);
    }
    const cost = clean.length * d.price;
    if (!this.charge(d, cost, `${d.name} ${drawLabel(d, c.n)} ${clean.length}口`)) return { ok: false, msg: '現金が足りません' };
    return { ok: true, p: this.add({ g: id, n: c.n, cost, qty: clean.length, mode, lines: clean }) };
  }

  /** ナンバーズ */
  buyNumbers(id: LotteryId, picks: NumPick[]): BuyResult {
    const d = LOTTERY_MAP[id];
    if (!d || d.kind !== 'numbers') return { ok: false, msg: '種類が正しくありません' };
    const c = this.check(d);
    if (typeof c === 'string') return { ok: false, msg: c };
    const n = d.digits!;
    const clean: NumPick[] = [];
    for (const p of picks) {
      const digits = p.d.map((x) => Math.floor(x));
      if (digits.length !== n || digits.some((x) => !(x >= 0 && x <= 9))) return { ok: false, msg: `${n}桁の数字を選んでください` };
      if (!(['S', 'B', 'SET', 'M'] as NumBet[]).includes(p.t)) return { ok: false, msg: '申込方法が正しくありません' };
      if (p.t === 'M' && n !== 3) return { ok: false, msg: 'ミニはデジット3だけです' };
      if ((p.t === 'B' || p.t === 'SET') && allSame(digits)) return { ok: false, msg: 'すべて同じ数字はボックス・セットで申し込めません' };
      const q = Math.floor(p.q);
      if (!(q >= 1 && q <= 1000)) return { ok: false, msg: '口数は1〜1000です' };
      clean.push({ d: digits, t: p.t, q });
    }
    if (!clean.length || clean.length > 50) return { ok: false, msg: '買い目は1〜50件です' };
    const qty = clean.reduce((a, p) => a + p.q, 0);
    const cost = qty * d.price;
    if (!this.charge(d, cost, `${d.name} ${drawLabel(d, c.n)} ${qty}口`)) return { ok: false, msg: '現金が足りません' };
    return { ok: true, p: this.add({ g: id, n: c.n, cost, qty, mode: 'manual', picks: clean }) };
  }

  /** クイックピック（ランダム選択）。選び方は当選確率に影響しない */
  quickLoto(id: LotteryId, count: number): number[][] {
    const L = LOTTERY_MAP[id].loto!;
    return Array.from({ length: count }, () => pickDistinct(this.h.casinoRng, L.max, L.pick).sort((a, b) => a - b));
  }
  quickDigits(n: number): number[] { return Array.from({ length: n }, () => randInt(this.h.casinoRng, 10)); }

  /** スクラッチ：購入した瞬間に等級と絵柄を確定して保存 */
  buyScratch(qty: number): { ok: true; cards: ScratchCard[] } | { ok: false; msg: string } {
    const d = LOTTERY_MAP.scratch;
    qty = Math.floor(qty);
    if (!(qty >= 1 && qty <= 100)) return { ok: false, msg: '1回の購入は1〜100枚です' };
    if (this.st.scratch.filter((c) => !c.revealed).length + qty > 200) return { ok: false, msg: '未開封のカードは200枚までです。先に削ってください' };
    if (!this.charge(d, qty * d.price, `${d.name} ${qty}枚`)) return { ok: false, msg: '現金が足りません' };
    const cards: ScratchCard[] = [];
    for (let k = 0; k < qty; k++) {
      const tier = drawScratchTier(this.h.casinoRng);
      cards.push({ id: this.st.nextId++, day: this.h.day, tick: this.tick, tier, prize: tier >= 0 ? SCRATCH_TIERS[tier].prize : 0, cells: scratchLayout(tier, this.h.casinoRng), revealed: false, claimed: false });
    }
    this.st.scratch.unshift(...cards.reverse());
    this.st.stats.tickets += qty;
    this.h.changed();
    return { ok: true, cards: cards.reverse() };
  }
  /** 開示（削り終わり・一括開示）。結果は購入時に確定済み */
  revealScratch(id: number): ScratchCard | null {
    const c = this.st.scratch.find((x) => x.id === id);
    if (!c) return null;
    if (!c.revealed) {
      c.revealed = true;
      if (c.prize > 0) this.addWon('scratch', c.prize);
      this.h.changed();
    }
    return c;
  }

  // ===== 受け取り =====
  claim(id: number): number {
    const p = this.st.tickets.find((x) => x.id === id);
    if (p && p.st === 'won' && !p.claimed && p.prize > 0) {
      p.claimed = true;
      const d = LOTTERY_MAP[p.g];
      this.h.earn(p.prize, 'lottery', `${d.name} ${drawLabel(d, p.n)} 当選金`);
      this.st.stats.claimed += p.prize;
      this.h.changed();
      return p.prize;
    }
    const c = this.st.scratch.find((x) => x.id === id);
    if (c && c.revealed && !c.claimed && c.prize > 0) {
      c.claimed = true;
      this.h.earn(c.prize, 'lottery', `${LOTTERY_MAP.scratch.name} ${SCRATCH_TIERS[c.tier].name} 当選金`);
      this.st.stats.claimed += c.prize;
      this.h.changed();
      return c.prize;
    }
    return 0;
  }
  claimAll(): number {
    let total = 0;
    for (const p of this.st.tickets) if (p.st === 'won' && !p.claimed) total += this.claim(p.id);
    for (const c of this.st.scratch) if (c.revealed && !c.claimed && c.prize > 0) total += this.claim(c.id);
    return total;
  }

  private addWon(id: LotteryId, amount: number) {
    const st = this.st.stats;
    st.won += amount;
    st.biggest = Math.max(st.biggest, amount);
    const b = (st.byGame[id] ??= { spent: 0, won: 0 });
    b.won += amount;
  }

  // ===== 抽選 =====
  private runDraw(d: LotteryDef, n: number) {
    const st = this.st;
    const day = drawDay(d, n);
    const mine = st.tickets.filter((p) => p.g === d.id && p.n === n && p.st === 'open');
    const rec: DrawRecord = { g: d.id, n, day };
    const sentiment = this.h.s.economy?.sentiment ?? 0;
    if (d.kind === 'draw') {
      rec.w = drawWinning(d, this.h.casinoRng);
      rec.units = Math.max(1, Math.round(d.units! * npcScale(this.h.rng, sentiment)));
      for (const p of mine) {
        const m = matchTickets(d, rec.w, p.blocks ?? [], p.bara ?? []);
        p.wins = m.counts.map((count, tier) => ({ tier, count, amount: count * d.tiers![tier].prize })).filter((x) => x.count > 0);
        p.hits = m.tickets.slice(0, 50);
        this.finish(d, p);
      }
    } else if (d.kind === 'loto') {
      const L = d.loto!;
      const nums = drawLotoNumbers(d, this.h.casinoRng);
      const playerWins = L.tiers.map(() => 0);
      let playerLines = 0;
      const lineTiers = mine.map((p) => p.lines!.map((l) => { const t = lotoTier(L, l, nums.main, nums.bonus); if (t >= 0) playerWins[t]++; return t; }));
      for (const p of mine) playerLines += p.lines!.length;
      const carryIn = st.carry[d.id as 'loto6' | 'loto7'];
      const boost = Math.min(0.5, carryIn / (L.npcLines * d.price) * 0.15);
      const npc = Math.round(L.npcLines * npcScale(this.h.rng, sentiment, boost));
      rec.loto = settleLoto(d, nums, npc, playerLines, playerWins, carryIn, this.h.rng);
      st.carry[d.id as 'loto6' | 'loto7'] = rec.loto.carryOut;
      mine.forEach((p, k) => {
        const by = new Map<number, number>();
        const hits: { code: number; tier: number }[] = [];
        lineTiers[k].forEach((t, li) => { if (t >= 0) { by.set(t, (by.get(t) ?? 0) + 1); hits.push({ code: li, tier: t }); } });
        p.wins = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([tier, count]) => ({ tier, count, amount: count * rec.loto!.prize[tier] }));
        p.hits = hits.slice(0, 200);
        this.finish(d, p);
      });
      if (rec.loto.carryOut >= 3e8 && rec.loto.carryOut > carryIn) {
        this.h.news({ title: `${d.name}、キャリーオーバー${Math.floor(rec.loto.carryOut / 1e8)}億円超`, body: `${drawLabel(d, n)}は1等該当なし。次回の1等は最高${Math.round(L.capCarry / 1e8)}億円になります。`, importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
      }
    } else if (d.kind === 'numbers') {
      const nd = d.digits!;
      const digits = Array.from({ length: nd }, () => randInt(this.h.casinoRng, 10));
      const scale = npcScale(this.h.rng, sentiment);
      const base = NUM_NPC[nd];
      const npc = { S: Math.round(base.S * scale), B: Math.round(base.B * scale), SET: Math.round(base.SET * scale), M: Math.round(base.M * scale) };
      const picks = mine.flatMap((p) => p.picks!);
      const key = d.id as 'n3' | 'n4';
      rec.num = settleNumbers(nd, d, digits, npc, picks, st.carry[key], this.h.rng);
      st.carry[key] = rec.num.carryOut;
      for (const p of mine) {
        const by = new Map<string, number>();
        p.picks!.forEach((pk) => { const k = numWinKind(nd, pk, digits); if (k) by.set(k, (by.get(k) ?? 0) + pk.q); });
        p.wins = [...by.entries()].map(([kind, count]) => ({ tier: 0, kind, count, amount: count * rec.num!.pay[kind as keyof NumbersResult['pay']] }));
        p.hits = p.picks!.map((pk, i) => ({ code: i, tier: numWinKind(nd, pk, digits) ? 0 : -1 })).filter((x) => x.tier >= 0);
        this.finish(d, p);
      }
    }
    const list = (st.draws[d.id] ??= []);
    list.unshift(rec);
    if (list.length > (KEEP_DRAWS[d.id] ?? 40)) list.length = KEEP_DRAWS[d.id] ?? 40;
    if (d.kind === 'draw' && d.id !== 'mini' && d.id !== 'normal') {
      const w1 = rec.w![0][0];
      this.h.news({ title: `${d.name}${drawLabel(d, n)} 当選番号発表`, body: `1等は${ticketLabel(d, w1)}。賞金を確認して受け取ってください。`, importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
    }
    if (mine.length) {
      const won = mine.reduce((a, p) => a + p.prize, 0);
      if (won > 0) this.h.notify(`${d.name} ${drawLabel(d, n)}：当選 ${won.toLocaleString()}円（宝くじ売り場で受け取れます）`, won >= 1e6 ? 'gold' : 'pos');
      else this.h.notify(`${d.name} ${drawLabel(d, n)}：今回は当選がありませんでした`, 'neu');
    }
  }

  private finish(d: LotteryDef, p: Purchase) {
    p.prize = (p.wins ?? []).reduce((a, w) => a + w.amount, 0);
    p.st = p.prize > 0 ? 'won' : 'lost';
    if (p.prize > 0) this.addWon(d.id, p.prize);
  }

  /** セーブ容量の管理：未抽選・未受取は消さない。古い記録は番号の詳細を省く */
  private prune() {
    const st = this.st;
    let settled = 0;
    const keep: Purchase[] = [];
    for (const p of st.tickets) {
      const done = p.st === 'lost' || (p.st === 'won' && p.claimed);
      if (!done) { keep.push(p); continue; }
      settled++;
      if (settled > KEEP_SETTLED) continue;
      if (settled > KEEP_DETAIL && !p.compact) { delete p.bara; delete p.lines; delete p.picks; p.compact = true; }
      keep.push(p);
    }
    st.tickets = keep;
    let old = 0;
    st.scratch = st.scratch.filter((c) => {
      if (!c.revealed || (c.prize > 0 && !c.claimed)) return true;
      return ++old <= KEEP_SCRATCH;
    });
  }
  /** スクラッチの履歴整理（画面から呼ぶ） */
  tidy() { this.prune(); }
}

export { ticketCount };
