// 国家運営モード：月次の進行とプレイヤーの操作（人生モード・無限モードの Game とは独立）
// 月次の処理順は固定：①判断待ちの確認 ②政策・研究・建設 ③戦況と被害 ④経済・財政決算 ⑤復興 ⑥国民生活・政治・出来事 ⑦AIの判断 ⑧緊張度の継続変化 ⑨統計・実績
import { NDEF, TERM, provName, provsOf } from './data';
import { ACHIEVEMENTS, BLD, BUDGETS, EVENTS, EVT, NDIFF, POL, RES, TAXES, TUNE } from './content';
import { N, activeWars, addOp, addPending, alive, canReach, clamp, earn, hist, leaderOf, mods, news, nm, pay, power, rnd, rndInt, setCd, setWorldGdpCache, sideOf, warsOf, worldGdp, ymLabel } from './core';
import { economyMonth, reconMonth, reconRate, reparTick, revenueYear, spendYear, avgDmg } from './economy';
import { aiMonth } from './ai';
import { bi, tensionMonthly, applyTension, relationsMonthly, frictionMonthly } from './tension';
import { acceptUltimatum, signTreaty, type Demand, type Res } from './diplomacy';
import { allyRespond, breakTruce, demandTerms, emptyTerms, endWar, peaceWill, proposePeace, setMobilization, startTruce, warMonth, type AllyAct } from './war';
import { makeLeader, newNationState, NATION_SAVE_VERSION } from './setup';
import { armsMonth, autoProcure, autoMilResearch, cancelOrder, placeOrder, placeRefit, scrap, setDeployed, genCap, type OrderOpts } from './arms/prod';
import { ensureArms } from './arms/init';
import { ARM, ROLES, unitCost } from './arms/catalog';
import { DESIGN_MODS, armOf, touchArms } from './arms/force';
import { autoMonth, reconMonthAuto, issues, planTargets, PLAN_NAME } from './auto';
import { setFrontOrder } from './war';
import type { AutoPlan, FrontOrder, Nation, NationSetup, NationState, PeaceTerms, Pending, StatRow, TreatyKind } from './types';

const ok = (msg: string): Res => ({ ok: true, msg });
const no = (msg: string): Res => ({ ok: false, msg });

export class NationSim {
  s: NationState;
  /** 開戦の直前など、控えを取ってほしいときに呼ばれる（保存は UI 側の仕事） */
  onBackup: ((label: string, snapshot: string) => void) | null = null;
  constructor(s: NationState) { this.s = s; migrateNation(s); }
  static create(setup: NationSetup) { return new NationSim(newNationState(setup)); }
  get me(): Nation { return N(this.s, this.s.player); }
  get m() { return this.s.m; }
  /** 判断待ちがある間・主権を失った後は時間を進めない（停止中に期限を消費しない） */
  canAdvance() { return !this.s.pending.length && !this.s.over; }
  backup(label: string) { this.onBackup?.(label, JSON.stringify(this.s)); }

  /** 1か月進める。進められなかったら false */
  step(): boolean {
    const s = this.s;
    if (!this.canAdvance()) return false;
    setWorldGdpCache(s);
    // ② 政策・研究・建設
    for (const n of alive(s)) { progress(s, n); armsMonth(s, n); }
    designs(s);
    // ③ 戦況と被害
    for (const w of activeWars(s)) warMonth(s, w);
    // ④ 経済・財政（全国家に同じ式。各国の計算は自国の状態と世界の指標だけを読む）
    for (const n of alive(s)) economyMonth(s, n);
    reparTick(s);
    // ⑤ 復興
    for (const n of alive(s)) reconMonth(s, n);
    // ⑥ 国民生活・政治・出来事（プレイヤーの国）
    if (this.me.alive) { playerMonth(s); autoMonth(s); reconMonthAuto(s); if (this.me.arm?.auto.buy) autoProcure(s, this.me); }
    // ⑦ AIの判断
    aiMonth(s);
    // ⑧ 緊張度の継続変化
    relationsMonthly(s);
    frictionMonthly(s);
    tensionMonthly(s);
    if (s.m % 12 === 11) prune(s);
    // 期限の切れた条約
    s.treaties = s.treaties.filter((t) => !t.end || t.end > s.m);
    // ⑨ 統計・実績
    if (this.me.alive) { record(s); achievements(s); }
    s.m++;
    return true;
  }
  /** まとめて進める（各月を順に処理し、判断が必要になったら止まる）。進めた月数を返す */
  advance(months: number): number {
    let n = 0;
    while (n < months && this.step()) n++;
    return n;
  }

  // ───── 判断待ちへの回答
  resolve(id: number, k: string): Res {
    const s = this.s, i = s.pending.findIndex((p) => p.id === id);
    if (i < 0) return no('すでに処理されています');
    const p = s.pending[i];
    if (!p.opts.some((o) => o.k === k)) return no('選べない選択肢です');
    s.pending.splice(i, 1);
    return resolvePending(this, p, k);
  }

