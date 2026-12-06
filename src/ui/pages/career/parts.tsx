// 仕事・キャリア／学習・スキル画面の共通部品（アイコン・バッジ・メーター）。画像はすべてSVGで生成
import type { ComponentChildren, JSX } from 'preact';
import { SKILL_MAP, levelOf, levelProgress, tierOf, type SkillDef, type SkillId } from '../../../engine/career/skills';
import { CERT_MAP, type CertId } from '../../../engine/career/certs';
import { ORG_MAP } from '../../../engine/career/jobs';
import { COURSE_CAT_NAME, PROVIDER_MAP, type CourseDef } from '../../../engine/career/courses';
import type { EmployerRef } from '../../../engine/career/types';
import { rev, game, hrefOf } from '../../store';
import { cls } from '../../format';
import { CoLogo } from '../../components/wx/CompanyLogo';

export const yenM = (v: number) => (Math.abs(v) >= 10_000 ? `${(v / 10_000).toLocaleString('ja-JP', { maximumFractionDigits: v >= 1e6 ? 0 : 1 })}万円` : `${Math.round(v).toLocaleString('ja-JP')}円`);
export const yenFull = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;
export const hrs = (h: number) => (h % 1 === 0 ? `${h}時間` : `${h.toFixed(1)}時間`);

