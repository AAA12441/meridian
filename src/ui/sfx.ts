// 既存コード向けの効果音インターフェース。中身は src/audio（AudioManager）に委ねる。
// 効果音はすべて Web Audio API で合成（外部音源なし＝ライセンス問題なし）。
import { audio } from '../audio/engine';
import { play } from '../audio/sounds';
import type { GameEvent } from '../engine/game';

type Name = 'click' | 'chip' | 'trade' | 'coin' | 'tick' | 'reel' | 'win' | 'bigwin' | 'rank' | 'achieve' | 'card' | 'lose' | 'spin' | 'error';

let handler: ((e: GameEvent) => void) | null = null;
export function setEventHandler(fn: (e: GameEvent) => void) { handler = fn; }

class Sfx {
  /** スロットのテーマ（リール停止音・当選音の音色が変わる） */
  theme: string = 'bell';

  /** 追加の効果音を自作するための出力先（効果音バスに接続。音量・ミュートが反映される）。鳴らせないときは null */
  output(): { ctx: AudioContext; dest: AudioNode } | null { return audio.out('sfx'); }

  /** 効果音バスの実効音量（0〜1） */
  get volume() { return audio.level('sfx'); }

  /** 旧設定との互換用（音量は音響設定で管理するため何もしない） */
  setVolume(_v: number) { /* noop */ }

  /** ゲームイベントを音響側へ渡す */
  event(e: GameEvent) { handler?.(e); }

  play(name: Name, pan = 0) {
    const th = this.theme;
    const id =
      name === 'click' ? 'ui.click'
      : name === 'chip' ? 'cs.chip'
      : name === 'trade' ? 'cv.restock'
      : name === 'coin' ? 'ui.purchase'
      : name === 'tick' ? 'cs.tick'
      : name === 'reel' ? `cs.reel:${th}`
      : name === 'win' ? `cs.win:${th}`
      : name === 'bigwin' ? `cs.bigwin:${th}`
      : name === 'rank' ? 'nt.rank'
      : name === 'achieve' ? 'nt.achieve'
      : name === 'card' ? 'cs.card'
      : name === 'lose' ? 'cs.lose'
      : name === 'spin' ? 'cs.spin'
      : 'ui.error';
    play(id, { pan });
  }
}

export const sfx = new Sfx();
