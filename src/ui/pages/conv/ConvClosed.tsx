// v20.2：コンビニ経営は終了した（古いリンク・ブックマークから開いたときの案内）
import { Store } from 'lucide-preact';
import { hrefOf } from '../../store';

export function ConvClosed() {
  return (
    <div class="stack">
      <div class="page-head"><div><h1>コンビニ経営は終了しました</h1><p>店舗を運営する機能はなくなりました</p></div></div>
      <section class="panel"><div class="panel-body stack">
        <p class="small"><Store size={16} style={{ verticalAlign: '-3px' }} /> 店舗を持っていたセーブは、読み込んだときに通常の売却と同じ計算で全店を売却し、代金を現金（会社にしていた場合は会社の現金）に入れています。売却の記録は「取引履歴」とニュースで確認できます。</p>
        <p class="small">事業を経営したいときは「新規起業」から会社を作れます（コンビニの業種も選べます）。コンビニ企業の株やETFへの投資はこれまでどおりできます。</p>
        <div class="row wrap" style={{ gap: 8 }}>
          <a class="btn primary" href={hrefOf('/firm/new')}>新規起業</a>
          <a class="btn" href={hrefOf('/history')}>取引履歴</a>
          <a class="btn" href={hrefOf('/stocks')}>株式投資</a>
        </div>
      </div></section>
    </div>
  );
}
