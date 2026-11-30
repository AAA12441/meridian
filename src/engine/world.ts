// 為替（アルム円）と海外金利の表示用データ。中身は世界経済エンジン（src/engine/wx）が動かす
import { SECTOR_MAP } from './data';
import { pushNews } from './news';
import { gauss, pick, type Rng } from './rng';
import type { GameState, SectorId } from './types';
import { wxOf } from './wx/registry';

export interface WorldState {
  fx: number;            // アルム円（円／アルム）
  fxPrevClose: number;
  usRate: number;        // アルメリアの政策金利（%）
  usInflation: number;
  usGrowth: number;
  china: number;         // 華龍の成長率（%）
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

/** 円安（アルム円の上昇）で株価が上がりやすい度合い。輸出型はプラス、輸入・内需型はマイナス */
export const FX_SENS: Record<SectorId, number> = {
  semi: 0.55, robotics: 0.6, pharma: 0.3, ai: 0.15, space: 0.2, cyber: 0.05, biotech: 0.05,
  finance: 0.15, realestate: -0.05, food: -0.3, energy: -0.35, infra: -0.2, startup: 0,
  auto: 0.6, industrial: 0.35, consumer: -0.25, materials: 0.1, logistics: 0.1, telecom: -0.05,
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
  for (const c of s.companies) if (c.status !== 'delisted' && (!c.cty || c.cty === 'mizuho')) c.pendingShock += logRet * (FX_SENS[c.sector] ?? 0);
  h.onFx(logRet);
}

/**
 * 日次：世界経済エンジン（src/engine/wx）の結果を、既存の為替（アルム円）・海外金利の表示用データへ写し、
 * 為替の変化を国内企業（輸出型・内需型）と金価格へ一度だけ反映する。
 * 以前はここで独自の乱数と国際ニュースを動かしていたが、世界経済エンジンに一本化した（二重計算の防止）。
 */
export function stepWorld(s: GameState, r: Rng, day: number, h: WorldHooks) {
  const w = worldState(s);
  const wx = wxOf(s);
  w.fxPrevClose = w.fx;
  if (!wx?.ready) return;
  const A = wx.country('armelia'), H = wx.country('huaron');
  const lr = Math.log(A.fx / w.fx);
  if (Number.isFinite(lr) && lr) moveFx(s, w, lr, h);
  w.fx = A.fx;
  w.usRate = A.rate; w.usInflation = A.infl; w.usGrowth = A.growth; w.china = H.growth; w.tension = wx.w.tension;
  // 大きな為替変動は記事に
  const fxCh = w.fx / w.fxPrevClose - 1;
  if (Math.abs(fxCh) > 0.012) {
    const weak = fxCh > 0;
    const sec = (Object.entries(FX_SENS) as [SectorId, number][]).sort((a, b) => (weak ? b[1] - a[1] : a[1] - b[1]))[0][0];
    pushNews(s, { title: `${weak ? '円安' : '円高'}が進行、アルム円は${w.fx.toFixed(2)}円（${pct(fxCh * 100, 2)}）`, body: weak ? `輸出企業の採算改善期待から${SECTOR_MAP[sec].name}株が買われ、輸入コストが増える食品・エネルギー株は売られています。` : '輸出関連株が売られ、内需・輸入関連株が買われています。', importance: 2, tone: 'neu', sectors: [], companies: [], kind: 'world', cat: 'fx', countries: ['armelia', 'mizuho'] });
  }
  w.history.push({ t: day, fx: w.fx });
  if (w.history.length > 480) w.history.splice(0, w.history.length - 480);
  void r; void pick; void gauss; void shockSec; void shockMarket;
}
