import { randInt, type Rng } from '../engine/rng';

export interface Card { r: number; s: number } // r: 1(A)..13(K), s: 0..3
export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export class Shoe {
  cards: Card[] = [];
  private pos = 0;
  constructor(private decks: number, private rng: Rng) { this.shuffle(); }
  shuffle() {
    this.cards = [];
    for (let d = 0; d < this.decks; d++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) this.cards.push({ r, s });
    // Fisher-Yates
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = randInt(this.rng, i + 1);
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
    this.pos = 0;
  }
  get remaining() { return this.cards.length - this.pos; }
  /** 残り25%を切ったら次のラウンド前にシャッフル */
  needsShuffle() { return this.pos > this.cards.length * 0.75; }
  draw(): Card { if (this.pos >= this.cards.length) this.shuffle(); return this.cards[this.pos++]; }
}

// ===== ブラックジャック =====
export function bjValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, aces = 0;
  for (const c of cards) { total += Math.min(10, c.r); if (c.r === 1) aces++; }
  let soft = false;
  if (aces > 0 && total + 10 <= 21) { total += 10; soft = true; }
  return { total, soft };
}
export const isBlackjack = (cards: Card[]) => cards.length === 2 && bjValue(cards).total === 21;

export interface BjHand { cards: Card[]; bet: number; done: boolean; doubled: boolean; fromSplit: boolean; splitAces: boolean }

export type BjPhase = 'idle' | 'player' | 'dealer' | 'done';

export interface BjRound {
  hands: BjHand[];
  active: number;
  dealer: Card[];
  phase: BjPhase;
  results: { outcome: 'win' | 'lose' | 'push' | 'blackjack'; payout: number }[];
}

export function bjDeal(shoe: Shoe, bet: number): BjRound {
  if (shoe.needsShuffle()) shoe.shuffle();
  const p = [shoe.draw()], d = [shoe.draw()];
  p.push(shoe.draw()); d.push(shoe.draw());
  const round: BjRound = { hands: [{ cards: p, bet, done: false, doubled: false, fromSplit: false, splitAces: false }], active: 0, dealer: d, phase: 'player', results: [] };
  if (isBlackjack(p) || isBlackjack(d)) { round.hands[0].done = true; round.phase = 'dealer'; }
  return round;
}

export const canDouble = (r: BjRound) => { const h = r.hands[r.active]; return r.phase === 'player' && h && h.cards.length === 2 && !h.done && !h.splitAces; };
export const canSplit = (r: BjRound) => {
  const h = r.hands[r.active];
  return r.phase === 'player' && r.hands.length === 1 && h.cards.length === 2 && Math.min(10, h.cards[0].r) === Math.min(10, h.cards[1].r);
};

function advance(r: BjRound) {
  while (r.active < r.hands.length && r.hands[r.active].done) r.active++;
  if (r.active >= r.hands.length) r.phase = 'dealer';
}

export function bjHit(r: BjRound, shoe: Shoe) {
  const h = r.hands[r.active];
  h.cards.push(shoe.draw());
  if (bjValue(h.cards).total >= 21) h.done = true;
  advance(r);
}
export function bjStand(r: BjRound) { r.hands[r.active].done = true; advance(r); }
export function bjDouble(r: BjRound, shoe: Shoe) {
  const h = r.hands[r.active];
  h.bet *= 2; h.doubled = true; h.cards.push(shoe.draw()); h.done = true; advance(r);
}
export function bjSplit(r: BjRound, shoe: Shoe) {
  const h = r.hands[0];
  const aces = h.cards[0].r === 1;
  const a: BjHand = { cards: [h.cards[0], shoe.draw()], bet: h.bet, done: false, doubled: false, fromSplit: true, splitAces: aces };
  const b: BjHand = { cards: [h.cards[1], shoe.draw()], bet: h.bet, done: false, doubled: false, fromSplit: true, splitAces: aces };
  // スプリットしたエースは1枚ずつで終了
  if (aces) { a.done = true; b.done = true; }
  for (const x of [a, b]) if (bjValue(x.cards).total === 21) x.done = true;
  r.hands = [a, b];
  r.active = 0;
  advance(r);
}

/** ディーラーはソフト17でスタンド */
export function bjDealerPlay(r: BjRound, shoe: Shoe) {
  const allBust = r.hands.every((h) => bjValue(h.cards).total > 21);
  const natural = r.hands.length === 1 && isBlackjack(r.hands[0].cards);
  if (!allBust && !natural) {
    while (bjValue(r.dealer).total < 17) r.dealer.push(shoe.draw());
  }
  const dv = bjValue(r.dealer).total;
  const dBJ = isBlackjack(r.dealer);
  r.results = r.hands.map((h) => {
    const pv = bjValue(h.cards).total;
    const pBJ = !h.fromSplit && isBlackjack(h.cards);
    if (pBJ && dBJ) return { outcome: 'push', payout: h.bet };
    if (pBJ) return { outcome: 'blackjack', payout: h.bet * 2.5 };
    if (dBJ) return { outcome: 'lose', payout: 0 };
    if (pv > 21) return { outcome: 'lose', payout: 0 };
    if (dv > 21 || pv > dv) return { outcome: 'win', payout: h.bet * 2 };
    if (pv === dv) return { outcome: 'push', payout: h.bet };
    return { outcome: 'lose', payout: 0 };
  });
  r.phase = 'done';
}