/** スキルの図柄（24×24の線画。すべてオリジナル） */
const G: Record<SkillDef['glyph'], JSX.Element> = {
  chip: <g><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3" /></g>,
  code: <path d="M9 7l-5 5 5 5M15 7l5 5-5 5M13 5l-2 14" />,
  net: <g><circle cx="12" cy="5.5" r="2" /><circle cx="5" cy="18" r="2" /><circle cx="19" cy="18" r="2" /><path d="M12 7.5v4M12 11.5L6.3 16.4M12 11.5l5.7 4.9" /></g>,
  cloud: <path d="M7 18h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.7 1.5A3.3 3.3 0 0 0 7 18z" />,
  shield: <g><path d="M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6z" /><path d="M9 12l2 2 4-4" /></g>,
  brain: <g><path d="M9 5a3 3 0 0 0-3 3 3 3 0 0 0-1 5 3 3 0 0 0 3 5 2.5 2.5 0 0 0 4 0V6a2.5 2.5 0 0 0-3-1zM15 5a3 3 0 0 1 3 3 3 3 0 0 1 1 5 3 3 0 0 1-3 5 2.5 2.5 0 0 1-4 0" /></g>,
  chart: <path d="M4 20h16M7 16v-4M11 16V8M15 16v-6M19 16V5" />,
  db: <g><ellipse cx="12" cy="6" rx="7" ry="2.5" /><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></g>,
  bolt: <path d="M13 3L6 13h5l-1 8 7-10h-5z" />,
  gear: <g><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></g>,
  yen: <path d="M6 4l6 8 6-8M12 12v8M8 13h8M8 16.5h8" />,
  candle: <g><path d="M7 4v16M17 6v14M12 3v18" /><rect x="5.5" y="8" width="3" height="7" /><rect x="10.5" y="6" width="3" height="5" /><rect x="15.5" y="10" width="3" height="6" /></g>,
  globe: <g><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c-3 3-3 13 0 16M12 4c3 3 3 13 0 16" /></g>,
  ledger: <g><rect x="5" y="3.5" width="14" height="17" rx="1.5" /><path d="M8 8h8M8 12h8M8 16h5" /></g>,
  calc: <g><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8.5 11h1M12 11h1M15 11h1M8.5 14.5h1M12 14.5h1M15 14.5h1M8.5 18h1M12 18h4" /></g>,
  crown: <path d="M4 18l1.5-10 4.5 4.5L12 6l2 6.5L18.5 8 20 18zM4 20.5h16" />,
  scale: <path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z" />,
  mega: <path d="M4 10v4h3l8 4V6L7 10zM18 9.5a3.5 3.5 0 0 1 0 5M7 14l1.5 5h2.5l-1-5" />,
  house: <g><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></g>,
  gavel: <path d="M13.5 5.5l5 5M11 8l5 5M12.2 6.8l4.9 4.9-2.8 2.8-4.9-4.9zM10.5 12L4 18.5l1.5 1.5L12 13.5M14 20h7" />,
  hand: <path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 10.5V5a1.5 1.5 0 0 1 3 0v6M13 10.5V6a1.5 1.5 0 0 1 3 0v6M16 11V8.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6.5 7S7 18.5 5.5 16L4 13a1.5 1.5 0 0 1 2.6-1.4L7 12" />,
  smile: <g><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14c1.8 2.3 5.2 2.3 7 0M9 9.5v.5M15 9.5v.5" /></g>,
  handshake: <path d="M3 11l4-4 4 2 3-2 3 1 4 3M3 11l5 5 2-1 2 2 2-1 2 1 4-5M10 15l2-2M12 17l2-2M8 9l4 4" />,
  chat: <g><path d="M4 6h16v10H11l-4 4v-4H4z" /><path d="M8 10h8M8 13h5" /></g>,
  flag: <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />,
  kanban: <g><rect x="3.5" y="4" width="17" height="16" rx="1.5" /><path d="M9.2 4v16M14.8 4v16M5.5 7h2M11 7h2M16.5 7h2M5.5 10h2M11 10h2M16.5 13h2" /></g>,
  doc: <g><path d="M6 3.5h8l4 4V20.5H6z" /><path d="M14 3.5v4h4M9 11h6M9 14h6M9 17h4" /></g>,
  truck: <g><path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></g>,
  box: <g><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></g>,
  store: <g><path d="M4 9l1.5-5h13L20 9M4 9h16v2a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 11zM5 12.5V20h14v-7.5" /><path d="M10 20v-4h4v4" /></g>,
  cross: <path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z" />,
  pill: <g><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)" /><path d="M10 8.5l4 7" /></g>,
  ruler: <path d="M4 17L17 4l3 3L7 20zM8 13l1.5 1.5M10.5 10.5l2 2M13 8l1.5 1.5M15.5 5.5l2 2" />,
  pen: <path d="M15 4l5 5L9 20H4v-5zM13 6l5 5" />,
  film: <g><rect x="4" y="5" width="16" height="14" rx="1.5" /><path d="M8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4M10.5 9.5l4 2.5-4 2.5z" /></g>,
  en: <g><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M7 9v6h3M7 12h2.5M7 9h3M13 15V9l4 6V9" /></g>,
  zh: <g><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M8 8.5h8v5H8zM12 7v11" /></g>,
  sigma: <path d="M17 5H7l5.5 7L7 19h10" />,
  bell: <path d="M3 19c3 0 4-14 9-14s6 14 9 14M3 19h18" />,
  flask: <path d="M9.5 3.5h5M10 3.5v6L5 18.5A1.5 1.5 0 0 0 6.4 20.5h11.2a1.5 1.5 0 0 0 1.4-2L14 9.5v-6M7.5 15h9" />,
};

export const CAT_HUE: Record<string, number> = { it: 195, biz: 42, work: 160, pro: 280, cert: 20, lang: 340 };

/** スキルのアイコン（状態で色を変える） */
export function SkillIcon({ id, size = 28, state = 'own' }: { id: SkillId; size?: number; state?: 'own' | 'open' | 'lock' }) {
  rev.value;
  const d = SKILL_MAP[id];
  const h = CAT_HUE[d.cat];
  const fg = state === 'lock' ? '#4a5568' : `hsl(${h} 70% ${state === 'own' ? 68 : 58}%)`;
  const bg = state === 'lock' ? '#121925' : `hsl(${h} 40% ${state === 'own' ? 15 : 11}%)`;
  return (
    <svg class="cr-sicon" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="7" fill={bg} stroke={state === 'own' ? `hsl(${h} 60% 45%)` : '#253043'} stroke-width="1" />
      <g transform="translate(4 4)" fill="none" stroke={fg} stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{G[d.glyph]}</g>
    </svg>
  );
}

