// 国家運営：国民（人口・雇用・暮らし・戦争の被害・追跡している国民）
import { NDEF } from '../../../engine/nation/data';
import { N } from '../../../engine/nation/core';
import { nrev, sim } from '../nstore';
import { go } from '../Shell';
import { Bar, Stat, money, pc1, people, ymText } from '../parts';

export function PeoplePage({ id }: { id?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), d = NDEF[n.id];
  const c = id !== undefined ? s.citizens.find((x) => x.id === Number(id)) : null;
  if (c) return (
    <div class="ngrid">
      <section class="panel ncol-12">
        <div class="panel-head"><h2>{c.name}</h2><button class="btn sm" onClick={() => go('people')}>一覧へ戻る</button></div>
        <div class="panel-body">
          <dl class="nkv"><div><dt>年齢</dt><dd>{c.age}歳</dd></div><div><dt>仕事</dt><dd>{c.job}</dd></div><div><dt>住まい</dt><dd>{d.provs[c.region] ?? d.provs[0]}</dd></div><div><dt>家族</dt><dd>{c.family}</dd></div><div><dt>年収</dt><dd class="num">{money(c.income)}</dd></div><div><dt>政権への評価</dt><dd class="num">{c.view.toFixed(0)}</dd></div></dl>
          <h3 class="nh3">これまでの出来事</h3>
          {c.log.length ? <ul class="nlog">{[...c.log].reverse().map((l) => <li><time>{ymText(l.m)}</time><span>{l.t}{l.cause && <small>原因：{l.cause}</small>}</span></li>)}</ul> : <p class="sub small">まだ大きな出来事はありません。</p>}
        </div>
      </section>
    </div>
  );
  const loss = n.dead + n.wounded + n.displaced + n.emigrated;
  return (
    <div class="ngrid">
      <section class="panel ncol-12">
        <div class="panel-head"><h2>国民の暮らし</h2></div>
        <div class="panel-body">
          <div class="nstats">
            <Stat k="人口" v={people(n.pop)} />
            <Stat k="失業率" v={pc1(n.unemp)} tone={n.unemp > 0.08 ? 'down' : ''} />
            <Stat k="物価の上昇" v={pc1(n.infl)} tone={n.infl > 0.06 ? 'down' : ''} />
            <Stat k="1人あたりGDP" v={money(n.gdp / n.pop)} />
            <Stat k="幸福度" v={n.happy.toFixed(0)} />
            <Stat k="支持率" v={`${n.approval.toFixed(0)}%`} />
          </div>
          <div class="nmeters">
            <div><span>教育</span><Bar v={n.edu} /><b class="num">{n.edu.toFixed(0)}</b></div>
            <div><span>医療</span><Bar v={n.health} /><b class="num">{n.health.toFixed(0)}</b></div>
            <div><span>安定度</span><Bar v={n.stability} /><b class="num">{n.stability.toFixed(0)}</b></div>
          </div>
        </div>
      </section>
      {loss > 0 && <section class="panel ncol-12">
        <div class="panel-head"><h2>戦争による被害（累計）</h2><span class="tiny sub">死亡・負傷・避難・国外流出は別々に数えます</span></div>
        <div class="panel-body"><div class="nstats">
          <Stat k="死亡" v={people(n.dead)} tone="down" /><Stat k="負傷（治療中）" v={people(n.wounded)} /><Stat k="国内で避難" v={people(n.displaced)} /><Stat k="国外へ流出" v={people(n.emigrated)} />
        </div><p class="tiny sub">人口から引かれるのは死亡と国外流出だけです。避難した人は、地域の被害が直ると戻ります。</p></div>
      </section>}
      <section class="panel ncol-12">
        <div class="panel-head"><h2>追跡している国民</h2><span class="tiny sub">政策や戦争が、1人ひとりの暮らしにどう届いたか</span></div>
        <div class="panel-body">
          <table class="ntable click"><thead><tr><th>名前</th><th>年齢</th><th>仕事</th><th>住まい</th><th class="r">年収</th><th class="r">評価</th><th>最近の出来事</th></tr></thead><tbody>
            {s.citizens.map((x) => { const l = x.log[x.log.length - 1]; return <tr tabIndex={0} role="link" onClick={() => go(`people/${x.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') go(`people/${x.id}`); }}><td><b>{x.name}</b></td><td class="num">{x.age}</td><td>{x.job}</td><td>{d.provs[x.region] ?? d.provs[0]}</td><td class="r num">{money(x.income)}</td><td class="r num">{x.view.toFixed(0)}</td><td class="small">{l ? `${ymText(l.m)}：${l.t}` : '—'}</td></tr>; })}
          </tbody></table>
        </div>
      </section>
    </div>
  );
}
