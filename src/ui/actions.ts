// 「対応が必要な事項」（v15）。ホームのカード・下部ナビのバッジ・通知の一覧が同じ一覧を使う。
// 緊急（倒産の危機・資金不足・延滞）→ 重要（判断待ち・急落・重大な経済イベント・提案）→ 一般（予定）の順に並べる。
import { CONV_ENABLED } from '../engine/features';
import { AlertTriangle, CalendarClock, Gauge, Gift, Globe, Landmark, Receipt, Rocket, Building, Ticket, Flag, Factory, TrendingDown, MessagesSquare, Store, Briefcase, Handshake, Route } from 'lucide-preact';
import { REASON_NAME } from '../engine/corporate';
import { dayChange } from '../engine/market';
import { metrics } from '../engine/firm/model';
import { IPO_STEPS } from '../engine/firm/ipo';
import type { Game } from '../engine/game';
import type { Level } from './notify';
import { DECISION_ICON } from './components/Decision';
import { navigate, openDecision } from './store';
import { shortYen } from './format';

export interface ActionItem { id: string; level: Level; icon: any; text: string; sub?: string; go: string }

const ORDER: Record<Level, number> = { urgent: 0, important: 1, normal: 2 };

export function actionItems(g: Game): ActionItem[] {
  const s = g.s, day = g.day;
  const out: ActionItem[] = [];
  const add = (x: ActionItem) => out.push(x);

  // ---- 判断が必要な出来事（v16。時間を止めていないものもここから開ける）
  for (const d of g.decisions()) add({ id: `dq-${d.key}`, level: d.sev === 'major' ? 'urgent' : 'important', icon: DECISION_ICON[d.icon] ?? AlertTriangle, text: d.title, sub: '判断が必要です・タップして選ぶ', go: `decide:${d.key}` });

  // ---- 自分の会社
  if (g.firm) for (const f of g.firm.active()) {
    if (f.ap > 0) add({ id: `f-ap-${f.id}`, level: 'urgent', icon: AlertTriangle, text: `${f.name}の支払いが滞っています`, sub: `延滞 ${shortYen(f.ap)}・続くと倒産します。資金調達で現金を入れてください`, go: `/firm/${f.id}/fund` });
    else {
      const m = metrics(f);
      const burn = Math.max(0, -(m.op + (m.ebitda - m.op))) / 12;
      if (burn > 0 && f.cash < burn * 3 && f.cash >= 0) add({ id: `f-cash-${f.id}`, level: 'urgent', icon: AlertTriangle, text: `${f.name}の資金が残りわずか`, sub: `現金 ${shortYen(f.cash)}・今の赤字が続くと約${Math.max(0, Math.floor(f.cash / burn))}か月で尽きます`, go: `/firm/${f.id}/fund` });
    }
    if (f.ipo) add({ id: `f-ipo-${f.id}`, level: f.ipo.note ? 'important' : 'normal', icon: Rocket, text: `${f.name}：上場準備 ${f.ipo.step + 1}/${IPO_STEPS.length}「${IPO_STEPS[f.ipo.step]?.name}」`, sub: f.ipo.note ?? `次の工程まで あと${Math.max(0, f.ipo.stepEnd - day)}日`, go: `/firm/${f.id}/ipo` });
    if (f.listing.warn !== undefined) add({ id: `f-warn-${f.id}`, level: 'urgent', icon: AlertTriangle, text: `${f.name}が上場維持基準を満たしていません`, sub: '1年以内に改善しないと上場廃止になります', go: `/firm/${f.id}/ipo` });
  }

  // ---- 不動産・コンビニ（延滞は緊急）
  const es = g.estate.summary();
  if (es.liabilities - es.loanBalance > 1) add({ id: 'estate-due', level: 'urgent', icon: AlertTriangle, text: '不動産の支払いが滞っています', sub: `延滞・未払い ${shortYen(es.liabilities - es.loanBalance)}・3か月で競売になります`, go: '/estate/loans' });
  if (s.conv.arrears > 0) add({ id: 'conv-due', level: 'urgent', icon: AlertTriangle, text: 'コンビニの経費が未払いです', sub: `未払金 ${shortYen(s.conv.arrears)}・入金されると自動で支払います`, go: CONV_ENABLED ? '/conv/stores' : '/history' });
  for (const st of s.conv.stores) {
    if ((st.lossDays ?? 0) >= 60) add({ id: `conv-loss-${st.id}`, level: (st.lossDays ?? 0) >= 120 ? 'urgent' : 'important', icon: Store, text: `${st.name}の赤字が続いています`, sub: `赤字の状態が${st.lossDays}日。180日で営業停止になります`, go: '/conv/dashboard' });
    const left = g.conv.supportDaysLeft(st);
    if (left > 0 && left <= 5) add({ id: `conv-sup-${st.id}`, level: 'normal', icon: Gift, text: `${st.name}の開業支援がまもなく終了`, sub: `あと${left}日・以降は通常の損益になります`, go: '/conv' });
  }

  // ---- 保有銘柄
  for (const [id, h] of Object.entries(s.holdings)) {
    const c = g.company(id);
    if (!c || h.shares <= 0) continue;
    if (c.action) add({ id: `hold-act-${id}`, level: c.action.kind === 'bankrupt' || c.action.kind === 'standards' ? 'urgent' : 'important', icon: AlertTriangle, text: `保有中の${c.name}が上場廃止予定`, sub: `${REASON_NAME[c.action.kind]}・あと${Math.max(0, c.action.endDay - day)}日`, go: `/stock/${id}` });
    const ch = dayChange(c);
    if (!c.pf && ch <= -0.07) add({ id: `hold-drop-${id}`, level: 'important', icon: TrendingDown, text: `保有中の${c.name}が急落（本日 ${(ch * 100).toFixed(1)}%）`, sub: `保有 ${h.shares.toLocaleString()}株・関連ニュースを確認しましょう`, go: `/stock/${id}` });
    else if (c.earningsDay - day >= 0 && c.earningsDay - day <= 3) add({ id: `hold-earn-${id}`, level: 'normal', icon: CalendarClock, text: `${c.name}の決算発表`, sub: c.earningsDay === day ? '本日' : `あと${c.earningsDay - day}日・保有${h.shares.toLocaleString()}株`, go: `/stock/${id}` });
  }

  // ---- 世界経済の重大イベント（直近3日）
  const big = s.news.filter((n) => n.importance >= 3 && day - n.day <= 2).slice(0, 2);
  for (const n of big) add({ id: `news-${n.id}`, level: 'important', icon: Globe, text: n.title, sub: '重大な経済ニュース・影響を確認しましょう', go: '/news' });
  if (g.wx.w.tension > 0.6) add({ id: 'tension', level: 'normal', icon: Globe, text: '地政学リスクが高まっています', sub: '原油・金・円が動きやすい局面です', go: '/world' });

  // ---- キャリアロードマップ（確認が必要な工程・自動受講の停止・変更案）
  const rd = g.career?.road;
  if (rd?.st.goal) {
    const ask = rd.askText();
    if (ask) add({ id: `road-ask-${rd.st.ask!.kind}-${rd.st.ask!.ref}`, level: 'important', icon: Route, text: `ロードマップ：${ask.title}`, sub: '確認するまで次へ進みません・タップして確認', go: '/career/roadmap' });
    if (rd.st.hold) add({ id: 'road-hold', level: 'important', icon: Route, text: 'ロードマップの自動受講が止まっています', sub: rd.st.hold, go: '/career/roadmap' });
    if (rd.st.prop) add({ id: `road-prop-${rd.st.prop.d}`, level: 'normal', icon: Route, text: 'ロードマップの変更案があります', sub: rd.st.prop.why, go: '/career/roadmap' });
  }

  // ---- アドバイザー（深刻なものだけ）
  try {
    const o = g.advisor.overview();
    const f0 = o.all.find((x) => x.sev >= 75 && !out.some((y) => y.text.includes(x.title)));
    if (f0) add({ id: `adv-${f0.id}`, level: 'important', icon: MessagesSquare, text: `アドバイザー：${f0.title}`, sub: f0.fix, go: f0.link?.path ?? '/advisor' });
  } catch { /* 助言の計算に失敗しても一覧は出す */ }

  // ---- 予定（一般）
  const label = { cpi: '消費者物価指数の発表', rate: '金融政策会合', gdp: 'GDPの発表' } as const;
  for (const ev of s.economy.scheduled) if (ev.day - day >= 0 && ev.day - day <= 5) add({ id: `sch-${ev.kind}-${ev.day}`, level: 'normal', icon: Gauge, text: label[ev.kind], sub: ev.day === day ? '本日' : `あと${ev.day - day}日`, go: '/calendar' });
  for (const i of s.ipos) if (i.status === 'upcoming') add({ id: `ipo-${i.id}`, level: 'normal', icon: Rocket, text: `${i.company.name}のIPO${i.app ? 'に申込済み' : '・申込受付中'}`, sub: `公募 ${i.offer.toLocaleString()}円・上場まであと${i.listDay - day}日`, go: '/market' });
  const lt = g.lottery.stats();
  if (lt.unclaimed > 0) add({ id: 'lot', level: 'important', icon: Ticket, text: `宝くじの当選金 ${shortYen(lt.unclaimed)} が未受取です`, sub: '受け取ると現金に入ります', go: '/lottery/tickets' });
  const rc = g.racing.stats();
  if (rc.open > 0) add({ id: 'race', level: 'normal', icon: Flag, text: '購入済みの馬券が結果待ちです', sub: `合計 ${shortYen(rc.open)}`, go: '/racing/tickets' });
  if (es.listed > 0) add({ id: 'estate-list', level: 'normal', icon: Building, text: `売り出し中の物件 ${es.listed}件`, sub: '買い手を募集しています', go: '/estate/owned' });
  // v28：手元の現金が生活費1か月分を下回ったら、銀行（預金の引き出し・ローン）へ案内する
  const living = g.career.livingCost();
  if (g.day > 5 && s.cash < living) {
    const dep = g.bank.depositTotal();
    add({ id: 'cash-low', level: s.cash < 0 ? 'urgent' : 'important', icon: Landmark, text: '手元の現金が少なくなっています', sub: dep > 0 ? `現金 ${shortYen(s.cash)}・預金 ${shortYen(dep)} を引き出せます` : `現金 ${shortYen(s.cash)}・生活費1か月分（${shortYen(living)}）を下回りました。銀行で借りることもできます`, go: dep > 0 ? '/bank/deposit' : '/bank/loan' });
  }
  if (s.orders.length) add({ id: 'orders', level: 'normal', icon: Receipt, text: `未約定の注文 ${s.orders.length}件`, sub: '指値・逆指値の条件を待っています', go: '/portfolio' });
  const coupon = (s.bonds?.lots ?? []).map((l) => l.nextCoupon - day).filter((d) => d >= 0 && d <= 10).sort((a, b) => a - b)[0];
  if (coupon !== undefined) add({ id: 'coupon', level: 'normal', icon: Landmark, text: '国債の利払い', sub: coupon === 0 ? '本日' : `あと${coupon}日`, go: '/bonds' });

  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

/** 下部ナビのバッジに出す数（緊急と重要） */
export const alertCount = (items: ActionItem[]) => items.filter((x) => x.level !== 'normal').length;

/** 対応が必要な事項を開く（判断カードは判断の画面、それ以外は該当画面へ） */
export function openAction(go: string) {
  if (go.startsWith('decide:')) { openDecision.value = go.slice(7); return; }
  navigate(go);
}