/** スキルのレベル表示（数値＋習熟度＋レベル内の進み） */
export function SkillLevel({ id, compact }: { id: SkillId; compact?: boolean }) {
  rev.value;
  const xp = game.career.st.xp[id] ?? 0;
  const L = levelOf(xp);
  const p = levelProgress(xp);
  return (
    <span class={cls('cr-lv', compact && 'compact')}>
      <b class="num">Lv{L}</b>
      {!compact && <span class="t">{tierOf(L).name}</span>}
      <span class="cr-xpbar" aria-hidden="true"><i style={{ width: `${Math.round(p * 100)}%` }} /></span>
    </span>
  );
}

/** 必要スキルの充足（チップ。足りないものは赤） */
export function NeedChip({ id, need, link = true }: { id: SkillId; need: number; link?: boolean }) {
  rev.value;
  const have = game.career.level(id);
  const ok = have >= need;
  const inner = <><SkillIcon id={id} size={16} state={ok ? 'own' : 'open'} /><span>{SKILL_MAP[id].name}</span><span class="num">{have}/{need}</span></>;
  if (!link || ok) return <span class={cls('cr-need', ok ? 'ok' : 'ng')}>{inner}</span>;
  return <a class="cr-need ng" href={hrefOf(`/learn/courses/${id}`)} title={`${SKILL_MAP[id].name}を学べる講座を探す`}>{inner}</a>;
}

/** 雇用主のロゴ（上場企業は既存の企業ロゴ、非上場組織は形と色から） */
export function EmployerLogo({ e, size = 36 }: { e: EmployerRef; size?: number }) {
  rev.value;
  if (e.kind === 'co') {
    const c = game.company(e.id);
    if (c) return <CoLogo c={c} size={size} />;
  }
  const o = ORG_MAP[e.id];
  const hue = o?.hue ?? 210, shape = o?.shape ?? 0;
  const fg = `hsl(${hue} 60% 66%)`, bg = `hsl(${hue} 30% 15%)`;
  const marks = [
    <circle cx="16" cy="16" r="8" fill="none" stroke={fg} stroke-width="2" />,
    <path d="M16 7l9 9-9 9-9-9z" fill="none" stroke={fg} stroke-width="2" />,
    <path d="M13 8h6v5h5v6h-5v5h-6v-5H8v-6h5z" fill={fg} opacity=".9" />,
    <path d="M7 22h18M9 22V13l7-5 7 5v9M14 22v-5h4v5" fill="none" stroke={fg} stroke-width="1.8" />,
    <path d="M8 12h16M10 12v10M16 12v10M22 12v10M7 23h18M16 6l9 5H7z" fill="none" stroke={fg} stroke-width="1.6" />,
    <path d="M9 23c0-8 3-14 7-14s7 6 7 14" fill="none" stroke={fg} stroke-width="2" />,
    <path d="M8 18l5-9 4 6 3-4 4 7z" fill={fg} />,
    <path d="M7 12l9-5 9 5-9 5zM11 14v5c3 2 7 2 10 0v-5" fill="none" stroke={fg} stroke-width="1.7" />,
  ];
  return (
    <svg class="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" fill={bg} />
      {marks[shape % marks.length]}
    </svg>
  );
}

