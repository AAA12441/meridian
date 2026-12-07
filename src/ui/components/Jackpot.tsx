// v21：ジャックポットの表示（カウンター・獲得の演出）と、カジノの音のオン・オフ
import { useEffect, useRef, useState } from 'preact/hooks';
import { Music, Volume2, VolumeX, FastForward } from 'lucide-preact';
import { game, rev, settings, setSettings } from '../store';
import { JP_TIERS, type JpTier } from '../../engine/jackpot';
import { audioSettings, saveAudioSettings } from '../../audio/settings';
import { cls, yen } from '../format';

/** 目標の値へなめらかに近づく数字（毎フレームの更新は表示中だけ。画面を離れたら止める） */
export function useRolling(target: number) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (settings.value.reduceMotion || settings.value.lowPower || Math.abs(target - cur.current) > Math.abs(target) * 0.5) { cur.current = target; setV(target); return; }
    let raf = 0;
    const tick = () => {
      const d = target - cur.current;
      if (Math.abs(d) < 1) { cur.current = target; setV(target); return; }
      cur.current += d * 0.12;
      setV(cur.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

function Counter({ tier, value, compact }: { tier: JpTier; value: number; compact?: boolean }) {
  const v = useRolling(value);
  const def = JP_TIERS.find((t) => t.id === tier)!;
  return (
    <div class={cls('jp-ctr', tier, compact && 'compact')} aria-label={`${def.name}ジャックポット ${yen(Math.floor(value))}`}>
      <span class="jp-name">{def.name}</span>
      <span class="jp-val num">{Math.floor(v).toLocaleString('ja-JP')}<small>円</small></span>
    </div>
  );
}

/** 3つのジャックポットの金額（カウンター形式）。ゲームの時間が進むと増える */
export function JackpotBoard({ compact }: { compact?: boolean }) {
  rev.value;
  const jp = game.s.jp;
  if (!jp) return null;
  return (
    <div class={cls('jp-board', compact && 'compact')} role="group" aria-label="プログレッシブジャックポット">
      {(['grand', 'major', 'mini'] as JpTier[]).map((t) => <Counter tier={t} value={jp.pool[t]} compact={compact} />)}
    </div>
  );
}

/** ジャックポット獲得の専用演出（タップかボタンで閉じる・演出スキップ設定なら短く） */
export function JackpotCelebration({ tier, amount, onClose }: { tier: JpTier; amount: number; onClose: () => void }) {
  const def = JP_TIERS.find((t) => t.id === tier)!;
  const shown = useRolling(amount);
  useEffect(() => {
    const ms = settings.value.skipAnimations ? 1200 : 6500;
    const t = window.setTimeout(onClose, ms);
    return () => window.clearTimeout(t);
  }, []);
  const calm = settings.value.reduceMotion || settings.value.noFlash;
  return (
    <div class={cls('jp-celebrate', tier, calm && 'calm')} role="dialog" aria-label={`${def.name}ジャックポット獲得`} onClick={onClose}>
      <div class="jp-cel-box">
        <div class="jp-cel-t">{def.name} JACKPOT</div>
        <div class="jp-cel-v num">{yen(Math.floor(shown))}</div>
        <div class="small">賞金は初期金額（{yen(def.seed)}）から積み立て直されます</div>
        <button class="btn gold" onClick={onClose}>受け取る</button>
      </div>
      {!calm && <div class="jp-rays" aria-hidden="true" />}
    </div>
  );
}

const SFX_KEY = 'meridian.casino.sfxPrev';
/** BGM・効果音・演出スキップの切り替え（カジノの各画面の上部） */
export function CasinoToggles() {
  const a = audioSettings.value;
  const s = settings.value;
  const bgmOn = !a.muteAll && !a.muteBgm;
  const sfxOn = !a.muteAll && a.sfx > 0;
  const toggleBgm = () => { audioSettings.value = { ...a, muteBgm: bgmOn, muteAll: bgmOn ? a.muteAll : false }; saveAudioSettings(); };
  const toggleSfx = () => {
    let prev = 0.75;
    try { prev = Number(localStorage.getItem(SFX_KEY)) || 0.75; } catch { /* noop */ }
    if (sfxOn) { try { localStorage.setItem(SFX_KEY, String(a.sfx)); } catch { /* noop */ } audioSettings.value = { ...a, sfx: 0 }; }
    else audioSettings.value = { ...a, sfx: prev, muteAll: false };
    saveAudioSettings();
  };
  return (
    <div class="row casino-toggles" style={{ gap: 6 }}>
      <button class={cls('btn sm', bgmOn && 'on')} aria-pressed={bgmOn} onClick={toggleBgm} title="BGM"><Music />BGM{bgmOn ? '' : ' オフ'}</button>
      <button class={cls('btn sm', sfxOn && 'on')} aria-pressed={sfxOn} onClick={toggleSfx} title="効果音">{sfxOn ? <Volume2 /> : <VolumeX />}効果音{sfxOn ? '' : ' オフ'}</button>
      <button class={cls('btn sm', s.skipAnimations && 'on')} aria-pressed={s.skipAnimations} onClick={() => setSettings({ skipAnimations: !s.skipAnimations })} title="演出スキップ"><FastForward />演出スキップ{s.skipAnimations ? '：オン' : ''}</button>
    </div>
  );
}