  // ───── 内政の操作
  setTax(k: string, v: number): Res {
    const t = TAXES.find((x) => x.k === k);
    if (!t) return no('税目がありません');
    const n = this.me, old = n.tax[k];
    n.tax[k] = clamp(v, 0, t.max);
    const d = n.tax[k] - old;
    if (d > 0.005) n.approval = clamp(n.approval - d * 60, 0, 100); else if (d < -0.005) n.approval = clamp(n.approval - d * 25, 0, 100);
    // 自動運営中に自分で変えた項目は固定する（自動運営は固定した項目を変えない）
    if (this.s.auto?.on && Math.abs(d) > 1e-6) this.s.auto.lock[`tax:${k}`] = true;
    if (Math.abs(d) > 0.004) hist(this.s, `${t.name}を${(old * 100).toFixed(1)}%から${(n.tax[k] * 100).toFixed(1)}%へ`, 'policy');
    return ok('税率を変更しました');
  }
  setBudget(k: string, v: number): Res {
    if (!BUDGETS.some((b) => b.k === k)) return no('科目がありません');
    const n = this.me, old = n.bud[k];
    n.bud[k] = clamp(v, 0, 0.15);
    if (this.s.auto?.on && Math.abs(n.bud[k] - old) > 1e-6) this.s.auto.lock[`bud:${k}`] = true;
    if (Math.abs(n.bud[k] - old) > 0.001) hist(this.s, `${BUDGETS.find((b) => b.k === k)!.name}予算をGDP比${(old * 100).toFixed(1)}%から${(n.bud[k] * 100).toFixed(1)}%へ`, 'policy');
    return ok('予算を変更しました');
  }
  /** 税と予算を変えた場合の年間の収支の見通し（状態は変えない） */
  forecast(tax = this.me.tax, bud = this.me.bud) {
    const n = this.me, rev = revenueYear(this.s, n, tax).total, exp = spendYear(n, bud);
    return { rev, exp, bal: rev - exp, balGdp: (rev - exp) / n.gdp };
  }
  /** 予算の自動配分：赤字がGDPの2%以内に収まるよう、防衛と利払い以外を同じ割合で調整する */
  autoBudget(): Res {
    const n = this.me;
    for (let i = 0; i < 40; i++) {
      const f = this.forecast();
      if (f.balGdp >= -0.02 && f.balGdp <= 0.005) break;
      const k = f.balGdp < -0.02 ? 0.985 : 1.01;
      for (const b of BUDGETS) if (b.k !== 'defense') n.bud[b.k] = clamp(n.bud[b.k] * k, b.ref * 0.4, b.ref * 2);
    }
    hist(this.s, '予算を自動配分（赤字をGDPの2%以内に）', 'policy');
    return ok('予算を自動で配分しました');
  }
  enactPolicy(id: string): Res {
    const p = POL[id], n = this.me;
    if (!p) return no('政策がありません');
    if (n.pol[id] !== undefined) return no('すでに実施しています');
    if (p.excl && n.pol[p.excl] !== undefined) return no(`「${POL[p.excl].name}」と同時には実施できません`);
    const cost = p.init * n.gdp;
    if (cost > n.treasury) return no('導入の費用を払う国庫が足りません');
    pay(n, cost, 'policyinit');
    n.pol[id] = this.s.m;
    hist(this.s, `政策「${p.name}」を導入（効果が出るまで${p.lag}か月）`, 'policy', id);
    news(this.s, `${n.name}政府が「${p.name}」を導入`, 'pol', 1, n.id);
    return ok(`「${p.name}」を導入しました。効果が出るまで${p.lag}か月かかります`);
  }
  repealPolicy(id: string): Res {
    const p = POL[id], n = this.me;
    if (!p || n.pol[id] === undefined) return no('実施していません');
    delete n.pol[id];
    if (p.pro) n.approval = clamp(n.approval - 1.5, 0, 100);
    hist(this.s, `政策「${p.name}」を廃止`, 'policy', id);
    return ok(`「${p.name}」を廃止しました${p.pro ? `（${p.pro}の支持が少し下がります）` : ''}`);
  }
  startResearch(id: string): Res {
    const r = RES[id], n = this.me;
    if (!r) return no('研究がありません');
    if (n.res[id] !== undefined) return no(n.res[id] >= 1 ? '完了しています' : '研究中です');
    if (r.need && !((n.res[r.need] ?? 0) >= 1)) return no(`先に「${RES[r.need].name}」の完了が必要です`);
    if (Object.values(n.res).filter((v) => v < 1).length >= 2) return no('同時に進められる研究は2つまでです');
    n.res[id] = 0.0001;
    hist(this.s, `研究「${r.name}」を開始`, 'research', id);
    return ok(`「${r.name}」の研究を始めました`);
  }
  startBuild(id: string, prov: number): Res {
    const b = BLD[id], n = this.me;
    if (!b) return no('施設がありません');
    if (this.s.owner[prov] !== n.id || this.s.ctrl[prov] !== n.id) return no('自国が支配している地域にだけ建設できます');
    if ((n.built[id] ?? 0) + n.build.filter((x) => x.id === id).length >= b.max) return no(`${b.name}はこれ以上建設できません`);
    const cost = b.cost * n.gdp;
    if (cost > n.treasury) return no('建設費を払う国庫が足りません');
    pay(n, cost, 'build');
    n.build.push({ id, prov, left: b.months });
    hist(this.s, `${provName(prov)}で${b.name}の建設を開始（${b.months}か月）`, 'build', id);
    return ok(`${b.name}の建設を始めました（${b.months}か月）`);
  }
  issueBond(amount: number): Res {
    const n = this.me;
    if (!(amount > 0)) return no('金額を入れてください');
    if ((n.debt + amount) / n.gdp > 3) return no('債務がGDPの3倍を超えるため、買い手がつきません');
    n.debt += amount; n.treasury += amount; n.one.borrow = (n.one.borrow ?? 0) + amount;
    hist(this.s, `国債を発行`, 'policy');
    return ok('国債を発行しました');
  }
  repayBond(amount: number): Res {
    const n = this.me, a = Math.min(amount, n.debt, n.treasury);
    if (!(a > 0)) return no('償還できる額がありません');
    n.debt -= a; n.treasury -= a; n.one.repay = (n.one.repay ?? 0) + a;
    return ok('国債を償還しました');
  }
  /** 備蓄の積み増し（1か月分ごとにGDPの0.15%） */
  buyStock(kind: 'food' | 'fuel' | 'med' | 'arms', months = 1): Res {
    const n = this.me, cap = 6 + (n.built.depot ?? 0) * 3;
    const add = Math.min(months, cap - n.stock[kind]);
    if (add <= 0.01) return no(`備蓄は上限（${cap}か月分）です。備蓄基地を建てると増やせます`);
    if (this.s.sanctions.filter((x) => x.to === n.id).length >= 3 && (kind === 'fuel' || kind === 'arms')) return no('制裁で輸入が止まっており、買い増せません');
    const cost = n.gdp * 0.0015 * add;
    if (cost > n.treasury) return no('国庫が足りません');
    pay(n, cost, 'stock');
    n.stock[kind] += add;
    return ok(`備蓄を${add.toFixed(1)}か月分ふやしました`);
  }
  mobilize(to: 0 | 1 | 2): Res { return setMobilization(this.s, this.s.player, to); }
  setStance(warId: number, st: 'defend' | 'hold' | 'push' | 'ceasefire'): Res {
    const w = activeWars(this.s).find((x) => x.id === warId), me = w && sideOf(w, this.s.player);
    if (!w || !me) return no('この戦争に参加していません');
    me.stance = st;
    return ok('方針を変更しました');
  }
  /** 戦時の国民保護（住民避難・医療拡充・生活必需品）。費用を払って疲弊を下げる。年2回まで */
  protect(kind: 'evac' | 'medical' | 'goods' | 'comp'): Res {
    const s = this.s, n = this.me;
    const left = Math.max(0, (s.cd[`prot:${kind}`] ?? 0) - s.m);
    if (left > 0) return no(`再び行えるまであと${left}か月`);
    const cost = n.gdp * 0.0015;
    if (cost > n.treasury) return no('国庫が足りません');
    pay(n, cost, 'protect'); setCd(s, `prot:${kind}`, 6);
    n.exh = clamp(n.exh - 4, 0, 100);
    if (kind === 'medical') n.wounded *= 0.85; else if (kind === 'goods') n.stock.food = clamp(n.stock.food + 1, 0, 12); else if (kind === 'comp') n.approval = clamp(n.approval + 2, 0, 100);
    hist(s, { evac: '住民の避難を支援', medical: '医療体制を拡充', goods: '生活必需品を確保', comp: '遺族と負傷者の家族に補償' }[kind], 'policy');
    return ok('実施しました（戦争疲弊 −4）');
  }
  truceBreak(warId: number): Res {
    const w = activeWars(this.s).find((x) => x.id === warId);
    if (!w || w.truce === null) return no('停戦中ではありません');
    breakTruce(this.s, w, this.s.player);
    return ok('戦闘を再開しました（停戦違反として信頼が下がります）');
  }
  /** 主権を失った後：存続している別の国で続ける */
  continueAs(id: string): Res {
    const s = this.s, n = N(s, id);
    if (!n.alive) return no('その国は存在しません');
    s.player = id; s.over = null; s.pending = [];
    s.leaders.push({ name: n.leader.name, from: s.m, to: -1, why: '', title: '', gdp0: n.gdp, gdp1: n.gdp, appr: n.approval, wars: 0 });
    hist(s, `${n.name}の指導者として歴史を引き継ぐ`, 'leader');
    return ok(`${n.name}で続けます`);
  }
  // ───── 軍備（v37）：発注・改修・配備・売却・委任。どれも自国だけ
  armOrder(id: string, qty: number, o: OrderOpts = {}): Res { return placeOrder(this.s, this.me, id, qty, o); }
  armRefit(id: string): Res { return placeRefit(this.s, this.me, id); }
  armCancel(oid: number): Res { return cancelOrder(this.s, this.me, oid); }
  armPause(oid: number): Res { const o = this.me.arm?.orders.find((x) => x.id === oid); if (!o) return no('その発注はありません'); o.pause = !o.pause; return ok(o.pause ? '一時停止しました' : '再開しました'); }
  armPri(oid: number, dir: -1 | 1): Res {
    const os = this.me.arm?.orders ?? [], i = os.findIndex((x) => x.id === oid), j = i + dir;
    if (i < 0 || j < 0 || j >= os.length) return no('これ以上動かせません');
    [os[i], os[j]] = [os[j], os[i]]; os.forEach((o, k) => { o.pri = k + 1; });
    return ok('優先順位を変えました');
  }
  armDeploy(id: string, dep: number): Res { return setDeployed(this.s, this.me, id, dep); }
  armScrap(id: string, qty: number, sell: boolean): Res { return scrap(this.s, this.me, id, qty, sell); }
  armAuto(k: 'buy' | 'dep' | 'tre', on: boolean): Res { const a = this.me.arm; if (!a) return no('軍備がありません'); if (k === 'tre') a.tre = on; else a.auto[k] = on; return ok(on ? '委任しました' : '手動に戻しました'); }
  /** 独自設計：自国が生産できる機種を基本型に、方針（2つまで）を選んで試作する。別の id で保存し、元の機種や在庫は変えない */
  designCheck(base: string, modsK: string[]): { ok: boolean; why: string; cost: number; months: number } {
    const b = ARM[base], n = this.me;
    if (!b || b.generic || ROLES[b.role].pw <= 0) return { ok: false, why: '基本型にできない機種です', cost: 0, months: 0 };
    if (!(n.arm?.inv[base]?.n) && b.gen > genCap(n, b.dom)) return { ok: false, why: '保有しているか、国内で生産できる機種だけを基本型にできます', cost: 0, months: 0 };
    if (!modsK.length || modsK.length > 2 || modsK.some((k) => !DESIGN_MODS[k]) || new Set(modsK).size !== modsK.length) return { ok: false, why: '設計の方針を1〜2個選んでください', cost: 0, months: 0 };
    if (modsK.includes('power') && genCap(n, b.dom) < Math.min(5, b.gen + 1) && b.gen < 5) return { ok: false, why: '「火力・任務の強化」には、その領域の軍事研究が1段階先まで必要です', cost: 0, months: 0 };
    return { ok: true, why: '', cost: unitCost(b) * 12, months: 8 + b.gen * 3 };
  }
  design(base: string, name: string, modsK: string[]): Res {
    const c = this.designCheck(base, modsK), s = this.s, n = this.me;
    if (!c.ok) return no(c.why);
    name = name.trim().slice(0, 24);
    if (!name) return no('名称を入れてください');
    if (Object.values(s.des ?? {}).some((d) => d.name === name) || Object.values(ARM).some((m) => m.name === name)) return no('同じ名前の機種があります');
    if (c.cost > n.treasury) return no('試作の費用を払う国庫が足りません');
    pay(n, c.cost, 'armsdesign');
    const id = `d${++s.ids}`;
    (s.des ??= {})[id] = { id, name, base, by: n.id, mods: modsK, m: s.m, st: 'proto', left: c.months };
    hist(s, `独自設計「${name}」（${ARM[base].name}のゲーム独自改良型）の試作を開始`, 'arms', id);
    return ok(`「${name}」の試作を始めました（試作と評価で${c.months}か月）`);
  }
  // ───── 戦線の指示（v37）。自国が参加している戦争だけ（エンジン側でも検証する）
  setFront(warId: number, enemy: string, o: Partial<FrontOrder>): Res {
    const w = activeWars(this.s).find((x) => x.id === warId);
    if (!w || !sideOf(w, this.s.player)) return no('この戦争に参加していません');
    return setFrontOrder(this.s, w, this.s.player, enemy, o);
  }
  // ───── 内政の自動運営（v37）
  setAutoPlan(on: boolean, plan?: AutoPlan): Res {
    const s = this.s;
    const a = (s.auto ??= { on: false, plan: 'bal', lock: {}, rep: [] });
    a.on = on; if (plan) a.plan = plan;
    hist(s, on ? `内政を自動運営に（方針「${PLAN_NAME[a.plan]}」）` : '内政を手動に戻した', 'policy');
    return ok(on ? `内政をおまかせにしました（方針「${PLAN_NAME[a.plan]}」）` : '内政を手動に戻しました');
  }
  /** 復興の委任（公共事業の予算と住宅の建設だけ。宣戦・講和・動員は決めない） */
  setRecon(on: boolean): Res { const a = (this.s.auto ??= { on: false, plan: 'bal', lock: {}, rep: [] }); a.recon = on; hist(this.s, on ? '復興を委任した' : '復興の委任をやめた', 'policy'); return ok(on ? '復興を任せました（公共事業の予算と住宅の建設。被害が直ったら自動で終わります）' : '復興の委任をやめました'); }
  /** 選択中の戦争（画面の表示用。戦況には関わらない） */
  pickWar(id: number) { (this.s.ui ??= {}).war = id; }
  setLock(k: string, on: boolean): Res { const a = (this.s.auto ??= { on: false, plan: 'bal', lock: {}, rep: [] }); if (on) a.lock[k] = true; else delete a.lock[k]; return ok(on ? '固定しました（自動運営は変更しません）' : '固定を外しました'); }
  /** 問題への推奨策を適用する（既存の操作を呼ぶだけ） */
  fixIssue(id: string): Res {
    const s = this.s, n = this.me, it = issues(s).find((x) => x.id === id);
    if (!it) return no('その問題はすでに解消しています');
    if (id === 'deficit') { const t = planTargets(s, n, s.auto?.plan ?? 'bal'); for (const k in t.bud) if (!s.auto?.lock[`bud:${k}`]) n.bud[k] = t.bud[k]; for (const k in t.tax) if (!s.auto?.lock[`tax:${k}`]) n.tax[k] = t.tax[k]; hist(s, '予算と税を方針の目標に合わせた', 'policy'); return ok('予算と税を方針の目標に合わせました'); }
    if (id === 'stock') { let r: Res = ok(''); for (const k of ['food', 'med'] as const) if (n.stock[k] < 2) r = this.buyStock(k, 2); return r.ok ? ok('備蓄を積み増しました') : r; }
    if (id === 'recon') { const prov = provsOf(n.id).filter((p) => s.owner[p] === n.id && s.ctrl[p] === n.id).sort((x, y) => s.dmg[y] - s.dmg[x])[0]; return prov === undefined ? no('建設できる地域がありません') : this.startBuild('house', prov); }
    if (id.startsWith('pol:')) return this.enactPolicy(id.slice(4));
    return no('適用できません');
  }
  toggleFav(id: string) { const f = this.s.fav; const i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.push(id); }
  setDelegate(post: string, on: boolean) { const mn = this.s.ministers.find((x) => x.post === post); if (mn) mn.deleg = on; }
}

