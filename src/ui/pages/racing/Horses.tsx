// 競馬：競走馬データ（一覧・詳細）と騎手
import { useState } from 'preact/hooks';
import { game, hrefOf, navigate } from '../../store';
import { Empty, isMobile } from '../../components/common';
import { cls, yen } from '../../format';
import { horsePortrait } from '../../casinoArt';
import { CLASS_INFO, COATS, COURSES, GOING_NAME, GROWTH_NAME, SEX_NAME, STAT_NAME, STYLE_NAME, SURF_NAME } from '../../../engine/racing/data';
import { classLevel, distApt, grade, overall, statsOf } from '../../../engine/racing/horses';
import { l3Label, timeLabel, type Horse } from '../../../engine/racing';
import { Frame, Grade, Radar, Section, Silk, condText, dayShort, raceHref, rs } from './parts';

const CL_NAME = ['未勝利', '1勝クラス', '2勝クラス', '3勝クラス', 'オープン'];

export function HorsePage({ id }: { id: number }) {
  const R = rs();
  const h = R.horse(id);
  if (!h) {
    const ret = R.st.retired.find((x) => x.id === id);
    return <Empty>{ret ? `${ret.name}は${ret.age}歳で引退しました（通算${ret.n[0]}戦${ret.n[1]}勝・獲得${yen(ret.earn)}）。` : 'この競走馬のデータは見つかりません（引退・海外帰国など）。'}<br /><a class="btn" href={hrefOf('/racing/horses')}>競走馬一覧へ</a></Empty>;
  }
  const st = statsOf(h, game.day);
  const c = condText(h.cond);
  const j = R.jockey(h.jk);
  const next = h.next !== undefined ? R.race(h.next) : undefined;
  const ne = next?.e?.find((x) => x.h === h.id);
  return (
    <div class="stack">
      <header class="rc-horse-head">
        {horsePortrait(h.coat) && <img class="rc-portrait" src={horsePortrait(h.coat)} alt="" />}
        <Silk silk={h.silk} f={ne?.f ?? 1} size={54} />
        <div class="grow">
          <div class="rc-kicker">{h.foreign ? `海外招待馬（${h.foreign}）` : R.stableName(h.st)}</div>
          <h1>{h.name}</h1>
          <div class="rc-rh-meta">
            <span>{SEX_NAME[h.sex]}{h.age}歳・{COATS[h.coat].name}</span>
            <span>{h.foreign ? 'オープン' : CL_NAME[classLevel(h)]}</span>
            <span>主戦 {j?.name ?? '—'}</span>
            <span>{h.n[0]}戦{h.n[1]}勝 [{h.n[1]}-{h.n[2]}-{h.n[3]}-{h.n[0] - h.n[1] - h.n[2] - h.n[3]}]</span>
            <span>獲得賞金 {yen(h.earn)}</span>
            {h.gw > 0 && <span class="gold">重賞{h.gw}勝{h.g1 ? `（G1 ${h.g1}勝）` : ''}</span>}
          </div>
        </div>
        {next && ne && (
          <a class="rc-next-entry" href={raceHref(next.id)}>
            <span class="l">次走（出馬表確定）</span>
            <b>{dayShort(next.day)} {COURSES[next.c].short}{next.no}R {next.nm}</b>
            <span><Frame f={ne.f} no={ne.no} size="sm" /> {SURF_NAME[next.s]}{next.ds}m</span>
          </a>
        )}
      </header>
      <div class="grid g-12">
        <div class="span-4 stack">
          <Section title="能力（推定）">
            <div class="row" style={{ justifyContent: 'center' }}><Radar v={st} size={200} compare={h.pot} /></div>
            <p class="tiny sub" style={{ textAlign: 'center' }}>塗り：現在の能力　線：素質（成長・衰えの目安）</p>
            <div class="rc-stats">
              {st.map((v, i) => (
                <div class="rc-stat"><span class="l">{STAT_NAME[i]}</span><span class="bar"><i style={{ width: `${v}%` }} /></span><span class={`g ${grade(v)}`}>{grade(v)}</span><span class="mono v">{v}</span></div>
              ))}
            </div>
            <dl class="rc-dl" style={{ marginTop: 10 }}>
              <dt>総合</dt><dd class="mono">{overall(st)}</dd>
              <dt>成長型</dt><dd>{GROWTH_NAME[h.gr]}</dd>
              <dt>脚質</dt><dd>{STYLE_NAME[h.style]}</dd>
              <dt>調子</dt><dd class={cls('rc-cond', c.k)}>{c.a} {c.t}</dd>
              <dt>疲労</dt><dd><span class="rc-fat"><i style={{ width: `${h.fat}%` }} /></span> {Math.round(h.fat)}</dd>
              <dt>馬体重</dt><dd class="mono">{h.bw}kg</dd>
            </dl>
          </Section>
        </div>
        <div class="span-8 stack">
          <Section title="適性">
            <div class="rc-apt">
              <div class="rc-apt-row"><span class="l">芝</span><span class="bar"><i style={{ width: `${h.turf}%` }} /></span><span class={`g ${grade(h.turf)}`}>{grade(h.turf)}</span></div>
              <div class="rc-apt-row"><span class="l">ダート</span><span class="bar"><i style={{ width: `${h.dirt}%` }} /></span><span class={`g ${grade(h.dirt)}`}>{grade(h.dirt)}</span></div>
              <div class="rc-apt-row"><span class="l">道悪</span><span class="bar"><i style={{ width: `${h.heavy}%` }} /></span><span class={`g ${grade(h.heavy)}`}>{grade(h.heavy)}</span></div>
              <div class="rc-apt-row dist">
                <span class="l">距離</span>
                <span class="rc-dist">
                  {[1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000, 3200, 3400].map((d) => { const a = distApt(h, d); return <i style={{ opacity: 0.15 + (a / 100) * 0.85 }} class={cls(a >= 80 && 'best')} title={`${d}m：${grade(a)}`} />; })}
                </span>
                <span class="mono small">{h.dBest}m前後（{Math.max(1000, h.dBest - h.dW)}〜{h.dBest + h.dW}m）</span>
              </div>
              <div class="rc-apt-row"><span class="l">競馬場</span><span class="rc-trk">{COURSES.map((c2, i) => <span class={cls('t', h.trk[i] > 0 ? 'good' : h.trk[i] < 0 ? 'bad' : '')}>{c2.short}{h.trk[i] > 0 ? '◎' : h.trk[i] < 0 ? '△' : '○'}</span>)}</span></div>
            </div>
            <p class="tiny sub" style={{ marginTop: 6 }}>競馬場の相性は過去の走りぶりからの推定です。</p>
          </Section>
          <Section title={`近走成績（直近${h.rec.length}走）`}>
            {h.rec.length ? (
              <div class="table-wrap">
                <table class="t rc-runs-t">
                  <thead><tr><th>日付</th><th>レース</th><th>条件</th><th class="num">頭数</th><th class="num">馬番</th><th class="num">人気</th><th class="num">着順</th><th>騎手</th><th class="num">斤量</th><th class="num">タイム</th><th>着差</th><th>通過</th><th class="num">上り</th><th class="num">体重</th></tr></thead>
                  <tbody>
                    {h.rec.map((x) => (
                      <tr class={cls(x.r >= 0 && R.race(x.r) && 'click')} onClick={() => x.r >= 0 && R.race(x.r) && navigate(`/racing/result/${x.r}`)}>
                        <td class="mono">{dayShort(x.d)}</td>
                        <td>{COURSES[x.c].short} <Grade c={x.cl} small /> {x.nm}</td>
                        <td>{SURF_NAME[x.s]}{x.ds} {GOING_NAME[x.g]}</td>
                        <td class="num">{x.f}</td><td class="num">{x.no}</td><td class="num">{x.p || '—'}</td>
                        <td class={cls('num', x.o === 1 && 'rc-o1', x.o > 1 && x.o <= 3 && 'rc-o3')}>{x.o || '取消'}</td>
                        <td>{R.jockey(x.j)?.name.split(' ')[0]}</td><td class="num">{x.w}</td>
                        <td class="num">{timeLabel(x.t)}</td><td>{x.o === 1 ? (x.m ? `(${x.m.replace('-', '')})` : '') : x.m}</td>
                        <td class="mono">{x.ps}</td><td class="num">{l3Label(x.l3)}</td><td class="num">{x.bw}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p class="sub">まだレースに出走していません（デビュー前）。</p>}
          </Section>
        </div>
      </div>
    </div>
  );
}

type Sort = 'earn' | 'ovr' | 'age' | 'wins';
export function HorsesPage() {
  const R = rs();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('earn');
  const [cl, setCl] = useState(-1);
  const [tab, setTab] = useState<'h' | 'j'>('h');
  const [lim, setLim] = useState(60);
  const day = game.day;
  let list = R.st.horses.filter((h) => !h.foreign || h.next !== undefined);
  if (q) list = list.filter((h) => h.name.includes(q));
  if (cl >= 0) list = list.filter((h) => (cl === 5 ? h.n[0] === 0 : classLevel(h) === cl && h.n[0] > 0));
  const ov = new Map(list.map((h) => [h.id, overall(statsOf(h, day))]));
  const key = (h: Horse) => (sort === 'earn' ? h.earn : sort === 'ovr' ? ov.get(h.id)! : sort === 'age' ? -h.age : h.wins);
  list = [...list].sort((a, b) => key(b) - key(a));
  const mob = isMobile.value;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>競走馬データ</h1><p>現役{R.st.horses.filter((h) => !h.foreign).length}頭・騎手{R.st.jockeys.length}人。毎年度のはじめに2歳馬がデビューし、高齢馬は引退します。</p></div></div>
      <div class="tabs"><button class={cls(tab === 'h' && 'on')} onClick={() => setTab('h')}>競走馬</button><button class={cls(tab === 'j' && 'on')} onClick={() => setTab('j')}>騎手リーディング</button></div>
      {tab === 'j' ? (
        <div class="panel"><div class="table-wrap"><table class="t">
          <thead><tr><th>#</th><th>騎手</th><th class="num">今年の勝利</th><th class="num">勝利</th><th class="num">騎乗</th><th class="num">勝率</th><th class="num">複勝率</th><th class="num">技術</th><th class="num">人気</th></tr></thead>
          <tbody>{[...R.st.jockeys].sort((a, b) => b.yWins - a.yWins || b.wins - a.wins).map((j, i) => (
            <tr><td>{i + 1}</td><td>{j.name}</td><td class="num">{j.yWins}</td><td class="num">{j.wins}</td><td class="num">{j.rides}</td><td class="num">{j.rides ? ((j.wins / j.rides) * 100).toFixed(1) : '—'}%</td><td class="num">{j.rides ? ((j.top3 / j.rides) * 100).toFixed(1) : '—'}%</td><td class="num">{j.skill}</td><td class="num">{j.pop}</td></tr>
          ))}</tbody>
        </table></div></div>
      ) : (
        <>
          <div class="row wrap" style={{ gap: 8 }}>
            <input class="input" placeholder="馬名で検索" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} style={{ maxWidth: 220 }} aria-label="馬名で検索" />
            <div class="seg">{(['earn', 'ovr', 'wins', 'age'] as Sort[]).map((s) => <button class={cls(sort === s && 'on')} onClick={() => setSort(s)}>{{ earn: '賞金順', ovr: '能力順', wins: '勝利数', age: '若い順' }[s]}</button>)}</div>
            <select class="input" value={cl} onChange={(e) => setCl(Number((e.target as HTMLSelectElement).value))} aria-label="クラス" style={{ maxWidth: 160 }}>
              <option value={-1}>全クラス</option>{CL_NAME.map((n, i) => <option value={i}>{n}</option>)}<option value={5}>デビュー前</option>
            </select>
          </div>
          {mob ? (
            <div class="rc-hlist">
              {list.slice(0, lim).map((h) => (
                <a class="rc-hcard" href={hrefOf(`/racing/horse/${h.id}`)}>
                  <Silk silk={h.silk} f={1} size={32} />
                  <span class="grow"><b>{h.name}</b><span class="sub small"> {SEX_NAME[h.sex]}{h.age}・{STYLE_NAME[h.style]}・{h.dBest}m</span><br /><span class="small">{h.n[0]}戦{h.n[1]}勝・{yen(h.earn)}</span></span>
                  <span class="mono">{ov.get(h.id)}</span>
                </a>
              ))}
            </div>
          ) : (
            <div class="panel"><div class="table-wrap"><table class="t">
              <thead><tr><th></th><th>馬名</th><th>性齢</th><th>クラス</th><th>厩舎</th><th>脚質</th><th>得意距離</th><th>芝/ダ</th><th class="num">成績</th><th class="num">獲得賞金</th><th class="num">総合</th><th>調子</th></tr></thead>
              <tbody>{list.slice(0, lim).map((h) => {
                const c = condText(h.cond);
                return (
                  <tr class="click" onClick={() => navigate(`/racing/horse/${h.id}`)}>
                    <td><Silk silk={h.silk} f={1} size={22} /></td>
                    <td><b>{h.name}</b>{h.g1 > 0 && <span class="tag gold" style={{ marginLeft: 6 }}>G1×{h.g1}</span>}</td>
                    <td>{SEX_NAME[h.sex]}{h.age}</td><td>{h.foreign ? '海外' : h.n[0] ? CL_NAME[classLevel(h)] : 'デビュー前'}</td><td>{R.stableName(h.st)}</td>
                    <td>{STYLE_NAME[h.style]}</td><td class="mono">{h.dBest}m</td><td>{grade(h.turf)}/{grade(h.dirt)}</td>
                    <td class="num">{h.n[0]}戦{h.n[1]}勝</td><td class="num">{yen(h.earn)}</td><td class="num">{ov.get(h.id)}</td>
                    <td class={cls('rc-cond', c.k)}>{c.a}{c.t}</td>
                  </tr>
                );
              })}</tbody>
            </table></div></div>
          )}
          {list.length > lim && <button class="btn" onClick={() => setLim(lim + 60)}>さらに表示（残り{list.length - lim}頭）</button>}
        </>
      )}
    </div>
  );
}
void CLASS_INFO;
