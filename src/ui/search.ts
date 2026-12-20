// 横断検索（v28）：機能・銘柄・保有資産・国・ニュース・自分の会社・個人事業・職業・講座・資格・設定をまとめて探す。
// ・ひらがな／カタカナ、全角／半角、大文字／小文字を区別しない（NFKC＋カタカナ→ひらがな）
// ・部分一致。複数の言葉は空白で区切るとすべてを含むものだけ
// ・別名（nav.ts の keys）・関連キーワードでも見つかる
// ゲームの状態は読むだけ（変えない）。乱数を使わない。
import type { Game } from '../engine/game';
import { ALL_ITEMS, DEEP_LINKS, SECTIONS } from './nav';
import { allStockRows } from '../engine/lco/view';
import { WORLD, flagEmoji } from '../engine/wx/world/registry';
import { JOB_DEFS } from '../engine/career/jobs';
import { COURSE_DEFS } from '../engine/career/courses';
import { CERT_DEFS } from '../engine/career/certs';
import { SOLO_DEFS } from '../engine/solo';
import { nameOf } from '../engine/politics/people/sim';
import { officeTitle } from '../engine/politics/people/rules';

export type HitKind = 'feature' | 'holding' | 'stock' | 'country' | 'person' | 'party' | 'group' | 'news' | 'firm' | 'solo' | 'job' | 'course' | 'cert' | 'setting';
export const KIND_LABEL: Record<HitKind, string> = {
  feature: '機能', holding: '保有資産', stock: '銘柄', country: '国・地域', person: '政治家', party: '政党', group: '企業グループ', news: 'ニュース', firm: '自分の会社', solo: '個人事業', job: '職業', course: '講座', cert: '資格', setting: '設定',
};
/** 絞り込みのタブ（すべて・機能・銘柄・国・ニュース・仕事と学習） */
export const FILTERS: { id: string; label: string; kinds: HitKind[] | null }[] = [
  { id: 'all', label: 'すべて', kinds: null },
  { id: 'feature', label: '機能', kinds: ['feature', 'setting'] },
  { id: 'stock', label: '銘柄・会社', kinds: ['holding', 'stock', 'firm', 'group'] },
  { id: 'country', label: '国・政治', kinds: ['country', 'person', 'party'] },
  { id: 'news', label: 'ニュース', kinds: ['news'] },
  { id: 'work', label: '仕事・学習', kinds: ['job', 'course', 'cert', 'solo'] },
];

export interface Hit { kind: HitKind; title: string; sub?: string; path: string; score: number; icon?: any; flag?: string }
interface Entry { kind: HitKind; title: string; sub?: string; path: string; icon?: any; flag?: string; a: string; b: string; boost: number }

/** 比べやすい形にする：NFKC・小文字・カタカナ→ひらがな・空白と記号の一部を除く */
export function norm(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・･、,.。／/（）()「」『』\-―‐]/g, '');
}

/** 漢字の読み（ひらがなで打っても機能が見つかるように。機能・設定の名前に含まれる言葉だけ） */
const READ: [string, string][] = [
  ['配当', 'はいとう'], ['銀行', 'ぎんこう'], ['株', 'かぶ'], ['積立', 'つみたて'], ['投資', 'とうし'], ['信託', 'しんたく'], ['会社', 'かいしゃ'], ['経営', 'けいえい'],
  ['起業', 'きぎょう'], ['設立', 'せつりつ'], ['仕事', 'しごと'], ['求人', 'きゅうじん'], ['講座', 'こうざ'], ['資格', 'しかく'], ['試験', 'しけん'], ['世界', 'せかい'],
  ['経済', 'けいざい'], ['為替', 'かわせ'], ['国債', 'こくさい'], ['金', 'きん'], ['不動産', 'ふどうさん'], ['預金', 'よきん'], ['信用', 'しんよう'], ['設定', 'せってい'],
  ['宝くじ', 'たからくじ'], ['競馬', 'けいば'], ['通知', 'つうち'], ['履歴', 'りれき'], ['地図', 'ちず'], ['銘柄', 'めいがら'], ['保有', 'ほゆう'], ['資産', 'しさん'],
  ['個人事業', 'こじんじぎょう'], ['給与', 'きゅうよ'], ['生活費', 'せいかつひ'], ['商品', 'しょうひん'], ['業界', 'ぎょうかい'], ['中央銀行', 'ちゅうおうぎんこう'], ['貿易', 'ぼうえき'],
  ['予定', 'よてい'], ['実績', 'じっせき'], ['物件', 'ぶっけん'], ['家賃', 'やちん'], ['融資', 'ゆうし'], ['副業', 'ふくぎょう'], ['転職', 'てんしょく'], ['学校', 'がっこう'],
  ['大学', 'だいがく'], ['国', 'くに'], ['地域', 'ちいき'], ['高配当', 'こうはいとう'], ['分配金', 'ぶんぱいきん'], ['音量', 'おんりょう'], ['速さ', 'はやさ'], ['保存', 'ほぞん'],
];
const readingsOf = (t: string) => READ.filter(([k]) => t.includes(k)).map(([, r]) => r).join(' ');

