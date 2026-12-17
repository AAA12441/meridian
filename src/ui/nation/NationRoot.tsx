// 国家運営モードの入口。この画面が出ているあいだ、人生モード・無限モードの時間は止める（世界もセーブも別）
import { useEffect, useState } from 'preact/hooks';
import { holdTime, route } from '../store';
import { Gate } from './Gate';
import { Shell } from './Shell';
import { detachNation, loadNation, npref, nrev, sim } from './nstore';

export function NationRoot() {
  nrev.value;
  const parts = route.value.split('/').filter(Boolean); // ['nation', 'play', ...]
  const playing = parts[1] === 'play';
  const [loading, setLoading] = useState(false);
  // 本編のゲームの時間を止める。離れたら戻し、国家運営側の自動進行も止める
  useEffect(() => { const release = holdTime(); return () => { release(); detachNation(); }; }, []);
  // 再読み込みで /nation/play に直接来たとき：最後に遊んだ枠を読み込む
  useEffect(() => {
    if (!playing || sim || loading) return;
    setLoading(true);
    void loadNation(npref.value.last ?? 1).then((ok) => { setLoading(false); if (!ok) location.hash = '#nation'; });
  }, [playing]);
  if (playing) {
    if (!sim) return <div class="ngate"><main class="ngate-b"><p class="sub">読み込んでいます…</p></main></div>;
    return <Shell path={parts.slice(2)} />;
  }
  return <Gate sub={parts[1] ?? ''} />;
}
