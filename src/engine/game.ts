import { isoOf } from './wx/world/registry';
import { stepLco, toCompany } from './lco/sim';
import { etfAssets, etfBuy, etfSell, stepEtf, type EtfHost } from './lco/etf';
import { CYCLES, SECTORS } from './data';
import type { SectorId } from './types';
import { dayDraws, MKT_DAY, SEC_DAY, sectorRel } from './pricemodel';
import { countryCond } from './firm/abroad';
import { collectDecisions, resolveDecision, detectDaily, askPromotion, noticeLayoff, type Decision, type Outcome } from './decide';
import { ACHIEVEMENTS } from './achievements';
import { DAILY_BUY_SHARE, DAILY_SELL_SHARE, DAYS_PER_QUARTER, DAYS_PER_YEAR, TAX_RATE, DIFFICULTY, MAX_OWNERSHIP, RANKS, TRADE_UNIT, START_CASH, TICKS_PER_DAY, rankIndexFor } from './data';
import { ConvSim, newConvState, type ConvHost } from './conv/sim';
import { convOn, lifeOn } from './features';
import { ensureJp, stepJp, type JpHost } from './jackpot';
import { ensureCw, stepCasinoWorld } from './casinoWorld';
import { denyReason, ensureCPlay, onDebit, onSettle } from './casinoPlay';
import {
  addMissingCompanies, bidAsk, isHome, limitBand, limitFree, createCompanies, dayOf, dayTime, initialEconomy, liquidity, marketCap, marketIndex,
  rollDay, stepFundamentals, stepPrices, warmup,
} from './market';
import { IPO_LOT, MAX_LISTED, MIN_LISTED, REASON_NAME, REASON_SHORT, allotRate, announceDelisting, announceIpo, firstDayPop, maybeStartDelisting } from './corporate';
import { BOND_MAP, BOND_SPREAD, COUPON_DAYS, bondState, pricePer100, retailRate, stepBondMarket, yieldFor, type BondId, type BondLot } from './bonds';
import { goldAsk, goldBid, goldState, rollGold, stepGold } from './gold';
import { stepWorld, worldState } from './world';
import { MAX_LEDGER, type LedgerCat } from './ledger';
import { DAYS_MONTH as DIV_MONTH, DOM, EV_NAME, whyText, dayRole, decideAnnual, initDiv, newDivBook, payMonths, splitDiv, type DivPay } from './dividends';
import { ALL_PROFILES } from './wx/companies';
import type { ExtHost, Extension } from './ext';
import type { CalEvent } from './calendar';
import { EstateSim } from './estate';
import { LotterySim } from './lottery';
import { RacingSim } from './racing';
import { FundSim, type FundHost } from './funds/sim';
import { CareerSim, type CareerHost } from './career/sim';
import { SoloSim } from './solo';
import { AdvisorSim } from './advisor/sim';
import { FirmSim, type FirmHost } from './firm/sim';
import { metrics as metricsOf, type Ctx as FirmCtx } from './firm/model';
import { FIRM_IND } from './firm/industries';
import { freshCompanyId } from './corporate';
import { makeCompany, fairValue } from './market';
import { cashProfit, setConvCommodityCost, setConvEventTraffic, setConvSkillLogi, setConvWorldFx } from './conv/sim';
import { setEstateItDemand } from './estate/calc';
import { wxOf } from './wx/registry';
import { pushNews, pushSideNews, randomNews, stepDistress, stepEarnings, stepEconomy, stepScheduled } from './news';
import { CryptoRng, SeededRng, type Rng } from './rng';
import type { Company, DelistReason, Difficulty, GameState, Ipo, OrderType, PendingOrder, Side, Stats } from './types';
import { WorldEconomy, newWx } from './wx';
import { registerWx } from './wx/registry';
import { addForeignCompanies, makeForeignListing, tagCompanies } from './wx/seed';
import { applyScenario } from './wx/scenarios';
import { COUNTRY_MAP } from './wx/countries';
import { changeCycle } from './news';
import { BankSim } from './bank/sim';
import type { NpcBank } from './bank/types';
import { noticeBankDefault, noticeBankFail, noticeBankRisk, noticeVc } from './decide';
import { ThemeSim } from './themes/sim';
import { CorpSim } from './corp/sim';
import { SnsSim } from './sns/sim';
import { haltedOf, lotOf, tickSize } from './themes/ops';
import { VentureSim } from './vc/sim';
import { RivalSim } from './rivals/sim';
import { LifetimeSim, newBirthLifetime, newLifetime } from './lifetime/sim';
import { gambleBlock, inChildhood } from './lifetime/age';
import type { GoalId } from './lifetime/types';
export { LifetimeSim };
import type { Venture } from './vc/types';
import { SEC as VC_SEC } from './vc/data';
import { tagCompany } from './wx/seed';
import { detailOf } from './wx/world/registry';
import type { CountryId, IndustryId } from './wx/types';

export const SAVE_VERSION = 45;
export const MAX_TRADES = 500;
export const MAX_CASINO = 500;
export const MAX_ASSET_POINTS = 720;

export type GameEvent =
  | { type: 'tick' }
  | { type: 'change' }
  | { type: 'trade'; side: Side; ticker: string; qty: number; price: number; orderType: OrderType; realized?: number }
  | { type: 'dividend'; amount: number }
  | { type: 'fund'; kind: 'buy' | 'sell' | 'plan' | 'run' | 'dist' | 'goal' }
  | { type: 'rank'; index: number }
  | { type: 'achievement'; id: string; name: string }
  | { type: 'news'; title: string; importance: number; cat?: import('./wx/types').NewsCat; companies?: string[]; item?: import('./types').NewsItem }
  | { type: 'delist'; name: string; loss: number }
  | { type: 'notice'; text: string; tone?: 'pos' | 'neg' | 'neu' | 'gold'; /** 関係する企業（保有銘柄の通知を目立たせる） */ cid?: string; /** v30：通知を押したときに開く画面 */ go?: string }
  | { type: 'conv' }
  | { type: 'career'; kind: import('./career/sim').CareerSound };

export interface Quote {
  qty: number;
  price: number;    // 平均約定見込み単価
  gross: number;
  fee: number;
  total: number;    // 買い：支払総額／売り：受取総額
  impact: number;
}

export interface Result { ok: boolean; error?: string; qty?: number; price?: number }

function emptyStats(): Stats {
  return {
    realizedStock: 0, dividends: 0, fees: 0, casinoNet: 0, cumProfit: 0, cumLoss: 0,
    peakAssets: START_CASH, maxDrawdown: 0, tradesClosed: 0, tradesWon: 0, bestTrade: 0, worstTrade: 0,
    casinoRounds: 0, casinoWins: 0, winStreak: 0, loseStreak: 0, maxWinStreak: 0, maxLoseStreak: 0,
    biggestCasinoWin: 0, jackpots: 0, bankruptcies: 0,
  };
}