/** 長期：処理済みの出来事ID・期限の切れた待ち時間・古い戦争の月ごとの記録を整理する（重要な事件は残す） */
function prune(s: NationState) {
  for (const k in s.done) if (s.m - s.done[k] > 36) delete s.done[k];
  for (const k in s.cd) if (s.cd[k] < s.m - 1) delete s.cd[k];
  for (const k in s.auth) if (s.auth[k] < s.m) delete s.auth[k];
  for (const w of s.wars) if (w.end !== null && s.m - w.end > 240) { w.months = w.months.slice(-3); w.talks = w.talks.slice(-3); w.reactions = w.reactions.slice(0, 6); }
  for (const n of s.nations) n.decl = n.decl.filter((m) => s.m - m < 240);
}

/** 旧い形式の読み込み：足りない項目を足すだけ */
export function migrateNation(s: NationState) {
  s.fav ??= []; s.cd ??= {}; s.auth ??= {}; s.ach ??= {}; s.rank ??= []; s.statsY ??= []; s.leaders ??= [];
  for (const n of s.nations) { n.one ??= {}; n.built ??= {}; n.build ??= []; n.res ??= {}; n.pol ??= {}; n.decl ??= []; }
  // v37（形式3）：兵器の保有が無い国に、いまの装備の指数・兵力に合う初期装備を1回だけ割り当てる（すでにあれば何もしない＝増殖しない）。
  // 内政は従来の手動のまま（s.auto を作らない）。調達は従来どおり自動で続くように委任にしておく
  for (const n of s.nations) if (!n.arm && n.alive) { ensureArms(s, n, true); n.arm!.auto.buy = true; }
  s.ui ??= {};
  if ((s.v ?? 2) < NATION_SAVE_VERSION) s.v = NATION_SAVE_VERSION;
  touchArms();
}

