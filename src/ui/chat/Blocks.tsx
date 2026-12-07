// チャットの回答の部品（文章・箇条書き・表・構成比・折れ線・比較カード・リスク・メリット/デメリット・試算・ニュース）。
// 色は CSS 変数だけを使う。金額の表示は format.ts の shortYen（「¥」を使わない）。
import { memo } from 'preact/compat';
import type { ChatBlock } from '../../engine/advisor/chat/types';
import { Donut } from '../components/common';
import { cls, shortYen } from '../format';

const PAL = ['var(--ac-c1)', 'var(--ac-c2)', 'var(--ac-c3)', 'var(--ac-c4)', 'var(--ac-c5)', 'var(--ac-c6)', 'var(--ac-c7)'];
const fmtOf = (f: 'yen' | 'price' | 'pct') => (v: number) => (f === 'yen' ? shortYen(v) : f === 'pct' ? `${v.toFixed(1)}%` : `${Math.round(v).toLocaleString('ja-JP')}円`);

function Line({ b }: { b: Extract<ChatBlock, { t: 'line' }> }) {
  const W = 300, H = 120, pad = 6;
  const all = b.series.flatMap((s) => s.pts).filter((v) => Number.isFinite(v));
  if (all.length < 2) return null;
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 1e-9) { max += 1; min -= 1; }
  const f = fmtOf(b.fmt);
  const path = (pts: number[]) => pts.map((v, i) => `${i ? 'L' : 'M'}${(pad + (i / Math.max(1, pts.length - 1)) * (W - pad * 2)).toFixed(1)},${(H - pad - ((v - min) / (max - min)) * (H - pad * 2)).toFixed(1)}`).join(' ');
  return (
    <figure class="ac-fig">
      {b.h && <figcaption>{b.h}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} class="ac-line" role="img" aria-label={`${b.h ?? 'グラフ'}：${b.series.map((s) => `${s.name} ${f(s.pts[0])}から${f(s.pts[s.pts.length - 1])}`).join('、')}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((y) => <line x1={pad} x2={W - pad} y1={H * y} y2={H * y} class="ac-grid" />)}
        {b.series.map((s, i) => <path d={path(s.pts)} fill="none" stroke={PAL[i % PAL.length]} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />)}
      </svg>
      <div class="ac-axis"><span>{b.x0 ?? ''}</span><span class="num">{f(min)}〜{f(max)}</span><span>{b.x1 ?? ''}</span></div>
      {b.series.length > 1 && <div class="ac-legend">{b.series.map((s, i) => <span><i style={{ background: PAL[i % PAL.length] }} />{s.name}<b class="num">{f(s.pts[s.pts.length - 1])}</b></span>)}</div>}
    </figure>
  );
}

function Pie({ b }: { b: Extract<ChatBlock, { t: 'pie' }> }) {
  const total = b.slices.reduce((a, s) => a + Math.max(0, s.value), 0);
  if (!(total > 0)) return null;
  return (
    <figure class="ac-fig">
      {b.h && <figcaption>{b.h}</figcaption>}
      <div class="ac-pie">
        <Donut size={104} slices={b.slices.map((s, i) => ({ label: s.label, value: Math.max(0, s.value), color: PAL[i % PAL.length] }))} />
        <ul>{b.slices.map((s, i) => <li><i style={{ background: PAL[i % PAL.length] }} /><span>{s.label}</span><b class="num">{Math.round((Math.max(0, s.value) / total) * 100)}%</b></li>)}</ul>
      </div>
    </figure>
  );
}

function Block({ b, go }: { b: ChatBlock; go: (path: string) => void }) {
  switch (b.t) {
    case 'text': return <p class={cls('ac-p', b.em && 'ac-em')}>{b.text}</p>;
    case 'note': return <p class="ac-note">{b.text}</p>;
    case 'list': return <div class="ac-list">{b.h && <h4>{b.h}</h4>}<ul>{b.items.map((x) => <li>{x}</li>)}</ul></div>;
    case 'table': return (
      <div class="ac-tbl">{b.h && <h4>{b.h}</h4>}
        <div class="ac-scroll" tabIndex={0} role="region" aria-label={b.h ?? '表'}>
          <table><thead><tr>{b.cols.map((c) => <th>{c}</th>)}</tr></thead>
            <tbody>{b.rows.map((r) => <tr class={cls(r.tone && `ac-${r.tone}`, r.path && 'ac-link')} onClick={r.path ? () => go(r.path!) : undefined}>{r.cells.map((c, i) => (i === 0 && r.path ? <th scope="row"><button type="button" onClick={(e) => { e.stopPropagation(); go(r.path!); }}>{c}</button></th> : i === 0 ? <th scope="row">{c}</th> : <td>{c}</td>))}</tr>)}</tbody>
          </table>
        </div>
      </div>
    );
    case 'pie': return <Pie b={b} />;
    case 'line': return <Line b={b} />;
    case 'cards': return (
      <div class="ac-cards">{b.h && <h4>{b.h}</h4>}
        <div class={cls('ac-cardrow', b.cards.length > 1 && 'multi')}>{b.cards.map((c) => (
          <div class="ac-card">
            <div class="ac-card-h"><div><b>{c.title}</b>{c.sub && <small>{c.sub}</small>}</div>{c.tag && <span class="ac-tag">{c.tag}</span>}</div>
            <dl>{c.rows.map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>)}</dl>
            {c.path && <button type="button" class="ac-more" onClick={() => go(c.path!)}>詳しく見る</button>}
          </div>
        ))}</div>
      </div>
    );
    case 'risk': return (
      <div class="ac-risk">
        <div class="ac-risk-h"><h4>{b.h ?? 'リスク評価'}</h4><span class={cls('ac-lv', `lv${b.level}`)} aria-label={`5段階の${b.level}：${b.label}`}>{[1, 2, 3, 4, 5].map((i) => <i class={i <= b.level ? 'on' : ''} />)}<b>{b.label}</b></span></div>
        {b.items.map((it) => <div class="ac-meter"><span>{it.name}</span><div class="ac-bar" role="img" aria-label={`${it.name} ${Math.round(it.v)}`}><i style={{ width: `${Math.max(2, Math.min(100, it.v))}%` }} class={it.v >= 66 ? 'hi' : it.v >= 33 ? 'mid' : 'lo'} /></div><small>{it.note}</small></div>)}
      </div>
    );
    case 'proscons': return (
      <div class="ac-pc">{b.h && <h4>{b.h}</h4>}
        <div><h5 class="pos">{b.proLabel ?? 'メリット'}</h5><ul>{b.pros.map((x) => <li>{x}</li>)}</ul></div>
        <div><h5 class="neg">{b.conLabel ?? 'デメリット'}</h5><ul>{b.cons.map((x) => <li>{x}</li>)}</ul></div>
      </div>
    );
    case 'forecast': return (
      <div class="ac-tbl">{b.h && <h4>{b.h}</h4>}
        <div class="ac-scroll"><table><thead><tr><th>時点</th><th>悲観</th><th>標準</th><th>楽観</th></tr></thead>
          <tbody>{b.rows.map((r) => <tr><th scope="row">{r.label}</th><td>{shortYen(r.pes)}</td><td><b>{shortYen(r.base)}</b></td><td>{shortYen(r.opt)}</td></tr>)}</tbody></table></div>
        <p class="ac-note">{b.note}</p>
      </div>
    );
    case 'news': return (
      <div class="ac-news">{b.h && <h4>{b.h}</h4>}
        <ul>{b.items.map((n) => <li class={`ac-${n.tone}`}><button type="button" onClick={n.path ? () => go(n.path!) : undefined} disabled={!n.path}><span>{n.title}</span><small>{n.ago}{n.impact ? `・株価への影響の見込み：${n.impact}` : ''}</small></button></li>)}</ul>
      </div>
    );
  }
}

/** 1つの回答の部品の並び。会話が進んでも、過去の回答は描き直さない */
export const Blocks = memo(function Blocks({ blocks, go }: { blocks: ChatBlock[]; go: (path: string) => void }) {
  return <>{blocks.map((b) => <Block b={b} go={go} />)}</>;
}, (a, b) => a.blocks === b.blocks);
