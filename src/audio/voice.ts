// 実況（ブラウザ標準の speechSynthesis による日本語の読み上げ）。
// キュー方式で、古くなった実況は読み飛ばす。話している間は BGM・環境音を下げる（ダッキング）。
// 読み上げが使えない環境でも、caption（字幕）は常に更新するので文字で追える。
import { signal } from '@preact/signals';
import { audio } from './engine';
import { audioSettings } from './settings';

interface Line { text: string; at: number; ttl: number; prio: number }

export const caption = signal<string>('');

class Voice {
  private q: Line[] = [];
  private speaking = false;
  private jaVoice: SpeechSynthesisVoice | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;

  get available() { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }
  get enabled() { const s = audioSettings.value; return s.commentary && !s.muteAll && s.voice > 0 && s.master > 0; }
  /** 日本語の音声があるか（voices の読み込みは非同期なので、わからない間は true） */
  get hasJapanese() { if (!this.available) return false; const v = speechSynthesis.getVoices(); return v.length === 0 || v.some((x) => x.lang.toLowerCase().startsWith('ja')); }

  private pickVoice() {
    if (this.jaVoice || !this.available) return;
    const vs = speechSynthesis.getVoices().filter((x) => x.lang.toLowerCase().startsWith('ja'));
    // ローカル音声を優先（ネット接続なしでも遅延が少ない）
    this.jaVoice = vs.find((v) => v.localService) ?? vs[0] ?? null;
  }

  /**
   * 実況を1行追加する。
   * @param ttl この時間（ms）を過ぎても読めていなければ捨てる
   * @param prio 2 以上は割り込み（読み途中を止めて先に読む）
   */
  say(text: string, opts: { ttl?: number; prio?: number; rate?: number } = {}) {
    caption.value = text;
    if (!this.available || !this.enabled || !this.hasJapanese) return;
    const line: Line = { text, at: performance.now(), ttl: opts.ttl ?? 3500, prio: opts.prio ?? 1 };
    if (line.prio >= 2) {
      this.q = [line];
      if (this.speaking) { try { speechSynthesis.cancel(); } catch { /* noop */ } this.speaking = false; }
    } else {
      this.q.push(line);
      if (this.q.length > 4) this.q = this.q.slice(-4);
    }
    this.next(opts.rate);
  }

  private next(rate?: number) {
    if (this.speaking) return;
    const now = performance.now();
    this.q = this.q.filter((l) => now - l.at <= l.ttl);
    const l = this.q.shift();
    if (!l) { audio.unduck('voice'); return; }
    this.pickVoice();
    try {
      const u = new SpeechSynthesisUtterance(l.text);
      u.lang = 'ja-JP';
      if (this.jaVoice) u.voice = this.jaVoice;
      u.rate = rate ?? (this.q.length > 1 ? 1.45 : 1.25);
      u.pitch = 1.05;
      const s = audioSettings.value;
      u.volume = Math.max(0, Math.min(1, s.voice * s.master * 1.2));
      let fired = false;
      const done = () => { if (fired) return; fired = true; if (this.watchdog) clearTimeout(this.watchdog); this.speaking = false; this.next(); };
      u.onend = done; u.onerror = done;
      this.speaking = true;
      audio.duck('voice', ['bgm', 'amb', 'sfx'], 0.45);
      speechSynthesis.speak(u);
      // 一部ブラウザで onend が来ないことがあるので保険
      if (this.watchdog) clearTimeout(this.watchdog);
      this.watchdog = setTimeout(done, 1200 + l.text.length * 180);
    } catch { this.speaking = false; audio.unduck('voice'); }
  }

  stop() {
    this.q = [];
    caption.value = '';
    if (this.available) { try { speechSynthesis.cancel(); } catch { /* noop */ } }
    this.speaking = false;
    if (this.watchdog) clearTimeout(this.watchdog);
    audio.unduck('voice');
  }
}

export const voice = new Voice();