function progress(s: NationState, n: Nation) {
  const M = mods(s, n);
  const speed = Math.sqrt(Math.max(0.05, n.bud.research / 0.008)) * (1 + M.res) * (0.7 + n.edu / 160) * (n.leader.bg === 'scientist' ? 1.1 : 1);
  for (const id in n.res) {
    if (n.res[id] >= 1 || !RES[id]) continue;
    n.res[id] = Math.min(1, n.res[id] + speed / RES[id].months);
    if (n.res[id] >= 1 && n.id === s.player) { news(s, `研究「${RES[id].name}」が完了`, 'eco', 2, n.id); hist(s, `研究「${RES[id].name}」が完了`, 'research', id); }
  }
  for (const b of n.build) b.left--;
  for (const b of n.build.filter((x) => x.left <= 0)) {
    n.built[b.id] = (n.built[b.id] ?? 0) + 1;
    if (n.id === s.player) { news(s, `${provName(b.prov)}の${BLD[b.id].name}が完成`, 'eco', 2, n.id); hist(s, `${provName(b.prov)}の${BLD[b.id].name}が完成`, 'build', b.id); }
  }
  n.build = n.build.filter((x) => x.left > 0);
}

/** 独自設計の試作・評価（毎月）。終わると生産できる */
function designs(s: NationState) {
  for (const id in s.des ?? {}) {
    const d = s.des![id];
    if (d.st === 'ready') continue;
    if (--d.left > 0) { if (d.st === 'proto' && d.left <= 4) { d.st = 'eval'; if (d.by === s.player) news(s, `独自設計「${d.name}」の試作機が完成し、評価に入った`, 'war', 1, d.by); } continue; }
    d.st = 'ready'; touchArms();
    if (d.by === s.player) { news(s, `独自設計「${d.name}」の評価が終わり、量産できるようになった`, 'war', 2, d.by); hist(s, `独自設計「${d.name}」が量産可能に`, 'arms', id); }
  }
}