/** 資格の認定証バッジ（架空の認定団体のメダル） */
export function CertBadge({ id, size = 40, held }: { id: CertId; size?: number; held?: boolean }) {
  rev.value;
  const c = CERT_MAP[id];
  const h = c.hue;
  const ring = held ? `hsl(${h} 65% 62%)` : '#3a475c';
  const fill = held ? `hsl(${h} 45% 16%)` : '#131a26';
  const label = c.name.replace(/[（(].*$/, '').replace(/認定|検定|資格/g, '').slice(0, 2);
  return (
    <svg class="cr-cert" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M13 26l-4 11 5-2.5 3 4.5 3-11M27 26l4 11-5-2.5-3 4.5-3-11" fill={held ? `hsl(${h} 50% 40%)` : '#253043'} />
      <circle cx="20" cy="17" r="14" fill={fill} stroke={ring} stroke-width="1.6" />
      <circle cx="20" cy="17" r="10.5" fill="none" stroke={ring} stroke-width="0.7" stroke-dasharray="1.5 2" />
      <text x="20" y="21" text-anchor="middle" font-size={/^[A-Za-z]/.test(label) ? 9 : 9.5} font-weight="700" fill={held ? `hsl(${h} 70% 78%)` : '#6b7a92'} font-family="Manrope, 'Zen Kaku Gothic New', sans-serif">{/^[A-Za-z]/.test(c.name) ? c.name.split(' ').map((w) => w[0]).join('').slice(0, 3) : label}</text>
    </svg>
  );
}

/** 講座のサムネイル（分類の色＋スキルの図柄＋提供元） */
export function CourseThumb({ c, size = 'md' }: { c: CourseDef; size?: 'sm' | 'md' }) {
  rev.value;
  const h = CAT_HUE[c.cat] ?? 210;
  const main = Object.entries(c.gains).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0][0] as SkillId;
  const seed = [...c.id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return (
    <div class={cls('cr-thumb', size)} style={{ '--h': h } as any} aria-hidden="true">
      <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
        <rect width="160" height="90" fill={`hsl(${h} 35% 13%)`} />
        {Array.from({ length: 6 }, (_, i) => <circle cx={(seed * (i + 3) * 37) % 160} cy={(seed * (i + 7) * 13) % 90} r={10 + ((seed >> i) % 26)} fill={`hsl(${(h + i * 12) % 360} 50% ${20 + i * 2}%)`} opacity="0.35" />)}
        <path d={`M0 ${60 + (seed % 20)} Q 60 ${40 + (seed % 30)} 160 ${55 + (seed % 25)} V90 H0z`} fill={`hsl(${h} 40% 9%)`} opacity="0.7" />
        <g transform="translate(112 12) scale(1.5)" fill="none" stroke={`hsl(${h} 75% 70%)`} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">{G[SKILL_MAP[main].glyph]}</g>
      </svg>
      <span class="cr-thumb-cat">{COURSE_CAT_NAME[c.cat]}</span>
      <span class="cr-thumb-prov">{PROVIDER_MAP[c.provider]?.name}</span>
    </div>
  );
}

/** 0〜1の帯 */
export function Meter({ v, tone, label }: { v: number; tone?: 'pos' | 'neg' | 'gold' | 'teal'; label?: string }) {
  rev.value;
  return <span class={cls('cr-meter', tone)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></span>;
}

/** 採用見込み */
export function ChanceTag({ p }: { p: number }) {
  rev.value;
  if (p <= 0) return <span class="tag neg">応募条件を満たしていない</span>;
  const t = p >= 0.6 ? '高い' : p >= 0.35 ? 'ふつう' : p >= 0.15 ? '低い' : 'かなり低い';
  return <span class={cls('tag', p >= 0.6 ? 'pos' : p >= 0.35 ? 'gold' : '')}>採用見込み {t}</span>;
}

export function Section({ title, right, children, class: c }: { title: ComponentChildren; right?: ComponentChildren; children: ComponentChildren; class?: string }) {
  rev.value;
  return (
    <section class={cls('panel', c)}>
      <div class="panel-head"><h2>{title}</h2>{right}</div>
      <div class="panel-body">{children}</div>
    </section>
  );
}

/** 星（1〜5）と文字 */
export function Rate({ n, label }: { n: number; label?: string }) {
  rev.value;
  return <span class="cr-rate" aria-label={`${label ?? ''}${n}／5`}>{Array.from({ length: 5 }, (_, i) => <i class={i < n ? 'on' : ''} />)}</span>;
}
