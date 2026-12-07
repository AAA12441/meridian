import { convOn } from './features';
import { CYCLES, DAYS_PER_QUARTER, DIFFICULTY, SECTOR_MAP, SECTORS } from './data';
import { wxOf } from './wx/registry';
import { archive, flowOf } from './wx/flow/engine';
import { LIVE_NEWS, toArch } from './newsMeta';
import { eps } from './market';
import { EARN, earningsReaction, earningsSpread } from './pricemodel';
import { gauss, pick, weighted, type Rng } from './rng';
import type { Company, CycleState, GameState, NewsItem, SectorId } from './types';

export const MAX_NEWS = LIVE_NEWS;

/** ニュースが増えすぎたら、古いものは見出しだけの「過去ニュース」に移す（メモリとセーブ容量を抑える） */
export function trimNews(s: GameState) {
  if (s.news.length <= LIVE_NEWS) return;
  const f = s.wx ? flowOf(s.wx) : undefined;
  const over = s.news.splice(LIVE_NEWS - 40);
  if (f) for (let i = over.length - 1; i >= 0; i--) archive(f, toArch(over[i]));
}

/** v20.2：コンビニ経営の終了後は、コンビニ業界だけの話題（各社の売上・出店・新商品など）をニュースに出さない。経済への効果はそのまま */
const CONV_ONLY_NEWS = /コンビニ各社|コンビニ既存店|のコンビニで売上|コンビニでの利用/;
/** v22：ほかの仕組みの通し番号（s.nextId）を進めないニュース（カジノの世界の話題。番号は負の数で重ならない）。
 *  s.nextId は企業・注文などと共有しているため、飾りのニュースで進めると、ほかの処理の道筋が変わってしまう */
export function pushSideNews(s: GameState, n: Omit<NewsItem, 'id' | 'tick' | 'day'>, seq: () => number): NewsItem {
  const item: NewsItem = { ...n, id: -seq(), tick: s.tick, day: Math.floor(s.tick / 8) };
  s.news.unshift(item);
  trimNews(s);
  return item;
}
export function pushNews(s: GameState, n: Omit<NewsItem, 'id' | 'tick' | 'day'>): NewsItem {
  const item: NewsItem = { ...n, id: s.nextId++, tick: s.tick, day: Math.floor(s.tick / 8) };
  if (!convOn() && CONV_ONLY_NEWS.test(n.title)) return item;
  s.news.unshift(item);
  trimNews(s);
  return item;
}

