// スマホ（特に iPhone）で、キーボードを閉じた後や画面の伸び縮みの後に「見えている範囲」と「レイアウト上の画面」がずれ、
// 下部のバー（position: fixed）と上部のバー（sticky）が画面の端から浮くことがある。
// 見えている範囲（visualViewport）とのずれを測り、その分だけバーを動かして端に戻す。ずれがなければ何もしない。
let raf = 0, lastT = 0, lastB = 0;

function measure() {
  raf = 0;
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const layoutH = root.clientHeight;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
  // 拡大表示中・キーボード表示中（見えている範囲が大きく縮む）は動かさない
  const zoomed = Math.abs(vv.scale - 1) > 0.01;
  const kb = layoutH - vv.height > 160;
  let top = 0, bottom = 0;
  // ページの上端・下端で引っぱったとき（iPhone のバウンス）は見えている範囲が一時的にずれるだけなので、バーを動かさない。
  // ここで補正すると、上部のバーが下にずれて空白ができ、下部のバーが画面の途中に浮いて見える
  const y = window.scrollY, max = root.scrollHeight - window.innerHeight;
  const bouncing = y <= 1 || y >= max - 1;
  if (!zoomed && !kb && !typing && !bouncing) {
    top = vv.offsetTop;
    bottom = vv.offsetTop + vv.height - layoutH; // 正＝見えている下端がレイアウトの下端より下にある
    if (Math.abs(top) < 0.5 || Math.abs(top) > 200) top = 0;
    if (Math.abs(bottom) < 0.5 || Math.abs(bottom) > 200) bottom = 0;
  }
  if (top !== lastT) { lastT = top; root.style.setProperty('--vv-top', `${top.toFixed(1)}px`); }
  if (bottom !== lastB) { lastB = bottom; root.style.setProperty('--vv-bottom', `${bottom.toFixed(1)}px`); }
}
const queue = () => { if (!raf) raf = requestAnimationFrame(measure); };

/** キーボードを閉じた直後、ずれが残っていたら1pxだけスクロールして戻し、ブラウザに画面の位置を計算し直させる */
function nudge() {
  const vv = window.visualViewport;
  if (!vv || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) return;
  const off = vv.offsetTop + vv.height - document.documentElement.clientHeight;
  if (Math.abs(vv.offsetTop) > 0.5 || Math.abs(off) > 0.5) {
    const y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(window.scrollX, y >= max ? y - 1 : y + 1);
    window.scrollTo(window.scrollX, y);
  }
  queue();
}

export function installViewportFix() {
  const vv = window.visualViewport;
  if (!vv || !matchMedia('(pointer: coarse)').matches) return;
  vv.addEventListener('resize', queue);
  vv.addEventListener('scroll', queue);
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(nudge, 300));
  window.addEventListener('pageshow', queue);
  document.addEventListener('focusout', () => { setTimeout(nudge, 80); setTimeout(nudge, 400); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(nudge, 100); });
  queue();
}
