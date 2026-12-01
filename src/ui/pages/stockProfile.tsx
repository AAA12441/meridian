// 銘柄詳細：企業プロフィールと財務（世界経済エンジンのデータ）
import { yieldNow } from '../../engine/dividends';
import { Briefcase, Landmark } from 'lucide-preact';
import { eps, marketCap, per } from '../../engine/market';
import type { Company } from '../../engine/types';
import { COUNTRY_MAP, INDUSTRY_MAP, STAGE_NAME } from '../../engine/wx';
import { profileOf } from '../../engine/wx/seed';
import type { CountryId } from '../../engine/wx/types';
import { game, hrefOf } from '../store';
import { cls, dayLabel, pctPlain, short, tone } from '../format';
import { Empty } from '../components/common';
import { CoLogo } from '../components/wx/CompanyLogo';
import { Flag } from '../components/wx/Flag';
import { HBar, Stars } from '../components/wx/util';

const SEG_COLORS = ['#d1a954', '#5b8def', '#1ec98f', '#a77bff', '#e07a5f', '#7fd0ff'];

function TickerLinks({ tickers }: { tickers: string[] }) {
  if (!tickers.length) return <span class="tiny mute">—</span>;
  return (
    <span class="chips">
      {tickers.map((t) => {
        const co = game.s.companies.find((x) => x.ticker === t && x.status !== 'delisted');
        return co
          ? <a class="tag wx-co" href={hrefOf(`/stock/${co.id}`)} title={co.name}><CoLogo c={co} size={14} />{t}</a>
          : <span class="tag" title="現在は上場していません">{t}</span>;
      })}
    </span>
  );
}

export function CompanyProfilePanel({ c }: { c: Company }) {
  const p = profileOf(c);
  if (!p) {
    return (
      <section class="panel span-6">
        <div class="panel-head"><h2><Briefcase />企業プロフィール</h2></div>
        <Empty>この企業の詳しいプロフィールはまだ公開されていません。</Empty>
      </section>
    );
  }
  const hq = COUNTRY_MAP[p.cty];
  return (
    <section class="panel span-6">
      <div class="panel-head"><h2><Briefcase />企業プロフィール</h2><span class="tiny sub">{INDUSTRY_MAP[p.ind].name}・世界シェア{p.share}%</span></div>
      <div class="panel-body stack" style={{ gap: 12 }}>
        <dl class="dl" style={{ margin: 0 }}>
          <div><dt>創業</dt><dd>{p.founded}年</dd></div>
          <div><dt>代表者</dt><dd class="txt">{p.ceo}</dd></div>
          <div><dt>本社</dt><dd class="txt"><span class="row" style={{ gap: 4, justifyContent: 'flex-end' }}><Flag spec={hq.flag} size={14} />{p.hq}</span></dd></div>
          <div><dt>研究開発費</dt><dd>売上の{(p.rnd * 100).toFixed(1)}%</dd></div>
          <div><dt>ブランド力</dt><dd><Stars n={p.brand} /></dd></div>
          <div><dt>技術力</dt><dd><Stars n={p.tech} /></dd></div>
        </dl>
        <div><div class="tiny sub">主力製品</div><div class="chips" style={{ marginTop: 4 }}>{p.products.map((x) => <span class="tag gold">{x}</span>)}</div></div>
        <div class="wx-two">
          <div>
            <div class="tiny sub">事業別の売上構成</div>
            <ul class="wx-bars">{p.segments.map(([n, v], i) => <li><span class="ellipsis">{n}</span><HBar v={v} max={100} color={SEG_COLORS[i % SEG_COLORS.length]} /><span class="num">{v}%</span></li>)}</ul>
          </div>
          <div>
            <div class="tiny sub">地域別の売上構成</div>
            <ul class="wx-bars">{p.regions.map(([r, v]) => <li>{r === 'other' ? <span>その他</span> : <a class="wx-cty" href={hrefOf(`/world/country/${r}`)}><Flag spec={COUNTRY_MAP[r as CountryId].flag} size={14} />{COUNTRY_MAP[r as CountryId].short}</a>}<HBar v={v} max={100} color="var(--blue)" /><span class="num">{v}%</span></li>)}</ul>
          </div>
        </div>
        <div class="wx-rel">
          <div><span class="tiny sub">主要取引先</span><TickerLinks tickers={p.customers} /></div>
          <div><span class="tiny sub">主要仕入先</span><TickerLinks tickers={p.suppliers} /></div>
          <div><span class="tiny sub">競合</span><TickerLinks tickers={p.competitors} /></div>
        </div>
        <p class="small wx-moat"><b class="gold">競争優位</b>　{p.moat}</p>
      </div>
    </section>
  );
}