export function newState(difficulty: Difficulty = 'normal', seed = (Math.random() * 2 ** 32) >>> 0, scenario = 'standard', startCash = START_CASH): GameState {
  const rng = new SeededRng(seed);
  const economy = initialEconomy();
  const companies = createCompanies(rng, economy);
  const s: GameState = {
    version: SAVE_VERSION, seed, rngState: rng.s, difficulty, startCash, tick: 0, dq: { v: 1, seq: 1, q: [], cool: {}, log: [] },
    cash: startCash, reservedCash: 0, holdings: {}, orders: [], companies, economy,
    news: [], trades: [], casino: [], rouletteHistory: [], rouletteRounds: [], conv: newConvState(), ipos: [], delistedLog: [], pendingCasino: [], jackpotPool: 1_000_000, slotFree: null,
    stats: { ...emptyStats(), peakAssets: startCash }, achievements: {}, assetHistory: [], indexHistory: [],
    nextId: 1, rankIndex: rankIndexFor(startCash), startedAt: Date.now(),
  };
  economy.scheduled = [
    { kind: 'cpi', day: 14, forecast: 0, announced: false },
    { kind: 'rate', day: 30, forecast: 0, announced: false },
    { kind: 'gdp', day: 45, forecast: 0, announced: false },
  ];
  warmup(s, rng, 120);
  marketIndex(s);
  s.rngState = rng.s;
  // 世界経済（国家・海外企業）。乱数は本体と別にして、国内市場の乱数の流れを変えない
  s.wx = newWx(seed, 0, scenario);
  const wr = new SeededRng((seed ^ 0x3c6ef372) >>> 0);
  tagCompanies(s);
  addForeignCompanies(s, wr, (c) => (c === 'mizuho' ? 1 : s.wx!.countries.find((x) => x.id === c)!.fx), 60);
  if (scenario !== 'standard') applyScenario(s, s.wx, scenario, wr);
  s.assetHistory.push({ t: dayTime(0), v: startCash });
  s.indexHistory.push({ t: dayTime(0), v: 1000 });
  pushNews(s, { title: '市場が開場しました', body: '所持金100万円からスタートです。株式市場とカジノの資金は共通です。', importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
  return s;
}

/**
 * v33：人生モードで始める（新しいゲームの開始時にだけ呼ぶ。既存のセーブは無限モードのまま）。
 * 経済の初期状態は無限モードと同じ newState。人生専用の状態（s.lt）と独自の乱数だけを足す
 */
export function startLifetime(s: GameState, goal: GoalId = 'free'): GameState {
  s.mode = 'lifetime';
  s.lt = newLifetime(s.seed, Math.floor(s.tick / TICKS_PER_DAY), s.cash, goal);
  return s;
}
/**
 * v34：人生モードを0歳の誕生から始める（新しいゲームの開始を確定したときに1回だけ）。本人の開始資金は0円。
 * 出生家庭は専用の乱数で抽選して保存し、再読み込み・復元で変わらない
 */
export function startBirthLifetime(s: GameState): GameState {
  s.mode = 'lifetime';
  s.startCash = 0;
  s.cash = 0;
  s.stats.peakAssets = 0;
  s.rankIndex = rankIndexFor(0);
  if (s.assetHistory.length) s.assetHistory = s.assetHistory.map((x) => ({ ...x, v: 0 }));
  s.lt = newBirthLifetime(s.seed, Math.floor(s.tick / TICKS_PER_DAY));
  return s;
}

/** 上場済みIPOの記録用に、銘柄の識別情報だけを残す */
function slimCompany(c: Company): Company {
  return { id: c.id, ticker: c.ticker, name: c.name, sector: c.sector, desc: c.desc } as Company;
}

export class Game implements ConvHost {
  conv: ConvSim;
  s: GameState;
  rng: SeededRng;
  casinoRng: Rng;
  estate!: EstateSim;
  lottery!: LotterySim;
  racing!: RacingSim;
  /** 投資信託・ETF・積立投資 */
  funds!: FundSim;
  /** 仕事・キャリア・学習 */
  career!: CareerSim;
  /** v31：小さな個人事業 */
  solo!: SoloSim;
  /** パーソナルアドバイザー（助言・通知。売買などは実行しない） */
  advisor!: AdvisorSim;
  /** 起業・企業経営・株式上場（v14） */
  firm!: FirmSim;
  /** v27：銀行・金融システム（預金・ローン・信用スコア・NPC 銀行） */
  bank!: BankSim;
  /** v29：ベンチャー投資・未上場株式 */
  vc!: VentureSim;
  /** v39：世界経済100・株式市場100テーマ（無限モードだけ動く。乱数は独自） */
  th?: ThemeSim;
  /** v40：企業グループ・NPCの自律経営・商品・供給網・技術・国の興亡（無限モードだけ。乱数は独自） */
  corp?: CorpSim;
  /** v40：ゲーム内SNS「Z」 */
  sns?: SnsSim;
  /** v31：ライバルAI・資産家ランキング・人間関係 */
  rivals!: RivalSim;
  /** v33：人生モード（20歳〜80歳）。無限モードでは状態を作らず、何もしない */
  life!: LifetimeSim;
  /** 追加システムから本体を操作する窓口 */
  host!: ExtHost;
  /** v16：重要な判断の仕組みを使う（画面から有効にする。試験・長期シミュレーションでは従来どおり） */
  decisionsOn = false;
  /** v16：このカードで時間を止めるか（null なら止めない）。設定は画面側が持つ */
  pausePolicy: ((d: Decision) => boolean) | null = null;
  wx!: WorldEconomy;
  private listeners = new Set<(e: GameEvent) => void>();
  private guards = new Map<string, number>();
  private byId = new Map<string, Company>();

  constructor(state: GameState, casinoRng: Rng = new CryptoRng()) {
    this.s = state;
    this.rng = new SeededRng(state.rngState);
    this.casinoRng = casinoRng;
    state.conv ??= newConvState();
    ensureJp(state);
    // v22：カジノの世界（NPC）とプレイヤーの記録・自己制限
    ensureCw(state);
    ensureCPlay(state);
    // v21：ゲーム別の累計がない旧セーブは、残っている履歴（最大500回）から作る
    if (!state.cstats) {
      state.cstats = {};
      for (const r of state.casino ?? []) {
        const gk = r.game.startsWith('slot:') ? 'slot' : r.game;
        const cs = (state.cstats[gk] ??= { bet: 0, pay: 0, n: 0, max: 0 });
        cs.bet += r.bet; cs.pay += r.payout; cs.n++; cs.max = Math.max(cs.max, r.payout - r.bet);
      }
    }
    state.ipos ??= [];
    state.delistedLog ??= [];
    bondState(state);
    worldState(state);
    for (const i of state.ipos) if (i.status === 'listed' && i.company.candles?.length) i.company = slimCompany(i.company);
    goldState(state, this.rng, dayOf(state.tick));
    for (const c of state.companies) if (c.status === 'distressed' && !c.action) c.action = { kind: 'bankrupt', announceDay: c.delistDay ? c.delistDay - 5 : 0, endDay: c.delistDay ?? 0 };
    this.conv = new ConvSim(this);
    // 旧データの修復：企業 id の重複（初回IPOが国内企業と同じ id を使っていた不具合）。
    // 売買・評価は後ろの企業（id の検索で見つかる側）に紐づいていたため、そちらの id を残し、前の企業を新しい id に付け替える
    {
      const seen = new Map<string, Company>();
      for (const c of [...state.companies].reverse()) {
        if (seen.has(c.id)) { let id = `c${state.nextId++}`; while (state.companies.some((x) => x.id === id)) id = `c${state.nextId++}`; c.id = id; }
        else seen.set(c.id, c);
      }
    }
    // 追加銘柄（既存の銘柄・株価・保有株は変更しない）
    if (addMissingCompanies(state, this.rng).length) state.rngState = this.rng.s;
    // 世界経済エンジン：旧データには国家・海外企業を追加するだけ（既存の企業・保有株・現金は変えない）
    this.wx = new WorldEconomy(this.wxHost());
    registerWx(state, this.wx);
    const hadWx = !!state.wx;
    this.wx.ensure(this.day);
    tagCompanies(state);
    const added = addForeignCompanies(state, this.wx.rng, (c) => this.wx.fx(c), 60);
    if (added.length && hadWx === false) this.wx.record('event', `世界経済が始動：${Object.keys(COUNTRY_MAP).length}か国・海外企業${added.length}社が市場に加わる`, 'neu');
    this.reindex();
    // 配当方針（v12.4）：旧セーブの企業には「目標利回り×今の株価」から年間配当を設定し、受取記録を追加
    this.ensureDividends();
    // 機能追加時・新規ゲーム開始時に、最初のIPOを1件告知しておく
    if (!state.ipos.length && !state.achievements['__ipo-seeded']) {
      state.achievements['__ipo-seeded'] = 1;
      announceIpo(state, this.rng, this.day);
      state.rngState = this.rng.s;
    }
    // 追加システム（不動産・宝くじ・競馬）
    const g = this;
    this.host = {
      get s() { return g.s; },
      get day() { return g.day; },
      get tick() { return g.s.tick; },
      get rng() { return g.rng; },
      get casinoRng() { return g.casinoRng; },
      pay: (amount, cat, label) => g.payCash(amount, cat, label),
      earn: (amount, cat, label) => g.earnCash(amount, cat, label),
      notify: (text, tone) => g.emit({ type: 'notice', text, tone }),
      news: (n) => { pushNews(g.s, n); },
      changed: () => g.afterChange(),
    };
    this.estate = new EstateSim(this.host);
    this.lottery = new LotterySim(this.host);
    this.racing = new RacingSim(this.host);
    // 投資信託・積立（旧セーブには新規項目だけを追加。ファンドはこの日に設定される）
    const fh: FundHost = {
      get s() { return g.s; },
      get day() { return g.day; },
      get tick() { return g.s.tick; },
      get rng() { return g.rng; },
      get casinoRng() { return g.casinoRng; },
      pay: (amount, cat, label) => g.payCash(amount, cat, label),
      earn: (amount, cat, label) => g.earnCash(amount, cat, label),
      notify: (text, tone) => g.emit({ type: 'notice', text, tone }),
      news: (n) => { pushNews(g.s, n); },
      changed: () => g.afterChange(),
      company: (id) => g.byId.get(id),
      goldPrice: () => g.s.gold?.price ?? 24_000,
      tax: (gain) => g.applyTax(gain),
      buyStock: (id, budget) => g.buyStockWithin(id, budget),
      reserveNeeds: () => g.reserveNeeds(),
      sound: (kind) => g.emit({ type: 'fund', kind }),
      allocBase: () => ({ stock: g.stockValue(), bond: g.bondValue(), estate: Math.max(0, g.estate.assets() - g.estate.liabilities()), gold: g.goldValue(), cash: g.s.cash }),
      fx: (c) => g.fxOf(c),
      logDiv: (rec) => g.logDiv(rec),
    };
    this.funds = new FundSim(fh);
    // 仕事・キャリア・学習（旧セーブには新規項目だけを追加。初期スキルの求職中から始まる）
    const ch: CareerHost = {
      get s() { return g.s; },
      get day() { return g.day; },
      get tick() { return g.s.tick; },
      get rng() { return g.rng; },
      get casinoRng() { return g.casinoRng; },
      pay: (amount, cat, label) => g.payCash(amount, cat, label),
      earn: (amount, cat, label) => g.earnCash(amount, cat, label),
      notify: (text, tone) => g.emit({ type: 'notice', text, tone }),
      news: (n) => { pushNews(g.s, n); },
      changed: () => g.afterChange(),
      company: (id) => g.byId.get(id),
      buyStock: (id, budget) => g.buyStockWithin(id, budget),
      afterPay: (day) => g.funds.runPayday(day),
      sound: (kind) => g.emit({ type: 'career', kind }),
      investAssets: () => g.stockValue() + (g.funds ? g.funds.assets() : 0) + g.bondValue() + g.goldValue(),
      askPromotion: (rank, pay) => { if (!g.decisionsOn) return false; askPromotion(g, rank, pay); return true; },
      onLayoff: (name) => { if (g.decisionsOn) noticeLayoff(g, name); },
      leisure: (d, avail, holiday) => (g.s.mode === 'lifetime' && g.s.lt && !g.s.lt.done && g.life ? g.life.leisure(d, avail, holiday) : null),
      eduAid: (fee, prog) => (g.s.mode === 'lifetime' && g.s.lt?.aid && g.life ? g.life.eduAid(fee, prog) : 0),
      biz: () => ({ solo: !!g.solo?.st.biz.length, firm: !!g.firm?.active().length, listed: !!g.firm?.active().some((f) => f.listing.status === 'listed') }),
    };
    this.career = new CareerSim(ch);
    // パーソナルアドバイザー（旧セーブには無料契約の初期状態だけを追加する）
    this.advisor = new AdvisorSim(this, this.host);
    // 起業・企業経営（v14。旧セーブには空の状態だけを追加する）
    this.firm = new FirmSim(this.firmHost());
    // 小さな個人事業（v31。旧セーブには空の状態だけを追加する。乱数は独自）
    this.solo = new SoloSim(this.host);
    // v26.4：スキルの恩恵（営業・マーケティング・接客で利益が最大+8%）
    this.solo.skillMult = () => this.career.soloMult();
    // v27：銀行・金融システム（旧セーブには銀行と空の口座だけを追加する。乱数は独自）
    this.bank = new BankSim(this, this.host);
    // v29：ベンチャー投資（旧セーブには開始前の6年分の会社をつくって追加する。乱数は独自）
    this.vc = new VentureSim(this, this.host);
    // v31：ライバルAI（新しいゲームは最初から参加。旧セーブは参加するかを聞くまで止める。乱数は独自）
    this.rivals = new RivalSim(this, this.host);
    // v33：人生モード（s.mode が 'lifetime' のときだけ動く。旧セーブ・無限モードは何も追加しない）
    this.life = new LifetimeSim(this, this.host);
    this.life.ensure();
    // v39：世界経済100・株式市場100テーマ（旧セーブには空の状態を足すだけ。過去の出来事の続編は起こさない）
    this.th = new ThemeSim(this);
    // v40：企業グループ（旧セーブは今日から。過去の買収を作らない）とSNS
    this.corp = new CorpSim(this);
    this.sns = new SnsSim(this);
    // 資産の内訳の推移（v11）：旧セーブは今日から記録を始める
    this.s.assetMix ??= [];
    // G1・グランプリの開催日は、競馬場のある街のにぎわいでコンビニの客足が少し増える
    setConvEventTraffic((st, d) => {
      let m = st === g.s && g.racing.isBigRaceDay(d) ? 1.06 : 1;
      // 観光客の増減と消費者心理（世界経済エンジン）。好景気は客足が増え、不況では節約志向になる
      const wx = wxOf(st);
      if (wx?.ready) { const h = wx.country('mizuho'); m *= 1 + (h.tourism - 1) * 0.25 + (h.conf - 50) / 50 * 0.03; }
      // マーケティングのスキル（上限+3%）
      if (st === g.s && g.career) m *= g.career.trafficMult();
      return m;
    });
    // 原料（小麦・米・コーヒー）の国際価格を仕入れ原価へ（円安・円高も含む円建ての変化）
    const CAT_COMM: Record<string, 'wheat' | 'rice' | 'coffee'> = { bread: 'wheat', sandwich: 'wheat', noodle: 'wheat', onigiri: 'rice', bento: 'rice', coffee: 'coffee' };
    setConvCommodityCost((st, cat) => {
      const k = CAT_COMM[cat]; const wx = wxOf(st);
      // 交渉・在庫管理のスキルによる仕入れ条件の改善（上限−3%）
      const sk = st === g.s && g.career ? g.career.purchaseMult() : 1;
      if (!k || !wx?.ready) return sk;
      const c = wx.commodity(k);
      const fxr = wx.fx('armelia') / 150;
      return Math.max(0.85, Math.min(1.4, 1 + 0.3 * Math.log((c.price / c.cost) * fxr))) * sk;
    });
    // 世界経済イベントからコンビニへの直接の影響（訪日客・消費税・決済障害など）
    setConvWorldFx((st) => { const wx = wxOf(st); return wx?.ready ? wx.convFx() : null; });
    // 物流管理のスキルによる配送の最適化（上限−8%）
    setConvSkillLogi((st) => (st === g.s && g.career ? g.career.logiMult() : 1));
    setEstateItDemand((st) => { const wx = wxOf(st); if (!wx?.ready) return 1; const dc = wx.industry('datacenter'); return Math.max(0.8, Math.min(1.5, 1 + (dc.g - 10) * 0.012)); });
    // 中断されたカジノの払い戻しを確定させる（クラッシュ・リロード対策）
    for (const p of [...state.pendingCasino]) this.casinoResolve(p.id, true);
    // v20.2：コンビニ経営の終了。店舗が残っているセーブは、通常の売却と同じ計算で全店を売って現金にする
    if (!convOn()) this.closeConvBusiness();
    // v38：人生モードの終了。人生モードのセーブは、読み込んだときに無限モードへ切り替える（2回目以降は何もしない）
    if (!lifeOn()) this.closeLifetimeMode();
  }

  /** v38：人生モードを終了する（ユーザーの指示）。人生モードのセーブを無限モードに切り替え、ニュースで知らせる */
  closeLifetimeMode(): { kid: boolean; money: number } | null {
    const r = this.life?.endMode();
    if (!r) return null;
    const body = `人生モードは終了しました。このセーブは無限モードとして続きます。現金・資産・会社・借入はそのままです${r.kid ? `（子ども時代の貯金と独立祝い ${Math.round(r.money).toLocaleString('ja-JP')}円を現金に移しました）` : ''}${(this.s.lt?.arrears ?? 0) > 0 || (this.s.lt?.loan?.bal ?? 0) > 0 ? '。生活費の未払い・奨学金の残高は負債として残り、毎月返済します' : ''}。`;
    pushNews(this.s, { title: '人生モードを終了しました', body, importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
    return r;
  }

  private cwHostCache: JpHost | null = null;
  /** v22：カジノの世界。ニュースは s.nextId を進めない（ほかの処理の道筋を変えない） */
  private cwHost(): JpHost {
    const g = this;
    const jh = this.jpHost();
    return (this.cwHostCache ??= {
      get s() { return g.s; },
      econ: () => jh.econ(),
      news: (title, body, importance) => { pushSideNews(g.s, { title, body, importance, tone: 'neu', sectors: [], companies: [], kind: 'macro' }, () => { const c = g.s.cw!; c.nid = (c.nid ?? 0) + 1; return c.nid; }); },
    });
  }
  private jpHostCache: JpHost | null = null;
  /** v21：ジャックポットの計算に渡す景気（国内の成長率・失業率・景況感・観光客・実質賃金） */
  private jpHost(): JpHost {
    const g = this;
    return (this.jpHostCache ??= {
      get s() { return g.s; },
      econ: () => {
        const wx = g.wx?.ready ? g.wx.country('mizuho') : null;
        return { gdp: g.s.economy.gdp, unemp: wx?.unemp ?? 3, conf: wx?.conf ?? 50, tourism: wx?.tourism ?? 1, realWage: (g.s.conv.wageLevel || 1) / (g.s.conv.priceLevel || 1) };
      },
      news: (title, body, importance) => g.news(title, body, 'neu', importance),
    });
  }

  /** v20.2：コンビニ経営を終了する（店舗の売却・加盟店の解消。会社にした店舗は会社の現金に入る）。2回目以降は何もしない */
  closeConvBusiness(): { n: number; total: number } | null {
    const c = this.s.conv;
    if (!c.stores.length && !c.franchises.length && !c.areaManagers.length) return null;
    const corp = this.convFirm();
    const r = this.conv.liquidateAll();
    if (corp) {
      // 会社の帳簿：店舗の設備・在庫は売却したので外し、店舗のローン（会社が引き継いだ分）は返済済みなので消す
      corp.ppe = 0; corp.ppeGross = 0; corp.inv = 0;
      corp.loans = corp.loans.filter((l) => !l.ext);
      for (const sg of corp.segs) if (sg.ind === 'conv') sg.units = 0;
      corp.emp = Math.max(1, Math.min(corp.emp, 3)); corp.empTarget = corp.emp;
      c.corp = undefined;
    } else this.flushConvFlow(0);
    const msg = `コンビニ経営の終了にともない、${r.n}店舗を売却しました（売却額 合計${Math.round(r.total).toLocaleString('ja-JP')}円${corp ? '・会社の現金に入金' : ''}）`;
    pushNews(this.s, { title: 'コンビニ経営を終了しました', body: msg + '。株式市場のコンビニ企業への投資はこれまでどおりできます。', importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'macro' });
    return r;
  }

  /** 起業・企業経営（v14）とのつなぎ */
  private firmHost(): FirmHost {
    const g = this;
    return {
      rivalPay: (rid, amount) => g.rivals?.rivalPay(rid, amount) ?? false,
      rivalDone: (rid, kind, f, amount, holder) => g.rivals?.rivalDone(rid, kind, f, amount, holder),
      get s() { return g.s; },
      get day() { return g.day; },
      pay: (amount, cat, label) => g.payCash(amount, cat, label),
      earn: (amount, cat, label) => g.earnCash(amount, cat, label),
      tax: (gain) => g.applyTax(gain),
      notify: (text, tone) => g.emit({ type: 'notice', text, tone }),
      news: (n) => { pushNews(g.s, n); },
      changed: () => g.afterChange(),
      company: (id) => g.byId.get(id),
      companies: () => g.s.companies,
      ctx: () => g.firmCtx(),
      peers: (f) => g.firmPeers(FIRM_IND[f.ind].sector),
      list: (f, price, ps, pc) => g.listFirm(f, price, ps, pc),
      delist: (cid, reason, settle, price) => g.delistFirm(cid, reason, settle, price),
      tob: (cid, price, acquirer, days) => {
        const c = g.byId.get(cid);
        if (!c || c.action) return;
        const a = { kind: 'tob' as const, announceDay: g.day, endDay: g.day + days, price, acquirer };
        announceDelisting(g.s, c, a);
        if (g.s.holdings[c.id]?.shares) g.emit({ type: 'notice', text: `保有中の${c.name}に${REASON_SHORT.tob}が発表されました`, tone: 'gold', cid: c.id });
      },
      split: (c, n) => g.splitStock(c, n),
      corpReview: (fid, cid) => g.corp?.reviewPlayer(fid, cid) ?? null,
      wxShock: (x) => g.wx?.externalShock(x),
      conv: {
        stores: () => g.s.conv.stores.length,
        book: () => Math.max(0, g.conv.valuation() + g.conv.loanBalance() + g.s.conv.arrears),
        inventory: () => 0,
        loans: () => g.conv.loanBalance(),
        arrears: () => g.s.conv.arrears,
        staff: () => g.s.conv.stores.reduce((a, st) => a + st.staff.length, 0),
        incorporate: (id) => {
          const c = g.s.conv;
          if (id) { c.corp = id; c.arrears = 0; c.cashFlow = 0; return; }
          // 会社の売却・清算・倒産：店舗は会社とともに手放す（代金・回収額は会社の側で計算済み）
          c.corp = undefined; c.stores = []; c.deliveries = []; c.arrears = 0; c.cashFlow = 0; c.franchises = [];
        },
      },
    };
  }
  /** 会社の事業環境（景気・金利・物価・世界の産業と国の状況） */
  firmCtx(): FirmCtx {
    const s = this.s, e = s.economy, wx = this.wx?.ready ? this.wx : null;
    const home = wx ? wx.country('mizuho') : null;
    const homeGdp = home?.gdp0 ?? 620;
    return {
      day: this.day, gdp: e.gdp, senti: e.sentiment, rate: e.rate, infl: e.inflation, oil: e.oil, state: e.state,
      cpi: s.conv.priceLevel || 1, wage: s.conv.wageLevel || 1, unemp: home?.unemp ?? 3, tourism: home?.tourism ?? 1,
      skill: this.career ? this.career.firmCostMult() : 1,
      ind: (id) => {
        if (!wx) return { dg: 0, util: 0.9, dm: 0, stage: 'normal' };
        const x = wx.industry(id);
        if (!x) return { dg: 0, util: 0.9, dm: 0, stage: 'normal' };
        return { dg: Math.max(-0.4, Math.min(0.4, (x.g - x.trend) / 100)), util: Math.max(0.5, Math.min(1.3, x.dem / Math.max(1e-6, x.cap))), dm: Math.max(-0.05, Math.min(0.05, (x.price - 1) * 0.1)), stage: x.stage };
      },
      cty: (id) => {
        if (!wx) return { fxIdx: 1, growth: 2, phase: 'expansion', gdpRatio: 1 };
        if (COUNTRY_MAP[id as CountryId]) {
          const c = wx.country(id as CountryId);
          return { fxIdx: c.fx / (COUNTRY_MAP[id as CountryId]?.fx0 || c.fx || 1), growth: c.growth, phase: c.phase, gdpRatio: Math.max(0.05, c.gdp0 / homeGdp) };
        }
        // v18：追加の国・地域（ISO）
        const v = wx.viewsCached().find((x) => x.iso === id);
        const jp = wx.viewsCached().find((x) => x.iso === 'JP');
        if (!v || !jp) return { fxIdx: 1, growth: 2, phase: 'expansion', gdpRatio: 0.05 };
        return { fxIdx: v.fxYen / Math.max(1e-12, 150 / v.def.perUsd), growth: v.growth, phase: v.phase, gdpRatio: Math.max(0.005, v.gdpUsd / Math.max(1, jp.gdpUsd)) };
      },
      cond: (id) => {
        if (!wx) return null;
        const iso = isoOf(id);
        const vs = wx.viewsCached();
        const v = vs.find((x) => x.iso === iso), jp = vs.find((x) => x.iso === 'JP');
        return v && jp ? countryCond(v, jp, !!wx.w.lite?.sanc[iso]) : null;
      },
      yenWeak: wx ? wx.fx('armelia') / 150 : 1,
      evFx: (id) => {
        if (!wx) return { rev: 1, cost: 1 };
        const x = wx.industry(id);
        return { rev: 1 + Math.max(-0.15, Math.min(0.15, (x?.shock ?? 0) / 100 * 0.5)), cost: 1 };
      },
    };
  }
  /** 同業の上場企業の株価収益率（純利益ベース）・売上倍率（中央値） */
  firmPeers(sector: string) {
    const list = this.s.companies.filter((c) => c.sector === sector && c.status === 'listed' && !c.pf && c.revenue > 0);
    const med = (xs: number[]) => { if (!xs.length) return NaN; const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
    const pe = med(list.filter((c) => c.margin > 0.01).map((c) => (c.price * c.shares) / (c.revenue * c.margin * 0.7)));
    const ps = med(list.map((c) => (c.price * c.shares) / c.revenue));
    return { pe: Number.isFinite(pe) ? pe : 15, ps: Number.isFinite(ps) ? ps : 1, n: list.length };
  }
  /** プレイヤーの会社を株式市場に上場する（公募価格で取引開始。プレイヤーの持分は保有株に） */
  listFirm(f: import('./firm/types').Firm, price: number, playerShares: number, playerCost: number): Company {
    const s = this.s;
    const before = marketIndex(s);
    const d = FIRM_IND[f.ind];
    const used = new Set(s.companies.map((c) => c.ticker).concat((s.delistedLog ?? []).map((x) => x.ticker)));
    let code = 0;
    for (let k = 0; k < 200; k++) { code = 2000 + Math.floor(this.firm.rnd() * 7900); if (!used.has(String(code))) break; }
    const m = metricsOf(f);
    const rng = { next: () => this.firm.rnd() };
    const c = makeCompany(freshCompanyId(s), d.sector, String(code), f.name, f.desc, price, Math.max(0.01, m.rev / 1e8), Math.max(-1, Math.min(0.6, m.opMargin)), Math.max(-0.2, Math.min(0.8, m.growth || d.growth + 0.05)), 0, 3, rng, s.economy);
    c.shares = f.shares;
    c.price = c.prevClose = c.dayOpen = c.dayHigh = c.dayLow = price;
    c.offerPrice = price; c.listedDay = this.day; c.pf = f.id;
    c.ind = d.wx;
    c.cash = f.cash; c.debt = f.loans.reduce((a, l) => a + l.bal, 0);
    c.earningsDay = this.day + 30 + Math.floor(this.firm.rnd() * 20);
    c.candles = [{ t: dayTime(this.day), o: price, h: price, l: price, c: price, v: 0 }];
    c.ticks = [];
    // 初値：IPO市場の状況と需要の強さ（公募価格はディスカウントされているので、平均すると少し上がる）
    const fair = fairValue(c, s.economy);
    c.pendingShock = Math.max(-0.3, Math.min(0.8, Math.log(Math.max(0.5, fair / price)) * 0.6 + (this.firm.st.ipoMood - 0.5) * 0.3));
    s.companies.push(c);
    this.reindex();
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    s.economy.indexBase = (cap / before) * 1000;
    if (playerShares > 0) s.holdings[c.id] = { shares: playerShares, reserved: 0, cost: playerCost };
    pushNews(s, { title: `${f.name}（${c.ticker}）が新規上場、公募価格${price.toLocaleString()}円`, body: `${d.name}。${f.desc}`, importance: 2, tone: 'pos', sectors: [c.sector], companies: [c.id], kind: 'company' });
    this.afterChange();
    return c;
  }
  /** v29：上場したベンチャー企業を株式市場に加える（国内は国内市場、海外は詳細国の市場。その他の国は米国市場）。
   *  時価総額が上場時の評価額になるよう、売上高と株数を合わせる。乱数はベンチャーの乱数を使う */
  listVenture(v: Venture, rnd: () => number): Company | null {
    const s = this.s;
    const d = VC_SEC[v.sec];
    const home = v.iso === 'JP';
    const cty = home ? undefined : (detailOf(v.iso) ?? 'armelia');
    const before = home ? marketIndex(s) : 0;
    const used = new Set(s.companies.map((c) => c.ticker).concat((s.delistedLog ?? []).map((x) => x.ticker), (s.ipos ?? []).map((i) => i.company.ticker)));
    let ticker = '';
    for (let k = 0; k < 300; k++) {
      ticker = home ? String(2000 + Math.floor(rnd() * 7900)) : 'V' + Array.from({ length: 3 }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(rnd() * 23)]).join('');
      if (!used.has(ticker)) break;
    }
    const rng = { next: rnd };
    const price = Math.round((800 + rnd() * 2400) / 10) * 10;
    const val = v.exit?.val ?? v.post;
    const margin = Math.max(-0.12, Math.min(0.22, -0.1 + v.a.monet / 100 * 0.3));
    const growth = Math.max(0.12, Math.min(0.6, 0.15 + (v.L - v.Lr) * 0.1 + 0.2));
    const c = makeCompany(freshCompanyId(s), d.sector, ticker, v.n, `${v.desc}（${d.name}）。ベンチャー企業から上場。`, price, Math.max(1, v.rev / 1e8), margin, growth, 0, 3, rng, s.economy);
    // 時価総額＝上場時の評価額になるように売上高と株数を合わせる
    const k = val / Math.max(1, c.price * c.shares);
    c.revenue = Math.round(c.revenue * k);
    c.shares = Math.max(1000, Math.round(c.shares * k / 100) * 100);
    c.price = c.prevClose = c.dayOpen = c.dayHigh = c.dayLow = price;
    c.offerPrice = price; c.listedDay = this.day;
    c.ind = d.ind as IndustryId;
    if (cty) { c.cty = cty; c.iso = v.iso; }
    c.cash = Math.round(Math.max(0, v.cash)); c.debt = 0;
    c.earningsDay = this.day + 30 + Math.floor(rnd() * 20);
    c.candles = [{ t: dayTime(this.day), o: price, h: price, l: price, c: price, v: 0 }];
    c.ticks = [];
    tagCompany(c);
    c.lastEps = 0;
    // 初値：上場市場の熱気（公募価格は少し割安に決める）
    c.pendingShock = Math.max(-0.2, Math.min(0.6, 0.06 + (s.economy.sentiment) * 0.12 + (rnd() - 0.4) * 0.3));
    s.companies.push(c);
    this.reindex();
    if (home) {
      let cap = 0;
      for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
      s.economy.indexBase = (cap / before) * 1000;
    }
    pushNews(s, { title: `${v.n}（${c.ticker}）が新規上場、公募価格${price.toLocaleString()}円`, body: `${d.name}のベンチャー企業。時価総額は約${Math.round(val / 1e8).toLocaleString()}億円。`, importance: 2, tone: 'pos', sectors: [c.sector], companies: [c.id], kind: 'company' });
    return c;
  }
  /** v29：ベンチャー投資の判断カード（上場・買収・破綻・追加出資・買い戻し・大型の出来事） */
  vcCard(kind: 'ipo' | 'exit' | 'round' | 'bb' | 'warn' | 'big', v: Venture, data: Record<string, number | string>) { noticeVc(this, kind, v, data); }
  private etfHost(): EtfHost {
    return { s: this.s, fxOf: (c) => this.fxOf(c), pay: (a, l) => this.payCash(a, 'fund', l), earn: (a, l) => this.earnCash(a, 'fund', l), tax: (gain) => this.applyTax(gain) };
  }
  /** v20：ETFを金額で買う（基準価額で約定） */
  etfBuy(id: string, yen: number) { const r = etfBuy(this.etfHost(), id, yen); if (r.ok) this.afterChange(); return r; }
  /** v20：ETFを口数で売る（売却代金は1円未満切り捨て。利益には税） */
  etfSell(id: string, units: number) { const r = etfSell(this.etfHost(), id, units); if (r.ok) this.afterChange(); return r; }
  /** v20：標準銘柄の1日分。国内の共通要因・業界の衝撃は詳細銘柄と同じ日の値を使う */
  stepLco(day: number) {
    const s = this.s, e = s.economy, cyc = CYCLES[e.state];
    const vq = Math.min(Math.sqrt(e.vh ?? 1), 4.5 / cyc.volMult);
    const D = dayDraws(s.seed, day, s.companies, SECTORS.map((x) => x.id));
    const w = this.wx?.ready ? this.wx.w : undefined;
    const ind = (id: string) => w?.inds.find((x) => x.id === id);
    stepLco(s, {
      seed: s.seed, day, e, wx: w, views: () => (this.wx?.ready ? this.wx.viewsCached() : []),
      homeMkt: MKT_DAY * cyc.volMult * vq * D.mkt,
      sec: (id) => SEC_DAY * sectorRel(id as SectorId) * cyc.volMult * vq * (D.sec[id as SectorId] ?? 0),
      indRet: (id) => ind(id)?.ret ?? 0, indG: (id) => ind(id)?.g ?? 0, indTrend: (id) => ind(id)?.trend ?? 0,
      rate: e.rate,
      news: (title, body, tone, imp) => { pushNews(s, { title, body, importance: imp, tone, sectors: [], companies: [], kind: 'company' }); },
    });
  }
  /** v20：標準銘柄を詳細銘柄に格上げする（買う・お気に入り・詳細を見るとき）。IDは L+通し番号で、以後は変えない */
  promoteLco(i: number): Company | null {
    const s = this.s;
    const have = s.companies.find((c) => c.lidx === i);
    if (have) return have;
    const B = s.lco; if (!B) return null;
    const x = B.c.find((y) => y.i === i); if (!x) return null;
    const c = toCompany(x, this.day);
    // チャート：1か月ごとの終値（最大約1年）から日足をつなぐ（途中は直線で補う）
    const pts = x.h.length ? x.h : [x.p];
    const closes: number[] = [];
    for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[k + 1] ?? x.p; for (let j = 0; j < 20; j++) closes.push(Math.round((a + (b - a) * j / 20) * 100) / 100); }
    closes.push(x.p);
    const days = closes.length;
    c.candles = closes.map((cl, k) => ({ t: dayTime(this.day - days + 1 + k), o: k ? closes[k - 1] : cl, h: Math.max(cl, k ? closes[k - 1] : cl), l: Math.min(cl, k ? closes[k - 1] : cl), c: cl, v: Math.round(liquidity(c) / Math.max(1, cl)) }));
    // 国内の銘柄は株価指数の計算に入るので、格上げで指数が跳ねないよう基準を合わせる（新規上場と同じ）
    if (isHome(c) && s.economy.indexBase) {
      let cap0 = 0;
      for (const y of s.companies) if (y.status !== 'delisted' && isHome(y)) cap0 += marketCap(y);
      if (cap0 > 0) s.economy.indexBase *= (cap0 + marketCap(c)) / cap0;
    }
    c.dv = initDiv(c, this.fxOf(c), this.day, undefined);
    s.companies.push(c);
    B.c = B.c.filter((y) => y.i !== i);
    B.promoted.push(i);
    this.reindex();
    return c;
  }
  /** プレイヤーの会社の上場廃止。settle='none' は保有株を精算しない（非上場の株主として会社の側に残す） */
  delistFirm(cid: string, reason: DelistReason, settle: 'none' | 'price', price?: number) {
    const s = this.s;
    const c = this.byId.get(cid);
    if (!c) return;
    if (settle === 'price') {
      c.action = { kind: reason === 'merger' ? 'tob' : reason, announceDay: this.day, endDay: this.day, price: price ?? c.price };
      this.delist(c, c.action.kind);
      return;
    }
    const before = marketIndex(s);
    for (const o of s.orders.filter((x) => x.companyId === cid)) { s.orders = s.orders.filter((x) => x !== o); this.releaseOrder(o); }
    if (s.divEnt?.length) s.divEnt = s.divEnt.filter((e) => e.cid !== cid);
    this.funds?.onDelist(c, reason, reason === 'bankrupt' ? 0 : c.price, undefined, undefined);
    const h = s.holdings[cid];
    if (h && reason === 'bankrupt' && h.shares > 0) { this.recordClose(-h.cost); this.applyTax(-h.cost); this.pushTrade(c, 'sell', h.shares, 0, 0, 'delist', -h.cost); }
    delete s.holdings[cid];
    c.status = 'delisted';
    s.delistedLog.unshift({ id: c.id, ticker: c.ticker, name: c.name, sector: c.sector, day: this.day, reason, price: reason === 'bankrupt' ? 0 : c.price, note: reason === 'bankrupt' ? '保有株は無価値' : '非上場の株式として保有を継続' });
    if (s.delistedLog.length > 60) s.delistedLog.length = 60;
    s.companies = s.companies.filter((x) => x !== c);
    this.reindex();
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    s.economy.indexBase = (cap / before) * 1000;
    pushNews(s, { title: `${c.name}（${c.ticker}）が上場廃止`, body: `理由：${REASON_NAME[reason]}。`, importance: 2, tone: reason === 'bankrupt' || reason === 'standards' ? 'neg' : 'neu', sectors: [c.sector], companies: [], kind: 'company' });
    this.afterChange();
  }

  /** 世界経済エンジンとのつなぎ */
  private wxHost(): import('./wx').WxHost {
    const g = this;
    return {
      get s() { return g.s; },
      companies: () => g.s.companies,
      homeIndex: () => marketIndex(g.s),
      homeHpi: () => { const reg = g.s.estate?.regions; return reg?.length ? reg.reduce((a, r) => a + r.land, 0) / reg.length : null; },
      goldYen: () => goldState(g.s, g.rng, g.day).price,
      activeCountries: () => {
        const out = new Set<string>();
        for (const f of g.firm?.active() ?? []) for (const seg of f.segs) if (seg.cty) out.add(isoOf(seg.cty));
        return [...out];
      },
      bumpGold: (x) => { const gd = goldState(g.s, g.rng, g.day); gd.price *= Math.exp(Math.max(-0.1, Math.min(0.1, x))); },
      bumpYield: (dy) => g.bumpYield(dy),
      themeFx: (a, w, day) => g.th?.addWorld(a, w, day),
      corpFx: (a, w) => g.corp?.addWorld(a, w),
      curUnions: () => g.corp?.currencyGroups() ?? [],
      homeCrisis: () => changeCycle(g.s, 'crisis', g.rng),
      netWorth: () => g.totalAssets(),
      stockValue: () => g.stockValue(),
      estateEquity: () => (g.estate ? g.estate.assets() - g.estate.liabilities() : 0),
      notify: (text, tone, go) => g.emit({ type: 'notice', text, tone, go }),
      split: (c, n) => g.splitStock(c, n),
      listForeign: (cty: CountryId, ind: IndustryId) => { const c = makeForeignListing(g.s, g.wx.rng, cty, ind, g.wx.fx(cty)); if (c) g.reindex(); return c; },
    };
  }

  /** 国債利回りへの波及（%ポイント。世界経済・テーマから） */
  bumpYield(dy: number) { const b = bondState(this.s); for (const k of [1, 2, 3, 5, 10, 20, 30]) b.shock[k] = (b.shock[k] ?? 0) + dy * (0.5 + Math.min(k, 10) / 20); }

  /** 株式分割：1株をn株に。保有株・平均取得単価（総額は不変）・注文・チャートをあわせて調整する */
  splitStock(c: Company, n: number) {
    if (!(n >= 2) || !Number.isInteger(n)) return;
    const s = this.s;
    const d = (x: number) => x / n;
    c.price = d(c.price); c.prevClose = d(c.prevClose); c.dayOpen = d(c.dayOpen); c.dayHigh = d(c.dayHigh); c.dayLow = d(c.dayLow);
    c.dayVolume *= n; c.shares *= n; c.lastEps = d(c.lastEps);
    if (c.consensusEps !== undefined) c.consensusEps = d(c.consensusEps);
    if (c.offerPrice !== undefined) c.offerPrice = d(c.offerPrice);
    if (c.action?.price !== undefined) c.action.price = d(c.action.price);
    // 合併の交換比率（対象1株あたりの存続会社の株数）も分割に合わせる。
    // 以前は比率を変えず、存続会社が分割すると対象の株主の価値が半分に、対象が分割すると2倍になっていた
    if (c.action?.ratio !== undefined) c.action.ratio = d(c.action.ratio);
    for (const x of s.companies) if (x !== c && x.action?.intoId === c.id && x.action.ratio !== undefined) x.action.ratio *= n;
    for (const k of c.candles) { k.o = d(k.o); k.h = d(k.h); k.l = d(k.l); k.c = d(k.c); k.v *= n; }
    for (const t of c.ticks) { t.p = d(t.p); if (t.v) t.v *= n; }
    const h = s.holdings[c.id];
    if (h) { h.shares *= n; h.reserved *= n; }
    for (const o of s.orders) if (o.companyId === c.id) { o.qty *= n; o.price = d(o.price); }
    const f = s.flow;
    if (f) { if (f.buy[c.id]) f.buy[c.id] *= n; if (f.sell[c.id]) f.sell[c.id] *= n; }
    this.funds?.onSplit(c, n);
    // v20：国・業種別ETFの組入株数
    for (const f of Object.values(s.etf?.f ?? {})) for (const e of f.q) if (e[0] === c.id) { e[1] *= n; e[2] /= n; }
    this.advisor?.onSplit(c.id, n);
    this.corp?.onSplit(c, n);
    splitDiv(c, n);
    if (h?.shares) this.emit({ type: 'notice', text: `${c.name}が1株→${n}株の株式分割。保有株は${h.shares.toLocaleString()}株になりました`, tone: 'gold', cid: c.id });
  }

  on(fn: (e: GameEvent) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(e: GameEvent) { for (const fn of this.listeners) fn(e); }

  reindex() { this.byId = new Map(this.s.companies.map((c) => [c.id, c])); }
  company(id: string) { return this.byId.get(id); }
  get day() { return dayOf(this.s.tick); }

  /** 連打対策：同一キーの操作を一定時間拒否する */
  guardMs = 250;
  guard(key: string, ms = this.guardMs): boolean {
    if (ms <= 0) return true;
    const now = Date.now();
    const last = this.guards.get(key) ?? 0;
    if (now - last < ms) return false;
    this.guards.set(key, now);
    return true;
  }

  /** 予算内で買える株数だけ成行で買う（積立用）。実際に払った額を返す */
  buyStockWithin(id: string, budget: number): { qty: number; amt: number; error?: string } {
    const qty = this.maxBuyQty(id, budget);
    if (qty <= 0) return { qty: 0, amt: 0, error: '予算で買える株数がありません' };
    const c = this.byId.get(id);
    if (!c || c.status === 'delisted') return { qty: 0, amt: 0, error: 'この銘柄は取引できません' };
    const before = this.s.cash;
    // 自動の積立なので、画面操作の連打対策（guard）は通さない
    const r = this.execute(c, 'buy', qty, 'market');
    if (!r.ok) return { qty: 0, amt: 0, error: r.error };
    return { qty, amt: before - this.s.cash };
  }
  /**
   * 積立に使わない資金：コンビニの運転資金と不動産ローンの1か月分の返済。
   * 運転資金は「固定費（人件費・家賃・光熱費・物流・保守・その他）の3日分」＋「赤字なら赤字額の3日分」。
   * 商品の仕入れ（売上原価）はその日の売上で賄われるので含めない（含めると売上の大きいチェーンほど積立に回せる現金がなくなる）。
   */
  reserveNeeds(): number {
    return this.reserveBreakdown().total;
  }
  reserveBreakdown(): { store: number; loans: number; arrears: number; total: number } {
    const ch = this.s.conv.chainHistory;
    // 直近7日の平均（1日だけの大きな出費・売上に左右されない）
    const h = ch.slice(-7);
    const avg = (f: (x: (typeof ch)[number]) => number) => (h.length ? h.reduce((a, x) => a + f(x), 0) / h.length : 0);
    const fixed = avg((x) => x.wages + x.rent + x.util + x.logi + x.maint + x.other);
    const loss = Math.max(0, -avg((x) => x.rev - x.cogs - x.waste - x.wages - x.rent - x.util - x.logi - x.maint - x.other + x.income));
    const store = Math.max(0, (fixed + loss) * 3);
    const loans = this.estate ? this.estate.st.loans.reduce((a: number, l: { payment: number; overdue: number }) => a + l.payment + l.overdue, 0) : 0;
    const arrears = this.s.conv.arrears;
    return { store: Math.round(store), loans: Math.round(loans), arrears: Math.round(arrears), total: Math.round(store + loans + arrears) };
  }

  // ===== 資産集計 =====
  stockValue(): number {
    let v = 0;
    for (const [id, h] of Object.entries(this.s.holdings)) {
      const c = this.byId.get(id);
      if (c && h.shares > 0) v += h.shares * c.price;
    }
    return v;
  }
  /** 純資産（資産 − 負債）。ランクや資産推移はこの値 */
  /** v32：世界情勢の「あなたの関連資産」の計算に使う読み取り口（状態を変えない） */
  geoExpoHost(): import('./wx/geopolitics/exposure').ExpoHost {
    const g = this;
    return {
      s: g.s, companies: () => g.s.companies, fxOf: (c) => g.fxOf(c), total: () => g.totalAssets(),
      funds: () => Object.keys(g.funds?.st.hold ?? {}).map((id) => ({ v: g.funds.holdingValue(id), pos: g.funds.fund(id)?.pos ?? [] })),
      firms: () => (g.firm?.active() ?? []).map((f) => ({ value: Math.max(0, f.value) * (f.listing.status === 'listed' ? 0 : g.firm.playerShares(f) / Math.max(1, f.shares)), segs: f.segs.map((sg) => ({ iso: sg.cty ? isoOf(sg.cty) : 'JP', rev: sg.rev30 })) })),
    };
  }
  totalAssets(): number { return this.grossAssets() - this.liabilities(); }
  /** いまの資産の内訳（ダッシュボードのグラフ用） */
  assetMixNow(t: number): import('./types').AssetMixPoint {
    const s = this.s, R = Math.round;
    const funds = (this.funds ? this.funds.assets() : 0) + etfAssets(this.s);
    const estate = this.estate ? this.estate.assets() : 0;
    const other = s.reservedCash + (this.lottery ? this.lottery.assets() : 0) + (this.racing ? this.racing.assets() : 0) + (this.career ? this.career.assets() : 0);
    const firm = (this.firm ? this.firm.assets() : 0) + (this.solo ? this.solo.assets() : 0);
    return { t, c: R(s.cash + (this.bank ? this.bank.assets() : 0)), s: R(this.stockValue() + (this.vc ? this.vc.assets() : 0)), f: R(funds), b: R(this.bondValue() + this.goldValue()), k: R(this.convPersonal() + firm), e: R(estate), o: R(other), d: R(this.liabilities()) };
  }
  /** 資産の合計（負債を引く前） */
  grossAssets(): number { return this.s.cash + this.s.reservedCash + this.stockValue() + etfAssets(this.s) + this.bondValue() + this.goldValue() + this.convPersonal() + this.exts().reduce((a, x) => a + x.assets(), 0); }
  /** 負債の合計（不動産ローンなど） */
  liabilities(): number { return this.exts().reduce((a, x) => a + x.liabilities(), 0); }
  exts(): Extension[] {
    if (!this.estate) return [];
    const x: Extension[] = [this.estate, this.lottery, this.racing];
    if (this.funds) x.push(this.funds);
    if (this.career) x.push(this.career);
    if (this.advisor) x.push(this.advisor);
    if (this.firm) x.push(this.firm);
    if (this.solo) x.push(this.solo);
    if (this.bank) x.push(this.bank);
    if (this.vc) x.push(this.vc);
    if (this.rivals) x.push(this.rivals);
    if (this.life && this.s.lt) x.push(this.life);
    if (this.th) x.push(this.th);
    if (this.corp) x.push(this.corp);
    if (this.sns) x.push(this.sns);
    return x;
  }
  extCalendar(from: number, to: number): CalEvent[] { return this.exts().flatMap((x) => x.calendar(from, to)); }

  // ===== 共通ウォレットの取引履歴 =====
  ledger(cat: LedgerCat, label: string, amount: number) {
    const s = this.s;
    if (!amount) return;
    this.wx?.onLedger(cat, amount);
    this.funds?.onLedger(cat, amount);
    this.career?.onLedger(cat, amount);
    this.rivals?.onLedger(cat, amount);
    this.life?.onLedger(cat, amount);
    const L = (s.ledger ??= []);
    L.unshift({ id: s.nextId++, tick: s.tick, day: this.day, cat, label, amount: Math.round(amount), balance: Math.round(s.cash) });
    if (L.length > MAX_LEDGER) L.length = MAX_LEDGER;
  }
  /** 現金から支払う（残高不足なら false）。追加システムの支出はすべてここを通す */
  payCash(amount: number, cat: LedgerCat, label: string): boolean {
    if (this.frozen()) return false;
    // v34 人生モード：ゲーム内のルールで、賭け事（宝くじ・競馬）は20歳から
    if ((cat === 'lottery' || cat === 'racing') && gambleBlock(this.s)) return false;
    const a = Math.round(amount);
    if (!(a >= 0) || !Number.isFinite(a)) return false;
    if (a > this.s.cash + 1e-6) return false;
    this.s.cash -= a;
    this.ledger(cat, label, -a);
    return true;
  }
  earnCash(amount: number, cat: LedgerCat, label: string) {
    if (this.frozen()) return;
    const a = Math.round(amount);
    if (!(a > 0) || !Number.isFinite(a)) return;
    this.s.cash += a;
    this.ledger(cat, label, a);
  }
  /** コンビニ事業の評価額（店舗簿価＋在庫原価＋輸送中在庫−未払金） */
  bizValue(): number { return this.conv.valuation(); }

  // ===== コンビニ経営（共通ウォレット） =====
  /** 法人化したコンビニ事業の会社（なければ個人事業） */
  convFirm() { const id = this.s.conv.corp; return id && this.firm ? this.firm.firm(id) : undefined; }
  /** コンビニ事業の評価額のうち、個人の資産として数える分（法人化していれば会社の株式として数えるので0） */
  convPersonal() { return this.s.conv.corp ? 0 : this.conv.valuation(); }
  /** コンビニ事業が使える現金（法人化していれば会社の現金） */
  bizCash() { const f = this.convFirm(); return f ? f.cash : this.s.cash; }
  bizPay(amount: number) {
    if (!(amount > 0)) return;
    const cf = this.convFirm();
    if (cf) { if (cf.cash >= amount) cf.cash -= amount; else { cf.ap += amount - Math.max(0, cf.cash); cf.cash = 0; } return; }
    const before = this.s.cash;
    if (this.s.cash >= amount) this.s.cash -= amount;
    else { this.s.conv.arrears += amount - this.s.cash; this.s.cash = 0; }
    this.convFlow(this.s.cash - before);
  }
  bizSpend(amount: number): boolean {
    if (!(amount >= 0) || !Number.isFinite(amount)) return false;
    const cf = this.convFirm();
    if (cf) { if (amount > cf.cash + 1e-9) return false; cf.cash -= amount; return true; }
    if (amount > this.s.cash + 1e-9) return false;
    this.s.cash -= amount;
    this.convFlow(-amount);
    return true;
  }
  bizIncome(amount: number) {
    if (!(amount > 0)) return;
    const cf = this.convFirm();
    if (cf) { cf.cash += amount; return; }
    const c = this.s.conv;
    const pay = Math.min(c.arrears, amount);
    c.arrears -= pay;
    this.s.cash += amount - pay;
    this.convFlow(amount - pay);
  }
  /** コンビニ事業の現金の出入りを記録（日次で取引履歴にまとめる） */
  private convFlow(d: number) { if (d) this.s.conv.cashFlow = (this.s.conv.cashFlow ?? 0) + d; }
  /** その日のコンビニの現金の出入りのうち、損益として記録した分以外（仕入れ在庫・開業費・売却代金など）を取引履歴に記録する */
  private flushConvFlow(recorded: number) {
    const c = this.s.conv;
    const diff = Math.round((c.cashFlow ?? 0) - recorded);
    c.cashFlow = 0;
    if (diff) this.ledger('convInvest', diff < 0 ? 'コンビニ 在庫・開業費などの支出（損益外）' : 'コンビニ 在庫の減少・売却代金など（損益外）', diff);
  }
  news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', importance: 1 | 2 | 3 = 1) {
    pushNews(this.s, { title, body, importance, tone, sectors: [], companies: [], kind: 'macro' });
  }
  notify(text: string, tone: 'pos' | 'neg' | 'neu' | 'gold') { this.emit({ type: 'notice', text, tone }); }
  aiSectorRatio(): number {
    const list = this.s.companies.filter((c) => c.sector === 'ai' && c.status !== 'delisted');
    if (!list.length) return 1;
    return list.reduce((a, c) => a + c.price / c.candles[Math.max(0, c.candles.length - 121)].c, 0) / list.length;
  }
  /** 抽選済み・演出中のカジノ払い戻し（総資産には含めない：結果を先に見せないため賭け金は既に引かれている） */
  pendingStake(): number { return 0; }
  unrealized(): number {
    let u = 0;
    for (const [id, h] of Object.entries(this.s.holdings)) {
      const c = this.byId.get(id);
      if (c && h.shares > 0) u += h.shares * c.price - h.cost;
    }
    return u;
  }
  investmentPL(): number { return this.s.stats.realizedStock + this.s.stats.dividends + this.unrealized(); }
  availableShares(id: string) { const h = this.s.holdings[id]; return h ? h.shares - h.reserved : 0; }

  // ===== 取引 =====
  private flowToday() {
    const s = this.s;
    if (!s.flow || s.flow.day !== this.day) s.flow = { day: this.day, buy: {}, sell: {} };
    return s.flow;
  }
  /** 平均的な1日の出来高（株） */
  avgVolume(c: Company) { return liquidity(c) / c.price; }
  /** 売買の上限（単元株で丸め済み） */
  limits(id: string) {
    const c = this.byId.get(id);
    if (!c) return { dayBuy: 0, daySell: 0, own: 0, buyable: 0, sellable: 0 };
    const f = this.flowToday();
    const U = lotOf(c);
    const unit = (x: number) => Math.max(0, Math.floor(x / U) * U);
    const dayBuy = Math.max(U, unit(this.avgVolume(c) * DAILY_BUY_SHARE));
    const daySell = Math.max(U, unit(this.avgVolume(c) * DAILY_SELL_SHARE));
    const own = Math.max(U, unit(c.shares * MAX_OWNERSHIP));
    const held = (this.s.holdings[id]?.shares ?? 0) + this.s.orders.filter((o) => o.companyId === id && o.side === 'buy').reduce((a, o) => a + o.qty, 0);
    const buyable = Math.max(0, Math.min(dayBuy - (f.buy[id] ?? 0), unit(own - held)));
    const sellable = Math.max(0, daySell - (f.sell[id] ?? 0));
    return { dayBuy, daySell, own, buyable, sellable };
  }
  /** 単元株・売買上限のチェック。問題なければ null */
  checkQty(c: Company, side: Side, qty: number, fromOrder = false): string | null {
    if (!Number.isInteger(qty) || qty <= 0) return '数量を正しく入力してください';
    if (c.pf && this.firm) { const f = this.firm.firm(c.pf); if (f && this.firm.mnpiBlocked(f)) return '自分の会社の重要事実の公表前（決算発表前・買収の手続き中など）は、自社株を売買できません（インサイダー取引の規制）'; }
    const h = this.s.holdings[c.id];
    // v29：ベンチャーの上場で引き継いだ株はロックアップ期間中は売れない
    if (side === 'sell' && h && this.vc) {
      const lock = this.vc.lockedShares(c.id);
      if (lock > 0 && qty > h.shares - h.reserved - lock + (fromOrder ? qty : 0)) return `上場前から持っている${lock.toLocaleString()}株はロックアップ期間中のため、あと${Math.max(1, (this.s.vc?.lock[c.id]?.until ?? 0) - this.day)}日は売れません`;
    }
    // v39：売買停止中（テーマの特別気配・不正の調査・市場全体の停止）は約定しない
    const hl = haltedOf(c, this.s.tick, this.s.th?.hall);
    if (hl) return hl;
    const U = lotOf(c);
    const oddLot = side === 'sell' && h && qty === h.shares - h.reserved + (fromOrder ? qty : 0) && qty % U !== 0;
    if (qty % U !== 0 && !oddLot) return `この銘柄は${U}株単位（売買単位）で売買します`;
    const L = this.limits(c.id);
    if (side === 'buy') {
      const own = (h?.shares ?? 0) + qty + (fromOrder ? 0 : this.s.orders.filter((o) => o.companyId === c.id && o.side === 'buy').reduce((a, o) => a + o.qty, 0));
      if (own > L.own) return `保有上限（発行済株式の${MAX_OWNERSHIP * 100}%・${L.own.toLocaleString()}株）を超えます`;
      // v40：大株主の会社（企業グループ）が持つ株は市場に出ない。流通株を超えては買えない
      const fl = this.corp?.floatOf(c);
      if (fl !== undefined && qty > fl) return `市場に出回っている株（流通株 ${Math.max(0, fl).toLocaleString()}株）を超えます。残りは親会社などの大株主が保有しています`;
      const today = this.flowToday().buy[c.id] ?? 0;
      if (today + qty > L.dayBuy) return `本日の買付上限（${L.dayBuy.toLocaleString()}株。残り${Math.max(0, L.dayBuy - today).toLocaleString()}株）を超えます`;
    } else {
      const today = this.flowToday().sell[c.id] ?? 0;
      if (today + qty > L.daySell && !oddLot) return `本日の売却上限（${L.daySell.toLocaleString()}株。残り${Math.max(0, L.daySell - today).toLocaleString()}株）を超えます`;
    }
    return null;
  }

  // ===== 税金（特定口座・源泉徴収あり） =====
  taxState() {
    const s = this.s;
    const year = Math.floor(this.day / DAYS_PER_YEAR);
    s.tax ??= { year, gain: 0, withheld: 0, on: true, paidTotal: 0, history: [] };
    if (s.tax.year !== year) {
      s.tax.history.unshift({ year: s.tax.year, gain: s.tax.gain, tax: s.tax.withheld });
      if (s.tax.history.length > 20) s.tax.history.length = 20;
      s.tax.year = year; s.tax.gain = 0; s.tax.withheld = 0;
    }
    return s.tax;
  }
  /** 譲渡損益・配当を年間で通算し、源泉徴収額との差額を徴収（または還付）する。戻り値は今回の徴収額（還付はマイナス） */
  applyTax(amount: number): number {
    const t = this.taxState();
    if (!t.on) return 0;
    t.gain += amount;
    const due = Math.floor(Math.max(0, t.gain) * TAX_RATE);
    let delta = due - t.withheld;
    // 現金が足りない分は今回は徴収しない（次に課税される取引の際に差額として徴収する）。
    // 取引履歴には実際に動いた額を記録する（以前は全額を記録したあとで現金を0に戻していた）
    if (delta > 0) delta = Math.min(delta, Math.max(0, Math.floor(this.s.cash)));
    if (delta === 0) return 0;
    t.withheld += delta;
    t.paidTotal += delta;
    this.s.cash -= delta;
    this.ledger('tax', delta > 0 ? '譲渡益・配当の源泉徴収' : '税金の還付', -delta);
    return delta;
  }
  setTax(on: boolean) { this.taxState().on = on; this.afterChange(); }

  feeFor(gross: number) {
    const d = DIFFICULTY[this.s.difficulty];
    return Math.ceil(Math.max(d.minFee, gross * d.feeRate));
  }

  impactFor(c: Company, gross: number) {
    const d = DIFFICULTY[this.s.difficulty];
    return Math.min(0.25, 0.12 * d.impactMult * Math.sqrt(gross / liquidity(c)));
  }

  quote(id: string, side: Side, qty: number): Quote | null {
    const c = this.byId.get(id);
    if (!c || c.status === 'delisted' || qty <= 0 || !Number.isInteger(qty)) return null;
    const { bid, ask } = bidAsk(c, this.s.economy);
    const ref = side === 'buy' ? ask : bid;
    const impact = this.impactFor(c, ref * qty);
    // スリッページ：注文の平均約定価格は衝撃の半分だけ不利になる
    const price = side === 'buy' ? ref * (1 + impact / 2) : ref * (1 - impact / 2);
    const gross = price * qty;
    const fee = this.feeFor(gross);
    return { qty, price, gross, fee, total: side === 'buy' ? gross + fee : gross - fee, impact };
  }

  /** 指定金額で買える最大株数 */
  maxBuyQty(id: string, budget: number): number {
    const c = this.byId.get(id);
    if (!c || budget <= 0) return 0;
    const U = lotOf(c);
    let lo = 0, hi = Math.min(Math.floor(this.limits(id).buyable / U), Math.floor(budget / c.price / U) + 1);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const q = this.quote(id, 'buy', mid * U);
      if (q && q.total <= budget) lo = mid; else hi = mid - 1;
    }
    return lo * U;
  }

  private applyImpact(c: Company, side: Side, impact: number) {
    const sgn = side === 'buy' ? 1 : -1;
    c.price = Math.max(1, c.price * Math.exp(sgn * impact));
    if (!limitFree(c, this.s.tick)) { const [lo, hi] = limitBand(c); c.price = Math.min(hi, Math.max(lo, c.price)); }
    c.flow += sgn * impact * 0.6;
    c.dayHigh = Math.max(c.dayHigh, c.price);
    c.dayLow = Math.min(c.dayLow, c.price);
    const last = c.candles[c.candles.length - 1];
    if (last) { last.c = c.price; last.h = Math.max(last.h, c.price); last.l = Math.min(last.l, c.price); }
  }

  recordClose(realized: number) {
    const st = this.s.stats;
    st.realizedStock += realized;
    st.tradesClosed++;
    if (realized > 0) { st.tradesWon++; st.cumProfit += realized; } else st.cumLoss += -realized;
    st.bestTrade = Math.max(st.bestTrade, realized);
    st.worstTrade = Math.min(st.worstTrade, realized);
  }

  /** 約定処理（内部用）。cashSource=予約済み資金を使う場合はその額 */
  private execute(c: Company, side: Side, qty: number, orderType: OrderType, reserved = 0, limit?: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    const bad = this.checkQty(c, side, qty, orderType !== 'market');
    if (bad) return { ok: false, error: bad };
    const q = this.quote(c.id, side, qty);
    if (!q) return { ok: false, error: '注文内容が正しくありません' };
    if (limit !== undefined) {
      if (side === 'buy' && q.price > limit) return { ok: false, error: '指値に届いていません' };
      if (side === 'sell' && q.price < limit) return { ok: false, error: '指値に届いていません' };
    }
    const s = this.s;
    if (side === 'buy') {
      if (q.total > s.cash + reserved + 1e-6) return { ok: false, error: '現金が不足しています' };
      // 予約資金から優先的に使い、残りを現金から
      const fromReserved = Math.min(reserved, q.total);
      s.reservedCash -= reserved;
      s.cash += reserved - fromReserved;
      s.cash -= q.total - fromReserved;
      this.ledger('stock', `${c.ticker} ${qty.toLocaleString()}株 購入`, -q.total);
      const fl = this.flowToday();
      fl.buy[c.id] = (fl.buy[c.id] ?? 0) + qty;
      const h = (s.holdings[c.id] ??= { shares: 0, reserved: 0, cost: 0 });
      h.shares += qty;
      h.cost += q.total;
    } else {
      const h = s.holdings[c.id];
      if (!h || h.shares - h.reserved + reserved < qty) return { ok: false, error: '保有株数が不足しています' };
      const avg = h.cost / h.shares;
      const costPart = avg * qty;
      const fl = this.flowToday();
      fl.sell[c.id] = (fl.sell[c.id] ?? 0) + qty;
      h.reserved -= reserved;
      h.shares -= qty;
      h.cost -= costPart;
      if (h.shares === 0) { h.cost = 0; }
      s.cash += q.total;
      this.ledger('stock', `${c.ticker} ${qty.toLocaleString()}株 売却`, q.total);
      const realized = q.total - costPart;
      this.applyTax(realized);
      this.recordClose(realized);
      this.pushTrade(c, side, qty, q.price, q.fee, orderType, realized);
      s.stats.fees += q.fee;
      c.dayVolume += qty;
      this.applyImpact(c, side, q.impact);
      this.cleanupHolding(c.id);
      this.afterChange();
      this.emit({ type: 'trade', side, ticker: c.ticker, qty, price: q.price, orderType, realized });
      return { ok: true, qty, price: q.price };
    }
    s.stats.fees += q.fee;
    c.dayVolume += qty;
    this.pushTrade(c, side, qty, q.price, q.fee, orderType);
    this.applyImpact(c, side, q.impact);
    this.afterChange();
    this.emit({ type: 'trade', side, ticker: c.ticker, qty, price: q.price, orderType });
    return { ok: true, qty, price: q.price };
  }

  /** v40：公開買付けに応募した株の売却（企業グループの案件の成立時）。お金は取引履歴に同じ額を記録する */
  corpSellTendered(c: Company, n: number, px: number, label: string): number {
    const s = this.s;
    const h = s.holdings[c.id];
    if (!h) return 0;
    const q = Math.min(n, h.shares, h.reserved);
    if (q <= 0) return 0;
    const cost = h.shares > 0 ? h.cost * (q / h.shares) : 0;
    const gross = Math.floor(q * px);
    h.shares -= q; h.reserved -= q; h.cost -= cost;
    s.cash += gross;
    this.ledger('stock', label, gross);
    const realized = gross - cost;
    this.recordClose(realized);
    this.applyTax(realized);
    this.pushTrade(c, 'sell', q, px, 0, 'delist', realized);
    if (realized > 0) s.achievements['__tob-gain'] ??= s.tick || 1;
    this.emit({ type: 'notice', text: `${c.name}株${q.toLocaleString()}株が公開買付けで${gross.toLocaleString()}円で売れました（損益${realized >= 0 ? '+' : ''}${Math.round(realized).toLocaleString()}円）`, tone: realized >= 0 ? 'pos' : 'neg', cid: c.id });
    this.cleanupHolding(c.id);
    this.afterChange();
    return gross;
  }

  private cleanupHolding(id: string) {
    const h = this.s.holdings[id];
    if (h && h.shares <= 0 && h.reserved <= 0) delete this.s.holdings[id];
  }

  pushTrade(c: Company, side: Side, qty: number, price: number, fee: number, orderType: OrderType, realized?: number) {
    this.s.trades.unshift({ id: this.s.nextId++, tick: this.s.tick, day: this.day, companyId: c.id, ticker: c.ticker, side, qty, price, fee, orderType, realized });
    // アドバイザーの提案で買った株の売却は、どの画面から売っても担当者の成績に反映する（この時点で保有株数は減らした後）
    if (side === 'sell' && realized !== undefined) this.advisor?.onSell(c.id, qty, orderType === 'delist' ? qty : (this.s.holdings[c.id]?.shares ?? 0) + qty, realized);
    if (this.s.trades.length > MAX_TRADES) this.s.trades.length = MAX_TRADES;
  }

  marketOrder(id: string, side: Side, qty: number): Result {
    if (!this.guard(`mkt:${id}:${side}`)) return { ok: false, error: '処理中です。少し待ってから再度お試しください' };
    const c = this.byId.get(id);
    if (!c || c.status === 'delisted') return { ok: false, error: 'この銘柄は取引できません' };
    if (!Number.isInteger(qty) || qty <= 0) return { ok: false, error: '数量は1株以上の整数で入力してください' };
    return this.execute(c, side, qty, 'market');
  }

  placeOrder(id: string, side: Side, type: 'limit' | 'stop', qty: number, price: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    if (!this.guard(`ord:${id}:${side}:${type}`)) return { ok: false, error: '処理中です。少し待ってから再度お試しください' };
    const c = this.byId.get(id);
    if (!c || c.status !== 'listed') return { ok: false, error: 'この銘柄には予約注文を出せません' };
    if (!Number.isInteger(qty) || qty <= 0) return { ok: false, error: '数量は1株以上の整数で入力してください' };
    if (!(price > 0) || !Number.isFinite(price)) return { ok: false, error: '価格を正しく入力してください' };
    if (qty % lotOf(c) !== 0 && !(side === 'sell' && qty === this.availableShares(id))) return { ok: false, error: `この銘柄は${lotOf(c)}株単位（売買単位）で売買します` };
    // v39：呼値を細分化した銘柄（S65）は、値段を刻みにそろえる（近い刻みへ）
    if (c.tc?.tick) { const t = tickSize(c, price); price = Math.max(t, Math.round(price / t) * t); }
    if (side === 'buy') {
      const L = this.limits(id);
      const held = (this.s.holdings[id]?.shares ?? 0) + this.s.orders.filter((o) => o.companyId === id && o.side === 'buy').reduce((a, o) => a + o.qty, 0);
      if (held + qty > L.own) return { ok: false, error: `保有上限（発行済株式の${MAX_OWNERSHIP * 100}%・${L.own.toLocaleString()}株）を超えます` };
      if (qty > L.dayBuy) return { ok: false, error: `1日の買付上限（${L.dayBuy.toLocaleString()}株）を超える注文は出せません` };
    }
    const s = this.s;
    let reservedCash = 0;
    if (side === 'buy') {
      reservedCash = this.reserveFor(id, type, qty, price);
      if (reservedCash > s.cash) return { ok: false, error: `拘束に必要な現金（${Math.round(reservedCash).toLocaleString()}円）が不足しています` };
      s.cash -= reservedCash;
      s.reservedCash += reservedCash;
    } else {
      if (this.availableShares(id) < qty) return { ok: false, error: '売却可能な株数が不足しています' };
      s.holdings[id].reserved += qty;
    }
    s.orders.push({ id: s.nextId++, companyId: id, side, type, qty, price, reservedCash, createdTick: s.tick });
    this.afterChange();
    return { ok: true };
  }

  /** 買いの予約注文で拘束する現金（約定時のスリッページと手数料に備えて余裕を持たせる） */
  reserveFor(id: string, type: 'limit' | 'stop', qty: number, price: number): number {
    const c = this.byId.get(id);
    if (!c || qty <= 0) return 0;
    const gross = price * qty * (type === 'stop' ? 1.12 : 1.0) * (1 + this.impactFor(c, price * qty));
    return Math.ceil(gross + this.feeFor(gross));
  }

  /** 予約注文で拘束可能な最大株数 */
  maxReserveQty(id: string, type: 'limit' | 'stop', price: number, budget: number): number {
    if (!(price > 0)) return 0;
    const L = this.limits(id);
    const co = this.byId.get(id);
    const U = co ? lotOf(co) : TRADE_UNIT;
    let lo = 0, hi = Math.min(Math.floor(Math.min(L.dayBuy, L.buyable + (this.flowToday().buy[id] ?? 0)) / U), Math.floor(budget / price / U) + 1);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (this.reserveFor(id, type, mid * U, price) <= budget) lo = mid; else hi = mid - 1;
    }
    return lo * U;
  }

  cancelOrder(orderId: number, silent = false): Result {
    const s = this.s;
    const o = s.orders.find((x) => x.id === orderId);
    if (!o) return { ok: false, error: '注文が見つかりません' };
    s.orders = s.orders.filter((x) => x !== o);
    this.releaseOrder(o);
    if (!silent) this.afterChange();
    return { ok: true };
  }

  releaseOrder(o: PendingOrder) {
    const s = this.s;
    if (o.side === 'buy') {
      s.reservedCash -= o.reservedCash;
      s.cash += o.reservedCash;
    } else {
      const h = s.holdings[o.companyId];
      if (h) h.reserved = Math.max(0, h.reserved - o.qty);
      this.cleanupHolding(o.companyId);
    }
  }

  private processOrders() {
    const s = this.s;
    for (const o of [...s.orders]) {
      const c = this.byId.get(o.companyId);
      if (!c || c.status === 'delisted') { s.orders = s.orders.filter((x) => x !== o); this.releaseOrder(o); continue; }
      // v39：売買停止中の銘柄は約定させない（注文は残す）
      if (haltedOf(c, s.tick, s.th?.hall)) continue;
      const { bid, ask } = bidAsk(c, s.economy);
      let fire = false;
      if (o.type === 'limit') fire = o.side === 'buy' ? ask <= o.price : bid >= o.price;
      else fire = o.side === 'buy' ? ask >= o.price : bid <= o.price;
      if (!fire) continue;
      s.orders = s.orders.filter((x) => x !== o);
      const res = this.execute(c, o.side, o.qty, o.type, o.side === 'buy' ? o.reservedCash : o.qty, o.type === 'limit' ? o.price : undefined);
      if (!res.ok) {
        if ((o.type === 'limit' && res.error === '指値に届いていません') || res.error?.startsWith('本日の')) {
          s.orders.push(o); // 大口でスリッページが大きい場合は次回に持ち越し
        } else {
          this.releaseOrder(o);
          this.emit({ type: 'notice', text: `${c.ticker}の${o.type === 'stop' ? '逆指値' : '指値'}注文は${res.error}ため取り消されました` });
        }
      }
    }
  }

  // ===== カジノ（共通ウォレット） =====
  /** 賭け金を引き落とす。残高不足なら false */
  /** v22：直前の casinoDebit が断った理由（画面のメッセージ用） */
  casinoDenied = '';
  /** v22：決めた連続プレイ時間に達したか（画面の時計で判定。保存しない） */
  casinoSessionOver = false;
  /** v22：カジノの画面にいるか（カジノで過ごしたゲーム内時間を数える。保存しない） */
  inCasino = false;
  /** v22：賭けを受け付けない理由（自己制限）。なければ null */
  casinoBlock(amount = 0): string | null { return denyReason(ensureCPlay(this.s), this.day, amount, this.casinoSessionOver); }

  casinoDebit(amount: number): boolean {
    this.casinoDenied = '';
    if (this.frozen()) { this.casinoDenied = this.frozenMsg(); return false; }
    { const ab = gambleBlock(this.s); if (ab) { this.casinoDenied = ab; return false; } }
    if (!(amount > 0) || !Number.isFinite(amount)) { this.casinoDenied = '賭け金が正しくありません'; return false; }
    const block = this.casinoBlock(amount);
    if (block) { this.casinoDenied = block; return false; }
    if (amount > this.s.cash + 1e-9) { this.casinoDenied = `現金が足りません（あと${Math.ceil(amount - this.s.cash).toLocaleString('ja-JP')}円必要）`; return false; }
    this.s.cash -= amount;
    onDebit(ensureCPlay(this.s), this.day, amount);
    // 画面の更新は、呼び出し側が続けて保留記録（casinoPending）を登録したあとに行う。
    // 以前はここで即座に通知していたため、全額を賭けた瞬間に「資金が尽きました」が出ることがあった
    queueMicrotask(() => this.afterChange());
    return true;
  }

  /** 抽選済みの払い戻しを保留として登録する（演出終了時に casinoResolve） */
  casinoPending(game: string, bet: number, payout: number, detail: string, jackpot = false): number {
    const id = this.s.nextId++;
    this.s.pendingCasino.push({ id, game, bet, payout, detail, jackpot });
    return id;
  }

  casinoUpdatePending(id: number, bet: number, payout: number, detail?: string) {
    const p = this.s.pendingCasino.find((x) => x.id === id);
    if (p) { p.bet = bet; p.payout = payout; if (detail) p.detail = detail; }
  }

  casinoResolve(id: number, silent = false) {
    const s = this.s;
    const p = s.pendingCasino.find((x) => x.id === id);
    if (!p) return;
    s.pendingCasino = s.pendingCasino.filter((x) => x !== p);
    this.casinoSettle(p.game, p.bet, p.payout, p.detail, p.jackpot, silent);
  }

  /** 1ラウンドの精算。賭け金は casinoDebit 済みであること */
  casinoSettle(game: string, bet: number, payout: number, detail: string, jackpot = false, silent = false) {
    const s = this.s;
    const st = s.stats;
    s.cash += payout;
    this.ledger('casino', `${game} ${detail}`.slice(0, 60), payout - bet);
    const net = payout - bet;
    st.casinoNet += net;
    st.casinoRounds++;
    if (net > 0) {
      st.casinoWins++; st.cumProfit += net; st.winStreak++; st.loseStreak = 0;
      st.biggestCasinoWin = Math.max(st.biggestCasinoWin, net);
    } else if (net < 0) {
      st.cumLoss += -net; st.loseStreak++; st.winStreak = 0;
    }
    st.maxWinStreak = Math.max(st.maxWinStreak, st.winStreak);
    st.maxLoseStreak = Math.max(st.maxLoseStreak, st.loseStreak);
    if (jackpot) st.jackpots++;
    // v21：ゲーム別の累計（履歴は500件までなので、統計は別に積み上げる）
    const gk = game.startsWith('slot:') ? 'slot' : game.startsWith('classic:') ? 'classic' : game;
    const cs = ((s.cstats ??= {})[gk] ??= { bet: 0, pay: 0, n: 0, max: 0 });
    cs.bet += bet; cs.pay += payout; cs.n++; cs.max = Math.max(cs.max, payout - bet);
    onSettle(ensureCPlay(s), this.day, bet, payout);
    s.casino.unshift({ id: s.nextId++, tick: s.tick, day: this.day, game, bet, payout, detail });
    if (s.casino.length > MAX_CASINO) s.casino.length = MAX_CASINO;
    if (!silent) this.afterChange(); else this.updateExtremes();
  }

  // ===== 時間進行 =====
  /** 判断が必要なカードの一覧 */
  decisions(): Decision[] { return collectDecisions(this); }
  /** 時間を止めているカード（残っている間は step() が進まない） */
  blocking(): Decision[] { const p = this.pausePolicy; return p ? this.decisions().filter(p) : []; }
  /** 判断を実行する（同じカードを2回選んでも二重に処理しない） */
  /** v27：取引のある銀行の経営不安・破綻・ローンの債務不履行を判断カードにする */
  bankAlert(b: NpcBank, mine: number) { noticeBankRisk(this, b, mine); }
  bankFailed(b: NpcBank, acq: NpcBank, insured: number, paid: number, lost: number) { noticeBankFail(this, b, acq, insured, paid, lost); }
  bankDefault(loan: string, bank: string, rest: number) { noticeBankDefault(this, loan, bank, rest); }
  decide(key: string, choice: string): Outcome {
    if (!this.guard(`decide:${key}`, 600)) return { ok: false, text: '処理中です', tone: 'neu' };
    return resolveDecision(this, key, choice);
  }

  step() {
    // 判断待ちの重大な出来事があるときは、時間・株価・損益・世界経済・新しい出来事・給与のすべてを止める
    if (this.pausePolicy && this.blocking().length) return;
    // v33：80歳で完結した人生モードの枠は、時間・資産・年齢を変えない（読み取り専用）
    if (this.frozen()) return;
    const s = this.s;
    s.tick++;
    const newDay = s.tick % TICKS_PER_DAY === 0;
    const day = this.day;
    const newsBefore = s.news[0]?.id;
    const gold = goldState(s, this.rng, day);
    if (newDay) {
      rollDay(s, day);
      rollGold(gold, day);
      stepEconomy(s, this.rng);
      this.wx.day(day);
      stepFundamentals(s, this.rng);
      stepScheduled(s, this.rng, day);
      stepEarnings(s, this.rng, day);
      randomNews(s, this.rng);
      stepDistress(s, this.rng, day, (c) => this.delist(c, 'bankrupt'));
      this.stepCorporate(day);
      stepWorld(s, this.rng, day, {
        onFx: (x) => { gold.price *= Math.exp(x * 0.9); },
        onGold: (x) => { gold.price *= Math.exp(x); },
        onYield: (dy) => { const b = bondState(s); for (const k of [1, 2, 3, 5, 10, 20, 30]) b.shock[k] = (b.shock[k] ?? 0) + dy * (0.5 + Math.min(k, 10) / 20); },
      });
      stepBondMarket(bondState(s), this.rng, s.economy, day);
      this.stepBonds(day);
      const chainBefore = s.conv.chainHistory.length;
      this.conv.closeDay();
      const ch = s.conv.chainHistory[s.conv.chainHistory.length - 1];
      let convNet = 0;
      if (s.conv.corp && this.convFirm()) {
        // 法人化したコンビニ：損益は会社の帳簿へ（個人の現金・取引履歴は動かない）
        if (ch && s.conv.chainHistory.length !== chainBefore) this.firm.onConvDay(ch);
        s.conv.cashFlow = 0;
      } else if (ch && s.conv.chainHistory.length !== chainBefore) {
        const net = cashProfit(ch);
        this.ledger('conv', `コンビニ ${s.conv.stores.length}店舗の日次損益`, net);
        convNet = Math.round(net);
      }
      // 損益と現金の差（在庫の積み増し・開業費・店舗売却など）も記録し、取引履歴の合計が現金の動きと一致するようにする
      if (!s.conv.corp) this.flushConvFlow(convNet);
      // v20.2：コンビニ経営の終了後に未払金が残っていれば、現金から自動で支払う
      if (!convOn() && s.conv.arrears > 0 && s.cash > 0) {
        const pay = Math.min(s.conv.arrears, s.cash);
        s.conv.arrears -= pay; s.cash -= pay;
        this.ledger('conv', 'コンビニ 終了後の未払金の支払い', -pay);
      }
      for (const x of this.exts()) x.stepDay(day);
      // 配当：発表・年1回の配当決定・権利落ち（株価の調整と権利の確定）・支払い
      this.stepDividends(day);
      // v20：標準銘柄（約570社）の前日の取引日分
      if (day > 0) this.stepLco(day - 1);
      // v20：国・業種・スタイル別のETF（組入銘柄の値動きの後）
      if (day > 0) stepEtf(s, day - 1, (c) => this.fxOf(c));
    }
    this.wx.tick();
    stepPrices(s, this.rng);
    stepGold(gold, this.rng, s.economy, this.goldFair());
    this.processOrders();
    this.conv.tick();
    // v21：スロットのジャックポット（NPCの利用者の積み立てと当選。時間が進むときだけ）
    stepJp(this.jpHost());
    // v22：ゲーム世界のカジノ（利用者・売上・高額当選。プレイヤーのお金は動かさない）
    stepCasinoWorld(this.cwHost());
    if (this.inCasino) ensureCPlay(s).ticks++;
    for (const x of this.exts()) x.stepTick();
    if (this.conv.visual) this.emit({ type: 'conv' });
    if (newDay) {
      const total = this.totalAssets();
      s.assetHistory.push({ t: dayTime(day), v: total });
      if (s.assetHistory.length > MAX_ASSET_POINTS) s.assetHistory.splice(0, s.assetHistory.length - MAX_ASSET_POINTS);
      (s.assetMix ??= []).push(this.assetMixNow(dayTime(day)));
      if (s.assetMix.length > MAX_ASSET_POINTS) s.assetMix.splice(0, s.assetMix.length - MAX_ASSET_POINTS);
      s.indexHistory.push({ t: dayTime(day), v: marketIndex(s) });
      if (s.indexHistory.length > MAX_ASSET_POINTS) s.indexHistory.splice(0, s.indexHistory.length - MAX_ASSET_POINTS);
      this.trackCrisis(total);
      if (this.decisionsOn) detectDaily(this);
    }
    s.rngState = this.rng.s;
    // 新着の重要ニュースを通知
    if (s.news[0] && s.news[0].id !== newsBefore) {
      for (const n of s.news) {
        if (n.id === newsBefore) break;
        if (n.importance >= 2) this.emit({ type: 'news', title: n.title, importance: n.importance, cat: n.cat, companies: n.companies, item: n });
      }
    }
    this.updateExtremes();
    this.emit({ type: 'tick' });
  }

  private trackCrisis(total: number) {
    const s = this.s;
    const flag = '__crisis-start';
    if (s.economy.state === 'crisis' && !s.achievements[flag]) s.achievements[flag] = Math.max(1, Math.round(total));
    if (s.economy.state !== 'crisis' && s.achievements[flag]) {
      if (total >= s.achievements[flag]) s.achievements['__crisis-ok'] = s.tick;
      delete s.achievements[flag];
    }
  }

  // ===== 配当（v12.4） =====
  /** 円換算の為替（国内は1） */
  fxOf(c: Pick<Company, 'cty'>): number { return c.cty && c.cty !== 'mizuho' && this.wx?.ready ? this.wx.fx(c.cty) : 1; }
  private ensureDividends() {
    const s = this.s;
    s.divEnt ??= [];
    s.divLog ??= [];
    s.divBook ??= newDivBook();
    for (const c of s.companies) if (!c.dv && c.status !== 'delisted') c.dv = initDiv(c, this.fxOf(c), this.day, ALL_PROFILES[c.ticker]?.dv);
  }
  /** 配当収入の目標（月間・年間）。0で解除 */
  setDivGoal(per: 'month' | 'year', amt: number) {
    const b = (this.s.divBook ??= newDivBook());
    if (!(amt > 0) || !Number.isFinite(amt)) delete b.goal; else b.goal = { per, amt: Math.floor(amt) };
    this.afterChange();
  }
  /** 受け取った配当・分配金を記録（ダッシュボード用。現金と取引履歴は呼び出し側で処理済み） */
  logDiv(rec: DivPay) {
    const s = this.s;
    const b = (s.divBook ??= newDivBook());
    const L = (s.divLog ??= []);
    L.unshift(rec);
    if (L.length > 3000) L.length = 3000;
    b.life += rec.gross;
    const y = String(Math.floor(rec.d / DAYS_PER_YEAR)), m = String(Math.floor(rec.d / DIV_MONTH));
    b.byYear[y] = (b.byYear[y] ?? 0) + rec.gross;
    b.byMonth[m] = (b.byMonth[m] ?? 0) + rec.gross;
    const keys = Object.keys(b.byMonth);
    if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete b.byMonth[k];
  }
  /**
   * 配当の日次処理。
   * 発表日：次回の1株配当を確定（年の最初の支払月には年間配当を見直す）。
   * 権利落ち日：その日の取引の前に、前日の終了時点（権利付き最終日）の保有株で受け取る権利を確定し、株価を理論上の配当分だけ下げる。
   * 支払日：確定した権利の分を共通ウォレットへ（取引ごとに一意のキーで二重入金を防ぐ）。
   */
  private stepDividends(day: number) {
    const s = this.s;
    s.divEnt ??= [];
    const book = (s.divBook ??= newDivBook());
    const month = Math.floor(day / DIV_MONTH) % 12;
    for (const c of s.companies) {
      if (c.status === 'delisted') continue;
      // プレイヤーの会社の配当は会社のシミュレーションが会社の現金から払う（ここでは払わない）
      if (c.pf) continue;
      if (!c.dv) c.dv = initDiv(c, this.fxOf(c), day, ALL_PROFILES[c.ticker]?.dv);
      const dv = c.dv;
      const role = dayRole(dv, day);
      if (!role) continue;
      const fx = this.fxOf(c);
      if (role === 'declare') {
        if (month === payMonths(dv)[0]) {
          const k = this.wx?.ready ? this.wx.country((c.cty ?? 'mizuho') as CountryId) : null;
          const ev = decideAnnual(c, { day, fx, stress: k?.stress ?? 0, phase: k?.phase });
          if (ev && (ev.k === 'cut' || ev.k === 'stop' || ev.k === 'resume' || ev.k === 'init' || ev.k === 'up')) {
            const held = (s.holdings[c.id]?.shares ?? 0) > 0;
            const big = c.price * c.shares > 5e12;
            const neg = ev.k === 'cut' || ev.k === 'stop';
            if (held && ev.k !== 'up') this.emit({ type: 'notice', text: `${c.name}が${EV_NAME[ev.k]}を発表（年間1株配当 ${ev.prev.toFixed(2)} → ${ev.dps.toFixed(2)}）`, tone: neg ? 'neg' : 'pos', cid: c.id });
            if ((neg && (held || big)) || (ev.k !== 'up' && big)) pushNews(s, { title: `${c.name}（${c.ticker}）が${EV_NAME[ev.k]}`, body: `${whyText(ev)}。年間の1株配当は ${ev.prev.toFixed(2)} から ${ev.dps.toFixed(2)} に。`, importance: big ? 2 : 1, tone: neg ? 'neg' : 'pos', sectors: [c.sector], companies: [c.id], kind: 'company' });
          }
        }
        // v39：借入の財務条件を割った企業（S79）は解消まで配当を止める
        const ban = (c.tc?.divBan ?? -1) > day;
        const per = ban ? 0 : dv.dps / dv.freq;
        const sp = ban ? 0 : dv.sp ?? 0;
        dv.sp = undefined;
        const base = Math.floor(day / DIV_MONTH) * DIV_MONTH;
        dv.next = per > 0 || sp > 0 ? { ex: base + DOM.ex, pay: base + DOM.pay, per, ...(sp > 0 ? { sp } : {}) } : undefined;
        if (sp > 0) dv.ev.push({ d: day, k: 'special', dps: sp, prev: 0, why: 12 });
      } else if (role === 'ex' && dv.next && dv.next.ex === day) {
        const perYen = (dv.next.per + (dv.next.sp ?? 0)) * fx;
        if (perYen > 0) {
          // 理論上の配当落ち（前日終値・当日の基準値も同じ比率で調整し、配当落ちを値下がりとして見せない）
          const k = Math.max(0.5, 1 - perYen / Math.max(1e-9, c.price));
          c.price = Math.max(1, c.price * k);
          c.prevClose *= k; c.dayOpen *= k; c.dayHigh *= k; c.dayLow *= k;
          const lc = c.candles[c.candles.length - 1];
          if (lc) { lc.o *= k; lc.h *= k; lc.l *= k; lc.c = c.price; }
          c.cash = (c.cash ?? 0) - perYen * c.shares;
          // v40：法人の株主（企業グループ）への配当
          this.corp?.onDividend(c, perYen);
          // 権利付き最終日の終了時点の保有株（売り注文で拘束中の株も含む）で権利を確定
          const h = s.holdings[c.id];
          const key = `${c.id}@${day}`;
          if (h && h.shares > 0 && !book.paidKeys.includes(key) && !s.divEnt.some((e) => e.k === key)) {
            s.divEnt.push({ k: key, cid: c.id, tk: c.ticker, nm: c.name, sh: h.shares, per: perYen, amt: Math.floor(h.shares * perYen), ex: day, pay: dv.next.pay, ...(dv.next.sp ? { sp: dv.next.sp * fx } : {}), cty: c.cty ?? 'mizuho', sec: c.sector });
          }
          this.funds?.onExDividend(c, perYen);
          this.advisor?.onExDividend(c.id, perYen);
        }
      }
    }
    // 支払日：確定済みの権利を支払う
    const due = s.divEnt.filter((e) => e.pay <= day);
    if (!due.length) return;
    s.divEnt = s.divEnt.filter((e) => e.pay > day);
    let sum = 0;
    for (const e of due) {
      if (book.paidKeys.includes(e.k)) continue;
      book.paidKeys.push(e.k);
      if (book.paidKeys.length > 400) book.paidKeys.splice(0, book.paidKeys.length - 400);
      if (e.amt <= 0) continue;
      // v39：決済制限で送金が止まった配当（S49）は原通貨で記録して後で1回だけ入金。株式で受け取る選択（S48）は株を交付
      const alt = this.th?.onDivPay({ ...e, cty: e.cty ?? 'mizuho' });
      if (alt === 'hold') continue;
      if (alt && alt.shares > 0) {
        const c = this.byId.get(e.cid);
        const h = c ? (s.holdings[e.cid] ??= { shares: 0, reserved: 0, cost: 0 }) : undefined;
        if (c && h) {
          h.shares += alt.shares; h.cost += alt.shares * alt.px;
          this.th!.ops.issue(c, alt.shares, alt.px, { cash: false, scale: false });
          this.pushTrade(c, 'buy', alt.shares, alt.px, 0, 'ipo');
          this.emit({ type: 'notice', text: `${e.nm}の配当を株式${alt.shares.toLocaleString()}株で受け取りました（端数${Math.floor(e.amt - alt.shares * alt.px).toLocaleString()}円は現金）`, tone: 'gold', cid: e.cid });
          const rest = Math.floor(e.amt - alt.shares * alt.px);
          s.stats.dividends += e.amt; s.stats.cumProfit += e.amt;
          this.applyTax(e.amt);
          if (rest > 0) { s.cash += rest; this.ledger('dividend', `配当金（株式で受取の端数）：${e.tk}`, rest); }
          this.logDiv({ d: day, k: e.k, cid: e.cid, tk: e.tk, nm: e.nm, sh: e.sh, per: e.per, gross: e.amt, tax: 0, src: 'stock', cty: e.cty, sec: e.sec });
          continue;
        }
      }
      s.cash += e.amt;
      this.ledger('dividend', `配当金：${e.tk}${e.sp ? '（特別配当を含む）' : ''}`, e.amt);
      const tax = this.applyTax(e.amt);
      s.stats.dividends += e.amt;
      s.stats.cumProfit += e.amt;
      this.logDiv({ d: day, k: e.k, cid: e.cid, tk: e.tk, nm: e.nm, sh: e.sh, per: e.per, gross: e.amt, tax: Math.max(0, tax), src: 'stock', cty: e.cty, sec: e.sec });
      sum += e.amt;
    }
    if (sum > 0) this.emit({ type: 'dividend', amount: sum });
  }

  // ===== 国債 =====
  bondYield(years: number) { return yieldFor(this.s.economy, bondState(this.s), years); }
  /** 新規購入の条件（利率・単価：額面100円あたり） */
  bondOffer(id: BondId) {
    const def = BOND_MAP[id];
    const day = this.day;
    if (def.retail) return { coupon: Math.round(retailRate(this.s.economy, bondState(this.s), def) * 100) / 100, price: 100, yield: retailRate(this.s.economy, bondState(this.s), def) };
    const y = this.bondYield(def.years);
    const coupon = Math.max(0.1, Math.round(y * 10) / 10);
    const lot = { coupon, nextCoupon: day + COUPON_DAYS, maturityDay: day + def.years * DAYS_PER_YEAR };
    return { coupon, price: pricePer100(lot, day, y) * (1 + BOND_SPREAD / 2), yield: y };
  }
  /** 保有債券の時価（額面100円あたり）。個人向け国債は額面で評価 */
  lotPrice(lot: BondLot, side: 'mid' | 'bid' = 'mid') {
    const def = BOND_MAP[lot.bond];
    if (def.retail) return 100;
    const remain = (lot.maturityDay - this.day) / DAYS_PER_YEAR;
    const p = pricePer100(lot, this.day, this.bondYield(Math.max(0.05, remain)));
    return side === 'bid' ? p * (1 - BOND_SPREAD / 2) : p;
  }
  lotValue(lot: BondLot) { return (lot.face * this.lotPrice(lot)) / 100; }
  bondValue() { return (this.s.bonds?.lots ?? []).reduce((a, l) => a + this.lotValue(l), 0); }
  /** 個人向け国債の中途換金額（1年経過後・直前2回分の利子相当を差し引き） */
  retailRedeem(lot: BondLot): number | null {
    if (this.day - lot.issueDay < DAYS_PER_YEAR) return null;
    return Math.max(0, Math.floor(lot.face - lot.face * (lot.coupon / 100)));
  }
  buyBond(id: BondId, face: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    if (!this.guard(`bond:${id}`)) return { ok: false, error: '処理中です。少し待ってから再度お試しください' };
    const def = BOND_MAP[id];
    if (!def) return { ok: false, error: '銘柄が見つかりません' };
    if (!Number.isInteger(face) || face <= 0 || face % def.unit) return { ok: false, error: `額面${def.unit.toLocaleString()}円単位で購入できます` };
    const o = this.bondOffer(id);
    const cost = Math.ceil((face * o.price) / 100);
    if (cost > this.s.cash) return { ok: false, error: `購入に必要な現金（${cost.toLocaleString()}円）が不足しています` };
    const day = this.day;
    this.s.cash -= cost;
    this.ledger('bond', `${def.name} 購入`, -cost);
    bondState(this.s).lots.push({ id: this.s.nextId++, bond: id, face, coupon: o.coupon, issueDay: day, maturityDay: day + def.years * DAYS_PER_YEAR, nextCoupon: day + COUPON_DAYS, cost, received: 0 });
    this.afterChange();
    return { ok: true };
  }
  sellBond(lotId: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    const st = bondState(this.s);
    const lot = st.lots.find((l) => l.id === lotId);
    if (!lot) return { ok: false, error: '保有していない債券です' };
    const def = BOND_MAP[lot.bond];
    let proceeds: number;
    if (def.retail) {
      const r = this.retailRedeem(lot);
      if (r === null) return { ok: false, error: `個人向け国債は購入から1年（${DAYS_PER_YEAR}日）経つまで換金できません` };
      proceeds = r;
    } else proceeds = Math.floor((lot.face * this.lotPrice(lot, 'bid')) / 100);
    st.lots = st.lots.filter((l) => l !== lot);
    this.s.cash += proceeds;
    this.ledger('bond', `${def.name} ${def.retail ? '換金' : '売却'}`, proceeds);
    const pl = proceeds - lot.cost;
    st.realized += pl;
    if (pl >= 0) this.s.stats.cumProfit += pl; else this.s.stats.cumLoss += -pl;
    this.emit({ type: 'notice', text: `${def.name}（額面${lot.face.toLocaleString()}円）を${proceeds.toLocaleString()}円で${def.retail ? '換金' : '売却'}しました`, tone: pl >= 0 ? 'pos' : 'neg' });
    this.afterChange();
    return { ok: true, price: proceeds };
  }
  /** 日次：利払いと償還 */
  private stepBonds(day: number) {
    const st = bondState(this.s);
    let interest = 0;
    for (const lot of [...st.lots]) {
      const def = BOND_MAP[lot.bond];
      while (lot.nextCoupon <= day && lot.nextCoupon <= lot.maturityDay) {
        const c = Math.floor((lot.face * lot.coupon) / 100 / 2);
        interest += c; lot.received += c;
        lot.nextCoupon += COUPON_DAYS;
        if (def.floating) lot.coupon = Math.round(retailRate(this.s.economy, st, def) * 100) / 100;
      }
      if (day >= lot.maturityDay) {
        this.s.cash += lot.face;
        this.ledger('bond', `${def.name} 償還`, lot.face);
        const pl = lot.face - lot.cost;
        st.realized += pl;
        st.lots = st.lots.filter((l) => l !== lot);
        this.emit({ type: 'notice', text: `${def.name}が満期を迎え、額面${lot.face.toLocaleString()}円が償還されました`, tone: 'gold' });
      }
    }
    if (interest > 0) {
      this.s.cash += interest;
      this.ledger('interest', '国債の利子', interest);
      st.interest += interest;
      this.s.stats.cumProfit += interest;
      this.emit({ type: 'notice', text: `国債の利子 ${interest.toLocaleString()}円を受け取りました`, tone: 'pos' });
    }
  }

  // ===== 金 =====
  get gold() { return goldState(this.s, this.rng, this.day); }
  goldValue() { const g = this.s.gold; return g ? g.grams * g.price : 0; }
  /** 金の長期の適正価格（円/g）：国内の物価水準 × ドル円の変化 × 実質で年1%の上昇 */
  goldFair(): number | undefined {
    const wx = this.wx;
    if (!wx?.ready) return undefined;
    const m = wx.country('mizuho'), a = wx.country('armelia');
    const years = (this.day - (this.s.wx?.start ?? 0)) / DAYS_PER_YEAR;
    return 24_000 * (m.cpi / 100) * Math.pow(a.fx / COUNTRY_MAP.armelia.fx0, 0.9) * Math.exp(0.01 * years);
  }
  buyGold(grams: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    if (!this.guard('gold:buy')) return { ok: false, error: '処理中です。少し待ってから再度お試しください' };
    if (!Number.isInteger(grams) || grams <= 0) return { ok: false, error: '1グラム単位で入力してください' };
    const g = this.gold;
    const cost = goldAsk(g) * grams;
    if (cost > this.s.cash) return { ok: false, error: `購入に必要な現金（${cost.toLocaleString()}円）が不足しています` };
    this.s.cash -= cost;
    this.ledger('gold', `金 ${grams}g 購入`, -cost);
    g.grams += grams;
    g.cost += cost;
    this.afterChange();
    return { ok: true, qty: grams, price: goldAsk(g) };
  }
  sellGold(grams: number): Result {
    if (this.frozen()) return { ok: false, error: this.frozenMsg() };
    if (!this.guard('gold:sell')) return { ok: false, error: '処理中です。少し待ってから再度お試しください' };
    const g = this.gold;
    if (!Number.isInteger(grams) || grams <= 0) return { ok: false, error: '1グラム単位で入力してください' };
    if (grams > g.grams) return { ok: false, error: '保有量が不足しています' };
    const bid = goldBid(g);
    const proceeds = bid * grams;
    const costPart = (g.cost / g.grams) * grams;
    g.grams -= grams;
    g.cost = g.grams ? g.cost - costPart : 0;
    this.s.cash += proceeds;
    this.ledger('gold', `金 ${grams}g 売却`, proceeds);
    const pl = proceeds - costPart;
    g.realized += pl;
    if (pl >= 0) this.s.stats.cumProfit += pl; else this.s.stats.cumLoss += -pl;
    this.afterChange();
    return { ok: true, qty: grams, price: bid };
  }

  // ===== 新規上場・上場廃止 =====
  /** 日次のコーポレートアクション処理 */
  private stepCorporate(day: number) {
    const s = this.s;
    // 1) 上場日を迎えたIPO
    for (const ipo of s.ipos) if (ipo.status === 'upcoming' && day >= ipo.listDay) this.listIpo(ipo);
    // 2) 上場廃止日を迎えた銘柄
    for (const c of [...s.companies]) if (c.action && c.status !== 'delisted' && day >= c.action.endDay) this.delist(c, c.action.kind);
    // 3) 新しいIPOの告知
    const active = s.companies.filter((c) => c.status !== 'delisted' && (!c.cty || c.cty === 'mizuho')).length;
    const upcoming = s.ipos.filter((i) => i.status === 'upcoming').length;
    const rate = active + upcoming >= MAX_LISTED ? 0 : active < MIN_LISTED + 3 ? 1 / 6 : 1 / 16;
    if (upcoming < 3 && this.rng.next() < rate) announceIpo(s, this.rng, day);
    // 4) TOB・MBO・経営統合・上場基準割れ
    const mergerInto = new Set(s.companies.map((c) => (c.action?.kind === 'merger' ? c.action.intoId : '')).filter(Boolean));
    const pool = s.companies.filter((c) => c.status === 'listed' && !c.action && !c.pf && !mergerInto.has(c.id));
    const hit = maybeStartDelisting(s, this.rng, day, pool);
    if (hit) {
      announceDelisting(s, hit.c, hit.action);
      if (s.holdings[hit.c.id]?.shares) this.emit({ type: 'notice', text: `保有中の${hit.c.name}に${REASON_SHORT[hit.action.kind]}が発表されました`, tone: hit.action.kind === 'standards' ? 'neg' : 'gold', cid: hit.c.id });
    }
    if (s.ipos.length > 16) s.ipos = s.ipos.filter((i, k) => i.status === 'upcoming' || k >= s.ipos.length - 12);
  }

  /** IPOの抽選申込。100株単位、上場前日まで */
  applyIpo(id: number, qty: number): Result {
    const s = this.s;
    const ipo = s.ipos.find((i) => i.id === id);
    if (!ipo || ipo.status !== 'upcoming') return { ok: false, error: 'このIPOには申し込めません' };
    if (this.day >= ipo.listDay) return { ok: false, error: '申込期間は終了しました' };
    if (!Number.isInteger(qty) || qty <= 0 || qty % IPO_LOT) return { ok: false, error: `申込は${IPO_LOT}株単位です` };
    const cap = this.ipoMaxQty(ipo);
    if (qty > cap) return { ok: false, error: `申込は最大${cap.toLocaleString()}株までです` };
    const prev = ipo.app?.reserved ?? 0;
    const need = qty * ipo.offer;
    if (need > s.cash + prev) return { ok: false, error: `申込に必要な資金（${need.toLocaleString()}円）が不足しています` };
    s.cash += prev - need;
    s.reservedCash += need - prev;
    ipo.app = { qty, reserved: need };
    this.afterChange();
    return { ok: true, qty };
  }

  cancelIpo(id: number): Result {
    const s = this.s;
    const ipo = s.ipos.find((i) => i.id === id);
    if (!ipo || ipo.status !== 'upcoming' || !ipo.app) return { ok: false, error: '取り消せる申込がありません' };
    s.cash += ipo.app.reserved;
    s.reservedCash -= ipo.app.reserved;
    ipo.app = undefined;
    this.afterChange();
    return { ok: true };
  }

  ipoMaxQty(ipo: Ipo) { return Math.max(IPO_LOT, Math.min(10_000, Math.floor(ipo.offered * 0.1 / IPO_LOT) * IPO_LOT)); }

  private listIpo(ipo: Ipo) {
    const s = this.s;
    const before = marketIndex(s);
    const c = ipo.company;
    const day = this.day;
    const pop = firstDayPop(ipo, s, this.rng);
    c.listedDay = day;
    this.wx?.record('ipo', `${c.name}（${c.ticker}）が日本市場に新規上場`, 'pos', { company: c.id, country: 'mizuho' });
    c.offerPrice = ipo.offer;
    c.price = c.prevClose = c.dayOpen = c.dayHigh = c.dayLow = ipo.offer;
    c.pendingShock = Math.log(1 + pop);
    c.earningsDay = day + 25 + Math.floor(this.rng.next() * 20);
    c.candles = [{ t: dayTime(day), o: ipo.offer, h: ipo.offer, l: ipo.offer, c: ipo.offer, v: 0 }];
    c.ticks = [];
    s.companies.push(c);
    this.reindex();
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    s.economy.indexBase = (cap / before) * 1000;
    ipo.status = 'listed';
    // 抽選
    let allotted = 0;
    if (ipo.app) {
      const lots = ipo.app.qty / IPO_LOT;
      const p = allotRate(ipo.hype);
      for (let k = 0; k < lots; k++) if (this.rng.next() < p) allotted += IPO_LOT;
      const cost = allotted * ipo.offer;
      s.reservedCash -= ipo.app.reserved;
      s.cash += ipo.app.reserved - cost;
      if (allotted > 0) {
        const h = (s.holdings[c.id] ??= { shares: 0, reserved: 0, cost: 0 });
        h.shares += allotted;
        h.cost += cost;
        this.pushTrade(c, 'buy', allotted, ipo.offer, 0, 'ipo');
        s.achievements['__ipo-win'] ??= s.tick || 1;
        this.emit({ type: 'notice', text: `${c.name}のIPOに当選！${allotted.toLocaleString()}株を公募価格で取得しました`, tone: 'gold' });
      } else {
        this.emit({ type: 'notice', text: `${c.name}のIPOは落選しました。申込金は返金されています`, tone: 'neu' });
      }
    }
    ipo.result = { allotted };
    // 上場後は銘柄データ本体を市場側だけに持つ（セーブデータの重複を防ぐ）
    ipo.company = slimCompany(c);
    const popTxt = pop >= 0 ? `+${Math.round(pop * 100)}%` : `${Math.round(pop * 100)}%`;
    pushNews(s, {
      title: `${c.name}（${c.ticker}）が本日上場、公募価格${ipo.offer.toLocaleString()}円に対し初値は${popTxt}の見込み`,
      body: `${c.desc}${ipo.hype > 0.66 ? '人気が集まり買いが殺到しています。' : ipo.hype < 0.33 ? '人気は低調です。' : ''}`,
      importance: 2, tone: pop >= 0 ? 'pos' : 'neg', sectors: [c.sector], companies: [c.id], kind: 'company',
    });
    this.afterChange();
  }

  /** 上場廃止。理由に応じて保有株を精算する */
  private delist(c: Company, reason: DelistReason = 'bankrupt') {
    const s = this.s;
    // v39：破綻で上場廃止になる企業の請求権（清算後の残余財産 S50）を、その時点の保有株で記録する
    if (reason === 'bankrupt') this.th?.onDelist(c, s.holdings[c.id]?.shares ?? 0);
    if (c.price * c.shares > 5e11 || s.holdings[c.id]?.shares) this.wx?.record(reason === 'bankrupt' ? 'bankrupt' : 'merger', `${c.name}（${c.ticker}）が${REASON_NAME[reason]}で上場廃止`, reason === 'bankrupt' ? 'neg' : 'neu', { company: c.id, country: (c.cty ?? 'mizuho') as CountryId });
    const before = marketIndex(s);
    const a = c.action;
    for (const o of s.orders.filter((x) => x.companyId === c.id)) { s.orders = s.orders.filter((x) => x !== o); this.releaseOrder(o); }
    const h = s.holdings[c.id];
    const into = a?.intoId ? this.byId.get(a.intoId) : undefined;
    let settle = 0;
    let note = '';
    if (reason === 'tob' || reason === 'mbo') { settle = a?.price ?? c.price; note = `買付価格${Math.round(settle).toLocaleString()}円で現金化`; }
    else if (reason === 'standards') { settle = c.price; note = `最終株価${Math.round(settle).toLocaleString()}円で現金化`; }
    else if (reason === 'merger') { settle = into && into.status !== 'delisted' ? into.price * (a?.ratio ?? 0) : c.price; note = into ? `1株→${into.name}株${a?.ratio}株` : '最終株価で現金化'; }
    else note = '保有株は無価値';
    if (h && h.shares > 0) {
      if (reason === 'bankrupt') {
        this.recordClose(-h.cost);
        this.applyTax(-h.cost);
        s.stats.bankruptcies++;
        this.pushTrade(c, 'sell', h.shares, 0, 0, 'delist', -h.cost);
        this.emit({ type: 'delist', name: c.name, loss: h.cost });
      } else if (reason === 'merger' && into && into.status !== 'delisted') {
        // 株式交換：端数は現金で精算
        const exact = h.shares * (a?.ratio ?? 0);
        const newSh = Math.floor(exact);
        const cash = Math.floor((exact - newSh) * into.price);
        const costMoved = exact > 0 ? h.cost * (newSh / exact) : 0;
        if (newSh > 0) {
          const hi = (s.holdings[into.id] ??= { shares: 0, reserved: 0, cost: 0 });
          hi.shares += newSh;
          hi.cost += costMoved;
        }
        s.cash += cash;
        if (cash > 0) this.ledger('stock', `${c.ticker} 合併の端数の精算`, cash);
        const value = newSh * into.price + cash;
        const realized = cash - (h.cost - costMoved);
        this.recordClose(realized);
        this.applyTax(realized);
        this.pushTrade(c, 'sell', h.shares, value / h.shares, 0, 'delist', realized);
        if (newSh > 0) this.pushTrade(into, 'buy', newSh, costMoved / newSh, 0, 'delist');
        if (value > h.cost) s.achievements['__tob-gain'] ??= s.tick || 1;
        this.emit({ type: 'notice', text: `${c.name}株${h.shares.toLocaleString()}株が${into.name}株${newSh.toLocaleString()}株に交換されました`, tone: 'gold', cid: c.id });
      } else {
        const gross = Math.floor(h.shares * settle);
        const realized = gross - h.cost;
        s.cash += gross;
        this.ledger('stock', `${c.ticker} 上場廃止に伴う精算`, gross);
        this.recordClose(realized);
        this.applyTax(realized);
        this.pushTrade(c, 'sell', h.shares, settle, 0, 'delist', realized);
        if (realized > 0 && reason !== 'standards') s.achievements['__tob-gain'] ??= s.tick || 1;
        this.emit({ type: 'notice', text: `${c.name}の上場廃止により保有株${h.shares.toLocaleString()}株を${gross.toLocaleString()}円で精算しました（損益${realized >= 0 ? '+' : ''}${Math.round(realized).toLocaleString()}円）`, tone: realized >= 0 ? 'pos' : 'neg', cid: c.id });
      }
    }
    this.funds?.onDelist(c, reason, settle, into, a?.ratio);
    // v40：法人の株主（企業グループ）の精算
    this.corp?.onDelist(c, reason, settle, into, a?.ratio);
    // 倒産した企業の未払い配当は支払われない（権利確定済みでも）
    if (reason === 'bankrupt' && s.divEnt?.length) s.divEnt = s.divEnt.filter((e) => e.cid !== c.id);
    delete s.holdings[c.id];
    c.status = 'delisted';
    s.delistedLog.unshift({ id: c.id, ticker: c.ticker, name: c.name, sector: c.sector, day: this.day, reason, price: reason === 'bankrupt' ? 0 : settle, note });
    if (s.delistedLog.length > 60) s.delistedLog.length = 60;
    s.companies = s.companies.filter((x) => x !== c);
    this.reindex();
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    s.economy.indexBase = (cap / before) * 1000;
    pushNews(s, { title: `${c.name}（${c.ticker}）が上場廃止`, body: `理由：${REASON_NAME[reason]}。${note}。`, importance: 2, tone: reason === 'bankrupt' || reason === 'standards' ? 'neg' : 'neu', sectors: [c.sector], companies: [], kind: 'company' });
    this.afterChange();
  }

  /** 上場廃止済み銘柄の記録 */
  delistedInfo(id: string) { return this.s.delistedLog.find((d) => d.id === id); }

  // ===== 集計・実績・ランク =====
  private updateExtremes() {
    const s = this.s;
    const total = this.totalAssets();
    if (total > s.stats.peakAssets) s.stats.peakAssets = total;
    const dd = s.stats.peakAssets > 0 ? 1 - total / s.stats.peakAssets : 0;
    if (dd > s.stats.maxDrawdown) s.stats.maxDrawdown = dd;
    if (total < 500_000) s.achievements['__low'] ??= s.tick;
    const ri = rankIndexFor(total);
    // 昇格演出は過去最高ランクを更新した時だけ（境界付近の上下で何度も出さない）
    const best = s.achievements['__rankmax'] ?? rankIndexFor(s.startCash ?? START_CASH);
    if (ri > best) { s.achievements['__rankmax'] = ri; this.emit({ type: 'rank', index: ri }); }
    s.rankIndex = ri;
    for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      if (a.check(s, total)) { s.achievements[a.id] = s.tick || 1; this.emit({ type: 'achievement', id: a.id, name: a.name }); }
    }
  }

  afterChange() {
    this.updateExtremes();
    this.emit({ type: 'change' });
  }

  /** 破産判定：現金・株式・予約資金がほぼゼロ */
  /** v33：人生モードの80歳の区切りを過ぎた（読み取り専用の枠） */
  /** 読み取り専用：80歳で完結した人生と、子ども時代（0〜17歳。本編の世界経済は18歳から） */
  frozen(): boolean { return this.s.mode === 'lifetime' && (!!this.s.lt?.done || inChildhood(this.s)); }
  frozenMsg(): string { return inChildhood(this.s) ? '子ども時代（0〜17歳）は、売買・借入・賭け事などはできません（18歳から）' : '人生は完結しています（この枠は振り返り専用です）'; }
  /** v33：いまのモード（旧セーブ・項目なしは無限モード） */
  get mode(): 'endless' | 'lifetime' { return this.s.mode === 'lifetime' ? 'lifetime' : 'endless'; }
  isBankrupt(): boolean {
    // v33：人生モードでは資金不足でゲームを終わらせない（未払いと立て直しの手段で続ける）
    if (this.s.mode === 'lifetime') return false;
    // 結果待ちの馬券・宝くじがある間は破産扱いにしない
    const openBets = (this.s.racing?.tickets ?? []).some((t) => t.st === 0) || (this.lottery ? this.lottery.openTickets().length > 0 : false);
    return this.totalAssets() < 1000 && this.s.orders.length === 0 && this.s.pendingCasino.length === 0 && !openBets;
  }

  rankName() { return RANKS[this.s.rankIndex].name; }
}
