// ホームのカード（v31）：資産家ランキング・ライバルの動向・注目の人物・現在の対決。ホームの「表示を編集」で出し入れできる
import { ArrowRight, Swords, Trophy, Users, Newspaper } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { around, nextTarget } from '../../../engine/rivals/ranking';
import { chKindName, current, fmtScore } from '../../../engine/rivals/challenge';
import { RivalAvatar } from '../../components/rivals/RivalAvatar';
import { man, pctS } from './ui';
import '../../../styles/rivals.css';

const on = () => game.rivals.st.on && game.rivals.st.list.length > 0;

export function RivalRankCard() {
  rev.value;
  const st = game.rivals.st;
  if (!on()) {
    if (!st.ask) return null;
    return (
      <section class="panel">
        <div class="panel-head"><h2><Trophy />資産家ランキング</h2></div>
        <div class="panel-body stack" style={{ gap: 8 }}><p class="small sub" style={{ margin: 0 }}>30人のライバルと純資産を競う機能が加わりました。参加するかどうかを選べます（参加しなくても今までどおり遊べます）。</p><a class="btn sm" href={hrefOf('/rivals')}>くわしく見る<ArrowRight /></a></div>
      </section>
    );
  }
  const rows = game.rivals.ranking();
  const nt = nextTarget(rows);
  const me = st.me;
  return (
    <section class="panel">
      <div class="panel-head"><h2><Trophy />資産家ランキング</h2><a class="link" href={hrefOf('/rivals')}>ランキング<ArrowRight /></a></div>
      <div class="panel-body stack" style={{ gap: 6 }}>
        <div class="rv-home-rank"><b class="rv-big num">{me.rank}<small>位</small></b><span class="tiny sub">／{me.n}人中{me.prank > 0 && me.prank !== me.rank ? <span class={cls('num', me.prank > me.rank ? 'up' : 'down')}>（前月 {me.prank}位）</span> : ''}</span></div>
        <span class="tiny sub">{nt ? <>あと<b class="num up">{man(nt.gap)}</b>で{nt.row.nm}を追い抜けます</> : 'あなたが首位です'}</span>
        <ul class="rv-mini">{around(rows, 1).map((x) => <li class={cls(x.me && 'me')}><span class="num tiny">{x.rank}</span>{x.me ? <RivalAvatar me size={22} /> : <RivalAvatar r={x.r} size={22} />}<span class="ellipsis small">{x.nm}</span><b class="num small">{man(x.nw)}</b></li>)}</ul>
      </div>
    </section>
  );
}

export function RivalMovesCard() {
  rev.value;
  if (!on()) return null;
  const ns = game.rivals.st.news.filter((n) => n.lv >= 1).slice(0, 4);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Newspaper />ライバルの動向</h2><a class="link" href={hrefOf('/rivals/news')}>ニュース<ArrowRight /></a></div>
      <ul class="rv-log panel-body">
        {ns.map((n) => <li class={n.tone}><span class="tiny sub">{dayLabel(n.d)}{n.lv === 3 ? '・速報' : n.lv === 2 ? '・重要' : ''}</span><a class="small" href={hrefOf(n.go ?? (n.rid ? `/rivals/p/${n.rid}` : '/rivals/news'))}>{n.t}</a></li>)}
        {!ns.length && <li class="small sub">まだ大きな動きはありません</li>}
      </ul>
    </section>
  );
}

export function RivalWatchCard() {
  rev.value;
  if (!on()) return null;
  const rv = game.rivals;
  const list = rv.st.watch.map((id) => rv.rival(id)).filter((r) => !!r);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Users />注目の人物</h2><a class="link" href={hrefOf('/rivals/list')}>人物一覧<ArrowRight /></a></div>
      {list.length ? (
        <ul class="rv-mini panel-body">{list.map((r) => <li><a href={hrefOf(`/rivals/p/${r!.id}`)}><RivalAvatar r={r} size={26} /><span class="ellipsis small">{r!.nm}</span><span class="tiny sub">{r!.rank ? `${r!.rank}位` : ''}</span><b class="num small">{man(r!.nw)}</b><span class={cls('num tiny', r!.mchg >= 0 ? 'up' : 'down')}>{pctS(r!.mchg)}</span></a></li>)}</ul>
      ) : <p class="small sub panel-body" style={{ margin: 0 }}>人物の画面の ☆ で5人まで登録できます</p>}
    </section>
  );
}

export function RivalDuelCard() {
  rev.value;
  if (!on()) return null;
  const rv = game.rivals, c = rv.st.ch;
  if (!c) return (
    <section class="panel">
      <div class="panel-head"><h2><Swords />対決</h2></div>
      <div class="panel-body stack" style={{ gap: 8 }}><p class="small sub" style={{ margin: 0 }}>ライバルと期間を決めて運用の成績などを競えます。</p><a class="btn sm" href={hrefOf('/rivals/duel')}>対決を申し込む<ArrowRight /></a></div>
    </section>
  );
  const r = rv.rival(c.rid), cur = current(rv, c);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Swords />現在の対決</h2><a class="link" href={hrefOf('/rivals/duel')}>くわしく<ArrowRight /></a></div>
      <div class="panel-body stack" style={{ gap: 6 }}>
        <span class="tiny sub">{chKindName(c.kind)}・残り{Math.max(0, c.d1 - rv.day)}日</span>
        <div class="rv-duel-mini"><span class="small">あなた <b class={cls('num', cur.me >= cur.op ? 'up' : '')}>{fmtScore(c.kind, cur.me)}</b></span><span class="tiny sub">vs</span><span class="small ellipsis">{r?.nm ?? '—'} <b class={cls('num', cur.op > cur.me ? 'down' : '')}>{fmtScore(c.kind, cur.op)}</b></span></div>
      </div>
    </section>
  );
}
