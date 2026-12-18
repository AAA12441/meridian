// 国家運営：財政・産業（税・予算・国債・決算・産業の構成）。スライダーと数値入力。確定前に収支の見通しを比べる
import { useState } from 'preact/hooks';
import { NDEF } from '../../../engine/nation/data';
import { BUDGETS, TAXES } from '../../../engine/nation/content';
import { N } from '../../../engine/nation/core';
import { act, nrev, sim } from '../nstore';
import { Stat, money, pc1, smoney } from '../parts';

const FIN_NAME: Record<string, string> = { income: '所得税', corp: '法人税', cons: '消費税', tariff: '関税', asset: '資産・相続・金融', sin: '燃料・環境・酒・たばこ', resource: '資源・国営企業', repar: '賠償', aid: '支援', event: '出来事', tribute: '補償金', settlement: '補償金', reconaid: '復興支援',
  edu: '教育', health: '医療', welfare: '年金・福祉', infra: '公共事業・防災', defense: '防衛', research: '研究', admin: '行政・外交', security: '警察・消防・司法', policy: '政策・施設の維持', interest: '利払い', war: '戦費', warinit: '開戦の初期費用', recon: '復興', mobilize: '動員', stock: '備蓄', protect: '国民保護', build: '建設', arms: '装備の調達（国庫から）', armsale: '装備の売却', armsdesign: '装備の試作', policyinit: '政策の導入', diplomacy: '外交' };