/** 基本戦略（テスト・ヒント表示用） */
export function basicStrategy(r: BjRound): 'hit' | 'stand' | 'double' | 'split' {
  const h = r.hands[r.active];
  const up = Math.min(10, r.dealer[0].r) === 1 ? 11 : Math.min(10, r.dealer[0].r);
  const { total, soft } = bjValue(h.cards);
  if (canSplit(r)) {
    const v = Math.min(10, h.cards[0].r);
    if (v === 1 || v === 8) return 'split';
    if ((v === 2 || v === 3 || v === 7) && up <= 7) return 'split';
    if (v === 6 && up <= 6) return 'split';
    if (v === 9 && up !== 7 && up < 10) return 'split';
    if (v === 4 && (up === 5 || up === 6)) return 'split';
  }
  const dbl = canDouble(r);
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18) return dbl && up >= 3 && up <= 6 ? 'double' : up >= 9 ? 'hit' : 'stand';
    if (dbl && ((total >= 15 && up >= 4 && up <= 6) || (total >= 13 && up >= 5 && up <= 6))) return 'double';
    return 'hit';
  }
  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total === 11) return dbl ? 'double' : 'hit';
  if (total === 10) return dbl && up <= 9 ? 'double' : 'hit';
  if (total === 9) return dbl && up >= 3 && up <= 6 ? 'double' : 'hit';
  return 'hit';
}

// ===== バカラ =====
export const bacValue = (cards: Card[]) => cards.reduce((a, c) => a + (c.r >= 10 ? 0 : c.r), 0) % 10;
export type BacSide = 'player' | 'banker' | 'tie';
export const BAC_PAYOUT: Record<BacSide, number> = { player: 2, banker: 1.95, tie: 9 }; // 元本込み

export interface BacRound { player: Card[]; banker: Card[]; winner: BacSide; pv: number; bv: number }

export function bacPlay(shoe: Shoe): BacRound {
  if (shoe.needsShuffle()) shoe.shuffle();
  const p = [shoe.draw(), shoe.draw()];
  const b = [shoe.draw(), shoe.draw()];
  let pv = bacValue(p), bv = bacValue(b);
  if (pv < 8 && bv < 8) {
    let p3: Card | null = null;
    if (pv <= 5) { p3 = shoe.draw(); p.push(p3); }
    const v3 = p3 ? (p3.r >= 10 ? 0 : p3.r) : -1;
    let bankerDraws: boolean;
    if (!p3) bankerDraws = bv <= 5;
    else if (bv <= 2) bankerDraws = true;
    else if (bv === 3) bankerDraws = v3 !== 8;
    else if (bv === 4) bankerDraws = v3 >= 2 && v3 <= 7;
    else if (bv === 5) bankerDraws = v3 >= 4 && v3 <= 7;
    else if (bv === 6) bankerDraws = v3 === 6 || v3 === 7;
    else bankerDraws = false;
    if (bankerDraws) b.push(shoe.draw());
    pv = bacValue(p); bv = bacValue(b);
  }
  const winner: BacSide = pv > bv ? 'player' : bv > pv ? 'banker' : 'tie';
  return { player: p, banker: b, winner, pv, bv };
}

/** タイの場合、プレイヤー/バンカーへの賭けは返金 */
export function bacPayout(side: BacSide, bet: number, r: BacRound): number {
  if (r.winner === 'tie') return side === 'tie' ? bet * BAC_PAYOUT.tie : bet;
  return side === r.winner ? bet * BAC_PAYOUT[side] : 0;
}

// ===== ダイス =====
export interface DiceResult { roll: number; win: boolean; payout: number; mult: number; chance: number }
export const DICE_EDGE = 0.01;
/** roll は 0.00〜99.99。over=true なら target 超で勝ち */
export function diceChance(target: number, over: boolean) { return over ? (99.99 - target) / 100 : target / 100; }
export function diceMult(chance: number) { return Math.floor(((1 - DICE_EDGE) / chance) * 10000) / 10000; }
export function diceRoll(r: Rng, bet: number, target: number, over: boolean): DiceResult {
  const roll = randInt(r, 10000) / 100;
  const chance = diceChance(target, over);
  const mult = diceMult(chance);
  const win = over ? roll > target : roll < target;
  return { roll, win, payout: win ? Math.floor(bet * mult) : 0, mult, chance };
}

/** 今の時点で残りのハンドをすべてスタンドした場合の払い戻し（中断時の精算用。実際の山札・ラウンドは変えない） */
export function bjStandOutcome(rd: BjRound, shoe: Shoe): number {
  const r2: BjRound = JSON.parse(JSON.stringify(rd));
  const sh = Object.assign(Object.create(Object.getPrototypeOf(shoe)), shoe, { cards: [...shoe.cards] }) as Shoe;
  while (r2.phase === 'player') bjStand(r2);
  if (r2.phase === 'dealer') bjDealerPlay(r2, sh);
  return r2.results.reduce((a, x) => a + x.payout, 0);
}