function closeLeader(s: NationState, why: string) {
  const L = s.leaders[s.leaders.length - 1], n = N(s, s.player);
  if (!L || L.to >= 0) return;
  L.to = s.m; L.why = why; L.gdp1 = n.gdp / n.priceLv; L.appr = n.approval;
  L.wars = s.wars.filter((w) => w.start >= L.from && w.sides.some((x) => x.id === n.id)).length;
  const years = Math.max(1, (L.to - L.from) / 12), g = Math.pow(Math.max(0.01, L.gdp1 / Math.max(1, L.gdp0)), 1 / years) - 1;
  L.title = L.wars && g < 0 ? '戦乱の指導者' : g > 0.04 ? '繁栄の指導者' : n.approval > 65 ? '国民に愛された指導者' : g < 0 ? '停滞の指導者' : L.wars === 0 && years >= 8 ? '平和の守り手' : '堅実な指導者';
}
export function changeLeader(s: NationState, why: string) {
  const n = N(s, s.player);
  closeLeader(s, why);
  n.leader = makeLeader(s, s.m);
  n.approval = clamp(52 + rnd(s) * 6, 0, 100);
  for (const mn of s.ministers) if (rnd(s) < 0.5) { mn.skill = 40 + rndInt(s, 45); mn.loyal = 40 + rndInt(s, 50); }
  s.leaders.push({ name: n.leader.name, from: s.m, to: -1, why: '', title: '', gdp0: n.gdp / n.priceLv, gdp1: n.gdp / n.priceLv, appr: n.approval, wars: 0 });
  hist(s, `${n.leader.name}が${n.name}の指導者に就任（${why}）`, 'leader');
  news(s, `${n.name}の新しい指導者に${n.leader.name}（${n.leader.party}）`, 'pol', 3, n.id);
}

