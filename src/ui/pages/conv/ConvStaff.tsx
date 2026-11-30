import { useState } from 'preact/hooks';
import { Briefcase, CalendarClock, UserPlus, Users } from 'lucide-preact';
import { AREA_MANAGER_SPAN, POLICIES, ROLE_MAP, SHIFTS, TYPE_MAP, type PolicyId } from '../../../engine/conv/data';
import { currentStore, game, rev, toast } from '../../store';
import { Empty, Modal, Toggle, isMobile } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { ConvShell, ManagerCard } from './common';

function Meter({ v, bad }: { v: number; bad?: boolean }) {
  return <div class="bar" style={{ width: 70 }}><i style={{ width: `${Math.max(0, Math.min(100, v))}%`, background: bad ? 'var(--down)' : 'var(--warm)' }} /></div>;
}

export function ConvStaff() {
  rev.value;
  const st = currentStore();
  const [fireId, setFireId] = useState<number | null>(null);
  return (
    <ConvShell title="従業員管理" desc="採用・シフト・研修・昇給・昇進を管理します。人手不足はレジ待ちと品出しの遅れに、人員過剰は人件費の増加につながります">
      {st && (() => {
        const conv = game.conv;
        const unmanned = TYPE_MAP[st.type].unmanned;
        const need = conv.shiftNeed(st);
        const have = [0, 1, 2].map((k) => conv.workforce(st, k));
        const wages = conv.wagesOf(st);
        const act = (fn: () => any, ok: string) => { const r = fn(); if (r && r.ok === false) { toast(r.error ?? 'できませんでした', 'neg'); sfx.play('error'); return; } playSfx('cv.hire'); toast(ok, 'pos'); game.afterChange(); };
        const fireTarget = st.staff.find((x) => x.id === fireId);
        return (
          <div class="stack">
            <ManagerCard />
            <div class="grid g-12">
              <section class="panel span-7">
                <div class="panel-head"><h2><CalendarClock />シフトの充足状況</h2><span class="tiny sub">人件費 {yen(wages)}/日</span></div>
                <div class="panel-body">
                  {unmanned ? <p class="small sub">無人店舗のため、セルフレジと補充ロボットで運営しています（店長を置くと自動運営とイベント対応を任せられます）。</p> : (
                    <div class="shift-cov">
                      {SHIFTS.map((sh, k) => {
                        const ratio = need[k] > 0 ? have[k] / need[k] : 1;
                        return (
                          <div>
                            <div class="row between small"><span>{sh.name}</span><span class={cls('num', ratio < 0.85 ? 'down' : ratio > 1.5 ? 'gold' : 'up')}>{have[k].toFixed(1)} / 必要 {need[k].toFixed(1)}人分</span></div>
                            <div class="bar" style={{ height: 8 }}><i style={{ width: `${Math.min(100, ratio * 66)}%`, background: ratio < 0.85 ? 'var(--down)' : ratio > 1.5 ? 'var(--gold)' : 'var(--up)' }} /></div>
                            <div class="tiny sub">{ratio < 0.85 ? 'レジ待ち・品出し遅れが発生しやすい' : ratio > 1.5 ? '人員過剰（人件費がかさむ）' : '適正'}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
              <section class="panel span-5">
                <div class="panel-head"><h2><Briefcase />運営方針</h2></div>
                <div class="panel-body stack" style={{ gap: 10 }}>
                  <div class="row between">
                    <div><b class="small">自動シフト管理</b><div class="tiny sub">疲労の少ない人から必要人数を割り当てます（本部Lv2）</div></div>
                    <Toggle checked={st.autoShift} label="自動シフト" onChange={(v) => { if (v && !conv.unlocked('autoShift')) { toast('本部レベル2で解放されます', 'neg'); return; } st.autoShift = v; if (v) conv.autoShift(st); game.afterChange(); }} />
                  </div>
                  <div class="tiny sub">エリアマネージャー {game.s.conv.areaManagers.length}人（1人で{AREA_MANAGER_SPAN}店舗を担当し効率+5%）{conv.overSpan() > 0 && <span class="down">・管理が行き届かない店舗が{conv.overSpan()}店あり、効率が下がっています</span>}</div>
                  <button class="btn sm" onClick={() => act(() => conv.hireAreaManager(), 'エリアマネージャーを採用しました')}>エリアマネージャーを採用（{yen(Math.round(50_000 * game.s.conv.wageLevel))}・日給{yen(Math.round(ROLE_MAP.area.wage * game.s.conv.wageLevel))}）</button>
                </div>
              </section>
            </div>
            <section class="panel">
              <div class="panel-head"><h2><Users />従業員（{st.staff.length}人）</h2><span class="tiny sub">給与は勤務シフト数×日給（店長・副店長は固定）</span></div>
              {st.staff.length > 0 && isMobile.value ? (
                <div>{st.staff.map((sf) => {
                  const r = ROLE_MAP[sf.role];
                  const canPromote = r.promoteTo && sf.level >= (r.promoteLevel ?? 99);
                  return (
                    <div class="mcard">
                      <div class="top"><div class="grow"><b>{sf.name}</b>{sf.absentToday && <span class="tag neg" style={{ marginLeft: 6 }}>欠勤</span>}<div class="tiny sub">{r.name}・Lv{sf.level}・日給{yen(sf.wage)}</div></div></div>
                      <div class="meta"><span>速度 <b>{sf.speed.toFixed(2)}</b></span><span>接客 <b>{sf.service.toFixed(2)}</b></span><span>疲労 <b class={sf.fatigue > 70 ? 'down' : ''}>{Math.round(sf.fatigue)}</b></span><span>やる気 <b class={sf.morale < 30 ? 'down' : ''}>{Math.round(sf.morale)}</b></span></div>
                      <div class="chips">{SHIFTS.map((sh, k) => <button class={cls('chip', sf.shifts[k] && 'on')} disabled={sf.role === 'manager'} aria-pressed={sf.shifts[k]} onClick={() => { sf.shifts[k] = !sf.shifts[k]; game.afterChange(); }}>{sh.short}</button>)}</div>
                      <div class="acts">
                        {sf.role !== 'manager' && <button class="btn sm" onClick={() => act(() => conv.appoint(st, sf.id), `${sf.name}を店長に任命しました`)}>店長に任命</button>}
                        <button class="btn sm ghost" onClick={() => act(() => conv.raise(st, sf.id), `${sf.name}を昇給しました`)}>昇給</button>
                        <button class="btn sm ghost" onClick={() => act(() => conv.train(st, sf.id), `${sf.name}が研修を受けました`)}>研修</button>
                        <button class="btn sm ghost" disabled={!canPromote} onClick={() => act(() => conv.promote(st, sf.id), `${sf.name}が昇進しました`)}>昇進</button>
                        <button class="btn sm ghost danger" onClick={() => setFireId(sf.id)}>解雇</button>
                      </div>
                    </div>
                  );
                })}</div>
              ) : (<>
              {st.staff.length === 0 ? <Empty>{unmanned ? 'この店舗は無人運営です。' : '従業員がいません。下の候補者から採用してください。'}</Empty> : (
                <div class="table-wrap"><table class="t">
                  <thead><tr><th>名前</th><th>職種</th><th class="num">Lv</th><th class="num">日給</th><th class="num">作業速度</th><th class="num">接客</th><th>疲労</th><th>やる気</th>{SHIFTS.map((s) => <th class="num">{s.short}</th>)}<th /></tr></thead>
                  <tbody>{st.staff.map((sf) => {
                    const r = ROLE_MAP[sf.role];
                    const canPromote = r.promoteTo && sf.level >= (r.promoteLevel ?? 99);
                    return (
                      <tr>
                        <td>{sf.name}{sf.absentToday && <span class="tag neg" style={{ marginLeft: 6 }}>欠勤</span>}</td>
                        <td class="small">{r.name}</td>
                        <td class="num">{sf.level}<div class="bar" style={{ width: 36, height: 3 }}><i style={{ width: `${(sf.exp / (12 * sf.level)) * 100}%`, background: 'var(--blue)' }} /></div></td>
                        <td class="num">{yen(sf.wage)}</td>
                        <td class="num">{sf.speed.toFixed(2)}</td>
                        <td class="num">{sf.service.toFixed(2)}</td>
                        <td><Meter v={sf.fatigue} bad={sf.fatigue > 70} /></td>
                        <td><Meter v={sf.morale} bad={sf.morale < 30} /></td>
                        {SHIFTS.map((_, k) => (
                          <td class="num"><input type="checkbox" checked={sf.shifts[k]} aria-label={`${sf.name}の${SHIFTS[k].short}シフト`} disabled={sf.role === 'manager'}
                            onChange={(e) => { sf.shifts[k] = (e.target as HTMLInputElement).checked; game.afterChange(); }} /></td>
                        ))}
                        <td class="right"><div class="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                          {sf.role !== 'manager' && <button class="btn sm ghost" onClick={() => act(() => conv.appoint(st, sf.id), `${sf.name}を店長に任命しました`)}>店長に任命</button>}
                          <button class="btn sm ghost" onClick={() => act(() => conv.raise(st, sf.id), `${sf.name}を昇給しました（やる気アップ）`)}>昇給</button>
                          <button class="btn sm ghost" onClick={() => act(() => conv.train(st, sf.id), `${sf.name}が研修を受けました`)}>研修</button>
                          <button class="btn sm ghost" disabled={!canPromote} title={r.promoteTo ? `Lv${r.promoteLevel}で${ROLE_MAP[r.promoteTo].name}に昇進` : ''} onClick={() => act(() => conv.promote(st, sf.id), `${sf.name}が昇進しました`)}>昇進</button>
                          <button class="btn sm ghost danger" onClick={() => setFireId(sf.id)}>解雇</button>
                        </div></td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              )}
              </>)}
            </section>
            {!unmanned && (
              <section class="panel">
                <div class="panel-head"><h2><UserPlus />採用候補</h2><span class="tiny sub">採用費 {yen(Math.round(8_000 * game.s.conv.wageLevel))}・候補は数日ごとに入れ替わります</span></div>
                <div class="cand-grid">
                  {st.candidates.map((cd) => (
                    <div class="cand">
                      <div class="row between"><b>{cd.name}</b><span class="tag">{ROLE_MAP[cd.role].name}</span></div>
                      <div class="tiny sub">Lv{cd.level}・速度 {cd.speed.toFixed(2)}・接客 {cd.service.toFixed(2)}</div>
                      <div class="row between" style={{ marginTop: 6 }}><span class="num small">日給 {yen(cd.wage)}</span>
                        <button class="btn sm" disabled={cd.role === 'manager' && !conv.unlocked('manager')} onClick={() => act(() => conv.hireCandidate(st, cd) ?? { ok: false, error: '採用できませんでした（資金・人数上限）' }, `${cd.name}を採用しました。シフトを設定してください`)}>採用</button></div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {fireTarget && (
              <Modal title={`${fireTarget.name}を解雇しますか？`} onClose={() => setFireId(null)}>
                <p>退職金として日給3日分（{yen(fireTarget.wage * 3)}）を支払います。</p>
                <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                  <button class="btn" onClick={() => setFireId(null)}>やめる</button>
                  <button class="btn gold" onClick={() => { conv.fire(st, fireTarget.id); setFireId(null); game.afterChange(); toast('解雇しました'); }}>解雇する</button>
                </div>
              </Modal>
            )}
          </div>
        );
      })()}
    </ConvShell>
  );
}
