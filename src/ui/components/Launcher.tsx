// 機能ランチャー・分類ハブ・横断検索・ページバー（v28 の情報設計）
// ・下部ナビのタブを押すと、その分類の「ハブ」（機能のグリッド＋要点の数字＋続きから）が開く
// ・詳細画面の上には「ページバー」（戻る・現在地・お気に入り・分類内の切り替え）
// ・「メニュー」は全機能のランチャー（検索・お気に入り・最近・よく使う・通知のある機能・分類）
// ・横断検索は上部の虫めがねからどの画面でも開ける（ボトムシート）
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Search, Star, X, LayoutGrid, Clock, Sparkles, Bell, ArrowRight, History as HistoryIcon, Plus, Check, SlidersHorizontal } from 'lucide-preact';
import { SIMPLE_SECTIONS, simpleGroups, simpleSectionOf, type SimpleSecId } from '../nav';
import { isSimple } from '../display';
import { ALL_ITEMS, NAV_GROUPS, SECTIONS, featureOf, itemByPath, parentOf, sectionOf, tierOf, titleOf, type NavItem, type SectionId } from '../nav';
import { backable, featureBadges, game, hrefOf, navigate, prevRoute, rev, route, searchOpen, toast, toastAct } from '../store';
import { uiPrefs, toggleFav, moveFav, restoreFav, isFav, frequent, favSuggestions, dismissSuggestion, rememberSearch, setUi } from '../prefs';
import { FILTERS, KIND_LABEL, searchAll, type Hit } from '../search';
import { cls } from '../format';
import { play } from '../../audio/sounds';

// ---------------------------------------------------------------- 部品

