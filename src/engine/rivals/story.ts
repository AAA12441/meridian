// 連続イベント（数か月〜数年にわたる話）。人物は記憶（mem・rel.log）を持ち、過去の選択が後の段階を変える。
// 各段階は「準備ができたら（at）→ 出来事（act）→ 必要なら判断カード（card/run）→ 次の段階までの日数（next）」。
// 判断カードは decide.ts の仕組みで出し（kind 'rvs'）、回答されるまで次の段階に進まない
import type { SectorId } from '../types';
import type { RCore } from './core';
import { clamp, man, sur } from './core';
import { bizEquity, fromDeposit, rEarn, rPay } from './accounting';
import { bump } from './relationship';
import { say } from './speech';
import { foundBiz, expandBiz, ipoBiz, closeBiz } from './business';
import { buyProp, proposeProp, regionName } from './estate';
import { buy } from './stocks';
import { pickStocks } from './strategy';
import type { EvCard, EvOut } from './events';
import type { DChoice } from '../decide';
import type { RBiz, Rival, Story } from './types';

interface SStage {
  /** 準備ができたか（false なら10日後にもう一度。一定期間たっても無理なら話を終える） */
  at?: (core: RCore, s: Story, r: Rival) => boolean;
  /** 出来事（ニュース・状態の変化）。false を返すと話を終える */
  act?: (core: RCore, s: Story, r: Rival) => boolean | void;
  card?: (core: RCore, s: Story, r: Rival) => EvCard;
  run?: (core: RCore, s: Story, r: Rival, ch: string) => EvOut;
  dflt?: string;
  /** 次の段階までの日数 */
  next: number;
}
export interface StoryDef {
  k: string; name: string;
  /** 主役（固有の人物の番号。0＝条件に合う人） */
  no: number;
  /** 同じ人で何度も起きるか */
  repeat?: boolean;
  /** 始める条件（月に1回点検）。主役を返す */
  start(core: RCore): Rival | null;
  stages: SStage[];
}

const C = (id: string, label: string, pros: string[], cons: string[], extra: Partial<DChoice> = {}): DChoice => ({ id, label, pros, cons, ...extra });
const ok = (text: string, tone: EvOut['tone'] = 'pos'): EvOut => ({ ok: true, text, tone });
const ng = (text: string): EvOut => ({ ok: false, text, tone: 'neg' });
const byNo = (core: RCore, no: number) => core.st.list.find((r) => r.no === no && r.st === 'active');
const myFirm = (core: RCore) => core.g.firm?.active().find((f) => core.g.firm.controls(f));
const bizOf = (r: Rival, id: unknown) => r.biz.find((b) => b.id === id);
const cashOk = (core: RCore, amt: number) => (core.g.s.cash >= amt ? undefined : `現金が足りません（現金 ${man(core.g.s.cash)}）`);
/** プレイヤーが出資して、相手の事業の持分を持つ（新株。会社の現金が増える） */
function stake(core: RCore, r: Rival, b: RBiz, amt: number, label: string): boolean {
  if (!core.g.payCash(amt, 'rival', label)) return false;
  const eq = Math.max(1, bizEquity(core.view(), b));
  const s = amt / (eq + amt);
  b.own *= 1 - s; for (const e of b.xo) e.sh *= 1 - s; b.pOwn = b.pOwn * (1 - s) + s; b.cash += amt; b.pCost = (b.pCost ?? 0) + amt;
  r.rel.deals++;
  return true;
}
const said = (r: Rival, k: Parameters<typeof say>[1], x?: string) => `${r.nm}「${say(r, k, x)}」`;

