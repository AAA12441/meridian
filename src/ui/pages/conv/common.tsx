import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { AlertTriangle, Bot, Gift, Megaphone, UserCog, CloudRain, CloudSnow, Cloud, Plus, Store as StoreIcon, Sun, Thermometer, Wind, Snowflake } from 'lucide-preact';
import { AREAS, AREA_MAP, CONTRACTS, CONTRACT_MAP, type ContractId, CAMPAIGNS, CAMPAIGN_MAP, HQ_LEVELS, POLICIES, ROLE_MAP, SEASONS, STORE_TYPES, TYPE_MAP, WEEKDAYS, type PolicyId, type AreaId, type StoreTypeId, type Weather } from '../../../engine/conv/data';
import { grossProfit, opProfit, season, weekday } from '../../../engine/conv/sim';
import type { Store } from '../../../engine/conv/types';
import { convStoreId, currentStore, game, hrefOf, navigate, rev, route, toast } from '../../store';
import { Modal, Toggle, isMobile } from '../../components/common';
import { cls, signedYen, shortYen, tone, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';

export const CONV_TABS = [
  { path: '/conv', label: '店舗ビュー' },
  { path: '/conv/dashboard', label: '経営ダッシュボード' },
  { path: '/conv/products', label: '商品・仕入れ' },
  { path: '/conv/inventory', label: '在庫管理' },
  { path: '/conv/staff', label: '従業員管理' },
  { path: '/conv/equipment', label: '設備・拡張' },
  { path: '/conv/stores', label: '店舗一覧・本部' },
  { path: '/conv/analytics', label: '経営分析' },
];

const WEATHER: Record<Weather, { name: string; icon: any }> = {
  sunny: { name: '晴れ', icon: Sun }, cloudy: { name: 'くもり', icon: Cloud }, rain: { name: '雨', icon: CloudRain },
  heat: { name: '猛暑', icon: Thermometer }, cold: { name: '寒波', icon: Snowflake }, typhoon: { name: '台風', icon: Wind }, snow: { name: '大雪', icon: CloudSnow },
};

export function WeatherChip() {
  const w = WEATHER[game.s.conv.weather];
  const d = game.day;
  const hour = (game.s.tick % 8) * 3;
  return (
    <span class="tag conv-tag" title="天気・季節・曜日は来店客数と売れ筋に影響します">
      <w.icon size={12} />{w.name}・{SEASONS[season(d)]}・{WEEKDAYS[weekday(d)]}曜・{hour}時台
    </span>
  );
}

/** コンビニ経営画面の共通ヘッダー（所持金・店舗利益・時間・店舗選択・サブメニュー） */
export function ConvShell({ title, desc, children, needStore = true, actions }: { title: string; desc: string; children: ComponentChildren; needStore?: boolean; actions?: ComponentChildren }) {
  rev.value;
  const c = game.s.conv;
  const st = currentStore();
  const [opening, setOpening] = useState(false);
  const todayOp = c.stores.reduce((a, s) => a + grossProfit(s.today), 0);
  const last = c.chainHistory[c.chainHistory.length - 1];
  const lv = game.conv.hqLevel();
  const cur = route.value;
  return (
    <div class="stack conv">
      <div class="conv-head">
        <div>
          <h1>{title}</h1>
          <p>{desc}</p>
        </div>
        <div class="conv-metrics">
          <div class="hide-sm"><span class="label">{game.s.conv.corp ? '会社の現金' : '現金残高'}</span><span class="num">{yen(game.bizCash())}</span></div>
          <div><span class="label">本日の粗利益（全店）</span><span class={cls('num', tone(todayOp))}>{signedYen(todayOp)}</span></div>
          <div><span class="label">前日の営業利益</span><span class={cls('num', last ? tone(opProfit(last)) : '')}>{last ? signedYen(opProfit(last)) : '—'}</span></div>
          <div><span class="label">店舗評価額</span><span class="num">{shortYen(game.bizValue())}</span></div>
          <div class="hide-sm"><span class="label">本部レベル</span><span class="num">Lv{lv} {HQ_LEVELS[lv - 1].name}</span></div>
        </div>
      </div>
      <div class="conv-nav">
        <div class="tabs" role="tablist" aria-label="コンビニ経営メニュー">
          {CONV_TABS.map((t) => <a role="tab" aria-selected={cur === t.path} class={cls('tab-link', cur === t.path && 'on')} href={hrefOf(t.path)}>{t.label}</a>)}
        </div>
        <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <WeatherChip />
          {c.stores.length > 0 && (
            <select class="input store-select" value={st?.id} onChange={(e) => { convStoreId.value = Number((e.target as HTMLSelectElement).value); }} aria-label="表示する店舗">
              {c.stores.map((s) => <option value={s.id}>{s.name}（{TYPE_MAP[s.type].name}）</option>)}
            </select>
          )}
          {actions}
          <button class="btn sm gold" onClick={() => setOpening(true)}><Plus />新規出店</button>
        </div>
      </div>
      {c.arrears > 0 && <div class="conv-warn"><AlertTriangle size={15} />現金不足で未払いの経費が {yen(c.arrears)} あります。今後の売上から優先的に支払われます。</div>}
      {st && <RestockBanner />}
      {needStore && !st ? <FirstStore onOpen={() => setOpening(true)} /> : children}
      {opening && <OpenStoreModal onClose={() => setOpening(false)} />}
    </div>
  );
}

/** 在庫が少ないのに自動発注が動いていない店舗への案内（ワンクリックで目標在庫まで発注） */
function RestockBanner() {
  const st = currentStore();
  if (!st || !st.open) return null;
  const conv = game.conv;
  if (conv.autoOrdering(st)) return null;
  let short = 0, cost = 0;
  st.prods.forEach((ps, i) => {
    if (!ps.carry || !conv.sellable(st, i)) return;
    const pos = conv.stockOf(ps) + conv.inTransit(st, i);
    if (pos < ps.min || pos === 0) { short++; const q = Math.max(0, ps.target - pos); cost += conv.unitCost(i, st.supplier, q) * q; }
  });
  if (short < 3) return null;
  const order = () => {
    if (!game.guard('quick-order', 600)) return;
    const r = conv.orderToTargets(st, false, st.supplier, Infinity);
    if (r && r.ok) { sfx.play('trade'); toast(`${st.name}：${short}品目を目標在庫まで発注しました（${yen(r.total ?? 0)}）`, 'pos'); }
    else toast((r as any)?.error ?? '発注できませんでした', 'neg');
    game.afterChange();
  };
  return (
    <div class="conv-warn restock">
      <AlertTriangle size={15} />
      <span class="grow">{st.name}で{short}品目の在庫が最低在庫を下回っています。日配品は毎日の仕入れが必要です{conv.unlocked('autoOrder') ? '（自動発注システムを導入すると自動化できます）' : '（本部レベル2で自動発注が解放されます）'}。</span>
      <button class="btn sm gold" onClick={order}>目標在庫まで発注（約{yen(Math.round(cost + conv.logisticsFee(st)))}）</button>
    </div>
  );
}

function FirstStore({ onOpen }: { onOpen: () => void }) {
  const f = game.conv.forecast('small', 'residential');
  return (
    <section class="panel conv-empty">
      <div class="panel-body" style={{ padding: 28, textAlign: 'center' }}>
        <StoreIcon size={36} class="gold" />
        <h2 style={{ fontSize: 20, margin: '10px 0 6px' }}>まだ店舗がありません</h2>
        <p class="sub" style={{ maxWidth: 560, margin: '0 auto' }}>コンビニを開くと、仕入れた商品が売れるたびに売上が共通の現金残高に入ります。家賃・人件費・光熱費も同じ残高から毎日支払われます。最初は少ない資金で始められる小型店がおすすめです（住宅街なら1日の営業利益は約{yen(Math.round(f.profit / 1000) * 1000)}の見込み）。</p>
        <button class="btn gold lg" style={{ marginTop: 16 }} onClick={onOpen}><Plus />最初の店舗を出店する</button>
      </div>
    </section>
  );
}

export function OpenStoreModal({ onClose }: { onClose: () => void }) {
  rev.value;
  const conv = game.conv;
  const [type, setType] = useState<StoreTypeId>(conv.c.stores.length ? 'standard' : 'small');
  const [area, setArea] = useState<AreaId>('residential');
  const [name, setName] = useState('');
  const [stock, setStock] = useState(true);
  const [hire, setHire] = useState(true);
  const [mgr, setMgr] = useState(true);
  const [contract, setContract] = useState<ContractId>(game.bizCash() < 20_000_000 ? 'C' : 'A');
  const [loan, setLoan] = useState(game.bizCash() < conv.openCost(conv.c.stores.length ? 'standard' : 'small', 'residential', 'C') * 1.4);
  const [err, setErr] = useState('');
  const f = conv.forecast(type, area, contract);
  const lt = conv.loanTerms(f.invest);
  const loanInt = Math.round(lt.principal * lt.rate / 100 / 12);
  const t = TYPE_MAP[type];
  const a = AREA_MAP[area];
  const stockCost = Math.round(f.sales * 0.75);
  const mWage = conv.managerWage(type);
  // 店長は朝昼シフトに入るので、アルバイト1人分の給与が浮く
  const mgrExtra = mgr ? mWage - (t.unmanned ? 0 : ROLE_MAP.part.wage * conv.c.wageLevel) : 0;
  const profit = f.profit - mgrExtra;
  const total = f.invest - (loan ? lt.principal : 0) + (stock ? stockCost : 0);
  const open = () => {
    if (!game.guard('open-store', 600)) return;
    const r = conv.openStore(type, area, { name, initialStock: stock, hireStaff: hire, manager: mgr, contract, loan });
    if (!r.ok) { setErr(r.error ?? '出店できませんでした'); sfx.play('error'); return; }
    playSfx('cv.open');
    convStoreId.value = r.store!.id;
    game.afterChange();
    toast(`${r.store!.name}を開店しました`, 'gold');
    onClose();
    navigate('/conv');
  };
  return (
    <Modal title="新規出店" onClose={onClose} wide>
      <div class="stack" style={{ gap: 14 }}>
        <div>
          <div class="lab small sub" style={{ marginBottom: 6 }}>店舗タイプ</div>
          <div class="pick-grid">
            {STORE_TYPES.map((x) => {
              const locked = !conv.canOpen(x.id);
              return (
                <button class={cls('pick', type === x.id && 'on')} disabled={locked} onClick={() => setType(x.id)} aria-pressed={type === x.id}>
                  <b>{x.name}</b>
                  <span class="num small">{shortYen(conv.openCost(x.id, area, contract))}</span>
                  <span class="tiny sub">{locked ? `本部レベル${x.unlock}で解放` : x.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div class="lab small sub" style={{ marginBottom: 6 }}>出店エリア</div>
          <div class="pick-grid area">
            {AREAS.map((x) => (
              <button class={cls('pick', area === x.id && 'on')} onClick={() => setArea(x.id)} aria-pressed={area === x.id}>
                <b>{x.name}</b>
                <span class="tiny sub">集客 {x.traffic >= 1.6 ? '非常に高い' : x.traffic >= 1.3 ? '高' : x.traffic >= 0.95 ? '中' : '低〜中'}・家賃 {x.rent >= 2 ? '非常に高い' : x.rent >= 1.4 ? '高' : x.rent >= 0.9 ? '中' : '低'}</span>
                <span class="tiny">{x.feature}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <div class="lab small sub" style={{ marginBottom: 6 }}>本部との契約</div>
          <div class="contract-pick">
            {CONTRACTS.map((x) => (
              <button class={cls('pick', contract === x.id && 'on')} onClick={() => setContract(x.id)} aria-pressed={contract === x.id}>
                <b>{x.name}</b>
                <span class="num small">開業費 {shortYen(conv.openCost(type, area, x.id))}</span>
                <span class="tiny sub">{x.desc}</span>
              </button>
            ))}
          </div>
        </div>
        <div class="forecast">
          <div class="fc-grid">
            <div><span class="label">初期投資額</span><b class="num">{yen(f.invest)}</b></div>
            <div><span class="label">予想来店客数</span><b class="num">{f.cust.toLocaleString()}人/日</b></div>
            <div><span class="label">予想客単価</span><b class="num">{yen(Math.round(f.ticket))}</b></div>
            <div><span class="label">予想売上</span><b class="num">{yen(Math.round(f.sales))}/日</b></div>
            <div><span class="label">本部チャージ</span><b class="num">{yen(Math.round(f.royalty))}/日</b></div>
            <div><span class="label">家賃{CONTRACT_MAP[contract].rent ? '' : '（本部負担）'}</span><b class="num">{yen(Math.round(f.rent))}/日</b></div>
            <div><span class="label">人件費の目安</span><b class="num">{yen(Math.round(f.wages))}/日</b></div>
            <div><span class="label">予想営業利益{mgr ? '（店長込み）' : ''}</span><b class={cls('num', tone(profit))}>{signedYen(Math.round(profit))}/日</b></div>
            <div><span class="label">月間営業利益の目安</span><b class={cls('num', tone(profit))}>{signedYen(Math.round(profit * 20))}</b></div>
            <div><span class="label">投資回収期間</span><b class="num">{profit > 0 ? `約${(f.invest / profit / 240).toFixed(1)}年` : '回収困難'}</b></div>
          </div>
          <p class="small sub" style={{ marginTop: 8 }}>競合状況：{f.comp >= 0.2 ? '激しい' : f.comp >= 0.12 ? 'ふつう' : '少ない'}（{Math.round(f.comp * 100)}%の客が他店へ）・想定客層：{f.mix.join('、')}・推奨人員 {f.staffPerShift.join('/')}人（朝昼/夕方/深夜）</p>
          <p class="tiny support-note"><Gift size={12} />開店から30日間は「開業支援」：オープン効果で客が最大30%増え、赤字になった日は出店支援金で補てんされます。</p>
          <p class="tiny mute">営業利益は、仕入れ原価・本部チャージ・人件費・賃料・光熱費・廃棄・減価償却費などを引いた後の額です。税金（黒字の30%）と借入の返済は含みません。</p>
          <p class="tiny mute">予想は標準的な経営をした場合の目安です。実際の売上は品ぞろえ・価格・人員・天候・景気で変わります。</p>
        </div>
        <div class="row wrap" style={{ gap: 16 }}>
          <div class="field" style={{ flex: '1 1 240px' }}>
            <label for="store-name">店舗名</label>
            <input id="store-name" class="input" placeholder={conv.defaultStoreName(area)} value={name} maxLength={24} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </div>
          <label class="row small mgr-opt" style={{ gap: 8 }}><input type="checkbox" checked={mgr} onChange={(e) => setMgr((e.target as HTMLInputElement).checked)} /><span><b>店長を置いて自動で運営</b>（日給{yen(mWage)}）<br /><span class="tiny sub">仕入れ・値引き・シフト・採用・トラブル対応を店長が毎日行います</span></span></label>
          <label class="row small" style={{ gap: 8 }}><input type="checkbox" checked={stock} onChange={(e) => setStock((e.target as HTMLInputElement).checked)} />初期在庫を発注（約{shortYen(stockCost)}）</label>
          <label class="row small mgr-opt" style={{ gap: 8 }}><input type="checkbox" checked={loan} onChange={(e) => setLoan((e.target as HTMLInputElement).checked)} /><span><b>開業ローンを使う</b>（{shortYen(lt.principal)}・年{lt.rate.toFixed(1)}%・{lt.months}か月）<br /><span class="tiny sub">毎月末に元本 {shortYen(lt.pay)}＋利息 約{shortYen(loanInt)} を返済。自己資金は {shortYen(f.invest - lt.principal)} で済みます</span></span></label>
          {!t.unmanned && <label class="row small" style={{ gap: 8 }}><input type="checkbox" checked={hire} onChange={(e) => setHire((e.target as HTMLInputElement).checked)} />推奨人数のアルバイトを採用</label>}
        </div>
        <div class="row between wrap sheet-actions">
          <span class="small">{loan ? '自己資金の目安' : '合計の目安'} <b class="num">{yen(total)}</b>（{game.s.conv.corp ? '会社の現金' : '現金'} {yen(game.bizCash())}）・{a.name}の{t.name}</span>
          <div class="row"><span class="form-err">{err}</span><button class="btn" onClick={onClose}>やめる</button><button class="btn gold" onClick={open} disabled={!conv.canOpen(type)}>出店する</button></div>
        </div>
      </div>
    </Modal>
  );
}

export function DecisionCards() {
  rev.value;
  const ds = game.s.conv.decisions;
  if (!ds.length) return null;
  return (
    <div class="decisions">
      {ds.map((d) => {
        const st = game.conv.store(d.storeId);
        return (
          <section class="panel decision" key={d.id}>
            <div class="panel-body">
              <div class="row between"><b>{d.title}</b><span class="tiny sub">{st?.name}・期限 {d.expires + 1}日目</span></div>
              <p class="small sub" style={{ margin: '4px 0 10px' }}>{d.body}</p>
              <div class="row wrap">
                {d.options.map((o, i) => (
                  <button class={cls('btn sm', i === 0 && 'gold')} onClick={() => { game.conv.resolve(d.id, i); game.afterChange(); sfx.play('click'); }} title={o.desc}>{o.label}</button>
                ))}
              </div>
              <p class="tiny mute" style={{ marginTop: 6 }}>{d.options.map((o) => `${o.label}：${o.desc}`).join('／')}。期限までに選ばないと「{d.options[d.defaultIndex].label}」になります。</p>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function Assistant({ limit = 5 }: { limit?: number }) {
  rev.value;
  const tips = game.conv.advice();
  const ai = game.conv.unlocked('assistant');
  const shown = tips.slice(0, ai ? limit : Math.min(2, limit));
  return (
    <section class="panel">
      <div class="panel-head"><h2><Bot />{ai ? 'AI経営アシスタント' : '経営のヒント'}</h2>{!ai && <span class="tiny sub">本部Lv4で詳しい分析</span>}</div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        {shown.length === 0 ? <p class="small sub">大きな問題は見つかりません。</p> : shown.map((t) => (
          <p class={cls('small advice', t.tone)}>{t.text}</p>
        ))}
      </div>
    </section>
  );
}

/** 店長の状態と経営方針。店長がいなければ採用・任命への導線を出す */
export function ManagerCard() {
  rev.value;
  const st = currentStore();
  if (!st) return null;
  const conv = game.conv;
  const m = st.staff.find((x) => x.role === 'manager');
  const [sell, setSell] = useState(false);
  const act = (r: { ok: boolean; error?: string }, msg: string) => { if (!r.ok) { toast(r.error ?? 'できませんでした', 'neg'); sfx.play('error'); } else { toast(msg, 'gold'); sfx.play('coin'); } game.afterChange(); };
  return (
    <section class={cls('panel mgr-card', m && st.delegated && 'on')}>
      <div class="panel-body">
        <div class="row between" style={{ gap: 8 }}>
          <div class="row" style={{ gap: 10, minWidth: 0 }}>
            <span class="mgr-ic"><UserCog size={18} /></span>
            <div style={{ minWidth: 0 }}>
              <b class="small">{m ? `店長 ${m.name}` : '店長がいません'}</b>
              <div class="tiny sub">{m ? (st.delegated ? '発注・値引き・シフト・採用・トラブル対応を自動で実行中' : '自動運営は停止中（手動で経営）') : '店長を置くと、この店舗は放っておいても毎日回ります'}</div>
            </div>
          </div>
          {m ? <Toggle checked={st.delegated} label="店長に任せる" onChange={(v) => { st.delegated = v; if (v) st.autoOrder = true; game.afterChange(); }} />
            : <button class="btn sm gold" onClick={() => act(conv.hireManager(st), '店長を採用し、運営を任せました')}>店長を採用（日給{yen(conv.managerWage(st.type))}）</button>}
        </div>
        {m && (
          <div class="row wrap" style={{ gap: 6, marginTop: 10 }}>
            {POLICIES.map((p) => (
              <button class={cls('chip', st.policy === p.id && 'on')} title={p.desc} onClick={() => { st.policy = p.id as PolicyId; game.afterChange(); }} aria-pressed={st.policy === p.id}>{p.name}</button>
            ))}
          </div>
        )}
        {m && <p class="tiny sub" style={{ marginTop: 6 }}>{POLICIES.find((p) => p.id === st.policy)?.desc}</p>}
        {conv.supportDaysLeft(st) > 0 && (
          <p class="tiny support-note"><Gift size={12} />開業支援中・あと{conv.supportDaysLeft(st)}日：赤字の日は出店支援金で補てんされます（累計 {yen(st.history.reduce((a, r) => a + (r.sup ?? 0), 0))}）</p>
        )}
        <div class="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button class="btn sm ghost danger" onClick={() => setSell(true)}>この店舗を売却</button>
        </div>
      </div>
      {sell && <SellStoreModal st={st} onClose={() => setSell(false)} />}
    </section>
  );
}

/** 販促キャンペーン */
export function CampaignPanel() {
  rev.value;
  const st = currentStore();
  if (!st) return null;
  const conv = game.conv;
  const run = st.campRun && st.campRun.until >= game.day ? st.campRun : null;
  const runDef = run ? CAMPAIGN_MAP[run.id] : null;
  const act = (id: string) => { const r = conv.runCampaign(st, id); if (!r.ok) { toast(r.error ?? 'できませんでした', 'neg'); sfx.play('error'); } else { playSfx('cv.campaign'); } game.afterChange(); };
  const hasMgr = conv.hasManager(st) && st.delegated;
  return (
    <section class="panel camp-panel">
      <div class="panel-head"><h2><Megaphone />販促キャンペーン</h2>
        {hasMgr && <Toggle checked={!!st.autoCampaign} label="店長に任せる" onChange={(v) => { st.autoCampaign = v; game.afterChange(); }} />}
      </div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        {run && runDef && <div class="camp-run"><b>{runDef.name}</b> 実施中・あと{run.until - game.day + 1}日（客足 +{Math.round(runDef.lift * 100)}%）</div>}
        <div class="camp-grid">
          {CAMPAIGNS.map((d) => {
            const why = conv.campaignAvailable(st, d);
            const cost = conv.campaignCost(st, d);
            return (
              <button class={cls('camp-card', d.season && 'season')} disabled={!!why} onClick={() => act(d.id)} title={why ?? d.desc}>
                <b>{d.name}</b>
                <span class="tiny sub">{d.desc}</span>
                <span class="tiny">{d.days}日間・客足 +{Math.round(d.lift * 100)}%・費用 {shortYen(cost)}</span>
                {why && <span class="tiny mute">{why}</span>}
              </button>
            );
          })}
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>費用は店舗の売上規模で決まり、うまくいけば費用の約2倍の粗利が見込めます。季節企画は対応する季節だけ実施できます。</p>
      </div>
    </section>
  );
}

/** 店舗売却の確認（内訳つき） */
export function SellStoreModal({ st, onClose }: { st: Store; onClose: () => void }) {
  const conv = game.conv;
  const q = conv.saleQuote(st);
  const diff = q.total - q.invested;
  const sell = () => {
    conv.sellStore(st.id);
    if (convStoreId.value === st.id) convStoreId.value = null;
    playSfx('cv.sell');
    game.afterChange();
    onClose();
  };
  return (
    <Modal title={`${st.name}を売却しますか？`} onClose={onClose}>
      <dl class="sale-dl">
        <div><dt>建物・設備（居抜き・簿価の85%）</dt><dd>{yen(q.building)}</dd></div>
        <div><dt>在庫（原価の90%）</dt><dd>{yen(q.stock)}</dd></div>
        {q.transit > 0 && <div><dt>配送中の商品</dt><dd>{yen(q.transit)}</dd></div>}
        <div><dt>営業権（のれん）</dt><dd>{q.goodwill > 0 ? yen(q.goodwill) : <span class="sub">なし</span>}</dd></div>
        <div class="total"><dt>売却額</dt><dd>{yen(q.total)}</dd></div>
      </dl>
      <p class="small sub">出店・設備に使った額 {yen(q.invested)} に対して <b class={tone(diff)}>{signedYen(diff)}</b>。{q.goodwill > 0 ? `直近の平均利益 ${yen(Math.round(q.avgProfit))}/日 の60日分がのれんとして上乗せされています。` : '開業支援期間が明けて黒字の実績が7日以上あると、のれんが上乗せされます。'}従業員は買い手に引き継がれます。</p>
      <div class="row sheet-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button class="btn" onClick={onClose}>やめる</button>
        <button class="btn gold" onClick={sell}>{yen(q.total)}で売却する</button>
      </div>
    </Modal>
  );
}

export const storeLabel = (s: Store) => `${s.name}（${TYPE_MAP[s.type].name}）`;
