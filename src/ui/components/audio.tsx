// 音響の UI：タイトル画面（初回のサウンド有効化を兼ねる）・ヘッダーのミュート・設定パネル
import { useEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Music2, SkipForward, Volume2, VolumeX } from 'lucide-preact';
import { audio } from '../../audio/engine';
import { audioSettings, type AudioSettings, type BusId } from '../../audio/settings';
import { music, nowPlaying } from '../../audio/music';
import { ambience } from '../../audio/ambience';
import { play } from '../../audio/sounds';
import { voice } from '../../audio/voice';
import { setTitle } from '../../audio/bind';
import { game, navigate } from '../store';
import { gameDate, yen } from '../format';
import { Toggle } from './common';

// ===== タイトル画面 =====
const s0 = audioSettings.value;
/** 表示段階：ask＝初回のサウンド確認／tap＝タップで開始／menu＝メニュー／off＝非表示 */
export const titleStage = signal<'ask' | 'tap' | 'menu' | 'off'>(!s0.asked ? 'ask' : s0.titleScreen ? 'tap' : 'off');

let menuAt = 0;
function toMenu() { audio.unlock(); menuAt = performance.now(); titleStage.value = 'menu'; setTitle(true); }
function closeTitle() {
  // タップで開始した直後の同じタップが、メニューのボタンに当たらないようにする
  if (titleStage.value === 'menu' && performance.now() - menuAt < 400) return;
  titleStage.value = 'off'; setTitle(false);
}