function playerMonth(s: NationState) {
  const n = N(s, s.player), def = NDEF[n.id];
  // 選挙（戦時も行う）
  const term = TERM[n.gov];
  if (term && s.m >= n.nextElect) {
    n.nextElect = s.m + term;
    const vote = clamp(n.approval + (rnd(s) - 0.5) * 10, 0, 100);
    const win = vote >= 46;
    const fighting = warsOf(s, n.id).length;
    if (win) {
      s.ach.reelect ??= s.m;
      n.approval = clamp(n.approval + 3, 0, 100);
      hist(s, `選挙で与党が勝利（得票の目安 ${vote.toFixed(0)}%）`, 'leader');
      addPending(s, { kind: 'election', due: s.m + 99, title: '選挙の結果：政権を維持', body: [`与党が勝利しました（得票の目安 ${vote.toFixed(0)}%）。次の選挙は${term / 12}年後です。`, fighting ? '戦争の経緯と負担も争点になりました。' : `いちばんの争点は「${def.issue}」でした。`], opts: [{ k: 'ok', label: '政権を続ける' }] });
    } else {
      hist(s, `選挙で与党が敗北（得票の目安 ${vote.toFixed(0)}%）`, 'leader');
      addPending(s, { kind: 'election', due: s.m + 99, title: '選挙の結果：政権を失いました', body: [`与党は敗れました（得票の目安 ${vote.toFixed(0)}%）。${n.leader.name}は退任します。`, '指導者が代わっても、債務・条約・戦争はそのまま引き継がれます。'], opts: [{ k: 'successor', label: '次の政権の指導者として続ける', note: '新しい指導者で、同じ国の歴史を続ける' }, { k: 'records', label: '歴代の記録を見てから続ける' }], data: { lost: true } });
    }
  }
  if (s.m % 12 === 11) {
    n.leader.age++;
    if (n.leader.age >= 78 && rnd(s) < 0.15 && !s.pending.some((p) => p.kind === 'election')) { changeLeader(s, '高齢のため引退'); addPending(s, { kind: 'election', due: s.m + 99, title: '指導者の交代', body: ['前の指導者が高齢のため引退し、後継者が就任しました。'], opts: [{ k: 'ok', label: '続ける' }] }); }
  }
  // 政変（選挙のない政体で、安定度がとても低いとき）
  if (!term && n.stability < 18 && rnd(s) < 0.05) { changeLeader(s, '政変'); n.stability = 40; addPending(s, { kind: 'election', due: s.m + 99, title: '政変が起きました', body: ['安定度が下がり、政権が倒れました。新しい指導者が就任しました。'], opts: [{ k: 'ok', label: '続ける' }] }); }
  // 議会の停戦要求（疲弊が高い）
  if (n.exh > 70 && warsOf(s, n.id).length && s.m % 6 === 0) { n.approval = clamp(n.approval - 3, 0, 100); news(s, `${n.name}の議会と街頭で停戦を求める声が強まる（戦争疲弊 ${n.exh.toFixed(0)}）`, 'soc', 2, n.id); }
  // 出来事（1か月に1件まで）
  const dis = s.sandbox?.disasters ?? NDIFF[s.diff]?.dis ?? 1;
  const nearWar = activeWars(s).some((w) => !sideOf(w, n.id) && w.sides.some((x) => canReach(n.id, x.id)));
  if (!s.pending.length) for (const e of EVENTS) {
    if ((s.cd[`ev:${e.id}`] ?? 0) > s.m) continue;
    const p = e.cond === 'nearwar' ? (nearWar ? 0.03 : 0) : e.p * (e.cond ? 1 : dis);
    if (e.cond === 'unhappy' && n.happy > 45) continue;
    if (e.cond === 'calm' && (s.wd > 40 || warsOf(s, n.id).length)) continue;
    if (rnd(s) >= p) continue;
    setCd(s, `ev:${e.id}`, e.cool);
    addPending(s, { kind: 'disaster', due: s.m + 1, title: e.name, body: [e.body], opts: e.opts.map((o) => ({ k: o.k, label: o.label, note: `${o.note}${o.cost ? `${o.note ? '・' : ''}費用はGDPの${(o.cost * 100).toFixed(1)}%` : ''}` })), data: { ev: e.id } });
    news(s, `${n.name}で${e.name}`, 'soc', 3, n.id);
    break;
  }
  // 委任した閣僚の仕事（宣戦・参戦・条約の破棄・領土の譲渡・降伏は決して行わない）
  const fin = s.ministers.find((x) => x.post === '財務');
  if (fin?.deleg && s.m % 12 === 0) {
    for (let i = 0; i < 20; i++) {
      const bal = (revenueYear(s, n).total - spendYear(n)) / n.gdp;
      if (bal >= -0.025) break;
      for (const b of BUDGETS) if (b.k !== 'defense') n.bud[b.k] = clamp(n.bud[b.k] * 0.99, b.ref * 0.4, b.ref * 2);
    }
  }
  // 代表国民：政策や事件と暮らしのつながりを記録する
  citizens(s, n);
}

function citizens(s: NationState, n: Nation) {
  const once = (c: NationState['citizens'][0], key: string, t: string, cause: string) => {
    if ((s.cd[`cz:${c.id}:${key}`] ?? -1) > s.m) return;
    s.cd[`cz:${c.id}:${key}`] = s.m + 36;
    c.log.push({ m: s.m, t, cause });
    if (c.log.length > 30) c.log.shift();
  };
  for (const c of s.citizens) {
    c.view = clamp(c.view + (n.approval - c.view) * 0.08 + (rnd(s) - 0.5) * 3, 1, 99);
    if (s.m % 12 === 11) c.age++;
    const prov = provsOf(n.id)[c.region];
    if (n.mob >= 1 && c.job === '予備役の会社員') { once(c, 'mob', '予備役として召集され、家計の収入が3割減った', n.mob === 2 ? '総動員' : '部分動員'); c.view = clamp(c.view - 0.5, 1, 99); }
    if (s.owner[prov] === n.id && (s.ctrl[prov] !== n.id || s.dmg[prov] > 30)) once(c, 'evac', `${provName(prov)}から家族で避難した${c.job === '学生' || c.family.includes('子ども') ? '。子どもは避難先の学校に転校した' : ''}`, s.ctrl[prov] !== n.id ? `${provName(prov)}の占領` : '戦闘による被害');
    if (n.recon && s.dmg[prov] < 10 && (s.cd[`cz:${c.id}:evac`] ?? -1) > 0) once(c, 'back', `復興が進み、${provName(prov)}に戻って再就職した`, '復興');
    if (n.unemp > 0.09 && c.job === '会社員' && rnd(s) < 0.02) once(c, 'job', '勤め先の人員削減で職を失った', `失業率 ${(n.unemp * 100).toFixed(1)}%`);
    if (n.pol.freeuni !== undefined && c.job === '学生') once(c, 'uni', '授業料がなくなり、進学をあきらめずにすんだ', '大学の無償化');
    if (n.infl > 0.07) once(c, 'price', '食料品と光熱費の値上がりで、貯金を取り崩している', `物価上昇 ${(n.infl * 100).toFixed(1)}%`);
    if (n.tax.cons > 0.15 && c.income < NDEF[n.id].pc * 1e4 * 0.8) once(c, 'tax', '消費税の負担が重く、買い物を減らした', `消費税 ${(n.tax.cons * 100).toFixed(0)}%`);
    if (n.pol.voc !== undefined && c.job === '工場の技能工' && n.res.ind1 >= 1) once(c, 'voc', '工場の自動化で配置換えになったが、職業訓練を受けて転職できた', '工場の自動化と職業訓練');
  }
}

