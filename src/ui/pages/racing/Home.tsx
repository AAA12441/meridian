// 競馬：開催一覧（今日・今週のレース、G1予定、次の発走）
import { game, hrefOf, navigate } from '../../store';
import { cls, signedYen, yen } from '../../format';
import { art } from '../../casinoArt';
import { BIG_RACES, CLASS_INFO, COURSES, SURF_NAME, isBig } from '../../../engine/racing/data';
import { bigDayOf, isRaceDay, timeLabel, venueOf, type Race } from '../../../engine/racing';
import { Frame, Grade, Section, dayLong, dayShort, postClock, raceHref, raceTitle, rs, statusOf, surfDist, untilLabel, wxLabel } from './parts';

function RaceRow({ r }: { r: Race }) {
  const s = statusOf(r);
  const R = rs();
  const pop = r.e && r.st >= 1 ? R.popularity(r) : [];
  const odds = r.e && r.st >= 1 ? R.winOdds(r) : [];
  const fav = pop.indexOf(1);
  const win = r.res ? r.e![r.res.ord[0]] : null;
  return (
    <a class={cls('rc-race-row', s.k)} href={raceHref(r.id)}>
      <span class="rc-rno">{r.no}<small>R</small></span>
      <span class="rc-post mono">{postClock(r.post)}</span>
      <span class="rc-rname">
        <span class="nm">{r.nm}</span>
        <span class="meta"><Grade c={r.cls} small /> {surfDist(r)}・{r.e ? `${r.e.length}頭` : '—'}</span>
      </span>
      <span class="rc-rstat">
        {win ? (
          <span class="win"><Frame f={win.f} no={win.no} size="sm" /> {win.n}</span>
        ) : fav >= 0 ? (
          <span class="fav">1人気 <Frame f={r.e![fav].f} no={r.e![fav].no} size="sm" /> <b class="mono">{odds[fav].toFixed(1)}</b></span>
        ) : null}
        <span class={cls('rc-st', s.k)}>{s.k === 'open' ? untilLabel(r) : s.t}</span>
      </span>
    </a>
  );
}