/** 設定の画面の中の項目（検索で直接見つける） */
const SETTING_ENTRIES: [string, string, string][] = [
  ['画面のテーマ（ライト・ダーク）', 'テーマ ダーク ライト 夜 黒 明るさ 配色', '/settings'],
  ['音量・効果音・BGM', '音 サウンド 音量 ミュート 消音 BGM', '/settings'],
  ['時間の速さ', '速さ スピード 倍速 早送り 一時停止', '/settings'],
  ['通知の表示', '通知 ポップアップ お知らせ うるさい', '/settings'],
  ['時間を止める出来事', '自動停止 一時停止 判断 止める', '/settings'],
  ['セーブデータ（保存・書き出し・枠）', 'セーブ 保存 ロード 書き出し 読み込み バックアップ スロット 初期化 最初から', '/settings'],
  ['演出を減らす・低負荷モード', 'アニメーション 演出 軽く 重い 電池 低負荷', '/settings'],
  ['表示の詳しさ（初心者向け・詳細）', '初心者 詳細 表示 かんたん 上級', '/more'],
  ['お気に入り・ショートカットの編集', 'お気に入り ショートカット 並べ替え 編集', '/more'],
  ['ホームの表示を編集', 'ホーム カード 表示 並べ替え', '/'],
  ['セーブ枠の切り替え・新しいゲーム', 'セーブ 枠 スロット 切り替え 新規 はじめから 読み込み ロード', '/settings'],
  ['左のメニューを折りたたむ（PC）', 'サイドバー メニュー 折りたたみ 広げる', '/more'],
];

