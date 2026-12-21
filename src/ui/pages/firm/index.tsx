// 会社経営（/firm）：自分の会社の一覧・設立・会社ごとの経営画面
import { convLinked } from '../../../engine/features';
import { useState } from 'preact/hooks';
import { Building2, Plus, Rocket, Store, Handshake, Archive, Wallet, AlertTriangle } from 'lucide-preact';
import { game, rev, navigate, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty } from '../../components/common';
import '../../../styles/firm.css';
import { FIRM_IND, FIRM_INDS, GROUP_NAME, HQ_CITIES, POLICIES } from '../../../engine/firm/industries';
import { metrics, steadyMargin } from '../../../engine/firm/model';
import type { FirmIndId, PolicyId } from '../../../engine/firm/types';
import { ConfirmHost, F, FirmMark, KV, ListChip, ManInput, Sec, StageChip, act, pc, tn, yo } from './parts';
import { FirmPage } from './firm';
import { SimpleFold } from '../../components/SimpleFold';
import { AdviceBox } from '../../components/Advice';

export function FirmApp({ path }: { path: string }) {
  rev.value;
  const p = path.split('/').filter(Boolean);
  const page = !p[1] ? <FirmHome /> : p[1] === 'new' ? <FoundPage preset={p[2] as FirmIndId | undefined} /> : <FirmPage id={p[1]} tab={p[2] ?? 'ov'} />;
  return <>{page}<ConfirmHost /></>;
}

