// ニュースの「株価への影響（見込み）」の表示
import { IMPACT_ARROW, type NewsImpact } from '../../engine/newsImpact';
import { cls } from '../format';

export function ImpactLine({ im, compact }: { im: NewsImpact; compact?: boolean }) {
  return (
    <div class={cls('nw-impact', im.dir)} title="エンジンが株価にかけた力やニュースの内容から見た目安です。ほかのニュースや需給でも動くため、値動きを保証するものではありません">
      <span class="nw-impact-a" aria-hidden="true">{IMPACT_ARROW[im.dir]}</span>
      <span><span class="sr-only">株価への影響（見込み）：</span>{im.text}{im.note && !compact && <span class="nw-impact-n">（{im.note}）</span>}</span>
    </div>
  );
}
