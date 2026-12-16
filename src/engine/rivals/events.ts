// ライバルからの出来事（40種類）。既存の判断カードの仕組み（decide.ts）に「ライバル」の分類で出す。
// 各出来事は：発生条件（find）・対象の人物・発生の理由・選択肢（必要な金額・メリット・デメリット）・期限・結果（短期）・
// 記憶と関係への影響（長期）・再発生の間隔（cool）を持つ。文章だけ変えた同じ出来事は作らない（効果と条件がそれぞれ違う）。
// プレイヤーが持っていない会社・不動産についての出来事は出さない（条件で必ず確かめる）
import type { DChoice } from '../decide';
import type { Firm } from '../firm/types';
import { FIRM_IND } from '../firm/industries';
import type { SectorId } from '../types';
import type { RCore } from './core';
import { clamp, man, sur } from './core';
import { bizEquity, rEarn, rPay, sheet } from './accounting';
import { bump, bumpRR } from './relationship';
import { say } from './speech';
import { pickStocks } from './strategy';
import { regionName, typeName } from './estate';
import type { RBiz, Rival } from './types';

export type EvCat = 'friend' | 'compete' | 'biz' | 'crisis';
export const EVCAT_NAME: Record<EvCat, string> = { friend: '友好', compete: '競争', biz: '経営', crisis: '危機・人生' };
export interface EvCard { title: string; why: string; now: string; impact: string; choices: DChoice[]; advice: string; icon?: string; go?: { path: string; label: string }; major?: boolean }
export interface EvOut { ok: boolean; text: string; tone: 'pos' | 'neg' | 'neu' }
type Data = Record<string, number | string>;
export interface EvDef {
  id: string; no: number; cat: EvCat; name: string;
  /** 再発生の間隔（日。同じ人物ごと） */
  cool: number;
  /** 回答の期限（日） */
  until: number;
  /** 期限切れのときの選択（何もしない側） */
  dflt: string;
  /** 発生の重み */
  w: number;
  find(core: RCore, x: Ctx): { r: Rival; d?: Data } | null;
  card(core: RCore, r: Rival, d: Data): EvCard;
  run(core: RCore, r: Rival, d: Data, choice: string): EvOut;
}
export interface Ctx { firm?: Firm; sec?: SectorId; nw: number; cash: number; active: Rival[] }

const ok = (text: string, tone: EvOut['tone'] = 'pos'): EvOut => ({ ok: true, text, tone });
const ng = (text: string): EvOut => ({ ok: false, text, tone: 'neg' });
const C = (id: string, label: string, pros: string[], cons: string[], extra: Partial<DChoice> = {}): DChoice => ({ id, label, pros, cons, ...extra });
const none = (label = '何もしない') => C('no', label, ['費用がかからない'], ['関係は変わらないか、少し冷える']);
const pickOne = <T,>(core: RCore, xs: T[]): T | null => (xs.length ? xs[Math.floor(core.rnd() * xs.length)] : null);
const live = (r: Rival) => r.biz.filter((b) => b.st !== 'closed');
const ownBiz = (r: Rival) => live(r).filter((b) => b.own >= 0.5);
const firmSec = (f?: Firm): SectorId | undefined => (f ? FIRM_IND[f.ind]?.sector as SectorId : undefined);
const cashOk = (core: RCore, amt: number) => (core.g.s.cash >= amt ? undefined : `現金が足りません（現金 ${man(core.g.s.cash)}）`);
const said = (r: Rival, k: Parameters<typeof say>[1], x?: string) => `${r.nm}「${say(r, k, x)}」`;
const bizOf = (r: Rival, id: string | number | undefined) => r.biz.find((b) => b.id === id);

/** プレイヤーへの小口の融資（ライバルから）を作る */
function lendToPlayer(core: RCore, r: Rival, amt: number, rate: number, label: string): boolean {
  if (!rPay(r, amt)) return false;
  core.g.earnCash(amt, 'rival', label);
  core.st.pdebt.push({ id: `D${core.st.nid++}`, rid: r.id, bal: amt, rate, pay: Math.ceil(amt / 24), miss: 0, d: core.day });
  return true;
}
/** 共同事業（プレイヤーとライバルが出資） */
function makeJv(core: RCore, r: Rival, mine: number, theirs: number, sec: SectorId, nm: string): RBiz | null {
  if (!rPay(r, theirs)) return null;
  if (!core.g.payCash(mine, 'rival', `${nm}に出資`)) { rEarn(r, theirs); return null; }
  const tot = mine + theirs;
  const b: RBiz = { id: `${r.id}B${core.st.nid++}`, nm, sec, kind: 'jv', rev: tot * 0.8, mg: -0.02, g: 0.22, own: theirs / tot, pOwn: mine / tot, xo: [], cash: tot * 0.7, debt: 0, emp: Math.max(2, Math.round(tot / 1e7)), d: core.day, st: 'run', val: tot, rh: [], fd: r.id, pCost: mine };
  r.biz.push(b);
  if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner');
  r.rel.deals++; r.rel.coop++;
  core.st.ach.jv = (core.st.ach.jv ?? 0) + 1;
  return b;
}

