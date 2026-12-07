// 開発者専用のデバッグパネル（npm run dev のときだけ読み込む。公開ビルドには含まれない：App.tsx の import.meta.env.DEV）
// 時間の早送り・資金・景気・世界の出来事・株価の暴落/急騰・会社の状態・上場条件・ジャックポット・エラーログ・データ・性能・自動検査・結果の出力
import { useEffect, useRef, useState } from 'preact/hooks';
import { game, rev, toast } from '../store';
import { serialize } from '../../engine/save';
import { TEMPLATES } from '../../engine/wx/flow/templates';
import { debugAward, JP_TIERS, type JpTier } from '../../engine/jackpot';
import { ipoCriteria } from '../../engine/firm/ipo';
import type { CycleState } from '../../engine/types';
import { runChecks, stateSizes, type CheckResult } from './checks';
import '../../styles/devpanel.css';

// ---- エラーログ（読み込み時に1回だけ仕掛ける） ----
interface ErrRow { t: string; kind: string; msg: string }
const errLog: ErrRow[] = [];
const pushErr = (kind: string, msg: string) => { errLog.unshift({ t: new Date().toLocaleTimeString('ja-JP'), kind, msg: msg.slice(0, 400) }); if (errLog.length > 200) errLog.length = 200; };
let installed = false;
function install() {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (e) => pushErr('error', `${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => pushErr('promise', String((e as PromiseRejectionEvent).reason)));
  const ce = console.error.bind(console);
  console.error = (...a: unknown[]) => { pushErr('console', a.map(String).join(' ')); ce(...a); };
  // step の処理時間
  const orig = game.step.bind(game);
  const perf = stepPerf;
  game.step = () => { const t0 = performance.now(); orig(); const ms = performance.now() - t0; perf.n++; perf.sum += ms; perf.max = Math.max(perf.max, ms); };
}
const stepPerf = { n: 0, sum: 0, max: 0 };

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

type Tab = 'time' | 'econ' | 'firm' | 'casino' | 'data' | 'check';

export function DevPanel() {
  rev.value;
  install();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('time');
  const [busy, setBusy] = useState('');
  const [cash, setCash] = useState('');
  const [tpl, setTpl] = useState(TEMPLATES[0]?.id ?? '');
  const [fid, setFid] = useState('');
  const [res, setRes] = useState<CheckResult[] | null>(null);
  const [fps, setFps] = useState(0);
  const [path, setPath] = useState('economy');
  const stop = useRef(false);
  useEffect(() => {
    if (!open) return;
    let n = 0, t0 = performance.now(), raf = 0;
    const loop = () => { n++; const t = performance.now(); if (t - t0 >= 1000) { setFps(Math.round((n * 1000) / (t - t0))); n = 0; t0 = t; } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const s = game.s;
  const firms = game.firm.active();
  const f = firms.find((x) => x.id === fid) ?? firms[0];
  const done = (m: string) => { game.afterChange(); toast(`DEV：${m}`, 'neu'); };

  /** 日数を早送り（画面を固めないよう、少しずつ進める） */
  const advance = (daysN: number, noPause: boolean) => {
    if (busy) return;
    stop.current = false;
    const pp = game.pausePolicy;
    if (noPause) game.pausePolicy = null;
    const total = daysN * 8; let i = 0; const t0 = performance.now();
    setBusy(`0/${daysN}日`);
    const chunk = () => {
      const end = Math.min(total, i + 80);
      for (; i < end; i++) game.step();
      setBusy(`${Math.floor(i / 8)}/${daysN}日`);
      if (i < total && !stop.current) setTimeout(chunk, 0);
      else { game.pausePolicy = pp; setBusy(''); done(`${Math.floor(i / 8)}日進めました（${Math.round(performance.now() - t0)}ms）`); }
    };
    setTimeout(chunk, 0);
  };
  const setEcon = (st: CycleState, gdp: number, senti: number) => { s.economy.state = st; s.economy.stateDays = 0; s.economy.gdp = gdp; s.economy.sentiment = senti; done(`景気を「${st}」に`); };
  const shock = (pct: number) => { for (const c of s.companies) if (c.status !== 'delisted') c.pendingShock += Math.log(1 + pct); done(`全銘柄に ${pct > 0 ? '+' : ''}${Math.round(pct * 100)}% の衝撃（数ティックで反映）`); };
  const fire = () => { const t = game.wx.debugFire(tpl, game.day); done(t ? `出来事「${t}」を起こしました` : '起こせませんでした（対象の国・会社がない）'); };
  const firmState = (k: 'profit' | 'loss' | 'bankrupt') => {
    if (!f) return;
    if (k === 'profit') { f.fit = 1.8; f.quality = 90; f.brand = 80; f.morale = 85; }
    else if (k === 'loss') { f.fit = 0.35; f.cash = Math.min(f.cash, 300e4); }
    else { f.cash = 0; f.ap = Math.max(f.ap, 5e7); f.stress = 25; }
    done(`${f.name}：${k === 'profit' ? '黒字になりやすい状態' : k === 'loss' ? '赤字になりやすい状態' : '倒産の直前'}`);
  };
  const jackpot = (t: JpTier) => { const amt = debugAward(s, t); game.casinoSettle('slot:DEBUG', 0, amt, `デバッグ：${t}ジャックポット`, true); done(`${t} を獲得（${amt.toLocaleString()}円）`); };
  const report = () => ({
    at: new Date().toISOString(), version: __APP_VERSION__, day: game.day, tick: s.tick, cash: s.cash, total: game.totalAssets(),
    checks: res, errors: errLog.slice(0, 100), perf: { stepAvgMs: stepPerf.n ? stepPerf.sum / stepPerf.n : 0, stepMaxMs: stepPerf.max, fps, dom: document.getElementsByTagName('*').length, saveKB: Math.round(serialize(s).length / 1024) },
    sizes: stateSizes(s).slice(0, 20),
  });
  const peek = (() => { try { const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], s); return JSON.stringify(v, null, 1)?.slice(0, 4000) ?? 'undefined'; } catch (e) { return String(e); } })();

  if (!open) return <button class="dev-fab" onClick={() => setOpen(true)} aria-label="開発者用のデバッグパネルを開く">DEV{errLog.length ? <b>{errLog.length}</b> : null}</button>;
  return (
    <div class="dev-panel" role="dialog" aria-label="開発者用のデバッグパネル">
      <header><b>DEV（開発ビルドだけ）</b><span>{game.day}日目・現金 {Math.round(s.cash).toLocaleString()}円</span><button onClick={() => setOpen(false)} aria-label="閉じる">×</button></header>
      <nav>{(['time', 'econ', 'firm', 'casino', 'data', 'check'] as Tab[]).map((t) => <button class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ time: '時間・資金', econ: '経済・株価', firm: '会社', casino: 'カジノ', data: 'データ・性能', check: '自動検査' }[t]}</button>)}</nav>
      <div class="dev-body">
        {tab === 'time' && (<>
          <div class="row">{[1, 20, 240, 1200].map((d) => <button disabled={!!busy} onClick={() => advance(d, true)}>+{d === 1 ? '1日' : d === 20 ? '1か月' : d === 240 ? '1年' : '5年'}</button>)}{busy && <><span>{busy}</span><button onClick={() => { stop.current = true; }}>止める</button></>}</div>
          <p class="hint">早送り中は判断の画面で止めません（終わると元の設定に戻ります）。</p>
          <div class="row"><input value={cash} onInput={(e) => setCash((e.target as HTMLInputElement).value)} placeholder="現金（円）" inputMode="numeric" /><button onClick={() => { const v = Number(cash); if (Number.isFinite(v) && v >= 0) { s.cash = v; done('現金を変更（取引履歴には記録しません）'); } }}>現金を設定</button></div>
          <div class="row">{[1e6, 1e8, 1e10].map((v) => <button onClick={() => { s.cash += v; done(`現金 +${v.toLocaleString()}円`); }}>+{v >= 1e8 ? `${v / 1e8}億` : `${v / 1e4}万`}</button>)}</div>
        </>)}
        {tab === 'econ' && (<>
          <div class="row"><button onClick={() => setEcon('boom', 4.5, 0.8)}>好景気</button><button onClick={() => setEcon('recession', -2, -0.6)}>景気後退</button><button onClick={() => setEcon('crisis', -5, -1)}>金融危機</button><button onClick={() => setEcon('expansion', 2, 0.1)}>平常</button></div>
          <div class="row"><button onClick={() => shock(-0.2)}>株価暴落 −20%</button><button onClick={() => shock(-0.4)}>−40%</button><button onClick={() => shock(0.2)}>急騰 +20%</button></div>
          <div class="row"><select value={tpl} onChange={(e) => setTpl((e.target as HTMLSelectElement).value)}>{TEMPLATES.map((t) => <option value={t.id}>[{t.sev}] {t.title}</option>)}</select><button onClick={fire}>世界の出来事を起こす</button></div>
          <p class="hint">金利 {s.economy.rate.toFixed(2)}%・物価 {s.economy.inflation.toFixed(2)}%・成長 {s.economy.gdp.toFixed(2)}%・局面 {s.economy.state}</p>
        </>)}
        {tab === 'firm' && (firms.length ? (<>
          <div class="row"><select value={f?.id} onChange={(e) => setFid((e.target as HTMLSelectElement).value)}>{firms.map((x) => <option value={x.id}>{x.name}</option>)}</select></div>
          <div class="row"><button onClick={() => firmState('profit')}>黒字の状態</button><button onClick={() => firmState('loss')}>赤字の状態</button><button onClick={() => firmState('bankrupt')}>倒産の直前</button></div>
          {f && (['growth', 'standard', 'prime'] as const).map((seg) => { let c: ReturnType<typeof ipoCriteria> | null = null; try { c = ipoCriteria(game.firm, f, seg); } catch { /* 計算できない */ } return c && <details><summary>上場条件：{seg}（{c.items.filter((x) => x.ok).length}/{c.items.length}）</summary><ul>{c.items.map((x) => <li class={x.ok ? 'ok' : 'ng'}>{x.ok ? '○' : '×'} {x.label}：{x.value}（{x.need}）</li>)}</ul></details>; })}
        </>) : <p class="hint">会社がありません（会社経営の画面から設立してください）。</p>)}
        {tab === 'casino' && (<>
          <div class="row">{JP_TIERS.map((t) => <button onClick={() => jackpot(t.id)}>{t.name} を当てる</button>)}</div>
          <p class="hint">賞金はカジノの払い戻しとして取引履歴に記録します。当てた種類は初期金額に戻ります。</p>
        </>)}
        {tab === 'data' && (<>
          <p class="hint">FPS {fps}・step 平均 {stepPerf.n ? (stepPerf.sum / stepPerf.n).toFixed(2) : '—'}ms（最大 {stepPerf.max.toFixed(1)}ms）・DOM {document.getElementsByTagName('*').length}・{(performance as { memory?: { usedJSHeapSize: number } }).memory ? `ヒープ ${Math.round((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576)}MB・` : ''}セーブ {Math.round(serialize(s).length / 1024)}KB</p>
          <table><tbody>{stateSizes(s).slice(0, 12).map((x) => <tr><td>{x.k}</td><td>{x.kb}KB</td></tr>)}</tbody></table>
          <div class="row"><input value={path} onInput={(e) => setPath((e.target as HTMLInputElement).value)} placeholder="例：economy・jp.pool" /></div>
          <pre>{peek}</pre>
          <h4>エラーログ（{errLog.length}）</h4>
          <ul class="errs">{errLog.slice(0, 30).map((e) => <li><b>{e.t} {e.kind}</b> {e.msg}</li>)}</ul>
        </>)}
        {tab === 'check' && (<>
          <div class="row"><button onClick={() => { setRes(null); setTimeout(() => setRes(runChecks(game, 30)), 0); }}>自動検査を実行（複製で30日）</button><button onClick={() => download(`meridian-debug-${Date.now()}.json`, report())}>結果を出力（JSON）</button></div>
          {res && <ul class="checks">{res.map((r) => <li class={r.ok ? 'ok' : 'ng'}>{r.ok ? '○' : '×'} {r.name}<span>{r.detail}（{r.ms}ms）</span></li>)}</ul>}
          <p class="hint">検査はセーブを複製した別のゲームで行うため、いまのゲームは変わりません。</p>
        </>)}
      </div>
    </div>
  );
}