function FirmHome() {
  rev.value;
  const sim = F(), st = sim.st;
  const mine = st.firms.filter((f) => f.state === 'active');
  const top = mine.filter((f) => !sim.parentOf(f));
  const pers = st.personal;
  const convStores = game.s.conv.stores.length;
  const offers = st.offers.filter((o) => mine.some((f) => f.id === o.firm));
  return (
    <div class="fm-app">
      <header class="fm-home-h">
        <div>
          <h1>会社経営</h1>
          <p class="sub small">会社を設立して事業を育て、資金調達・株式上場・M&Aで企業グループを築きます。会社のお金とあなたの個人資産は別に管理され、あなたに入るのは役員報酬・配当・株式の売却代金だけです。</p>
        </div>
        <a class="btn gold lg" href={hrefOf('/firm/new')}><Plus />会社を設立する</a>
      </header>
      <SimpleFold id="firm-totals" title="出資・役員報酬・配当の累計" sub="自分の会社の株式の評価額と、これまでのお金の出入り">
      <div class="kpis fm-kpis">
        <div class="kpi"><div class="label">自分の会社の株式（非上場分の評価額）</div><div class="value">{yo(sim.assets())}</div></div>
        <div class="kpi"><div class="label">これまでの出資額</div><div class="value">{yo(pers.invested)}</div></div>
        <div class="kpi"><div class="label">役員報酬（手取り）の累計</div><div class="value">{yo(pers.salary)}</div></div>
        <div class="kpi"><div class="label">配当の累計（税引前）</div><div class="value">{yo(pers.divs)}</div></div>
        <div class="kpi"><div class="label">株式売却代金の累計</div><div class="value">{yo(pers.sales)}</div></div>
        {pers.guaranteePaid > 0 && <div class="kpi"><div class="label">個人保証で支払った額</div><div class="value down">{yo(pers.guaranteePaid)}</div></div>}
      </div>
      </SimpleFold>
      {offers.length > 0 && (
        <Sec title={<><Handshake />他社からの提案</>}>
          <ul class="fm-list">
            {offers.map((o) => {
              const f = sim.firm(o.firm)!;
              return (
                <li class="fm-offer">
                  <div class="t"><b>{f.name}</b>：{o.from}から{o.kind === 'invest' ? `${pc(o.pct, 0)}分の出資（1株${o.price.toLocaleString()}円）` : o.kind === 'buyout' ? `全株式の買取り（1株${o.price.toLocaleString()}円）` : `敵対的TOB（1株${o.price.toLocaleString()}円）`}
                    <span class="sub small">　期限 {dayLabel(o.expires)}</span></div>
                  <div class="row fm-btns">
                    {o.kind === 'hostile' ? (<>
                      <button class="btn sm" onClick={() => act(() => sim.answerOffer(o.id, false, 'buyback'))}>自社株買いで対抗</button>
                      <button class="btn sm" onClick={() => act(() => sim.answerOffer(o.id, false, 'whiteknight'))}>友好的な買い手を探す</button>
                      <button class="btn sm ghost" onClick={() => act(() => sim.answerOffer(o.id, false, 'none'))}>株主の判断に任せる</button>
                      <button class="btn sm danger" onClick={() => act(() => sim.answerOffer(o.id, true))}>TOBに賛同する</button>
                    </>) : (<>
                      <button class="btn sm gold" onClick={() => act(() => sim.answerOffer(o.id, true))}>{o.kind === 'invest' ? '出資を受ける' : '売却に応じる'}</button>
                      <button class="btn sm ghost" onClick={() => act(() => sim.answerOffer(o.id, false))}>断る</button>
                    </>)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Sec>
      )}
      {!mine.length ? (
        <Sec title={<><Rocket />最初の会社</>}>
          <div class="fm-empty">
            <p>まだ会社がありません。業種・資本金・持株比率・資金調達の方法を決めて会社を設立しましょう。</p>
            <ul class="small sub">
              <li>飲食店・コインランドリー・ネットショップなどは少ない資本で始められます</li>
              <li>SaaS・AI開発・半導体などは大きな資金が必要ですが、成功すれば大きく育ちます</li>
              <li>銀行・証券・保険には免許と大きな資本金が必要です</li>
            </ul>
            <div class="row fm-btns">
              <a class="btn gold" href={hrefOf('/firm/new')}><Plus />会社を設立する</a>
              {convStores > 0 && !game.s.conv.corp && <a class="btn" href={hrefOf('/firm/new/conv')}><Store />コンビニ事業を法人化する（{convStores}店舗）</a>}
            </div>
          </div>
        </Sec>
      ) : (
        <div class="fm-cards">
          {top.map((f) => <FirmCard id={f.id} />)}
        </div>
      )}
      {mine.length > 0 && convStores > 0 && !game.s.conv.corp && (
        <p class="small sub fm-note"><Store />コンビニ事業（{convStores}店舗）は個人事業のままです。<a href={hrefOf('/firm/new/conv')}>法人化</a>すると、会社の資金で出店し、上場やM&Aの対象にできます。</p>
      )}
      {st.archive.length > 0 && (
        <Sec title={<><Archive />過去の会社</>}>
          <ul class="fm-list small">
            {st.archive.map((a) => <li><b>{a.name}</b>（{FIRM_IND[a.ind]?.name}）<span class="sub">　{dayLabel(a.day)}　{a.why}</span></li>)}
          </ul>
        </Sec>
      )}
    </div>
  );
}

function FirmCard({ id, depth = 0 }: { id: string; depth?: number }) {
  rev.value;
  const sim = F(), f = sim.firm(id)!;
  const m = metrics(f);
  const subs = depth < 3 ? sim.subsOf(f) : [];
  const vp = sim.votePct(f);
  const alerts = f.approvals.length + f.decisions.length + f.demands.filter((d) => d.status === 'open').length;
  const bl = f.segs.flatMap((s) => s.building.map((b) => b.done));
  const next = bl.length ? Math.max(0, Math.min(...bl) - game.day) : -1;
  return (
    <>
      <a class={cls('fm-card', depth > 0 && 'sub')} href={hrefOf(`/firm/${f.id}`)} style={{ marginLeft: `${depth * 14}px` }}>
        <FirmMark f={f} />
        <div class="fm-card-m">
          <div class="fm-card-t"><b>{f.name}</b><StageChip f={f} /><ListChip f={f} />{alerts > 0 && <span class="tag neg"><AlertTriangle />要対応 {alerts}</span>}{next >= 0 && <span class="tag gold">建設中 {bl.length}（次の完成まで{next}日）</span>}</div>
          <div class="sub small">{FIRM_IND[f.ind].name}・{f.hq}・従業員 {f.emp.toLocaleString()}人{depth > 0 ? `・グループの持分 ${pc(subs.length >= 0 ? (sim.parentOf(f)?.h.shares ?? 0) / f.shares : 0, 0)}` : `・あなたの議決権 ${pc(vp, 1)}`}</div>
          <div class="fm-card-n">
            <span><i>企業価値</i><b class="num">{yo(f.value)}</b></span>
            <span><i>売上（年）</i><b class="num">{yo(m.rev)}</b></span>
            <span><i>営業利益</i><b class={cls('num', tn(m.op))}>{yo(m.op)}</b></span>
            <span><i>現金</i><b class="num">{yo(f.cash)}</b></span>
          </div>
        </div>
      </a>
      {subs.map((s) => <FirmCard id={s.f.id} depth={depth + 1} />)}
    </>
  );
}

// ====================== 設立（手順形式） ======================
const FOUND_STEPS = ['業種', '会社の概要', '資本金と資金調達', '確認'];
function FoundPage({ preset }: { preset?: FirmIndId }) {
  rev.value;
  const sim = F();
  const [ind, setInd] = useState<FirmIndId>(preset ?? 'restaurant');
  const d = FIRM_IND[ind];
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [hq, setHq] = useState(HQ_CITIES[0]);
  const defCap = (x: typeof d) => Math.max(x.minCap, Math.min(Math.round(x.unitCost * 2 / 1e6) * 1e6, Math.floor(game.s.cash * 0.8 / 1e5) * 1e5));
  const [cap, setCap] = useState(defCap(d));
  const [pct, setPct] = useState(100);
  const [emp, setEmp] = useState(Math.max(1, Math.ceil(d.staff)));
  const [units, setUnits] = useState(convLinked(ind) ? 0 : 1);
  const [policy, setPolicy] = useState<PolicyId>('stable');
  const [loan, setLoan] = useState(0);
  const [angel, setAngel] = useState(0);
  const [step, setStep] = useState(0);
  const pick = (id: FirmIndId) => { const x = FIRM_IND[id]; setInd(id); setCap(defCap(x)); setEmp(Math.max(1, Math.ceil(x.staff))); setUnits(convLinked(id) ? 0 : 1); };
  const bad = sim.foundCheck({ ind, capital: cap, founderPct: pct / 100 });
  const mineCash = cap * pct / 100;
  const buildCost = (d.unitCost || 0) * units * game.s.conv.priceLevel;
  const burn = (emp * d.wage + 120e4 + emp * 12e4) / 12;
  const startCash = cap + loan + angel - (d.license?.cost ?? 0) - buildCost;
  const groups = ['service', 'tech', 'industry', 'finance'] as const;
  const convN = game.s.conv.stores.length;
  const submit = () => {
    if (act(() => sim.found({ name, ind, desc, hq, capital: cap, founderPct: pct / 100, emp, units, policy, loan, angel }), `${name}を設立しました`)) {
      const f = sim.st.firms[sim.st.firms.length - 1];
      navigate(`/firm/${f.id}`);
    }
  };
  return (
    <div class="fm-app">
      <header class="fm-home-h"><div><h1>会社の設立</h1><p class="sub small">数値は日本の業界平均などを参考にした「ゲーム独自の設定値」です。</p></div></header>
      <ol class="fm-stepper" aria-label="設立の手順">
        {FOUND_STEPS.map((t, i) => <li class={cls(i < step && 'done', i === step && 'cur')}><button onClick={() => i < step && setStep(i)} disabled={i > step} aria-current={i === step ? 'step' : undefined}><span class="n">{i < step ? '✓' : i + 1}</span>{t}</button></li>)}
      </ol>
      <div class="fm-found one">
        {step === 0 && <Sec title={<><Building2 />業種</>}>
          {groups.map((g) => (
            <div class="fm-indg">
              <div class="sub small">{GROUP_NAME[g]}</div>
              <div class="fm-chips">
                {FIRM_INDS.filter((x) => x.group === g && x.id !== 'holding').map((x) => <button class={cls('chip', ind === x.id && 'on')} aria-pressed={ind === x.id} onClick={() => pick(x.id)}>{x.name}</button>)}
              </div>
            </div>
          ))}
          <div class="fm-inddesc">
            <p>{d.desc}</p>
            <KV rows={[
              ['最低資本金', yo(d.minCap)],
              [`${d.unit}1つの建設費`, d.unitCost ? yo(d.unitCost) : '—'],
              [`${d.unit}1つの年間売上（成熟後）`, d.unitRev ? yo(d.unitRev * (d.base ?? 1)) : '—'],
              ['標準的な営業利益率', d.unitRev ? pc(steadyMargin(d)) : '—'],
              ['景気の影響', d.beta >= 1.3 ? '大きい' : d.beta >= 0.7 ? 'ふつう' : '小さい'],
              ['参入の難しさ', d.barrier >= 0.7 ? '高い' : d.barrier >= 0.4 ? 'ふつう' : '低い'],
              ['必要な許認可', d.license ? `${d.license.name}（${yo(d.license.cost)}${d.license.minCap > 0 ? `・資本金${yo(d.license.minCap)}以上` : ''}${d.license.netWorth > 0 ? `・出資者の純資産${yo(d.license.netWorth)}以上` : ''}）` : 'なし'],
            ]} />
            {convLinked(ind) && <p class="small fm-note"><Store />{convN > 0 ? `いま経営している${convN}店舗を現物出資として会社に引き継ぎます。以後の出店・経費は会社の口座から払います。` : '会社としてコンビニ事業を始めます。店舗は「コンビニ店舗一覧・本部」から会社の資金で出店します。'}</p>}
          </div>
        </Sec>}
        {step === 1 && <Sec title="会社の概要">
          <div class="fm-form">
            <div class="field"><label>会社名</label><input class="input" value={name} maxLength={24} placeholder="例：みなと食堂株式会社" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
            <div class="field"><label>事業内容（任意）</label><input class="input" value={desc} maxLength={60} placeholder={d.desc} onInput={(e) => setDesc((e.target as HTMLInputElement).value)} /></div>
            <div class="field"><label>本社所在地</label><select class="input" value={hq} onChange={(e) => setHq((e.target as HTMLSelectElement).value)}>{HQ_CITIES.map((c) => <option>{c}</option>)}</select></div>
            <div class="field"><label>経営方針</label><select class="input" value={policy} onChange={(e) => setPolicy((e.target as HTMLSelectElement).value as PolicyId)}>{POLICIES.map((p) => <option value={p.id}>{p.name}</option>)}</select><span class="small sub">{POLICIES.find((p) => p.id === policy)?.desc}</span></div>
          </div>
        </Sec>}
        {step === 2 && <Sec title={<><Wallet />資本金と資金調達</>}>
          <div class="fm-form">
            <ManInput label="資本金" value={cap} onInput={setCap} step={100} />
            <div class="field"><label>あなたの持株比率：{pct}%（残りは共同創業者が出資）</label><input type="range" min={10} max={100} step={5} value={pct} onInput={(e) => setPct(Number((e.target as HTMLInputElement).value))} aria-label="あなたの持株比率" /></div>
            <ManInput label="創業融資（代表者の個人保証つき・7年返済）" value={loan} onInput={setLoan} step={100} />
            <ManInput label="エンジェル投資家からの出資" value={angel} onInput={setAngel} step={100} />
            <div class="field"><label>最初の従業員数</label><input class="input num" type="number" min={1} max={2000} value={emp} onInput={(e) => setEmp(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} /></div>
            {!convLinked(ind) && <div class="field"><label>最初に建設する{d.unit}の数</label><input class="input num" type="number" min={0} max={5} value={units} onInput={(e) => setUnits(Math.max(0, Math.min(5, Number((e.target as HTMLInputElement).value) || 0)))} /></div>}
          </div>
          <KV rows={[
            ['あなたの出資額（現金から）', yo(mineCash), mineCash > game.s.cash ? 'down' : ''],
            ['あなたの現金', yo(game.s.cash)],
            ['建設費・許認可の費用', yo(buildCost + (d.license?.cost ?? 0))],
            ['設立後の会社の現金（目安）', yo(startCash), startCash < 0 ? 'down' : ''],
            ['人件費などの固定費（月）', yo(burn)],
            ['売上がなくても続けられる期間', burn > 0 ? `約${Math.max(0, Math.floor(startCash / burn))}か月` : '—', startCash / Math.max(1, burn) < 6 ? 'down' : ''],
          ]} />
          {loan > 0 && <p class="small fm-warn"><AlertTriangle />個人保証つきの借入は、会社が倒産すると返しきれなかった分をあなたが払います。</p>}
          {angel > 0 && <p class="small sub">エンジェル投資家の出資で、あなたの持株比率は下がります（評価額は資本金の1.5倍か出資額の3倍の大きい方）。</p>}
          <div class="form-err" role="alert">{bad ?? (mineCash > game.s.cash ? '出資額が現金を超えています' : '')}</div>
        </Sec>}
        {step === 2 && <AdviceBox ctx={{ kind: 'found', ind, capital: mineCash, emp, loan, cash: game.s.cash, months: burn > 0 ? Math.floor(startCash / burn) : 99 }} title="アドバイザーの助言（業種・初期費用）" />}
        {step === 3 && <Sec title="内容の確認">
          <KV rows={[
            ['会社名', name || '（未入力）'], ['業種', d.name], ['本社', hq], ['経営方針', POLICIES.find((p) => p.id === policy)?.name ?? ''],
            ['資本金', yo(cap)], ['あなたの持株比率', `${pct}%`], ['あなたの出資額（現金から）', yo(mineCash), mineCash > game.s.cash ? 'down' : ''],
            ['創業融資（個人保証）', loan > 0 ? yo(loan) : 'なし'], ['エンジェル投資家', angel > 0 ? yo(angel) : 'なし'],
            ['最初の従業員', `${emp}人`], ...(!convLinked(ind) ? [[`最初の${d.unit}`, `${units}`] as [string, string]] : []),
            ['設立後の会社の現金（目安）', yo(startCash), startCash < 0 ? 'down' : ''], ['売上がなくても続けられる期間', burn > 0 ? `約${Math.max(0, Math.floor(startCash / burn))}か月` : '—'],
          ]} />
          <div class="form-err" role="alert">{bad ?? (mineCash > game.s.cash ? '出資額が現金を超えています' : !name.trim() ? '会社名を入力してください（手順2）' : '')}</div>
          <button class="btn gold lg block" disabled={!!bad || !name.trim() || mineCash > game.s.cash} onClick={submit}><Rocket />この内容で設立する</button>
        </Sec>}
      </div>
      <div class="fm-stepnav">
        <button class="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>戻る</button>
        {step < 3 && <button class="btn gold" disabled={step === 1 && !name.trim()} onClick={() => setStep(step + 1)}>次へ：{FOUND_STEPS[step + 1]}</button>}
      </div>
    </div>
  );
}
