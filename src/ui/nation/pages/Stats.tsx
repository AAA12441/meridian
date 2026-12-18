// 国家運営：統計・歴史（推移・ランキング・年表・歴代の指導者・緊張度の履歴）
import { useState } from 'preact/hooks';
import { N } from '../../../engine/nation/core';
import { RANK_NAME, ranking, type RankKey } from '../../../engine/nation/view';
import { NATION_ARMS } from '../../../engine/nation/arms/catalog';
import { nrev, sim } from '../nstore';
import { go, href } from '../Shell';
import { Flag, Lines, money, people, ymText } from '../parts';

const TABS = [['', '推移'], ['rank', 'ランキング'], ['hist', '年表'], ['leaders', '歴代の指導者'], ['wars', '戦争の記録'], ['book', '兵器図鑑']] as const;
const HK: Record<string, string> = { war: '戦争', peace: '講和', dip: '外交', pol: '政治', policy: '政策', leader: '指導者', arms: '軍備', ai: 'AI国家の判断', research: '研究', build: '建設', event: '出来事', eco: '経済', treaty: '条約', nation: '国家', reject: '拒否' };

export function StatsPage({ sub }: { sub?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const [rk, setRk] = useState<RankKey>('total');
  const [long, setLong] = useState(false);
  const [hk, setHk] = useState('');
  const rows = long ? s.statsY : s.stats;
  const xs = rows.length ? [ymText(rows[0].m), ymText(rows[rows.length - 1].m)] : undefined;
  const fmtR = (v: number) => (rk === 'gdp' ? money(v * n.priceLv) : rk === 'pc' ? money(v * n.priceLv) : rk === 'pop' ? people(v) : v.toFixed(rk === 'total' ? 1 : 0));
  return (
    <div class="ngrid">
      <nav class="ntabs ncol-12" aria-label="統計・歴史">{TABS.map(([k, name]) => <a class={(sub ?? '') === k ? 'on' : ''} aria-current={(sub ?? '') === k ? 'page' : undefined} href={href(k === 'book' ? 'arms/book' : k ? `stats/${k}` : 'stats')}>{name}</a>)}</nav>
      {!sub && <>
        <div class="ncol-12 row" style={{ justifyContent: 'flex-end' }}><div class="seg sm" role="group" aria-label="期間"><button class={!long ? 'on' : ''} aria-pressed={!long} onClick={() => setLong(false)}>月ごと（直近）</button><button class={long ? 'on' : ''} aria-pressed={long} onClick={() => setLong(true)}>年ごと（全期間）</button></div></div>
        {rows.length < 2 ? <section class="panel ncol-12"><div class="panel-body sub">時間を進めると、ここに推移が出ます。</div></section> : <>
          <section class="panel ncol-6"><div class="panel-head"><h2>GDP（名目）</h2></div><div class="panel-body"><Lines xs={xs} fmt={money} series={[{ name: 'GDP', color: 'var(--accent)', data: rows.map((r) => r.gdp) }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>歳入と歳出（月）</h2></div><div class="panel-body"><Lines xs={xs} fmt={money} series={[{ name: '歳入', color: 'var(--up)', data: rows.map((r) => r.rev) }, { name: '歳出', color: 'var(--down)', data: rows.map((r) => r.exp), dash: true }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>国庫と債務</h2></div><div class="panel-body"><Lines xs={xs} fmt={money} series={[{ name: '国庫', color: 'var(--up)', data: rows.map((r) => r.tre) }, { name: '債務', color: 'var(--down)', data: rows.map((r) => r.debt), dash: true }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>支持率と幸福度</h2></div><div class="panel-body"><Lines xs={xs} fmt={(v) => v.toFixed(0)} series={[{ name: '支持率', color: 'var(--accent)', data: rows.map((r) => r.appr) }, { name: '幸福度', color: 'var(--up)', data: rows.map((r) => r.happy), dash: true }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>失業率と物価</h2></div><div class="panel-body"><Lines xs={xs} fmt={(v) => `${(v * 100).toFixed(1)}%`} series={[{ name: '失業率', color: 'var(--down)', data: rows.map((r) => r.unemp) }, { name: '物価の上昇', color: 'var(--accent)', data: rows.map((r) => r.infl), dash: true }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>世界緊張度と戦争疲弊</h2></div><div class="panel-body"><Lines xs={xs} fmt={(v) => v.toFixed(0)} series={[{ name: '世界緊張度', color: 'var(--down)', data: rows.map((r) => r.wt) }, { name: '戦争疲弊', color: 'var(--accent)', data: rows.map((r) => r.exh), dash: true }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>人口</h2></div><div class="panel-body"><Lines xs={xs} fmt={people} series={[{ name: '人口', color: 'var(--accent)', data: rows.map((r) => r.pop) }]} /></div></section>
          <section class="panel ncol-6"><div class="panel-head"><h2>戦費（月）</h2></div><div class="panel-body"><Lines xs={xs} fmt={money} series={[{ name: '戦費', color: 'var(--down)', data: rows.map((r) => r.wcost) }]} /></div></section>
        </>}
      </>}
      {sub === 'rank' && <section class="panel ncol-12">
        <div class="panel-head"><h2>国際ランキング</h2><select value={rk} onChange={(e) => setRk((e.target as HTMLSelectElement).value as RankKey)} aria-label="並べる項目">{(Object.keys(RANK_NAME) as RankKey[]).map((k) => <option value={k}>{RANK_NAME[k]}</option>)}</select></div>
        <div class="panel-body"><table class="ntable click"><thead><tr><th class="r">順位</th><th>国</th><th class="r">{RANK_NAME[rk]}</th></tr></thead><tbody>
          {ranking(s, rk).filter((r) => rk !== 'mil' || !NATION_ARMS[r.id]?.guard).map((r, i) => <tr class={r.id === n.id ? 'me' : ''} tabIndex={0} role="link" onClick={() => go(r.id === n.id ? 'home' : `dip/${r.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') go(r.id === n.id ? 'home' : `dip/${r.id}`); }}><td class="r num">{i + 1}</td><td><Flag n={N(s, r.id)} size={16} /> {N(s, r.id).name}{r.id === n.id && '（自国）'}</td><td class="r num">{fmtR(r.v)}</td></tr>)}
        </tbody></table>{rk === 'mil' && <><p class="tiny sub">他国の軍事力は公開情報からの推定で、実際とずれることがあります（ほかの国の装備の数は表示しません）。</p><h3 class="nh3">警備中心の国（常備軍なし。順位には入れず、別に集計）</h3><div class="nchips">{s.nations.filter((x) => x.alive && NATION_ARMS[x.id]?.guard).map((x) => <span class="ntag"><Flag n={x} size={12} /> {x.name}</span>)}</div></>}{(rk === 'gdp' || rk === 'pc') && <p class="tiny sub">物価の違いをならした値（自国の物価に換算）。</p>}</div>
      </section>}
      {sub === 'hist' && <section class="panel ncol-12">
        <div class="panel-head"><h2>年表</h2><select value={hk} onChange={(e) => setHk((e.target as HTMLSelectElement).value)} aria-label="種類でしぼる"><option value="">すべて</option>{Object.entries(HK).map(([k, v]) => <option value={k}>{v}</option>)}</select></div>
        <div class="panel-body">{s.hist.length ? <ul class="nlog">{[...s.hist].reverse().filter((h) => !hk || h.kind === hk).slice(0, 300).map((h) => <li><time>{ymText(h.m)}</time><span><em class="ntag">{HK[h.kind] ?? h.kind}</em> {h.t}</span></li>)}</ul> : <p class="sub">まだ記録はありません。</p>}</div>
      </section>}
      {sub === 'leaders' && <section class="panel ncol-12">
        <div class="panel-head"><h2>歴代の指導者</h2></div>
        <div class="panel-body"><table class="ntable"><thead><tr><th>名前</th><th>在任</th><th class="r">実質GDP</th><th class="r">退任時の支持率</th><th class="r">戦争</th><th>退任の理由</th></tr></thead><tbody>
          {[...s.leaders].reverse().map((L) => <tr><td><b>{L.name}</b>{L.title && <small class="sub">　{L.title}</small>}</td><td>{ymText(Math.max(0, L.from))} 〜 {L.to < 0 ? '現職' : ymText(L.to)}</td><td class="r num">{L.gdp0 > 0 ? `${((L.gdp1 / L.gdp0 - 1) * 100).toFixed(0)}%` : '—'}</td><td class="r num">{L.appr.toFixed(0)}%</td><td class="r num">{L.wars}</td><td>{L.to < 0 ? '—' : L.why}</td></tr>)}
        </tbody></table></div>
      </section>}
      {sub === 'wars' && <section class="panel ncol-12">
        <div class="panel-head"><h2>戦争の記録</h2><span class="tiny sub">世界のすべての戦争</span></div>
        <div class="panel-body">{s.wars.length ? <table class="ntable click"><thead><tr><th>戦争</th><th>期間</th><th>攻撃側</th><th>防衛側</th><th>結果</th><th class="r">死者</th></tr></thead><tbody>
          {[...s.wars].reverse().map((w) => <tr tabIndex={0} role="link" onClick={() => go(`war/${w.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') go(`war/${w.id}`); }}><td><b>{w.name}</b></td><td>{ymText(w.start)} 〜 {w.end === null ? '継続中' : ymText(w.end)}</td><td>{w.sides.filter((x) => x.side === 'atk').map((x) => N(s, x.id).name).join('・')}</td><td>{w.sides.filter((x) => x.side === 'def').map((x) => N(s, x.id).name).join('・')}</td><td>{w.end === null ? (w.truce !== null ? '停戦中' : '戦闘中') : w.endKind}</td><td class="r num">{people(w.sides.reduce((a, x) => a + x.dead + x.civ, 0))}</td></tr>)}
        </tbody></table> : <p class="sub">戦争はまだ起きていません。</p>}</div>
      </section>}
    </div>
  );
}
