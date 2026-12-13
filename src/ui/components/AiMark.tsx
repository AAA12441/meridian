// AIアドバイザーのマーク（青〜紫の3つの帯と中央の星。背景は透過）。
// 素材は src/assets/brand/advisor.webp（96px・約6KB。ビルドでは単一の HTML に埋め込まれる）。
// lucide のアイコンと同じく <svg> で返すので、既存の「h2 svg」「.btn svg」などの大きさの指定がそのまま効く。
import url from '../../assets/brand/advisor.webp';
import { cls } from '../format';

export function AiMark({ class: c, size, title }: { class?: string; size?: number; title?: string }) {
  return (
    <svg class={cls('ai-mark', c)} width={size ?? 24} height={size ?? 24} viewBox="0 0 24 24" {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': 'true' })}>
      <image href={url} x="0" y="0" width="24" height="24" preserveAspectRatio="xMidYMid meet" />
    </svg>
  );
}