export function FinancePage() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), d = NDEF[n.id];
  const [tax, setTax] = useState({ ...n.tax });
  const [bud, setBud] = useState({ ...n.bud });
  const [bond, setBond] = useState(1);
  const cur = sim!.forecast(), nxt = sim!.forecast(tax, bud);
  const changed = TAXES.some((t) => Math.abs(tax[t.k] - n.tax[t.k]) > 1e-6) || BUDGETS.some((b) => Math.abs(bud[b.k] - n.bud[b.k]) > 1e-6);
  const dCons = tax.cons - n.tax.cons, dInc = tax.income - n.tax.income, dWel = bud.welfare - n.bud.welfare, dCorp = tax.corp - n.tax.corp;
  const apply = () => act(() => { for (const t of TAXES) if (Math.abs(tax[t.k] - n.tax[t.k]) > 1e-6) sim!.setTax(t.k, tax[t.k]); for (const b of BUDGETS) if (Math.abs(bud[b.k] - n.bud[b.k]) > 1e-6) sim!.setBudget(b.k, bud[b.k]); return { ok: true, msg: '税と予算を変更しました。来月の決算から反映されます' }; });
  const f = n.fin, unit = n.gdp * 0.01;
  const rows = (pre: string) => Object.entries(f.parts).filter(([k, v]) => k.startsWith(pre) && Math.abs(v) > 1).sort((a, b) => b[1] - a[1]);
  return (
    <div class="ngrid">
      <section class="panel ncol-12">
        <div class="panel-head"><h2>収支の見通し（年額）</h2><span class="tiny sub">推定：景気や戦争で変わります</span></div>
        <div class="panel-body">
          <div class="nstats">
            <Stat k="歳入" v={money(nxt.rev)} sub={changed ? `いま ${money(cur.rev)}` : undefined} />
            <Stat k="歳出（利払いを含む）" v={money(nxt.exp)} sub={changed ? `いま ${money(cur.exp)}` : undefined} />
            <Stat k="収支" v={smoney(nxt.bal)} tone={nxt.bal < 0 ? 'down' : 'up'} sub={`GDPの${(nxt.balGdp * 100).toFixed(1)}%${changed ? `（いま ${(cur.balGdp * 100).toFixed(1)}%）` : ''}`} />
            <Stat k="国庫" v={money(n.treasury)} />
            <Stat k="債務" v={money(n.debt)} sub={`GDPの${(n.debt / n.gdp * 100).toFixed(0)}%・金利 ${pc1(n.rate)}`} tone={n.debt / n.gdp > 1.3 ? 'down' : ''} />
          </div>
          {changed && <div class="nimpact"><b>変更した場合の国民への影響（見込み）</b>
            <ul>
              {dCons > 0.001 && <li>低所得層・年金生活者：消費税の負担が増え、買い物が減る（支持率 −{(dCons * 60).toFixed(1)}）</li>}
              {dCons < -0.001 && <li>家計：消費税の負担が減り、消費が増える</li>}
              {dInc > 0.001 && <li>働く世代：手取りが減る（支持率 −{(dInc * 60).toFixed(1)}）</li>}
              {dCorp > 0.001 && <li>企業：投資が鈍り、成長率が年 −{(dCorp * 6).toFixed(2)}% ほど</li>}
              {dWel < -0.001 && <li>高齢者・子育て世帯：給付が減り、幸福度が下がる</li>}
              {dWel > 0.001 && <li>高齢者・子育て世帯：給付が増え、幸福度が上がる</li>}
              {bud.edu !== n.bud.edu && <li>教育：効果が出るまで数年かかります（予算を増やすほど伸びは小さくなります）</li>}
              {bud.defense > n.bud.defense + 0.001 && <li>周辺国：防衛費の増額は脅威と受け取られることがあります</li>}
            </ul>
            <div class="row" style={{ gap: 8, justifyContent: 'flex-end' }}><button class="btn" onClick={() => { setTax({ ...n.tax }); setBud({ ...n.bud }); }}>元に戻す</button><button class="btn gold" onClick={apply}>この内容で確定する</button></div>
          </div>}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>税</h2></div>
        <div class="panel-body nsliders">
          {TAXES.map((t) => <label class="nslider"><span>{t.name}<small>{t.note}</small></span><input type="range" min={0} max={t.max * 100} step={0.5} value={tax[t.k] * 100} onInput={(e) => setTax({ ...tax, [t.k]: Number((e.target as HTMLInputElement).value) / 100 })} aria-label={t.name} /><span class="nslider-n"><input type="number" min={0} max={t.max * 100} step={0.5} value={Number((tax[t.k] * 100).toFixed(1))} onChange={(e) => setTax({ ...tax, [t.k]: Math.max(0, Math.min(t.max, Number((e.target as HTMLInputElement).value) / 100)) })} aria-label={`${t.name}（%）`} />%</span></label>)}
          {d.resInc > 0 && <p class="tiny sub">資源・国営企業の収入：GDPの{(d.resInc * 100).toFixed(0)}%ほど（資源の値段は世界緊張度で上下します）</p>}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>予算（GDP比）</h2><button class="btn sm" onClick={() => { act(() => sim!.autoBudget()); setBud({ ...N(sim!.s, sim!.s.player).bud }); }}>自動配分</button></div>
        <div class="panel-body nsliders">
          {BUDGETS.map((b) => <label class="nslider"><span>{b.name}<small>{b.note}・年 {money(bud[b.k] * n.gdp)}</small></span><input type="range" min={0} max={b.ref * 300} step={0.05} value={bud[b.k] * 100} onInput={(e) => setBud({ ...bud, [b.k]: Number((e.target as HTMLInputElement).value) / 100 })} aria-label={b.name} /><span class="nslider-n"><input type="number" min={0} max={15} step={0.05} value={Number((bud[b.k] * 100).toFixed(2))} onChange={(e) => setBud({ ...bud, [b.k]: Math.max(0, Math.min(0.15, Number((e.target as HTMLInputElement).value) / 100)) })} aria-label={`${b.name}（GDP比%）`} />%</span></label>)}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>先月の決算</h2><span class="tiny sub">国庫＝前月＋歳入−歳出＋借入−償還</span></div>
        <div class="panel-body">
          <table class="ntable"><tbody>
            <tr><th>前月の国庫</th><td class="r num">{money(f.prev)}</td></tr>
            {rows('rev:').map(([k, v]) => <tr><td>＋ {FIN_NAME[k.slice(4)] ?? k.slice(4)}</td><td class="r num">{money(v)}</td></tr>)}
            <tr class="sum"><th>歳入の合計</th><td class="r num">{money(f.rev)}</td></tr>
            {rows('exp:').map(([k, v]) => <tr><td>− {FIN_NAME[k.slice(4)] ?? k.slice(4)}</td><td class="r num">{money(v)}</td></tr>)}
            <tr class="sum"><th>歳出の合計</th><td class="r num">{money(f.exp)}</td></tr>
            <tr><td>＋ 借入（国債）</td><td class="r num">{money(f.borrow)}</td></tr><tr><td>− 元本の償還</td><td class="r num">{money(f.repay)}</td></tr>
            <tr class="sum"><th>今月の国庫（決算の時点）</th><td class="r num">{money(f.prev + f.rev - f.exp + f.borrow - f.repay)}</td></tr>
          </tbody></table>
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>国債</h2></div>
        <div class="panel-body">
          <p class="small">国庫が足りない月は、自動で国債を発行します。国庫がGDPの5%を超えると、超えた分で自動的に償還します。</p>
          <label class="nslider"><span>金額（GDPの%）</span><input type="range" min={0.5} max={10} step={0.5} value={bond} onInput={(e) => setBond(Number((e.target as HTMLInputElement).value))} aria-label="国債の金額" /><span class="nslider-n num">{bond}%＝{money(unit * bond)}</span></label>
          <div class="row" style={{ gap: 8 }}><button class="btn sm" onClick={() => act(() => sim!.issueBond(unit * bond))}>発行する</button><button class="btn sm" onClick={() => act(() => sim!.repayBond(unit * bond))}>償還する</button></div>
          <h3 class="nh3">産業の構成</h3>
          <div class="nind">{(['農業', '工業', 'サービス', '資源'] as const).map((k, i) => <div><span>{k}</span><i style={{ width: `${d.ind[i]}%` }} /><b class="num">{d.ind[i]}%</b></div>)}</div>
          <p class="tiny sub">産業ごとの生産・雇用・輸出入の管理は、まだ実装していません（構成は開始時の値です）。</p>
        </div>
      </section>
    </div>
  );
}