/** ボトムシート（スマホは下から、PCは中央）。Esc・背景のタップで閉じる。開いたら中にフォーカスを移し、閉じたら元へ戻す */
export function Sheet({ title, onClose, children, label, tall }: { title?: ComponentChildren; onClose: () => void; children: ComponentChildren; label: string; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k);
    requestAnimationFrame(() => { const f = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current; f?.focus(); });
    document.documentElement.classList.add('sheet-open');
    return () => { window.removeEventListener('keydown', k); document.documentElement.classList.remove('sheet-open'); opener?.focus?.(); };
  }, []);
  // body の直下に出す（上部バーなど transform を持つ親の中だと、画面に固定されずに親に合わせて動くため）
  return createPortal(
    <div class="ux-sheet-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={cls('ux-sheet', tall && 'tall')} role="dialog" aria-modal="true" aria-label={label} ref={ref} tabIndex={-1}>
        <div class="ux-sheet-grip" aria-hidden="true" />
        {title !== undefined && (
          <div class="ux-sheet-head"><h2>{title}</h2><button class="icon-btn" onClick={onClose} aria-label="閉じる"><X /></button></div>
        )}
        <div class="ux-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

type Feat = NavItem & { group?: string };

/** 機能のグリッド（アイコン＋名前、初心者向け表示では1行の説明つき）。通知のある機能には件数 */
export function FeatureGrid({ items, label, desc, onPick, edit, cols }: { items: Feat[]; label: string; desc?: boolean; onPick?: () => void; edit?: boolean; cols?: 3 | 4 }) {
  const badges = featureBadges.value;
  // かんたん表示：3列で1行の説明つき／詳細表示：4列でアイコンと名前だけ（たくさん並べる）
  const showDesc = desc ?? uiPrefs.value.mode === 'basic';
  return (
    <ul class={cls('fgrid', showDesc && 'with-desc', (cols === 3 || showDesc) && 'c3', edit && 'editing')} aria-label={label}>
      {items.map((it, i) => {
        const b = badges[it.path];
        const Icon = it.icon;
        return (
          <li key={it.path}>
            <a class="fcell" href={hrefOf(it.path)} onClick={(e) => { if (edit) { e.preventDefault(); return; } e.preventDefault(); play('ui.click'); onPick?.(); navigate(it.path); }}
              aria-label={`${it.label}${it.desc ? `：${it.desc}` : ''}${b ? `（対応が必要 ${b.n}件）` : ''}`}>
              <span class="fcell-ico"><Icon aria-hidden="true" />{b && <span class={cls('fbadge', b.urgent && 'urgent')} aria-hidden="true">{b.n > 9 ? '9+' : b.n}</span>}</span>
              <span class="fcell-lbl">{it.label}</span>
              {showDesc && it.desc && <span class="fcell-desc">{it.desc}</span>}
            </a>
            {edit && (
              <span class="fcell-move">
                <button class="icon-btn" disabled={i === 0} onClick={() => moveFav(it.path, -1)} aria-label={`${it.label}を前へ`}><ChevronLeft /></button>
                <button class="icon-btn" onClick={() => removeFav(it.path)} aria-label={`${it.label}をお気に入りから外す`}><X /></button>
                <button class="icon-btn" disabled={i === items.length - 1} onClick={() => moveFav(it.path, 1)} aria-label={`${it.label}を後ろへ`}><ChevronRight /></button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** お気に入りから外す（取り消しできる） */
export function removeFav(path: string) {
  const i = uiPrefs.value.favs.indexOf(path);
  if (i < 0) return;
  toggleFav(path);
  const it = itemByPath(path);
  toastAct(`「${it?.label ?? path}」をお気に入りから外しました`, { label: '取り消す', run: () => restoreFav(path, i) });
}
export function addFav(path: string) {
  if (isFav(path)) return;
  toggleFav(path);
  const it = itemByPath(path);
  toastAct(`「${it?.label ?? path}」をお気に入りに追加しました`, { label: '取り消す', run: () => { if (isFav(path)) toggleFav(path); } }, 'gold');
}

const feats = (paths: string[]): Feat[] => paths.map((p) => itemByPath(p)).filter((x) => !!x) as Feat[];

// ---------------------------------------------------------------- 横断検索

/** 横断検索（どの画面からでも開くボトムシート） */
export function SearchHost() {
  const q0 = searchOpen.value;
  if (q0 === null) return null;
  return <SearchSheet initial={q0} onClose={() => (searchOpen.value = null)} />;
}

const KIND_ORDER: Hit['kind'][] = ['feature', 'holding', 'firm', 'stock', 'country', 'news', 'job', 'course', 'cert', 'solo', 'setting'];
function SearchSheet({ initial, onClose }: { initial: string; onClose: () => void }) {
  rev.value;
  const [q, setQ] = useState(initial);
  const [f, setF] = useState('all');
  const [sel, setSel] = useState(0);
  const kinds = FILTERS.find((x) => x.id === f)?.kinds ?? null;
  const hits = useMemo(() => (q.trim() ? searchAll(game, q, kinds, f === 'all' ? 5 : 30) : []), [q, f, game.day]);
  useEffect(() => setSel(0), [q, f]);
  const open = (h: Hit) => { rememberSearch(q); onClose(); navigate(h.path); };
  const groups: { kind: Hit['kind']; hits: Hit[] }[] = [];
  for (const h of hits) { const g = groups.find((x) => x.kind === h.kind); if (g) g.hits.push(h); else groups.push({ kind: h.kind, hits: [h] }); }
  // 種類の並び：機能 → 保有・自分の会社 → 銘柄 → 国 → ニュース → 仕事・学習 → 設定（種類の中は一致の度合い順）
  groups.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const flat = groups.flatMap((g) => g.hits);
  const onKey = (e: KeyboardEvent) => {
    // 日本語入力の変換中の Enter は確定に使う（検索を実行しない）
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(flat.length - 1, x + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
    else if (e.key === 'Enter' && flat[sel]) { e.preventDefault(); open(flat[sel]); }
  };
  const recent = uiPrefs.value.searches;
  const sugg = ['積立', 'ローン', '配当', '起業', '為替', '講座', '転職', 'アメリカ'];
  let idx = -1;
  return (
    <Sheet label="横断検索" onClose={onClose} tall>
      <div class="gs">
        <label class="gs-input">
          <Search aria-hidden="true" />
          <input data-autofocus type="search" enterKeyHint="search" autoComplete="off" placeholder="機能・銘柄・国・ニュース・講座を検索" value={q}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} onKeyDown={onKey} aria-label="ゲーム内を検索" aria-controls="gs-results" />
          {q && <button class="icon-btn" onClick={() => setQ('')} aria-label="入力を消す"><X /></button>}
          <button class="btn sm ghost gs-close" onClick={onClose}>閉じる</button>
        </label>
        <div class="gs-filters seg" role="group" aria-label="検索する種類">
          {FILTERS.map((x) => <button class={cls(f === x.id && 'on')} aria-pressed={f === x.id} onClick={() => setF(x.id)}>{x.label}</button>)}
        </div>
        <div id="gs-results" class="gs-results" role="listbox" aria-label="検索結果">
          {!q.trim() ? (
            <div class="gs-empty">
              {recent.length > 0 && <><h3 class="gs-h"><HistoryIcon aria-hidden="true" />最近の検索</h3><div class="chips">{recent.map((x) => <button class="chip" onClick={() => setQ(x)}>{x}</button>)}</div></>}
              <h3 class="gs-h"><Sparkles aria-hidden="true" />よく探される言葉</h3>
              <div class="chips">{sugg.map((x) => <button class="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
              <p class="tiny sub">ひらがな・カタカナ・英字のどれでも探せます。空白で区切ると、すべての言葉を含むものだけを出します。</p>
            </div>
          ) : flat.length === 0 ? (
            <div class="gs-empty" role="status">
              <p><b>「{q}」は見つかりませんでした。</b></p>
              <p class="small sub">言葉を短くするか、別の言い方を試してください（例：「借入」→「ローン」、「株」→「銘柄」）。種類を「すべて」に戻すと広く探せます。</p>
              <div class="chips">{sugg.slice(0, 5).map((x) => <button class="chip" onClick={() => { setQ(x); setF('all'); }}>{x}</button>)}</div>
            </div>
          ) : groups.map((g) => (
            <section class="gs-group">
              <h3 class="gs-h">{KIND_LABEL[g.kind]}</h3>
              <ul>
                {g.hits.map((h) => { idx++; const on = idx === sel; const I = h.icon; return (
                  <li><a class={cls('gs-hit', on && 'on')} role="option" aria-selected={on} href={hrefOf(h.path)} onClick={(e) => { e.preventDefault(); open(h); }}>
                    <span class="gs-ico" aria-hidden="true">{h.flag ? <span class="gs-flag">{h.flag}</span> : I ? <I /> : <ArrowRight />}</span>
                    <span class="gs-t"><b>{h.title}</b>{h.sub && <small>{h.sub}</small>}</span>
                    <ChevronRight aria-hidden="true" />
                  </a></li>
                ); })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/** 検索を開くボタン（上部バー・ランチャー） */
export function SearchButton({ big }: { big?: boolean }) {
  return big ? (
    <button class="ux-searchbar" onClick={() => (searchOpen.value = '')} aria-label="ゲーム内を検索（機能・銘柄・国・ニュース・講座）">
      <Search aria-hidden="true" /><span>銘柄・機能を検索</span><kbd class="ux-kbd" aria-hidden="true">/</kbd>
    </button>
  ) : <button class="icon-btn tb-search" onClick={() => (searchOpen.value = '')} aria-label="検索（/ または Ctrl+K）" title="検索（/ または Ctrl+K）"><Search /></button>;
}

// ---------------------------------------------------------------- ページバー

/** 詳細画面の上部：戻る・現在地・お気に入り・分類内の切り替え（スマホ）。PCは戻る先があるときだけ */
export function PageBar() {
  const cur = route.value;
  uiPrefs.value;
  const [sheet, setSheet] = useState(false);
  useEffect(() => setSheet(false), [cur]);
  if (cur === '/' || cur === '/more' || cur.startsWith('/hub/')) return null;
  const simple = isSimple();
  const sec = sectionOf(cur);
  // シンプル表示は5分類（ホーム／投資／経営／資産／その他）で戻る先と切り替えシートを作る
  const ssec = simpleSectionOf(cur);
  const secDef = simple ? SIMPLE_SECTIONS.find((x) => x.id === ssec)! : SECTIONS.find((x) => x.id === sec)!;
  const par = parentOf(cur);
  // v41.1：アプリの中で移動してきたときは、直前の画面へ戻る（Z の投稿 → 銘柄 → 戻ると Z の同じ位置）。
  // 直接開いたとき（共有したURL・お気に入り・通知）は、一覧（親の画面）か分類のハブへ
  const prev = prevRoute();
  const back = prev && prev !== cur ? { path: prev, label: routeLabel(prev) } : par ?? { path: secDef.path, label: secDef.label };
  // 一覧から入る詳細画面（銘柄・会社・国など）では、☆は画面の中のもの（銘柄のお気に入りなど）を使う
  const feat = par ? null : featureOf(cur);
  const fav = feat ? isFav(feat) : false;
  const title = titleOf(cur);
  return (
    <>
      <div class="pagebar">
        <button class="pb-back" onClick={() => (prev && prev !== cur ? history.back() : navigate(back.path))} aria-label={`${back.label}に戻る`}><ChevronLeft aria-hidden="true" /><span>{back.label}</span></button>
        <span class="pb-here" aria-hidden="true">{title !== back.label && title}</span>
        {feat && <button class={cls('icon-btn pb-fav', fav && 'on')} aria-pressed={fav} aria-label={fav ? `${title}をお気に入りから外す` : `${title}をお気に入りに追加`} onClick={() => (fav ? removeFav(feat) : addFav(feat))}><Star /></button>}
        <button class="icon-btn pb-switch" onClick={() => setSheet(true)} aria-label={`${secDef.label}のほかの機能`} aria-haspopup="dialog"><LayoutGrid /></button>
      </div>
      {sheet && (simple ? <SimpleSectionSheet sec={ssec} onClose={() => setSheet(false)} /> : <SectionSheet sec={sec} onClose={() => setSheet(false)} />)}
    </>
  );
}

/** 戻る先の名前（銘柄・会社は名前、ほかは画面の名前） */
export function routeLabel(path: string): string {
  const p = path.split('/').filter(Boolean);
  try {
    if (p[0] === 'stock' && p[1]) { const c = game.company(p[1]); if (c) return c.name; }
    if (p[0] === 'firm' && p[1] && p[1] !== 'new') { const f = game.firm?.firm(p[1]); if (f) return f.name; }
  } catch { /* 名前が分からなければ画面の名前 */ }
  if (path === '/') return 'ホーム';
  if (path.startsWith('/hub/') || path === '/more') return titleOf(path);
  return titleOf(path);
}

/** 分類のほかの機能へ移るシート（今いる画面を離れずに一覧を見る） */
function SectionSheet({ sec, onClose }: { sec: SectionId; onClose: () => void }) {
  const secDef = SECTIONS.find((x) => x.id === sec)!;
  const groups = NAV_GROUPS.filter((g) => g.section === sec);
  return (
    <Sheet label={`${secDef.label}の機能`} title={`${secDef.label}の機能`} onClose={onClose}>
      {groups.map((g) => (
        <section class="hub-grp">
          <h3 class="hub-h">{g.label}</h3>
          <FeatureGrid label={g.label} items={g.items.filter((it) => tierOf(it) < 3 || uiPrefs.value.mode === 'detail')} desc={false} onPick={onClose} />
        </section>
      ))}
      <div class="row" style={{ gap: 8, marginTop: 8 }}>
        <a class="btn block" href={hrefOf(secDef.path)} onClick={onClose}><LayoutGrid />{secDef.label}のトップ</a>
        <button class="btn block" onClick={() => { onClose(); searchOpen.value = ''; }}><Search />検索</button>
      </div>
    </Sheet>
  );
}

/** シンプル表示の分類のほかの機能（主な機能とふつうの機能。専門的な機能は分類のページの「詳しい機能」） */
function SimpleSectionSheet({ sec, onClose }: { sec: SimpleSecId; onClose: () => void }) {
  const secDef = SIMPLE_SECTIONS.find((x) => x.id === sec)!;
  const groups = sec === 'home' ? [] : simpleGroups(sec);
  return (
    <Sheet label={`${secDef.label}の機能`} title={`${secDef.label}の機能`} onClose={onClose}>
      {groups.map((g) => {
        const items = g.items.filter((it) => tierOf(it) < 3);
        return items.length ? (
          <section class="hub-grp">
            <h3 class="hub-h">{g.label}</h3>
            <FeatureGrid label={g.label} items={items} desc={false} onPick={onClose} />
          </section>
        ) : null;
      })}
      <div class="row" style={{ gap: 8, marginTop: 8 }}>
        <a class="btn block" href={hrefOf(secDef.path)} onClick={onClose}><LayoutGrid />{secDef.label}のトップ</a>
        <button class="btn block" onClick={() => { onClose(); searchOpen.value = ''; }}><Search />検索</button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- 分類ハブ

/** 分類ごとに最後に開いた画面（ハブの「続きから」） */
export const lastIn: Partial<Record<SectionId, string>> = {};

export function SectionHub({ sec, summary, footer }: { sec: SectionId; summary?: ComponentChildren; footer?: ComponentChildren }) {
  rev.value;
  const ui = uiPrefs.value;
  const secDef = SECTIONS.find((x) => x.id === sec)!;
  const [more, setMore] = useState(false);
  const groups = NAV_GROUPS.filter((g) => g.section === sec);
  const last = lastIn[sec];
  const lastTitle = last && last !== secDef.path ? titleOf(last) : null;
  const detail = ui.mode === 'detail';
  const mainItems = groups.flatMap((g) => g.items.filter((it) => tierOf(it) === 1 && it.path !== '/').map((it) => ({ ...it, group: g.label })));
  const adv = groups.flatMap((g) => g.items.filter((it) => tierOf(it) === 3).map((it) => ({ ...it, group: g.label })));
  return (
    <div class="stack hub">
      <div class="hub-head">
        <div><h1>{secDef.label}</h1><p class="small sub">{secDef.desc}</p></div>
        <ModeSwitch />
      </div>
      {lastTitle && <a class="hub-cont" href={hrefOf(last!)}><HistoryIcon aria-hidden="true" /><span>続きから：<b>{lastTitle}</b></span><ChevronRight aria-hidden="true" /></a>}
      <section class="panel hub-sec hub-main">
        <h2 class="hub-h">主な機能</h2>
        <FeatureGrid label={`${secDef.label}の主な機能`} items={mainItems} />
      </section>
      {groups.map((g) => {
        const items = g.items.filter((it) => tierOf(it) !== 1 && (detail || tierOf(it) < 3));
        if (!items.length) return null;
        return (
          <section class="panel hub-sec">
            <h2 class="hub-h">{g.label}</h2>
            <FeatureGrid label={g.label} items={items} />
          </section>
        );
      })}
      {!detail && adv.length > 0 && (
        <section class="panel hub-sec">
          <button class="hub-more" aria-expanded={more} onClick={() => setMore(!more)}>
            <SlidersHorizontal aria-hidden="true" /><span><b>詳しい機能（{adv.length}）</b><small class="sub">{adv.slice(0, 4).map((x) => x.label).join('・')}…</small></span>{more ? <ChevronUp /> : <ChevronDown />}
          </button>
          {more && <FeatureGrid label="詳しい機能" items={adv} />}
        </section>
      )}
      {summary}
      {footer}
    </div>
  );
}

/** 初心者向け表示・詳細表示の切り替え */
export function ModeSwitch() {
  const m = uiPrefs.value.mode;
  return (
    <div class="seg ux-mode" role="group" aria-label="表示の詳しさ">
      <button class={cls(m === 'basic' && 'on')} aria-pressed={m === 'basic'} onClick={() => setUi({ mode: 'basic' })}>かんたん</button>
      <button class={cls(m === 'detail' && 'on')} aria-pressed={m === 'detail'} onClick={() => setUi({ mode: 'detail' })}>詳細</button>
    </div>
  );
}

// ---------------------------------------------------------------- ショートカット（ホーム・メニュー）

/** お気に入りの機能（並べ替え・外す）と、よく使う機能の追加の提案 */
export function Favorites({ title = 'お気に入り', compact }: { title?: string; compact?: boolean }) {
  const ui = uiPrefs.value;
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const list = feats(ui.favs);
  const sugg = favSuggestions();
  return (
    <section class="panel ux-favs">
      <div class="panel-head">
        <h2><Star aria-hidden="true" />{title}</h2>
        <span class="row" style={{ gap: 6 }}>
          <button class="btn sm ghost" onClick={() => setAdding(true)}><Plus />追加</button>
          {list.length > 1 && <button class={cls('btn sm', edit ? 'gold' : 'ghost')} aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? <><Check />完了</> : '並べ替え'}</button>}
        </span>
      </div>
      <div class="panel-body">
        {list.length ? <FeatureGrid label={title} items={list} edit={edit} desc={compact ? false : undefined} /> : <p class="small sub">よく使う機能を登録すると、ここから1回で開けます。各画面の上の ☆ でも登録できます。</p>}
        {!edit && sugg.length > 0 && (
          <div class="ux-sugg">
            <span class="small sub"><Sparkles aria-hidden="true" />よく使う機能：</span>
            {sugg.map((p) => { const it = itemByPath(p); return it ? <span class="chip ux-sugg-chip"><button class="link" onClick={() => addFav(p)} aria-label={`${it.label}をお気に入りに追加`}><Plus />{it.label}</button><button class="link" onClick={() => dismissSuggestion(p)} aria-label={`${it.label}の提案を閉じる`}><X /></button></span> : null; })}
          </div>
        )}
      </div>
      {adding && <AddFavSheet onClose={() => setAdding(false)} />}
    </section>
  );
}

function AddFavSheet({ onClose }: { onClose: () => void }) {
  uiPrefs.value;
  const [q, setQ] = useState('');
  const list = ALL_ITEMS.filter((it) => it.path !== '/' && (!q || (it.label + (it.desc ?? '') + (it.keys ?? '') + it.group).includes(q)));
  return (
    <Sheet label="お気に入りに追加" title="お気に入りに追加" onClose={onClose} tall>
      <input class="input" type="search" placeholder="機能の名前で絞り込む" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="機能の名前で絞り込む" data-autofocus />
      <ul class="ux-addlist">
        {list.map((it) => { const on = isFav(it.path); const I = it.icon; return (
          <li><button class={cls('ux-addrow', on && 'on')} aria-pressed={on} onClick={() => (on ? removeFav(it.path) : addFav(it.path))}>
            <I aria-hidden="true" /><span class="grow"><b>{it.label}</b><small class="sub">{it.group}{it.desc ? `・${it.desc}` : ''}</small></span>{on ? <Check aria-label="登録済み" /> : <Plus aria-hidden="true" />}
          </button></li>
        ); })}
      </ul>
    </Sheet>
  );
}

/** 最近使った機能・よく使う機能（自動） */
export function RecentFeatures({ n = 8 }: { n?: number }) {
  const ui = uiPrefs.value;
  const rec = feats(ui.recent).slice(0, n);
  if (!rec.length) return null;
  return (
    <section class="panel">
      <div class="panel-head"><h2><Clock aria-hidden="true" />最近使った機能</h2></div>
      <div class="panel-body"><FeatureGrid label="最近使った機能" items={rec} desc={false} /></div>
    </section>
  );
}

// ---------------------------------------------------------------- メニュー（全機能のランチャー）

export function LauncherPage() {
  rev.value;
  const ui = uiPrefs.value;
  const badges = featureBadges.value;
  const freq = feats(frequent(8)).filter((x) => !ui.favs.includes(x.path));
  const alerts = feats(Object.keys(badges)).filter((x) => badges[x.path]?.n > 0);
  return (
    <div class="stack launcher">
      <div class="hub-head"><div><h1>メニュー</h1><p class="small sub">すべての機能・検索・お気に入り</p></div><ModeSwitch /></div>
      <SearchButton big />
      {alerts.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2><Bell aria-hidden="true" />対応が必要な機能</h2></div>
          <div class="panel-body"><FeatureGrid label="対応が必要な機能" items={alerts} desc={false} /></div>
        </section>
      )}
      <Favorites compact />
      <h2 class="launch-h">分類から探す</h2>
      {/* 下部ナビにない分類（娯楽・記録・設定）を先に。ほかの分類は主な機能だけを並べ、「すべて」でハブへ */}
      {NAV_GROUPS.filter((g) => g.section === 'more').map((g) => (
        <section class="panel launch-sec">
          <div class="panel-head"><h2>{g.label}</h2></div>
          <div class="panel-body"><FeatureGrid label={g.label} desc={false} items={g.items.filter((it) => ui.mode === 'detail' || tierOf(it) < 3)} /></div>
        </section>
      ))}
      {SECTIONS.filter((s) => s.id !== 'more').map((s) => {
        const items = NAV_GROUPS.filter((g) => g.section === s.id).flatMap((g) => g.items).filter((it) => tierOf(it) === 1 && it.path !== '/');
        return (
          <section class="panel launch-sec">
            <div class="panel-head"><h2>{s.label}</h2>{s.id !== 'home' && <a class="link" href={hrefOf(s.path)}>すべて<ArrowRight aria-hidden="true" /></a>}</div>
            <div class="panel-body"><FeatureGrid label={s.label} desc={false} items={items} /></div>
          </section>
        );
      })}
      <RecentFeatures />
      {freq.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2><Sparkles aria-hidden="true" />よく使う機能</h2></div>
          <div class="panel-body"><FeatureGrid label="よく使う機能" items={freq} desc={false} /></div>
        </section>
      )}
    </div>
  );
}

/** 「/」キーで検索を開く（入力中は除く） */
export function useSearchKey() {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // 日本語の変換中は何もしない
      if (e.isComposing || e.keyCode === 229) return;
      // Ctrl+K／⌘K はどこからでも（入力欄の中でも）検索を開く。「/」は入力欄の外だけ
      const ck = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
      if (!ck && (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey)) return;
      if (!ck && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (searchOpen.value !== null) return;
      e.preventDefault(); searchOpen.value = '';
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
}
