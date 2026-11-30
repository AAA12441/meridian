// 競馬：レース結果・払戻
import { hrefOf, navigate } from '../../store';
import { Empty, isMobile } from '../../components/common';
import { cls, signedYen, yen } from '../../format';
import { BET_NAME, BET_TYPES, CLASS_INFO, COURSES, type BetType } from '../../../engine/racing/data';
import { l3Label, timeLabel, type Race } from '../../../engine/racing';
import { keyText } from './BetPanel';
import { Frame, Grade, Section, dayLong, dayShort, horseHref, raceTitle, rs, surfDist, wxLabel } from './parts';

export function ResultView({ r }: { r: Race }) {
  const R = rs();
  if (!r.res) return <Empty>まだ確定していません。</Empty>;
  const res = r.res;
  const e = r.e!;
  const fo = r.fo ?? [], fp = r.fp ?? [];
  const mine = R.st.tickets.filter((t) => !t.w5 && t.r === r.id);
  const myBought = mine.reduce((a, t) => a + t.tot, 0), myRet = mine.reduce((a, t) => a + t.ret, 0);
  const order = [...res.ord, ...e.map((_, i) => i).filter((i) => !res.rk[i])];
  const mob = isMobile.value;
  return (
    <div class="grid g-12">
      <div class="span-8 stack">
        <div class="panel rc-paper">
          <div class="rc-paper-head">
            <span class="t">レース結果</span>
            <span class="sub">{surfDist(r)}・{wxLabel(r)}・ペース {res.pace === 'H' ? 'ハイ' : res.pace === 'S' ? 'スロー' : 'ミドル'}（前半3F {l3Label(res.f3)}・後半3F {l3Label(res.b3)}）</span>
            {res.photo && <span class="note">写真判定</span>}{res.dh && <span class="note">同着あり</span>}
          </div>
          <div class="table-wrap">
            <table class="rc-res">
              <thead><tr><th>着</th><th>枠</th><th>馬番</th><th class="nm">馬名</th>{!mob && <th>性齢</th>}<th>騎手</th><th>タイム</th><th>着差</th>{!mob && <th>通過</th>}<th>上り</th><th>単勝</th><th>人気</th></tr></thead>
              <tbody>
                {order.map((i) => {
                  const x = e[i];
                  const rk = res.rk[i];
                  return (
                    <tr class={cls(rk === 1 && 'w', !rk && 'scr')}>
                      <td class="rk">{rk || (x.sc === 1 ? '取消' : '除外')}</td>
                      <td><Frame f={x.f} size="sm" /></td>
                      <td class="mono">{x.no}</td>
                      <td class="nm"><a href={horseHref(x.h)}>{x.n}</a></td>
                      {!mob && <td>{['牡', '牝', 'セ'][x.sx]}{x.a}</td>}
                      <td>{R.jockey(x.j)?.name.split(' ')[0]}</td>
                      <td class="mono">{rk ? timeLabel(res.t[i]) : ''}</td>
                      <td>{rk === 1 ? '' : res.mg[i]}</td>
                      {!mob && <td class="mono">{res.ps[i]}</td>}
                      <td class="mono">{rk ? l3Label(res.l3[i]) : ''}</td>
                      <td class="mono">{fo[i] ? fo[i].toFixed(1) : '—'}</td>
                      <td class="mono">{fp[i] || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p class="rc-paper-foot">単勝は確定オッズ。通過順はコーナーごとの順位。{res.refund?.length ? '' : ''}{e.some((x) => x.sc) ? '取消・除外の馬を含む馬券は返還されました。' : ''}</p>
        </div>
        <div class="row" style={{ gap: 8 }}>
          <a class="btn" href={hrefOf(`/racing/watch/${r.id}`)}>{r.rp ? 'レースを観戦（リプレイ）' : '観戦データ（保存期間外）'}</a>
        </div>
      </div>
      <div class="span-4 stack">
        <Section title="払戻金（100円あたり）">
          <table class="t rc-pay">
            <tbody>
              {BET_TYPES.filter((t) => t !== 'w5').map((t) => {
                const ps = res.pay.filter((p) => p.t === t);
                if (!ps.length) return <tr><th>{BET_NAME[t as BetType]}</th><td colSpan={3} class="sub small">発売なし</td></tr>;
                return ps.map((p, k) => (
                  <tr>
                    {k === 0 && <th rowSpan={ps.length}>{BET_NAME[t as BetType]}</th>}
                    <td class="mono">{keyText(t as BetType, p.k)}</td>
                    <td class="num">{yen(p.y)}</td>
                    <td class="num sub">{R.payPop(r, p)}人気</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
          <p class="tiny sub" style={{ marginTop: 6 }}>売上合計 {yen(Object.values(res.sales).reduce((a, b) => a + (b ?? 0), 0))}</p>
        </Section>
        <Section title="あなたの馬券">
          {mine.length ? (
            <div class="stack" style={{ gap: 6 }}>
              {mine.map((t) => (
                <div class={cls('rc-tk-mini', t.hit.length ? 'hit' : t.rf ? 'rf' : '')}>
                  <span class="grow small">{t.lbl}{t.hit.length ? <span class="tag gold">的中</span> : t.rf ? <span class="tag">返還</span> : null}</span>
                  <span class="mono small">{yen(t.tot)} → {yen(t.ret)}</span>
                </div>
              ))}
              <div class="rc-total"><span>このレースの損益</span><b class={cls('mono', myRet - myBought > 0 ? 'up' : myRet - myBought < 0 ? 'down' : '')}>{signedYen(myRet - myBought)}</b></div>
            </div>
          ) : <p class="sub small">このレースの馬券は購入していません。</p>}
        </Section>
      </div>
    </div>
  );
}

export function ResultsPage() {
  const R = rs();
  const done = R.st.races.filter((r) => r.st === 3 && r.res).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post));
  const days = [...new Set(done.map((r) => r.day))];
  const w5 = R.st.w5.filter((w) => w.st === 3 && w.res).sort((a, b) => b.day - a.day);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>レース結果</h1><p>直近3週間の全レースの着順・タイム・払戻金。重賞の勝ち馬は年度をまたいで記録します。</p></div></div>
      <div class="grid g-12">
        <div class="span-8 stack">
          {days.map((d) => (
            <Section title={<>{dayLong(d)}　<span class="sub small">{COURSES[done.find((r) => r.day === d)!.c].name}</span></>}>
              <div class="rc-race-list">
                {done.filter((r) => r.day === d).map((r) => {
                  const w = r.e![r.res!.ord[0]];
                  const win = r.res!.pay.find((p) => p.t === 'win');
                  const tri = r.res!.pay.find((p) => p.t === 'tri');
                  const my = R.st.tickets.filter((t) => !t.w5 && t.r === r.id);
                  const pl = my.reduce((a, t) => a + t.ret - t.tot, 0);
                  return (
                    <a class="rc-race-row done" href={hrefOf(`/racing/result/${r.id}`)}>
                      <span class="rc-rno">{r.no}<small>R</small></span>
                      <span class="rc-rname"><span class="nm">{r.nm}</span><span class="meta"><Grade c={r.cls} small /> {surfDist(r)}・{r.e!.length}頭</span></span>
                      <span class="rc-rstat">
                        <span class="win"><Frame f={w.f} no={w.no} size="sm" /> {w.n} <span class="mono sub">{timeLabel(r.res!.t[r.res!.ord[0]])}</span></span>
                        <span class="mono small">単{win ? yen(win.y) : '—'}　三連単{tri ? yen(tri.y) : '—'}</span>
                        {my.length > 0 && <span class={cls('mono small', pl > 0 ? 'up' : pl < 0 ? 'down' : '')}>自分 {signedYen(pl)}</span>}
                      </span>
                    </a>
                  );
                })}
              </div>
            </Section>
          ))}
          {!days.length && <Empty>まだ確定したレースはありません。土日に開催されます。</Empty>}
        </div>
        <div class="span-4 stack">
          {w5.length > 0 && (
            <Section title="WIN5の結果">
              <ul class="rc-recent">{w5.map((w) => <li><span class="t">{dayShort(w.day)}　{w.res!.k[0]?.replace(/-/g, '/')}</span><span class="p mono">{w.res!.y ? yen(w.res!.y) : '—'}</span></li>)}</ul>
            </Section>
          )}
          <Section title="重賞の勝ち馬">
            <ul class="rc-recent">
              {R.st.hist.slice(0, 40).map((h) => (
                <li class="click" onClick={() => navigate(`/racing/horse/${h.h}`)}>
                  <span class="t"><Grade c={h.cls} small /> {h.nm}</span>
                  <span class="w">{h.hn} <span class="sub small">{R.jockey(h.j)?.name.split(' ')[0]}</span></span>
                  <span class="p mono sub">{dayShort(h.d)}</span>
                </li>
              ))}
              {!R.st.hist.length && <li class="sub">まだ記録はありません。</li>}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
void CLASS_INFO; void raceTitle;