export const EVENTS: EvDef[] = [
  // ======================= 友好 =======================
  { id: 'dinner', no: 1, cat: 'friend', name: '食事への招待', cool: 120, until: 10, dflt: 'no', w: 3,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.rel.like >= 15 || (r.rel.comp >= 40 && r.rel.n > 0))); return r ? { r } : null; },
    card: (core, r) => ({ title: `${r.nm}から食事の誘い`, icon: 'users', why: `${r.title}の${r.nm}が、あなたを食事に誘っています。${r.rel.comp >= 50 ? '競争相手として気になっているようです' : '親しくなりたいようです'}`, now: `関係：好感度 ${Math.round(r.rel.like)}・信頼 ${Math.round(r.rel.trust)}`, impact: '参加すると親しくなり、相手の考えを知る機会が増えます',
      choices: [C('go', '参加する', ['好感度・信頼が上がる', '相手の情報が少し分かる'], ['特になし']), C('no', '断る', ['時間を自分のことに使える'], ['好感度が少し下がる'])], advice: '関係を作っておくと、のちの共同事業や融資の話が通りやすくなります' }),
    run: (core, r, _d, ch) => { if (ch === 'go') { r.rel.n++; r.rel.last = core.day; bump(core, r, { like: 9, trust: 4 }, '食事の誘いに応じてくれた', 'dinnerInv'); r.rel.intel = Math.max(r.rel.intel, 1) as Rival['rel']['intel']; return ok(said(r, 'dinnerOk')); } bump(core, r, { like: -3 }, '食事の誘いを断られた'); return ok('誘いを断りました', 'neu'); } },
  { id: 'tip', no: 2, cat: 'friend', name: '投資情報の共有', cool: 90, until: 10, dflt: 'no', w: 3,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.rel.like >= 30 && r.pos.length > 0)); return r ? { r } : null; },
    card: (core, r) => { const t = pickStocks(core, r, 1, new Set())[0]; const c = t ? core.g.company(t.c.cid) : undefined; return { title: `${r.nm}が注目銘柄を教えてくれた`, icon: 'advisor', why: `${r.nm}が「最近${c?.name ?? 'ある銘柄'}を調べている」と話しています`, now: c ? `${c.name}（${c.ticker}）株価 ${Math.round(c.price).toLocaleString()}円` : '', impact: 'あくまで相手の意見です。将来の値動きを保証するものではありません', go: c ? { path: `/stock/${c.id}`, label: '銘柄を見る' } : undefined,
      choices: [C('thanks', '礼を言って参考にする', ['好感度が上がる'], ['相手の見立てが外れることもある']), C('share', '自分の注目銘柄も教える', ['信頼が大きく上がる'], ['相手との競争意識が上がる']), C('no', '聞き流す', ['自分の判断を保てる'], ['好感度が少し下がる'])], advice: '情報は自分でも確かめましょう。相手の得意分野かどうかも判断の材料です' }; },
    run: (core, r, _d, ch) => { if (ch === 'thanks') { bump(core, r, { like: 4 }, '情報を喜んでくれた', 'tip'); return ok(said(r, 'info', '自分で確かめて')); } if (ch === 'share') { bump(core, r, { trust: 8, comp: 4 }, '情報を交換した', 'tip'); r.rel.coop++; return ok('情報を交換しました'); } bump(core, r, { like: -2 }, '話を聞き流された'); return ok('聞き流しました', 'neu'); } },
  { id: 'jvOffer', no: 3, cat: 'friend', name: '共同事業の提案', cool: 240, until: 15, dflt: 'no', w: 2,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.st === 'active' && r.rel.trust >= 40 && r.cash > x.nw * 0.05 && x.cash > 2e6)); return r ? { r, d: { amt: Math.max(1e6, Math.round(Math.min(x.cash * 0.2, r.cash * 0.3) / 1e5) * 1e5), sec: r.fav[0] } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}から共同事業の提案`, icon: 'handshake', why: `${r.nm}が${String(d.sec)}の分野で新しい事業を一緒に始めないかと持ちかけています`, now: `出資の目安：あなた ${man(Number(d.amt))}・相手も同じくらい`, impact: '出資した分だけ事業の持分を持ちます。事業が伸びれば配当、失敗すれば出資金を失います',
      choices: [C('yes', '出資して始める', ['事業の持分と配当', '相手との信頼が大きく上がる'], ['出資金は自由に引き出せない', '失敗すると失う'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('half', '半額で参加する', ['リスクを抑えられる'], ['持分は小さい'], { cost: man(Number(d.amt) / 2), disabled: cashOk(core, Number(d.amt) / 2) }), C('no', '断る', ['現金を残せる'], ['好感度が下がる'])], advice: '事業の業界の勢いと、相手の経営能力を確かめましょう。分散のため、資産の一部にとどめるのが無難です' }),
    run: (core, r, d, ch) => { if (ch === 'no') { bump(core, r, { like: -4 }, '共同事業を断られた'); return ok('提案を断りました', 'neu'); } const mine = ch === 'half' ? Number(d.amt) / 2 : Number(d.amt); const b = makeJv(core, r, Math.floor(mine), Math.floor(Math.min(r.cash * 0.4, Number(d.amt))), (d.sec as SectorId) ?? r.fav[0], `${sur(r)}・あなたの共同事業`); if (!b) return ng('資金が足りず始められませんでした'); bump(core, r, { like: 8, trust: 10 }, '共同事業を始めた', 'jv'); core.remember(r, 'jv', 'あなたと共同事業を始めた', 3, b.id); return ok(`共同事業を始めました（あなたの持分 ${(b.pOwn * 100).toFixed(0)}%）`); } },
  { id: 'vcIntro', no: 4, cat: 'friend', name: '未上場企業の紹介', cool: 120, until: 12, dflt: 'no', w: 2,
    find: (core, x) => { const vc = core.g.vc; if (!vc) return null; const open = vc.openRounds(); if (!open.length) return null; const r = pickOne(core, x.active.filter((r) => (r.style === 'venture' || r.vc.length > 0) && r.rel.like >= 20)); if (!r) return null; const v = pickOne(core, open); return v ? { r, d: { vid: v.id, nm: v.n } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}が未上場の${String(d.nm)}を紹介`, icon: 'rocket', why: `${r.nm}が「${String(d.nm)}は面白い会社だ」と紹介してくれました。いま資金を募集しています`, now: '募集の条件は会社の画面で確かめられます', impact: 'ベンチャー投資は多くが失敗し、一部が大きく成功します。紹介は成功の保証ではありません', go: { path: `/venture/c/${String(d.vid)}`, label: '会社を見る' },
      choices: [C('see', '会社を詳しく見る', ['評価額・調査を確かめて判断できる'], [], { go: `/venture/c/${String(d.vid)}` }), C('thanks', '礼を言う', ['好感度・信頼が上がる'], ['特になし']), C('no', '興味がないと伝える', ['正直に伝えられる'], ['好感度が少し下がる'])], advice: '紹介者がその会社に出資しているかも確かめましょう。利害が一致しているとは限りません' }),
    run: (core, r, _d, ch) => { if (ch === 'thanks' || ch === 'see') { bump(core, r, { like: 4, trust: 3 }, '紹介を喜んでくれた', 'vcIntro'); return ok('紹介に礼を言いました'); } bump(core, r, { like: -2 }, '紹介を断られた'); return ok('断りました', 'neu'); } },
  { id: 'propIntro', no: 5, cat: 'friend', name: '優良物件の紹介', cool: 120, until: 12, dflt: 'no', w: 2,
    find: (core, x) => { const m = core.g.s.estate?.market ?? []; const ps = m.filter((p) => !p.owned && p.ask <= x.cash * 4 && p.ask >= 3e6); if (!ps.length) return null; const r = pickOne(core, x.active.filter((r) => (r.style === 'estate' || r.prop.length > 0) && r.rel.like >= 15)); if (!r) return null; const p = ps.sort((a, b) => b.rentBase * b.units / b.ask - a.rentBase * a.units / a.ask)[0]; return { r, d: { pid: p.id, nm: p.name, ask: p.ask } }; },
    card: (core, r, d) => ({ title: `${r.nm}が売り物件を紹介`, icon: 'building', why: `${r.nm}が「${String(d.nm)}は家賃の割に安い」と教えてくれました`, now: `販売価格 ${man(Number(d.ask))}`, impact: '買うかどうかは物件の画面で決められます。利回り・空室・ローンの金利を確かめましょう', go: { path: `/estate/p/${String(d.pid)}`, label: '物件を見る' },
      choices: [C('see', '物件を見る', ['条件を確かめて判断できる'], [], { go: `/estate/p/${String(d.pid)}` }), C('thanks', '礼を言う', ['好感度が上がる'], ['特になし']), C('no', '今は買わないと伝える', ['正直に伝えられる'], ['特になし'])], advice: '紹介でも、表面利回りではなく経費とローン返済の後の手取りで判断しましょう' }),
    run: (core, r, _d, ch) => { if (ch !== 'no') bump(core, r, { like: 4, trust: 2 }, '物件の紹介を喜んでくれた', 'propIntro'); return ok(ch === 'no' ? '断りました' : '紹介に礼を言いました', 'neu'); } },
  { id: 'talent', no: 6, cat: 'friend', name: '優秀な人材の紹介', cool: 180, until: 12, dflt: 'no', w: 2,
    find: (core, x) => { if (!x.firm) return null; const r = pickOne(core, x.active.filter((r) => r.rel.like >= 25 && ownBiz(r).length > 0)); return r ? { r, d: { fid: x.firm.id, fee: Math.round(Math.max(1e6, (x.firm.execPay ?? 1e6) * 0.5)) } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); return { title: `${r.nm}が経営幹部の候補を紹介`, icon: 'users', why: `${r.nm}の知り合いの経験豊富な人物が、${f?.name ?? 'あなたの会社'}に興味を持っています`, now: `採用の費用（紹介料・支度金）は会社の現金から ${man(Number(d.fee))}`, impact: '採用すると会社の内部管理と社員の士気が上がります（効果は1年ほど続く）',
      choices: [C('hire', '採用する', ['管理体制 +4・士気 +3'], ['会社の現金が減る'], { cost: man(Number(d.fee)), disabled: f && f.cash < Number(d.fee) ? '会社の現金が足りません' : undefined }), C('no', '見送る', ['費用がかからない'], ['好感度が少し下がる'])], advice: '会社が成長期で人手が足りないなら、採用の効果は大きくなります' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); if (ch !== 'hire' || !f) { bump(core, r, { like: -1 }, '紹介を断られた'); return ok('見送りました', 'neu'); } if (f.cash < Number(d.fee)) return ng('会社の現金が足りません'); f.cash -= Number(d.fee); f.today.extra -= Number(d.fee); f.gov = clamp(f.gov + 4, 0, 100); f.morale = clamp(f.morale + 3, 0, 100); core.g.firm.note(f, `${r.nm}の紹介で経営幹部を採用（管理体制 +4・士気 +3）`, 'pos'); bump(core, r, { like: 5, trust: 4 }, '紹介した人材を採用してくれた', 'talent'); return ok(`${f.name}に経営幹部を迎えました`); } },
  { id: 'aidOffer', no: 7, cat: 'friend', name: '資金援助の申し出', cool: 240, until: 10, dflt: 'no', w: 3,
    find: (core, x) => { const tight = x.cash < 3e5 || (x.firm && x.firm.cash < 0); if (!tight) return null; const r = pickOne(core, x.active.filter((r) => (r.rel.owe >= 30 || r.rel.like >= 50) && r.cash > 2e6)); return r ? { r, d: { amt: Math.round(Math.min(r.cash * 0.15, Math.max(1e6, x.nw * 0.2)) / 1e4) * 1e4 } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}から資金の援助の申し出`, icon: 'coins', why: `あなたの資金繰りが苦しいと聞いた${r.nm}が、${r.rel.owe >= 30 ? '以前の恩を返したいと' : '友人として'}低い金利で貸すと申し出ています`, now: `貸してくれる額 ${man(Number(d.amt))}・年1%・24回で返済`, impact: '受けると現金が増え、毎月返済します。返済が滞ると信頼を失います',
      choices: [C('yes', 'ありがたく借りる', ['低い金利で資金が得られる'], ['毎月の返済が増える']), C('no', '気持ちだけ受け取る', ['借金が増えない'], ['特になし'])], advice: '返済の見通しが立つなら、条件の良い資金は助けになります' }),
    run: (core, r, d, ch) => { if (ch !== 'yes') { bump(core, r, { like: 2 }, '申し出に礼を言われた'); return ok('気持ちだけ受け取りました', 'neu'); } if (!lendToPlayer(core, r, Number(d.amt), 1, `${r.nm}からの借入（援助）`)) return ng(`${r.nm}の資金が足りませんでした`); bump(core, r, { trust: 4, owe: -15 }, '援助を受けてくれた', 'aidOffer'); core.st.ach.favor = (core.st.ach.favor ?? 0) + (r.rel.owe >= 15 ? 1 : 0); return ok(`${man(Number(d.amt))}を借りました（年1%）。${said(r, 'favor')}`); } },
  { id: 'allyOffer', no: 8, cat: 'friend', name: '業務提携の提案', cool: 240, until: 15, dflt: 'no', w: 2,
    find: (core, x) => { if (!x.firm) return null; const r = pickOne(core, x.active.filter((r) => r.rel.trust >= 35 && ownBiz(r).length > 0 && !ownBiz(r).some((b) => b.ally))); return r ? { r, d: { fid: x.firm.id, bid: ownBiz(r)[0].id } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); const b = bizOf(r, d.bid); return { title: `${r.nm}から業務提携の提案`, icon: 'handshake', why: `${b?.nm ?? '相手の会社'}と${f?.name ?? 'あなたの会社'}で、販売や仕入れを協力したいという提案です`, now: `相手の会社の売上 約${man(b?.rev ?? 0)}`, impact: '提携すると、あなたの会社の売上が半年ほど少し伸び（+3%）、知名度も上がります',
      choices: [C('yes', '提携する', ['売上 +3%（半年）・知名度 +2'], ['相手の競争力も上がる']), C('no', '断る', ['単独の方針を保てる'], ['好感度が下がる'])], advice: '同じ顧客を取り合う関係でなければ、提携の利点は大きくなります' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); const b = bizOf(r, d.bid); if (ch !== 'yes' || !f || !b) { bump(core, r, { like: -3 }, '提携を断られた'); return ok('断りました', 'neu'); } b.ally = core.day; core.g.firm.fxAdd(f, 'rev', 1.03, 120, `${r.nm}との業務提携`); f.brand = clamp(f.brand + 2, 0, 100); if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner'); r.rel.coop++; bump(core, r, { like: 6, trust: 8 }, '業務提携を結んだ', 'ally'); return ok(`${b.nm}と業務提携を結びました`); } },
  { id: 'abroad', no: 9, cat: 'friend', name: '海外進出への誘い', cool: 360, until: 15, dflt: 'no', w: 1.5,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.nat !== 'JP' && r.rel.like >= 20 && r.cash > 5e7 && x.cash > 5e6)); return r ? { r, d: { amt: Math.round(Math.min(x.cash * 0.15, 1e9) / 1e5) * 1e5 } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}から海外での合弁事業の誘い`, icon: 'globe', why: `${r.nm}が、母国（${r.nat}）の市場で一緒に事業を始めないかと誘っています`, now: `出資の目安 ${man(Number(d.amt))}（相手は同額以上を出す）`, impact: '海外の景気と為替の影響を受ける合弁事業の持分を持ちます',
      choices: [C('yes', '合弁に出資する', ['海外の成長を取り込める', '相手との信頼が上がる'], ['為替・現地の景気のリスク'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('no', '見送る', ['リスクを避けられる'], ['好感度が少し下がる'])], advice: '海外の事業は国内より読みにくいので、出資は資産の一部にとどめましょう' }),
    run: (core, r, d, ch) => { if (ch !== 'yes') { bump(core, r, { like: -2 }, '誘いを断られた'); return ok('見送りました', 'neu'); } const b = makeJv(core, r, Number(d.amt), Math.floor(Math.min(r.cash * 0.3, Number(d.amt) * 1.5)), r.fav[0], `${sur(r)}・あなたの海外合弁`); if (!b) return ng('資金が足りませんでした'); b.g += 0.05; bump(core, r, { like: 7, trust: 8 }, '海外の合弁を始めた', 'abroad'); return ok(`海外の合弁事業に出資しました（持分 ${(b.pOwn * 100).toFixed(0)}%）`); } },
  { id: 'advice', no: 10, cat: 'friend', name: '経営アドバイス', cool: 180, until: 10, dflt: 'no', w: 2,
    find: (core, x) => { if (!x.firm) return null; const r = pickOne(core, x.active.filter((r) => r.ab.mgmt >= 70 && r.rel.like >= 25 && r.age >= 40)); return r ? { r, d: { fid: x.firm.id } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); return { title: `${r.nm}から経営の助言`, icon: 'advisor', why: `経験豊富な${r.nm}が、${f?.name ?? 'あなたの会社'}の経営について話してくれるそうです`, now: `相手の経営能力 ${r.ab.mgmt}`, impact: '助言を受けると、会社の原価が半年ほど少し下がります（-2%）。何度か教わると師弟の関係になります',
      choices: [C('learn', '教えを請う', ['原価 -2%（半年）', '師弟の関係に近づく'], ['特になし']), C('no', '自分のやり方でやる', ['方針を守れる'], ['好感度が少し下がる'])], advice: '経験者の助言は、自分にない視点を得る機会です' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); if (ch !== 'learn' || !f) { bump(core, r, { like: -2 }, '助言を断られた'); return ok('断りました', 'neu'); } core.g.firm.fxAdd(f, 'cost', 0.98, 120, `${r.nm}の助言`); core.st.ach['mentor:' + r.id] = (core.st.ach['mentor:' + r.id] ?? 0) + 1; if (core.st.ach['mentor:' + r.id] >= 2 && !r.rel.tags.includes('mentor')) r.rel.tags.push('mentor'); bump(core, r, { like: 6, trust: 6 }, '助言を聞いてくれた', 'advice'); return ok(`${r.nm}の助言を取り入れました（原価 -2%）`); } },
  // ======================= 競争 =======================
  { id: 'overtake', no: 11, cat: 'compete', name: '資産額の逆転', cool: 120, until: 8, dflt: 'no', w: 0,
    find: () => null, // ランキングの変化から RivalSim が直接出す
    card: (_core, r, d) => ({ title: Number(d.up) ? `あなたが${r.nm}の資産額を上回りました` : `${r.nm}があなたの資産額を上回りました`, icon: 'trophy', why: Number(d.up) ? `純資産で${r.nm}を抜き、順位が上がりました` : `${r.nm}の資産が増え、あなたは順位を1つ下げました`, now: `差額 ${man(Number(d.gap))}`, impact: '相手の競争意識が高まります',
      choices: [C('cheer', Number(d.up) ? '相手を称える' : '相手を祝福する', ['好感度が上がる'], ['競争意識は少し下がる']), C('fire', '闘志を燃やす', ['競争意識が上がる（好敵手に近づく）'], ['好感度は変わらない']), C('no', '気にしない', [], [])], advice: '順位は日々変わります。収益率や資産の中身も比べてみましょう', go: { path: `/rivals/p/${r.id}`, label: '人物の詳細' } }),
    run: (core, r, _d, ch) => { if (ch === 'cheer') { bump(core, r, { like: 5, comp: -3 }, '健闘を称えてくれた', 'cheer'); return ok(said(r, 'overtaken')); } if (ch === 'fire') { bump(core, r, { comp: 10 }, '闘志を見せた'); return ok('次は負けないと誓いました', 'neu'); } return ok('確認しました', 'neu'); } },
  { id: 'sameInd', no: 12, cat: 'compete', name: '同業種への参入', cool: 240, until: 10, dflt: 'no', w: 2,
    find: (core, x) => { if (!x.firm || !x.sec) return null; const r = pickOne(core, x.active.filter((r) => r.biz.some((b) => b.st !== 'closed' && b.sec === x.sec && core.day - b.d < 60))); return r ? { r, d: { fid: x.firm.id } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); const adds = Math.round((f?.adBudget ?? 0) * 0.3 + 5e6); return { title: `${r.nm}があなたと同じ業界に参入`, icon: 'factory', why: `${r.nm}が${f?.name ?? 'あなたの会社'}と同じ業界で事業を始めました`, now: `相手の会社：${r.biz.find((b) => b.sec === firmSec(f))?.nm ?? ''}`, impact: '顧客の取り合いになります。対抗策をとらないと売上が少し減ります（-2%・3か月）',
      choices: [C('ad', '広告を強化して迎え撃つ', ['売上の減少を防ぐ・知名度 +2'], ['広告費が年間で増える'], { cost: `年 +${man(adds)}` }), C('welcome', '歓迎のあいさつをする', ['好感度が上がる'], ['売上 -2%（3か月）']), C('no', '何もしない', ['費用がかからない'], ['売上 -2%（3か月）・競争意識が上がる'])], advice: '知名度が高ければ新規参入の影響は小さくなります' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); if (!f) return ok('会社がありません', 'neu'); if (ch === 'ad') { const add = Math.round(f.adBudget * 0.3 + 5e6); core.g.firm.setBudgets(f, f.rdBudget, f.adBudget + add); f.brand = clamp(f.brand + 2, 0, 100); bump(core, r, { comp: 8 }, '広告で対抗された'); return ok('広告を強化しました'); } core.g.firm.fxAdd(f, 'rev', 0.98, 60, `${r.nm}の参入`); if (ch === 'welcome') { bump(core, r, { like: 5 }, 'あいさつしてくれた', 'welcome'); return ok(said(r, 'meetOk')); } bump(core, r, { comp: 6 }, '同業になった'); return ok('様子を見ます', 'neu'); } },
  { id: 'product', no: 13, cat: 'compete', name: '競合商品の発売', cool: 180, until: 10, dflt: 'no', w: 2,
    find: (core, x) => { if (!x.firm || !x.sec) return null; const r = pickOne(core, x.active.filter((r) => ownBiz(r).some((b) => b.sec === x.sec && b.mg > 0))); return r ? { r, d: { fid: x.firm.id, bid: ownBiz(r).find((b) => b.sec === x.sec)!.id } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); const b = bizOf(r, d.bid); const rd = Math.round(Math.max(1e7, (f?.rdBudget ?? 0) * 0.3)); return { title: `${b?.nm ?? r.nm}が競合商品を発売`, icon: 'flask', why: `${r.nm}の${b?.nm ?? '会社'}が、${f?.name ?? 'あなたの会社'}の主力と競合する新商品を出しました`, now: `相手の売上 約${man(b?.rev ?? 0)}`, impact: '何もしないと、あなたの会社の売上が4か月ほど3%減ります',
      choices: [C('rd', '研究開発を増やして対抗', ['品質で差をつけられる（影響を打ち消す）'], ['研究開発費が年間で増える'], { cost: `年 +${man(rd)}` }), C('price', '値下げで対抗', ['売上の減少を防ぐ'], ['利益率が下がる（原価 +2%・4か月）']), C('no', '様子を見る', ['費用がかからない'], ['売上 -3%（4か月）'])], advice: '品質で勝てる見込みがあるなら研究開発、すぐに顧客を守るなら値下げです' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); const b = bizOf(r, d.bid); if (!f) return ok('会社がありません', 'neu'); if (b) b.rev *= 1.04; if (ch === 'rd') { core.g.firm.setBudgets(f, f.rdBudget + Math.round(Math.max(1e7, f.rdBudget * 0.3)), f.adBudget); bump(core, r, { comp: 6 }, '研究開発で対抗された'); return ok('研究開発を増やしました'); } if (ch === 'price') { core.g.firm.fxAdd(f, 'cost', 1.02, 80, `${r.nm}への値下げ対抗`); bump(core, r, { comp: 8, like: -2 }, '値下げで対抗された'); return ok('値下げで対抗しました', 'neu'); } core.g.firm.fxAdd(f, 'rev', 0.97, 80, `${r.nm}の競合商品`); return ok('様子を見ます', 'neu'); } },
  { id: 'poach', no: 14, cat: 'compete', name: '人材の引き抜き', cool: 240, until: 8, dflt: 'let', w: 2,
    find: (core, x) => { if (!x.firm || x.firm.emp < 5) return null; const r = pickOne(core, x.active.filter((r) => ownBiz(r).length > 0 && r.rel.comp >= 30 && r.rel.like < 40)); return r ? { r, d: { fid: x.firm.id, cost: Math.round(Math.max(3e6, x.firm.execPay * 0.3)) } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); return { title: `${r.nm}があなたの社員を引き抜こうとしている`, icon: 'users', why: `${f?.name ?? 'あなたの会社'}の中心的な社員に、${r.nm}の会社から好条件の誘いが来ています`, now: `引き留めの費用（会社の現金）${man(Number(d.cost))}`, impact: '引き抜かれると、会社の士気と生産性が下がります（処理能力 -3%・半年）',
      choices: [C('keep', '待遇を上げて引き留める', ['士気が上がる'], ['会社の現金が減る'], { cost: man(Number(d.cost)), disabled: f && f.cash < Number(d.cost) ? '会社の現金が足りません' : undefined }), C('protest', '相手に抗議する', ['引き抜きが止まることがある（半々）'], ['関係が悪くなる']), C('let', '送り出す', ['費用がかからない'], ['処理能力 -3%（半年）・士気 -3'])], advice: '中心の社員が抜けると回復に時間がかかります。会社の現金に余裕があれば引き留めが無難です' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); if (!f) return ok('会社がありません', 'neu'); const lose = () => { core.g.firm.fxAdd(f, 'cap', 0.97, 120, `${r.nm}による引き抜き`); f.morale = clamp(f.morale - 3, 0, 100); const b = ownBiz(r)[0]; if (b) b.g += 0.01; }; if (ch === 'keep' && f.cash >= Number(d.cost)) { f.cash -= Number(d.cost); f.today.extra -= Number(d.cost); f.morale = clamp(f.morale + 2, 0, 100); bump(core, r, { comp: 4 }, '引き抜きに失敗した'); return ok('社員を引き留めました'); } if (ch === 'protest') { bump(core, r, { like: -8, wary: 8, comp: 5 }, '引き抜きに抗議された'); r.rel.fights++; if (core.rnd() < 0.5) return ok('相手は引き抜きを取りやめました'); lose(); return ok('抗議しましたが、社員は移籍しました', 'neg'); } lose(); bump(core, r, { comp: 3 }, '社員を引き抜いた'); return ok('社員を送り出しました', 'neg'); } },
  { id: 'estateRace', no: 15, cat: 'compete', name: '不動産の購入競争', cool: 180, until: 10, dflt: 'yield', w: 2,
    find: (core, x) => { const m = core.g.s.estate?.market ?? []; const ps = m.filter((p) => !p.owned && p.ask <= x.cash * 3 && p.ask >= 5e6); const p = pickOne(core, ps); if (!p) return null; const r = pickOne(core, x.active.filter((r) => (r.style === 'estate' || r.prop.length > 0) && r.cash > p.ask * 0.4)); return r ? { r, d: { pid: p.id, nm: p.name, ask: p.ask, reg: p.region, type: p.type } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}と物件の取り合いに`, icon: 'building', why: `${r.nm}が、あなたも買える${String(d.nm)}を狙っているようです`, now: `販売価格 ${man(Number(d.ask))}・${regionName(String(d.reg))}の${typeName(String(d.type))}`, impact: '先に買えば相手は諦めます。譲ると相手は同じ地域で別の物件を買い、あなたへの好感度が上がります',
      choices: [C('see', '先に購入を検討する（物件の画面へ）', ['条件を確かめて買える'], ['相手の競争意識が上がる'], { go: `/estate/p/${String(d.pid)}` }), C('yield', '相手に譲る', ['好感度が上がる'], ['この物件の機会を逃す'])], advice: '物件の取り合いでは値段を急いで決めがちです。利回りが条件に合うかを優先しましょう' }),
    run: (core, r, d, ch) => { if (ch === 'yield') { bump(core, r, { like: 5 }, '物件を譲ってくれた', 'yieldProp'); if (core.st.mkt === 1) { const m = core.g.s.estate?.market; if (m) { const i = m.findIndex((p) => p.id === Number(d.pid) && !p.owned); if (i >= 0) m.splice(i, 1); } } return ok(`${r.nm}に譲りました`, 'neu'); } bump(core, r, { comp: 6 }, '物件を争った'); return ok('物件の画面で検討してください', 'neu'); } },
  { id: 'vcRace', no: 16, cat: 'compete', name: '出資案件の競争', cool: 180, until: 10, dflt: 'yield', w: 1.5,
    find: (core, x) => { const vc = core.g.vc; if (!vc) return null; const v = pickOne(core, vc.openRounds().filter((v) => (v.r?.hot ?? 0) > 0.5)); if (!v) return null; const r = pickOne(core, x.active.filter((r) => r.style === 'venture' || r.tier === 'vc')); return r ? { r, d: { vid: v.id, nm: v.n } } : null; },
    card: (core, r, d) => ({ title: `人気案件${String(d.nm)}を${r.nm}と奪い合い`, icon: 'rocket', why: `${r.nm}が${String(d.nm)}の資金調達で大きな割当を狙っています`, now: '人気の案件は割当が小さくなりがちです', impact: '自分も申し込むなら会社の画面から。譲ると相手が出資します', go: { path: `/venture/c/${String(d.vid)}`, label: '会社を見る' },
      choices: [C('see', '自分も申し込む（会社の画面へ）', ['有望な案件に参加できる'], ['競争意識が上がる'], { go: `/venture/c/${String(d.vid)}` }), C('yield', '相手に譲る', ['好感度が上がる'], ['機会を逃す'])], advice: '人気の案件ほど評価額が高く、倍率は小さくなりがちです' }),
    run: (core, r, _d, ch) => { if (ch === 'yield') { bump(core, r, { like: 4 }, '案件を譲ってくれた', 'yieldVc'); return ok('譲りました', 'neu'); } bump(core, r, { comp: 5 }, '案件を争った'); return ok('会社の画面で申し込めます', 'neu'); } },
  { id: 'share', no: 17, cat: 'compete', name: '市場シェアの争い', cool: 240, until: 10, dflt: 'no', w: 1.5,
    find: (core, x) => { if (!x.firm || !x.sec) return null; const r = pickOne(core, x.active.filter((r) => ownBiz(r).some((b) => b.sec === x.sec && b.rev > 1e8))); return r ? { r, d: { fid: x.firm.id, bid: ownBiz(r).find((b) => b.sec === x.sec)!.id } } : null; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); return { title: `${b?.nm ?? r.nm}とシェア争い`, icon: 'tag', why: `${r.nm}の会社が販売の攻勢をかけ、業界のシェアを奪いに来ています`, now: `相手の売上 約${man(b?.rev ?? 0)}`, impact: '受けて立つか、別の顧客層に絞るかで、売上と利益率が変わります',
      choices: [C('fight', '受けて立つ（販促を強化）', ['売上 +3%（4か月）'], ['原価 +2%（4か月）・相手との対立']), C('niche', '別の顧客層に絞る', ['利益率を守れる（原価 -1%）'], ['売上 -2%（4か月）']), C('no', '何もしない', [], ['売上 -3%（4か月）'])], advice: '利益率に余裕があるなら受けて立ち、薄いなら得意な顧客に絞るのが定石です' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); const b = bizOf(r, d.bid); if (!f) return ok('会社がありません', 'neu'); if (ch === 'fight') { core.g.firm.fxAdd(f, 'rev', 1.03, 80, `${r.nm}とのシェア争い`); core.g.firm.fxAdd(f, 'cost', 1.02, 80, 'シェア争いの販促'); if (b) b.mg -= 0.01; bump(core, r, { comp: 10, like: -3 }, 'シェアを争った'); r.rel.fights++; return ok('販促を強化しました', 'neu'); } if (ch === 'niche') { core.g.firm.fxAdd(f, 'rev', 0.98, 80, '顧客層の絞り込み'); core.g.firm.fxAdd(f, 'cost', 0.99, 80, '顧客層の絞り込み'); if (b) b.rev *= 1.02; return ok('得意な顧客に絞りました', 'neu'); } core.g.firm.fxAdd(f, 'rev', 0.97, 80, `${r.nm}の販売攻勢`); if (b) b.rev *= 1.03; return ok('様子を見ます', 'neu'); } },
  { id: 'bidWar', no: 18, cat: 'compete', name: '買収価格の競争', cool: 240, until: 8, dflt: 'yield', w: 1.5,
    find: (core, x) => { if (!x.firm) return null; const ts = core.g.firm.st.targets.filter((t) => t.until > core.day + 5); const t = pickOne(core, ts); if (!t) return null; const r = pickOne(core, x.active.filter((r) => r.cash > t.ask * 1.2 && (r.style === 'value' || r.tier === 'large' || r.tier === 'zaibatsu' || r.tier === 'mid'))); return r ? { r, d: { tid: t.id, nm: t.name, ask: t.ask } } : null; },
    card: (core, r, d) => ({ title: `${String(d.nm)}の買収で${r.nm}と競合`, icon: 'landmark', why: `売りに出ている${String(d.nm)}に、${r.nm}も買収を申し込みました`, now: `売り手の希望価格 ${man(Number(d.ask))}`, impact: '降りると相手が買収します。競り合うと価格が上がります（会社の買収の画面から）', go: { path: '/firm', label: '会社経営の画面' },
      choices: [C('raise', '競り合う（希望価格が10%上がる）', ['買収の機会を残せる'], ['買収の費用が上がる・対立']), C('yield', '降りる', ['無理な高値をつかまない'], ['相手が会社を手に入れる'])], advice: '買収は価格が高すぎると、その後の利益で取り戻せません' }),
    run: (core, r, d, ch) => { const t = core.g.firm.st.targets.find((x) => x.id === Number(d.tid)); if (!t) return ok('案件はすでに終わっています', 'neu'); if (ch === 'raise') { t.ask = Math.round(t.ask * 1.1); bump(core, r, { comp: 8, like: -4 }, '買収で競り合った'); r.rel.fights++; return ok('競り合うことにしました（希望価格が上がりました）', 'neu'); }
      if (!rPay(r, t.ask)) return ok('相手も資金が足りず、案件は残りました', 'neu');
      core.g.firm.st.targets = core.g.firm.st.targets.filter((x) => x !== t);
      const sec = (FIRM_IND[t.ind]?.sector ?? 'industrial') as SectorId;
      r.biz.push({ id: `${r.id}B${core.st.nid++}`, nm: t.name, sec, kind: 'firm', rev: t.rev, mg: t.margin, g: t.growth, own: 1, pOwn: 0, xo: [], cash: t.cash, debt: t.debt, emp: Math.max(1, Math.round(t.rev / 2.5e7)), d: core.day, st: 'run', val: t.ask, rh: [] });
      bump(core, r, { like: 4 }, '買収を譲ってくれた', 'yieldMa'); core.logTrade(r, `${t.name}を${man(t.ask)}で買収`);
      return ok(`${r.nm}が${t.name}を買収しました`, 'neu'); } },
  { id: 'letter', no: 19, cat: 'compete', name: 'ライバルからの挑戦状', cool: 300, until: 10, dflt: 'no', w: 2,
    find: (core, x) => { if (core.st.ch) return null; const r = pickOne(core, x.active.filter((r) => r.rel.comp >= 50 && r.st === 'active')); return r ? { r, d: { kind: r.style === 'income' ? 'div' : r.style === 'estate' ? 'rent' : r.style === 'business' ? 'biz' : 'ret', days: [60, 120, 240][Math.floor(core.rnd() * 3)] } } : null; },
    card: (_core, r, d) => ({ title: `${r.nm}から挑戦状`, icon: 'trophy', why: `${r.nm}が「${Number(d.days)}日間で勝負しよう」と挑戦してきました`, now: `勝負の内容：${CH_NAME[String(d.kind)] ?? '投資収益率'}`, impact: '勝つと称号と名声、負けると相手の競争意識が上がります。お金の賞品はありません',
      choices: [C('yes', '受けて立つ', ['称号・名声・人脈'], ['負けると悔しい']), C('no', '断る', ['自分のペースを守れる'], ['相手の好感度が下がる'])], advice: '相手の得意な土俵の勝負です。条件をよく見て受けましょう' }),
    run: (core, r, d, ch) => { if (ch !== 'yes') { bump(core, r, { like: -4, comp: 3 }, '挑戦を断られた'); return ok('挑戦を断りました', 'neu'); } const c = core.g.rivals?.startChallenge(r.id, String(d.kind) as never, Number(d.days), true); return c ? ok(`対決が始まりました（${Number(d.days)}日間）。${said(r, 'duelOk')}`) : ng('対決を始められませんでした'); } },
  { id: 'topChange', no: 20, cat: 'compete', name: '業界首位の交代', cool: 240, until: 8, dflt: 'no', w: 0,
    find: () => null, // ランキングの首位の交代から RivalSim が直接出す
    card: (_core, r, d) => ({ title: `資産家ランキングの首位が交代：${r.nm}`, icon: 'trophy', why: `${r.nm}が${String(d.prev)}を抜いて世界一の資産家になりました`, now: `首位の資産 ${man(Number(d.nw))}`, impact: '頂点の顔ぶれが変わりました。あなたの目標との差も確かめましょう', go: { path: '/rivals', label: 'ランキングを見る' },
      choices: [C('cheer', '祝電を送る', ['好感度が上がる'], ['特になし']), C('no', '静観する', [], [])], advice: '上位の資産家の多くは事業の持分が資産の中心です。景気の変化で順位は入れ替わります' }),
    run: (core, r, _d, ch) => { if (ch === 'cheer') { bump(core, r, { like: 4 }, '祝電をくれた', 'cheerTop'); return ok('祝電を送りました'); } return ok('確認しました', 'neu'); } },
  // ======================= 経営 =======================
  { id: 'rivalIpo', no: 21, cat: 'biz', name: 'ライバル企業の上場', cool: 360, until: 12, dflt: 'hold', w: 0,
    find: () => null, // 上場の時に RivalSim が直接出す（持分がある・親しいとき）
    card: (core, r, d) => { const b = bizOf(r, d.bid); const mine = b ? bizEquity(core.view(), b) * b.pOwn : 0; return { title: `${b?.nm ?? '会社'}が上場`, icon: 'rocket', why: `${r.nm}の${b?.nm ?? '会社'}が上場し、評価が大きく上がりました`, now: mine > 0 ? `あなたの持分の評価 約${man(mine)}（${((b?.pOwn ?? 0) * 100).toFixed(1)}%）` : `評価額 約${man(b?.val ?? 0)}`, impact: mine > 0 ? '持分を売って利益を確定するか、保有を続けるかを選べます' : '親しい相手の成功です',
      choices: mine > 0 ? [C('sell', '持分を売る（評価額の9割）', ['利益を確定できる'], ['その後の成長は得られない']), C('hold', '保有を続ける', ['さらなる成長の可能性'], ['株価の下落のリスク'])] : [C('cheer', '祝う', ['好感度が上がる'], []), C('hold', '何もしない', [], [])], advice: '上場直後は評価が振れやすいので、一部だけ売る人も多い選択です' }; },
    run: (core, r, d, ch) => { if (ch === 'sell') { const x = core.g.rivals?.sellStake(String(d.bid)); return x ? { ok: x.ok, text: x.text, tone: x.tone } : ng('売れませんでした'); } if (ch === 'cheer') { bump(core, r, { like: 5 }, '上場を祝ってくれた', 'cheerIpo'); return ok('お祝いを伝えました'); } return ok('保有を続けます', 'neu'); } },
  { id: 'bigRaise', no: 22, cat: 'biz', name: '大型資金調達', cool: 240, until: 12, dflt: 'no', w: 1.5,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.rel.like >= 15 && ownBiz(r).some((b) => b.kind !== 'solo' && b.mg > 0 && b.g > 0.08))); if (!r) return null; const b = ownBiz(r).find((b) => b.kind !== 'solo' && b.mg > 0 && b.g > 0.08)!; return { r, d: { bid: b.id, amt: Math.round(Math.min(x.cash * 0.2, bizEquity(core.view(), b) * 0.1) / 1e5) * 1e5 } }; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); return { title: `${b?.nm ?? r.nm}が大型の資金調達`, icon: 'coins', why: `${r.nm}の${b?.nm ?? '会社'}が成長のための資金を集めています。あなたにも出資の枠が用意されています`, now: `出資の枠 ${man(Number(d.amt))}・会社の評価 約${man(b?.val ?? 0)}`, impact: '出資すると会社の持分を持ち、配当や上場の利益を得られる可能性があります',
      choices: [C('yes', '出資する', ['成長企業の持分'], ['未上場で売りにくい・失敗のリスク'], { cost: man(Number(d.amt)), disabled: Number(d.amt) < 1e6 ? '出資の枠がありません' : cashOk(core, Number(d.amt)) }), C('no', '見送る', ['現金を残せる'], ['特になし'])], advice: '成長が続いているか（売上の推移）、借入が多すぎないかを確かめましょう' }; },
    run: (core, r, d, ch) => { if (ch !== 'yes') return ok('見送りました', 'neu'); const b = bizOf(r, d.bid); const amt = Number(d.amt); if (!b || b.st === 'closed') return ng('会社がありません'); if (!core.g.payCash(amt, 'rival', `${b.nm}に出資`)) return ng('現金が足りません'); const eq = Math.max(1, bizEquity(core.view(), b)); const s = amt / (eq + amt); b.own *= 1 - s; for (const e of b.xo) e.sh *= 1 - s; b.pOwn = b.pOwn * (1 - s) + s; b.cash += amt; b.pCost = (b.pCost ?? 0) + amt; r.rel.deals++; bump(core, r, { trust: 6, like: 4 }, '資金調達に参加してくれた', 'raise'); return ok(`${b.nm}に${man(amt)}を出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）`); } },
  { id: 'rivalMa', no: 23, cat: 'biz', name: 'ライバル企業の買収', cool: 240, until: 8, dflt: 'no', w: 0,
    find: () => null, // ライバル同士の買収が起きたときに RivalSim が直接出す
    card: (core, r, d) => { const o = core.rival(String(d.from)); return { title: `${r.nm}が${o?.nm ?? '別のライバル'}の会社を買収`, icon: 'landmark', why: `${r.nm}が${o?.nm ?? ''}の${String(d.nm)}を買収しました`, now: `買収額 約${man(Number(d.price))}`, impact: '買収した側は大きくなり、売った側は資金を得ました。どちらに声をかけるかで関係が変わります',
      choices: [C('buyer', `${sur(r)}を祝う`, [`${sur(r)}の好感度が上がる`], [o ? `${sur(o)}の好感度が少し下がる` : '']), C('seller', o ? `${sur(o)}を励ます` : '売り手を励ます', [o ? `${sur(o)}の好感度が上がる` : ''], []), C('no', '何もしない', [], [])], advice: '業界の再編は、あなたの会社の競争相手を変えることがあります' }; },
    run: (core, r, d, ch) => { const o = core.rival(String(d.from)); if (ch === 'buyer') { bump(core, r, { like: 5 }, '買収を祝ってくれた', 'cheerMa'); if (o) bump(core, o, { like: -2 }, '相手の味方をした'); return ok('祝いの言葉を送りました'); } if (ch === 'seller' && o) { bump(core, o, { like: 7, owe: 3 }, '励ましてくれた', 'cheerUp'); return ok(`${o.nm}を励ましました`); } return ok('確認しました', 'neu'); } },
  { id: 'buyMe', no: 24, cat: 'biz', name: 'プレイヤー企業への買収提案', cool: 360, until: 1, dflt: 'ok', w: 1.5,
    // 実際の提案は会社の「他社からの提案」（判断カード）として出す。このカードは知らせだけ
    find: (core, x) => { if (!x.firm || core.g.firm.st.offers.some((o) => o.firm === x.firm!.id)) return null; const per = x.firm.value / Math.max(1, x.firm.shares); if (!(per > 0)) return null; const total = per * x.firm.shares * 1.3; const r = pickOne(core, x.active.filter((r) => (r.style === 'value' || r.tier === 'large' || r.tier === 'zaibatsu') && r.cash > total * 1.1 && r.no !== 6)); return r ? { r, d: { fid: x.firm.id } } : null; },
    card: (_core, r) => ({ title: `${r.nm}があなたの会社の買収を提案`, icon: 'handshake', why: `${r.nm}から会社の買収の提案が届きました`, now: '条件は「判断が必要な事項」の提案のカードで確かめられます', impact: '応じると会社を売却して現金を受け取ります', choices: [C('ok', '確認した', [], [])], advice: '提示価格と会社の将来の価値を比べましょう' }),
    run: () => ok('確認しました', 'neu') },
  { id: 'merge', no: 25, cat: 'biz', name: '合併の提案', cool: 360, until: 15, dflt: 'no', w: 1.2,
    find: (core, x) => { if (!x.sec) return null; const r = pickOne(core, x.active.filter((r) => r.rel.trust >= 45 && ownBiz(r).some((b) => b.sec === x.sec && b.kind !== 'group'))); if (!r) return null; const b = ownBiz(r).find((b) => b.sec === x.sec && b.kind !== 'group')!; return { r, d: { bid: b.id, price: Math.round(bizEquity(core.view(), b) * b.own * 0.95) } }; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); return { title: `${r.nm}から合併（事業の統合）の提案`, icon: 'handshake', why: `${r.nm}が「${b?.nm ?? '自分の会社'}をあなたに任せたい。自分は役員として残る」と提案しています`, now: `譲渡の価格 ${man(Number(d.price))}（評価の約95%）`, impact: '会社の持分を買い取り、相手はビジネスパートナーになります',
      choices: [C('yes', '統合を受ける（持分を買い取る）', ['会社の持分と配当', 'パートナーの関係'], ['会社の業績のリスク'], { cost: man(Number(d.price)), disabled: cashOk(core, Number(d.price)) }), C('no', '断る', ['現金を残せる'], ['好感度が下がる'])], advice: '自分の会社と同じ業界なら、知見を生かせます。価格は評価より少し安めです' }; },
    run: (core, r, d, ch) => { if (ch !== 'yes') { bump(core, r, { like: -3 }, '統合を断られた'); return ok('断りました', 'neu'); } const b = bizOf(r, d.bid); const price = Number(d.price); if (!b || b.st === 'closed') return ng('会社がありません'); if (!core.g.payCash(price, 'rival', `${b.nm}の統合（持分の買い取り）`)) return ng('現金が足りません'); rEarn(r, price); b.pOwn += b.own; b.pCost = (b.pCost ?? 0) + price; b.own = 0; r.biz = r.biz.filter((x) => x !== b); core.st.pbiz.push(b); if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner'); core.st.ach.buyout = (core.st.ach.buyout ?? 0) + 1; bump(core, r, { like: 8, trust: 8 }, '事業を任せた', 'merge'); return ok(`${b.nm}を統合しました`); } },
  { id: 'subSale', no: 26, cat: 'biz', name: '子会社の売却提案', cool: 300, until: 15, dflt: 'no', w: 1.2,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => ownBiz(r).length >= 2 && r.rel.n > 0)); if (!r) return null; const b = [...ownBiz(r)].sort((a, c) => a.val - c.val)[0]; const price = Math.round(bizEquity(core.view(), b) * b.own * 0.85); return price > 1e6 && price < x.cash * 1.5 ? { r, d: { bid: b.id, price } } : null; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); return { title: `${r.nm}が子会社の売却を打診`, icon: 'landmark', why: `${r.nm}が事業を絞るため、${b?.nm ?? '子会社'}を買わないかと持ちかけています`, now: `価格 ${man(Number(d.price))}（評価の約85%）・売上 約${man(b?.rev ?? 0)}・利益率 ${((b?.mg ?? 0) * 100).toFixed(1)}%`, impact: '買うと会社の持分（配当）を得ます',
      choices: [C('yes', '買い取る', ['割安に会社を持てる'], ['業績が悪化するリスク'], { cost: man(Number(d.price)), disabled: cashOk(core, Number(d.price)) }), C('no', '見送る', ['現金を残せる'], [])], advice: '売り手が手放す理由（不採算か、本業との違いか）を考えましょう' }; },
    run: (core, r, d, ch) => { if (ch !== 'yes') return ok('見送りました', 'neu'); const b = bizOf(r, d.bid); const price = Number(d.price); if (!b || b.st === 'closed') return ng('会社がありません'); if (!core.g.payCash(price, 'rival', `${b.nm}の買収`)) return ng('現金が足りません'); rEarn(r, price); b.pOwn += b.own; b.pCost = (b.pCost ?? 0) + price; b.own = 0; r.biz = r.biz.filter((x) => x !== b); core.st.pbiz.push(b); core.st.ach.buyout = (core.st.ach.buyout ?? 0) + 1; bump(core, r, { trust: 5 }, '子会社を買ってくれた', 'sub'); return ok(`${b.nm}を買い取りました`); } },
  { id: 'jointRd', no: 27, cat: 'biz', name: '共同研究開発', cool: 300, until: 15, dflt: 'no', w: 1.2,
    find: (core, x) => { if (!x.firm) return null; const r = pickOne(core, x.active.filter((r) => r.rel.trust >= 35 && ownBiz(r).some((b) => b.kind !== 'solo'))); return r ? { r, d: { fid: x.firm.id, cost: Math.round(Math.max(5e6, x.firm.rdBudget * 0.2)) } } : null; },
    card: (core, r, d) => { const f = core.g.firm.firm(String(d.fid)); return { title: `${r.nm}から共同研究開発の提案`, icon: 'flask', why: `${r.nm}の会社と${f?.name ?? 'あなたの会社'}で、費用を分け合って新技術を開発しようという提案です`, now: `会社の負担 ${man(Number(d.cost))}（相手も同額）`, impact: '成功すると品質が上がり、売上が伸びます（成功は約6割）',
      choices: [C('yes', '参加する', ['成功すれば品質 +5・売上 +4%（1年）'], ['会社の現金が減る・失敗することもある'], { cost: man(Number(d.cost)), disabled: f && f.cash < Number(d.cost) ? '会社の現金が足りません' : undefined }), C('no', '見送る', ['費用がかからない'], [])], advice: '研究開発は費用を分け合うとリスクが下がります' }; },
    run: (core, r, d, ch) => { const f = core.g.firm.firm(String(d.fid)); if (ch !== 'yes' || !f) return ok('見送りました', 'neu'); const cost = Number(d.cost); if (f.cash < cost || !rPay(r, Math.min(r.cash, cost))) return ng('費用を用意できませんでした'); f.cash -= cost; f.today.extra -= cost; const win = core.rnd() < 0.6; if (win) { f.quality = clamp(f.quality + 5, 0, 100); core.g.firm.fxAdd(f, 'rev', 1.04, 240, `${r.nm}との共同研究`); const b = ownBiz(r)[0]; if (b) b.g += 0.03; } core.g.firm.note(f, win ? `${r.nm}との共同研究が成功（品質 +5）` : `${r.nm}との共同研究は成果が出ませんでした`, win ? 'pos' : 'neg'); r.rel.coop++; bump(core, r, { trust: win ? 8 : 3, like: 3 }, '共同研究をした', 'rd'); return ok(win ? '共同研究が成功しました' : '共同研究は失敗しました', win ? 'pos' : 'neg'); } },
  { id: 'overseas', no: 28, cat: 'biz', name: '海外企業への進出', cool: 360, until: 10, dflt: 'no', w: 1,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => ownBiz(r).some((b) => b.kind !== 'solo' && b.rev > 1e9))); return r ? { r, d: { bid: ownBiz(r).find((b) => b.kind !== 'solo' && b.rev > 1e9)!.id } } : null; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); return { title: `${r.nm}の${b?.nm ?? '会社'}が海外に進出`, icon: 'globe', why: `${b?.nm ?? '会社'}が海外の企業を買収して、海外市場に打って出ます`, now: `相手の会社の売上 約${man(b?.rev ?? 0)}`, impact: '成長が加速する一方、海外の景気と為替の影響を受けやすくなります', go: { path: `/rivals/p/${r.id}`, label: '人物の詳細' },
      choices: [C('cheer', '健闘を祈る', ['好感度が上がる'], []), C('watch', '慎重に見守る', ['特になし'], [])], advice: '海外での買収は、うまくいけば大きな成長、失敗すれば大きな損失になります' }; },
    run: (core, r, d, ch) => { const b = bizOf(r, d.bid); if (b && b.st !== 'closed') { const cost = Math.min(r.cash * 0.3, b.rev * 0.2); if (rPay(r, cost)) { b.rev += cost * 0.6; b.g += 0.04; b.mg -= 0.01; core.logTrade(r, `${b.nm}が海外企業を買収（${man(cost)}）`); } } if (ch === 'cheer') { bump(core, r, { like: 4 }, '海外進出を応援してくれた', 'cheerAbroad'); return ok('応援の言葉を送りました'); } return ok('見守ります', 'neu'); } },
  { id: 'coinvest', no: 29, cat: 'biz', name: '新規事業への共同出資', cool: 240, until: 12, dflt: 'no', w: 1.2,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.rel.like >= 25 && r.cash > 3e7 && x.cash > 5e6)); return r ? { r, d: { amt: Math.round(Math.min(x.cash * 0.1, 3e8) / 1e5) * 1e5, sec: (['ai', 'robotics', 'biotech', 'space', 'cyber'] as SectorId[])[Math.floor(core.rnd() * 5)] } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}と新規事業への共同出資`, icon: 'rocket', why: `${r.nm}が、成長分野（${String(d.sec)}）の新しい事業を一緒に立ち上げる出資者を探しています`, now: `あなたの出資の目安 ${man(Number(d.amt))}（相手が主導・多く出す）`, impact: '新規事業は成長すれば大きく、失敗すれば出資金を失います',
      choices: [C('yes', '共同で出資する', ['成長分野の持分'], ['失敗のリスクが高い'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('no', '見送る', ['リスクを避けられる'], [])], advice: '主導する人の経営能力と、その分野の勢いを確かめましょう' }),
    run: (core, r, d, ch) => { if (ch !== 'yes') return ok('見送りました', 'neu'); const b = makeJv(core, r, Number(d.amt), Math.floor(Math.min(r.cash * 0.25, Number(d.amt) * 2)), d.sec as SectorId, `${sur(r)}主導の新規事業`); if (!b) return ng('資金が足りませんでした'); b.g += 0.1; b.mg = -0.08; bump(core, r, { trust: 6, like: 4 }, '新規事業に出資してくれた', 'coinv'); return ok(`新規事業に出資しました（持分 ${(b.pOwn * 100).toFixed(0)}%）`); } },
  { id: 'integrate', no: 30, cat: 'biz', name: '経営統合の交渉', cool: 300, until: 15, dflt: 'keep', w: 1.5,
    find: (core, x) => { for (const r of x.active) { const b = r.biz.find((b) => b.st !== 'closed' && b.pOwn >= 0.15 && b.own > 0.2); if (b) return { r, d: { bid: b.id } }; } return null; },
    card: (core, r, d) => { const b = bizOf(r, d.bid); const eq = b ? bizEquity(core.view(), b) : 0; const sellP = Math.round(eq * (b?.pOwn ?? 0) * 1.1), buyP = Math.round(eq * (b?.own ?? 0) * 1.15); return { title: `${b?.nm ?? '共同の会社'}の経営をどちらが担うか`, icon: 'handshake', why: `${r.nm}と持分を分け合う${b?.nm ?? '会社'}の経営方針で、統合の交渉が持ち上がりました`, now: `あなたの持分 ${((b?.pOwn ?? 0) * 100).toFixed(0)}%・相手 ${((b?.own ?? 0) * 100).toFixed(0)}%`, impact: '持分を売って手を引くか、相手の持分を買って経営を握るかを選べます',
      choices: [C('sell', `持分を売る（${man(sellP)}）`, ['評価より1割高く売れる'], ['その後の成長は得られない'], { disabled: r.cash < sellP ? '相手の資金が足りません' : undefined }), C('buy', `相手の持分を買う（${man(buyP)}）`, ['会社をすべて持てる'], ['大きな現金が必要'], { cost: man(buyP), disabled: cashOk(core, buyP) }), C('keep', '今のまま続ける', ['変化なし'], [])], advice: '会社の業績が伸びているなら買い増し、伸び悩むなら売却が一つの考え方です' }; },
    run: (core, r, d, ch) => { const b = bizOf(r, d.bid); if (!b || b.st === 'closed') return ng('会社がありません'); const eq = bizEquity(core.view(), b);
      if (ch === 'sell') { const p = Math.round(eq * b.pOwn * 1.1); if (!rPay(r, p)) return ng('相手の資金が足りません'); core.g.earnCash(p, 'rival', `${b.nm}の持分の売却`); core.g.applyTax(p - (b.pCost ?? 0)); b.own += b.pOwn; b.pOwn = 0; b.pCost = 0; bump(core, r, { trust: 4 }, '持分を譲ってくれた', 'integ'); return ok(`持分を${man(p)}で売りました`); }
      if (ch === 'buy') { const p = Math.round(eq * b.own * 1.15); if (!core.g.payCash(p, 'rival', `${b.nm}の持分の買い増し`)) return ng('現金が足りません'); rEarn(r, p); b.pOwn += b.own; b.pCost = (b.pCost ?? 0) + p; b.own = 0; r.biz = r.biz.filter((x) => x !== b); core.st.pbiz.push(b); core.st.ach.buyout = (core.st.ach.buyout ?? 0) + 1; bump(core, r, { trust: 3, comp: 4 }, '会社を任せた', 'integ'); return ok(`${b.nm}をすべて持つことになりました`); }
      return ok('今のまま続けます', 'neu'); } },
  // ======================= 危機・人生 =======================
  { id: 'crisis', no: 31, cat: 'crisis', name: 'ライバルの経営危機', cool: 240, until: 10, dflt: 'no', w: 2,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => (r.ap > 0 || r.biz.some((b) => b.st !== 'closed' && b.cash < 0)) && (r.rel.n > 0 || r.no))); return r ? { r } : null; },
    card: (core, r) => { const b = r.biz.find((b) => b.st !== 'closed' && b.cash < 0); const help = Math.round(Math.max(1e6, (b ? -b.cash : r.ap) * 1.2) / 1e4) * 1e4; return { title: `${r.nm}が経営の危機`, icon: 'alert', why: `${r.nm}の${b?.nm ?? '資金繰り'}が行き詰まりかけています`, now: `不足の目安 ${man(help)}`, impact: '助ければ大きな恩が生まれます。見守れば、相手は資産を売るか、ほかの人に助けられるかもしれません',
      choices: [C('aid', '資金を貸す（年2%）', ['大きな恩義・信頼', '後で返ってくる'], ['返済されない可能性'], { cost: man(help), disabled: cashOk(core, help) }), C('buy', '会社を安く買い取ると申し出る', ['割安に会社を持てる可能性'], ['相手の警戒が強まる']), C('no', '見守る', ['費用がかからない'], ['恩を売る機会を逃す'])], advice: '貸したお金は相手が破産すると戻りません。相手の資産と事業の中身を確かめましょう' }; },
    run: (core, r, _d, ch) => { const b = r.biz.find((b) => b.st !== 'closed' && b.cash < 0); const help = Math.round(Math.max(1e6, (b ? -b.cash : r.ap) * 1.2) / 1e4) * 1e4;
      if (ch === 'aid') { if (!core.g.payCash(help, 'rival', `${r.nm}への融資（経営危機）`)) return ng('現金が足りません'); rEarn(r, help); if (b) { const x = Math.min(r.cash, -b.cash + 1); r.cash -= x; b.cash += x; } r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: help, rate: 2, pay: Math.ceil(help / 36), kind: 'player' }); bump(core, r, { like: 18, trust: 12, owe: 40 }, '危機を救ってくれた', 'rescue'); core.remember(r, 'rescued', `経営の危機をあなたに救われた（${man(help)}）`, 5); core.st.ach.rescue = (core.st.ach.rescue ?? 0) + 1; return ok(`${man(help)}を貸しました。${said(r, 'aidThanks')}`); }
      if (ch === 'buy') { const t = b ?? ownBiz(r)[0]; if (!t) return ok('会社がありません', 'neu'); const price = Math.round(Math.max(1e6, bizEquity(core.view(), t) * t.own * 0.5)); if (core.g.s.cash < price) return ng(`現金が足りません（${man(price)}）`); if (core.rnd() < 0.5 + (r.ap > 0 ? 0.2 : 0)) { if (!core.g.payCash(price, 'rival', `${t.nm}の買収（経営危機）`)) return ng('現金が足りません'); rEarn(r, price); t.pOwn += t.own; t.pCost = (t.pCost ?? 0) + price; t.own = 0; r.biz = r.biz.filter((x) => x !== t); core.st.pbiz.push(t); core.st.ach.buyout = (core.st.ach.buyout ?? 0) + 1; bump(core, r, { wary: 10, like: -4 }, '危機の時に会社を買われた'); return ok(`${t.nm}を${man(price)}で買い取りました`, 'neu'); } bump(core, r, { wary: 12, like: -8 }, '足元を見られた'); return ok(`${r.nm}は売却を拒みました`, 'neg'); }
      return ok('見守ります', 'neu'); } },
  { id: 'emLoan', no: 32, cat: 'crisis', name: '緊急融資の依頼', cool: 180, until: 8, dflt: 'no', w: 2,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.ap > 0 && r.rel.like >= 10)); return r ? { r, d: { amt: Math.round(Math.max(3e5, r.ap * 1.3) / 1e4) * 1e4 } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}から緊急の融資の依頼`, icon: 'coins', why: `${r.nm}が支払いに困り、あなたに急ぎの融資を頼んでいます。「${say(r, 'ask')}」`, now: `依頼の額 ${man(Number(d.amt))}・年3%で36回の返済の約束`, impact: '貸すと強い恩義が生まれます。断ると相手は資産を売って急場をしのぎます',
      choices: [C('yes', '全額を貸す', ['大きな恩義', '利息が入る'], ['破産すると戻らない'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('half', '半額だけ貸す', ['リスクを抑えられる'], ['恩義は小さい'], { cost: man(Number(d.amt) / 2), disabled: cashOk(core, Number(d.amt) / 2) }), C('no', '断る', ['お金を守れる'], ['好感度が大きく下がる'])], advice: '相手の純資産がまだプラスなら、回収できる見込みは高めです' }),
    run: (core, r, d, ch) => { if (ch === 'no') { bump(core, r, { like: -10 }, '緊急の融資を断られた'); core.remember(r, 'refused', '困ったときにあなたに断られた', -3); return ok('断りました', 'neg'); } const amt = Math.floor(ch === 'half' ? Number(d.amt) / 2 : Number(d.amt)); if (!core.g.payCash(amt, 'rival', `${r.nm}への緊急融資`)) return ng('現金が足りません'); rEarn(r, amt); r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: amt, rate: 3, pay: Math.ceil(amt / 36), kind: 'player' }); bump(core, r, { like: ch === 'half' ? 8 : 14, trust: 8, owe: ch === 'half' ? 20 : 35 }, '緊急の融資をしてくれた', 'emLoan'); core.remember(r, 'aided', `苦しいときにあなたから${man(amt)}を借りた`, 4); return ok(`${man(amt)}を貸しました`); } },
  { id: 'debtTrouble', no: 33, cat: 'crisis', name: '借金の返済困難', cool: 120, until: 10, dflt: 'wait', w: 0,
    find: () => null, // あなたへの返済が滞ったときに RivalSim が直接出す
    card: (core, r) => { const l = r.loans.find((x) => x.kind === 'player'); return { title: `${r.nm}があなたへの返済に困っている`, icon: 'alert', why: `${r.nm}は資金が足りず、今月の返済ができませんでした`, now: `残りの貸付 ${man(l?.bal ?? 0)}・年${l?.rate ?? 0}%`, impact: '待てば恩義が生まれ、取り立てれば相手は資産を売って返します（関係は悪くなります）',
      choices: [C('wait', '返済を猶予する（3か月）', ['恩義・信頼が上がる'], ['回収が遅れる']), C('cut', '金利を下げる（年1%）', ['返済しやすくなる・好感度'], ['利息が減る']), C('force', '取り立てる', ['資産を売ってでも返させる'], ['関係が大きく悪化する'])], advice: '相手の資産が残っているうちなら、取り立てで回収できる見込みは高めです' }; },
    run: (core, r, _d, ch) => { const l = r.loans.find((x) => x.kind === 'player'); if (!l) return ok('貸付は残っていません', 'neu'); if (ch === 'wait') { core.st.cool[`skip:${l.id}`] = core.day + 60; bump(core, r, { owe: 15, trust: 6, like: 6 }, '返済を待ってくれた', 'wait'); return ok('返済を3か月待つことにしました'); } if (ch === 'cut') { l.rate = 1; bump(core, r, { like: 8, owe: 10 }, '金利を下げてくれた', 'cut'); return ok('金利を年1%に下げました'); } const amt = l.bal; l.bal = 0; r.loans = r.loans.filter((x) => x !== l); core.g.rivals?.collectNow(r, amt); bump(core, r, { like: -25, trust: -10, wary: 20 }, '取り立てられた'); r.rel.fights++; core.remember(r, 'forced', 'あなたに借金を取り立てられた', -4); return ok('取り立てを始めました（相手は資産を売って返します）', 'neg'); } },
  { id: 'estateFail', no: 34, cat: 'crisis', name: '不動産事業の失敗', cool: 240, until: 10, dflt: 'no', w: 1.5,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.prop.some((p) => p.occ < 0.7) && r.cash < r.liv * 6 && r.rel.n > 0)); if (!r) return null; const p = r.prop.find((p) => p.occ < 0.7)!; return { r, d: { pid: p.id, nm: p.nm, amt: Math.round(Math.max(1e6, p.val * 0.2) / 1e4) * 1e4 } }; },
    card: (core, r, d) => ({ title: `${r.nm}の不動産事業が苦戦`, icon: 'building', why: `${r.nm}の${String(d.nm)}で空室が増え、返済が苦しくなっています`, now: `つなぎの資金 ${man(Number(d.amt))}があれば、物件を安値で売らずに済むそうです`, impact: '貸せば物件を守れます。断ると相手は物件を手放します',
      choices: [C('yes', 'つなぎの資金を貸す（年4%）', ['利息と恩義'], ['空室が続けば回収が遅れる'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('no', '断る', ['お金を守れる'], ['相手は物件を安値で売る'])], advice: '物件のある地域の空室率が下がりそうかが判断の材料です' }),
    run: (core, r, d, ch) => { const p = r.prop.find((x) => x.id === d.pid); if (ch === 'yes') { const amt = Number(d.amt); if (!core.g.payCash(amt, 'rival', `${r.nm}へのつなぎ融資`)) return ng('現金が足りません'); rEarn(r, amt); r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: amt, rate: 4, pay: Math.ceil(amt / 24), kind: 'player' }); bump(core, r, { like: 10, trust: 6, owe: 25 }, '物件を守ってくれた', 'propAid'); return ok(`${man(amt)}を貸しました`); } if (p) core.g.rivals?.forceSellProp(r, p.id); bump(core, r, { like: -3 }, '融資を断られた'); return ok(`${r.nm}は${String(d.nm)}を手放しました`, 'neu'); } },
  { id: 'stockLoss', no: 35, cat: 'crisis', name: '株式投資での大損失', cool: 180, until: 8, dflt: 'no', w: 0,
    find: () => null, // 月の資産の急減から RivalSim が直接出す
    card: (_core, r, d) => ({ title: `${r.nm}が株で大きな損失`, icon: 'alert', why: `${r.nm}の資産が1か月で${Math.round(Number(d.pct) * 100)}%減りました。${String(d.why)}`, now: `純資産 ${man(r.nw)}`, impact: '声をかけると関係が深まります', go: { path: `/rivals/p/${r.id}`, label: '人物の詳細' },
      choices: [C('cheer', '励ます', ['好感度が上がる'], []), C('learn', '何が起きたか教わる', ['信頼が上がる・失敗の教訓が分かる'], []), C('no', '何もしない', [], [])], advice: '他人の失敗は、自分の資産配分を見直すきっかけになります' }),
    run: (core, r, d, ch) => { if (ch === 'cheer') { bump(core, r, { like: 7, owe: 3 }, '励ましてくれた', 'cheerLoss'); return ok('励ましの言葉を送りました'); } if (ch === 'learn') { bump(core, r, { trust: 6, like: 2 }, '失敗を聞いてくれた', 'learnLoss'); return ok(`${r.nm}の話：${String(d.why)} 集中しすぎた投資は、相場が逆に動くと大きな損失になります`, 'neu'); } return ok('確認しました', 'neu'); } },
  { id: 'fallen', no: 36, cat: 'crisis', name: 'ライバルの破産', cool: 9999, until: 15, dflt: 'no', w: 0,
    find: () => null, // 破産の時に RivalSim が直接出す（関係のある人・主要な人物）
    card: (core, r) => { const f = core.g.firm?.active().find((x) => core.g.firm.controls(x)); return { title: `${r.nm}が破産`, icon: 'alert', why: `${r.nm}が破産しました。${r.out?.why ?? ''}`, now: `過去最高の資産 ${man(r.peak)}・破産の回数 ${r.bk}回`, impact: '手を差し伸べるか、見送るかで、この先の関係が大きく変わります',
      choices: [C('aid', '再起の資金を援助する（200万円）', ['大きな恩義', '再起すれば恩返し'], ['戻ってこないかもしれない'], { cost: '200万円', disabled: cashOk(core, 2e6) }), C('hire', 'あなたの会社に迎える', ['会社の管理体制 +3（経験を生かす）'], ['会社の現金から月給を払う'], { disabled: f ? undefined : 'あなたが経営する会社がありません' }), C('rebuild', '共同で再建する（出資1,000万円）', ['相手が経営する事業の持分'], ['再建に失敗すると失う'], { cost: '1,000万円', disabled: cashOk(core, 1e7) }), C('no', '見送る', ['費用がかからない'], ['ほかの人が助けるかもしれない'])], advice: '破産の経験から慎重になる人もいれば、変わらない人もいます。相手の性格を見て判断しましょう' }; },
    run: (core, r, _d, ch) => { const rv = core.g.rivals;
      if (ch === 'aid') { if (!core.g.payCash(2e6, 'rival', `${r.nm}への再起の援助`)) return ng('現金が足りません'); rEarn(r, 2e6); r.fl += 2e6; r.st = 'active'; r.out = undefined; r.now = 'あなたの援助で再起を目指している'; bump(core, r, { like: 25, trust: 12, owe: 55 }, '破産から救ってくれた', 'fallen'); core.remember(r, 'saved', '破産したときにあなたに救われた', 6); core.st.ach.rescue = (core.st.ach.rescue ?? 0) + 1; return ok(`${r.nm}に再起の資金を援助しました`); }
      if (ch === 'hire') { const f = core.g.firm?.active().find((x) => core.g.firm.controls(x)); if (!f) return ng('会社がありません'); r.st = 'employee'; r.out = undefined; r.job = `pfirm:${f.id}`; r.sal = 600_000; r.liv = 420_000; r.now = `あなたの会社「${f.name}」で働いている`; f.gov = clamp(f.gov + 3, 0, 100); bump(core, r, { like: 20, trust: 10, owe: 40 }, 'あなたの会社に迎えられた', 'hire'); core.st.ach.rescue = (core.st.ach.rescue ?? 0) + 1; return ok(`${r.nm}を${f.name}に迎えました（月給は会社が払います）`); }
      if (ch === 'rebuild') { if (!core.g.payCash(1e7, 'rival', `${r.nm}との共同再建に出資`)) return ng('現金が足りません'); r.st = 'active'; r.out = undefined; r.now = 'あなたと事業を再建している'; const b: RBiz = { id: `${r.id}B${core.st.nid++}`, nm: `${sur(r)}再建プロジェクト`, sec: r.fav[0], kind: 'jv', rev: 1.2e7, mg: -0.02, g: 0.2 + r.ab.mgmt / 500, own: 0.3, pOwn: 0.7, xo: [], cash: 7e6, debt: 0, emp: 3, d: core.day, st: 'run', val: 1e7, rh: [], fd: r.id, pCost: 1e7 }; r.biz.push(b); if (!r.rel.tags.includes('partner')) r.rel.tags.push('partner'); bump(core, r, { like: 22, trust: 15, owe: 45 }, '共同で再建してくれた', 'rebuild'); core.st.ach.rescue = (core.st.ach.rescue ?? 0) + 1; core.st.ach.jv = (core.st.ach.jv ?? 0) + 1; return ok('共同で再建を始めました（あなたの持分 70%）'); }
      void rv; return ok('見送りました', 'neu'); } },
  { id: 'restart', no: 37, cat: 'crisis', name: '再起業の相談', cool: 300, until: 12, dflt: 'no', w: 1.5,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.st === 'employee' && r.ab.amb >= 50 && r.rel.like >= 0 && !r.job.startsWith('pfirm:'))); return r ? { r, d: { amt: 5e6 } } : null; },
    card: (core, r, d) => ({ title: `${r.nm}から再起業の相談`, icon: 'rocket', why: `会社員として働く${r.nm}が、もう一度事業を始めたいと相談してきました`, now: `出資の相談 ${man(Number(d.amt))}（持分50%）`, impact: '出資すると相手が経営する事業の半分を持ちます。助言だけでも関係は深まります',
      choices: [C('yes', '出資する', ['事業の持分50%・大きな恩義'], ['失敗のリスク'], { cost: man(Number(d.amt)), disabled: cashOk(core, Number(d.amt)) }), C('advice', '助言だけする', ['信頼が上がる'], []), C('no', '断る', [], ['好感度が下がる'])], advice: '一度失敗した人は、慎重になって成功することも、同じ失敗を繰り返すこともあります' }),
    run: (core, r, d, ch) => { if (ch === 'yes') { const amt = Number(d.amt); if (!core.g.payCash(amt, 'rival', `${r.nm}の再起業に出資`)) return ng('現金が足りません'); r.st = 'active'; r.sal = 0; r.liv = 200_000; r.now = 'あなたの出資で事業を再開した'; const b: RBiz = { id: `${r.id}B${core.st.nid++}`, nm: `${sur(r)}の新事業`, sec: r.fav[0], kind: 'solo', rev: amt * 1.6, mg: 0, g: 0.25, own: 0.5, pOwn: 0.5, xo: [], cash: amt * 0.8, debt: 0, emp: 2, d: core.day, st: 'run', val: amt, rh: [], fd: r.id, pCost: amt }; r.biz.push(b); bump(core, r, { like: 18, trust: 10, owe: 35 }, '再起業に出資してくれた', 'restart'); core.remember(r, 'restart', 'あなたの出資で事業を再開した', 4); return ok('出資しました（持分50%）'); } if (ch === 'advice') { bump(core, r, { trust: 6, like: 3 }, '相談に乗ってくれた', 'restartAdv'); return ok('助言をしました'); } bump(core, r, { like: -5 }, '相談を断られた'); return ok('断りました', 'neu'); } },
  { id: 'favor', no: 38, cat: 'crisis', name: '過去の恩返し', cool: 360, until: 12, dflt: 'take', w: 2.5,
    find: (core, x) => { const r = pickOne(core, x.active.filter((r) => r.rel.owe >= 40 && r.cash > 5e6 && r.st === 'active')); return r ? { r, d: { amt: Math.round(Math.min(r.cash * 0.1, Math.max(1e6, r.rel.owe * 1e5 * Math.max(1, Math.log10(Math.max(10, r.nw)) - 5))) / 1e4) * 1e4 } } : null; },
    card: (core, r, d) => { const f = core.g.firm?.active().find((x) => core.g.firm.controls(x) && x.cash < 0); return { title: `${r.nm}からの恩返し`, icon: 'coins', why: `以前あなたに助けられた${r.nm}が、${f ? `${f.name}の資金繰りを助けたい` : 'お礼をしたい'}と言っています。「${say(r, 'favor')}」`, now: f ? `${f.name}に ${man(Number(d.amt))} を無利息で貸す` : `${man(Number(d.amt))} 相当のお礼`, impact: '受け取ると恩義は消え、信頼が残ります。辞退すると相手の好感度がさらに上がります',
      choices: [C('take', 'ありがたく受け取る', [f ? '会社の資金が増える' : '現金が増える'], ['相手の恩義はなくなる']), C('decline', '気持ちだけ受け取る', ['好感度・信頼が大きく上がる'], ['お金は受け取らない'])], advice: '恩返しを受けると関係は対等になります。どちらを選んでも関係は良好です' }; },
    run: (core, r, d, ch) => { const amt = Number(d.amt); if (ch === 'decline') { bump(core, r, { like: 10, trust: 8 }, '恩返しを辞退された'); r.rel.owe = Math.max(0, r.rel.owe - 10); return ok('気持ちだけ受け取りました'); } if (!rPay(r, amt)) return ng(`${r.nm}の資金が足りませんでした`); const f = core.g.firm?.active().find((x) => core.g.firm.controls(x) && x.cash < 0); if (f) { f.cash += amt; f.loans.push({ id: core.g.firm.st.next++, kind: 'bank', bal: amt, rate: 0, months: 36, pay: Math.ceil(amt / 36), bank: r.nm } as never); core.g.firm.note(f, `${r.nm}から${man(amt)}を無利息で借りました（恩返し）`, 'pos'); } else { core.g.earnCash(amt, 'rival', `${r.nm}からの恩返し`); } r.rel.owe = 0; bump(core, r, { trust: 6 }, '恩を返した', 'favor'); core.st.ach.favor = (core.st.ach.favor ?? 0) + 1; core.remember(r, 'repaid', 'あなたに恩を返した', 3); return ok(`${r.nm}から恩返しを受けました（${man(amt)}）`); } },
  { id: 'retireEv', no: 39, cat: 'crisis', name: '経営者の引退', cool: 9999, until: 12, dflt: 'no', w: 0,
    find: () => null, // 引退の時に RivalSim が直接出す
    card: (core, r) => ({ title: `${r.nm}が引退`, icon: 'users', why: `${r.nm}が第一線を退きます。${r.out?.why ?? ''}`, now: `過去最高の資産 ${man(r.peak)}${r.heir ? `・後継者 ${core.rival(r.heir)?.nm ?? ''}` : ''}`, impact: '送別の気持ちは後継者にも伝わります',
      choices: [C('party', '送別の会を開く（費用100万円）', ['後継者との関係が良くなる'], ['費用がかかる'], { cost: '100万円', disabled: cashOk(core, 1e6) }), C('letter', '手紙を送る', ['少し関係が良くなる'], []), C('no', '何もしない', [], [])], advice: '後継者は先代の人間関係を気にかけます' }),
    run: (core, r, _d, ch) => { const h = r.heir ? core.rival(r.heir) : undefined; if (ch === 'party') { if (!core.g.payCash(1e6, 'rival', `${r.nm}の送別の会`)) return ng('現金が足りません'); if (h) bump(core, h, { like: 15, trust: 8 }, '先代の送別の会を開いてくれた', 'farewell'); bump(core, r, { like: 10 }, '送別の会を開いてくれた'); return ok('送別の会を開きました'); } if (ch === 'letter') { if (h) bump(core, h, { like: 5 }, '先代に手紙をくれた', 'farewell'); return ok('手紙を送りました'); } return ok('確認しました', 'neu'); } },
  { id: 'heir', no: 40, cat: 'crisis', name: '後継者の紹介', cool: 9999, until: 15, dflt: 'no', w: 0,
    find: () => null, // 事業承継の後に RivalSim が直接出す
    card: (core, r) => { const o = r.from ? core.rival(r.from) : undefined; return { title: `${o?.nm ?? '先代'}の後継者 ${r.nm}を紹介された`, icon: 'users', why: `${o?.nm ?? '先代'}の事業を引き継いだ${r.nm}が、あいさつに来ました`, now: `${r.age}歳・資産 約${man(r.nw)}`, impact: '後継者との関係を一から作れます。先代との関係も一部引き継がれています',
      choices: [C('meet', '面会してあいさつする', ['好感度・面識'], []), C('support', '支援を約束する', ['信頼・恩義が上がる'], ['後で頼られることがある']), C('no', '距離を置く', [], ['関係は冷える'])], advice: '若い後継者は、のちに大きな競争相手になることもあります' }; },
    run: (core, r, _d, ch) => { if (ch === 'meet') { r.rel.n++; r.rel.last = core.day; bump(core, r, { like: 8, trust: 4 }, 'あいさつを受けてくれた', 'heir'); return ok(`${r.nm}と面会しました`); } if (ch === 'support') { r.rel.n++; bump(core, r, { like: 10, trust: 10, owe: 15 }, '支援を約束してくれた', 'heir'); return ok('支援を約束しました'); } bump(core, r, { like: -5 }, '距離を置かれた'); return ok('距離を置きました', 'neu'); } },
];

export const CH_NAME: Record<string, string> = { ret: '投資収益率', grow: '資産増加率', div: '配当収入', firm: '企業利益', rent: '不動産収益', biz: '事業成長率', nw: '純資産額' };
export const EVENT_MAP: Record<string, EvDef> = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

/** 乱数で起きる出来事の候補を選ぶ（再発生の間隔と1か月の上限を守る） */
export function rollEvent(core: RCore, x: Ctx): { def: EvDef; r: Rival; d: Data } | null {
  const cand = EVENTS.filter((e) => e.w > 0);
  // 重みつきで何回か試す（条件に合う人がいない出来事は飛ばす）
  for (let k = 0; k < 6; k++) {
    let tot = 0; for (const e of cand) tot += e.w;
    let t = core.rnd() * tot; let def = cand[0];
    for (const e of cand) { t -= e.w; if (t < 0) { def = e; break; } }
    const hit = def.find(core, x);
    if (!hit) continue;
    const key = `${def.id}:${hit.r.id}`;
    if ((core.st.cool[key] ?? -1) > core.day || (core.st.cool[def.id] ?? -1) > core.day) continue;
    return { def, r: hit.r, d: { ...(hit.d ?? {}), ev: def.id, rid: hit.r.id } };
  }
  return null;
}
void sheet; void bumpRR;