export function FinancialsPanel({ c }: { c: Company }) {
  const p = profileOf(c);
  const cap = marketCap(c);
  const op = c.revenue * c.margin;
  const ni = op * 0.7;
  const cash = c.cash ?? 0, debt = c.debt ?? 0, eq = c.equity ?? 0;
  const pe = per(c);
  const acts = [...(c.acts ?? [])].reverse();
  const stage = c.ind ? game.wx.industry(c.ind) : null;
  return (
    <section class="panel span-6">
      <div class="panel-head"><h2><Landmark />財務と企業行動</h2><span class="tiny sub">年間・円換算</span></div>
      <div class="panel-body">
        <dl class="dl" style={{ margin: 0 }}>
          <div><dt>売上高</dt><dd>{short(c.revenue)}円</dd></div>
          <div><dt>営業利益</dt><dd class={tone(op)}>{short(op)}円</dd></div>
          <div><dt>純利益（概算）</dt><dd class={tone(ni)}>{short(ni)}円</dd></div>
          <div><dt>研究開発費</dt><dd>{p ? `${short(c.revenue * p.rnd)}円` : '—'}</dd></div>
          <div><dt>現金</dt><dd>{short(cash)}円</dd></div>
          <div><dt>有利子負債</dt><dd>{short(debt)}円</dd></div>
          <div><dt>総資産（概算）</dt><dd>{short(cash + eq + debt)}円</dd></div>
          <div><dt>純資産</dt><dd>{short(eq)}円</dd></div>
          <div><dt>時価総額</dt><dd>{short(cap)}円</dd></div>
          <div><dt>EPS</dt><dd>{eps(c).toFixed(1)}円</dd></div>
          <div><dt>PER</dt><dd>{pe ? `${pe.toFixed(1)}倍` : '赤字'}</dd></div>
          <div><dt>PBR</dt><dd>{eq > 0 ? `${(cap / eq).toFixed(2)}倍` : '—'}</dd></div>
          <div><dt>ROE</dt><dd class={tone(ni)}>{eq > 0 ? pctPlain(ni / eq) : '—'}</dd></div>
          <div><dt>配当利回り</dt><dd>{yieldNow(c, game.fxOf(c)) > 0 ? pctPlain(yieldNow(c, game.fxOf(c)), 2) : 'なし'}</dd></div>
        </dl>
        {stage && c.ind && (
          <div class="row between small" style={{ marginTop: 10 }}>
            <span class="sub">業界の局面</span>
            <a class="link" href={hrefOf(`/world/industry/${c.ind}`)}>{INDUSTRY_MAP[c.ind].name}：<b class={cls(stage.stage === 'glut' || stage.stage === 'decline' ? 'down' : stage.stage === 'surge' ? 'gold' : '')}>{STAGE_NAME[stage.stage]}</b>・需要 {stage.g >= 0 ? '+' : ''}{stage.g.toFixed(1)}%</a>
          </div>
        )}
        <div class="tiny sub" style={{ marginTop: 12 }}>最近の企業行動</div>
        {acts.length ? (
          <ul class="wx-acts">{acts.map((a) => <li><span class="num tiny sub">{dayLabel(a.d)}</span><span>{a.t}</span></li>)}</ul>
        ) : <p class="tiny mute" style={{ marginTop: 4 }}>四半期ごとに、業績と業界の状況に応じて設備投資・自社株買いなどを判断します。まだ大きな発表はありません。</p>}
        <p class="tiny mute" style={{ marginTop: 8 }}>純利益は営業利益×0.7、総資産は現金＋純資産＋負債で概算しています。</p>
      </div>
    </section>
  );
}