const fmtPct = (x: number, d = 1) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}%`;

function shockSector(s: GameState, sector: SectorId, amount: number, rng: Rng, spread = 0.35) {
  for (const c of s.companies) {
    if (c.sector !== sector || c.status === 'delisted') continue;
    c.pendingShock += amount * (1 + gauss(rng) * spread) * (0.7 + c.risk * 0.1);
  }
}

function shockAll(s: GameState, amount: number, rng: Rng) {
  for (const c of s.companies) {
    if (c.status === 'delisted') continue;
    c.pendingShock += amount * c.beta * (1 + gauss(rng) * 0.25);
  }
}

const listed = (s: GameState, sector?: SectorId) =>
  s.companies.filter((c) => c.status === 'listed' && (!sector || c.sector === sector));

interface Template {
  w: number;
  when?: (s: GameState) => boolean;
  run: (s: GameState, r: Rng) => void;
}

/** ランダム発生ニュース。重みは景気状態で変わる。 */
const TEMPLATES: Template[] = [
  { w: 3, run: (s, r) => {
    const sec = pick(r, ['ai', 'semi', 'robotics'] as SectorId[]);
    const map: Record<string, string> = { ai: 'AI需要が急拡大、データセンター投資が過去最高に', semi: '半導体の受注が急増、主要工場はフル稼働', robotics: '人手不足を背景に工場自動化の発注が相次ぐ' };
    shockSector(s, sec, 0.045, r);
    if (sec === 'ai') shockSector(s, 'semi', 0.02, r);
    pushNews(s, { title: map[sec], body: `${SECTOR_MAP[sec].name}セクターに買いが集まっています。`, importance: 2, tone: 'pos', sectors: [sec], companies: [], kind: 'sector', eff: { sec: sec === 'ai' ? { ai: 0.045, semi: 0.02 } : { [sec]: 0.045 } } });
  } },
  { w: 2, run: (s, r) => {
    shockSector(s, 'semi', -0.05, r);
    shockSector(s, 'robotics', -0.02, r);
    pushNews(s, { title: '半導体の供給不足が深刻化、自動車・ロボットの生産に遅れ', body: '素材の調達難で装置の納期が延び、関連銘柄が売られています。', importance: 2, tone: 'neg', sectors: ['semi', 'robotics'], companies: [], kind: 'sector', eff: { sec: { semi: -0.05, robotics: -0.02 } } });
  } },
  { w: 2, run: (s, r) => {
    const up = r.next() < 0.55;
    const d = (up ? 1 : -1) * (8 + r.next() * 14);
    s.economy.oil = Math.max(40, Math.min(220, s.economy.oil * (1 + d / 100)));
    s.economy.inflation += up ? 0.15 : -0.1;
    shockSector(s, 'energy', (up ? 1 : -1) * 0.05, r);
    shockSector(s, 'food', (up ? -1 : 1) * 0.012, r);
    pushNews(s, { title: up ? `原油価格が急騰、前週比${fmtPct(d, 0)}` : `原油価格が急落、前週比${fmtPct(d, 0)}`,
      body: up ? '産油国の減産観測で資源価格が上昇。エネルギー株に資金が流入しています。' : '在庫の積み上がりで資源価格が下落しています。',
      importance: 2, tone: up ? 'neu' : 'neu', sectors: ['energy', 'food'], companies: [], kind: 'macro', eff: { sec: { energy: (up ? 1 : -1) * 0.05, food: (up ? -1 : 1) * 0.012 } } });
  } },
  { w: 2, run: (s, r) => {
    const c = pick(r, listed(s, 'pharma').concat(listed(s, 'biotech')));
    if (!c) return;
    const ok = r.next() < 0.5;
    const mag = c.sector === 'biotech' ? 0.22 + r.next() * 0.2 : 0.08 + r.next() * 0.08;
    const coEff = ok ? mag : -mag * 1.1;
    c.pendingShock += coEff;
    if (ok) c.growth += 0.03; else c.growth -= 0.02;
    pushNews(s, { title: ok ? `${c.name}、新薬の臨床試験で良好な結果` : `${c.name}、新薬の臨床試験が主要評価項目を達成できず`,
      body: ok ? '承認申請に向けた準備に入ると発表しました。' : '開発計画の見直しを発表。株価への影響が懸念されます。',
      importance: c.sector === 'biotech' ? 3 : 2, tone: ok ? 'pos' : 'neg', sectors: [c.sector], companies: [c.id], kind: 'company', eff: { co: coEff } });
  } },
  { w: 2, run: (s, r) => {
    const target = pick(r, listed(s));
    shockSector(s, 'cyber', 0.05, r);
    let hit = 0;
    if (target && target.sector !== 'cyber') { hit = 0.06 + r.next() * 0.05; target.pendingShock -= hit; }
    pushNews(s, { title: target ? `大規模サイバー攻撃、${target.name}のシステムが停止` : '大規模サイバー攻撃が発生',
      body: 'セキュリティ投資の需要拡大が意識され、サイバーセキュリティ銘柄が買われています。',
      importance: 2, tone: 'neu', sectors: ['cyber'], companies: target ? [target.id] : [], kind: 'sector', eff: { sec: { cyber: 0.05 }, co: hit ? -hit : undefined } });
  } },
  { w: 2, run: (s, r) => {
    const c = pick(r, listed(s, 'space'));
    if (!c) return;
    const ok = r.next() < 0.6;
    const coEff = ok ? 0.12 + r.next() * 0.1 : -(0.16 + r.next() * 0.12);
    c.pendingShock += coEff;
    shockSector(s, 'space', ok ? 0.02 : -0.025, r);
    pushNews(s, { title: ok ? `${c.name}のロケット打ち上げに成功` : `${c.name}のロケット、打ち上げ直後に失敗`,
      body: ok ? '衛星は予定軌道に投入されました。追加受注への期待が高まっています。' : '原因の調査に数か月かかる見通しで、次回の打ち上げは延期されます。',
      importance: 2, tone: ok ? 'pos' : 'neg', sectors: ['space'], companies: [c.id], kind: 'company', eff: { co: coEff, sec: { space: ok ? 0.02 : -0.025 } } });
  } },
  { w: 4, run: (s, r) => {
    const c = pick(r, listed(s));
    if (!c) return;
    const amt = Math.round((0.5 + r.next() * 4) * 100);
    const coEff = 0.05 + r.next() * 0.06 * (c.risk / 3);
    c.pendingShock += coEff;
    c.revenue *= 1.015;
    pushNews(s, { title: `${c.name}、${amt}億円規模の大型契約を獲得`, body: '中期的な業績の押し上げ要因になると見られています。', importance: 1, tone: 'pos', sectors: [c.sector], companies: [c.id], kind: 'company', eff: { co: coEff } });
  } },
  { w: 2, run: (s, r) => {
    const c = pick(r, listed(s));
    if (!c) return;
    const coEff = -(0.06 + r.next() * 0.06 * (c.risk / 3));
    c.pendingShock += coEff;
    c.health = Math.max(1, c.health - (r.next() < 0.3 ? 1 : 0));
    pushNews(s, { title: pick(r, [`${c.name}で品質データ改ざんが発覚`, `${c.name}、主力製品の大規模リコールを発表`, `${c.name}の経営陣が相次いで辞任`]),
      body: '信頼回復には時間がかかるとの見方が広がっています。', importance: 2, tone: 'neg', sectors: [c.sector], companies: [c.id], kind: 'company', eff: { co: coEff } });
  } },
  { w: 2, run: (s, r) => {
    const c = pick(r, listed(s, 'robotics').concat(listed(s, 'ai'), listed(s, 'cyber')));
    if (!c) return;
    const coEff = 0.08 + r.next() * 0.1;
    c.pendingShock += coEff;
    c.growth += 0.02;
    pushNews(s, { title: `${c.name}、次世代製品を発表。予約が殺到`, body: '新技術の実用化で市場シェア拡大が期待されています。', importance: 2, tone: 'pos', sectors: [c.sector], companies: [c.id], kind: 'company', eff: { co: coEff } });
  } },
  { w: 1.5, when: (s) => s.economy.state === 'boom' || s.economy.state === 'expansion' || s.economy.state === 'bubble', run: (s, r) => {
    shockAll(s, 0.02, r);
    s.economy.sentiment = Math.min(1, s.economy.sentiment + 0.1);
    pushNews(s, { title: '世界的な好景気が続く、主要国の株価指数が最高値', body: '企業業績の拡大を背景に投資家心理が改善しています。', importance: 2, tone: 'pos', sectors: [], companies: [], kind: 'macro', eff: { mkt: 0.02 } });
  } },
  { w: 1.5, when: (s) => s.economy.inflation > 2.8, run: (s, r) => {
    s.economy.inflation += 0.3;
    shockAll(s, -0.012, r);
    shockSector(s, 'realestate', -0.02, r);
    pushNews(s, { title: 'インフレが加速、物価上昇率は想定を上回る', body: '追加利上げへの警戒感が強まり、金利に敏感な銘柄が売られています。', importance: 2, tone: 'neg', sectors: ['realestate'], companies: [], kind: 'macro', eff: { mkt: -0.012, sec: { realestate: -0.02 } } });
  } },
  { w: 1, run: (s, r) => {
    const sec = pick(r, SECTORS).id;
    const up = r.next() < 0.5;
    shockSector(s, sec, up ? 0.025 : -0.025, r);
    pushNews(s, { title: up ? `大手運用会社が${SECTOR_MAP[sec].name}セクターの投資判断を引き上げ` : `大手運用会社が${SECTOR_MAP[sec].name}セクターの投資判断を引き下げ`,
      body: up ? '業績予想の上方修正が理由です。' : 'バリュエーションの割高感が理由です。', importance: 1, tone: up ? 'pos' : 'neg', sectors: [sec], companies: [], kind: 'sector', eff: { sec: { [sec]: up ? 0.025 : -0.025 } } });
  } },
];

export function randomNews(s: GameState, r: Rng) {
  const dif = DIFFICULTY[s.difficulty];
  const rate = 0.55 * dif.newsMult;
  if (r.next() > rate) return;
  const pool = TEMPLATES.filter((t) => !t.when || t.when(s)).map((t) => ({ w: t.w, v: t }));
  weighted(r, pool).run(s, r);
}

/** 景気循環の遷移と金利・インフレの推移（日次） */
export function stepEconomy(s: GameState, r: Rng) {
  const e = s.economy;
  const def = CYCLES[e.state];
  const dif = DIFFICULTY[s.difficulty];
  e.stateDays++;
  e.sentiment += (def.sentiment - e.sentiment) * 0.05 + gauss(r) * 0.03;
  e.sentiment = Math.max(-1, Math.min(1, e.sentiment));
  e.gdp += (def.gdp - e.gdp) * 0.04 + gauss(r) * 0.03;
  // 原油は世界経済エンジンの資源市場が決める（エンジンがない旧データのみここで動かす）
  if (!s.wx) e.oil = Math.max(40, Math.min(220, e.oil * Math.exp((100 - e.oil) * 0.0006 + gauss(r) * 0.012)));
  e.inflation += ((e.gdp - 2) * 0.12 + (e.oil - 100) * 0.008 + 2 - e.inflation) * 0.01 + gauss(r) * 0.015 - (e.rate - 2) * 0.002;
  e.inflation = Math.max(-1.5, Math.min(9, e.inflation));

  if (e.stateDays >= def.minDays) {
    const p = 1 / 30;
    if (r.next() < p) {
      let opts = def.next.map((n) => ({ w: n.s === 'crisis' ? n.w * dif.crisisMult : n.w, v: n.s }));
      const next: CycleState = weighted(r, opts);
      changeCycle(s, next, r);
    }
  }
}

const CYCLE_HEADLINE: Record<CycleState, [string, string]> = {
  expansion: ['景気は拡大局面に入ったと政府が判断', '雇用と設備投資の改善が続いています。'],
  boom: ['好景気が鮮明に、企業の設備投資が過去最高', '景気敏感株を中心に上昇が見込まれます。'],
  bubble: ['株式市場に過熱感、投資バブルの様相', '成長株と新興企業に資金が集中。急落リスクにも注意が必要です。'],
  bust: ['バブル崩壊、成長株が軒並み急落', '投げ売りが広がっています。ディフェンシブ株に資金が避難しています。'],
  slowdown: ['景気に減速感、景気後退入りの可能性', '景気敏感株の業績見通しが下方修正されています。'],
  recession: ['不況入りを正式に認定', '消費と生産が落ち込み、生活必需品やインフラ株が相対的に強い展開です。'],
  crisis: ['金融危機が発生、大手金融機関の経営不安が拡大', '信用収縮で市場全体が急落。金融・不動産の下げが目立ちます。'],
  recovery: ['景気は底入れ、回復局面へ', '割安になった景気敏感株を買い戻す動きが出ています。'],
};

export function changeCycle(s: GameState, next: CycleState, r: Rng) {
  const e = s.economy;
  e.state = next;
  e.stateDays = 0;
  const [title, body] = CYCLE_HEADLINE[next];
  const tone = CYCLES[next].tone;
  if (next === 'bust') shockAll(s, -0.07, r);
  if (next === 'crisis') { shockAll(s, -0.06, r); shockSector(s, 'finance', -0.08, r); }
  if (next === 'recovery') shockAll(s, 0.02, r);
  pushNews(s, { title, body, importance: 3, tone, sectors: [], companies: [], kind: 'macro', eff: next === 'bust' || next === 'crisis' || next === 'recovery' ? { mkt: next === 'bust' ? -0.07 : next === 'crisis' ? -0.06 : 0.02, sec: next === 'crisis' ? { finance: -0.08 } : undefined } : tone === 'neu' ? undefined : { drift: tone === 'pos' ? 1 : -1 } });
}

/** 経済指標と金融政策会合のスケジュール管理（予想→結果） */
export function stepScheduled(s: GameState, r: Rng, day: number) {
  const e = s.economy;
  // 予定を補充
  const has = (k: string) => e.scheduled.some((x) => x.kind === k);
  if (!has('cpi')) e.scheduled.push({ kind: 'cpi', day: day + 20, forecast: 0, announced: false });
  if (!has('rate')) e.scheduled.push({ kind: 'rate', day: day + 40, forecast: 0, announced: false });
  if (!has('gdp')) e.scheduled.push({ kind: 'gdp', day: day + 60, forecast: 0, announced: false });

  for (const ev of [...e.scheduled]) {
    if (!ev.announced && day >= ev.day - 4) {
      ev.announced = true;
      if (ev.kind === 'cpi') {
        ev.forecast = Math.round((e.inflation + gauss(r) * 0.15) * 10) / 10;
        pushNews(s, { title: `【市場予想】${ev.day - day}日後の消費者物価指数は前年比${ev.forecast.toFixed(1)}%の見込み`, body: '予想を上回れば利上げ観測が強まり、下回れば金利低下が意識されます。', importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'forecast' });
      } else if (ev.kind === 'rate') {
        const want = targetRate(s);
        const diff = want - e.rate;
        ev.forecast = Math.abs(diff) < 0.25 ? 0 : diff > 0 ? 0.25 : -0.25;
        if (r.next() < 0.25) ev.forecast = 0;
        const txt = ev.forecast === 0 ? '据え置き' : ev.forecast > 0 ? '0.25%の利上げ' : '0.25%の利下げ';
        pushNews(s, { title: `【市場予想】${ev.day - day}日後の金融政策会合、${txt}を予想`, body: `現在の政策金利は${e.rate.toFixed(2)}%。`, importance: 2, tone: 'neu', sectors: ['finance', 'realestate'], companies: [], kind: 'forecast' });
      } else {
        ev.forecast = Math.round((e.gdp + gauss(r) * 0.3) * 10) / 10;
        pushNews(s, { title: `【市場予想】${ev.day - day}日後の四半期GDPは年率${ev.forecast.toFixed(1)}%成長の見込み`, body: '景気動向を占う重要指標です。', importance: 1, tone: 'neu', sectors: [], companies: [], kind: 'forecast' });
      }
    }
    if (day >= ev.day) {
      e.scheduled = e.scheduled.filter((x) => x !== ev);
      if (ev.kind === 'cpi') {
        const actual = Math.round(e.inflation * 10) / 10;
        const surprise = actual - ev.forecast;
        shockAll(s, -surprise * 0.04, r);
        shockSector(s, 'realestate', -surprise * 0.04, r);
        pushNews(s, { title: `消費者物価指数は前年比${actual.toFixed(1)}%（予想${ev.forecast.toFixed(1)}%）`,
          body: Math.abs(surprise) < 0.05 ? 'ほぼ予想通りの結果でした。' : surprise > 0 ? '予想を上回り、金利上昇への警戒感が出ています。' : '予想を下回り、利下げ期待が高まっています。',
          importance: Math.abs(surprise) > 0.2 ? 2 : 1, tone: surprise > 0.05 ? 'neg' : surprise < -0.05 ? 'pos' : 'neu', sectors: [], companies: [], kind: 'indicator',
          eff: { mkt: -surprise * 0.04, sec: { realestate: -surprise * 0.04 } } });
      } else if (ev.kind === 'rate') {
        const want = targetRate(s);
        let change = Math.abs(want - e.rate) < 0.2 ? 0 : want > e.rate ? 0.25 : -0.25;
        if (e.state === 'crisis' && e.rate > 0.25) change = -0.5;
        if (r.next() < 0.15) change = ev.forecast; // 市場予想通りに落ち着くことも多い
        e.rate = Math.max(0, Math.round((e.rate + change) * 100) / 100);
        const surprise = change - ev.forecast;
        shockAll(s, -surprise * 0.12 - change * 0.03, r);
        shockSector(s, 'finance', change * 0.06, r);
        shockSector(s, 'realestate', -change * 0.1, r);
        const txt = change === 0 ? '政策金利を据え置き' : change > 0 ? `${Math.abs(change).toFixed(2)}%の利上げを決定` : `${Math.abs(change).toFixed(2)}%の利下げを発表`;
        pushNews(s, { title: `中央銀行が${txt}（政策金利${e.rate.toFixed(2)}%）`,
          body: surprise === 0 ? '市場予想通りの決定でした。' : surprise > 0 ? '予想外のタカ派的な決定に市場は動揺しています。' : '予想外の緩和に市場は好感しています。',
          importance: change !== 0 || surprise !== 0 ? 3 : 2, tone: change < 0 ? 'pos' : change > 0 ? 'neg' : 'neu', sectors: ['finance', 'realestate'], companies: [], kind: 'indicator',
          eff: { mkt: -surprise * 0.12 - change * 0.03, sec: { finance: change * 0.06, realestate: -change * 0.1 } } });
      } else {
        const actual = Math.round(e.gdp * 10) / 10;
        const surprise = actual - ev.forecast;
        shockAll(s, surprise * 0.025, r);
        pushNews(s, { title: `四半期GDPは年率${actual.toFixed(1)}%（予想${ev.forecast.toFixed(1)}%）`,
          body: Math.abs(surprise) < 0.1 ? 'おおむね予想通りでした。' : surprise > 0 ? '予想を上回る成長で景気の強さが確認されました。' : '予想を下回り、景気の先行きに不安が出ています。',
          importance: Math.abs(surprise) > 0.3 ? 2 : 1, tone: surprise > 0.1 ? 'pos' : surprise < -0.1 ? 'neg' : 'neu', sectors: [], companies: [], kind: 'indicator',
          eff: { mkt: surprise * 0.025 } });
      }
    }
  }
}

function targetRate(s: GameState): number {
  const e = s.economy;
  // テイラールール風
  return Math.max(0, 1.5 + 1.4 * (e.inflation - 2) + 0.5 * (e.gdp - 2));
}

/** 決算：5日前に市場予想、当日に実績を発表 */
export function stepEarnings(s: GameState, r: Rng, day: number) {
  for (const c of s.companies) {
    if (c.status !== 'listed') continue;
    if (c.consensusEps === undefined && day >= c.earningsDay - 5) {
      // v19：アナリストの予想は控えめに出る（現実でも予想を上回る企業が約75%）
      const est = (eps(c) / 4) * (1 - EARN.lowball * earningsSpread(c.risk) + gauss(r) * 0.03);
      c.consensusEps = est;
      if (c.risk >= 4 || r.next() < 0.35) {
        pushNews(s, { title: `【決算予想】${c.name}の四半期EPS予想は${fmtEps(est)}`, body: `${c.earningsDay - day}日後に決算発表予定。前回実績は${fmtEps(c.lastEps)}。`, importance: 1, tone: 'neu', sectors: [c.sector], companies: [c.id], kind: 'forecast' });
      }
    }
    if (day >= c.earningsDay && c.consensusEps !== undefined) {
      const est = c.consensusEps;
      const base = eps(c) / 4;
      const noise = gauss(r) * earningsSpread(c.risk) + (s.economy.gdp - 2) * 0.01;
      const actual = base * (1 + noise);
      const denom = Math.max(Math.abs(est), Math.abs(base) * 0.5, 0.5);
      const surprise = Math.max(-1, Math.min(1, (actual - est) / denom));
      // v19：株価の反応は「市場予想との差」から、織り込み・企業ごとの差（リスク）・ばらつきを入れて決める
      const cl = c.candles, prev20 = cl.length > 21 ? cl[cl.length - 21].c : c.price;
      const react = earningsReaction(surprise, c.risk, c.price / prev20 - 1, gauss(r));
      // 悪材料は行き過ぎてから一部戻る（下げの25%は需給の一時的な行き過ぎとして数日で戻る）
      if (react < 0) { c.pendingShock += react * 1.25; c.flow += react * 0.25; } else c.pendingShock += react;
      c.margin += surprise * 0.01;
      c.lastEps = actual;
      c.consensusEps = undefined;
      c.earningsDay += DAYS_PER_QUARTER;
      const beat = surprise > 0.02, miss = surprise < -0.02;
      pushNews(s, {
        title: `${c.name}決算：EPS ${fmtEps(actual)}（予想${fmtEps(est)}）${beat ? '予想を上回る' : miss ? '予想を下回る' : 'ほぼ予想通り'}`,
        body: `売上高は年換算${(c.revenue / 1e8).toFixed(0)}億円、営業利益率は${(c.margin * 100).toFixed(1)}%。`,
        importance: Math.abs(surprise) > 0.15 ? 2 : 1, tone: beat ? 'pos' : miss ? 'neg' : 'neu', sectors: [c.sector], companies: [c.id], kind: 'earnings', eff: { co: react } });
    }
  }
}

const fmtEps = (x: number) => `${x.toFixed(x >= 100 || x <= -100 ? 0 : 1)}円`;

/** 財務悪化と倒産判定 */
export function stepDistress(s: GameState, r: Rng, day: number, onDelist: (c: Company) => void) {
  const e = s.economy;
  const badHome = e.state === 'crisis' || e.state === 'bust' || e.state === 'recession' ? 3 : 1;
  const wx = wxOf(s);
  for (const c of s.companies) {
    // 海外企業は所属国の景気で判定
    const ph = c.cty && c.cty !== 'mizuho' && wx?.ready ? wx.country(c.cty).phase : null;
    const bad = ph ? (ph === 'crisis' || ph === 'depression' || ph === 'recession' ? 3 : 1) : badHome;
    if (c.status === 'delisted') continue;
    // プレイヤーの会社の経営破綻は会社のシミュレーションが判定する
    if (c.pf) continue;
    if (c.status === 'distressed') {
      if (c.delistDay !== undefined && day >= c.delistDay) onDelist(c);
      continue;
    }
    if (c.action) continue;
    if (c.health > 2 && c.sector !== 'startup') continue;
    // 赤字が続くと健全性が落ちる
    if (c.margin < -0.3 && r.next() < 0.004) c.health = Math.max(1, c.health - 1);
    if (c.margin > 0.05 && r.next() < 0.004) c.health = Math.min(4, c.health + 1);
    const p = c.health <= 1 ? 0.0012 * bad : c.health === 2 ? 0.00025 * bad : 0;
    if (r.next() < p) {
      c.status = 'distressed';
      c.delistDay = day + 5;
      c.action = { kind: 'bankrupt', announceDay: day, endDay: day + 5 };
      c.pendingShock -= 1.6;
      pushNews(s, { title: `${c.name}が経営破綻、5日後に上場廃止へ`, body: '資金繰りが行き詰まりました。上場廃止時点の保有株は無価値になります。', importance: 3, tone: 'neg', sectors: [c.sector], companies: [c.id], kind: 'company' });
    }
  }
}
