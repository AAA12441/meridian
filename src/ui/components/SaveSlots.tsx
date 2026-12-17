// セーブの3枠と、開始資金（100万・5,000万・3億円）を選んで始める画面（v17）
import { useEffect, useState } from 'preact/hooks';
import { HardDrive, Play, Plus, Trash2, Check, Wallet, X, Globe, Hourglass, Infinity as InfIcon } from 'lucide-preact';
import { game, rev, slotNow, startPicker, startInSlot, switchSlot, saveNow, toast, tabInactive, settings, setSettings } from '../store';
import { slotInfos, deleteSlot, SLOT_COUNT, slotModeLabel, type SlotMeta } from '../../engine/save';
import { GOALS } from '../../engine/lifetime/data';
import type { GameMode, GoalId } from '../../engine/lifetime/types';
import { START_OPTIONS, DIFFICULTY, RANKS } from '../../engine/data';
import { cls, gameDate, shortYen } from '../format';
import type { Difficulty } from '../../engine/types';
import { Modal } from './common';

const when = (t: number) => {
  if (!t) return '—';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const startName = (v: number) => START_OPTIONS.find((o) => o.cash === v)?.name ?? shortYen(v);

/** いま遊んでいる枠の要約（表示用） */
function curMeta(): Pick<SlotMeta, 'mode' | 'age' | 'job' | 'done' | 'day' | 'carried'> {
  const s = game.s, life = game.life;
  if (life?.on) return { mode: 'lifetime', age: life.age(), done: !!s.lt?.done, day: game.day, job: s.career?.job ? '会社員' : s.career?.mode === 'freelance' ? 'フリーランス' : game.firm?.active().length ? '経営者' : s.solo?.biz.length ? '個人事業' : '仕事なし' };
  return { mode: 'endless', day: game.day, carried: !!s.lt };
}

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
    <section class="panel span-12">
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
                    <div><dt>遊び方</dt><dd class="slot-mode">{on ? slotModeLabel(curMeta()) : slotModeLabel(m)}</dd></div>
                    <div><dt>総資産</dt><dd class="num">{shortYen(on ? game.totalAssets() : m.total)}</dd></div>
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
          <p>この枠の資産・保有株・履歴・実績はすべて消え、元に戻せません。</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button class="btn" onClick={() => setDel(null)}>やめる</button>
            <button class="btn danger" onClick={async () => { const n = del; setDel(null); await deleteSlot(n); toast(`セーブ${n}を削除しました`, 'neu'); void reload(); }}>削除する</button>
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
  const [mode, setMode] = useState<GameMode>('endless');
  const [goal, setGoal] = useState<GoalId>('free');
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!p) return;
    setCash(START_OPTIONS[0].cash); setDiff('normal'); setBusy(false); setMode('endless'); setGoal('free');
    if (p.first) { setUsed(false); return; }
    void slotInfos().then((xs) => setUsed(!!xs[p.slot - 1]));
  }, [p?.slot, p?.first]);
  if (!p) return null;
  const close = () => { startPicker.value = null; };
  const start = async () => { if (busy) return; setBusy(true); await startInSlot(p.slot, cash, diff, undefined, mode, goal); };
  return (
    <div class="dq-overlay" role="presentation">
      <div class="dq-modal start-pick" role="dialog" aria-modal="true" aria-labelledby="sp-title">
        <header class="dq-head">
          <div class="dq-icon"><Wallet /></div>
          <div class="dq-ttl"><div class="dq-meta"><span>セーブ{p.slot}</span></div><h2 id="sp-title">{p.first ? 'ようこそ。遊び方と開始資金を選んでください' : `セーブ${p.slot}で新しく始める`}</h2></div>
          {!p.first && <button class="icon-btn" onClick={close} aria-label="閉じる"><X /></button>}
        </header>
        <div class="dq-body">
          <div class="mode-pick" role="radiogroup" aria-label="遊び方">
            <button role="radio" aria-checked={mode === 'lifetime'} class={cls('mode-card', mode === 'lifetime' && 'on')} onClick={() => setMode('lifetime')}>
              <span class="mode-ic" aria-hidden="true"><Hourglass /></span>
              <span class="mode-tx"><b>人生モード</b><span>20歳から80歳まで。仕事、資産、人とのつながりに、限られた時間をどう使うか選びます。</span></span>
            </button>
            <button role="radio" aria-checked={mode === 'endless'} class={cls('mode-card', mode === 'endless' && 'on')} onClick={() => setMode('endless')}>
              <span class="mode-ic" aria-hidden="true"><InfIcon /></span>
              <span class="mode-tx"><b>無限モード</b><span>今までのMERIDIAN。期間の制限なく、投資や経営を自由に続けられます。</span></span>
            </button>
          </div>
          {mode === 'lifetime' && (
            <div>
              <div class="small sub" style={{ marginBottom: 6 }}>人生の目標（あとから節目で変えられます）</div>
              <div class="goal-chips" role="radiogroup" aria-label="人生の目標">
                {GOALS.map((g) => <button role="radio" aria-checked={goal === g.id} class={cls('chip', goal === g.id && 'on')} title={g.desc} onClick={() => setGoal(g.id)}>{g.name}</button>)}
              </div>
              <p class="tiny sub" style={{ marginTop: 6 }}>{GOALS.find((g) => g.id === goal)?.desc}。おすすめは難易度「ふつう」・100万円。月末に生活費（月15万円が目安）を払います。</p>
            </div>
          )}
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
          <RealNote />
          {used && <p class="form-err">セーブ{p.slot}には遊んでいるデータがあります。始めると、この枠のデータは上書きされ元に戻せません。</p>}
          {p.first && <p class="tiny sub">あとから「設定 → セーブデータ（3枠）」で、別の枠に違う開始資金のゲームを作れます。</p>}
        </div>
        <footer class="dq-foot">
          {p.first ? <span /> : <button class="btn" onClick={close}>やめる</button>}
          <button class="btn gold" disabled={busy} onClick={start}>{mode === 'lifetime' ? '人生モード・' : ''}{startName(cash)}で始める</button>
        </footer>
      </div>
    </div>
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
