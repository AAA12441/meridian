// 国家運営：内政（政策の導入・廃止、閣僚、選挙）
import { useState } from 'preact/hooks';
import { GOV_NAME, TERM, govName } from '../../../engine/nation/data';
import { POLICIES, POL, type Mods } from '../../../engine/nation/content';
import { N } from '../../../engine/nation/core';
import { act, nrev, sim } from '../nstore';
import { NModal, money, ymText } from '../parts';

const FX_NAME: Record<string, [string, number, string]> = { growth: ['成長率', 100, '%'], happy: ['幸福度', 1, ''], appr: ['支持率', 1, ''], stab: ['安定度', 1, ''], infl: ['物価', 100, '%'], unemp: ['失業率', 100, '%'], edu: ['教育', 1, ''], health: ['医療', 1, ''], infra: ['インフラ', 1, ''], tech: ['技術', 1, ''], pop: ['人口の伸び', 100, '%'], def: ['防衛', 1, ''], exh: ['戦争疲弊', 1, ''], rev: ['税収', 100, '%'], dip: ['外交', 1, ''] };
export function fxText(fx: Mods): string {
  return Object.entries(fx).filter(([k, v]) => FX_NAME[k] && v).map(([k, v]) => { const [n, mul, u] = FX_NAME[k]; const x = (v as number) * mul; return `${n} ${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(Math.abs(x) < 1 ? 2 : 1).replace(/\.?0+$/, '')}${u}`; }).join('・');
}

export function DomesticPage({ sub }: { sub?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const cats = [...new Set(POLICIES.map((p) => p.cat))];
  const [cat, setCat] = useState('すべて');
  const [only, setOnly] = useState(sub === 'active');
  const [open, setOpen] = useState<string | null>(null);
  const list = POLICIES.filter((p) => (cat === 'すべて' || p.cat === cat) && (!only || n.pol[p.id] !== undefined));
  const p = open ? POL[open] : null;
  const term = TERM[n.gov];
  return (
    <div class="ngrid">
      <section class="panel ncol-8">
        <div class="panel-head"><h2>政策</h2><span class="tiny sub">実施中 {Object.keys(n.pol).length}件／{POLICIES.length}件</span></div>
        <div class="panel-body">
          <div class="nfilter"><div class="chips" role="group" aria-label="分野">{['すべて', ...cats].map((c) => <button class={`chip ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
            <label class="ncheck"><input type="checkbox" checked={only} onChange={() => setOnly(!only)} /> 実施中だけ</label></div>
          <div class="npol">
            {list.map((q) => { const on = n.pol[q.id] !== undefined, ready = on && s.m - n.pol[q.id] >= q.lag; return (
              <button class={`npol-row ${on ? 'on' : ''}`} onClick={() => setOpen(q.id)}>
                <span class="npol-cat">{q.cat}</span><span class="npol-name"><b>{q.name}</b><small>{q.desc}</small></span>
                <span class="npol-st">{on ? (ready ? <span class="nok">✓ 実施中</span> : <span class="nwait">… 効果待ち あと{q.lag - (s.m - n.pol[q.id])}か月</span>) : <span class="sub">未実施</span>}</span>
              </button>); })}
            {!list.length && <p class="sub small">該当する政策がありません。</p>}
          </div>
        </div>
      </section>
      <section class="panel ncol-4">
        <div class="panel-head"><h2>政治</h2></div>
        <div class="panel-body">
          <dl class="nkv">
            <div><dt>政治体制</dt><dd>{govName(n)}</dd></div>
            <div><dt>支持率</dt><dd class="num">{n.approval.toFixed(0)}%</dd></div>
            <div><dt>次の選挙</dt><dd>{term ? `${ymText(n.nextElect)}（あと${Math.max(0, n.nextElect - s.m)}か月）` : '選挙はありません'}</dd></div>
          </dl>
          <p class="tiny sub">{term ? '選挙で支持率が低いと政権を失います。政権を失っても、次の指導者として国の運営を続けられます。' : '選挙はありませんが、安定度が下がりすぎると政変が起こります。'}</p>
          <h3 class="nh3">閣僚</h3>
          <table class="ntable"><thead><tr><th>担当</th><th>名前</th><th class="r">能力</th><th>委任</th></tr></thead><tbody>
            {s.ministers.map((m) => <tr><td>{m.post}</td><td>{m.name}</td><td class="r num">{m.skill}</td><td>{m.post === '財務' ? <label class="ncheck"><input type="checkbox" checked={m.deleg} onChange={() => act(() => { sim!.setDelegate(m.post, !m.deleg); return { ok: true, msg: m.deleg ? '財務大臣に年1回の予算の自動配分を任せました' : '予算の委任をやめました' }; })} /> 予算</label> : <span class="sub tiny">助言のみ</span>}</td></tr>)}
          </tbody></table>
          <p class="tiny sub">委任できるのは財務大臣の予算配分（年1回）だけです。ほかの閣僚は、右の「閣僚の報告」で助言します。</p>
        </div>
      </section>
      {p && <NModal title={p.name} onClose={() => setOpen(null)} foot={<>
        <button class="btn" onClick={() => setOpen(null)}>閉じる</button>
        {n.pol[p.id] !== undefined ? <button class="btn danger" onClick={() => { act(() => sim!.repealPolicy(p.id)); setOpen(null); }}>廃止する</button> : <button class="btn gold" onClick={() => { if (act(() => sim!.enactPolicy(p.id)).ok) setOpen(null); }}>導入する</button>}
      </>}>
        <p>{p.desc}</p>
        <dl class="nkv">
          <div><dt>導入の費用</dt><dd class="num">{p.init ? money(p.init * n.gdp) : 'なし'}</dd></div>
          <div><dt>毎年の費用</dt><dd class="num">{p.cost ? money(p.cost * n.gdp) : 'なし'}</dd></div>
          <div><dt>効果が出るまで</dt><dd>{p.lag}か月</dd></div>
          <div><dt>効果（見込み）</dt><dd>{fxText(p.fx) || '—'}</dd></div>
          <div><dt>副作用</dt><dd>{p.side}</dd></div>
          <div><dt>喜ぶ人</dt><dd>{p.pro || '—'}</dd></div>
          <div><dt>反対する人</dt><dd>{p.con || '—'}</dd></div>
          {p.excl && <div><dt>両立しない政策</dt><dd>{POL[p.excl]?.name}</dd></div>}
        </dl>
      </NModal>}
    </div>
  );
}
