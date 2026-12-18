// 国家運営モード：入口（新規開始・続きから・セーブ管理・チュートリアル・遊び方・実績・国家記録・設定・戻る）
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Play, Plus, HardDrive, GraduationCap, BookOpen, Award, ScrollText, Settings, ArrowLeft, Copy, Trash2, Pencil, History, Landmark } from 'lucide-preact';
import { NATIONS, NDEF, GOV_NAME, LEADER_BG, PARTIES, partiesFor, REGIONS, NATION_DATA_NOTE, INIT_TREATY_NOTE } from '../../engine/nation/data';
import { ACHIEVEMENTS, NDIFF } from '../../engine/nation/content';
import type { AutoPlan, GovType, NDifficulty, NationSetup } from '../../engine/nation/types';
import { newNationState } from '../../engine/nation/setup';
import { NATION_ARMS, ARM, ARM_COL_NAME } from '../../engine/nation/arms/catalog';
import { PlanCards } from './pages/Interior';
import type { BackupMeta } from '../../engine/nation/store';
import { navigate, hrefOf, settings, setSettings } from '../store';
import { cls } from '../format';
import { Flag, GLOSSARY, NModal, ymText, people, money } from './parts';
import { loadBackup, loadNation, npref, nrev, refreshSlots, saves, setPref, sim, slotList, startNation, ntoast, type AutoSave } from './nstore';
import { AudioSettings } from './audioBridge';

const when = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function Gate({ sub }: { sub: string }) {
  nrev.value;
  useEffect(() => { void refreshSlots(); }, [sub]);
  const body = sub === 'new' ? <NewGame /> : sub === 'tutorial' ? <NewGame tutorial /> : sub === 'saves' ? <Saves /> : sub === 'help' ? <HowTo /> : sub === 'ach' ? <Ach /> : sub === 'records' ? <Records /> : sub === 'settings' ? <NSettings /> : <Menu />;
  return (
    <div class="ngate">
      <header class="ngate-h">
        <div class="ngate-logo"><Landmark aria-hidden="true" /><div><h1>国家運営モード</h1><p>MERIDIAN ― 実在の194か国から一国を選び、架空の未来を率いる</p></div></div>
        {sub && <a class="btn" href={hrefOf('/nation')}><ArrowLeft />入口へ戻る</a>}
      </header>
      <main class="ngate-b">{body}</main>
    </div>
  );
}

function Menu() {
  nrev.value;
  const slots = slotList.value, last = slots[npref.value.last - 1] ? npref.value.last : slots.findIndex((x) => x) + 1;
  const cont = async () => { if (last && (await loadNation(last))) navigate('/nation/play/home'); };
  const items: [string, string, typeof Play, () => void, boolean?][] = [
    ['続きから', last ? `${slots[last - 1]!.name}・${slots[last - 1]!.nation}・${ymText(slots[last - 1]!.m)}` : 'セーブデータがありません', Play, cont, !last],
    ['新規開始', '実在の194か国から選ぶ。国名や国旗を自分で変えて始めることもできる', Plus, () => navigate('/nation/new')],
    ['セーブ管理', '3つの枠・世代バックアップ・複製・改名・削除', HardDrive, () => navigate('/nation/saves')],
    ['チュートリアル', '隣国との危機を、戦争にせず交渉でしずめる（10分ほど）', GraduationCap, () => navigate('/nation/tutorial')],
    ['遊び方', '画面の見方・緊張度・宣戦から講和まで・用語', BookOpen, () => navigate('/nation/help')],
    ['実績', `${ACHIEVEMENTS.length}個`, Award, () => navigate('/nation/ach')],
    ['国家記録', '歴代の指導者と、これまでの戦争の記録', ScrollText, () => navigate('/nation/records')],
    ['設定', '自動保存・音量・表示', Settings, () => navigate('/nation/settings')],
    ['戻る', '人生モード・無限モードに戻る', ArrowLeft, () => navigate('/')],
  ];
  return (
    <div class="ngate-menu">
      <div class="ngate-list" role="menu">
        {items.map(([t, d, Ic, fn, off]) => <button role="menuitem" class="ngate-item" disabled={off} onClick={fn}><Ic aria-hidden="true" /><span><b>{t}</b><small>{d}</small></span></button>)}
      </div>
      <aside class="ngate-note">
        <h2>このモードについて</h2>
        <p>月ごとに国を運営します。税と予算、政策、研究と建設、外交、そして安全保障。世界地図で相手国を選んで交渉し、条約を結び、必要なら宣戦もできます。その判断が第三国の態度、物価、国民の暮らし、次の選挙にどう響いたかを追えます。</p>
        <p>戦争をしないで国を育てる道にも、同じだけの遊びがあります。</p>
        <p class="tiny sub">国家運営モードの世界は実在の194の主権国家です。国名・首都・国旗・人口・GDPなどは基準年（2023年）の統計の概数を使い、ゲームを始めた後の出来事・指導者・戦争はすべて架空です。指導者や閣僚は架空の人物で、実在の人物は出てきません。人生モード・無限モードの世界やセーブとは別で、互いに影響しません。国家運営モードにいる間、人生モード・無限モードの時間は止まります。</p>
      </aside>
    </div>
  );
}

