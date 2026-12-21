import { LevelSwitch } from './firm/Assist';
import { useRef, useState } from 'preact/hooks';
import { SPEEDS } from '../../engine/types';
import { Download, HardDrive, RotateCcw, SlidersHorizontal, Upload, Volume2 } from 'lucide-preact';
import { DIFFICULTY } from '../../engine/data';
import type { Difficulty } from '../../engine/types';
import { DCAT_NAME, type DCat } from '../../engine/decide';
import { SlotPanel, StylePicker } from '../components/SaveSlots';
import { dispStyle } from '../display';
import { START_OPTIONS } from '../../engine/data';
import { setDisplayStyle, slotNow, DEFAULT_PAUSE, exportSave, game, importSave, newGame, resetSave, rev, saveNow, setSettings, settings, toast } from '../store';
import { Modal, Toggle } from '../components/common';
import { SCENARIOS } from '../../engine/wx/scenarios';
import { AudioPanel } from '../components/audio';
import { ChatSettingsSection } from '../chat/SettingsSection';
import { NoticeTopics } from '../components/NoticeTopics';
import { ModeSwitch } from '../components/Launcher';
import { resetUiPrefs, uiPrefs } from '../prefs';
import { LayoutGrid } from 'lucide-preact';
import { cls } from '../format';

/** v28：画面の使い方（表示の詳しさ・お気に入り・使用履歴）。端末に保存し、ゲームのセーブには入れない */
function UiSection() {
  const [sure, setSure] = useState(false);
  const p = uiPrefs.value;
  return (
    <section class="panel span-6">
      <div class="panel-head"><h2><LayoutGrid />メニューとお気に入り</h2></div>
      <div class="panel-body stack" style={{ gap: 10 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}><span><b class="small">機能一覧の説明</b><br /><span class="tiny sub">メニュー・分類の機能一覧だけの設定です（画面全体は上の「画面スタイル」）。かんたん：説明つき・専門的な機能は折りたたむ／詳細：すべてを一覧。この端末に保存します</span></span><ModeSwitch /></div>
        <p class="tiny sub">お気に入り {p.favs.length}件・最近使った機能 {p.recent.length}件。この端末だけに保存します（セーブデータには入りません）。</p>
        <button class={cls('btn sm', sure && 'sell')} onClick={() => { if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; } resetUiPrefs(); setSure(false); toast('お気に入りと使用履歴を最初の状態に戻しました', 'neu'); }}>
          {sure ? 'もう一度押すと最初の状態に戻します' : 'お気に入り・使用履歴を最初に戻す'}
        </button>
      </div>
    </section>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: any }) {
  return (
    <div class="row between wrap set-row">
      <div class="grow" style={{ minWidth: 180 }}><div style={{ fontWeight: 600 }}>{title}</div>{desc && <div class="small sub">{desc}</div>}</div>
      <div class="row" style={{ flex: 'none', maxWidth: '100%' }}>{children}</div>
    </div>
  );
}

