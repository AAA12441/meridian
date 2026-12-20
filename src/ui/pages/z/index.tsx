// v40：ゲーム内SNS「Z」。アカウント・投稿・出来事はすべて架空。噂は未確認の情報で、真偽は判明するまで表示しない。
// 画面を開くかどうかでゲームの結果は変わらない（投稿・影響の計算はエンジンの日次の処理）。
import { useState } from 'preact/hooks';
import { MessageCircle, Heart, Repeat2, BadgeCheck, TrendingUp } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, hasKept, setKept, useKept } from '../../components/common';
import { ACC_KIND_NAME, POST_KIND_NAME, type SnsAccount } from '../../../engine/sns/types';
import { SNS_TUNE } from '../../../engine/sns/sim';

type Tab = 'all' | 'follow' | 'rumor' | 'pred' | 'mine';
const TABS: { id: Tab; label: string }[] = [{ id: 'all', label: 'おすすめ' }, { id: 'follow', label: 'フォロー中' }, { id: 'rumor', label: '噂と訂正' }, { id: 'pred', label: '予想' }, { id: 'mine', label: '自分' }];
const KIND_TONE: Record<string, string> = { fact: '', rumor: 'warn', opinion: '', pred: 'gold', denial: 'neg', correct: 'pos', official: 'pos', player: '' };
const n = (v: number) => (v >= 1e4 ? `${(v / 1e4).toFixed(1)}万` : v.toLocaleString());

export function ZApp({ path }: { path: string }) {
  rev.value;
  const parts = path.split('/').filter(Boolean);
  const sns = game.sns;
  if (!sns || !game.s.sns) return <Empty>SNSは、ゲームを少し進めると表示されます。</Empty>;
  if (parts[1] === 'a' && parts[2]) return <Shell><Account id={parts[2]} /></Shell>;
  if (parts[1] === 'k' && parts[2]) return <Shell><Feed f={{ ck: parts[2] }} title={`案件 ${parts[2]} の投稿`} /></Shell>;
  if (parts[1] === 's' && parts[2]) return <Shell><Feed f={{ cid: parts[2] }} title={`${game.company(parts[2])?.name ?? '銘柄'}の投稿`} /></Shell>;
  return <Shell><Home /></Shell>;
}

function Shell({ children }: { children: preact.ComponentChildren }) {
  return (
    <div class="stack zz">
      <div class="page-head"><div><h1>Z（ゲーム内SNS）</h1><p>{dayLabel(game.day)}　ニュース・噂・予想の投稿。すべて架空のアカウントです</p></div></div>
      {children}
      <p class="tiny sub">投稿は架空です。噂は未確認の情報で、誤りのこともあります。予想は結果を保証しません。SNSの話題は株価に小さく・一時的に影響することがあります（上限あり）。</p>
    </div>
  );
}

