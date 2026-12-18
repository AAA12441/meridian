// 国家運営モード：専用の画面の枠（上部の常設表示・左の8分野・中央・右の報告・下のニュース・判断の画面）
// 人生モード・無限モードの画面（下部ナビ・サイドバー・チャット・判断カード・検索）は、このモードでは描かない
import { useEffect, useState } from 'preact/hooks';
import { Pause, Play, FastForward, Save, LogOut, PanelRight, Newspaper, Landmark, Handshake, Shield, BarChart3, AlertTriangle, BookOpen, X, Swords, Radar } from 'lucide-preact';
import { N, activeWars, sideOf, nm } from '../../engine/nation/core';
import { stageOf } from '../../engine/nation/content';
import { advice, voices } from '../../engine/nation/view';
import type { Pending } from '../../engine/nation/types';
import { navigate, hrefOf, route, tabInactive } from '../store';
import { cls } from '../format';
import { Flag, GLOSSARY, NModal, Tens, money, people, smoney, ymText } from './parts';
import { act, advance, nauto, nbusy, ndirty, nprogress, npref, nrev, ntoasts, saveNation, setAuto, setPref, sim, stopAuto, backupNow, closeNation, ntoast, nslot } from './nstore';
import { MuteButton } from './audioBridge';
import { HomePage } from './pages/Home';
import { DomesticPage } from './pages/Domestic';
import { FinancePage } from './pages/Finance';
import { PeoplePage } from './pages/People';
import { BuildPage } from './pages/Build';
import { DiplomacyPage } from './pages/Diplomacy';
import { StatsPage } from './pages/Stats';
import { WarPage } from './pages/War';
import { ArmsPage } from './pages/Arms';
import { InteriorPage } from './pages/Interior';
import { currentWar } from '../../engine/nation/warview';

/** v37：ナビは5項目（参戦しているあいだだけ先頭に「戦争」）。以前の画面の URL はそのまま使える */
export const CATS = [
  { k: 'home', name: '司令部', icon: Radar }, { k: 'arms', name: '軍備', icon: Shield }, { k: 'dip', name: '外交', icon: Handshake }, { k: 'interior', name: '内政', icon: Landmark }, { k: 'stats', name: '記録', icon: BarChart3 },
] as const;
const WAR_CAT = { k: 'war', name: '戦争', icon: Swords } as const;
/** 以前の分野（URL は残す）→ いまのナビの項目 */
const LEGACY: Record<string, string> = { security: 'arms', domestic: 'interior', finance: 'interior', people: 'interior', build: 'interior' };
const LEGACY_NAME: Record<string, string> = { domestic: '政策・閣僚・選挙', finance: '税・予算・国債', people: '国民', build: '技術・建設' };
export const go = (p: string) => navigate(`/nation/play/${p}`);
export const href = (p: string) => hrefOf(`/nation/play/${p}`);

