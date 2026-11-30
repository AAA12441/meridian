// 競馬：レース観戦（保存済みの通過データを再生。表示順位は確定着順と必ず一致）
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { game, hrefOf, settings } from '../../store';
import { Empty, Toggle } from '../../components/common';
import { cls, yen } from '../../format';
import { COURSES, isBig } from '../../../engine/racing/data';
import { commentary, decodeReplay, posAt, standings, type CallLine } from '../../../engine/racing/replay';
import { timeLabel, type Race } from '../../../engine/racing';
import { RaceRenderer, H, W, type Runner } from './render';
import { raceAudio, setVoice, speak, stopVoice, voiceEnabled } from './audio';
import { voice as speechVoice } from '../../../audio/voice';
import { Frame, Grade, Section, dayShort, postClock, raceHref, raceTitle, rs, surfDist, untilLabel, wxLabel } from './parts';

function pickRace(): Race | undefined {
  const R = rs();
  const T = game.s.tick;
  const recent = R.st.races.filter((r) => r.st === 3 && r.rp && T - (r.day * 8 + r.post) <= 2).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post))[0];
  return recent ?? R.nextRace() ?? R.st.races.filter((r) => r.st === 3 && r.rp).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post))[0];
}

export function WatchPage({ id }: { id?: number }) {
  const R = rs();
  const [auto] = useState(() => pickRace()?.id);
  const rid = id ?? auto;
  const r = rid !== undefined ? R.race(rid) : undefined;
  if (!r) return <Empty>観戦できるレースがありません。<br /><a class="btn" href={hrefOf('/racing')}>開催一覧へ</a></Empty>;
  if (r.st !== 3) return <PreRace r={r} />;
  if (!r.rp) return <Empty>このレースの観戦データは保存期間（直近30レース）を過ぎたため再生できません。<br /><a class="btn" href={hrefOf(`/racing/result/${r.id}`)}>結果を見る</a></Empty>;
  return <Player key={r.id} r={r} />;
}

function PreRace({ r }: { r: Race }) {
  const R = rs();
  const odds = r.e ? R.winOdds(r) : [], pop = r.e ? R.popularity(r) : [];
  const others = R.st.races.filter((x) => x.st === 3 && x.rp).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post)).slice(0, 6);
  return (
    <div class="grid g-12">
      <div class="span-8 stack">
        <div class="rc-wait">
          <div class="rc-kicker">{dayShort(r.day)} {postClock(r.post)}発走</div>
          <h1><Grade c={r.cls} /> {raceTitle(r)} {r.nm}</h1>
          <div class="sub">{COURSES[r.c].name}・{surfDist(r)}・{wxLabel(r)}</div>
          <div class="cd mono">{untilLabel(r)}</div>
          <p class="small sub">発走時刻になるとレースが行われ、この画面で自動的に再生が始まります（結果は発走の瞬間に1度だけ決まり、保存されます）。</p>
          <div class="row" style={{ gap: 8, justifyContent: 'center' }}>
            <a class="btn gold" href={raceHref(r.id)}>出馬表・馬券</a>
          </div>
        </div>
        {r.e && (
          <div class="panel"><div class="rc-gate-list">
            {r.e.map((x, i) => <div class={cls('it', x.sc && 'scr')}><Frame f={x.f} no={x.no} size="sm" /><span class="n">{x.n}</span><span class="mono o">{x.sc ? '取消' : odds[i].toFixed(1)}</span><span class="sub tiny">{x.sc ? '' : `${pop[i]}人`}</span></div>)}
          </div></div>
        )}
      </div>
      <div class="span-4">
        <Section title="リプレイ（直近のレース）">
          <ul class="rc-recent">{others.map((x) => <li><a href={hrefOf(`/racing/watch/${x.id}`)} class="t"><Grade c={x.cls} small /> {raceTitle(x)} {x.nm}</a><span class="w">{x.e![x.res!.ord[0]].n}</span></li>)}</ul>
        </Section>
      </div>
    </div>
  );
}

const fmtT = (t: number) => { const v = Math.max(0, t); const m = Math.floor(v / 60); const s = (v - m * 60).toFixed(1).padStart(4, '0'); return `${m}:${s}`; };

