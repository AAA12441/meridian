// パーソナルアドバイザー（/advisor…）。助言と通知だけを行い、売買・転職・契約などは必ずプレイヤーが自分で実行する
import '../../../styles/advisor.css';
import { AlertTriangle, ArrowRight, MessagesSquare, ShieldCheck } from 'lucide-preact';
import { Donut, Empty, Spark } from '../../components/common';
import { TIER_MAP } from '../../../engine/advisor/defs';
import { game, hrefOf, navigate, rev } from '../../store';
import { cls, shortYen, pctPlain } from '../../format';
import { AiExplain, AvTabs, CurRankTag, LockNote, WhoFace, aiQuestion, who } from './shared';
import { Chat, Contract, Goals, Log, Notices, Plan } from './pages';
import { DoneTab, PerfTab, PropDetail, PropsTab, TradeTab } from './trade';

export const advisorActive = (cur: string) => cur === '/advisor' || cur.startsWith('/advisor/');

export function Gauge({ score }: { score: number }) {
  const r = 62, c = Math.PI * r, v = Math.max(0, Math.min(100, score)) / 100;
  const col = score >= 70 ? 'var(--up)' : score >= 55 ? 'var(--gold)' : 'var(--down)';
  return (
    <div class="av-gauge" role="img" aria-label={`資産健全度 ${score}点（100点満点）`}>
      <svg viewBox="0 0 148 92" width="100%" height="100%">
        <path d="M12 80a62 62 0 0 1 124 0" fill="none" stroke="var(--line)" stroke-width="8" stroke-linecap="round" />
        <path d="M12 80a62 62 0 0 1 124 0" fill="none" stroke={col} stroke-width="8" stroke-linecap="round" stroke-dasharray={`${c * v} ${c}`} />
      </svg>
      <div class="n">{score}<small>/100</small></div>
    </div>
  );
}