export function TitleScreen() {
  const st = titleStage.value;
  useEffect(() => { if (st === 'ask' || st === 'tap' || st === 'menu') setTitle(true); }, []);
  // 表示中は背後のページをスクロール・フォーカスさせない（閉じたら必ず戻す）
  useEffect(() => {
    if (st === 'off') return;
    const h = document.documentElement; h.classList.add('ts-lock');
    const ts = document.querySelector('.title-screen');
    const back = ts?.parentElement ? [...ts.parentElement.children].filter((e) => e !== ts && !e.hasAttribute('inert')) : [];
    for (const e of back) e.setAttribute('inert', '');
    return () => { h.classList.remove('ts-lock'); for (const e of back) e.removeAttribute('inert'); };
  }, [st === 'off']);
  // 初回の確認では最初のボタンにフォーカスを置く（キーボードで背後へ抜けない）
  useEffect(() => {
    if (st === 'ask') (document.querySelector('.title-screen .ts-panel button') as HTMLElement | null)?.focus({ preventScroll: true });
    else if (st === 'tap') (document.querySelector('.title-screen') as HTMLElement | null)?.focus({ preventScroll: true });
  }, [st]);
  if (st === 'off') return null;
  const gd = gameDate(game.day);
  const start = (withSound: boolean) => {
    audio.setSettings({ asked: true, muteAll: !withSound });
    if (withSound) { toMenu(); play('ui.confirm'); }
    else closeTitle();
  };
  return (
    <div class="title-screen" role="dialog" aria-modal="true" aria-label="タイトル"
      onPointerDown={() => { if (st === 'tap') toMenu(); }}
      onKeyDown={(e) => { if (st === 'tap' && (e.key === 'Enter' || e.key === ' ')) toMenu(); }}
      tabIndex={-1}>
      <div class="ts-inner">
        <svg class="ts-arc" viewBox="0 0 400 120" aria-hidden="true">
          <path d="M10 110 Q200 -40 390 110" fill="none" stroke="currentColor" stroke-width="1" />
          <circle cx="200" cy="35" r="3" fill="currentColor" />
        </svg>
        <h1 class="ts-logo">MERIDIAN</h1>
        <p class="ts-sub">株式投資 × 経営 × カジノ シミュレーター</p>
        {st === 'ask' && (
          <div class="ts-panel">
            <p>このゲームには BGM・効果音・実況があります。サウンドをオンにしますか？</p>
            <p class="tiny sub">あとから右上のスピーカーのボタンや設定画面で、いつでも切り替えられます。</p>
            <div class="row wrap ts-btns">
              <button class="btn gold lg" onClick={() => start(true)}><Volume2 />サウンドをオンにして始める</button>
              <button class="btn lg" onClick={() => start(false)}><VolumeX />音なしで始める</button>
            </div>
          </div>
        )}
        {st === 'tap' && <p class="ts-tap">画面をタップしてスタート</p>}
        {st === 'menu' && (
          <div class="ts-panel">
            <p class="small sub">{game.day > 0 ? `続きから：${gd.year}年目 ${gd.month}月${gd.dom}日・現金 ${yen(game.s.cash)}` : '新しい市場が開きます'}</p>
            <div class="row wrap ts-btns">
              <button class="btn gold lg" onClick={() => { play('ui.confirm'); closeTitle(); }} autoFocus>{game.day > 0 ? 'ゲームを再開' : 'ゲームを始める'}</button>
              <button class="btn lg" onClick={() => { if (performance.now() - menuAt < 400) return; closeTitle(); navigate('/nation'); }}>国家運営モード</button>
              <button class="btn lg" onClick={() => { if (performance.now() - menuAt < 400) return; closeTitle(); navigate('/settings'); }}>サウンド設定</button>
            </div>
            <label class="row tiny sub ts-opt-row">
              <Toggle checked={!audioSettings.value.titleScreen} onChange={(v) => audio.setSettings({ titleScreen: !v })} label="次回からタイトル画面を表示しない" />
              次回からタイトル画面を表示しない
            </label>
            {nowPlaying.value && <p class="tiny mute ts-np"><Music2 size={12} /> {nowPlaying.value.name}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

// ===== ヘッダーのミュート =====
export function MuteButton() {
  const s = audioSettings.value;
  const off = s.muteAll;
  return (
    <button class={`tb-sound${off ? ' off' : ''}`} data-sfx="none" aria-pressed={!off} aria-label={off ? 'サウンドをオンにする' : 'サウンドをミュートする'} title={off ? 'サウンド：オフ' : 'サウンド：オン'}
      onClick={() => { audio.unlock(); audio.setSettings({ muteAll: !off, asked: true }); if (off) setTimeout(() => play('ui.toggle_on'), 120); }}>
      {off ? <VolumeX /> : <Volume2 />}
    </button>
  );
}

// ===== 設定パネル =====
const SLIDERS: { k: BusId | 'master'; label: string; desc: string; preview: () => void }[] = [
  { k: 'master', label: '全体の音量', desc: 'すべての音に掛かります', preview: () => play('ui.preview') },
  { k: 'bgm', label: 'BGM', desc: '画面ごとの音楽', preview: () => { /* BGM は鳴っているので変化がそのまま聞こえる */ } },
  { k: 'ui', label: '操作音', desc: 'ボタン・タブ・画面切替', preview: () => play('ui.confirm') },
  { k: 'sfx', label: 'ゲーム効果音', desc: '約定・チップ・カード・レジなど', preview: () => play('cs.chip') },
  { k: 'amb', label: '環境音', desc: '店内・カジノ・競馬場のざわめき', preview: () => play('cv.door') },
  { k: 'notify', label: '通知音', desc: 'ニュース・実績・入金', preview: () => play('nt.info') },
  { k: 'voice', label: '実況', desc: '競馬の音声実況', preview: () => voice.say('実況の音量はこのくらいです', { prio: 2 }) },
];

function Line({ title, desc, children }: { title: string; desc?: string; children: any }) {
  return (
    <div class="row between" style={{ padding: '10px 0', borderBottom: '1px solid rgba(31,42,58,.7)', gap: 16 }}>
      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{title}</div>{desc && <div class="small sub">{desc}</div>}</div>
      <div class="row" style={{ flex: 'none' }}>{children}</div>
    </div>
  );
}

export function AudioPanel() {
  const s = audioSettings.value;
  const [, force] = useState(0);
  useEffect(() => audio.onState(() => force((x) => x + 1)) as any, []);
  const set = (p: Partial<AudioSettings>) => { audio.unlock(); audio.setSettings(p); };
  const state = audio.state.value;
  return (
    <div>
      {state === 'unsupported' && <p class="small form-err">このブラウザは Web Audio API に対応していないため、音は鳴りません。</p>}
      {state !== 'running' && state !== 'unsupported' && !s.muteAll && <p class="small sub" style={{ marginBottom: 8 }}>ブラウザの制限で、画面を一度タップ（クリック）するまで音は鳴りません。</p>}
      <Line title="すべてミュート" desc="BGM・効果音・環境音・実況をすべて止めます"><Toggle checked={s.muteAll} onChange={(v) => set({ muteAll: v })} label="すべてミュート" /></Line>
      <Line title="BGMだけミュート" desc="効果音や環境音は鳴らしたまま"><Toggle checked={s.muteBgm} onChange={(v) => set({ muteBgm: v })} label="BGMだけミュート" /></Line>
      {SLIDERS.map((it) => (
        <Line title={it.label} desc={`${it.desc}・${Math.round((s as any)[it.k] * 100)}%`}>
          <input class="range" style={{ width: 160 }} type="range" min={0} max={1} step={0.05} value={(s as any)[it.k]} disabled={s.muteAll || (it.k === 'bgm' && s.muteBgm)} aria-label={`${it.label}の音量`}
            onInput={(e) => set({ [it.k]: Number((e.target as HTMLInputElement).value) } as any)} onChange={() => it.preview()} />
        </Line>
      ))}
      <Line title="音声実況" desc={!voice.available ? 'この端末は音声読み上げに対応していません（実況は文字で表示）' : '競馬のレース中に日本語で読み上げます'}>
        <Toggle checked={s.commentary} onChange={(v) => set({ commentary: v })} label="音声実況" />
      </Line>
      <Line title="バックグラウンドでも再生" desc="別のタブやアプリに切り替えても音を止めません（オフ推奨：電池の節約）"><Toggle checked={s.background} onChange={(v) => set({ background: v })} label="バックグラウンドでも再生" /></Line>
      <Line title="省電力（BGM の音数を減らす）" desc="スマートフォンで動作が重いときや電池を長持ちさせたいときに。次の曲から反映します"><Toggle checked={s.lite} onChange={(v) => set({ lite: v })} label="省電力" /></Line>
      <Line title="起動時にタイトル画面を表示" desc="タイトル画面のタップで、スマートフォンでも確実に音が鳴る状態になります"><Toggle checked={s.titleScreen} onChange={(v) => set({ titleScreen: v })} label="起動時にタイトル画面を表示" /></Line>
      <div class="row between" style={{ paddingTop: 12, gap: 12 }}>
        <span class="small sub"><Music2 size={13} /> {nowPlaying.value ? `再生中：${nowPlaying.value.name}` : 'BGM なし'}{ambience.current ? '' : ''}</span>
        <button class="btn sm" disabled={!nowPlaying.value || s.muteAll || s.muteBgm} onClick={() => { audio.unlock(); music.next(); }}><SkipForward />次の曲</button>
      </div>
      <p class="tiny mute" style={{ marginTop: 10 }}>BGM・効果音・環境音はすべてこのゲームのために Web Audio API でその場で合成しているオリジナル音源です（外部の音声ファイルは使っていません）。</p>
    </div>
  );
}
