// 開票速報（v30）：主要国の選挙の結果が出たとき、上部に小さな知らせを出し、押すと開票の様子を見られる。
// 設定でオンにしたときだけ。いつでも飛ばせる。画面を閉じるとアニメーションを止める。結果はすでに確定している（演出だけ）
import { useEffect, useRef, useState } from 'preact/hooks';
import { Vote, X } from 'lucide-preact';
import { game, hrefOf, navigate, rev, setSettings, settings } from '../../store';
import { Modal } from '../../components/common';
import { DEFAULT_POL_SETTINGS } from '../../../engine/politics/sim';
import { EL_KIND, chamberSummary, ctyFlag, ctyName, partyColor } from '../../../engine/politics/view';
import { majorityOf } from '../../../engine/politics/seats';
import { INDUSTRY_MAP } from '../../../engine/wx/industries';
import type { ElRec, PolState } from '../../../engine/politics/types';
import { Hemicycle } from './charts';
import { FormationNote } from './agenda';

function liveOf(): { st: PolState; el: ElRec } | null {
  if (!game.wx.ready) return null;
  const st = game.s.wx?.pol;
  const lv = st?.live;
  if (!st || !lv || lv.seen) return null;
  if (!({ ...DEFAULT_POL_SETTINGS, ...st.set }).live) return null;
  if (game.day - lv.d > 10) return null;
  const el = st.c[lv.iso]?.els.find((e) => e.id === lv.el);
  return el ? { st, el } : null;
}

export function ElectionLive() {
  rev.value;
  const cur = liveOf();
  const [open, setOpen] = useState(false);
  const paused = useRef<number | null>(null);
  // 主要国の選挙で時間を止める設定（初期値はオフ）。同じ選挙では1回だけ
  useEffect(() => {
    const st = game.s.wx?.pol;
    if (!st?.live || st.live.seen || paused.current === st.live.el) return;
    if (({ ...DEFAULT_POL_SETTINGS, ...st.set }).pause && settings.value.speed > 0) { paused.current = st.live.el; setSettings({ speed: 0 }); }
  }, [game.s.wx?.pol?.live?.el]);
  if (!cur) return null;
  const { st, el } = cur;
  const iso = st.live!.iso;
  const close = () => { st.live!.seen = true; setOpen(false); game.afterChange(); };
  if (!open) {
    return (
      <div class="pl-live-banner" role="status">
        <Vote size={18} aria-hidden="true" />
        <div class="t"><b class="ellipsis">{ctyFlag(iso)} {ctyName(iso)}の{EL_KIND[el.k]}</b><span class="tiny sub ellipsis">{el.note || '結果が確定しました'}</span></div>
        <button class="btn sm" onClick={() => setOpen(true)}>開票速報</button>
        <button class="icon-btn" aria-label="閉じる" onClick={close}><X size={16} /></button>
      </div>
    );
  }
  return <LiveModal st={st} el={el} iso={iso} onClose={close} />;
}