/** 最初に並べる国（GDPの大きい順に16か国）。ほかは検索と地域で探す */
const FEATURED = NATIONS.slice().sort((a, b) => b.pop * b.pc - a.pop * a.pc).slice(0, 16).map((n) => n.id);
const TUT = 'JP';
function NewGame({ tutorial }: { tutorial?: boolean }) {
  nrev.value;
  const [id, setId] = useState(tutorial ? TUT : 'JP');
  const [q, setQ] = useState('');
  const [reg, setReg] = useState(-1);
  const [step, setStep] = useState(0);
  const [slot, setSlot] = useState(() => { const i = slotList.value.findIndex((x) => !x); return i >= 0 ? i + 1 : 1; });
  const [diff, setDiff] = useState<NDifficulty>(tutorial ? 'beginner' : 'normal');
  const [custom, setCustom] = useState<{ name: string; capital: string; cur: string; c1: string; c2: string; sym: number; gov: GovType | '' }>({ name: '', capital: '', cur: '', c1: '', c2: '', sym: -1, gov: '' });
  const [leader, setLeader] = useState({ name: '', age: 52, sex: 'f' as 'm' | 'f', bg: 'politician', party: PARTIES[0] });
  const [sb, setSb] = useState({ funds: 1, aiAggr: 1, easyWar: false, disasters: 1 });
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [busy, setBusy] = useState(false);
  // 内政の進め方：新しいゲームは自動運営が標準（均衡）。見通しは、同じ設定で作った仮の状態から計算する（保存しない）
  const [auto, setAuto] = useState<AutoPlan | 'off'>('bal');
  const preview = useMemo(() => (step === 2 ? newNationState({ seed, player: id, diff, sandbox: diff === 'sandbox' ? sb : undefined }) : null), [step === 2, id, diff, sb.funds]);
  const d = NDEF[id];
  const used = slotList.value[slot - 1];
  // 政党の候補は選んだ国と政体で変わる（前の国の政党が残っていたら、その国の先頭の政党にする）
  const parties = partiesFor(id, custom.gov || d.gov);
  const party = parties.includes(leader.party) ? leader.party : parties[0];
  const flagEdited = !!(custom.c1 || custom.c2 || custom.sym >= 0);
  const flag = { id, flagEdited, c1: custom.c1 || d.c1, c2: custom.c2 || d.c2, sym: custom.sym >= 0 ? custom.sym : d.sym };
  const go = async () => {
    if (busy) return; setBusy(true);
    const setup: NationSetup = { seed, player: id, diff, tutorial, custom: { name: custom.name.trim() || undefined, capital: custom.capital.trim() || undefined, cur: custom.cur.trim() || undefined, c1: custom.c1 || undefined, c2: custom.c2 || undefined, sym: custom.sym >= 0 ? custom.sym : undefined, gov: custom.gov || undefined }, leader: { ...leader, party, name: leader.name.trim() || undefined }, sandbox: diff === 'sandbox' ? sb : undefined, auto: auto === 'off' ? false : auto };
    await startNation(setup, slot, (custom.name.trim() || d.name).slice(0, 24));
  };
  return (
    <div class="nnew">
      <ol class="nsteps" aria-label="手順">{['国を選ぶ', '国と指導者', '難易度と保存先'].map((t, i) => <li class={cls(step === i && 'on', step > i && 'done')}><button onClick={() => setStep(i)}>{i + 1}. {t}</button></li>)}</ol>
      {tutorial && <p class="nnote">チュートリアル：日本で、近くの国との危機（ゲーム内の架空の出来事）を交渉でしずめます。宣戦をしなくても危機は緩和できます。</p>}
      {step === 0 && (
        <div class="nnew-pick">
          <div class="nnew-side">
            <div class="nnew-filter">
              <input type="search" value={q} placeholder="国名・首都で探す" aria-label="国を探す" disabled={tutorial} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
              <select value={reg} aria-label="地域" disabled={tutorial} onChange={(e) => setReg(Number((e.target as HTMLSelectElement).value))}><option value={-1}>主な国（GDPの上位）</option>{REGIONS.map((r, i) => <option value={i}>{r}</option>)}<option value={-2}>すべての国（194）</option></select>
            </div>
            <div class="nnew-list" role="radiogroup" aria-label="国">
              {(q.trim() ? NATIONS.filter((n) => n.name.includes(q.trim()) || n.capital.includes(q.trim()) || n.iso === q.trim().toUpperCase()) : reg === -1 ? FEATURED.map((x) => NDEF[x]) : reg === -2 ? NATIONS.slice().sort((a, b) => a.name.localeCompare(b.name, 'ja')) : NATIONS.filter((n) => n.region === reg).sort((a, b) => b.pop * b.pc - a.pop * a.pc))
                .map((n) => <button role="radio" aria-checked={id === n.id} disabled={tutorial && n.id !== TUT} class={cls('nnew-card', id === n.id && 'on')} onClick={() => setId(n.id)}><Flag n={n} /><span><b>{n.name}</b><small>{n.arch}・{REGIONS[n.region]}</small></span></button>)}
              {q.trim() && !NATIONS.some((n) => n.name.includes(q.trim()) || n.capital.includes(q.trim())) && <p class="small sub">見つかりません</p>}
            </div>
          </div>
          <div class="panel nnew-info">
            <div class="row" style={{ gap: 10 }}><Flag n={d} size={30} /><div><h2 style={{ margin: 0 }}>{d.name}</h2><span class="small sub">{d.arch}・{d.govLabel}・首都 {d.capital}・通貨 {d.cur}</span></div></div>
            <p class="small">{d.hist}</p>
            <dl class="nkv">
              <div><dt>人口</dt><dd>{people(d.pop * 1e4)}</dd></div><div><dt>GDP</dt><dd>{money(d.pop * 1e4 * d.pc * 1e4)}</dd></div>
              <div><dt>1人あたり</dt><dd>{Math.round(d.pc)}万円</dd></div><div><dt>政府債務</dt><dd>GDPの{(d.debt * 100).toFixed(0)}%</dd></div>
              <div><dt>産業</dt><dd>農{d.ind[0]}・工{d.ind[1]}・サービス{d.ind[2]}・資源{d.ind[3]}</dd></div><div><dt>地域</dt><dd>{d.provs.join('・')}</dd></div>
            </dl>
            <p class="small"><b>国内の課題：</b>{d.issue}</p>
            <dl class="nkv">
              <div><dt>軍の人数</dt><dd>{d.milNone ? '常備軍なし' : `${people(d.milAct)}${d.milEst ? '（推定）' : ''}`}</dd></div>
              <div><dt>予備役</dt><dd>{d.milNone ? '―' : `${people(d.milRes)}${d.milEst ? '（推定）' : ''}`}</dd></div>
              {d.orgs.length > 0 && <div><dt>国際組織</dt><dd>{d.orgs.join('・')}</dd></div>}
              {d.res.length > 0 && <div><dt>資源</dt><dd>{d.res.join('・')}</dd></div>}
              {NATION_ARMS[id] && <div><dt>装備（収録候補）</dt><dd>{NATION_ARMS[id].guard ? '警備中心（警備・救難の装備だけ。戦力には数えません）' : NATION_ARMS[id].cols.map((c, i) => (c.length ? `${ARM_COL_NAME[i]}：${c.slice(0, 2).map((k) => ARM[k]?.name).join('・')}${c.length > 2 ? ' ほか' : ''}` : '')).filter(Boolean).join('／')}</dd></div>}
            </dl>
            <p class="tiny sub">{NATION_DATA_NOTE}{d.q === 'E' ? 'この国の統計の一部はゲームの推定値です。' : ''}</p>
            <p class="tiny sub">{INIT_TREATY_NOTE}。現実の国どうしの対立や領土問題は開始時に入れていません（ゲーム中の出来事で生まれます）。</p>
          </div>
        </div>
      )}
      {step === 1 && (
        <div class="nnew-form">
          <section class="panel"><div class="panel-head"><h2>国（空欄なら元の設定のまま）</h2></div><div class="panel-body nform">
            <label>国名<input value={custom.name} maxLength={16} placeholder={d.name} onInput={(e) => setCustom({ ...custom, name: (e.target as HTMLInputElement).value })} /></label>
            <label>首都<input value={custom.capital} maxLength={12} placeholder={d.capital} onInput={(e) => setCustom({ ...custom, capital: (e.target as HTMLInputElement).value })} /></label>
            <label>通貨<input value={custom.cur} maxLength={8} placeholder={d.cur} onInput={(e) => setCustom({ ...custom, cur: (e.target as HTMLInputElement).value })} /></label>
            <label>政体<select value={custom.gov} onChange={(e) => setCustom({ ...custom, gov: (e.target as HTMLSelectElement).value as GovType | '' })}><option value="">{d.govLabel}（元の設定）</option>{(Object.keys(GOV_NAME) as GovType[]).map((g) => <option value={g}>{GOV_NAME[g]}</option>)}</select></label>
            <label>国旗の色1<input type="color" value={flag.c1} onInput={(e) => setCustom({ ...custom, c1: (e.target as HTMLInputElement).value })} /></label>
            <label>国旗の色2<input type="color" value={flag.c2} onInput={(e) => setCustom({ ...custom, c2: (e.target as HTMLInputElement).value })} /></label>
            <div class="nform-wide"><span class="small sub">国旗の図柄（色か図柄を変えると、国旗の絵文字の代わりにこの図柄を使います）</span><div class="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label="国旗の図柄">{flagEdited && <button class="btn sm" onClick={() => setCustom({ ...custom, c1: '', c2: '', sym: -1 })}>元の国旗に戻す</button>}{[0, 1, 2, 3, 4, 5].map((k) => <button role="radio" aria-checked={flag.sym % 6 === k} class={cls('nflag-b', flag.sym % 6 === k && 'on')} onClick={() => setCustom({ ...custom, sym: k })} aria-label={`図柄${k + 1}`}><Flag n={{ ...flag, sym: k, flagEdited: true }} size={24} /></button>)}</div></div>
            <p class="tiny sub nform-wide">国名・首都・通貨・国旗を変えると、ゲームの中だけ表示が変わります（地図・人口・資源・隣国・周辺国との関係は選んだ国のまま）。議会のある政体（議院内閣制・大統領制・立憲君主制）では選挙があり、宣戦に議会の可決が必要です。</p>
          </div></section>
          <section class="panel"><div class="panel-head"><h2>指導者</h2></div><div class="panel-body nform">
            <label>名前<input value={leader.name} maxLength={16} placeholder="空欄なら自動" onInput={(e) => setLeader({ ...leader, name: (e.target as HTMLInputElement).value })} /></label>
            <label>年齢<input type="number" min={25} max={85} value={leader.age} onInput={(e) => setLeader({ ...leader, age: Number((e.target as HTMLInputElement).value) || 50 })} /></label>
            <label>性別<select value={leader.sex} onChange={(e) => setLeader({ ...leader, sex: (e.target as HTMLSelectElement).value as 'm' | 'f' })}><option value="f">女性</option><option value="m">男性</option></select></label>
            <label>政党<select value={party} onChange={(e) => setLeader({ ...leader, party: (e.target as HTMLSelectElement).value })}>{parties.map((p) => <option value={p}>{p}</option>)}</select></label>
            <label class="nform-wide">経歴<select value={leader.bg} onChange={(e) => setLeader({ ...leader, bg: (e.target as HTMLSelectElement).value })}>{Object.entries(LEADER_BG).map(([k, v]) => <option value={k}>{v.name}</option>)}</select></label>
            <p class="small nform-wide">{LEADER_BG[leader.bg].note}<br /><span class="sub">能力への補正：経済 {sg(LEADER_BG[leader.bg].econ)}・外交 {sg(LEADER_BG[leader.bg].dip)}・軍事 {sg(LEADER_BG[leader.bg].mil)}・行政 {sg(LEADER_BG[leader.bg].adm)}</span></p>
          </div></section>
        </div>
      )}
      {step === 2 && (
        <div class="nnew-form">
          <section class="panel"><div class="panel-head"><h2>難易度</h2></div><div class="panel-body">
            <div class="ndiff" role="radiogroup" aria-label="難易度">{(Object.keys(NDIFF) as NDifficulty[]).map((k) => <button role="radio" aria-checked={diff === k} class={cls('ndiff-b', diff === k && 'on')} onClick={() => setDiff(k)}><b>{NDIFF[k].name}</b><small>{NDIFF[k].note || `国庫 ×${NDIFF[k].funds}・AIの好戦性 ×${NDIFF[k].aggr}・災害 ×${NDIFF[k].dis}`}</small></button>)}</div>
            {diff === 'sandbox' && <div class="nform" style={{ marginTop: 12 }}>
              <label>開始時の国庫（倍率）<input type="number" min={0.1} max={20} step={0.1} value={sb.funds} onInput={(e) => setSb({ ...sb, funds: Number((e.target as HTMLInputElement).value) || 1 })} /></label>
              <label>AIの好戦性（倍率）<input type="number" min={0} max={2} step={0.1} value={sb.aiAggr} onInput={(e) => setSb({ ...sb, aiAggr: Number((e.target as HTMLInputElement).value) })} /></label>
              <label>災害の頻度（倍率）<input type="number" min={0} max={3} step={0.1} value={sb.disasters} onInput={(e) => setSb({ ...sb, disasters: Number((e.target as HTMLInputElement).value) })} /></label>
              <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={sb.easyWar} onChange={(e) => setSb({ ...sb, easyWar: (e.target as HTMLInputElement).checked })} />宣戦に議会の可決を求めない</label>
            </div>}
          </div></section>
          <section class="panel"><div class="panel-head"><h2>内政の進め方</h2><span class="tiny sub">あとで「内政」からいつでも変えられます</span></div><div class="panel-body">
            <p class="small">予算・税・民生の研究・建設を、選んだ方針で自動で調整します。宣戦・参戦・動員・講和は自動では決めません。</p>
            {preview && <PlanCards s={preview} cur={auto === 'off' ? null : auto} on={false} onPick={setAuto} />}
            <label class="ncheck" style={{ marginTop: 8 }}><input type="checkbox" checked={auto === 'off'} onChange={() => setAuto(auto === 'off' ? 'bal' : 'off')} /> 自動運営を使わず、すべて自分で決める（手動）</label>
          </div></section>
          <section class="panel"><div class="panel-head"><h2>保存先</h2></div><div class="panel-body">
            <div class="seg" role="group" aria-label="保存先">{[1, 2, 3].map((n) => <button class={slot === n ? 'on' : ''} aria-pressed={slot === n} onClick={() => setSlot(n)}>国家{n}{slotList.value[n - 1] ? '（使用中）' : '（空き）'}</button>)}</div>
            {used && <p class="form-err" style={{ marginTop: 8 }}>国家{slot}には「{used.name}」（{used.nation}・{ymText(used.m)}）があります。始めると上書きされ、元に戻せません。</p>}
            <p class="tiny sub" style={{ marginTop: 8 }}>国家運営モードのセーブは、人生モード・無限モードのセーブとは別の場所に保存されます（互いに上書きしません）。</p>
          </div></section>
        </div>
      )}
      <footer class="nnew-foot">
        <button class="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>前へ</button>
        <span class="small sub"><Flag n={flag} size={16} /> {custom.name.trim() || d.name}・{NDIFF[diff].name}・国家{slot}</span>
        {step < 2 ? <button class="btn gold" onClick={() => setStep(step + 1)}>次へ</button> : <button class="btn gold" disabled={busy} onClick={go}>この国で始める</button>}
      </footer>
    </div>
  );
}
const sg = (v: number) => `${v > 0 ? '+' : ''}${v}`;

