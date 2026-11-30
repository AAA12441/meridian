// 競馬観戦の音（すべてオリジナル合成）。ファンファーレ・ゲート・蹄・歓声・ゴール・実況を src/audio 経由で鳴らす。
// 蹄と歓声は連続する環境音の層で、レース展開（速さ・残り距離・ゴール）から強さを与える。
import { play } from '../../../audio/sounds';
import { ambience } from '../../../audio/ambience';
import { voice } from '../../../audio/voice';
import { audio } from '../../../audio/engine';
import { audioSettings } from '../../../audio/settings';

export const raceAudio = {
  /** ファンファーレ（オリジナル旋律。重賞は長いもの） */
  fanfare(big = false) { play(big ? 'rc.fanfare:big' : 'rc.fanfare:normal'); },
  /** ゲートが開く音 */
  gate() { play('rc.gate'); ambience.param('cheer', 0.35); },
  /**
   * 蹄の音を更新する（毎フレーム呼んでよい）。
   * @param level 近さ・頭数による大きさ 0〜1
   * @param speed 速さ 0〜1（歩調が速くなる）
   */
  hooves(level: number, speed: number) { ambience.param('hoof', level); ambience.param('hoofRate', speed); },
  /** 歓声の強さ 0〜1（毎フレーム呼んでよい） */
  crowd(level: number) { ambience.param('cheer', level); },
  /** ゴールの鐘 */
  goal() { play('rc.goal'); ambience.param('cheer', 1); },
  /** 結果確定 */
  confirm() { play('rc.confirm'); },
  /** 観戦を離れる・止めるとき */
  quiet() { ambience.param('hoof', 0); ambience.param('cheer', 0); },
  // 旧API（互換）
  hoof(intensity: number) { ambience.param('hoof', intensity); },
  cheer(level: number) { ambience.param('cheer', level); },
};

// ===== 音声合成の実況（設定の「実況」スイッチと連動） =====
export const voiceEnabled = () => audioSettings.value.commentary;
export const setVoice = (on: boolean) => { audio.setSettings({ commentary: on }); if (!on) voice.stop(); };
/** 実況を読み上げる。古くなった行は読み飛ばし、ゴール前後は割り込みで先に読む */
export function speak(text: string, rate?: number) {
  const urgent = /ゴール|1着|先頭でゴール|写真判定|確定/.test(text);
  voice.say(text, { ttl: urgent ? 6000 : 3000, prio: urgent ? 2 : 1, rate });
}
export function stopVoice() { voice.stop(); }