export function RacingHome() {
  const R = rs();
  const st = R.st;
  const day = game.day;
  const next = R.nextRace();
  // 今日（開催日でなければ次の開催日）
  let showDay = day;
  while (!isRaceDay(showDay) && showDay < day + 7) showDay++;
  const today = R.racesOn(showDay);
  const week: number[] = [];
  for (let d = day; d <= day + 8; d++) if (isRaceDay(d) && d !== showDay) week.push(d);
  // G1予定（今年と来年）
  const y = Math.floor(day / 240);
  const bigs = [y, y + 1].flatMap((yy) => BIG_RACES.map((b) => ({ b, d: bigDayOf(yy, b.off) }))).filter((x) => x.d >= day).slice(0, 6);
  const recent = st.races.filter((r) => r.st === 3 && r.res).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post)).slice(0, 6);
  const s = R.stats();
  const w5 = st.w5.find((w) => w.st === 1);
  return (
    <div class="stack">
      <header class="rc-hero" style={art('rc_stand') ? { backgroundImage: `linear-gradient(90deg, rgba(6,24,16,.92) 0%, rgba(6,24,16,.7) 55%, rgba(6,24,16,.35)), url(${art('rc_stand')})` } : undefined}>
        <div class="rc-hero-l">
          <div class="rc-kicker">MERIDIAN RACING</div>
          <h1>競馬 開催一覧</h1>
          <p>{dayLong(day)}　架空の競走馬による本格レースシミュレーション。予想は不確実で、結果は発走時に決まります。</p>
        </div>
        {next && (
          <div class="rc-next">
            <div class="lbl">次の発走</div>
            <div class="ttl"><Grade c={next.cls} /> {raceTitle(next)} {next.nm}</div>
            <div class="sub">{dayShort(next.day)} {postClock(next.post)}発走・{surfDist(next)}・{wxLabel(next)}</div>
            <div class="cd mono">{untilLabel(next)}</div>
            <div class="row" style={{ gap: 8, marginTop: 8 }}>
              <a class="btn gold" href={raceHref(next.id)}>出馬表・馬券</a>
              <a class="btn" href={hrefOf(`/racing/watch/${next.id}`)}>観戦する</a>
            </div>
          </div>
        )}
      </header>

      <div class="grid g-12">
        <div class="span-8 stack">
          <Section title={<>{showDay === day ? '本日のレース' : '次の開催'}　<span class="sub small">{dayLong(showDay)}・{COURSES[today[0]?.c ?? venueOf(showDay)].name}</span></>}>
            {today.length ? <div class="rc-race-list">{today.map((r) => <RaceRow r={r} />)}</div> : <p class="sub">番組を準備中です。</p>}
          </Section>
          {week.map((d) => {
            const list = R.racesOn(d);
            if (!list.length) return null;
            return (
              <Section title={<>{dayLong(d)}　<span class="sub small">{COURSES[list[0].c].name}</span></>}>
                <div class="rc-race-list">{list.map((r) => <RaceRow r={r} />)}</div>
              </Section>
            );
          })}
        </div>
        <div class="span-4 stack">
          <Section title="G1・大レースの予定">
            <ul class="rc-g1-list">
              {bigs.map(({ b, d }) => {
                const r = st.races.find((x) => x.day === d && isBig(x.cls));
                return (
                  <li class={cls(r && 'click')} onClick={() => r && navigate(`/racing/race/${r.id}`)}>
                    <span class="d mono">{dayShort(d)}</span>
                    <span class="n"><Grade c={b.cls} small /> {b.name}</span>
                    <span class="m">{COURSES[b.track].short}・{SURF_NAME[b.surf]}{b.dist}m</span>
                  </li>
                );
              })}
            </ul>
          </Section>
          {w5 && (
            <Section title="WIN5 発売中" right={<a class="link" href={hrefOf('/racing/win5')}>購入へ</a>}>
              <p class="small">{dayLong(w5.day)}の指定5レースの勝ち馬をすべて当てる馬券です。控除率30%、払戻上限6億円。</p>
            </Section>
          )}
          <Section title="あなたの競馬収支" right={<a class="link" href={hrefOf('/racing/tickets')}>馬券履歴</a>}>
            <dl class="rc-dl">
              <dt>購入総額</dt><dd class="mono">{yen(s.bought)}</dd>
              <dt>払戻総額</dt><dd class="mono">{yen(s.paid)}</dd>
              <dt>純損益</dt><dd class={cls('mono', s.net > 0 ? 'up' : s.net < 0 ? 'down' : '')}>{signedYen(s.net)}</dd>
              <dt>的中率</dt><dd class="mono">{s.settled ? `${(s.hitRate * 100).toFixed(1)}%（${s.hits}/${s.settled}）` : '—'}</dd>
            </dl>
            <p class="tiny mute" style={{ marginTop: 8 }}>馬券は娯楽です。控除率（20〜30%）があるため、長く続けるほど平均的には損失になります。</p>
          </Section>
          <Section title="最近の結果" right={<a class="link" href={hrefOf('/racing/results')}>すべて</a>}>
            <ul class="rc-recent">
              {recent.map((r) => {
                const w = r.e![r.res!.ord[0]];
                const win = r.res!.pay.find((p) => p.t === 'win');
                return (
                  <li onClick={() => navigate(`/racing/result/${r.id}`)} class="click">
                    <span class="t"><Grade c={r.cls} small /> {raceTitle(r)} {r.nm}</span>
                    <span class="w"><Frame f={w.f} no={w.no} size="sm" /> {w.n} <span class="mono sub">{timeLabel(r.res!.t[r.res!.ord[0]])}</span></span>
                    <span class="p mono">単{win ? yen(win.y) : '—'}</span>
                  </li>
                );
              })}
              {!recent.length && <li class="sub">まだ確定したレースはありません。</li>}
            </ul>
          </Section>
          <Section title="クラスと賞金">
            <table class="t rc-mini-t"><tbody>
              {(['g1', 'g2', 'g3', 'open', 'c3', 'c1', 'maiden'] as const).map((c) => <tr><td><Grade c={c} small /> {CLASS_INFO[c].name}</td><td class="num">{yen(CLASS_INFO[c].prize)}</td></tr>)}
            </tbody></table>
          </Section>
        </div>
      </div>
    </div>
  );
}
