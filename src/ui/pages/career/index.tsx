// 仕事・キャリア（/career）と学習・スキル（/learn）のルーティング。上部タブで移動する
import { useEffect, useRef } from 'preact/hooks';
import {
  Briefcase, Search, Building2, Send, Laptop, Receipt, Clock, Target, History as HistoryIcon, Sparkles, Route as RouteIcon,
  GraduationCap, Network, BookOpen, PlayCircle, School, Award, ListChecks,
} from 'lucide-preact';
import { rev, hrefOf } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import '../../../styles/career.css';
import { CareerDashboard, WorkPage, AppsPage, PayPage, HistoryPage } from './work';
import { JobsPage, ListingPage } from './jobs';
import { GigsPage, LifePage, FiPage, PerksPage } from './life';
import { RoadmapPage, RoadPickPage, RoadComparePage } from './roadmap';
import { SkillsPage, TreePage, CoursesPage, CoursePage, MyStudyPage, SchoolsPage, CertsPage, LearnHistoryPage } from './learn';

export const CAREER_TABS = [
  { path: '/career', label: 'キャリア', icon: Briefcase },
  { path: '/career/roadmap', label: 'ロードマップ', icon: RouteIcon },
  { path: '/career/jobs', label: '求人検索', icon: Search },
  { path: '/career/work', label: '勤務先', icon: Building2 },
  { path: '/career/apps', label: '転職活動', icon: Send },
  { path: '/career/gigs', label: '副業案件', icon: Laptop },
  { path: '/career/pay', label: '給与明細', icon: Receipt },
  { path: '/career/life', label: '時間・生活', icon: Clock },
  { path: '/career/fi', label: '経済的自立', icon: Target },
  { path: '/career/perks', label: 'スキル活用', icon: Sparkles },
  { path: '/career/history', label: 'キャリア履歴', icon: HistoryIcon },
];
export const LEARN_TABS = [
  { path: '/learn', label: 'スキル一覧', icon: GraduationCap },
  { path: '/learn/tree', label: 'スキルツリー', icon: Network },
  { path: '/learn/courses', label: '講座一覧', icon: BookOpen },
  { path: '/learn/my', label: '受講中', icon: PlayCircle },
  { path: '/learn/schools', label: '教育機関', icon: School },
  { path: '/learn/certs', label: '資格試験', icon: Award },
  { path: '/learn/history', label: '学習履歴', icon: ListChecks },
];

function Tabs({ tabs, cur, label }: { tabs: typeof CAREER_TABS; cur: string; label: string }) {
  rev.value;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2);
  }, [cur]);
  const root = tabs[0].path;
  const on = (p: string) => (p === root ? cur === root : cur === p || cur.startsWith(p + '/') || (p === '/career/jobs' && cur.startsWith('/career/listing')) || (p === '/learn/courses' && cur.startsWith('/learn/course/')));
  return (
    <nav class="wx-tabs cr-tabs" ref={ref} aria-label={label}>
      {tabs.map((it) => <a href={hrefOf(it.path)} class={cls(on(it.path) && 'on')} aria-current={on(it.path) ? 'page' : undefined}><it.icon />{it.label}</a>)}
    </nav>
  );
}

export function careerActive(cur: string) { return cur === '/career' || cur.startsWith('/career/'); }
export function learnActive(cur: string) { return cur === '/learn' || cur.startsWith('/learn/'); }

export function CareerApp({ path }: { path: string }) {
  rev.value;
  const p = path.split('/').filter(Boolean);
  let page;
  switch (p[1]) {
    case undefined: page = <CareerDashboard />; break;
    case 'roadmap': page = p[2] === 'pick' ? <RoadPickPage /> : p[2] === 'goal' && p[3] ? <RoadComparePage id={p[3]} /> : <RoadmapPage />; break;
    case 'jobs': page = <JobsPage job={p[2]} />; break;
    case 'listing': page = <ListingPage id={Number(p[2])} />; break;
    case 'work': page = <WorkPage />; break;
    case 'apps': page = <AppsPage />; break;
    case 'gigs': page = <GigsPage />; break;
    case 'pay': page = <PayPage />; break;
    case 'life': page = <LifePage />; break;
    case 'fi': page = <FiPage />; break;
    case 'perks': page = <PerksPage />; break;
    case 'history': page = <HistoryPage />; break;
    default: page = <Empty>ページが見つかりません。</Empty>;
  }
  return <div class="cr-app cr-career"><Tabs tabs={CAREER_TABS} cur={path} label="仕事・キャリアのメニュー" />{page}</div>;
}

export function LearnApp({ path }: { path: string }) {
  rev.value;
  const p = path.split('/').filter(Boolean);
  let page;
  switch (p[1]) {
    case undefined: page = <SkillsPage />; break;
    case 'tree': page = <TreePage sel={p[2]} />; break;
    case 'courses': page = <CoursesPage skill={p[2]} />; break;
    case 'course': page = <CoursePage id={p[2]} />; break;
    case 'my': page = <MyStudyPage />; break;
    case 'schools': page = <SchoolsPage />; break;
    case 'certs': page = <CertsPage />; break;
    case 'history': page = <LearnHistoryPage />; break;
    default: page = <Empty>ページが見つかりません。</Empty>;
  }
  return <div class="cr-app cr-learn"><Tabs tabs={LEARN_TABS} cur={path} label="学習・スキルのメニュー" />{page}</div>;
}