function Overview() {
  rev.value;
  const adv = game.advisor, st = adv.st, o = adv.overview(), sn = o.sn, P = who();
  const rank = adv.rank;
  const slices = [
    { label: '現金', value: Math.max(0, sn.cash + sn.reserved), color: '#8a9ab2' }, { label: '株式', value: sn.stock, color: '#d1a954' }, { label: '投資信託', value: sn.fund, color: '#4f8ef7' },
    { label: '国債・金', value: sn.safe, color: '#1ec98f' }, { label: '不動産', value: sn.estate, color: '#b07cf2' }, { label: '店舗', value: sn.biz, color: '#f08a4b' },
  ].filter((x) => x.value > 0);
  const gross = slices.reduce((a, x) => a + x.value, 0);
  const hist = game.s.assetHistory.slice(-120).map((p) => p.v);
  const goals = st.goals.filter((g) => g.done === undefined).slice(0, 2);
  const news = rank >= 2 ? adv.peek('news') : null;
  return (
    <div class="grid g-12">
      <section class="panel span-12">
        <div class="av-id">
          <WhoFace size={64} />
          <div class="who">
            <div class="name">{P.name} <CurRankTag />{adv.autoOn && <a class="av-rank" style={{ marginLeft: 6 }} href={hrefOf('/advisor/trade')}>自動運用中</a>}</div>
            <div class="role">{P.title}・専門：{P.field}</div>
            <div class="motto">「{P.motto}」</div>
          </div>
          <div class="av-id-acts">
            {adv.proposals().length > 0 && <button class="btn" onClick={() => navigate('/advisor/trade')}>売買提案 {adv.proposals().length}件<ArrowRight /></button>}
            <button class="btn gold" onClick={() => navigate('/advisor/chat')}><MessagesSquare />相談する</button>
          </div>
        </div>
        <div class="av-today"><span class="tiny sub">本日のアドバイス</span><br />{o.today}</div>
      </section>

      <section class="panel span-5">
        <div class="panel-head"><h2><ShieldCheck />資産健全度</h2><span class={cls('av-risk', `l${o.risk.level}`)}>{o.risk.level > 0 && <AlertTriangle />}破産リスク：{o.risk.label}</span></div>
        <div class="av-score">
          <Gauge score={o.health.score} />
          <div>
            <div class="av-grade">評価 <b>{o.health.grade}</b>・{o.health.label}</div>
            <div class="tiny sub" style={{ marginTop: 6 }}>純資産 {shortYen(sn.total)}／毎月の収支 {sn.saving >= 0 ? '+' : ''}{shortYen(sn.saving)}{sn.fundMonths !== null && <>／現金は支出の{sn.fundMonths >= 24 ? `${(sn.fundMonths / 12).toFixed(1)}年` : `${sn.fundMonths.toFixed(1)}か月`}分</>}</div>
            {o.risk.reasons[0] && <div class="tiny down" style={{ marginTop: 6 }}>{o.risk.reasons[0]}</div>}
          </div>
        </div>
        {rank >= 1 ? (
          <div class="av-parts">
            {o.health.parts.map((p) => (
              <div class="av-part">
                <span>{p.name}</span><span class="bar" aria-hidden="true"><i class={cls(p.got / p.max < 0.4 && 'low')} style={{ width: `${(p.got / p.max) * 100}%` }} /></span><span class="pt">{p.got}/{p.max}</span>
                <span class="note">{p.note}</span>
              </div>
            ))}
          </div>
        ) : <LockNote need="standard" what="項目ごとの内訳" />}
      </section>

      <section class="panel span-7">
        <div class="panel-head"><h2>優先行動リスト</h2><span class="tiny sub">{adv.aiOn ? '総合バランス型' : P.title}の優先順位</span></div>
        {o.top.length ? (
          <ol class="av-acts">
            {o.top.map((f) => (
              <li><div>
                <h3>{f.title}</h3><p>{f.why}</p><p class="fix">{f.fix}</p><p>{f.effect}</p>
                <div class="row wrap" style={{ gap: 6 }}>{f.link && <button class="btn sm" onClick={() => navigate(f.link!.path)}>{f.link.label}<ArrowRight /></button>}<AiExplain q={aiQuestion(f.cat)} /></div>
              </div></li>
            ))}
          </ol>
        ) : <Empty>いま急いで直すべき点は見当たりません。</Empty>}
        {o.hidden > 0 && <LockNote need={rank === 0 ? 'standard' : 'senior'} what={`ほか${o.hidden}件の指摘`} />}
      </section>

      <section class="panel span-5">
        <div class="panel-head"><h2>資産の内訳</h2><a class="link" href={hrefOf('/portfolio')}>保有資産<ArrowRight /></a></div>
        {gross > 0 ? (
          <div class="av-mix">
            <Donut slices={slices} size={132} center={<div style={{ textAlign: 'center', lineHeight: 1.25 }}><div class="tiny sub">純資産</div><div class="num">{shortYen(sn.total)}</div></div>} />
            <div class="av-legend">
              {slices.map((x) => <div><span><i style={{ background: x.color }} />{x.label}</span><span class="num">{shortYen(x.value)}・{pctPlain(x.value / gross, 0)}</span></div>)}
              {sn.debt > 0 && <div><span><i style={{ background: 'var(--down)' }} />負債</span><span class="num down">−{shortYen(sn.debt)}</span></div>}
            </div>
          </div>
        ) : <Empty>資産がありません。</Empty>}
      </section>

      <section class="panel span-7">
        <div class="panel-head"><h2>資産の推移と目標</h2><a class="link" href={hrefOf('/advisor/goals')}>目標<ArrowRight /></a></div>
        <div class="av-mix" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div class="tiny sub">純資産（直近{hist.length}日）{sn.chg20 !== null && <span class={sn.chg20 >= 0 ? 'up' : 'down'}>　1か月 {sn.chg20 >= 0 ? '+' : ''}{(sn.chg20 * 100).toFixed(1)}%</span>}</div>
            <div style={{ marginTop: 8 }}>{hist.length > 1 ? <Spark data={hist} w={260} h={64} up={hist[hist.length - 1] >= hist[0]} /> : <span class="tiny sub">記録はこれから増えます</span>}</div>
          </div>
          <div style={{ flex: '1 1 220px', minWidth: 0, display: 'grid', gap: 10 }}>
            {goals.length ? goals.map((g) => { const s = adv.goalStatus(g); return (
              <div class="av-goal" style={{ padding: 0, border: 0 }}>
                <div class="top"><h3>{s.title}</h3><span class="pct">{pctPlain(s.pct, 0)}</span></div>
                <div class="bar" role="progressbar" aria-valuenow={Math.round(s.pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={s.title}><i style={{ width: `${s.pct * 100}%` }} /></div>
                <p>{s.eta}</p>
              </div>
            ); }) : <p class="tiny sub" style={{ margin: 0 }}>目標を設定すると、達成までの見通しをここに表示します。<br /><a class="link" href={hrefOf('/advisor/goals')}>目標を設定する</a></p>}
          </div>
        </div>
      </section>

      <section class="panel span-12">
        <div class="panel-head"><h2>経済ニュースの解説</h2><a class="link" href={hrefOf('/news')}>ニュース一覧<ArrowRight /></a></div>
        {news ? (
          <div style={{ padding: '12px 16px', display: 'grid', gap: 8 }}>
            <div style={{ fontWeight: 700 }}>{news.head}</div>
            <div><AiExplain q="今の世界経済はどんな状況？" label="AIでくわしく説明" /></div>
            {news.sections.filter((s) => s.h === 'あなたへの影響').map((s) => <ul style={{ margin: 0, paddingLeft: '1.1em', fontSize: 13.5, lineHeight: 1.7 }}>{s.lines.map((l) => <li>{l}</li>)}</ul>)}
          </div>
        ) : <LockNote need="senior" what="ニュースがあなたに与える影響の解説" />}
      </section>
    </div>
  );
}

/** ダッシュボード用の小さなカード（本日のアドバイス） */
export function AdvisorCard() {
  rev.value;
  const adv = game.advisor, o = adv.overview(), P = who(), unread = adv.unread();
  return (
    <section class="panel">
      <div class="panel-head"><h2><ShieldCheck />アドバイザー</h2><a class="link" href={hrefOf(unread ? '/advisor/notices' : '/advisor')}>{unread ? `通知 ${unread}件` : '開く'}<ArrowRight /></a></div>
      <a class="av-card" href={hrefOf('/advisor')} style={{ color: 'inherit', textDecoration: 'none' }}>
        <WhoFace size={40} />
        <div><div class="t">{P.name}（{adv.aiOn ? '全機能' : TIER_MAP[adv.st.tier].name}）より</div><div class="m">{o.today}</div></div>
        <div class="sc">{o.health.score}<small>健全度</small></div>
      </a>
    </section>
  );
}

export function AdvisorApp({ path }: { path: string }) {
  rev.value;
  const [, sub, arg] = path.split('/').filter(Boolean);
  const page = sub === 'trade' ? <TradeTab /> : sub === 'done' ? <DoneTab /> : sub === 'perf' ? <PerfTab /> : sub === 'props' ? <PropsTab /> : sub === 'prop' ? <PropDetail id={Number(arg)} /> : sub === undefined ? <Overview /> : sub === 'chat' ? <Chat /> : sub === 'notices' ? <Notices /> : sub === 'goals' ? <Goals /> : sub === 'plan' ? <Plan /> : sub === 'contract' ? <Contract /> : sub === 'log' ? <Log /> : <Empty>ページが見つかりません。</Empty>;
  return (
    <div class="av-app">
      <div class="page-head" style={{ marginBottom: 0 }}><div><h1>パーソナルアドバイザー</h1><p>いまのゲーム内の数字を分析して助言します。売買や転職を代わりに実行することはありません。</p></div></div>
      <AvTabs cur={path} />
      {page}
    </div>
  );
}