let cache: { key: string; list: Entry[] } | null = null;
function entries(g: Game): Entry[] {
  const s = g.s;
  const key = `${s.seed}:${g.day}:${Object.keys(s.wx?.pol?.p ?? {}).length}:${s.companies.length}:${s.lco?.c.length ?? 0}:${s.news[0]?.id ?? 0}:${g.firm?.st.firms.length ?? 0}:${Object.keys(s.holdings).length}`;
  if (cache && cache.key === key) return cache.list;
  const out: Entry[] = [];
  const add = (e: Omit<Entry, 'a' | 'b'> & { extra?: string }) => out.push({ ...e, a: norm(e.title), b: norm(`${e.sub ?? ''} ${e.extra ?? ''}`) });
  for (const it of ALL_ITEMS) add({ kind: 'feature', title: it.label, sub: `${SECTIONS.find((x) => x.id === it.section)?.label ?? ''}・${it.desc ?? it.group}`, path: it.path, icon: it.icon, extra: `${it.keys ?? ''} ${it.group} ${readingsOf(it.label + (it.keys ?? ''))}`, boost: it.tier === 1 ? 6 : 3 });
  for (const it of DEEP_LINKS) add({ kind: 'feature', title: `${it.parent} › ${it.label}`, sub: it.desc ?? it.parent, path: it.path, icon: it.icon, extra: `${it.label} ${it.keys ?? ''} ${readingsOf(it.parent + it.label)}`, boost: 2 });
  for (const [t, k, p] of SETTING_ENTRIES) add({ kind: 'setting', title: t, sub: '設定', path: p, extra: `${k} ${readingsOf(t + k)}`, boost: 1 });
  // 保有資産（先に出す）と銘柄
  const held = new Set(Object.entries(s.holdings).filter(([, h]) => h.shares > 0).map(([id]) => id));
  try {
    for (const r of allStockRows(s, (c) => g.fxOf(c))) {
      const path = r.kind === 'd' ? `/stock/${r.id}` : `/lstock/${r.i}`;
      const mine = r.kind === 'd' && held.has(r.id);
      add({ kind: mine ? 'holding' : 'stock', title: r.name, sub: `${r.ticker}・${r.subName}${mine ? `・保有 ${s.holdings[r.id].shares.toLocaleString()}株` : ''}`, path, flag: flagEmoji(r.iso), extra: `${r.ticker} ${r.group} ${r.archName ?? ''}`, boost: mine ? 8 : Math.min(3, Math.log10(Math.max(1, r.cap)) - 9) });
    }
  } catch { /* 銘柄の一覧を作れないときは機能だけで探す */ }
  for (const d of WORLD) add({ kind: 'country', title: d.name, sub: `首都 ${d.capital}・${d.ccy.name}（${d.ccy.code}）`, path: `/world/n/${d.iso}`, flag: flagEmoji(d.iso), extra: `${d.iso} ${d.ccy.code} ${d.ccy.name} ${d.capital}`, boost: Math.min(3, Math.log10(Math.max(1, d.gdpUsd))) });
  // 各国の在任の指導者（元首・首脳・党の最高職・中央銀行総裁）。実在の人物は基準日時点の名前、その後はゲーム内の架空の人物
  const pp = s.wx?.pol?.pp;
  if (pp) for (const [iso, offs] of Object.entries(pp.o)) for (const [o, of] of Object.entries(offs)) {
    if (!of || !['hos', 'hog', 'sec', 'cb'].includes(o)) continue;
    const p = pp.p[of.p];
    if (!p || p.s === 'u') continue;
    add({ kind: 'person', title: nameOf(p), sub: `${WORLD.find((d) => d.iso === iso)?.name ?? iso}・${officeTitle(iso, o as 'hos')}`, path: `/politics/p/${p.i}`, flag: flagEmoji(iso), extra: officeTitle(iso, o as 'hos'), boost: o === 'cb' ? 0 : 1 });
  }
  // v41.1：政党（主要な政党。ゲーム内で生まれた政党も）・企業グループ（頂点の会社）
  const pol = s.wx?.pol;
  if (pol) for (const pt of Object.values(pol.p)) {
    if (pt.bloc) continue;
    const cn = WORLD.find((d) => d.iso === pt.iso)?.name ?? pt.iso;
    add({ kind: 'party', title: pt.ja, sub: `${cn}・政党${pt.abbr ? `（${pt.abbr}）` : ''}・支持率 ${pt.sup.toFixed(1)}%（ゲーム内）`, path: `/politics/c/${pt.iso}`, flag: flagEmoji(pt.iso), extra: `${pt.abbr} ${pt.name ?? ''} ${cn} 政党 選挙`, boost: Math.min(2, pt.sup / 20) });
  }
  try {
    for (const gr of (g.corp?.groups() ?? []).slice(0, 200)) add({ kind: 'group', title: gr.nm, sub: `企業グループ・${gr.mega?.ok ? '巨大企業グループ' : '会社のまとまり'}`, path: `/groups/g/${gr.root}`, extra: 'グループ 子会社 親会社 持株会社 買収', boost: gr.mega?.ok ? 2 : 0.5 });
  } catch { /* 企業グループがないときは飛ばす */ }
  for (const n of s.news.slice(0, 120)) add({ kind: 'news', title: n.title, sub: `${Math.floor(n.day / 240) + 1}年目 ${Math.floor((n.day % 240) / 20) + 1}月${(n.day % 20) + 1}日${n.importance >= 2 ? '・重要' : ''}`, path: n.companies[0] && g.company(n.companies[0]) ? `/stock/${n.companies[0]}` : '/news', extra: n.body.slice(0, 80), boost: n.importance });
  for (const f of g.firm?.st.firms ?? []) add({ kind: 'firm', title: f.name, sub: f.state === 'active' ? '経営中の会社' : '過去の会社', path: `/firm/${f.id}`, extra: f.desc, boost: f.state === 'active' ? 7 : 0 });
  for (const d of SOLO_DEFS) add({ kind: 'solo', title: d.name, sub: '個人事業', path: '/solo', extra: d.desc, boost: 1 });
  for (const j of JOB_DEFS) add({ kind: 'job', title: j.name, sub: `職業・月給${Math.round(j.pay / 1e4)}万円〜・目標にしてルートを見る`, path: `/career/roadmap/goal/job:${j.id}`, boost: 1 });
  for (const c of COURSE_DEFS) add({ kind: 'course', title: c.name, sub: `講座・${c.hours}時間・${c.cost ? `${c.cost.toLocaleString()}円` : '無料'}`, path: `/learn/course/${c.id}`, extra: c.provider, boost: 0 });
  for (const c of CERT_DEFS) add({ kind: 'cert', title: c.name, sub: `資格・${c.body}`, path: '/learn/certs', boost: 1 });
  cache = { key, list: out };
  return out;
}

/** 探す。kinds を渡すとその種類だけ。結果は点数の高い順（種類ごとに最大 perKind 件） */
export function searchAll(g: Game, q: string, kinds: HitKind[] | null = null, perKind = 6): Hit[] {
  const toks = q.split(/[\s　]+/).map(norm).filter(Boolean);
  if (!toks.length) return [];
  const res: Hit[] = [];
  for (const e of entries(g)) {
    if (kinds && !kinds.includes(e.kind)) continue;
    let sc = 0;
    let ok = true;
    for (const t of toks) {
      if (e.a === t) sc += 100;
      else if (e.a.startsWith(t)) sc += 70;
      else if (e.a.includes(t)) sc += 50;
      else if (e.b.includes(t)) sc += 25;
      else { ok = false; break; }
    }
    if (!ok) continue;
    res.push({ kind: e.kind, title: e.title, sub: e.sub, path: e.path, icon: e.icon, flag: e.flag, score: sc + e.boost - e.a.length * 0.05 });
  }
  res.sort((a, b) => b.score - a.score);
  const count: Partial<Record<HitKind, number>> = {};
  return res.filter((h) => (count[h.kind] = (count[h.kind] ?? 0) + 1) <= perKind);
}
