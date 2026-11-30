// 国際ニュース・為替（ドル円）・米国金利。株価・金・国債利回りに影響する
import { SECTOR_MAP } from './data';
import { pushNews } from './news';
import { gauss, pick, type Rng } from './rng';
import type { GameState, SectorId } from './types';

export interface WorldState {
  fx: number;            // ドル円（円/ドル）
  fxPrevClose: number;
  usRate: number;        // 米国の政策金利（%）
  usInflation: number;
  usGrowth: number;
  china: number;         // 中国の成長率（%）
  tension: number;       // 地政学リスク 0〜1
  fomc: { day: number; forecast: number | null };
  nfp: { day: number; forecast: number | null };
  history: { t: number; fx: number }[];
}

export const newWorld = (day: number): WorldState => ({
  fx: 150, fxPrevClose: 150, usRate: 4.25, usInflation: 2.8, usGrowth: 2.2, china: 4.6, tension: 0.25,
  fomc: { day: day + 18, forecast: null }, nfp: { day: day + 8, forecast: null }, history: [],
});
export const worldState = (s: GameState): WorldState => (s.world ??= newWorld(Math.floor(s.tick / 8)));

/** 円安（ドル円上昇）で株価が上がりやすい度合い。輸出型はプラス、輸入・内需型はマイナス */
export const FX_SENS: Record<SectorId, number> = {
  semi: 0.55, robotics: 0.6, pharma: 0.3, ai: 0.15, space: 0.2, cyber: 0.05, biotech: 0.05,
  finance: 0.15, realestate: -0.05, food: -0.3, energy: -0.35, infra: -0.2, startup: 0,
};

