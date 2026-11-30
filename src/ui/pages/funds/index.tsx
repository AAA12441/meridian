// 投資信託・積立のルーティング（投資メニューの1項目にまとめ、上部タブで移動する）
import { useEffect, useRef } from 'preact/hooks';
import { BarChart3, Calculator, Coins, GitCompare, PieChart, Repeat, Store } from 'lucide-preact';
import { FUND_MAP } from '../../../engine/funds/defs';
import { hrefOf } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { FundMarket } from './Market';
import { FundDetail } from './Detail';
import { FundCompare } from './Compare';
import { PlansPage } from './Plans';
import { SimulatorPage } from './Simulator';
import { AnalysisPage } from './Analysis';
import { IncomePage } from './Income';

export const FUND_TABS = [
  { path: '/funds', label: 'ファンド市場', icon: Store },
  { path: '/funds/plans', label: '積立', icon: Repeat },
  { path: '/funds/compare', label: 'ファンド比較', icon: GitCompare },
  { path: '/funds/analysis', label: '資産配分・重複', icon: PieChart },
  { path: '/funds/sim', label: '積立シミュレーター', icon: Calculator },
  { path: '/funds/income', label: '分配金・履歴', icon: Coins },
];
export { BarChart3 };

export function fundsActive(cur: string) { return cur === '/funds' || cur.startsWith('/funds/') || cur.startsWith('/fund/'); }

export function FundTabs({ cur }: { cur: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2);
  }, [cur]);
  const on = (p: string) => (p === '/funds' ? cur === '/funds' || cur.startsWith('/fund/') : cur === p);
  return (
    <nav class="wx-tabs" ref={ref} aria-label="投資信託のメニュー">
      {FUND_TABS.map((it) => <a href={hrefOf(it.path)} class={cls(on(it.path) && 'on')} aria-current={on(it.path) ? 'page' : undefined}><it.icon />{it.label}</a>)}
    </nav>
  );
}

export function FundsApp({ path }: { path: string }) {
  const parts = path.split('/').filter(Boolean);
  let page;
  if (parts[0] === 'fund') page = parts[1] && parts[1] in FUND_MAP ? <FundDetail id={parts[1]} /> : <Empty>ファンドが見つかりません。</Empty>;
  else switch (parts[1]) {
    case undefined: page = <FundMarket />; break;
    case 'plans': page = <PlansPage />; break;
    case 'compare': page = <FundCompare />; break;
    case 'analysis': page = <AnalysisPage />; break;
    case 'sim': page = <SimulatorPage />; break;
    case 'income': page = <IncomePage />; break;
    default: page = <Empty>ページが見つかりません。</Empty>;
  }
  return <div class="fd-app"><FundTabs cur={path} />{page}</div>;
}