function Saves() {
  nrev.value;
  const [bk, setBk] = useState<Record<number, BackupMeta[]>>({});
  const [del, setDel] = useState<number | null>(null);
  const [ren, setRen] = useState<{ n: number; v: string } | null>(null);
  const reload = async () => { await refreshSlots(); const o: Record<number, BackupMeta[]> = {}; for (const n of [1, 2, 3]) o[n] = await saves.backups(n); setBk(o); };
  useEffect(() => { void reload(); }, []);
  const play = async (n: number) => { if (await loadNation(n)) navigate('/nation/play/home'); };
  return (
    <div class="nsaves">
      {[1, 2, 3].map((n) => {
        const m = slotList.value[n - 1], free = [1, 2, 3].find((x) => x !== n && !slotList.value[x - 1]);
        return (
          <section class="panel">
            <div class="panel-head"><h2>国家{n}{m ? `：${m.name}` : ''}</h2>{sim && m && npref.value.last === n && <span class="tiny sub">最後に遊んだ枠</span>}</div>
            <div class="panel-body">
              {m ? <>
                <dl class="nkv"><div><dt>国</dt><dd>{m.nation}</dd></div><div><dt>指導者</dt><dd>{m.leader}</dd></div><div><dt>年月</dt><dd>{ymText(m.m)}</dd></div><div><dt>難易度</dt><dd>{NDIFF[m.diff]?.name}</dd></div><div><dt>状況</dt><dd>{m.over ? '主権を失った' : m.war ? '戦時' : '平時'}</dd></div><div><dt>保存</dt><dd>{when(m.savedAt)}</dd></div></dl>
                <div class="row wrap" style={{ gap: 8, marginTop: 10 }}>
                  <button class="btn gold sm" onClick={() => play(n)}><Play />続きから</button>
                  <button class="btn sm" onClick={() => setRen({ n, v: m.name })}><Pencil />改名</button>
                  <button class="btn sm" disabled={!free} title={free ? '' : '空いている枠がありません'} onClick={async () => { if (free && (await saves.copy(n, free))) { ntoast(`国家${free}に複製しました`, 'pos'); void reload(); } }}><Copy />複製{free ? `（国家${free}へ）` : ''}</button>
                  <button class="btn sm ghost danger" onClick={() => setDel(n)}><Trash2 />削除</button>
                </div>
                {(bk[n]?.length ?? 0) > 0 && <details class="nbk"><summary><History />世代バックアップ（{bk[n].length}件）</summary><ul>{bk[n].map((b) => <li><span>{b.label}<small>{ymText(b.m)}・{when(b.savedAt)}</small></span><button class="btn sm" onClick={async () => { if (await loadBackup(b)) { ntoast('バックアップから再開しました。保存すると、いまの枠が置き換わります', 'neu'); navigate('/nation/play/home'); } }}>ここから再開</button></li>)}</ul></details>}
              </> : <p class="small sub">空き。<a href={hrefOf('/nation/new')}>新規開始</a>で使えます。</p>}
            </div>
          </section>
        );
      })}
      {del !== null && <NModal title={`国家${del}を削除しますか？`} onClose={() => setDel(null)} foot={<><button class="btn" data-safe onClick={() => setDel(null)}>やめる</button><button class="btn danger" onClick={async () => { const n = del; setDel(null); await saves.remove(n); ntoast(`国家${n}を削除しました`, 'neu'); void reload(); }}>削除する</button></>}><p>この枠の国・歴史・世代バックアップがすべて消え、元に戻せません。人生モード・無限モードのセーブは消えません。</p></NModal>}
      {ren && <NModal title="セーブの名前" onClose={() => setRen(null)} foot={<><button class="btn" onClick={() => setRen(null)}>やめる</button><button class="btn gold" onClick={async () => { await saves.rename(ren.n, ren.v); setRen(null); void reload(); }}>変更する</button></>}><input class="ninput" data-safe value={ren.v} maxLength={24} onInput={(e) => setRen({ ...ren, v: (e.target as HTMLInputElement).value })} /></NModal>}
    </div>
  );
}

