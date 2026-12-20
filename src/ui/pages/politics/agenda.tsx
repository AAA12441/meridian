// 公約比較・公約追跡・指導部・世界政治カレンダー（v41）。すべてゲーム内のシミュレーション（現実の予測ではない）
import { useState } from 'preact/hooks';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, useKept } from '../../components/common';
import { ctyFlag, ctyName, partyColor } from '../../../engine/politics/view';
import {
  FUND_NAME, ISSUE_NAME, M_STAGE, calendarOf, compareOf, electionKeys, householdOf, instNote, leaderOf, measureName, otherMeasures, trackOf, votersOf, type CalItem,
} from '../../../engine/politics/agenda/view';
import { POLICY_MAP, type Issue } from '../../../engine/politics/agenda/catalog';
import type { PCountry, PolState } from '../../../engine/politics/types';

const days = (d: number) => { const x = d - game.day; return x <= 0 ? '今日' : x < 20 ? `${x}日後` : x < 240 ? `約${Math.round(x / 20)}か月後` : `約${(x / 240).toFixed(1)}年後`; };
const pctS = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(1)}%`;

function SimNote({ gen }: { gen?: boolean }) {
  return (
    <p class="tiny sub pl-note">
      公約・連立合意・施策・その結果は<strong>このセーブ内のシミュレーション</strong>で、現実の政党の公約や将来の予測ではありません。
      {gen !== false && '公約はゲームが政党の路線から作ったもの（「ゲーム内の公約」）で、実在の政党が発表した公約とは別です。'}
      特定の政党や考え方を良い・悪いと評価するものでもありません。
    </p>
  );
}

function PartyTag({ st, id }: { st: PolState; id: string }) {
  const p = st.p[id];
  if (!p) return <span>{id}</span>;
  return <span class="ag-party"><span class="pl-sw" style={{ background: partyColor(p) }} />{p.abbr || p.name}</span>;
}

// ========================= 公約比較 =========================
export function PledgeCompare({ st, pc }: { st: PolState; pc: PCountry }) {
  rev.value;
  const ks = electionKeys(st, pc.iso);
  const [ek, setEk] = useState<string | null>(null);
  const cmp = compareOf(st, pc.iso, ek ?? undefined);
  const [iss, setIss] = useKept<string>('pl.ag.iss', '');
  if (!cmp.e) return <section class="panel"><div class="panel-body"><Empty>まだ公約は発表されていません。選挙のおよそ4か月前に各党が発表します。</Empty><SimNote /></div></section>;
  const issue = (cmp.issues.includes(iss as Issue) ? iss : '') as Issue | '';
  const voters = votersOf(st, pc, game.wx.viewsCached().find((v) => v.iso === pc.iso));
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>公約比較</h2><span class="tiny sub">{dayLabel(cmp.d!)}の選挙</span></div>
        <div class="panel-body stack">
          {ks.length > 1 && (
            <select class="input" aria-label="選挙" value={cmp.e} onChange={(e) => setEk((e.target as HTMLSelectElement).value)}>
              {ks.slice(0, 4).map((k) => <option value={k.e}>{dayLabel(k.d)}の選挙</option>)}
            </select>
          )}
          <div class="seg wrap" role="tablist" aria-label="争点">
            <button role="tab" aria-selected={!issue} class={cls(!issue && 'on')} onClick={() => setIss('')}>すべての争点</button>
            {cmp.issues.map((k) => <button role="tab" aria-selected={issue === k} class={cls(issue === k && 'on')} onClick={() => setIss(k)}>{ISSUE_NAME[k]}</button>)}
          </div>
          <div class="ag-cmp">
            {cmp.parties.map((p) => {
              const rows = p.rows.filter((r) => !issue || POLICY_MAP[r.pl.pk]?.issue === issue);
              return (
                <div class="ag-card">
                  <div class="ag-card-head"><PartyTag st={st} id={p.id} /><span class="tiny sub">支持 {st.p[p.id]?.sup.toFixed(1) ?? '-'}%</span>{pc.gov.parties.includes(p.id) && <span class="pl-chip gold">与党</span>}</div>
                  {rows.length ? rows.map((r) => (
                    <div class="ag-pl">
                      <div class="ag-pl-top"><b>{r.name}</b>{r.pl.prio === 1 && <span class="pl-chip">最優先</span>}{r.pl.red && <span class="pl-chip warn">譲れない一線</span>}</div>
                      <span class="ag-val num">{r.val}</span>
                      <span class="tiny">財源：{r.fund}・{Math.abs(r.cost) < 0.005 ? '財政の費用はほぼなし' : r.cost > 0 ? `費用 GDP比${r.cost.toFixed(2)}%/年` : `財政の改善 GDP比${(-r.cost).toFixed(2)}%/年`}・手段：{r.tool}</span>
                      <div class="ag-meter" title="実現の見込み（ゲーム内の推定）"><i style={{ width: `${Math.round(r.cred * 100)}%` }} /><span class="tiny">実現の見込み {Math.round(r.cred * 100)}%</span></div>
                      <span class="tiny sub">{r.first}</span>
                      {r.gen && <span class="tiny sub">ゲーム内の公約</span>}
                    </div>
                  )) : <span class="tiny sub">この争点の公約はありません</span>}
                </div>
              );
            })}
          </div>
          <SimNote />
        </div>
      </section>
      {voters.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>有権者の集団と支持の傾向</h2><span class="tiny sub">ゲーム内の推定・調査の値ではない</span></div>
          <div class="panel-body pl-list">
            {voters.map((g) => (
              <div class="ag-grp">
                <div><b class="tiny">{g.g}</b><span class="tiny sub">　有権者の{g.w}%・投票率 約{g.turn}%</span></div>
                <div class="ag-grp-bar">{g.top.map(([id, x]) => <span style={{ width: `${x}%`, background: st.p[id] ? partyColor(st.p[id]) : '#888' }} title={`${st.p[id]?.abbr ?? id} ${x}%`} />)}</div>
                <span class="tiny sub">{g.top.map(([id, x]) => `${st.p[id]?.abbr ?? id} ${x}%`).join('・')}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// ========================= 公約追跡 =========================
export function PledgeTrack({ st, pc }: { st: PolState; pc: PCountry }) {
  rev.value;
  const rows = trackOf(st, pc.iso);
  const hh = householdOf(st, pc.iso);
  const other = otherMeasures(st, pc.iso);
  const ld = leaderOf(st, pc.iso);
  const note = instNote(pc);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      {ld && <LeaderPanel ld={ld} />}
      <section class="panel">
        <div class="panel-head"><h2>公約追跡</h2><span class="tiny sub">公約 → 連立合意 → 採決 → 予算 → 施行 → 結果</span></div>
        <div class="panel-body pl-list">
          {rows.length ? rows.slice(0, 24).map((r) => (
            <div class="ag-tr">
              <button class="ag-tr-head" aria-expanded={open === r.pl.id} onClick={() => setOpen(open === r.pl.id ? null : r.pl.id)}>
                <PartyTag st={st} id={r.party} />
                <b class="ellipsis">{r.name}</b>
                <span class={cls('pl-chip', r.tone === 'up' && 'gold', (r.tone === 'down' || r.tone === 'warn') && 'warn')}>{r.stage}</span>
              </button>
              <span class="tiny num">{r.summary}</span>
              <ol class="ag-steps" aria-label="経過">
                <li class="on">公約 {r.promised}</li>
                <li class={cls(r.item && 'on')}>{r.item ? `${r.mode}${r.agreed && r.item.mode !== 'drop' ? ` ${r.agreed}` : ''}` : '合意の前'}</li>
                <li class={cls(r.m && r.m.st !== 'agreed' && 'on')}>{r.law ? (r.law.ex ? '決定（採決不要）' : r.m?.st === 'failed' ? '否決' : r.m?.st === 'bill' ? '審議中' : '成立') : '採決の前'}</li>
                <li class={cls(r.budget && 'on')}>予算 {r.budget ?? '—'}</li>
                <li class={cls(r.done && 'on')}>{r.done ? `施行 ${r.done}` : '施行の前'}</li>
                <li class={cls(r.result > 0 && 'on')}>履行 {Math.round(r.result * 100)}%</li>
              </ol>
              {open === r.pl.id && r.m && (
                <ul class="ag-ev tiny">{r.m.ev.map(([d, t]) => <li><span class="sub">{dayLabel(d)}</span> {t}</li>)}</ul>
              )}
            </div>
          )) : <Empty>{pc.comp === 2 ? 'まだ政権の公約から施策になったものはありません' : '競争的な選挙がない国では、指導部の計画が施策になります（下の一覧）'}</Empty>}
        </div>
      </section>
      {other.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>見直し・指導部の施策</h2></div>
          <div class="panel-body pl-list">
            {other.map((m) => (
              <div class="pl-law">
                <div class="pl-law-top"><b>{measureName(m)}</b><span class="pl-chip">{M_STAGE[m.st]}</span></div>
                <span class="tiny sub">{m.ev[m.ev.length - 1]?.[1]}</span>
                {m.ctr && <span class="tiny">契約：総額 GDP比{m.ctr.total.toFixed(2)}%・執行{m.ctr.spent.toFixed(2)}%・停止{m.ctr.cancel.toFixed(2)}%・解約費{m.ctr.fee.toFixed(3)}%・完成した資産{m.ctr.asset.toFixed(2)}%</span>}
              </div>
            ))}
          </div>
        </section>
      )}
      {hh && (
        <section class="panel">
          <div class="panel-head"><h2>暮らしの実績と財政</h2><span class="tiny sub">{dayLabel(hh.since)}（政権の発足）から・ゲーム内の推定</span></div>
          <div class="panel-body stack">
            <div class="pl-kpis">
              <div class="pl-kpi"><span class="tiny sub">物価の水準</span><b class="num">{pctS(hh.priceUp)}</b></div>
              <div class="pl-kpi"><span class="tiny sub">名目の所得</span><b class="num">{pctS(hh.incomeUp)}</b></div>
              <div class="pl-kpi"><span class="tiny sub">実質の所得</span><b class={cls('num', hh.real >= 0 ? 'up' : 'down')}>{pctS(hh.real)}</b></div>
              <div class="pl-kpi"><span class="tiny sub">暮らしの評価</span><b class={cls('num', hh.hh >= 0 ? 'up' : 'down')}>{hh.hh > 0 ? '+' : ''}{hh.hh.toFixed(1)}</b></div>
            </div>
            <div>
              <span class="tiny">物価の上昇の内訳（推定）</span>
              <div class="ag-split"><i style={{ width: `${hh.split.world}%` }} class="w" /><i style={{ width: `${hh.split.prev}%` }} class="p" /><i style={{ width: `${hh.split.cur}%` }} class="c" /></div>
              <span class="tiny sub">世界の要因 {hh.split.world}%・前政権からの引き継ぎ {hh.split.prev}%・現政権の期間 {hh.split.cur}%。物価の上昇率が下がっても水準はすぐには戻りません。</span>
            </div>
            <div class="tiny">公約の施策の費用（累計・GDP比）：{hh.fis.cost.toFixed(2)}%（国債 {hh.fis.debt.toFixed(2)}%・増税 {hh.fis.tax.toFixed(2)}%・歳出の削減 {hh.fis.cut.toFixed(2)}%{hh.fis.fee ? `・解約費 ${hh.fis.fee.toFixed(3)}%` : ''}）</div>
            {hh.bud && <div class="tiny">最新の予算：{hh.bud.note}・財政の余地 GDP比{hh.bud.room.toFixed(2)}%・新しい国債 {hh.bud.newDebt.toFixed(2)}%</div>}
            {hh.levels.length > 0 && <div class="pl-pol">{hh.levels.map((l) => <><span class="tiny">{l.name}</span><span class="v">{l.base} → {l.now}{l.unit.startsWith('ポイント') ? '' : ` ${l.unit}`}</span></>)}</div>}
            <p class="tiny sub" style={{ margin: 0 }}>
              {note.cbIndep ? 'この国の中央銀行は独立性が高く、政府が利下げを求めても政策金利は表明だけでは動きません。' : 'この国の中央銀行は独立性が低く、政府の要求が金融政策に及ぶことがあります。'}
              {note.est ? '制度の細部は確認しておらず、ゲーム用の既定値です。' : `省略した点：${note.omit.join('・')}`}
            </p>
          </div>
        </section>
      )}
      <SimNote gen={false} />
    </>
  );
}

function LeaderPanel({ ld }: { ld: NonNullable<ReturnType<typeof leaderOf>> }) {
  return (
    <section class="panel">
      <div class="panel-head"><h2>指導部の方針</h2><span class="tiny sub">{dayLabel(ld.since)}から・ゲーム内の推定</span></div>
      <div class="panel-body stack">
        <div class="pl-chips"><span class="pl-chip gold">{ld.mode}</span>{ld.acting && <span class="pl-chip warn">代行</span>}</div>
        {ld.changed.length > 0 && <div class="tiny">転換した分野：{ld.changed.map((c) => `${c.name}（${c.dir}へ）`).join('・')}</div>}
        {ld.kept.length > 0 && <div class="tiny sub">引き継いだ分野：{ld.kept.join('・')}</div>}
        <div class="ag-axes">
          {ld.axes.map((a) => (
            <div class="ag-axis">
              <span class="tiny">{a.name}</span>
              <div class="ag-axis-t" aria-label={`${a.minus}〜${a.plus}`}><i class="prev" style={{ left: `${(a.prev + 1) * 50}%` }} /><i style={{ left: `${(a.v + 1) * 50}%` }} /></div>
              <span class="tiny sub">{a.minus} ↔ {a.plus}</span>
            </div>
          ))}
        </div>
        {ld.steps.length > 1 && <ol class="ag-steps">{ld.steps.map((s) => <li class={cls(s.done && 'on')}>{s.k}{!s.done ? `（${days(s.d)}）` : ''}</li>)}</ol>}
        {ld.next && <div class="tiny">次の決定機関：{ld.next.body}・{dayLabel(ld.next.d)}（{days(ld.next.d)}）</div>}
        <p class="tiny sub" style={{ margin: 0 }}>実在の人物には方針や能力を付けていません。方針は政党の路線からの推定で、転換は人事・計画・予算の順に段階的に進みます。旧来の法律や契約は満了・改廃まで続きます。</p>
      </div>
    </section>
  );
}

// ========================= 世界政治カレンダー =========================
const CAL_KIND: Record<CalItem['kind'], string> = { election: '選挙', pledge: '公約', congress: '党大会', enact: '施行', expire: '期限', budget: '予算' };
export function Calendar() {
  rev.value;
  const st = game.wx.pol();
  const [major, setMajor] = useKept<boolean>('pl.cal.major', true);
  const [kind, setKind] = useKept<string>('pl.cal.kind', '');
  const isos = major ? st.top.slice(0, 20) : Object.keys(st.c);
  let items = calendarOf(st, game.day, isos, 240);
  if (kind) items = items.filter((x) => x.kind === kind);
  const months = new Map<number, CalItem[]>();
  for (const x of items.slice(0, 200)) { const k = Math.floor((x.d - 1) / 20); const a = months.get(k) ?? []; a.push(x); months.set(k, a); }
  return (
    <>
      <div class="seg" role="tablist">
        <button role="tab" aria-selected={major} class={cls(major && 'on')} onClick={() => setMajor(true)}>主要国（上位20）</button>
        <button role="tab" aria-selected={!major} class={cls(!major && 'on')} onClick={() => setMajor(false)}>すべての国</button>
      </div>
      <div class="seg wrap" role="tablist" aria-label="種類">
        <button role="tab" aria-selected={!kind} class={cls(!kind && 'on')} onClick={() => setKind('')}>すべて</button>
        {Object.entries(CAL_KIND).map(([k, l]) => <button role="tab" aria-selected={kind === k} class={cls(kind === k && 'on')} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      <section class="panel">
        <div class="panel-head"><h2>世界政治カレンダー</h2><span class="tiny sub">今後1年・{items.length}件</span></div>
        <div class="panel-body stack">
          {months.size ? [...months].map(([, xs]) => (
            <div class="ag-month">
              <b class="tiny">{dayLabel(xs[0].d).replace(/\d+日$/, '')}</b>
              <div class="pl-list">
                {xs.map((x) => (
                  <a class="pl-row" href={hrefOf(`/politics/c/${x.iso}/${x.kind === 'pledge' ? 'pledge' : x.kind === 'enact' || x.kind === 'expire' || x.kind === 'congress' ? 'track' : 'parl'}`)}>
                    <span class="pl-flag" aria-hidden="true">{ctyFlag(x.iso)}</span>
                    <div class="pl-row-main"><b class="ellipsis">{ctyName(x.iso)}</b><span class="tiny sub ellipsis">{x.t}</span></div>
                    <div class="pl-row-right"><span class={cls('pl-chip', x.kind === 'election' && 'gold')}>{CAL_KIND[x.kind]}</span><span class="tiny sub">{days(x.d)}</span></div>
                  </a>
                ))}
              </div>
            </div>
          )) : <Empty>今後1年の予定はありません</Empty>}
          <p class="tiny sub" style={{ margin: 0 }}>予定はゲーム内の制度と日程からの見込みです。突然の解散・政権の崩壊で変わることがあります。</p>
        </div>
      </section>
    </>
  );
}

/** 開票速報の後半：組閣と連立合意（選挙の後に政権ができたら） */
export function FormationNote({ st, iso, after }: { st: PolState; iso: string; after: number }) {
  const pc = st.c[iso];
  const deal = st.ag?.deals.filter((d) => d.iso === iso && d.d >= after).slice(-1)[0];
  if (!pc) return null;
  if (pc.talks) return <p class="tiny" style={{ margin: 0 }}>連立交渉中です。合意ができると、各党の公約の扱い（採用・縮小・期限付き・延期・除外）が決まります。</p>;
  if (!deal) return null;
  return (
    <div class="stack" style={{ gap: 4 }}>
      <b class="tiny">組閣：{deal.note}</b>
      <span class="tiny">閣僚の配分：{Object.entries(deal.posts).map(([id, n]) => `${st.p[id]?.abbr ?? id} ${n}`).join('・')}</span>
      <span class="tiny sub">{deal.items.slice(0, 6).map((it) => `${POLICY_MAP[it.pk]?.short ?? it.pk}：${{ adopt: '採用', shrink: '縮小', limit: '期限付き', defer: '延期', drop: '除外' }[it.mode]}`).join('・')}</span>
      <a class="tiny" href={hrefOf(`/politics/c/${iso}/track`)}>公約追跡を見る</a>
    </div>
  );
}
export { FUND_NAME };