function Player({ r }: { r: Race }) {
  const R = rs();
  const cv = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const rp = useMemo(() => decodeReplay(r.rp!, r.ds), [r.id]);
  const res = r.res!;
  const e = r.e!;
  const runners: Runner[] = useMemo(() => e.map((x, i) => ({ x, i })).filter(({ i }) => rp.cp[i].length).map(({ x, i }) => {
    const h = R.horse(x.h);
    return { i, no: x.no, f: x.f, silk: h?.silk ?? [((x.h * 47) % 360), x.h % 5, ((x.h * 89) % 360)], coat: h?.coat ?? 0 };
  }), [r.id]);
  const lines = useMemo(() => commentary(rp, e, res, r.c, r.s, r.fp ?? []), [r.id]);
  const tFirst = res.t[res.ord[0]] / 1000;
  const tEnd = Math.max(...runners.map((x) => rp.cp[x.i][rp.cp[x.i].length - 1])) + 1.5;
  const skip0 = settings.value.skipAnimations;
  const S = useRef({ t: skip0 ? tEnd : -1.2, intro: skip0 ? 0 : 3.2, playing: !skip0, speed: 3, lineI: 0, goal: false, done: skip0, gate: false, last: 0, prevT: undefined as number | undefined, prevLead: undefined as number | undefined, lastV: undefined as number | undefined });
  const [, setFrame] = useState(0);
  const [log, setLog] = useState<CallLine[]>(skip0 ? [...lines].reverse() : []);
  const [speed, setSpeed] = useState(3);
  const [playing, setPlaying] = useState(!skip0);
  const [voice, setVoiceS] = useState(voiceEnabled());
  const renderer = useRef<RaceRenderer | null>(null);

  useEffect(() => {
    const c = cv.current!;
    c.width = W; c.height = H;
    if (mini.current) { mini.current.width = 180; mini.current.height = 100; }
    const rr = new RaceRenderer(c, mini.current, rp, runners, res.rk, COURSES[r.c], r.s, r.wx);
    renderer.current = rr;
    const st = S.current;
    rr.update(st.t, 0, true);
    if (!skip0) raceAudio.fanfare(isBig(r.cls));
    let raf = 0;
    let lastHud = 0;
    const loop = (now: number) => {
      const dt = st.last ? Math.min(0.1, (now - st.last) / 1000) : 0;
      st.last = now;
      const reduce = settings.value.reduceMotion;
      let photo = 0;
      if (st.playing) {
        if (st.intro > 0) st.intro -= dt;
        else {
          let rate = st.speed;
          if (res.photo && st.t > tFirst - 0.15 && st.t < tFirst + 0.35) { rate *= 0.18; photo = 1; }
          const prev = st.t;
          st.t = Math.min(tEnd, st.t + dt * rate);
          if (prev < 0 && st.t >= 0 && !st.gate) { st.gate = true; raceAudio.gate(); }
          // 蹄の音・歓声：先頭の速さ・残り距離・頭数から連続的に決める（再生速度・スロー再生にも追従）
          if (st.t > 0) {
            const lead = rr.leaderPos(Math.min(st.t, tFirst));
            const rem = r.ds - lead;
            const dT = st.t - (st.prevT ?? st.t);
            const v = dT > 0.001 && st.t < tFirst ? (lead - (st.prevLead ?? lead)) / dT : (st.lastV ?? 16);
            st.prevT = st.t; st.prevLead = lead; st.lastV = v;
            const sp = Math.max(0, Math.min(1, (v - 12) / 6));
            const field = Math.min(1, 0.45 + runners.length / 26);
            const near = rem < 600 ? 1 : st.t < 4 ? 0.9 : 0.7;
            const after = st.t > tFirst ? Math.max(0, 1 - (st.t - tFirst) / 2.2) : 1;
            raceAudio.hooves(field * near * after, sp * Math.min(1, rate / st.speed));
            const cheer = st.t > tFirst ? Math.max(0.3, 1 - (st.t - tFirst) / 5) : rem < 600 ? 0.18 + 0.82 * ((600 - rem) / 600) : 0.18;
            raceAudio.crowd(cheer);
          }
          if (!st.goal && st.t >= tFirst) { st.goal = true; raceAudio.goal(); }
          // 実況
          while (st.lineI < lines.length && lines[st.lineI].t <= st.t) {
            const l = lines[st.lineI++];
            setLog((old) => [l, ...old]);
            speak(l.text);
          }
          if (st.t >= tEnd && !st.done) { st.done = true; st.playing = false; setPlaying(false); raceAudio.confirm(); }
        }
      }
      if (!st.playing || st.intro > 0) raceAudio.hooves(0, 0);
      if (res.photo && st.t > tFirst - 0.15 && st.t < tFirst + 0.35) photo = 1;
      rr.update(Math.max(0, st.t), dt, reduce);
      rr.draw(st.intro > 0 ? -1 : st.t, { photo: reduce ? 0 : photo });
      if (now - lastHud > 90) { lastHud = now; setFrame((f) => f + 1); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); stopVoice(); raceAudio.quiet(); };
  }, [r.id]);

  const st = S.current;
  const t = st.intro > 0 ? 0 : st.t;
  const order = standings(rp, Math.max(0, t), res.rk);
  const lead = order[0] !== undefined ? posAt(rp.cp[order[0]], Math.max(0, t), r.ds) : 0;
  const remain = Math.max(0, Math.ceil((r.ds - lead) / 10) * 10);
  const finished = order.filter((i) => t >= rp.cp[i][rp.cp[i].length - 1]);
  const photoNow = !!res.photo && t > tFirst - 0.15 && t < tFirst + 0.35;
  const ended = st.done || t >= tEnd;
  const togglePlay = () => { if (ended) return restart(); st.playing = !st.playing; st.last = 0; setPlaying(st.playing); };
  const restart = () => { stopVoice(); Object.assign(st, { t: -1.2, intro: 0.6, playing: true, lineI: 0, goal: false, done: false, gate: false, last: 0 }); setLog([]); setPlaying(true); };
  const skip = () => { stopVoice(); st.t = tEnd; st.intro = 0; st.lineI = lines.length; st.goal = true; st.done = true; st.playing = false; setLog([...lines].reverse()); setPlaying(false); };
  const setSp = (v: number) => { st.speed = v; setSpeed(v); };
  const mine = R.st.tickets.filter((x) => !x.w5 && x.r === r.id);
  return (
    <div class="grid g-12">
      <div class="span-8 stack">
        <div class="rc-screen">
          <canvas ref={cv} class="rc-canvas" aria-label={`${r.nm}のレース映像`} role="img" />
          <div class="rc-hud-top">
            <span class="nm"><Grade c={r.cls} small /> {raceTitle(r)} {r.nm}</span>
            <span class="tm mono">{fmtT(t)}</span>
            <span class="rm">{st.intro > 0 ? 'ファンファーレ' : t <= 0 ? 'ゲートイン' : remain > 0 ? `残り ${remain}m` : 'ゴール'}</span>
          </div>
          <canvas ref={mini} class="rc-mini" aria-hidden="true" />
          {photoNow && <div class="rc-photo">写真判定</div>}
          {ended && (
            <div class="rc-board">
              <div class="h">{res.dh ? '確定（同着あり）' : '確定'}</div>
              {res.ord.slice(0, 5).map((i) => <div class="l"><span class="rk">{res.rk[i]}</span><Frame f={e[i].f} no={e[i].no} size="sm" /><span class="n">{e[i].n}</span><span class="mg">{res.rk[i] === 1 ? timeLabel(res.t[i]) : res.mg[i]}</span></div>)}
            </div>
          )}
          <div class="rc-order" aria-label="現在の順位">
            {order.map((i, k) => <span class={cls('c', finished.includes(i) && 'fin')} style={{ background: `var(--rc-f${e[i].f})`, color: e[i].f === 1 ? '#111' : undefined }} title={`${k + 1}位 ${e[i].no}番 ${e[i].n}`}>{e[i].no}</span>)}
          </div>
        </div>
        <div class="rc-controls">
          <button class="btn" onClick={togglePlay}>{ended ? 'もう一度' : playing ? '一時停止' : '再生'}</button>
          <div class="seg" aria-label="再生速度">{[1, 3, 6].map((v) => <button class={cls(speed === v && 'on')} onClick={() => setSp(v)}>×{v}</button>)}</div>
          <button class="btn" onClick={skip} disabled={ended}>結果までスキップ</button>
          <label class="rc-check"><Toggle checked={voice} onChange={(v) => { setVoice(v); setVoiceS(v); }} label="音声実況" />音声実況</label>
          {voice && !speechVoice.available && <span class="tiny sub">この端末は音声読み上げに対応していないため、実況は文字で表示します</span>}
          {voice && speechVoice.available && !speechVoice.hasJapanese && <span class="tiny sub">日本語の読み上げ音声が見つからないため、実況は文字で表示します</span>}
          <a class="link" href={hrefOf(`/racing/result/${r.id}`)}>結果・払戻</a>
        </div>
        <p class="tiny sub">映像は発走時に確定した保存データ（100mごとの通過時刻とコース取り）を補間して再生しています。表示される順位は確定着順と一致します。{settings.value.reduceMotion ? '（モーション軽減：カメラの追従を簡略化）' : ''}</p>
      </div>
      <div class="span-4 stack">
        <Section title="実況">
          <ol class="rc-call">
            {log.map((l) => <li class={l.kind}><span class="t mono">{fmtT(l.t)}</span>{l.text}</li>)}
            {!log.length && <li class="sub">まもなくスタートです。</li>}
          </ol>
        </Section>
        <Section title="着順（ゴール順）">
          <ol class="rc-fin">
            {finished.map((i) => <li><span class="rk">{res.rk[i]}</span><Frame f={e[i].f} no={e[i].no} size="sm" /> <span class="n">{e[i].n}</span><span class="mono sub">{res.rk[i] === 1 ? timeLabel(res.t[i]) : res.mg[i]}</span></li>)}
            {!finished.length && <li class="sub">—</li>}
          </ol>
        </Section>
        {ended && mine.length > 0 && (
          <Section title="あなたの馬券">
            {mine.map((x) => <div class="rc-tk-mini"><span class="grow small">{x.lbl}</span><span class={cls('mono small', x.ret > x.tot ? 'up' : '')}>{yen(x.tot)} → {yen(x.ret)}</span></div>)}
          </Section>
        )}
      </div>
    </div>
  );
}