const pct = (x: number, d = 1) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}%`;

function shockSec(s: GameState, sectors: SectorId[], amt: number, r: Rng) {
  for (const c of s.companies) {
    if (c.status === 'delisted' || !sectors.includes(c.sector)) continue;
    c.pendingShock += amt * (1 + gauss(r) * 0.3) * (0.7 + c.risk * 0.1);
  }
}
function shockMarket(s: GameState, amt: number, r: Rng) {
  for (const c of s.companies) if (c.status !== 'delisted') c.pendingShock += amt * c.beta * (1 + gauss(r) * 0.25);
}

export interface WorldHooks {
  /** 為替の変化率（対数）を金価格などへ反映 */
  onFx: (logRet: number) => void;
  /** 円金利への波及（%ポイント） */
  onYield: (dy: number) => void;
  /** 金価格への直接ショック（対数） */
  onGold: (logRet: number) => void;
}

/** 為替を動かし、セクター別の影響を株価に反映 */
function moveFx(s: GameState, w: WorldState, logRet: number, h: WorldHooks) {
  if (!logRet) return;
  w.fx = Math.max(80, Math.min(220, w.fx * Math.exp(logRet)));
  for (const c of s.companies) if (c.status !== 'delisted') c.pendingShock += logRet * (FX_SENS[c.sector] ?? 0);
  h.onFx(logRet);
}

interface WorldEvent { w: (s: GameState, w: WorldState) => number; run: (s: GameState, w: WorldState, r: Rng, h: WorldHooks) => void }

const EVENTS: WorldEvent[] = [
  { w: () => 3, run: (s, w, r) => {
    shockSec(s, ['ai', 'semi', 'cyber'], 0.035, r);
    pushNews(s, { title: '米国の大手IT企業が好決算、AI投資をさらに拡大', body: '海外のハイテク株高を受けて、国内のAI・半導体・セキュリティ株にも買いが波及しています。', importance: 2, tone: 'pos', sectors: ['ai', 'semi', 'cyber'], companies: [], kind: 'world' });
    w.usGrowth += 0.05;
  } },
  { w: (_, w) => 1.5 + (w.china < 4 ? 1 : 0), run: (s, w, r, h) => {
    w.china -= 0.3 + r.next() * 0.3;
    shockSec(s, ['robotics', 'semi'], -0.035, r);
    shockSec(s, ['energy'], -0.02, r);
    s.economy.oil = Math.max(40, s.economy.oil * 0.96);
    moveFx(s, w, -0.008, h);
    pushNews(s, { title: `中国の景気減速が鮮明に、成長率見通しは${w.china.toFixed(1)}%へ`, body: '工作機械やロボット、半導体製造装置の受注減少が懸念され、資源価格も下落しています。安全資産として円が買われています。', importance: 2, tone: 'neg', sectors: ['robotics', 'semi', 'energy'], companies: [], kind: 'world' });
  } },
  { w: (_, w) => 1 + (w.china < 4.5 ? 1.5 : 0), run: (s, w, r) => {
    w.china += 0.4 + r.next() * 0.3;
    shockSec(s, ['robotics', 'semi', 'energy'], 0.03, r);
    s.economy.oil = Math.min(220, s.economy.oil * 1.03);
    pushNews(s, { title: '中国政府が大型の景気刺激策を発表', body: 'インフラ投資と消費支援の拡大で、設備・資源関連の需要回復が期待されています。', importance: 2, tone: 'pos', sectors: ['robotics', 'semi', 'energy'], companies: [], kind: 'world' });
  } },
  { w: (_, w) => 1 + w.tension * 3, run: (s, w, r, h) => {
    w.tension = Math.min(1, w.tension + 0.2);
    const oil = 8 + r.next() * 12;
    s.economy.oil = Math.min(220, s.economy.oil * (1 + oil / 100));
    s.economy.inflation += 0.12;
    s.economy.sentiment = Math.max(-1, s.economy.sentiment - 0.15);
    shockMarket(s, -0.02, r);
    shockSec(s, ['energy'], 0.05, r);
    h.onGold(0.025 + r.next() * 0.02);
    moveFx(s, w, -0.01, h);
    pushNews(s, { title: `中東情勢が緊迫、原油価格が${pct(oil, 0)}急騰`, body: '供給不安から資源価格が上昇。リスク回避で株式が売られ、金と円が買われています。', importance: 3, tone: 'neg', sectors: ['energy'], companies: [], kind: 'world' });
  } },
  { w: (_, w) => w.tension * 4, run: (s, w, r, h) => {
    w.tension = Math.max(0, w.tension - 0.3);
    s.economy.oil = Math.max(40, s.economy.oil * 0.94);
    s.economy.sentiment = Math.min(1, s.economy.sentiment + 0.1);
    shockMarket(s, 0.015, r);
    h.onGold(-0.015);
    pushNews(s, { title: '主要国の首脳会談で緊張緩和に合意', body: '地政学リスクの後退で、株式市場に買い戻しが入っています。金は利益確定の売りに押されています。', importance: 2, tone: 'pos', sectors: [], companies: [], kind: 'world' });
  } },
  { w: (_, w) => 1 + w.tension * 1.5, run: (s, w, r) => {
    w.tension = Math.min(1, w.tension + 0.15);
    shockSec(s, ['semi', 'robotics'], -0.045, r);
    shockSec(s, ['ai'], -0.02, r);
    pushNews(s, { title: '米国が先端技術の輸出規制と追加関税を発表', body: '半導体や製造装置の海外向け販売に影響が出るとの見方から、関連銘柄が売られています。', importance: 2, tone: 'neg', sectors: ['semi', 'robotics', 'ai'], companies: [], kind: 'world' });
  } },
  { w: (_, w) => w.tension * 2, run: (s, w, r) => {
    w.tension = Math.max(0, w.tension - 0.2);
    shockSec(s, ['semi', 'robotics'], 0.04, r);
    pushNews(s, { title: '米中が貿易協議で部分合意、関税の一部を撤廃', body: '輸出関連銘柄を中心に買い戻されています。', importance: 2, tone: 'pos', sectors: ['semi', 'robotics'], companies: [], kind: 'world' });
  } },
  { w: () => 1, run: (s, w, r, h) => {
    shockSec(s, ['finance'], -0.04, r);
    shockMarket(s, -0.012, r);
    h.onGold(0.015);
    h.onYield(-0.04);
    moveFx(s, w, -0.012, h);
    pushNews(s, { title: '欧州で金融不安、大手銀行の経営悪化が表面化', body: '世界的に金融株が売られ、安全資産の国債・金・円が買われています。', importance: 2, tone: 'neg', sectors: ['finance'], companies: [], kind: 'world' });
  } },
  { w: () => 0.8, run: (s, w, r, h) => {
    s.economy.sentiment = Math.max(-1, s.economy.sentiment - 0.12);
    shockMarket(s, -0.018, r);
    moveFx(s, w, -0.015, h);
    pushNews(s, { title: '新興国の通貨が急落、資金流出が加速', body: '世界的なリスク回避で円高が進み、輸出関連株が売られています。', importance: 2, tone: 'neg', sectors: [], companies: [], kind: 'world' });
  } },
  { w: () => 0.5, run: (s, w, r, h) => {
    shockSec(s, ['pharma', 'biotech'], 0.06, r);
    shockSec(s, ['food'], 0.02, r);
    shockMarket(s, -0.02, r);
    h.onGold(0.01);
    pushNews(s, { title: '海外で新しい感染症が拡大、WHOが警戒を呼びかけ', body: 'ワクチン・治療薬の需要期待から医薬・バイオ株が買われる一方、市場全体は売られています。', importance: 3, tone: 'neg', sectors: ['pharma', 'biotech', 'food'], companies: [], kind: 'world' });
  } },
  { w: () => 1, run: (s, w, r) => {
    const up = r.next() < 0.5;
    s.economy.oil = Math.max(40, Math.min(220, s.economy.oil * (up ? 1.07 : 0.93)));
    shockSec(s, ['energy'], up ? 0.035 : -0.035, r);
    pushNews(s, { title: up ? '産油国が協調減産で合意、原油相場が上昇' : '産油国の協調減産が崩れ、原油相場が下落', body: up ? '資源価格の上昇でエネルギー株が買われています。' : '資源価格の下落でエネルギー株が売られています。', importance: 2, tone: 'neu', sectors: ['energy'], companies: [], kind: 'world' });
  } },
  { w: () => 1.5, run: (s, w, r) => {
    const buy = r.next() < 0.6;
    shockMarket(s, buy ? 0.015 : -0.015, r);
    pushNews(s, { title: buy ? '海外の大手年金基金が日本株の買い増しを表明' : '海外投資家が日本株を大幅に売り越し', body: buy ? '割安感と企業統治の改善が評価されています。' : '世界的なポートフォリオの見直しが背景とみられます。', importance: 1, tone: buy ? 'pos' : 'neg', sectors: [], companies: [], kind: 'world' });
  } },
  { w: () => 0.8, run: (s, w, r) => {
    shockSec(s, ['space'], 0.05, r);
    pushNews(s, { title: '国際月面探査計画に日本企業の参加が決定', body: '宇宙関連の受注拡大が期待されています。', importance: 2, tone: 'pos', sectors: ['space'], companies: [], kind: 'world' });
  } },
  { w: () => 0.8, run: (s, w, r) => {
    shockSec(s, ['cyber'], 0.04, r);
    shockSec(s, ['finance'], -0.015, r);
    pushNews(s, { title: '海外の金融機関に大規模サイバー攻撃', body: '世界的にセキュリティ投資が増えるとの見方から、サイバーセキュリティ株が買われています。', importance: 2, tone: 'neu', sectors: ['cyber', 'finance'], companies: [], kind: 'world' });
  } },
  { w: (_, w) => (w.fx > 158 ? 6 : 0), run: (s, w, r, h) => {
    const d = -(0.03 + r.next() * 0.02);
    moveFx(s, w, d, h);
    pushNews(s, { title: `政府・日銀が円買い介入、ドル円は${w.fx.toFixed(1)}円まで急落`, body: '急速な円安に歯止めをかけるため為替介入を実施しました。輸出関連株が売られています。', importance: 3, tone: 'neu', sectors: ['semi', 'robotics'], companies: [], kind: 'world' });
  } },
];

/** 日次：為替・米国指標・国際ニュース */
export function stepWorld(s: GameState, r: Rng, day: number, h: WorldHooks) {
  const w = worldState(s);
  const e = s.economy;
  w.fxPrevClose = w.fx;
  // 為替：日米金利差と平均回帰、ランダムな揺れ
  const carry = (w.usRate - e.rate - 2.2) * 0.00025;
  const revert = -0.0015 * Math.log(w.fx / 145);
  moveFx(s, w, carry + revert + gauss(r) * 0.0055, h);
  w.usInflation += (2.5 - w.usInflation) * 0.01 + gauss(r) * 0.02;
  w.usGrowth += (2.0 - w.usGrowth) * 0.01 + gauss(r) * 0.02;
  w.china += (4.5 - w.china) * 0.01 + gauss(r) * 0.02;
  w.tension = Math.max(0, Math.min(1, w.tension * 0.995 + gauss(r) * 0.01));

  // 米国雇用統計（20日ごと）
  if (day === w.nfp.day - 3) {
    w.nfp.forecast = Math.round(12 + w.usGrowth * 5 + gauss(r) * 3);
    pushNews(s, { title: `【市場予想】3日後の米国雇用統計、雇用者数は+${w.nfp.forecast}万人の見込み`, body: '予想とのずれが大きいと、為替と株価が大きく動きます。', importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'world' });
  }
  if (day >= w.nfp.day) {
    const fc = w.nfp.forecast ?? 20;
    const act = Math.round(fc + gauss(r) * 7 + (w.usGrowth - 2) * 4);
    const surprise = (act - fc) / 10;
    w.usGrowth += surprise * 0.1;
    moveFx(s, w, surprise * 0.006, h);
    shockMarket(s, surprise * 0.006, r);
    h.onYield(surprise * 0.02);
    pushNews(s, {
      title: `米国雇用統計：雇用者数 +${act}万人（予想 +${fc}万人）${Math.abs(act - fc) < 3 ? 'ほぼ予想通り' : act > fc ? '予想を上回る' : '予想を下回る'}`,
      body: act > fc ? '米国景気の強さが確認され、ドル高・円安が進んでいます。輸出関連株に追い風です。' : act < fc ? '米国の景気減速懸念からドル安・円高が進んでいます。' : '市場の反応は限定的です。',
      importance: Math.abs(act - fc) >= 6 ? 2 : 1, tone: act > fc + 2 ? 'pos' : act < fc - 2 ? 'neg' : 'neu', sectors: [], companies: [], kind: 'world',
    });
    w.nfp = { day: day + 20, forecast: null };
  }

  // FOMC（米国の金融政策会合・40日ごと）
  const want = Math.max(0.25, 2 + (w.usInflation - 2) * 1.5 + (w.usGrowth - 2) * 0.5);
  if (day === w.fomc.day - 5) {
    w.fomc.forecast = Math.abs(want - w.usRate) < 0.2 ? 0 : want > w.usRate ? 0.25 : -0.25;
    pushNews(s, { title: `【市場予想】5日後のFOMC、${w.fomc.forecast === 0 ? '金利据え置き' : w.fomc.forecast > 0 ? '0.25%の利上げ' : '0.25%の利下げ'}を予想`, body: `米国の政策金利は現在${w.usRate.toFixed(2)}%。`, importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'world' });
  }
  if (day >= w.fomc.day) {
    const fc = w.fomc.forecast ?? 0;
    let ch = Math.abs(want - w.usRate) < 0.2 ? 0 : want > w.usRate ? 0.25 : -0.25;
    if (r.next() < 0.15) ch = ch === 0 ? (r.next() < 0.5 ? 0.25 : -0.25) : 0; // 予想外の決定
    w.usRate = Math.max(0, Math.round((w.usRate + ch) * 100) / 100);
    const surprise = ch - fc;
    moveFx(s, w, ch * 0.02 + surprise * 0.03, h);
    shockMarket(s, -surprise * 0.06 - ch * 0.02, r);
    shockSec(s, ['ai', 'startup', 'biotech', 'space'], -surprise * 0.05, r);
    h.onYield(ch * 0.25 + surprise * 0.2);
    h.onGold(-ch * 0.03);
    pushNews(s, {
      title: `FOMC：米国が${ch === 0 ? '政策金利を据え置き' : ch > 0 ? '0.25%の利上げ' : '0.25%の利下げ'}（${w.usRate.toFixed(2)}%）${surprise !== 0 ? '・市場予想と異なる決定' : ''}`,
      body: ch > 0 ? '日米金利差の拡大でドル高・円安が進んでいます。高成長株には逆風です。' : ch < 0 ? 'ドル安・円高が進み、世界的に株式が買われています。' : '声明内容を見極めたいとの姿勢が強まっています。',
      importance: surprise !== 0 ? 3 : 2, tone: surprise > 0 ? 'neg' : surprise < 0 ? 'pos' : 'neu', sectors: [], companies: [], kind: 'world',
    });
    w.fomc = { day: day + 40, forecast: null };
  }

  // ランダムな国際ニュース（1日あたり約35%）
  if (r.next() < 0.35) {
    const weights = EVENTS.map((ev) => Math.max(0, ev.w(s, w)));
    let x = r.next() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < EVENTS.length; i++) { x -= weights[i]; if (x < 0) { EVENTS[i].run(s, w, r, h); break; } }
  }

  // 大きな為替変動は記事に
  const fxCh = w.fx / w.fxPrevClose - 1;
  if (Math.abs(fxCh) > 0.012) {
    const weak = fxCh > 0;
    const sec = (Object.entries(FX_SENS) as [SectorId, number][]).sort((a, b) => (weak ? b[1] - a[1] : a[1] - b[1]))[0][0];
    pushNews(s, { title: `${weak ? '円安' : '円高'}が進行、ドル円は${w.fx.toFixed(2)}円（${pct(fxCh * 100, 2)}）`, body: weak ? `輸出企業の採算改善期待から${SECTOR_MAP[sec].name}株が買われ、輸入コストが増える食品・エネルギー株は売られています。` : '輸出関連株が売られ、内需・輸入関連株が買われています。', importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'world' });
  }
  w.history.push({ t: day, fx: w.fx });
  if (w.history.length > 480) w.history.splice(0, w.history.length - 480);
  void pick;
}
