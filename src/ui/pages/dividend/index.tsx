// 配当金管理のルーティング（/dividend・/dividend/calendar・/dividend/stocks）
import { Empty } from '../../components/common';
import { DividendDashboard } from './Dashboard';
import { DividendCalendar } from './Calendar';
import { DividendStocks } from './Stocks';
import { DivTabs } from './shared';

export { dividendActive } from './shared';

export function DividendApp({ path }: { path: string }) {
  const sub = path.split('/').filter(Boolean)[1];
  const page = sub === undefined ? <DividendDashboard /> : sub === 'calendar' ? <DividendCalendar /> : sub === 'stocks' ? <DividendStocks /> : <Empty>ページが見つかりません。</Empty>;
  return <div class="dv-app"><DivTabs cur={path} />{page}</div>;
}