export const STORIES: StoryDef[] = [
  // ---- 1. 神崎の起業（3段階：設立 → 成長か苦戦 → 上場か撤退。助けた人を覚えている）
  { k: 'kanzaki', name: '神崎の起業', no: 1,
    start: (core) => { const r = byNo(core, 1); return r && core.day - core.st.start >= 20 && !r.biz.some((b) => b.st !== 'closed') ? r : null; },
    stages: [
      { act: (core, s, r) => { const cap = Math.max(3e5, Math.floor(r.cash * 0.7)); const b = foundBiz(core, r, 'ai', cap, 'firm'); if (!b) return false; s.data.bid = b.id; core.news({ t: '神崎蓮、AIスタートアップを設立', b: `${b.nm}を資本金${man(cap)}で立ち上げた。「最初の1年が勝負だ」`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => ({ title: '神崎蓮が会社を立ち上げた', icon: 'rocket', why: `${r.nm}が${bizOf(r, s.data.bid)?.nm ?? '新会社'}を設立し、最初の出資者を探しています`, now: `会社の資本金 約${man(bizOf(r, s.data.bid)?.val ?? 0)}`, impact: '出資すると会社の持分を持ちます。創業直後の会社は失敗することも多いです',
          choices: [C('invest', '出資する（100万円）', ['創業期の持分', '神崎の信頼'], ['失敗すると失う'], { cost: '100万円', disabled: cashOk(core, 1e6) }), C('cheer', '応援の言葉を送る', ['好感度が上がる'], []), C('no', '静観する', [], [])], advice: '創業者の能力と業界の勢いを見ましょう。出資は失っても困らない額にとどめるのが基本です' }),
        run: (core, s, r, ch) => { const b = bizOf(r, s.data.bid); if (ch === 'invest' && b) { if (!stake(core, r, b, 1e6, `${b.nm}に出資（創業期）`)) return ng('現金が足りません'); s.data.help = 2; bump(core, r, { like: 12, trust: 10, owe: 20 }, '創業期に出資してくれた', 'kanzakiInv'); core.remember(r, 'firstInvestor', 'あなたが最初の出資者になってくれた', 4); return ok(`出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）。${said(r, 'investOk')}`); } if (ch === 'cheer') { s.data.help = 1; bump(core, r, { like: 6 }, '起業を応援してくれた'); return ok('応援の言葉を送りました'); } s.data.help = 0; return ok('静観します', 'neu'); }, dflt: 'no', next: 140 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b || b.st === 'closed') { core.news({ t: '神崎蓮の会社、事業を停止', b: '資金が尽き、最初の挑戦は失敗に終わった。', lv: 1, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` }); return false; } s.data.good = b.rev * b.mg > 0 || b.rev > b.val * 1.2 ? 1 : 0; core.news(s.data.good ? { t: `${b.nm}、売上が急拡大`, b: `神崎蓮の会社の売上が年${man(b.rev)}に。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` } : { t: `${b.nm}、資金繰りに苦戦`, b: '神崎蓮は追加の資金を探している。', lv: 1, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => { const good = Number(s.data.good) === 1; const amt = good ? 5e6 : 2e6; return { title: good ? '神崎から追加の出資の誘い' : '神崎から支援の依頼', icon: good ? 'rocket' : 'coins', why: good ? `${r.nm}の会社は順調で、次の成長のために資金を集めています${Number(s.data.help) === 2 ? '。最初の出資者のあなたに優先して声をかけたそうです' : ''}` : `${r.nm}の会社は資金が尽きかけています。${Number(s.data.help) >= 1 ? '「あなたなら話を聞いてくれると思って」' : '「恥を忍んでお願いします」'}`, now: `相談の額 ${man(amt)}`, impact: good ? '成長が続けば持分の価値が上がります' : '支えれば会社は生き残る可能性が高まります。断ると撤退するかもしれません',
          choices: [C('yes', `${man(amt)}を出資する`, ['持分と恩義'], ['失敗のリスク'], { cost: man(amt), disabled: cashOk(core, amt) }), C('no', '見送る', [], [good ? '機会を逃す' : '会社が撤退するかもしれない'])], advice: good ? '評価額が上がった後の出資は、倍率が小さくなります' : '苦しい時の支援は、成功すれば強い信頼になります' }; },
        run: (core, s, r, ch) => { const b = bizOf(r, s.data.bid); const good = Number(s.data.good) === 1; const amt = good ? 5e6 : 2e6; if (ch === 'yes' && b && b.st !== 'closed') { if (!stake(core, r, b, amt, `${b.nm}に追加出資`)) return ng('現金が足りません'); s.data.help = Number(s.data.help) + 1; bump(core, r, { like: 8, trust: 8, owe: good ? 5 : 25 }, good ? '追加の出資に応じてくれた' : '苦しいときに支えてくれた', 'kanzakiInv2'); if (!good) core.remember(r, 'saved', '会社の危機をあなたに支えてもらった', 5); return ok(`出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）`); } if (!good && b && b.cash < 0 && core.rnd() < 0.5) { closeBiz(core, r, b, '資金が尽きた'); return ok(`${r.nm}は会社をたたみました`, 'neg'); } return ok('見送りました', 'neu'); }, dflt: 'no', next: 260 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b || b.st === 'closed') { core.news({ t: '神崎蓮、再起を誓う', b: '最初の会社は残らなかったが、「次こそは」と語る。', lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); return; }
        if (b.rev > 5e8 && b.mg > 0 && ipoBiz(core, r, b)) { core.news({ t: `神崎蓮の${b.nm}が上場`, b: Number(s.data.help) >= 2 ? '神崎は「最初に信じてくれた人のおかげだ」と語った。' : '若き創業者が大きな一歩を踏み出した。', lv: 3, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); if (Number(s.data.help) >= 2) bump(core, r, { like: 10, trust: 8 }, '上場を一緒に喜んだ'); }
        else core.news({ t: `${b.nm}、着実に成長`, b: `売上は年${man(b.rev)}。神崎蓮は${Number(s.data.help) >= 1 ? '支えてくれた人への感謝を口にしている' : '次の資金調達を準備している'}。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); }, next: 0 },
    ] },
  // ---- 2. 黒川の買収提案（うわさ → 提案 → 記憶。会社がない場合は、ほかのライバルの会社を買う）
  { k: 'kurokawa', name: '黒川の買収提案', no: 6,
    start: (core) => { const r = byNo(core, 6); const f = myFirm(core); return r && f && f.value > 3e8 && core.day - core.st.start > 120 ? r : null; },
    stages: [
      { card: (core, _s, r) => { const f = myFirm(core); return { title: `${r.nm}があなたの会社を調べているといううわさ`, icon: 'alert', why: `${r.title}の${r.nm}が、${f?.name ?? 'あなたの会社'}の財務や株主を調べているといううわさが流れています`, now: `会社の評価額 約${man(f?.value ?? 0)}`, impact: '買収の提案が来る前に備えることができます',
          choices: [C('ir', '株主との関係を強める（株主の満足度 +5）', ['敵対的な買収に強くなる'], ['会社の現金から費用（評価額の0.2%）']), C('meet', `${sur(r)}に会って真意を聞く`, ['相手の考えが分かる'], ['相手のペースに乗るかも']), C('no', '気にしない', [], [])], advice: '買収の提案そのものは悪いことではありません。会社の価値を正しく評価してもらえるかが大切です' }; },
        run: (core, s, r, ch) => { const f = myFirm(core); if (!f) return ok('会社がありません', 'neu'); if (ch === 'ir') { const c = Math.round(f.value * 0.002); if (f.cash < c) return ng('会社の現金が足りません'); f.cash -= c; f.today.extra -= c; for (const h of f.holders) h.mood = clamp(h.mood + 5, 0, 100); s.data.def = 1; core.g.firm.note(f, '株主との対話を強化（満足度 +5）', 'pos'); return ok('株主との関係を強めました'); } if (ch === 'meet') { r.rel.n++; bump(core, r, { trust: 3, comp: 4 }, '真意を聞きに来た'); return ok(`${r.nm}「${r.rel.like > 20 ? '悪い話ではない。いずれ正式に提案する' : '良い会社は、良い持ち主のもとで伸びるものだ'}」`, 'neu'); } return ok('様子を見ます', 'neu'); }, dflt: 'no', next: 40 },
      { act: (core, s, r) => { const f = myFirm(core); if (!f || core.g.firm.st.offers.some((o) => o.firm === f.id)) return false; const per = f.value / Math.max(1, f.shares); if (!(per > 0)) return false; const prem = 1.25 + core.rnd() * 0.15 + (r.rel.like > 30 ? 0.05 : 0); const pct = 0.51; const need = per * prem * f.shares * pct; if (r.cash + r.dep < need * 1.05) { core.news({ t: '黒川修司、買収を断念', b: `資金の手当てがつかず、${f.name}の買収を見送った。`, lv: 1, rid: r.id, tone: 'neu' }); return false; }
          core.g.firm.st.offers.push({ id: core.g.firm.st.next++, firm: f.id, kind: f.listing.status === 'listed' && Number(s.data.def ?? 0) === 0 && r.rel.like < 0 ? 'hostile' : 'buyout', from: r.nm, price: Math.round(per * prem), pct, expires: core.day + 20, rv: r.id });
          s.data.fid = f.id; core.news({ t: `黒川キャピタル、${f.name}に買収を提案`, b: `1株あたり評価の約${Math.round(prem * 100)}%。`, lv: 3, rid: r.id, tone: 'neu', go: '/firm' }); }, next: 30 },
      { act: (core, s, r) => { const f = core.g.firm.firm(String(s.data.fid)); const sold = !f || f.state !== 'active' || !core.g.firm.controls(f); if (sold) { core.remember(r, 'boughtFromMe', 'あなたから会社を買い取った', 2); bump(core, r, { trust: 8, like: 4 }, '買収に応じてくれた'); core.news({ t: '黒川修司「良い取引だった」', b: '買収した会社の経営陣を刷新すると表明。', lv: 1, rid: r.id, tone: 'neu' }); } else { core.remember(r, 'rejected', 'あなたに買収を断られた', -2); bump(core, r, { comp: 12, wary: 6 }, '買収を断られた'); r.rel.fights++; core.news({ t: '黒川修司「あきらめたわけではない」', b: `${f!.name}の買収は実現しなかったが、関心は残っているという。`, lv: 1, rid: r.id, tone: 'neu' }); } }, next: 0 },
    ] },
  // ---- 3. 破産したライバルの再起（破産 → 消息 → 再会。助けた・雇った・見送ったで結末が変わる）
  { k: 'fallen', name: '破産したライバルの再起', no: 0, repeat: true,
    start: (core) => core.st.list.find((r) => r.st === 'bankrupt' && r.out && core.day - r.out.d < 30 && (r.rel.n > 0 || !!r.no) && !core.st.stories.some((s) => s.k === 'fallen' && s.rid === r.id)) ?? null,
    stages: [
      { at: (core, _s, r) => r.st !== 'bankrupt' || core.day - (r.out?.d ?? core.day) >= 70, act: (core, s, r) => { s.data.helped = r.mem.some((m) => (m.k === 'saved' || m.k === 'aided') && core.day - m.d < 120) ? 1 : 0; core.news({ t: `${r.nm}のその後`, b: r.st === 'employee' ? `${r.job}として働きながら資金を貯めている。` : r.st === 'active' ? '小さな事業から再挑戦している。' : r.st === 'retired' ? '表舞台から退いた。' : '再起の道を探っている。', lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); if (r.st === 'retired') return false; }, next: 300 },
      { at: (_core, _s, r) => r.st === 'active' && r.nw > 1e6, act: (core, s, r) => { core.news({ t: `${r.nm}、復活`, b: `破産から立ち直り、資産は${man(r.nw)}に。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); if (Number(s.data.helped) !== 1 && r.rel.owe < 30) return false; },
        card: (core, _s, r) => { const amt = Math.round(Math.min(r.cash * 0.2, Math.max(1e6, r.nw * 0.05)) / 1e4) * 1e4; return { title: `${r.nm}が恩を返しに来た`, icon: 'coins', why: `破産したとき支えてくれたあなたに、${r.nm}がお礼をしたいと言っています。${said(r, 'favor')}`, now: `お礼 ${man(amt)}`, impact: '受け取っても辞退しても、二人の関係は特別なものとして残ります', choices: [C('take', 'ありがたく受け取る', ['現金が増える'], []), C('decline', '気持ちだけ受け取る', ['信頼・好感度が大きく上がる'], [])], advice: '恩返しを辞退すると、相手はいつか別の形で返そうとします' }; },
        run: (core, _s, r, ch) => { const amt = Math.round(Math.min(r.cash * 0.2, Math.max(1e6, r.nw * 0.05)) / 1e4) * 1e4; if (ch === 'take') { if (!rPay(r, amt)) return ok(`${r.nm}の資金が足りず、気持ちだけ受け取りました`, 'neu'); core.g.earnCash(amt, 'rival', `${r.nm}からの恩返し`); core.st.ach.favor = (core.st.ach.favor ?? 0) + 1; r.rel.owe = 10; core.remember(r, 'repaid', '破産から救ってくれた恩を返した', 3); return ok(`${man(amt)}を受け取りました`); } bump(core, r, { like: 15, trust: 10 }, '恩返しを辞退された'); core.st.ach.favor = (core.st.ach.favor ?? 0) + 1; return ok('気持ちだけ受け取りました'); }, dflt: 'take', next: 0 },
    ] },
  // ---- 4. 白石の初物件
  { k: 'shiraishi', name: '白石の初物件', no: 2,
    start: (core) => { const r = byNo(core, 2); return r && r.prop.length === 0 && r.cash + r.dep > 1.5e6 && core.day - core.st.start >= 40 ? r : null; },
    stages: [
      { card: (_core, _s, r) => ({ title: '白石美咲から物件選びの相談', icon: 'building', why: `初めての収益物件を探している${r.nm}が、あなたの意見を聞きたがっています`, now: `手元の資金 約${man(r.cash + r.dep)}`, impact: '助言の内容で、白石が選ぶ物件の慎重さが変わります',
          choices: [C('safe', '利回りより空室の少なさを重視するよう助言', ['堅実な物件を選ぶ'], ['利回りは低め']), C('yield', '高い利回りを狙うよう助言', ['収入が多くなる可能性'], ['空室のリスク']), C('no', '自分で決めるよう伝える', [], [])], advice: '初めての物件は、ローンの返済を家賃で確実に賄えるかが大切です' }),
        run: (core, s, r, ch) => { s.data.adv = ch; r.rel.n++; if (ch !== 'no') bump(core, r, { like: 6, trust: 6 }, '物件選びの相談に乗ってくれた', 'shiraishiAdv'); return ok(ch === 'no' ? `${r.nm}は自分で選ぶことにしました` : `${r.nm}「参考にします！」`, 'neu'); }, dflt: 'no', next: 30 },
      { act: (core, s, r) => { let best: ReturnType<typeof proposeProp> = null; for (let k = 0; k < 6; k++) { const p = proposeProp(core, r, (r.cash + r.dep) * 0.9); if (!p) continue; const v = core.view().land[p.reg]?.vac ?? 0.1; const sc = s.data.adv === 'safe' ? -v : s.data.adv === 'yield' ? p.gy : p.gy - v * 0.5; if (!best || sc > (s.data.adv === 'safe' ? -(core.view().land[best.reg]?.vac ?? 0) : s.data.adv === 'yield' ? best.gy : best.gy - (core.view().land[best.reg]?.vac ?? 0) * 0.5)) best = p; } if (!best) return false; const need = best.price * 0.26; if (r.cash < need) fromDeposit(r, need - r.cash); if (!buyProp(core, r, best, 0.8)) { core.news({ t: '白石美咲、物件の購入を見送り', b: 'ローンの審査が通らず、もう少し資金を貯めるという。', lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); return false; } s.data.pid = best.id; }, next: 240 },
      { act: (core, s, r) => { const p = r.prop.find((x) => x.id === s.data.pid); if (!p) return false; const good = p.occ >= 0.85; if (good) { core.news({ t: '白石美咲、2件目の物件を検討', b: `${regionName(p.reg)}の${p.nm}は入居率${Math.round(p.occ * 100)}%と好調。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); if (s.data.adv !== 'no') { bump(core, r, { like: 6, trust: 6 }, '助言のおかげで物件がうまくいった'); core.remember(r, 'goodAdvice', 'あなたの助言で最初の物件がうまくいった', 3); } return false; } core.news({ t: '白石美咲の物件、空室に苦戦', b: `入居率${Math.round(p.occ * 100)}%。返済が重くのしかかる。`, lv: 1, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => { const amt = 1e6; return { title: '白石美咲が空室に悩んでいる', icon: 'building', why: `${r.nm}の物件で空室が続き、改装の資金を相談されています${s.data.adv === 'yield' ? '（高い利回りを勧めたのはあなたでした）' : ''}`, now: `改装の費用 ${man(amt)}`, impact: '貸すと改装で入居率が上がる見込みです', choices: [C('lend', '改装の費用を貸す（年2%）', ['入居率の改善・恩義'], ['回収は家賃しだい'], { cost: man(amt), disabled: cashOk(core, amt) }), C('no', '自分で考えるよう伝える', [], ['好感度が下がる'])], advice: '空室の多い地域では、改装しても効果が限られることがあります' }; },
        run: (core, s, r, ch) => { const p = r.prop.find((x) => x.id === s.data.pid); if (ch === 'lend') { if (!core.g.payCash(1e6, 'rival', `${r.nm}への改装資金の貸付`)) return ng('現金が足りません'); rEarn(r, 1e6); r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: 1e6, rate: 2, pay: Math.ceil(1e6 / 24), kind: 'player' }); if (p) { p.occ = clamp(p.occ + 0.15, 0, 1); p.price += 8e5; } bump(core, r, { like: 10, trust: 8, owe: 25 }, '改装の資金を貸してくれた'); return ok('改装の資金を貸しました'); } bump(core, r, { like: -4 }, '相談を断られた'); return ok('断りました', 'neu'); }, dflt: 'no', next: 0 },
    ] },
  // ---- 5. 橘のバブル（熱狂 → 警告するか → 結末）
  { k: 'tachibana', name: '橘のバブル', no: 3,
    start: (core) => { const r = byNo(core, 3); return r && core.view().cyc > 0.35 && r.nw > 1.5e6 ? r : null; },
    stages: [
      { act: (core, s, r) => { s.data.nw0 = r.nw; s.data.cyc0 = core.view().cyc; const top = pickStocks(core, r, 1, new Set())[0]; if (top) { const L = Math.floor(r.nw * 0.6); const got = Math.min(L, Math.max(0, r.nw * 0.5)); r.cash += got; r.loans.push({ id: `${r.id}L${core.st.nid++}`, bal: got, rate: Math.max(1, core.view().rate + 2.5), pay: Math.ceil(got / 12), kind: 'margin' }); buy(core, r, top.c.cid, got, '信用取引で買い増し'); s.data.cid = top.c.cid; } core.news({ t: '橘悠斗、信用取引で勝負', b: '「今が一番の上げ相場。乗らない手はない」と資産の大半を投じた。', lv: 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); },
        card: (_core, _s, r) => ({ title: '橘悠斗が借金で株を買い増している', icon: 'trendUp', why: `${r.nm}が、借入（信用取引）で資産の大半を株に投じています`, now: '相場は好調ですが、過熱の兆しもあります', impact: '声をかけるかどうかで、相場が崩れたときの関係が変わります',
          choices: [C('warn', '借金を減らすよう警告する', ['崩れたときに信頼される'], ['今は煙たがられる']), C('cheer', '応援する', ['今は好感度が上がる'], ['崩れたとき恨まれるかも']), C('no', '黙って見守る', [], [])], advice: '借入で投資すると、下落したときの損失も大きくなります（将来の値動きは誰にも分かりません）' }),
        run: (core, s, r, ch) => { s.data.ch = ch; if (ch === 'warn') { bump(core, r, { like: -3, trust: 2 }, '借金に口を出された'); if (core.rnd() < 0.3 + r.rel.trust / 200) { s.data.listen = 1; r.pr.lev = Math.max(0.1, r.pr.lev - 0.2); return ok(`${r.nm}「…確かに、少し減らしておくか」`, 'neu'); } return ok(`${r.nm}「心配しすぎだって！」`, 'neu'); } if (ch === 'cheer') { bump(core, r, { like: 5 }, '勝負を応援してくれた'); return ok(`${r.nm}「だよね！」`, 'neu'); } return ok('見守ります', 'neu'); }, dflt: 'no', next: 120 },
      { act: (core, s, r) => { const loss = r.nw < Number(s.data.nw0) * 0.7; const ch = String(s.data.ch ?? 'no'); if (loss) { core.news({ t: '橘悠斗、相場の急落で大損', b: `資産は${man(r.nw)}まで減った。`, lv: 2, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` }); if (ch === 'warn') { bump(core, r, { trust: 15, like: 10 }, 'あなたの警告が正しかった'); core.remember(r, 'warned', 'あなたの警告を聞かず大損した。次は耳を傾けたい', 2); } if (ch === 'cheer') { bump(core, r, { like: -6 }, 'あおられて大損した'); } r.ab.pat = clamp(r.ab.pat + 8, 10, 95); } else { core.news({ t: '橘悠斗、勝負に勝つ', b: `資産は${man(r.nw)}に増えた。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); if (ch === 'warn' && !s.data.listen) bump(core, r, { comp: 6 }, '警告を気にせず勝った'); r.ab.risk = clamp(r.ab.risk + 4, 10, 98); } }, next: 0 },
    ] },
  // ---- 6. 高橋の勉強会（師弟になる）
  { k: 'takahashi', name: '高橋の勉強会', no: 4,
    start: (core) => { const r = byNo(core, 4); return r && core.day - core.st.start >= 60 ? r : null; },
    stages: [
      { card: (_core, _s, r) => ({ title: '高橋誠から投資の勉強会への誘い', icon: 'users', why: `${r.nm}が、仕事の後に開いている小さな投資の勉強会にあなたを誘っています`, now: '参加費は無料です', impact: '参加すると高橋と親しくなり、相談を受けるようになります', choices: [C('join', '参加する', ['好感度・信頼が上がる'], []), C('no', '遠慮する', [], [])], advice: '人の投資の考え方を聞くと、自分の方針を見直すきっかけになります' }),
        run: (core, s, r, ch) => { if (ch === 'join') { r.rel.n++; s.data.join = 1; bump(core, r, { like: 8, trust: 6 }, '勉強会に来てくれた', 'study'); return ok(`${r.nm}「来てくれてうれしいです」`); } return ok('遠慮しました', 'neu'); }, dflt: 'no', next: 80 },
      { at: (_core, s) => Number(s.data.join) === 1, card: (_core, _s, r) => ({ title: '高橋誠から相談', icon: 'advisor', why: `${r.nm}が「積立だけでいいのか迷っている。あなたのやり方を教えてほしい」と相談してきました`, now: `${r.nm}の資産 約${man(r.nw)}`, impact: '教えると、高橋はあなたを師と仰ぐようになります', choices: [C('teach', '分散と長期の考え方を教える', ['師弟の関係', '高橋の判断力が上がる'], []), C('bold', '集中投資の考え方を教える', ['高橋の成長が速くなるかも'], ['損失も大きくなるかも']), C('no', '自分で考えるよう伝える', [], [])], advice: '教えたことは相手の判断を変えます。相手の性格に合う考え方を伝えましょう' }),
        run: (core, s, r, ch) => { if (ch === 'no') return ok('自分で考えるよう伝えました', 'neu'); s.data.way = ch; if (!r.rel.tags.includes('pupil')) r.rel.tags.push('pupil'); if (ch === 'teach') { r.ab.judge = clamp(r.ab.judge + 6, 10, 95); r.pr.nPos = Math.max(r.pr.nPos, 8); r.pr.maxPos = Math.min(r.pr.maxPos, 0.15); } else { r.ab.risk = clamp(r.ab.risk + 10, 10, 95); r.pr.nPos = Math.max(3, r.pr.nPos - 3); r.pr.maxPos = Math.min(0.35, r.pr.maxPos + 0.1); } bump(core, r, { like: 10, trust: 12, owe: 15 }, '投資の考え方を教えてくれた', 'teach'); core.remember(r, 'mentor', 'あなたに投資を教わった', 4); return ok(`${r.nm}はあなたを師と仰ぐようになりました`); }, dflt: 'no', next: 240 },
      { act: (core, s, r) => { const good = r.ret > 0.03; core.news({ t: good ? '高橋誠「教わったことが生きた」' : '高橋誠「まだまだ勉強中です」', b: `直近1年の運用成績 ${(r.ret * 100).toFixed(1)}%。${s.data.way === 'teach' ? '分散を心がけている。' : '集中投資を続けている。'}`, lv: 1, rid: r.id, tone: good ? 'pos' : 'neu', go: `/rivals/p/${r.id}` }); if (good) bump(core, r, { like: 5, trust: 5 }, '教えのおかげで成果が出た'); }, next: 0 },
    ] },
  // ---- 7. 藤原の店舗拡大
  { k: 'fujiwara', name: '藤原の店舗拡大', no: 5,
    start: (core) => { const r = byNo(core, 5); const b = r?.biz.find((x) => x.st !== 'closed' && x.mg > 0); return r && b && core.day - core.st.start >= 80 ? r : null; },
    stages: [
      { act: (core, s, r) => { const b = r.biz.find((x) => x.st !== 'closed'); if (!b) return false; s.data.bid = b.id; core.news({ t: '藤原莉奈、キッチンカーを2台に', b: `${b.nm}の行列が評判に。店舗を持つ夢に一歩近づいた。`, lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => { const b = bizOf(r, s.data.bid); return { title: '藤原莉奈から店舗の共同出資の相談', icon: 'tag', why: `${r.nm}が、初めての店舗を開くための出資者を探しています`, now: `${b?.nm ?? '事業'}の売上 年${man(b?.rev ?? 0)}・出資の相談 200万円`, impact: '出資すると事業の持分を持ち、利益の配当を受けます', choices: [C('yes', '200万円を出資する', ['事業の持分・配当'], ['店舗の失敗のリスク'], { cost: '200万円', disabled: cashOk(core, 2e6) }), C('no', '見送る', [], [])], advice: '小さな店は立地と人気が勝負です。配当は利益しだいです' }; },
        run: (core, s, r, ch) => { const b = bizOf(r, s.data.bid); if (ch === 'yes' && b) { if (!stake(core, r, b, 2e6, `${b.nm}の店舗に出資`)) return ng('現金が足りません'); bump(core, r, { like: 10, trust: 8, owe: 15 }, '店舗に出資してくれた', 'fujiInv'); s.data.inv = 1; return ok(`出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）`); } return ok('見送りました', 'neu'); }, dflt: 'no', next: 60 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b || b.st === 'closed') return false; const amt = Math.min(r.cash * 0.6, b.rev * 0.5); if (amt > 2e5) expandBiz(core, r, b, amt); core.news({ t: `${b.nm}、1号店をオープン`, b: Number(s.data.inv) ? '藤原莉奈は「出資してくれた人のためにも成功させたい」と語る。' : '藤原莉奈の挑戦が新しい段階に入った。', lv: 1, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); }, next: 240 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b || b.st === 'closed') { core.news({ t: '藤原莉奈の店、閉店', b: 'キッチンカーに戻り、出直すという。', lv: 1, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` }); return; } core.news({ t: b.mg > 0 ? `${b.nm}、2号店を計画` : `${b.nm}、黒字化に苦戦`, b: `売上は年${man(b.rev)}・利益率${(b.mg * 100).toFixed(1)}%。`, lv: 1, rid: r.id, tone: b.mg > 0 ? 'pos' : 'neu', go: `/rivals/p/${r.id}` }); }, next: 0 },
    ] },
  // ---- 8. 天城のファンド
  { k: 'amagi', name: '天城のファンド', no: 8,
    start: (core) => { const r = byNo(core, 8); return r && core.g.totalAssets() >= 3e7 && core.day - core.st.start >= 100 ? r : null; },
    stages: [
      { act: (core, s, r) => { const cap = Math.min(r.cash * 0.4, 5e9); if (!rPay(r, cap)) return false; const b: RBiz = { id: `${r.id}B${core.st.nid++}`, nm: '天城ベンチャーズ1号ファンド', sec: 'startup' as SectorId, kind: 'group', rev: cap * 0.08, mg: 0.1, g: 0.18, own: 1, pOwn: 0, xo: [], cash: cap, debt: 0, emp: 8, d: core.day, st: 'run', val: cap, rh: [], fd: r.id }; r.biz.push(b); s.data.bid = b.id; core.news({ t: '天城蒼、新ファンドを設立', b: `規模 ${man(cap)}。AI・宇宙・バイオの創業期の会社に投資する。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => { const amt = Math.round(Math.min(core.g.s.cash * 0.1, 1e8) / 1e5) * 1e5; return { title: '天城ベンチャーズのファンドへの出資の誘い', icon: 'rocket', why: `${r.nm}が新しいファンドの出資者（LP）を募っています`, now: `出資の枠 ${man(amt)}・運用は数年`, impact: 'ファンドの持分を持ちます。成果は投資先の成功しだいで、元本割れもあります',
          choices: [C('yes', '出資する', ['多くの創業期の会社に分散'], ['長期間売れない・元本割れの可能性'], { cost: man(amt), disabled: amt < 1e6 ? '現金が足りません' : cashOk(core, amt) }), C('no', '見送る', [], [])], advice: 'ベンチャーのファンドは成果の差が大きく、結果が出るまで年単位の時間がかかります' }; },
        run: (core, s, r, ch) => { const b = bizOf(r, s.data.bid); const amt = Math.round(Math.min(core.g.s.cash * 0.1, 1e8) / 1e5) * 1e5; if (ch === 'yes' && b) { if (!stake(core, r, b, amt, `${b.nm}に出資`)) return ng('現金が足りません'); bump(core, r, { trust: 8, like: 4 }, 'ファンドに出資してくれた', 'amagiLp'); return ok(`ファンドに${man(amt)}を出資しました（持分 ${(b.pOwn * 100).toFixed(1)}%）`); } return ok('見送りました', 'neu'); }, dflt: 'no', next: 240 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b) return false; b.g += core.gauss() * 0.1; core.news({ t: '天城ベンチャーズ1号ファンド、中間報告', b: `評価額 ${man(b.val)}（設立時の${((b.val / Math.max(1, b.rh[0] ?? b.val)) * 100).toFixed(0)}%）。`, lv: 1, rid: r.id, tone: b.g > 0.1 ? 'pos' : 'neu', go: `/rivals/p/${r.id}` }); }, next: 480 },
      { act: (core, s, r) => { const b = bizOf(r, s.data.bid); if (!b || b.st === 'closed') return; const eq = bizEquity(core.view(), b); const pay = Math.max(0, eq); const mine = Math.floor(pay * b.pOwn); if (mine > 0) core.g.earnCash(mine, 'rivalInc', `${b.nm}の満期の分配（持分${(b.pOwn * 100).toFixed(1)}%）`); if (b.pOwn > 0) core.g.applyTax(mine - (b.pCost ?? 0)); rEarn(r, Math.floor(pay * b.own)); b.st = 'closed'; b.cash = 0; b.pOwn = 0; core.news({ t: '天城ベンチャーズ1号ファンドが満期', b: `出資者への分配の合計 ${man(pay)}。${mine > 0 ? `あなたの受け取り ${man(mine)}。` : ''}`, lv: mine > 0 ? 2 : 1, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); }, next: 0 },
    ] },
  // ---- 9. 九条の再開発
  { k: 'kujo', name: '九条の再開発', no: 7,
    start: (core) => { const r = byNo(core, 7); return r && core.day - core.st.start >= 150 ? r : null; },
    stages: [
      { act: (core, s, r) => { const v = core.view(); const regs = Object.keys(v.land); if (!regs.length) return false; const reg = regs.sort((a, b) => v.land[a].vac - v.land[b].vac)[0]; s.data.reg = reg; s.data.land0 = v.land[reg].land; const cost = Math.min(r.cash * 0.5, 3e10); if (!rPay(r, cost)) return false; s.data.cost = cost; core.news({ t: `九条エステート、${regionName(reg)}で大型の再開発`, b: `総事業費 ${man(cost)}。完成は約2年後。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); },
        card: (core, s, r) => { const amt = Math.round(Math.min(core.g.s.cash * 0.2, 5e8) / 1e5) * 1e5; return { title: '九条麗華から再開発への共同出資の誘い', icon: 'building', why: `${r.nm}が${regionName(String(s.data.reg))}の再開発の出資者を募っています`, now: `出資の枠 ${man(amt)}・完成まで約2年`, impact: '完成時に、地域の地価の変化に応じた額で精算されます（下がれば元本割れ）',
          choices: [C('yes', '共同で出資する', ['地価が上がれば利益'], ['2年間お金が拘束される・地価が下がれば損'], { cost: man(amt), disabled: amt < 1e6 ? '現金が足りません' : cashOk(core, amt) }), C('no', '見送る', [], [])], advice: '再開発は地域の地価と空室率の動きしだいです。資金を2年寝かせても困らないか確かめましょう' }; },
        run: (core, s, r, ch) => { const amt = Math.round(Math.min(core.g.s.cash * 0.2, 5e8) / 1e5) * 1e5; if (ch === 'yes') { if (!core.g.payCash(amt, 'rival', `${regionName(String(s.data.reg))}の再開発に出資`)) return ng('現金が足りません'); rEarn(r, amt); s.data.mine = amt; core.st.ach.jv = (core.st.ach.jv ?? 0) + 1; bump(core, r, { trust: 8, like: 4 }, '再開発に出資してくれた', 'kujoInv'); return ok(`${man(amt)}を出資しました`); } return ok('見送りました', 'neu'); }, dflt: 'no', next: 480 },
      { act: (core, s, r) => { const v = core.view(); const L = v.land[String(s.data.reg)]; const k = L ? clamp(L.land / Number(s.data.land0) * (1.05 + (0.1 - L.vac) * 0.5), 0.5, 2) : 1; const back = Math.floor(Number(s.data.cost) * k); rEarn(r, back); r.real += back - Number(s.data.cost); const mine = Number(s.data.mine ?? 0); if (mine > 0) { const pay = Math.floor(mine * k); if (rPay(r, pay)) { core.g.earnCash(pay, 'rival', `${regionName(String(s.data.reg))}の再開発の精算`); core.g.applyTax(pay - mine); } } core.news({ t: `九条エステートの${regionName(String(s.data.reg))}再開発が完成`, b: `事業の価値は投資額の${Math.round(k * 100)}%に。${mine > 0 ? `あなたへの精算 ${man(Math.floor(mine * k))}。` : ''}`, lv: 2, rid: r.id, tone: k >= 1 ? 'pos' : 'neg', go: `/rivals/p/${r.id}` }); s.data.mine = 0; }, next: 0 },
    ] },
  // ---- 10. モーガンの日本進出
  { k: 'morgan', name: 'モーガンの日本進出', no: 9,
    start: (core) => { const r = byNo(core, 9); return r && core.day - core.st.start >= 200 && core.view().cyc < 0 ? r : null; },
    stages: [
      { act: (core, s, r) => { const jp = core.view().cands.filter((c) => c.home); let spent = 0; for (const c of jp.slice(0, 40).sort((a, b) => b.f.val - a.f.val).slice(0, 4)) spent += buy(core, r, c.cid, Math.min(r.cash * 0.05, 3e10), '日本株への本格投資'); s.data.spent = spent; core.news({ t: 'モーガン・グローバル、日本株を大量に購入', b: `「日本の企業は割安だ」。購入額 約${man(spent)}。`, lv: 2, rid: r.id, tone: 'pos', go: `/rivals/p/${r.id}` }); }, next: 60 },
      { card: (_core, _s, r) => ({ title: 'エリック・モーガンから会食の誘い', icon: 'globe', why: `日本での投資を広げている${r.nm}が、日本の有力な投資家と会いたがっています`, now: '費用は相手持ちです', impact: '会うと海外の大物とのつながりができます', choices: [C('go', '会う', ['好感度・面識', '情報を得られる'], []), C('no', '断る', [], [])], advice: '海外の投資家の見方は、国内の相場を考える参考になります' }),
        run: (core, s, r, ch) => { if (ch === 'go') { r.rel.n++; r.rel.intel = Math.max(r.rel.intel, 1) as Rival['rel']['intel']; bump(core, r, { like: 8, trust: 5 }, '日本での会食に応じてくれた', 'morganMeet'); s.data.met = 1; return ok(`${r.nm}「日本の会社は、まだ評価されていない価値を持っている」`); } return ok('断りました', 'neu'); }, dflt: 'no', next: 180 },
      { act: (core, s, r) => { const target = core.st.list.filter((o) => o !== r && o.st === 'active' && o.nat === 'JP').flatMap((o) => o.biz.filter((b) => b.st !== 'closed' && b.own >= 0.5 && b.pOwn === 0).map((b) => ({ o, b }))).sort((a, b) => b.b.val - a.b.val).find((x) => x.b.val * x.b.own * 1.3 < r.cash); if (!target) return; const price = target.b.val * target.b.own * 1.3; if (!rPay(r, price)) return; rEarn(target.o, price); target.o.biz = target.o.biz.filter((x) => x !== target.b); r.biz.push(target.b); core.logTrade(r, `${target.b.nm}を${man(price)}で買収`); core.news({ t: `モーガン、${target.o.nm}の${target.b.nm}を買収`, b: `買収額 ${man(price)}。海外の資本が日本の会社を手に入れた。${Number(s.data.met) ? '会食で聞いた「評価されていない価値」の一つだったのかもしれない。' : ''}`, lv: 2, rid: r.id, rid2: target.o.id, tone: 'neu', go: `/rivals/p/${r.id}` }); }, next: 0 },
    ] },
  // ---- 11. 東雲の後継者（どちらを支持するかで、後継者との関係が変わる）
  { k: 'shinonome', name: '東雲の後継者', no: 10,
    start: (core) => { const r = byNo(core, 10); return r && (r.age >= 70 || core.day - core.st.start >= 480) ? r : null; },
    stages: [
      { act: (core, _s, r) => { core.news({ t: '東雲グループ、後継者選びが本格化', b: `${r.nm}（${r.age}歳）の後継をめぐり、長男と、改革派の役員の名前が挙がる。`, lv: 2, rid: r.id, tone: 'neu', go: `/rivals/p/${r.id}` }); },
        card: (_core, _s, r) => ({ title: '東雲宗一郎から後継者についての相談', icon: 'users', why: `${r.nm}が「外の目で見て、どちらが良いと思うか」とあなたに意見を求めています`, now: '候補は、手堅い長男と、改革派の役員です', impact: 'あなたの意見は後継者との関係に残ります',
          choices: [C('son', '長男を推す（手堅い経営）', ['長男が継げば良好な関係'], ['改革派に恨まれるかも']), C('reform', '改革派の役員を推す（攻めの経営）', ['改革派が継げば良好な関係'], ['長男に恨まれるかも']), C('no', '意見を控える', [], [])], advice: '後継者の方針によって、東雲グループとの付き合い方が変わります' }),
        run: (core, s, r, ch) => { s.data.pick = ch; if (ch !== 'no') { r.rel.n++; bump(core, r, { trust: 6 }, '後継の相談に乗ってくれた'); } return ok(ch === 'no' ? '意見を控えました' : `${r.nm}「参考にしよう」`, 'neu'); }, dflt: 'no', next: 200 },
      { act: (core, s, r) => { const pick = core.rnd() < 0.55 ? 'son' : 'reform'; s.data.won = pick; const h = core.g.rivals?.retireWithHeir(r, '後継者に経営を譲る', pick === 'son' ? 'steady' : 'reform'); if (!h) return; if (s.data.pick === pick) { bump(core, h, { like: 20, trust: 12 }, '後継者に推してくれた'); core.remember(h, 'backed', 'あなたが自分を後継者に推してくれた', 4); } else if (s.data.pick && s.data.pick !== 'no') { bump(core, h, { like: -12, wary: 10 }, '別の候補を推した'); core.remember(h, 'opposed', 'あなたは別の候補を推した', -3); } core.news({ t: `東雲グループの新会長に${h.nm}`, b: pick === 'son' ? '手堅い経営を受け継ぐと表明。' : '大胆な改革を進めると宣言。', lv: 3, rid: h.id, rid2: r.id, tone: 'neu', go: `/rivals/p/${h.id}` }); }, next: 0 },
    ] },
  // ---- 12. 恩返し（大きな恩のある人が、事業の機会を持ってくる）
  { k: 'ongaeshi', name: '恩返し', no: 0, repeat: true,
    start: (core) => core.st.list.find((r) => r.st === 'active' && r.rel.owe >= 50 && r.rel.tags.includes('benefactor') && r.biz.some((b) => b.st !== 'closed' && b.own >= 0.5 && b.mg > 0) && !core.st.stories.some((s) => s.k === 'ongaeshi' && s.rid === r.id && (!s.done || core.day - (s.log[0]?.d ?? 0) < 720))) ?? null,
    stages: [
      { card: (core, s, r) => { const b = r.biz.find((x) => x.st !== 'closed' && x.own >= 0.5 && x.mg > 0)!; s.data.bid = b.id; const eq = bizEquity(core.view(), b); const amt = Math.round(Math.min(core.g.s.cash * 0.3, eq * 0.1) / 1e4) * 1e4; s.data.amt = amt; return { title: `${r.nm}から特別な出資の話`, icon: 'handshake', why: `以前の恩を忘れていない${r.nm}が、${b.nm}の株を評価より3割安く譲りたいと言っています`, now: `出資額 ${man(amt)}（評価の約${man(amt / 0.7)}分の持分）`, impact: '割安に会社の持分を持てます', choices: [C('yes', '受ける', ['割安に持分を得る'], ['会社の業績のリスク'], { cost: man(amt), disabled: amt < 1e5 ? '現金が足りません' : cashOk(core, amt) }), C('no', '気持ちだけ受け取る', ['好感度が上がる'], [])], advice: '割安でも、会社の業績が落ちれば価値は下がります' }; },
        run: (core, s, r, ch) => { const b = bizOf(r, s.data.bid); const amt = Number(s.data.amt); if (ch === 'yes' && b) { if (!core.g.payCash(amt, 'rival', `${b.nm}の持分を譲り受け（恩返し）`)) return ng('現金が足りません'); const eq = Math.max(1, bizEquity(core.view(), b)); const sh = Math.min(b.own * 0.5, amt / 0.7 / eq); b.own -= sh; b.pOwn += sh; b.pCost = (b.pCost ?? 0) + amt; rEarn(r, amt); r.rel.owe = Math.max(0, r.rel.owe - 40); core.st.ach.favor = (core.st.ach.favor ?? 0) + 1; core.remember(r, 'repaid', 'あなたに恩を返した', 3); return ok(`${b.nm}の持分 ${(sh * 100).toFixed(1)}%を譲り受けました`); } bump(core, r, { like: 10 }, '恩返しを辞退された'); return ok('気持ちだけ受け取りました'); }, dflt: 'no', next: 0 },
    ] },
];
export const STORY_MAP: Record<string, StoryDef> = Object.fromEntries(STORIES.map((s) => [s.k, s]));
void sur;
