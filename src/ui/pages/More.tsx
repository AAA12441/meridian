// 「メニュー」（v28）：全機能のランチャー（検索・対応が必要な機能・お気に入り・最近・よく使う・分類）と、画面のテーマ
import { MuteButton } from '../components/audio';
import { Sun, Moon, SunMoon } from 'lucide-preact';
import { settings, setSettings } from '../store';
import { cls } from '../format';
import { LauncherPage } from '../components/Launcher';

export function MorePage() {
  const th = settings.value.theme ?? 'light';
  return (
    <div class="stack more">
      <LauncherPage />
      <section class="panel">
        <div class="panel-head"><h2>画面のテーマ</h2><span class="row" style={{ gap: 6 }}><span class="small sub">サウンド</span><MuteButton /></span></div>
        <div class="panel-body">
          <div class="seg more-theme" role="group" aria-label="画面のテーマ">
            {([['light', 'ライト', Sun], ['dark', 'ダーク', Moon], ['auto', '端末に合わせる', SunMoon]] as const).map(([k, l, I]) => <button class={cls(th === k && 'on')} aria-pressed={th === k} onClick={() => setSettings({ theme: k })}><I />{l}</button>)}
          </div>
        </div>
      </section>
      <p class="more-ver tiny mute">MERIDIAN v{__APP_VERSION__}（{__BUILT_AT__} ビルド）</p>
    </div>
  );
}
