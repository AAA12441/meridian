// 80歳の振り返り（一度だけ作る。存在しない思い出は作らず、記録された出来事・選択だけを使う）
import type { Game } from '../game';
import type { LifetimeSim } from './sim';
import { DIFFICULTY } from '../data';
import { HOBBY_MAP } from './data';
import { LIFE_DAYS_YEAR, type LifeResult } from './types';
import { INCOME_TABLE, HOUSEHOLD_TABLE, ORDER_TABLE, rowOf } from './birth_stats';

const K_ORDER = ['kid', 'goal', 'chain', 'work', 'people', 'crisis', 'hobby', 'money', 'age'];

export function buildResult(g: Game, life: LifetimeSim, day: number): LifeResult {
  const st = life.st!;
  const c = g.career;
  // 年代ごとの年表（大事な出来事を優先して最大4行）
  const decades: LifeResult['decades'] = [];
  const a0 = life.a0();
  for (let a = a0; a < 80; a += 10) {
    const from = st.day0 + (a - a0) * LIFE_DAYS_YEAR, to = from + LIFE_DAYS_YEAR * 10;
    const xs = st.log.filter((e) => e.d >= from && e.d < to && !(e.k === 'age' && e.d === from));
    xs.sort((x, y) => K_ORDER.indexOf(x.k) - K_ORDER.indexOf(y.k) || (y.tone === 'gold' ? 1 : 0) - (x.tone === 'gold' ? 1 : 0) || x.d - y.d);
    decades.push({ age: a, lines: xs.slice(0, 4).sort((x, y) => x.d - y.d).map((e) => `${life.age(e.d)}歳 ${e.t}`) });
  }
  const jobs = [...new Set([...c.st.history.map((h) => h.name), ...(c.st.job ? [c.st.job.name] : [])])];
  const people = st.people.filter((p) => p.kind !== 'rival');
  const close = [...people].sort((a, b) => b.bond - a.bond).slice(0, 3).map((p) => ({ name: p.name, kind: p.kind, bond: Math.round(p.bond) }));
  const kept = st.chains.filter((x) => (x.k === 'promise' && (x.end === 'kept' || x.end === 'alt')) || (x.k === 'promo' && x.end === 'kept')).length;
  // 選択と数年後の結果（判断してから結末まで1年以上かかったもの・長い順に3つ）。同じ文は1つだけ、違う種類の出来事を先に選ぶ
  const cand = st.chains
    .filter((x) => x.st >= 9 && x.rec.length >= 2 && x.end && x.end !== 'none')
    .map((x) => ({ k: x.k, choice: x.rec[0].t, result: x.rec[x.rec.length - 1].t, years: Math.round((x.rec[x.rec.length - 1].d - x.rec[0].d) / LIFE_DAYS_YEAR * 10) / 10 }))
    .sort((a, b) => b.years - a.years)
    .filter((x, i, a) => a.findIndex((y) => y.choice === x.choice && y.result === x.result) === i);
  const kinds = new Set<string>();
  const first = cand.filter((x) => !kinds.has(x.k) && !!kinds.add(x.k));
  const stories = [...first, ...cand.filter((x) => !first.includes(x))].slice(0, 3)
    .map((x) => ({ title: x.choice.replace(/。$/, ''), choice: x.choice, result: x.result, years: x.years }));
  const recover = st.chains.filter((x) => x.k === 'down').map((x) => x.rec[x.rec.length - 1]?.t ?? '').filter(Boolean);
  if (st.marks.short) recover.push(st.arrears > 0 ? `生活費の未払い ${Math.round(st.arrears).toLocaleString('ja-JP')}円を残して80歳を迎えた` : '生活費が足りない時期を、未払いを返して乗り越えた');
  const tickets = (g.s.racing?.tickets ?? []).filter((t) => t.st === 0).length + (g.lottery ? g.lottery.openTickets().length : 0);
  // 0歳から始めた人生：生まれた環境・最初の思い出・18歳の貯金と進路（記録された値だけ）
  let birth: LifeResult['birth'];
  const k = st.kid, b = st.birth;
  if (k && b) {
    const PATH: Record<string, string> = { school: '進学', job: '就職', solo: '起業の準備', train: '職業訓練' };
    birth = {
      text: `世帯の所得 ${rowOf(INCOME_TABLE, b.band).label}・${rowOf(HOUSEHOLD_TABLE, b.hh).label}・${rowOf(ORDER_TABLE, b.order).label}`,
      first: st.log.find((e) => e.k === 'kid' && e.d > st.day0)?.t ?? '',
      sav: Math.round(k.sav),
      path: k.path ? PATH[k.path] ?? k.path : '',
    };
  }
  return {
    birth, loan: st.loan ? Math.round(st.loan.bal) : undefined,
    day, age: life.age(day), goal: st.goal.id, goals: st.goals.map((x) => ({ ...x })),
    nw: { start: Math.round(st.nw0), final: Math.round(g.totalAssets()), peak: Math.round(Math.max(st.peak, g.totalAssets())) },
    startCash: g.s.startCash ?? 1_000_000, diff: DIFFICULTY[g.s.difficulty]?.name ?? g.s.difficulty,
    decades,
    work: { jobs: jobs.slice(0, 8), certs: c.st.certs.length, firms: (g.firm?.st.firms ?? []).filter((f) => f.origin === 'founded').length, months: Math.round((c.st.exp ? Object.entries(c.st.exp).filter(([k]) => k.startsWith('job:')).reduce((a, [, v]) => a + v, 0) : 0) / 20) },
    people: { n: people.length, close, kept },
    leisure: { hobby: st.hobby.kind ? HOBBY_MAP[st.hobby.kind]?.name ?? '' : '', hours: Math.round(st.hours.hobby + st.hours.social + st.hours.local), stage: st.hobby.stage, local: st.local.stage },
    recover: recover.slice(0, 4),
    stories,
    open: { orders: g.s.orders.length, tickets, casino: g.s.pendingCasino.length },
    arrears: Math.round(st.arrears),
  };
}