function Home() {
  // タブは画面を離れても残す（投稿から銘柄へ移って戻ったとき、同じタブ・同じ位置に戻るため）
  const [tab, setTab] = useKept<Tab>('z:tab', 'all');
  const sns = game.sns!;
  return (
    <div class="zz-grid">
      <div class="stack">
        <Compose />
        <nav class="chips-row" aria-label="タイムライン">{TABS.map((t) => <button class={cls('chip', tab === t.id && 'on')} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>
        <Feed f={{ tab }} />
      </div>
      <aside class="stack">
        <section class="panel">
          <div class="panel-head"><h2><TrendingUp size={16} /> 話題の銘柄</h2></div>
          <div class="panel-body">{sns.trending().length ? <ol class="list small">{sns.trending().map((t) => <li><a href={hrefOf(`/z/s/${t.cid}`)}>{t.nm}</a> <span class="tiny sub">{t.k}件</span></li>)}</ol> : <p class="small sub">まだありません。</p>}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>予想の的中率</h2></div>
          <div class="panel-body">{sns.ranking().length ? <ol class="list small">{sns.ranking().map((r) => <li><a href={hrefOf(`/z/a/${r.a.id}`)}>{r.a.nm}</a> <span class="tiny">{Math.round(r.rate * 100)}%（{r.a.hit + r.a.miss}件）</span></li>)}</ol> : <p class="small sub">答え合わせが済んだ予想が5件以上のアカウントが出ると表示します。</p>}</div>
        </section>
      </aside>
    </div>
  );
}

function Compose() {
  const sns = game.sns!;
  const [t, setT] = useState('');
  const [cid, setCid] = useState('');
  const [dir, setDir] = useState<'' | 'up' | 'down'>('');
  const [asFirm, setFirm] = useState('');
  const held = Object.keys(game.s.holdings).map((id) => game.company(id)).filter(Boolean);
  const firms = (game.s.firm?.firms ?? []).filter((f) => f.state === 'active' && f.playerCeo);
  const send = () => {
    const r = asFirm ? sns.postOfficial(asFirm, t) : sns.postMine(t, { ...(cid ? { cid } : {}), ...(cid && dir ? { up: dir === 'up' } : {}) });
    toast(r.text, r.ok ? 'pos' : 'neg');
    if (r.ok) { setT(''); setDir(''); }
    game.afterChange();
  };
  return (
    <section class="panel">
      <div class="panel-body stack">
        <textarea rows={2} maxLength={SNS_TUNE.maxLen} value={t} onInput={(e) => setT((e.target as HTMLTextAreaElement).value)} placeholder="いまどう見ていますか？（意見・予想。株価は動きません）" aria-label="投稿の本文" />
        <div class="row wrap" style={{ gap: '8px', alignItems: 'center' }}>
          {firms.length > 0 && <select value={asFirm} onChange={(e) => setFirm((e.target as HTMLSelectElement).value)} aria-label="投稿するアカウント"><option value="">個人のアカウント</option>{firms.map((f) => <option value={f.id}>{f.name}の公式</option>)}</select>}
          {!asFirm && <select value={cid} onChange={(e) => setCid((e.target as HTMLSelectElement).value)} aria-label="銘柄"><option value="">銘柄なし</option>{held.map((c) => <option value={c!.id}>{c!.name}</option>)}</select>}
          {!asFirm && cid && <select value={dir} onChange={(e) => setDir((e.target as HTMLSelectElement).value as '' | 'up' | 'down')} aria-label="予想"><option value="">予想なし</option><option value="up">{SNS_TUNE.predDays}日後に上がる</option><option value="down">{SNS_TUNE.predDays}日後に下がる</option></select>}
          <span class="tiny sub">{t.length}/{SNS_TUNE.maxLen}</span>
          <button class="btn primary sm" onClick={send} disabled={!t.trim()}>投稿</button>
        </div>
        <p class="tiny sub">1日{SNS_TUNE.myPerDay}件まで。公式の投稿はあなたが社長の会社だけで、事実の発表（適時開示）の代わりにはなりません。</p>
      </div>
    </section>
  );
}

/** 読んでいる位置を保つため、見始めたときの最新の投稿までを表示する（表示する範囲は画面を離れても残す） */
function Feed({ f, title }: { f: Parameters<NonNullable<typeof game.sns>['timeline']>[0]; title?: string }) {
  const sns = game.sns!;
  const all = sns.timeline({ ...f, n: 400 });
  const top = all.reduce((m, p) => Math.max(m, p.id), 0);
  const pinKey = `z:pin:${JSON.stringify(f)}`;
  // 初めて開いたときの最新の投稿を覚える（戻ってきたときは同じ範囲を表示する）
  if (!hasKept(pinKey)) setKept(pinKey, top);
  const [pin, setPin] = useKept<number>(pinKey, top);
  // 閲覧中に増えた投稿は先頭に差し込まず、「新着N件」で知らせる
  const fresh = all.filter((p) => p.id > pin).length;
  const rows = all.filter((p) => p.id <= pin).slice(0, 80);
  return (
    <section class="panel">
      {title && <div class="panel-head"><h2>{title}</h2></div>}
      {fresh > 0 && <div class="z-newbar"><button onClick={() => { setPin(top); window.scrollTo({ top: 0 }); }}>新着 {fresh}件を表示</button></div>}
      <div class="panel-body">
        {rows.length ? <ul class="list zz-feed">{rows.map((p) => (
          <li class="zz-post" id={`zp-${p.id}`} key={p.id}>
            <div class="row wrap" style={{ gap: '6px', alignItems: 'center' }}>
              <a href={hrefOf(`/z/a/${p.acc.id}`)}><b>{p.acc.nm}</b></a>{p.acc.k === 'official' && <BadgeCheck size={14} aria-label="公式" />}
              <span class="tiny sub">{p.acc.h}・{ACC_KIND_NAME[p.acc.k]}・{dayLabel(p.d)}</span>
              <span class={cls('tag', KIND_TONE[p.k])}>{POST_KIND_NAME[p.k]}</span>
              {p.res === 'true' && <span class="tag pos">事実と判明</span>}{p.res === 'false' && <span class="tag neg">誤りと判明</span>}
              {p.res === 'hit' && <span class="tag pos">的中</span>}{p.res === 'miss' && <span class="tag neg">外れ</span>}
            </div>
            <p class="small">{p.t}</p>
            <div class="row wrap tiny sub" style={{ gap: '12px' }}>
              <span><MessageCircle size={12} /> {n(Math.round(p.im / 400))}</span><span><Repeat2 size={12} /> {n(p.rp)}</span><span><Heart size={12} /> {n(p.lk)}</span>
              {p.cid && game.company(p.cid) && <a href={hrefOf(`/stock/${p.cid}`)}>{game.company(p.cid)!.name}</a>}
              {p.ck && <a href={hrefOf(`/groups/deal/${p.ck}`)}>案件 {p.ck}</a>}
              {p.pr && <span>期限 {dayLabel(p.pr.by)}</span>}
            </div>
          </li>))}</ul> : <Empty>投稿はまだありません。</Empty>}
      </div>
    </section>
  );
}

function Account({ id }: { id: string }) {
  const sns = game.sns!;
  const a = sns.acc(id);
  if (!a) return <Empty>アカウントが見つかりません。</Empty>;
  const me = game.s.sns!.me;
  const fol = me.fol.includes(a.id), mute = me.mute.includes(a.id);
  const isMe = a.id === me.a;
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>{a.nm} {a.k === 'official' && <BadgeCheck size={16} aria-label="公式" />}</h2><span class="tiny sub">{a.h}</span></div>
        <div class="panel-body stack small">
          <p>{a.bio}</p>
          <div class="row wrap" style={{ gap: '14px' }}><span>{ACC_KIND_NAME[a.k]}</span><span>フォロワー {n(a.fol)}</span><span>信頼度 {Math.round(a.cred)}</span><span>予想・噂の当たり {a.hit}・外れ {a.miss}</span></div>
          {!isMe && <div class="row" style={{ gap: '8px' }}>
            <button class={cls('btn sm', fol && 'primary')} onClick={() => { sns.follow(a.id, !fol); game.afterChange(); }}>{fol ? 'フォロー中' : 'フォローする'}</button>
            <button class="btn sm" onClick={() => { sns.mute(a.id, !mute); game.afterChange(); }}>{mute ? 'ミュートを解除' : 'ミュート'}</button>
          </div>}
          <p class="tiny sub">信頼度は予想と噂の当たり外れで上下します（公式・公的機関は高めから始まります）。</p>
        </div>
      </section>
      <Feed f={{ acc: a.id }} title="投稿" />
    </div>
  );
}
export type { SnsAccount };