export function Shell({ path }: { path: string[] }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const page = path[0] === 'war' || LEGACY[path[0]] || CATS.some((c) => c.k === path[0]) ? path[0] : 'home';
  const cat = LEGACY[page] ?? page;
  const [right, setRight] = useState(false);
  const [exit, setExit] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [gloss, setGloss] = useState(false);
  const [later, setLater] = useState<number | null>(null);
  const wars = activeWars(s).filter((w) => sideOf(w, s.player));
  const bal = n.fin.rev - n.fin.exp;
  const pend = s.pending[0];
  const showPend = pend && later !== pend.id;
  const lastNews = s.news[s.news.length - 1];
  const stopped = !sim!.canAdvance();
  const cats = wars.length ? [WAR_CAT, ...CATS] : CATS;
  // 参戦が決まったら、必須の判断を済ませたあとに戦争の画面を一度だけ開く（以後は強制的に戻さない）
  const newWar = !s.pending.length ? wars.find((w) => !(s.ui?.opened ?? []).includes(w.id)) : undefined;
  useEffect(() => {
    if (!newWar) return;
    const ui = (s.ui ??= {});
    (ui.opened ??= []).push(newWar.id);
    if (ui.opened.length > 40) ui.opened.splice(0, ui.opened.length - 40);
    ui.war = newWar.id;
    go(`war/${newWar.id}`);
  }, [newWar?.id]);
  const warHref = () => { const w = currentWar(s); return href(w ? `war/${w.id}` : 'war'); };
  // 空白キー：1か月進める／自動進行を止める（入力欄・確認の画面では効かない）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== ' ' || e.repeat || (t && /INPUT|SELECT|TEXTAREA|BUTTON|A/.test(t.tagName)) || document.querySelector('.nov')) return;
      e.preventDefault();
      if (nauto.value) stopAuto(); else advance(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const leave = async (save: boolean) => {
    if (save && !(await saveNation())) return;
    if (!save && ndirty.value) await backupNow('保存せずに移動する直前（自動）');
    setExit(false); closeNation(); navigate('/nation');
  };
  return (
    <div class={cls('nshell', wars.length > 0 && 'war', right && 'right-open', page === 'war' && 'focus')}>
      <header class="ntop">
        <a class="ntop-id" href={href('home')} title="司令部へ"><Flag n={n} size={24} /><span><b>{n.name}</b><small>{ymText(s.m)}{wars.length ? '・戦時' : s.wd >= 60 ? '・危機' : ''}</small></span></a>
        <div class="ntop-stats" role="group" aria-label="国の状況">
          <a href={href('interior')} class="ntop-s"><span>国庫</span><b class="num">{money(n.treasury)}</b></a>
          <a href={href('finance')} class="ntop-s"><span>月の収支</span><b class={cls('num', bal >= 0 ? 'up' : 'down')}>{smoney(bal)}</b></a>
          <a href={href('people')} class="ntop-s ntop-pop"><span>人口</span><b class="num">{people(n.pop)}</b></a>
          <a href={href('interior')} class="ntop-s"><span>支持率</span><b class={cls('num', n.approval < 40 && 'down')}>{n.approval.toFixed(0)}%</b></a>
          <a href={href('dip')} class="ntop-s"><span>世界緊張度</span><b class="num">{s.wd.toFixed(0)}<small>{stageOf(s.wd).mark}{stageOf(s.wd).name}</small></b></a>
        </div>
        <div class="ntop-time" role="group" aria-label="時間の操作">
          <button class={cls('btn sm', !nauto.value && 'on')} aria-pressed={!nauto.value} onClick={() => stopAuto()} title="停止"><Pause /><span class="lbl">停止</span></button>
          <button class="btn sm gold" disabled={stopped || !!nprogress.value || tabInactive.value} onClick={() => { stopAuto(); advance(1); }} title="1か月進める（空白キー）"><Play /><span>1か月</span></button>
          {[3, 6, 12].map((k) => <button class="btn sm nwide" disabled={stopped || !!nprogress.value} onClick={() => { stopAuto(); advance(k); }}>{k === 12 ? '1年' : `${k}か月`}</button>)}
          <button class={cls('btn sm', !!nauto.value && 'on')} aria-pressed={!!nauto.value} disabled={stopped} onClick={() => (nauto.value ? setAuto(nauto.value === 1200 ? 500 : nauto.value === 500 ? 200 : 0) : setAuto(1200))} title="自動進行（押すたびに速く、3回目で停止）"><FastForward /><span class="lbl">{nauto.value ? (nauto.value === 1200 ? '自動 ×1' : nauto.value === 500 ? '自動 ×2' : '自動 ×5') : '自動'}</span></button>
        </div>
        <div class="ntop-sys">
          <button class="icon-btn" onClick={() => setGloss(true)} aria-label="用語の説明" title="用語の説明"><BookOpen /></button>
          <MuteButton />
          <button class={cls('icon-btn', ndirty.value && 'dirty')} disabled={nbusy.value} onClick={async () => { if (await saveNation()) ntoast(`国家${nslot.value}に保存しました`, 'pos'); }} aria-label={ndirty.value ? '保存する（保存していない変更があります）' : '保存する'} title={ndirty.value ? '保存していない変更があります' : '保存済み'}><Save /></button>
          <button class="icon-btn nright-t" aria-pressed={right} onClick={() => setRight(!right)} aria-label="報告・要対応・国民の声を開閉"><PanelRight />{s.pending.length > 0 && <i class="ndot" />}</button>
          <button class="icon-btn" onClick={() => { stopAuto(); if (ndirty.value) setExit(true); else void leave(false); }} aria-label="入口へ戻る" title="入口へ戻る"><LogOut /></button>
        </div>
      </header>
      {nprogress.value && <div class="nprog" role="progressbar" aria-valuemin={0} aria-valuemax={nprogress.value.total} aria-valuenow={nprogress.value.done}><i style={{ width: `${(nprogress.value.done / nprogress.value.total) * 100}%` }} /></div>}
      {wars.length > 0 && <div class="nwarbar" role="status"><AlertTriangle aria-hidden="true" /><span>戦時：</span>{wars.map((w) => <a href={href(`war/${w.id}`)}>{w.name}（{s.m - w.start}か月目{w.truce !== null ? '・停戦中' : ''}）</a>)}<span class="sub">戦争疲弊 {n.exh.toFixed(0)}</span></div>}
      <nav class="nnav" aria-label="分野">
        {cats.map((c) => <a href={c.k === 'war' ? warHref() : href(c.k)} class={cls('nnav-i', cat === c.k && 'on', c.k === 'war' && 'war')} aria-current={cat === c.k ? 'page' : undefined} data-nav={c.k}><c.icon aria-hidden="true" /><span>{c.name}</span>{c.k === 'war' && wars.length > 1 && <i class="ncount">{wars.length}</i>}</a>)}
      </nav>
      <main class="nmain" id="nmain">
        {s.tut && !s.tut.done && <Tutorial />}
        {LEGACY_NAME[page] && <p class="ncrumb"><a href={href('interior')}>内政</a> <span aria-hidden="true">›</span> 詳細設定：{LEGACY_NAME[page]}</p>}
        {page === 'home' && <HomePage />}
        {page === 'war' && <WarPage id={path[1]} tab={path[2]} />}
        {page === 'arms' && <ArmsPage tab={path[1]} sub={path[2]} />}
        {page === 'security' && <ArmsPage tab="stock" />}
        {page === 'interior' && <InteriorPage />}
        {page === 'domestic' && <DomesticPage sub={path[1]} />}
        {page === 'finance' && <FinancePage />}
        {page === 'people' && <PeoplePage id={path[1]} />}
        {page === 'build' && <BuildPage />}
        {page === 'dip' && <DiplomacyPage id={path[1]} sub={path[2]} />}
        {page === 'stats' && <StatsPage sub={path[1]} />}
      </main>
      <aside class="nright" aria-label="報告・要対応・国民の声">
        <button class="icon-btn nright-x" onClick={() => setRight(false)} aria-label="閉じる"><X /></button>
        <RightPanel onOpen={(id) => { setLater(null); void id; }} />
      </aside>
      <footer class="nnews">
        <button class="nnews-b" onClick={() => setNewsOpen(true)} aria-label="ニュースの一覧を開く"><Newspaper aria-hidden="true" />{lastNews ? <span><small>{ymText(lastNews.m)}</small>{lastNews.t}</span> : <span>ニュースはまだありません</span>}</button>
        <span class="nnews-fic" title="国名・統計は実在の国のもの。ゲーム開始後の出来事・指導者・戦争はすべて架空">架空の出来事</span>
      </footer>
      {showPend && <PendingModal p={pend} onLater={() => setLater(pend.id)} />}
      {pend && !showPend && <button class="npend-fab" onClick={() => setLater(null)}><AlertTriangle />判断が必要です：{pend.title}</button>}
      {newsOpen && <NewsModal onClose={() => setNewsOpen(false)} />}
      {gloss && <NModal title="用語の説明" onClose={() => setGloss(false)} wide><dl class="ngloss">{GLOSSARY.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl></NModal>}
      {exit && <NModal title="保存していない変更があります" onClose={() => setExit(false)} foot={<><button class="btn" data-safe onClick={() => setExit(false)}>キャンセル</button><button class="btn" onClick={() => leave(false)}>保存せず移動</button><button class="btn gold" onClick={() => leave(true)}>保存して移動</button></>}><p>国家運営の入口に戻ります。保存せずに移動すると、最後に保存した時点に戻ります（念のため、いまの状態は世代バックアップに残します）。</p></NModal>}
      <div class="ntoasts" role="status" aria-live="polite">{ntoasts.value.map((t) => <div class={`ntoast ${t.tone}`} onClick={() => { ntoasts.value = ntoasts.value.filter((x) => x.id !== t.id); }} title="押すと閉じます"><b>{t.text}</b>{t.why?.map((w) => <small>{w}</small>)}</div>)}</div>
      {tabInactive.value && <div class="nov"><div class="nmodal"><div class="nmodal-b"><h2>別のタブで開かれています</h2><p class="small">このタブでは時間の進行と保存を止めました。</p><button class="btn gold" onClick={() => location.reload()}>このタブで続ける</button></div></div></div>}
    </div>
  );
}

function RightPanel({ onOpen }: { onOpen: (id: number) => void }) {
  nrev.value;
  const s = sim!.s;
  const adv = advice(s), vs = voices(s);
  return (
    <>
      <section class="nrp">
        <h2>要対応の案件</h2>
        {s.pending.length ? s.pending.map((p) => <button class="nrp-pend" onClick={() => onOpen(p.id)}><AlertTriangle aria-hidden="true" /><span><b>{p.title}</b><small>判断するまで時間は進みません</small></span></button>) : <p class="small sub">いま判断が必要な案件はありません。</p>}
      </section>
      <section class="nrp">
        <h2>閣僚の報告</h2>
        {adv.slice(0, 6).map((a) => <a class={`nrp-adv lv${a.lv}`} href={href(a.go)}><span class="nrp-who"><span aria-hidden="true">{a.lv === 3 ? '‼' : a.lv === 2 ? '！' : '・'}</span>{a.who}</span><span>{a.t}</span>{a.fix && <small>改善案：{a.fix}</small>}</a>)}
      </section>
      <section class="nrp">
        <h2>国民の声</h2>
        {vs.slice(0, 5).map((v) => <p class={`nrp-voice ${v.tone}`}><span aria-hidden="true">{v.tone === 'pos' ? '＋' : v.tone === 'neg' ? '−' : '・'}</span>「{v.t}」<small>{v.name}（{v.job}）</small></p>)}
        <a class="small" href={href('people')}>国民の一覧へ</a>
      </section>
    </>
  );
}

function PendingModal({ p, onLater }: { p: Pending; onLater: () => void }) {
  nrev.value;
  const s = sim!.s;
  const [res, setRes] = useState<null | { ok: boolean; msg: string; why?: string[] }>(null);
  if (res) return <NModal title={p.title} lock foot={<button class="btn gold" data-safe onClick={() => setRes(null)}>閉じる</button>}><p class={res.ok ? '' : 'form-err'}>{res.msg}</p>{res.why?.map((w) => <p class="small sub">{w}</p>)}</NModal>;
  return (
    <NModal title={<>{p.from && <Flag n={N(s, p.from)} size={18} />} {p.title}</>} lock wide foot={<button class="btn" data-safe onClick={onLater}>あとで判断する（画面を見る）</button>}>
      <p class="tiny sub">{ymText(p.m)}{p.from ? `・${nm(s, p.from)}` : ''}・判断するまで時間は進みません</p>
      {p.body.map((b) => <p class="small">{b}</p>)}
      {p.from && p.kind !== 'election' && <p class="small"><a href={href(`dip/${p.from}`)} onClick={onLater}>{nm(s, p.from)}の外交の画面を見る</a>{p.war !== undefined && <>　<a href={href(`war/${p.war}`)} onClick={onLater}>戦争の画面を見る</a></>}</p>}
      <div class="npend-opts">
        {p.opts.map((o) => <button class={cls('npend-opt', o.danger && 'danger')} onClick={() => { const r = act(() => sim!.resolve(p.id, o.k), true); if (r.msg) setRes(r); if (p.kind === 'fallen' || (p.kind === 'election' && o.k === 'records')) go('stats/leaders'); }}><b>{o.danger && <span aria-hidden="true">⚠ </span>}{o.label}</b>{o.note && <small>{o.note}</small>}</button>)}
      </div>
    </NModal>
  );
}

function NewsModal({ onClose }: { onClose: () => void }) {
  nrev.value;
  const s = sim!.s;
  const [cat, setCat] = useState('all');
  const list = s.news.filter((x) => cat === 'all' || x.cat === cat || (cat === 'big' && x.lv === 3)).slice(-120).reverse();
  return (
    <NModal title="ニュースと直近の変化" onClose={onClose} wide>
      <div class="seg" role="group" aria-label="絞り込み" style={{ marginBottom: 10 }}>{[['all', 'すべて'], ['big', '速報'], ['war', '戦争'], ['dip', '外交'], ['eco', '経済'], ['pol', '政治'], ['soc', '社会']].map(([k, t]) => <button class={cat === k ? 'on' : ''} aria-pressed={cat === k} onClick={() => setCat(k)}>{t}</button>)}</div>
      <p class="tiny sub" style={{ margin: '0 0 8px' }}>国名・統計は実在の国のものですが、ゲームを始めた後の出来事・ニュース・指導者・戦争はすべて架空です。</p>
      <ul class="nnews-l">{list.map((x) => <li class={`lv${x.lv}`}><small>{ymText(x.m)}</small><span>{x.t}</span></li>)}{!list.length && <li><span class="sub">該当するニュースはありません</span></li>}</ul>
    </NModal>
  );
}

/** チュートリアル：外交だけで危機を緩和する */
function Tutorial() {
  nrev.value;
  const s = sim!.s, r = s.tut!.rival!;
  const v = s.bi[Object.keys(s.bi).find((k) => k.split('-').includes(r) && k.split('-').includes(s.player))!] ?? 0;
  const steps: [string, boolean][] = [
    [`「外交」で${nm(s, r)}を開き、緊張の原因と内訳を見る`, route.value.includes(`/dip/${r}`) || s.tut!.step >= 1],
    ['使節を派遣する（評価と信頼が上がる）', s.cd[`envoy:${s.player}:${r}`] !== undefined],
    ['首脳会談を行う（成功すると二国間 −8）', s.cd[`summit:${s.player}:${r}`] !== undefined],
    ['二国間緊張度を60（危機）未満に下げる', v < 60],
  ];
  if (steps[0][1] && s.tut!.step < 1) s.tut!.step = 1;
  const all = steps.every((x) => x[1]);
  return (
    <section class="ntut" aria-label="チュートリアル">
      <h2>チュートリアル：危機を交渉でしずめる</h2>
      <p class="small">{nm(s, r)}との二国間緊張度が <Tens v={v} /> です。宣戦をしなくても、外交だけで下げられます。</p>
      <ol>{steps.map(([t, ok]) => <li class={ok ? 'done' : ''}><span aria-hidden="true">{ok ? '✓' : '□'}</span> {t}</li>)}</ol>
      {all ? <button class="btn gold sm" onClick={() => act(() => { s.tut!.done = true; s.ach.avert ??= s.m; return { ok: true, msg: 'チュートリアルを完了しました。このまま自由に続けられます' }; })}>完了する</button> : <a class="btn sm" href={href(`dip/${r}`)}>{nm(s, r)}の外交へ</a>}
      <button class="btn sm ghost" onClick={() => act(() => { s.tut!.done = true; return { ok: true, msg: '' }; }, true)}>案内を閉じる</button>
    </section>
  );
}
export { setPref, npref };