function LiveModal({ st, el, iso, onClose }: { st: PolState; el: ElRec; iso: string; onClose: () => void }) {
  const pc = st.c[iso];
  const ch = el.ch ? pc.ch.find((c) => c.k === el.ch) : pc.ch[0];
  const reduce = settings.value.reduceMotion || settings.value.skipAnimations;
  const [prog, setProg] = useState(reduce ? 1 : 0);
  const skip = useRef(false);
  useEffect(() => {
    if (reduce) return;
    let raf = 0; const t0 = performance.now();
    const f = (t: number) => { if (skip.current) return; const p = Math.min(1, (t - t0) / 4500); setProg(p); if (p < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
  const pres = el.k === 'pres';
  const rows = el.r.filter((x) => x[2] > 0 || pres).slice(0, 8);
  const n = ch?.n ?? 0;
  const maj = majorityOf(n - (ch?.vac ?? 0));
  // 開票の途中は、確定した議席に向かって比例して数える（演出だけ。結果は変わらない）
  const shown = rows.map((x) => ({ id: x[0], v: x[1] * prog, s: Math.floor(x[2] * prog), d: x[3], color: st.p[x[0]] ? partyColor(st.p[x[0]]) : '#888', abbr: st.p[x[0]]?.abbr ?? x[0] }));
  const lead = shown[0];
  const sm = ch ? chamberSummary(pc, ch) : null;
  const done = prog >= 1;
  return (
    <Modal title={`${ctyFlag(iso)} ${ctyName(iso)}の${EL_KIND[el.k]}（ゲーム内）`} onClose={onClose}>
      <div class="pl-live">
        <div class="pl-live-count">
          <span class="tiny sub">開票率 {Math.round(prog * 100)}%</span>
          <div class="pl-bar"><i style={{ width: `${prog * 100}%`, background: 'var(--accent)' }} /></div>
          {lead && <span class="pl-live-big">{done ? (el.note || '結果が確定') : `${lead.abbr}がリード`}</span>}
        </div>
        {!pres && ch && <div class="pl-hemi"><Hemicycle n={n} maj={maj} label="開票中の議席" seats={[...shown.map((x) => ({ id: x.id, color: x.color, n: x.s })), { id: '_r', color: 'transparent', n: Math.max(0, n - shown.reduce((a, x) => a + x.s, 0)), vac: true }]} /></div>}
        <ul class="pl-legend">
          {shown.map((x) => (
            <li><div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
              <span class="pl-sw" style={{ background: x.color }} />
              <span style={{ flex: 1 }}>{x.abbr}<span class="tiny sub">　得票 {x.v.toFixed(1)}%</span></span>
              {!pres && <b class="num">{x.s}{done && x.d !== 0 && <span class={x.d > 0 ? 'tiny up' : 'tiny down'}> {x.d > 0 ? '+' : ''}{x.d}</span>}</b>}
            </div></li>
          ))}
        </ul>
        {done && (
          <>
            {!pres && <p class="tiny" style={{ margin: 0 }}>過半数 {maj}議席。{el.maj ? `${st.p[el.maj]?.abbr ?? ''}が単独で過半数。` : 'どの政党も単独では過半数に届いていません。'}{el.change ? '政権交代となります。' : ''}{sm && el.ch === 'lo' && !el.maj ? '連立交渉の行方に注目が集まります。' : ''}</p>}
            {el.mkt && (
              <div class="pl-live-mkt">
                <div class="pl-kpi"><span class="tiny sub">株式市場の反応</span><b class={el.mkt.stk >= 0 ? 'num up' : 'num down'}>{el.mkt.stk > 0 ? '+' : ''}{el.mkt.stk}%</b></div>
                <div class="pl-kpi"><span class="tiny sub">通貨の反応</span><b class={el.mkt.fx >= 0 ? 'num up' : 'num down'}>{el.mkt.fx > 0 ? '+' : ''}{el.mkt.fx}%</b></div>
              </div>
            )}
            {el.mkt && el.mkt.inds.length > 0 && <p class="tiny" style={{ margin: 0 }}>影響を受けやすい業界：{el.mkt.inds.slice(0, 5).map(([k, v]) => <span class={v > 0 ? 'up' : 'down'}>{INDUSTRY_MAP[k as keyof typeof INDUSTRY_MAP]?.name ?? k}{v > 0 ? '↑' : '↓'} </span>)}</p>}
            {!pres && el.ch === 'lo' && <FormationNote st={st} iso={iso} after={el.d} />}
            <p class="tiny sub" style={{ margin: 0 }}>市場の反応は、開票前の予想との差（{Math.round(el.surprise * 100)}%）で大きさが変わります。ゲーム内の架空の選挙です。</p>
          </>
        )}
        <div class="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          {!done && <button class="btn" onClick={() => { skip.current = true; setProg(1); }}>結果まで飛ばす</button>}
          <a class="btn" href={hrefOf(`/politics/c/${iso}`)} onClick={(e) => { e.preventDefault(); onClose(); navigate(`/politics/c/${iso}`); }}>国の政治を見る</a>
          <button class="btn primary" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </Modal>
  );
}
