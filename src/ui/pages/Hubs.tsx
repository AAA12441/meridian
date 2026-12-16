// 分類ハブ（v28）：下部ナビの「投資」「仕事」「世界」を押したときの最初の画面。
// 要点の数字（押すと詳細へ）→ 続きから → 機能のグリッド（分類ごと）→ 詳しい機能（折りたたみ）
import { summary as geoSummary } from '../../engine/wx/geopolitics/view';
import { game, hrefOf, rev } from '../store';
import { cls, shortYen, signedYen, tone } from '../format';
import { SectionHub } from '../components/Launcher';
import { metrics } from '../../engine/firm/model';
import { CYCLES } from '../../engine/data';
import { ImportantNews, WorldCard } from './Dashboard';

function Kpis({ items }: { items: { label: string; value: string; tone?: string; go: string; sub?: string }[] }) {
  return (
    <div class="hub-kpis">
      {items.map((k) => (
        <a class="hub-kpi" href={hrefOf(k.go)}>
          <span class="label">{k.label}</span>
          <b class={cls('num', k.tone)}>{k.value}</b>
          {k.sub && <small class="sub ellipsis">{k.sub}</small>}
        </a>
      ))}
    </div>
  );
}

export function InvestHub() {
  rev.value;
  const g = game, s = g.s;
  const pl = g.investmentPL();
  const funds = Math.round(g.funds.assets());
  const dep = Math.round(g.bank.depositTotal());
  const plans = s.funds?.plans?.length ?? 0;
  return <SectionHub sec="invest" summary={<Kpis items={[
    { label: '株式の評価額', value: shortYen(g.stockValue()), go: '/portfolio', sub: s.orders.length ? `未約定の注文 ${s.orders.length}件` : `${Object.values(s.holdings).filter((h) => h.shares > 0).length}銘柄` },
    { label: '投資の損益', value: signedYen(Math.round(pl)), tone: tone(pl), go: '/history', sub: '確定・含み・配当' },
    { label: '投資信託', value: shortYen(funds), go: '/funds', sub: plans ? `積立 ${plans}件` : '積立はまだありません' },
    { label: '預金', value: shortYen(dep), go: '/bank', sub: g.liabilities() > 0 ? `借入 ${shortYen(g.liabilities())}` : '借入なし' },
  ]} />} />;
}

export function BizHub() {
  rev.value;
  const g = game;
  const firms = g.firm ? g.firm.active().filter((f) => !g.firm.parentOf(f)) : [];
  const op = firms.reduce((a, f) => a + metrics(f).op / 12, 0);
  const bad = firms.filter((f) => f.ap > 0 || (f.lossMonths ?? 0) >= 6).length;
  const solo = g.solo.st.biz.length;
  const job = g.career.st.job;
  const learning = g.career.st.courses.length;
  return <SectionHub sec="biz" summary={<Kpis items={[
    { label: '会社', value: firms.length ? `${firms.length}社` : 'なし', go: bad ? `/firm/${firms.find((f) => f.ap > 0 || (f.lossMonths ?? 0) >= 6)!.id}` : firms.length ? '/firm' : '/firm/new', sub: firms.length ? `営業利益 ${signedYen(Math.round(op))}/月${bad ? `・要対応 ${bad}社` : ''}` : '設立すると経営できます', tone: bad ? 'down' : '' },
    { label: '個人事業', value: solo ? `${solo}件` : 'なし', go: '/solo', sub: solo ? `利益の目安 ${signedYen(Math.round(g.solo.dailyEstimate() * 20))}/月` : '少ない元手で始められます' },
    { label: '仕事', value: job ? shortYen(g.career.monthlyPay()) : '求職中', go: job ? '/career' : '/career/jobs', sub: job ? '月給（額面）' : '求人を探す' },
    { label: '学習', value: learning ? `受講中 ${learning}` : 'なし', go: learning ? '/learn/my' : '/learn/courses', sub: learning ? '講座の進み具合' : '講座でスキルを上げる' },
  ]} />} />;
}

export function WorldHub() {
  rev.value;
  const s = game.s;
  const st = game.wx.worldStats();
  return <SectionHub sec="world" footer={<ImportantNews />} summary={<>
    <Kpis items={[
      { label: '国内の景気', value: CYCLES[s.economy.state].name, go: '/world/country/mizuho', sub: '景気の局面' },
      { label: '世界の成長率', value: `${st.growth >= 0 ? '+' : ''}${st.growth.toFixed(1)}%`, tone: tone(st.growth - 1), go: '/world/rank' },
      { label: '世界のインフレ率', value: `${st.infl.toFixed(1)}%`, tone: st.infl > 4 ? 'down' : '', go: '/world' },
      { label: '世界株価指数', value: st.stk.toFixed(0), go: '/world' },
      ...(game.wx.w.geo ? [(() => { const sm = geoSummary(game.wx.w.geo!, game.wx.w.geo!.tn); return { label: '世界緊張度', value: `${sm.tension}`, sub: `${sm.tensionLabel}${sm.war + sm.multi + sm.world > 0 ? '・戦争あり' : ''}`, tone: sm.tension >= 60 ? 'down' : '', go: '/world/geo' }; })()] : []),
    ]} />
  </>} />;
}
export { WorldCard };