function record(s: NationState) {
  const n = N(s, s.player);
  const row: StatRow = { m: s.m, gdp: n.gdp / n.priceLv, pop: n.pop, tre: n.treasury, debt: n.debt, appr: n.approval, happy: n.happy, unemp: n.unemp, infl: n.infl, wt: s.wd, wcost: n.fin.parts['exp:war'] ?? 0, exh: n.exh, rev: n.fin.rev, exp: n.fin.exp };
  s.stats.push(row);
  if (s.stats.length > 240) s.stats.shift();
  if (s.m % 12 === 11) {
    s.statsY.push(row);
    // 長期：300年を超えた古い分は10年ごとに間引く
    if (s.statsY.length > 400) s.statsY = s.statsY.filter((r, i) => i >= s.statsY.length - 300 || Math.floor(r.m / 12) % 10 === 9);
    const wg = worldGdp(s) || 1, ns = alive(s), tp = ns.reduce((a, x) => a + power(s, x), 0) || 1;
    const all: Record<string, number> = {}, tpop = ns.reduce((a, q) => a + q.pop, 0) || 1;
    for (const x of ns) all[x.id] = Math.round(((x.gdp / wg) * 50 + (power(s, x) / tp) * 30 + x.tech * 0.02 + (x.pop / tpop) * 10) * 100) / 100;
    // 194か国すべてを毎年残すとセーブが大きくなるので、上位30か国と自国だけ残す
    const r: Record<string, number> = {};
    for (const [id, v] of Object.entries(all).sort((p, q) => q[1] - p[1]).slice(0, 30)) r[id] = v;
    r[s.player] = all[s.player] ?? 0;
    s.rank.push({ y: Math.floor(s.m / 12) + 1, r });
    if (s.rank.length > 150) s.rank = s.rank.filter((q, i) => i >= s.rank.length - 100 || q.y % 10 === 0);
    const L = s.leaders[s.leaders.length - 1];
    if (L) { L.gdp1 = n.gdp / n.priceLv; L.appr = n.approval; }
  }
}

function achievements(s: NationState) {
  const n = N(s, s.player), a = s.ach;
  const set = (id: string, cond: boolean) => { if (cond && a[id] === undefined) { a[id] = s.m; const d = ACHIEVEMENTS.find((x) => x.id === id); if (d) news(s, `実績を達成：${d.name}`, 'pol', 2, n.id); } };
  const y = (s.m + 1) / 12;
  set('year1', y >= 1); set('year10', y >= 10); set('year50', y >= 50); set('year100', y >= 100);
  const lastWar = Math.max(-1, ...s.wars.filter((w) => w.sides.some((x) => x.id === n.id)).map((w) => w.end ?? s.m));
  set('peace50', s.m - Math.max(0, lastWar) >= 600);
  if (s.m % 12 === 11 && s.stats.length >= 12) { const yr = s.stats.slice(-12); set('surplus', yr.reduce((q, r) => q + r.rev - r.exp, 0) > 0); }
  set('debt60', NDEF[n.id].debt > 1 && n.debt / n.gdp <= 0.6);
  set('unemp3', n.unemp <= 0.03); set('happy80', n.happy >= 80); set('appr75', n.approval >= 75);
  set('gdp2', n.gdp / n.priceLv >= NDEF[n.id].pop * 1e4 * NDEF[n.id].pc * 1e4 * 2);
  set('research5', Object.values(n.res).filter((v) => v >= 1).length >= 5);
  set('calm', s.wd < 10);
  set('rebuilt', !!s.wars.some((w) => w.end !== null && w.sides.some((x) => x.id === n.id)) && avgDmg(s, n.id) <= 0 && reconRate(s, n) >= 0.99);
  const last = s.rank[s.rank.length - 1];
  if (last) set('top3', Object.entries(last.r).sort((p, q) => q[1] - p[1]).slice(0, 3).some(([id]) => id === n.id));
  if (s.tlog.some((t) => (t.a === n.id || t.b === n.id) && t.bi[1] >= 60)) { const other = alive(s).some((o) => o.id !== n.id && s.tlog.some((t) => (t.a === n.id && t.b === o.id || t.b === n.id && t.a === o.id) && t.bi[1] >= 60) && bi(s, n.id, o.id) < 20); set('detente', other); }
}