export function SettingsPage() {
  rev.value;
  const s = settings.value;
  const pz = s.pause ?? DEFAULT_PAUSE;
  const styleNow = dispStyle.value;
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'new'; d: Difficulty } | { kind: 'reset' }>(null);
  const [err, setErr] = useState('');
  const [scenario, setScenario] = useState('standard');
  const [startCash, setStartCash] = useState<number>(game.s.startCash ?? START_OPTIONS[0].cash);
  const [textMode, setTextMode] = useState<null | 'export' | 'import'>(null);
  const [text, setText] = useState('');

  const doExport = async () => {
    await saveNow();
    const filename = `meridian-save-day${game.day}.json`;
    // 公開ページ上ではホスト側の保存機能を使い、それ以外は通常のダウンロード
    const host = (window as any).claude;
    if (host?.use) {
      try {
        const dl = await host.use('downloads');
        if (dl) { await dl.save({ filename, data: exportSave() }); toast('セーブデータを書き出しました', 'pos'); return; }
      } catch (e) { toast('書き出しが完了しませんでした。「テキストで書き出す」を使ってください', 'neg'); return; }
    }
    const blob = new Blob([exportSave()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('セーブデータを書き出しました', 'pos');
  };
  const doImport = async (f: File) => {
    setErr('');
    try { await importSave(await f.text()); }
    catch (e) { setErr((e as Error).message); toast('読み込めませんでした', 'neg', (e as Error).message); }
  };

  return (
    <div class="stack">
      <div class="page-head"><div><h1>設定・セーブデータ</h1><p>見た目・時間の進み方・通知・操作の補助・セーブデータを管理します</p></div></div>
      <nav class="chips-row set-jump" aria-label="設定の項目">
        {[['set-style', '画面スタイル'], ['set-view', '表示と通知'], ['set-motion', '演出・操作の補助'], ['set-sound', 'サウンド'], ['set-save', 'セーブデータ'], ['set-danger', 'ニューゲーム・初期化']].map(([id, l]) => (
          <button class="chip" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: settings.value.reduceMotion ? 'auto' : 'smooth', block: 'start' })}>{l}</button>
        ))}
      </nav>
      <div class="grid g-12">
        <section class="panel span-12" id="set-view">
          <div class="panel-head"><h2><SlidersHorizontal />表示と通知</h2></div>
          <div class="panel-body">
            <div class="set-row set-style" id="set-style">
              <div style={{ fontWeight: 600 }}>画面スタイル</div>
              <div class="small sub" style={{ marginBottom: 8 }}>画面全体の情報量を切り替えます。時間・資産・保有株・注文はそのままで、すぐに切り替わります（このセーブ{slotNow.value}にだけ記憶します）。</div>
              <StylePicker compact value={styleNow} onChange={(v) => { setDisplayStyle(v); toast(v === 'simple' ? 'シンプル表示にしました' : 'スタンダード表示にしました', 'neu'); }} />
              {styleNow === 'simple' && game.s.ui?.starterOff && <button class="btn sm ghost" style={{ marginTop: 8 }} onClick={() => { game.s.ui = { ...game.s.ui, starterOff: false }; rev.value++; toast('ホームに「最初にやってみよう」を表示しました', 'neu'); }}>「最初にやってみよう」をもう一度表示</button>}
            </div>
            <Row title="画面のテーマ" desc="ライト（基本）・ダーク・端末の設定に合わせる。カジノ・宝くじ・競馬は暗い配色のままです">
              <div class="seg speed-seg">{([['light', 'ライト'], ['dark', 'ダーク'], ['auto', '端末に合わせる']] as const).map(([k, l]) => <button class={(s.theme ?? 'light') === k ? 'on' : ''} aria-pressed={(s.theme ?? 'light') === k} onClick={() => setSettings({ theme: k })}>{l}</button>)}</div>
            </Row>
            <Row title="画面に出す通知" desc="出さない通知も「通知」の一覧に残ります">
              <div class="seg speed-seg">{([['urgent', '緊急だけ'], ['important', '重要以上'], ['all', 'すべて']] as const).map(([k, l]) => <button class={(s.popups ?? 'important') === k ? 'on' : ''} aria-pressed={(s.popups ?? 'important') === k} onClick={() => setSettings({ popups: k })}>{l}</button>)}</div>
            </Row>
            <div class="set-row"><div style={{ fontWeight: 600 }}>画面に出す通知の種類</div><NoticeTopics /></div>
            <Row title="重要な出来事で時間を止める" desc="止めた出来事は画面の中央に選択肢を表示し、選ぶまで時間が進みません。資産を使う判断を勝手に実行することはありません">
              <div class="seg speed-seg">{([['major', '重大な出来事だけ'], ['all', '重要な出来事すべて']] as const).map(([k, l]) => <button class={pz.level === k ? 'on' : ''} aria-pressed={pz.level === k} onClick={() => setSettings({ pause: { ...pz, level: k } })}>{l}</button>)}</div>
            </Row>
            <Row title="時間を止める分野" desc="外した分野の出来事は止めずに「対応が必要な事項」に表示し、期限を過ぎると何もしない側の選択になります">
              <div class="seg speed-seg">{(Object.keys(DCAT_NAME) as DCat[]).map((k) => <button class={pz.cats[k] ? 'on' : ''} aria-pressed={pz.cats[k]} onClick={() => setSettings({ pause: { ...pz, cats: { ...pz.cats, [k]: !pz.cats[k] } } })}>{DCAT_NAME[k]}</button>)}</div>
            </Row>
            <Row title="はじめての案内" desc="ホームに「次にやること」を表示します"><Toggle checked={!s.guideDone} onChange={(v) => setSettings({ guideDone: !v })} label="はじめての案内を表示" /></Row>
            <Row title="銀行の説明・経営のヒント" desc="銀行の画面に、初心者向けの説明とヒントを表示します"><Toggle checked={s.bankTips !== false} onChange={(v) => setSettings({ bankTips: v })} label="銀行の説明・経営のヒントを表示" /></Row>
          </div>
        </section>
        <UiSection />
        <ChatSettingsSection />
        <section class="panel span-6" id="set-sound">
          <div class="panel-head"><h2><Volume2 />サウンド</h2></div>
          <div class="panel-body">
            <AudioPanel />
          </div>
        </section>
        <section class="panel span-6" id="set-motion">
          <div class="panel-head"><h2><SlidersHorizontal />演出とアクセシビリティ</h2></div>
          <div class="panel-body">
            <Row title="税金を計算する（特定口座・源泉徴収あり）" desc="株の売却益と配当に20.315%の税金がかかり、同じ年の損失と通算して還付されます"><Toggle checked={game.taxState().on} onChange={(v) => game.setTax(v)} label="税金を計算する" /></Row>
            <Row title="演出を軽減" desc="アニメーションを短く・控えめにします"><Toggle checked={s.reduceMotion} onChange={(v) => setSettings({ reduceMotion: v })} label="演出を軽減" /></Row>
            <Row title="演出をスキップ" desc="ルーレットやスロットの結果をすぐに表示します"><Toggle checked={s.skipAnimations} onChange={(v) => setSettings({ skipAnimations: v })} label="演出をスキップ" /></Row>
            {game.firm && <Row title="経営アシスト（会社経営）" desc="詳細：初心者向けに次にやることと用語の解説まで／簡易：重要な提案だけ／オフ：提案・案内を出さない（セーブデータに保存）"><LevelSwitch /></Row>}
            <Row title="低負荷モード" desc="カジノの演出（カウンター・当選ラインの順番表示・コイン・ホイールの描画）を簡略にして、電池と処理を節約します"><Toggle checked={!!s.lowPower} onChange={(v) => setSettings({ lowPower: v })} label="低負荷モード" /></Row>
            <Row title="触覚フィードバック" desc="チップを置く・リールが止まる・当たりのときに軽く振動します（対応する端末・ブラウザだけ。iPhone は Safari の対応状況によって効かないことがあります）"><Toggle checked={s.haptics !== false} onChange={(v) => setSettings({ haptics: v })} label="触覚フィードバック" /></Row>
            <Row title="点滅を抑える" desc="価格のフラッシュ表示や当選時の点滅・コイン演出を止めます"><Toggle checked={s.noFlash} onChange={(v) => setSettings({ noFlash: v })} label="点滅を抑える" /></Row>
            <Row title="時間の速さ" desc="1倍速で1.5秒ごとに市場が動きます（1日＝12秒）。10倍速なら1日1.2秒、20倍速なら0.6秒。上部の「翌月」で次の月の1日までまとめて進められます">
              <div class="seg speed-seg">
                {([0, ...SPEEDS] as const).map((v) => <button class={s.speed === v ? 'on' : ''} onClick={() => setSettings({ speed: v })} aria-pressed={s.speed === v}>{v === 0 ? '停止' : `${v}倍`}</button>)}
              </div>
            </Row>
          </div>
        </section>
        <SlotPanel />
        <section class="panel span-6">
          <div class="panel-head"><h2><HardDrive />セーブデータの書き出し・読み込み（セーブ{slotNow.value}）</h2></div>
          <div class="panel-body">
            <p class="small sub">進行は15秒ごと（時間を止めて何もしていない間は省略）と、画面を閉じる・切り替える時にブラウザ内（ローカルストレージとIndexedDB）へ自動保存されます。ブラウザを閉じている間は市場の時間も止まります。保存のたびに1つ前のデータをバックアップし、破損時は自動で復元します。</p>
            <div class="row wrap" style={{ marginTop: 12 }}>
              <button class="btn" onClick={doExport}><Download />書き出す（JSON）</button>
              <button class="btn" onClick={() => file.current?.click()}><Upload />読み込む</button>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void doImport(f); (e.target as HTMLInputElement).value = ''; }} />
            </div>
            <div class="row wrap" style={{ marginTop: 8 }}>
              <button class="btn sm ghost" onClick={async () => { await saveNow(); setText(exportSave()); setTextMode('export'); }}>テキストで書き出す</button>
              <button class="btn sm ghost" onClick={() => { setText(''); setTextMode('import'); }}>テキストから読み込む</button>
            </div>
            {err && <p class="form-err" style={{ marginTop: 8 }}>{err}</p>}
            <p class="tiny mute" style={{ marginTop: 10 }}>アプリ v{__APP_VERSION__}（{__BUILT_AT__} ビルド）・データ形式バージョン {game.s.version}・シード {game.s.seed}</p>
          </div>
        </section>
        <section class="panel span-12 set-danger" id="set-danger">
          <div class="panel-head"><h2><RotateCcw />ニューゲーム・初期化（元に戻せない操作）</h2></div>
          <div class="panel-body">
            <p class="small sub" style={{ marginBottom: 10 }}>いま遊んでいるセーブ{slotNow.value}の進行を破棄して始めます（ほかの枠で始めるときは下の「セーブデータ（3枠）」から）。難易度で手数料・値動きの激しさ・危機の起こりやすさが変わります。現在：{DIFFICULTY[game.s.difficulty].name}</p>
            <div class="field" style={{ marginBottom: 10 }}>
              <label>開始資金</label>
              <div class="seg speed-seg" role="group" aria-label="開始資金">{START_OPTIONS.map((o) => <button class={startCash === o.cash ? 'on' : ''} aria-pressed={startCash === o.cash} onClick={() => setStartCash(o.cash)}>{o.name}</button>)}</div>
              <p class="tiny sub">{START_OPTIONS.find((o) => o.cash === startCash)?.desc}</p>
            </div>
            <div class="field" style={{ marginBottom: 10 }}>
              <label for="scenario">世界経済のシナリオ</label>
              <select id="scenario" class="input" value={scenario} onChange={(e) => setScenario((e.target as HTMLSelectElement).value)}>
                {SCENARIOS.map((x) => <option value={x.id}>{x.name}</option>)}
              </select>
              <p class="tiny sub">{SCENARIOS.find((x) => x.id === scenario)?.desc}{game.wx?.w.scenario ? `（現在：${SCENARIOS.find((x) => x.id === game.wx.w.scenario)?.name ?? '標準世界経済'}）` : ''}</p>
            </div>
            <div class="stack" style={{ gap: 8 }}>
              {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                <div class="row between" style={{ padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 4 }}>
                  <div><b>{DIFFICULTY[d].name}</b><div class="tiny sub">手数料 {(DIFFICULTY[d].feeRate * 100).toFixed(2)}%・変動 ×{DIFFICULTY[d].volMult}・危機 ×{DIFFICULTY[d].crisisMult}</div></div>
                  <button class="btn sm" onClick={() => setConfirm({ kind: 'new', d })}>この難易度で始める</button>
                </div>
              ))}
            </div>
            <div class="row wrap" style={{ marginTop: 12, gap: 8, alignItems: 'center' }}>
              <button class="btn danger" onClick={() => setConfirm({ kind: 'reset' })}>セーブ{slotNow.value}を初期化する</button>
              <span class="tiny sub">ホームの表示やメニューの並びだけを戻すときは、ここではなく「ホームの表示を編集」「メニューとお気に入り」の「既定に戻す」を使ってください（セーブデータは消えません）。</span>
            </div>
          </div>
        </section>
      </div>
      {textMode && (
        <Modal title={textMode === 'export' ? 'セーブデータ（テキスト）' : 'セーブデータを貼り付けて読み込む'} onClose={() => setTextMode(null)}>
          <p class="small sub">{textMode === 'export' ? 'ファイルを保存できない環境では、この文字列をコピーして保管してください。' : '書き出したテキストを貼り付けてください。現在の進行は上書きされます。'}</p>
          <textarea class="input mono" style={{ height: 180, padding: 8, marginTop: 8, fontSize: 11 }} readOnly={textMode === 'export'} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} aria-label="セーブデータ" />
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            {textMode === 'export'
              ? <button class="btn gold" onClick={async () => { try { await navigator.clipboard.writeText(text); toast('コピーしました', 'pos'); } catch { toast('コピーできませんでした。テキストを選択してコピーしてください', 'neg'); } }}>コピー</button>
              : <button class="btn gold" disabled={!text.trim()} onClick={async () => { try { await importSave(text.trim()); setTextMode(null); } catch (e) { toast('読み込めませんでした', 'neg', (e as Error).message); } }}>読み込む</button>}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal title={confirm.kind === 'new' ? 'ニューゲームを始めますか？' : 'セーブデータを初期化しますか？'} onClose={() => setConfirm(null)}>
          {confirm.kind === 'new' && (
            <div class="wx-confirm">
              <div><span class="sub small">開始資金</span><b>{START_OPTIONS.find((o) => o.cash === startCash)?.name}</b></div>
              <div><span class="sub small">難易度</span><b>{DIFFICULTY[confirm.d].name}</b></div>
              <div><span class="sub small">シナリオ</span><b>{SCENARIOS.find((x) => x.id === scenario)?.name}</b></div>
              <p class="tiny sub">{SCENARIOS.find((x) => x.id === scenario)?.desc}</p>
            </div>
          )}
          <p>現在の資産・保有株・履歴・実績はすべて消え、元に戻せません。必要なら先にセーブデータを書き出してください。</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button class="btn" onClick={() => setConfirm(null)}>やめる</button>
            <button class="btn gold" onClick={async () => { const c = confirm; setConfirm(null); if (c.kind === 'new') await newGame(c.d, scenario, startCash); else await resetSave(); }}>{confirm.kind === 'new' ? '始める' : '初期化する'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