function HowTo() {
  nrev.value;
  return (
    <div class="nhelp">
      <section class="panel"><div class="panel-head"><h2>画面の見方</h2></div><div class="panel-body small">
        <p>上の帯には、国旗・国名・年月・国庫・月の収支・人口・支持率・世界緊張度と、時間の操作がいつも出ています。</p>
        <p>左の8つの分野（概要／内政／財政・産業／国民／技術・建設／外交／安全保障／統計・歴史）で画面を切り替えます。右側には閣僚の報告・要対応の案件・国民の声、下にはニュースが出ます。狭い画面では右側を「報告」ボタンで開閉します。</p>
        <p>時間は月ごとです。「1か月」「3か月」「6か月」「1年」で進め、「自動」で進み続けます。宣戦・被宣戦・参戦の要請・最後通告・停戦案・選挙・大きな災害では、判断するまで時間が止まります（止まっている間に期限は進みません）。</p>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>宣戦布告まで</h2></div><div class="panel-body small">
        <ol><li>「外交」の世界地図か国の一覧で相手国を選ぶ</li><li>相手国の画面で「宣戦布告」を押す（宣戦できない理由があれば、理由と解き方が出ます）</li><li>目的を選び、議会のある政体なら「議会に開戦決議を提出」</li><li>確認画面で、予想される参戦国・費用・緊張度の変化・制裁の危険を確かめる</li><li>「○○に宣戦布告する」を押して確定（「戻る」「交渉へ」では何も変わりません）</li></ol>
        <p>確定の直前に、専用のバックアップ（開戦直前）が自動で取られます。</p>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>戦争と復興</h2></div><div class="panel-body small">
        <p>戦時は「安全保障」に戦争ごとの画面が増えます。方針（防衛優先・現状維持・目的達成の追求・停戦優先）、動員、備蓄、国民保護、停戦・講和の提案を決めます。戦時でも内政や外交には自由に移れます。</p>
        <p>講和のあとは、復員・避難民の帰還・被害の再建・賠償の支払いが数年かけて進みます。講和しても相手の国民感情と信頼はすぐには戻りません。</p>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>用語</h2></div><div class="panel-body"><dl class="ngloss">{GLOSSARY.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div></section>
    </div>
  );
}
function Ach() {
  nrev.value;
  const a = sim?.s.ach ?? {};
  return <section class="panel"><div class="panel-head"><h2>実績</h2><span class="tiny sub">{sim ? `いま読み込んでいる国：${Object.keys(a).length} / ${ACHIEVEMENTS.length}` : 'セーブを読み込むと達成の状況が出ます'}</span></div><div class="panel-body nach">{ACHIEVEMENTS.map((x) => <div class={cls('nach-i', a[x.id] !== undefined && 'on')}><Award aria-hidden="true" /><span><b>{x.name}</b><small>{x.desc}{a[x.id] !== undefined ? `　達成：${ymText(a[x.id])}` : ''}</small></span><span class="nach-m" aria-hidden="true">{a[x.id] !== undefined ? '✓' : '—'}</span></div>)}</div></section>;
}
function Records() {
  nrev.value;
  const s = sim?.s;
  if (!s) return <section class="panel"><div class="panel-body"><p class="small sub">セーブを読み込むと、その国の歴代の指導者と戦争の記録が出ます。<a href={hrefOf('/nation/saves')}>セーブ管理</a>から読み込めます。</p></div></section>;
  return (
    <div class="nhelp">
      <section class="panel"><div class="panel-head"><h2>歴代の指導者</h2></div><div class="panel-body"><table class="ntable"><thead><tr><th>指導者</th><th>在任</th><th>称号</th><th>退任の理由</th><th class="r">戦争</th></tr></thead><tbody>{s.leaders.map((L) => <tr><td>{L.name}</td><td>{ymText(L.from)} 〜 {L.to >= 0 ? ymText(L.to) : '在任中'}</td><td>{L.title || '—'}</td><td>{L.why || '—'}</td><td class="r num">{L.to >= 0 ? L.wars : s.wars.filter((w) => w.start >= L.from && w.sides.some((x) => x.id === s.player)).length}</td></tr>)}</tbody></table></div></section>
      <section class="panel"><div class="panel-head"><h2>世界の戦争の記録</h2></div><div class="panel-body">{s.wars.length ? <table class="ntable"><thead><tr><th>戦争</th><th>期間</th><th>終わり方</th><th class="r">参加国</th></tr></thead><tbody>{s.wars.map((w) => <tr><td>{w.name}</td><td>{ymText(w.start)} 〜 {w.end !== null ? `${ymText(w.end)}（${w.end - w.start}か月）` : '継続中'}</td><td>{w.endKind ?? '—'}</td><td class="r num">{w.sides.length}</td></tr>)}</tbody></table> : <p class="small sub">まだ戦争は起きていません。</p>}</div></section>
    </div>
  );
}
function NSettings() {
  nrev.value;
  const p = npref.value, st = settings.value;
  return (
    <div class="nhelp">
      <section class="panel"><div class="panel-head"><h2>自動保存</h2></div><div class="panel-body">
        <div class="seg" role="group" aria-label="自動保存">{([['manual', '手動だけ'], ['month', '毎月'], ['year', '毎年']] as [AutoSave, string][]).map(([k, t]) => <button class={p.auto === k ? 'on' : ''} aria-pressed={p.auto === k} onClick={() => setPref({ auto: k })}>{t}</button>)}</div>
        <p class="tiny sub" style={{ marginTop: 8 }}>毎年の年初には世代バックアップも取ります。宣戦の直前には、設定にかかわらず専用の控えを取ります。</p>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>表示</h2></div><div class="panel-body">
        <div class="seg" role="group" aria-label="テーマ">{([['light', 'ライト'], ['dark', 'ダーク'], ['auto', '端末に合わせる']] as const).map(([k, t]) => <button class={(st.theme ?? 'light') === k ? 'on' : ''} aria-pressed={(st.theme ?? 'light') === k} onClick={() => setSettings({ theme: k })}>{t}</button>)}</div>
        <label class="row" style={{ gap: 8, marginTop: 10 }}><input type="checkbox" checked={st.reduceMotion} onChange={(e) => setSettings({ reduceMotion: (e.target as HTMLInputElement).checked })} />動きを減らす</label>
      </div></section>
      <section class="panel"><div class="panel-head"><h2>音量</h2></div><div class="panel-body"><AudioSettings /></div></section>
    </div>
  );
}
