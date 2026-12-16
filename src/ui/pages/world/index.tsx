import { useEffect, useRef } from 'preact/hooks';
// 世界経済セクションのルーティング
import { ArrowLeftRight, Factory, FileBarChart, Gem, Globe, Map as MapIcon, ScrollText, Flag, Trophy, Ship, Landmark, Siren } from 'lucide-preact';
import { COUNTRY_MAP, INDUSTRY_MAP } from '../../../engine/wx';
import type { CountryId, IndustryId } from '../../../engine/wx/types';
import { hrefOf } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { WorldDashboard } from './Dashboard';
import { MapPage } from './MapPage';
import { CountriesPage, NationPage, RankingPage, TradePage, OrgsPage, RealMapPage } from './Nations';
import { CountryPage } from './Country';
import { IndustriesPage, IndustryPage } from './Industries';
import { FxPage } from './Fx';
import { CommoditiesPage } from './Commodities';
import { HistoryPage } from './History';
import { ReportPage } from './Report';
import { GeoApp } from './geopolitics';

export const WORLD_NAV = [
  { path: '/world', label: '世界経済', icon: Globe },
  { path: '/world/countries', label: '国・地域', icon: Flag },
  { path: '/world/map', label: '世界地図', icon: MapIcon },
  { path: '/world/geo', label: '世界情勢', icon: Siren },
  { path: '/world/rank', label: 'ランキング', icon: Trophy },
  { path: '/world/trade', label: '国際貿易', icon: Ship },
  { path: '/world/orgs', label: '経済圏', icon: Landmark },
  { path: '/world/industries', label: '産業分析', icon: Factory },
  { path: '/world/fx', label: '為替市場', icon: ArrowLeftRight },
  { path: '/world/commodities', label: '商品市場', icon: Gem },
  { path: '/world/history', label: '世界経済史', icon: ScrollText },
  { path: '/world/report', label: '年次レポート', icon: FileBarChart },
];

export function worldActive(path: string, cur: string) {
  if (path === '/world') return cur === '/world' || cur.startsWith('/world/country');
  if (path === '/world/countries') return cur === path || cur.startsWith('/world/n/');
  if (path === '/world/geo') return cur === path || cur.startsWith('/world/geo/');
  if (path === '/world/industries') return cur === path || cur.startsWith('/world/industry/');
  return cur === path;
}

/** 世界経済の各画面の上部タブ（スマホでも移動しやすく） */
export function WorldTabs({ cur }: { cur: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2);
  }, [cur]);
  return (
    <nav class="wx-tabs" ref={ref} aria-label="世界経済のメニュー">
      {WORLD_NAV.map((it) => (
        <a href={hrefOf(it.path)} class={cls(worldActive(it.path, cur) && 'on')} aria-current={worldActive(it.path, cur) ? 'page' : undefined}><it.icon />{it.label}</a>
      ))}
    </nav>
  );
}

import { AdviceBox } from '../../components/Advice';

export function WorldApp({ path }: { path: string }) {
  const parts = path.split('/').filter(Boolean);
  const sub = parts[1];
  let page;
  if (!sub) page = <><WorldDashboard /><AdviceBox ctx={{ kind: 'world' }} max={3} title="アドバイザーの見立て（経済イベントの影響）" /></>;
  else if (sub === 'map') page = <RealMapPage />;
  else if (sub === 'geo') page = <GeoApp path={path} />;
  else if (sub === 'countries') page = <CountriesPage />;
  else if (sub === 'n' && parts[2]) page = <NationPage iso={parts[2].toUpperCase()} />;
  else if (sub === 'rank') page = <RankingPage />;
  else if (sub === 'trade') page = <TradePage />;
  else if (sub === 'orgs') page = <OrgsPage />;
  else if (sub === 'oldmap') page = <MapPage />;
  else if (sub === 'country' && parts[2] && parts[2] in COUNTRY_MAP) page = <CountryPage id={parts[2] as CountryId} />;
  else if (sub === 'industries') page = <IndustriesPage />;
  else if (sub === 'industry' && parts[2] && parts[2] in INDUSTRY_MAP) page = <IndustryPage id={parts[2] as IndustryId} />;
  else if (sub === 'fx') page = <FxPage />;
  else if (sub === 'commodities') page = <CommoditiesPage />;
  else if (sub === 'history') page = <HistoryPage />;
  else if (sub === 'report') page = <ReportPage />;
  else page = <Empty>ページが見つかりません。<br /><a class="btn sm" href={hrefOf('/world')}>世界経済へ</a></Empty>;
  return <div class="stack wx">{<WorldTabs cur={path} />}{page}</div>;
}