function resolvePending(sim: NationSim, p: Pending, k: string): Res {
  const s = sim.s, me = s.player, n = N(s, me);
  const w = p.war !== undefined ? s.wars.find((x) => x.id === p.war) : undefined;
  switch (p.kind) {
    case 'wardecl': {
      if (!w || w.end !== null) return ok('戦争はすでに終わっています');
      const st = sideOf(w, me)!;
      if (k === 'emergency') { if (n.mobTo < 1) setMobilization(s, me, 1); st.stance = 'hold'; return ok('緊急予算を組み、部分動員を発令しました'); }
      if (k === 'protect') { st.stance = 'defend'; pay(n, n.gdp * 0.001, 'protect'); n.exh = clamp(n.exh - 3, 0, 100); return ok('国民保護を優先し、防衛に徹します'); }
      const r = proposePeace(s, w, me, 'truce');
      return { ok: true, msg: r.msg, why: r.why };
    }
    case 'allycall': {
      if (!w || w.end !== null) return ok('戦争はすでに終わっています');
      const d = p.data as { side: 'atk' | 'def'; kind: string };
      allyRespond(s, w, me, p.from!, d.side, k as AllyAct, d.kind, 'プレイヤーの判断');
      return ok({ join: '参戦しました', support: '経済支援を送りました', neutral: '中立を表明しました', refuse: '要請を拒否しました' }[k] ?? '回答しました');
    }
    case 'ultimatum': {
      const d = p.data as { d: Demand; prov: number }, a = p.from!;
      if (k === 'accept') { acceptUltimatum(s, a, me, d.d, d.prov); return ok('要求を受け入れました'); }
      if (k === 'talk') {
        const pr = clamp(0.35 + (n.leader.skill.dip - 50) / 150 + mods(s, n).dip / 80 + s.op[s.nations.indexOf(N(s, a))][s.nations.indexOf(n)] / 300, 0.1, 0.85);
        if (rnd(s) < pr) {
          applyTension(s, { id: `ulttalk:${a}:${me}:${s.m}`, kind: 'summit', a, b: me, note: `${n.name}が首脳会談で最後通告を取り下げさせた` });
          addOp(s, a, me, 6); s.ach.avert ??= s.m;
          if (s.tut) s.tut.done = true;
          news(s, `${n.name}と${nm(s, a)}が首脳会談。最後通告は取り下げられ、危機は回避された`, 'dip', 3, me);
          hist(s, `${nm(s, a)}の最後通告を交渉で取り下げさせた`, 'dip');
          return { ok: true, msg: `交渉が実り、最後通告は取り下げられました（成功の見込み ${(pr * 100).toFixed(0)}%）` };
        }
        setCd(s, `ultrej:${a}:${me}`, 12);
        hist(s, `${nm(s, a)}との交渉が決裂（最後通告は拒否した扱い）`, 'dip');
        return { ok: false, msg: `交渉は決裂しました（成功の見込みは ${(pr * 100).toFixed(0)}% でした）。相手は開戦の口実を得ました` };
      }
      setCd(s, `ultrej:${a}:${me}`, 12);
      n.approval = clamp(n.approval + 2, 0, 100);
      hist(s, `${nm(s, a)}の最後通告を拒否`, 'dip');
      return ok('最後通告を拒否しました');
    }
    case 'peace': {
      if (!w || w.end !== null) return ok('戦争はすでに終わっています');
      const d = (p.data ?? {}) as { kind?: string; terms?: PeaceTerms; expire?: boolean };
      const foe = p.from!;
      if (d.expire) {
        if (k === 'resume') { w.truce = null; news(s, `${w.name}：停戦の期限が切れ、戦闘が再開`, 'war', 2); return ok('戦闘を再開しました'); }
        const v = peaceWill(s, w, foe, emptyTerms());
        if (k === 'extend') { if (v.v >= TUNE.truceAt - 8) { startTruce(s, w); return ok('停戦を延長しました'); } w.truce = null; return { ok: false, msg: `${nm(s, foe)}が延長に応じず、戦闘が再開しました`, why: v.why }; }
        if (v.v >= TUNE.peaceAt) { endWar(s, w, emptyTerms(), '白紙講和'); s.ach.peace ??= s.m; return ok('白紙の講和が成立しました'); }
        if (v.v >= TUNE.truceAt - 8) { startTruce(s, w); return { ok: false, msg: `${nm(s, foe)}は講和には応じませんでしたが、停戦の延長には応じました`, why: v.why }; }
        w.truce = null; return { ok: false, msg: `${nm(s, foe)}が講和に応じず、戦闘が再開しました`, why: v.why };
      }
      if (k === 'reject') { hist(s, `${w.name}：${nm(s, foe)}の申し入れを拒否`, 'peace', String(w.id)); return ok('申し入れを拒否しました'); }
      if (d.kind === 'truce') { startTruce(s, w); return ok('一時停戦が成立しました'); }
      if (d.kind === 'surrender') { const t = k === 'white' ? emptyTerms() : demandTerms(s, w, me); endWar(s, w, t, k === 'white' ? '白紙講和' : `${nm(s, foe)}の降伏`); s.ach.peace ??= s.m; return ok('戦争が終わりました'); }
      const t = d.kind === 'terms' && d.terms ? d.terms : emptyTerms();
      if (!endWar(s, w, t, d.kind === 'terms' ? '条件付き講和' : '白紙講和')) return no('条件を実行できませんでした');
      s.ach.peace ??= s.m;
      return ok('講和が成立しました');
    }
    case 'treaty': {
      const kind = (p.data as { kind: TreatyKind }).kind;
      if (k === 'accept') { signTreaty(s, p.from!, me, kind); return ok('条約を結びました'); }
      addOp(s, p.from!, me, -3);
      return ok('提案を断りました');
    }
    case 'election': {
      if ((p.data as { lost?: boolean } | undefined)?.lost) changeLeader(s, '選挙での敗北');
      return ok(k === 'records' ? '新しい指導者で続けます。記録は「統計・歴史」で見られます' : '続けます');
    }
    case 'disaster': {
      const e = EVT[(p.data as { ev: string }).ev], o = e?.opts.find((x) => x.k === k);
      if (!o) return ok('');
      if (o.cost) pay(n, o.cost * n.gdp, 'event');
      const f = o.fx;
      n.approval = clamp(n.approval + (f.appr ?? 0), 0, 100); n.happy = clamp(n.happy + (f.happy ?? 0), 0, 100); n.stability = clamp(n.stability + (f.stab ?? 0), 0, 100);
      n.growth += f.growth ?? 0; n.infl += f.infl ?? 0; n.unemp = clamp(n.unemp + (f.unemp ?? 0), 0.01, 0.4); n.health = clamp(n.health + (f.health ?? 0), 0, 100);
      if (f.pop) n.pop *= 1 + f.pop;
      if (f.rev) earn(n, n.gdp * f.rev * 3, 'event');
      if (f.dip) for (const c of alive(s)) if (c.id !== me) addOp(s, c.id, me, f.dip / 2);
      if (f.dmg) { const ps = provsOf(me).filter((q) => s.owner[q] === me); if (ps.length) { const q = ps[rndInt(s, ps.length)]; s.dmg[q] = clamp(s.dmg[q] + f.dmg, 0, 100); } }
      hist(s, `${e.name}：${o.label}`, 'event', e.id);
      return ok(`「${o.label}」を実行しました`);
    }
    case 'fallen': return ok('');
    default: return ok('');
  }
}
export { ymLabel, leaderOf };
