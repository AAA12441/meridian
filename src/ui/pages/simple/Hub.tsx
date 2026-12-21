// シンプル表示の分類ハブ（v43）：投資／経営／資産／その他。
// 要点の数字（2〜3個）→ 主な機能（大きめのボタン）→ 見出しごとの機能 → 詳しい機能（折りたたみ）→ すべての機能・検索。
// 機能の並びは nav.ts の simpleGroups（NAV_GROUPS から振り分け）なので、どの機能もここから3回以内で開ける
import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ChevronDown, ChevronUp, LayoutGrid, Search, SlidersHorizontal } from 'lucide-preact';
import { SIMPLE_SECTIONS, simpleGroups, tierOf, type SimpleSecId } from '../../nav';
import { game, hrefOf, rev, searchOpen } from '../../store';
import { cls, shortYen, signedYen, tone } from '../../format';
import { FeatureGrid } from '../../components/Launcher';
import { metrics } from '../../../engine/firm/model';
import { worldSummary } from '../../simpleSummary';

function Kpis({ items }: { items: { label: string; value: string; tone?: string; go: string; sub?: string }[] }) {
  return (
    <div class="sp-kpis">
      {items.map((k) => (
        <a class="sp-kpi" href={hrefOf(k.go)}>
          <span class="label">{k.label}</span>
          <b class={cls('num', k.tone)}>{k.value}</b>
          {k.sub && <small class="sub ellipsis">{k.sub}</small>}
        </a>
      ))}
    </div>
  );
}

function Summary({ sec }: { sec: SimpleSecId }) {
  rev.value;
  const g = game, s = g.s;
  if (sec === 'invest') {
    const pl = g.investmentPL();
    return <Kpis items={[
      { label: '株式の評価額', value: shortYen(g.stockValue()), go: '/portfolio', sub: s.orders.length ? `未約定の注文 ${s.orders.length}件` : `${Object.values(s.holdings).filter((h) => h.shares > 0).length}銘柄を保有` },
      { label: '投資の損益', value: signedYen(Math.round(pl)), tone: tone(pl), go: '/history', sub: '確定・含み・配当の合計' },
      { label: '投資信託', value: shortYen(Math.round(g.funds.assets())), go: '/funds', sub: (s.funds?.plans?.length ?? 0) ? `積立 ${s.funds!.plans.length}件` : '積立はまだありません' },
    ]} />;
  }
  if (sec === 'biz') {
    const firms = g.firm ? g.firm.active().filter((f) => !g.firm.parentOf(f)) : [];
    const op = firms.reduce((a, f) => a + metrics(f).op / 12, 0);
    const bad = firms.filter((f) => f.ap > 0 || (f.lossMonths ?? 0) >= 6).length;
    return <Kpis items={[
      { label: '会社', value: firms.length ? `${firms.length}社` : 'なし', tone: bad ? 'down' : '', go: firms.length ? '/firm' : '/firm/new', sub: firms.length ? `営業利益 ${signedYen(Math.round(op))}/月${bad ? `・要対応 ${bad}社` : ''}` : '設立すると経営できます' },
      { label: '個人事業', value: g.solo.st.biz.length ? `${g.solo.st.biz.length}件` : 'なし', go: '/solo', sub: g.solo.st.biz.length ? `利益の目安 ${signedYen(Math.round(g.solo.dailyEstimate() * 20))}/月` : '少ない元手で始められます' },
      { label: '仕事', value: g.career.st.job ? shortYen(g.career.monthlyPay()) : '求職中', go: g.career.st.job ? '/career' : '/career/jobs', sub: g.career.st.job ? '月給（額面）' : '求人を探す' },
    ]} />;
  }
  if (sec === 'assets') {
    const debt = g.liabilities();
    return <Kpis items={[
      { label: '総資産（純資産）', value: shortYen(Math.round(g.totalAssets())), go: '/portfolio', sub: `現金 ${shortYen(s.cash)}` },
      { label: '預金', value: shortYen(Math.round(g.bank.depositTotal())), go: '/bank', sub: '銀行に預けている額' },
      { label: '借入', value: debt > 0 ? `−${shortYen(Math.round(debt))}` : 'なし', tone: debt > 0 ? 'down' : '', go: debt > 0 ? '/bank/loan' : '/bank', sub: debt > 0 ? 'ローン・未払いなど' : '借入はありません' },
    ]} />;
  }
  // その他：いまの世界経済を短く（ゲーム内の公表値から）
  return <WorldSummaryPanel max={3} link />;
}

/** いまの世界経済の要約（ゲーム内の公表値から作る短い文。押すとその詳しい画面へ） */
export function WorldSummaryPanel({ max = 4, link }: { max?: number; link?: boolean }) {
  rev.value;
  const lines = worldSummary(game, max);
  return (
    <section class="panel sp-world-sum" aria-label="いまの世界経済">
      <div class="panel-head"><h2>いまの世界経済</h2>{link && <a class="link" href={hrefOf('/world')}>詳しく</a>}</div>
      <ul>{lines.map((l) => <li><a href={hrefOf(l.go)} class={cls('sp-sum-line', l.tone)}><span aria-hidden="true">{l.tone === 'pos' ? '↗' : l.tone === 'neg' ? '↘' : '・'}</span>{l.text}</a></li>)}</ul>
      <p class="tiny sub sp-sum-note">ゲーム内で公表された値から作った要約です（架空の経済）。</p>
    </section>
  );
}

export function SimpleHub({ sec, extra }: { sec: SimpleSecId; extra?: ComponentChildren }) {
  rev.value;
  const def = SIMPLE_SECTIONS.find((x) => x.id === sec)!;
  const groups = simpleGroups(sec);
  const [more, setMore] = useState(false);
  const main = groups.flatMap((g) => g.items.filter((it) => tierOf(it) === 1));
  const adv = groups.flatMap((g) => g.items.filter((it) => tierOf(it) === 3));
  return (
    <div class="stack sp-hub">
      <div class="sp-hub-head"><h1>{def.label}</h1><p class="small sub">{def.desc}</p></div>
      <Summary sec={sec} />
      {main.length > 0 && (
        <section class="panel sp-hub-main">
          <h2 class="hub-h">主な機能</h2>
          <FeatureGrid label={`${def.label}の主な機能`} items={main} desc />
        </section>
      )}
      {groups.map((g) => {
        const items = g.items.filter((it) => tierOf(it) === 2);
        if (!items.length) return null;
        return (
          <section class="panel sp-hub-sec">
            <h2 class="hub-h">{g.label}</h2>
            <FeatureGrid label={g.label} items={items} desc={false} />
          </section>
        );
      })}
      {adv.length > 0 && (
        <section class="panel sp-hub-sec">
          <button class="hub-more" aria-expanded={more} onClick={() => setMore(!more)}>
            <SlidersHorizontal aria-hidden="true" /><span><b>詳しい機能（{adv.length}）</b><small class="sub">{adv.slice(0, 4).map((x) => x.label).join('・')}…</small></span>{more ? <ChevronUp /> : <ChevronDown />}
          </button>
          {more && <FeatureGrid label="詳しい機能" items={adv} desc={false} />}
        </section>
      )}
      {extra}
      <div class="sp-hub-foot">
        <a class="btn" href={hrefOf('/more')}><LayoutGrid />すべての機能</a>
        <button class="btn" onClick={() => (searchOpen.value = '')}><Search />機能・銘柄を検索</button>
      </div>
    </div>
  );
}
