// セーブの3枠と、開始資金（100万・5,000万・3億円）を選んで始める画面（v17）
import { useEffect, useState } from 'preact/hooks';
import { HardDrive, Play, Plus, Trash2, Check, Wallet, X, Globe } from 'lucide-preact';
import { game, rev, slotNow, startPicker, startInSlot, switchSlot, saveNow, toast, tabInactive, settings, setSettings } from '../store';
import { slotInfos, deleteSlot, SLOT_COUNT, type SlotMeta } from '../../engine/save';
import { START_OPTIONS, DIFFICULTY, RANKS } from '../../engine/data';
import { cls, gameDate, shortYen, yen } from '../format';
import type { Difficulty, DisplayStyle } from '../../engine/types';
import { Modal } from './common';

const when = (t: number) => {
  if (!t) return '—';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const startName = (v: number) => START_OPTIONS.find((o) => o.cash === v)?.name ?? shortYen(v);

/** 設定画面の「セーブデータ（3枠）」 */
export function SlotPanel() {
  rev.value;
  const [infos, setInfos] = useState<(SlotMeta | null)[] | null>(null);
  const [del, setDel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = slotNow.value;
  const reload = async () => { await saveNow(); setInfos(await slotInfos()); };
  useEffect(() => { void reload(); }, [cur]);
  const go = async (n: number) => { setBusy(true); try { await switchSlot(n); } finally { setBusy(false); } };
  return (
    <section class="panel span-12" id="set-save">
      <div class="panel-head"><h2><HardDrive />セーブデータ（3枠）</h2><span class="tiny sub">いま遊んでいるのはセーブ{cur}</span></div>
      <div class="panel-body">
        <div class="slots">
          {Array.from({ length: SLOT_COUNT }, (_, i) => i + 1).map((n) => {
            const m = infos?.[n - 1];
            const on = n === cur;
            const gd = m ? gameDate(m.day) : null;
            return (
              <div class={cls('slot', on && 'on', !m && 'empty')}>
                <div class="slot-head"><b>セーブ{n}</b>{on && <span class="slot-now"><Check />プレイ中</span>}</div>
                {infos === null ? <p class="small sub">読み込み中…</p> : m ? (
                  <dl class="slot-kv">
                    <div><dt>モード</dt><dd>{m.mode === 'lifetime' ? '人生モード（読み込むと無限モードで続きから）' : '無限モード'}</dd></div>
                    <div><dt>純資産</dt><dd class="num" title={yen(Math.round(on ? game.totalAssets() : m.total))}>{shortYen(on ? game.totalAssets() : m.total)}</dd></div>
                    <div><dt>日付</dt><dd>{on ? (() => { const g2 = gameDate(game.day); return `${g2.year}年目 ${g2.month}月${g2.dom}日`; })() : `${gd!.year}年目 ${gd!.month}月${gd!.dom}日`}</dd></div>
                    <div><dt>開始資金</dt><dd>{startName(on ? game.s.startCash ?? 1e6 : m.start)}・{DIFFICULTY[on ? game.s.difficulty : m.diff]?.name}</dd></div>
                    <div><dt>称号</dt><dd>{RANKS[on ? game.s.rankIndex : m.rank]?.name ?? '—'}</dd></div>
                    <div><dt>最終保存</dt><dd>{on ? '自動保存中' : when(m.savedAt)}</dd></div>
                  </dl>
                ) : <p class="small sub slot-empty">空き</p>}
                <div class="slot-act">
                  {m && !on && <button class="btn sm gold" disabled={busy || tabInactive.value} onClick={() => go(n)}><Play />このデータで遊ぶ</button>}
                  <button class="btn sm" disabled={busy || tabInactive.value} onClick={() => (startPicker.value = { slot: n })}><Plus />{m ? '新しく始める' : 'ここで始める'}</button>
                  {m && !on && <button class="btn sm ghost danger" disabled={busy} onClick={() => setDel(n)} aria-label={`セーブ${n}を削除`}><Trash2 /></button>}
                </div>
              </div>
            );
          })}
        </div>
        <p class="tiny sub" style={{ marginTop: 8 }}>それぞれの枠は別々に自動保存されます。枠を切り替えると、いまの進行を保存してから読み込みます。書き出し・読み込み・初期化は、いま遊んでいる枠が対象です。</p>
      </div>
      {del !== null && (
        <Modal title={`セーブ${del}を削除しますか？`} onClose={() => setDel(null)}>
          {(() => { const m = infos?.[del - 1]; const gd = m ? gameDate(m.day) : null; return m && gd ? <p class="small">対象：<b>セーブ{del}</b>（{gd.year}年目 {gd.month}月{gd.dom}日・純資産 {shortYen(m.total)}・最終保存 {when(m.savedAt)}）</p> : null; })()}
          <p>この枠の資産・保有株・履歴・実績はすべて消え、元に戻せません。いま遊んでいるセーブ{cur}には影響しません。</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button class="btn" onClick={() => setDel(null)}>やめる</button>
            <button class="btn danger" onClick={async () => { const n = del; setDel(null); await deleteSlot(n); toast(`セーブ${n}を削除しました`, 'neu'); void reload(); }}>セーブ{del}を削除する</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** 開始資金と難易度を選んで始める画面（はじめての起動・空の枠・新しく始める） */
export function StartPicker() {
  const p = startPicker.value;
  const [cash, setCash] = useState<number>(START_OPTIONS[0].cash);
  const [diff, setDiff] = useState<Difficulty>('normal');
  const [style, setStyle] = useState<DisplayStyle>('simple');
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!p) return;
    setCash(START_OPTIONS[0].cash); setDiff('normal'); setStyle('simple'); setBusy(false);
    if (p.first) { setUsed(false); return; }
    void slotInfos().then((xs) => setUsed(!!xs[p.slot - 1]));
  }, [p?.slot, p?.first]);
  if (!p) return null;
  const close = () => { startPicker.value = null; };
  const start = async () => { if (busy) return; setBusy(true); await startInSlot(p.slot, cash, diff, undefined, style); };
  return (
    <div class="dq-overlay" role="presentation">
      <div class="dq-modal start-pick" role="dialog" aria-modal="true" aria-labelledby="sp-title">
        <header class="dq-head">
          <div class="dq-icon"><Wallet /></div>
          <div class="dq-ttl"><div class="dq-meta"><span>セーブ{p.slot}</span></div><h2 id="sp-title">{p.first ? 'ようこそ。開始資金を選んでください' : `セーブ${p.slot}で新しく始める`}</h2></div>
          {!p.first && <button class="icon-btn" onClick={close} aria-label="閉じる"><X /></button>}
        </header>
        <div class="dq-body">
          <div class="dq-choices" role="radiogroup" aria-label="開始資金">
            {START_OPTIONS.map((o) => (
              <button role="radio" aria-checked={cash === o.cash} class={cls('dq-choice', cash === o.cash && 'on')} onClick={() => setCash(o.cash)}>
                <div class="dq-c-head"><span class="dq-radio" aria-hidden="true">{cash === o.cash && <Check />}</span><b class="sp-amt">{o.name}</b></div>
                <div class="dq-c-off">{o.desc}</div>
              </button>
            ))}
          </div>
          <div>
            <div class="small sub" style={{ marginBottom: 6 }}>難易度</div>
            <div class="seg speed-seg" role="group" aria-label="難易度">
              {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => <button class={diff === d ? 'on' : ''} aria-pressed={diff === d} onClick={() => setDiff(d)}>{DIFFICULTY[d].name}</button>)}
            </div>
            <p class="tiny sub" style={{ marginTop: 6 }}>手数料 {(DIFFICULTY[diff].feeRate * 100).toFixed(2)}%・値動き ×{DIFFICULTY[diff].volMult}・危機 ×{DIFFICULTY[diff].crisisMult}</p>
          </div>
          <StylePicker value={style} onChange={setStyle} />
          <RealNote />
          {used && <p class="form-err">セーブ{p.slot}には遊んでいるデータがあります。始めると、この枠のデータは上書きされ元に戻せません。</p>}
          {p.first && <p class="tiny sub">あとから「設定 → セーブデータ（3枠）」で、別の枠に違う開始資金のゲームを作れます。</p>}
        </div>
        <footer class="dq-foot">
          {p.first ? <span /> : <button class="btn" onClick={close}>やめる</button>}
          <button class="btn gold" disabled={busy} onClick={start}>{`${startName(cash)}で始める`}</button>
        </footer>
      </div>
    </div>
  );
}

/** 画面スタイルの選択（新しく始めるとき）。難易度とは別。シンプル表示をおすすめとして最初に選んでおく */
export function StylePicker({ value, onChange, compact }: { value: DisplayStyle; onChange: (v: DisplayStyle) => void; compact?: boolean }) {
  const opts: { k: DisplayStyle; name: string; desc: string; pts: string[]; reco?: boolean }[] = [
    { k: 'simple', name: 'シンプル表示', reco: true, desc: '必要な情報を中心に、すっきりとした画面で遊べます。', pts: ['初めて遊ぶ人向け', '詳しい情報は必要なときに開く'] },
    { k: 'standard', name: 'スタンダード表示', desc: 'さまざまな情報を一覧しながら、じっくり遊べます。', pts: ['これまでのMERIDIANの画面', '詳しい分析が好きな人向け'] },
  ];
  return (
    <div class="style-pick">
      {!compact && <div class="small sub" style={{ marginBottom: 6 }}>画面スタイル</div>}
      <div class="style-opts" role="radiogroup" aria-label="画面スタイル">
        {opts.map((o) => (
          <button type="button" role="radio" aria-checked={value === o.k} class={cls('style-opt', value === o.k && 'on')} onClick={() => onChange(o.k)}>
            <StylePreview k={o.k} />
            <span class="style-opt-t">
              <span class="style-ck" aria-hidden="true">{value === o.k && <Check />}</span>
              <b>{o.name}</b>{o.reco && <span class="tag gold">おすすめ</span>}
            </span>
            <span class="style-opt-d">{o.desc}</span>
            {!compact && <ul class="style-opt-l">{o.pts.map((x) => <li>{x}</li>)}</ul>}
          </button>
        ))}
      </div>
      <p class="tiny sub" style={{ marginTop: 6 }}>どちらもすべての機能を利用できます。あとから設定で変更できます。</p>
    </div>
  );
}

/** 画面スタイルの小さな見本（絵だけ。読み上げでは名前と説明を読む） */
function StylePreview({ k }: { k: DisplayStyle }) {
  return k === 'simple' ? (
    <svg class="style-prev" viewBox="0 0 120 72" aria-hidden="true">
      <rect x="1" y="1" width="118" height="70" rx="6" class="sp-bg" />
      <rect x="10" y="9" width="34" height="4" rx="2" class="sp-mute" />
      <rect x="10" y="17" width="58" height="9" rx="2" class="sp-strong" />
      <polyline points="10,40 30,36 48,38 66,30 86,32 110,22" class="sp-line" />
      <rect x="10" y="49" width="23" height="15" rx="3" class="sp-btn" /><rect x="36" y="49" width="23" height="15" rx="3" class="sp-btn" />
      <rect x="62" y="49" width="23" height="15" rx="3" class="sp-btn" /><rect x="88" y="49" width="22" height="15" rx="3" class="sp-btn" />
    </svg>
  ) : (
    <svg class="style-prev" viewBox="0 0 120 72" aria-hidden="true">
      <rect x="1" y="1" width="118" height="70" rx="6" class="sp-bg" />
      <rect x="6" y="6" width="18" height="60" rx="2" class="sp-mute" />
      <rect x="28" y="6" width="40" height="7" rx="2" class="sp-strong" />
      <rect x="72" y="6" width="42" height="7" rx="2" class="sp-mute" />
      <polyline points="28,30 38,24 48,27 58,20 68,22" class="sp-line" />
      {[0, 1, 2].map((i) => <rect x={72 + i * 14} y="17" width="12" height="13" rx="2" class="sp-btn" />)}
      {[0, 1, 2, 3].map((i) => <rect x="28" y={36 + i * 8} width="86" height="5" rx="1.5" class="sp-mute" />)}
    </svg>
  );
}

/** 実在の国名・国旗を使っていることの注意（ゲーム開始時・初回の起動時に表示） */
export function RealNote() {
  return (
    <div class="real-note" role="note">
      <b>ご注意</b>
      <p>このゲームは実在の国名・地域名・国旗・通貨名を使っていますが、ゲーム内の経済の動き・出来事・ニュース・企業は<b>すべて架空のシミュレーション</b>です。現実の国・政府・国際機関・企業の動向や将来を示すものではなく、それらとは関係ありません。初期の数値は公開統計を参考にした概数で、ゲーム開始後は独自に変化します。投資の判断には使わないでください。</p>
    </div>
  );
}

/** すでに遊んでいる人へ、実在の国名に切り替えたことを一度だけ知らせる */
export function RealWorldNotice() {
  const seen = settings.value.realNotice;
  // 自動テストのブラウザでは、指定したとき（?startpick）だけ表示する
  if (seen || startPicker.value || (navigator.webdriver && !/[?&]startpick\b/.test(location.search))) return null;
  return (
    <div class="dq-overlay" role="presentation">
      <div class="dq-modal start-pick" role="dialog" aria-modal="true" aria-labelledby="rw-title">
        <header class="dq-head"><div class="dq-icon"><Globe /></div><div class="dq-ttl"><h2 id="rw-title">世界が実在の国名になりました</h2></div></header>
        <div class="dq-body">
          <p class="small">世界経済に約200の国・地域が登場し、国名・国旗・通貨名が実在のものになりました。これまでのセーブはそのまま遊べます。</p>
          <RealNote />
        </div>
        <footer class="dq-foot"><span /><button class="btn gold" onClick={() => setSettings({ realNotice: true })}>理解しました</button></footer>
      </div>
    </div>
  );
}
