// 画面ごとのアドバイザーの提案（v15）。公開されている数字だけを使い、根拠・期待できること・リスクを並べる。
// 将来の値動きや成否は分からないので、「見込み」の確からしさも示し、判断はプレイヤーに任せる。
import { MessagesSquare, ArrowRight } from 'lucide-preact';
import { game, hrefOf, rev } from '../store';
import { cls } from '../format';
import { metrics, needStaff, steadyMargin } from '../../engine/firm/model';
import { FIRM_IND } from '../../engine/firm/industries';
import { compareListing } from '../../engine/firm/ipo';
import { divMetrics } from '../../engine/dividends';
import { dayChange } from '../../engine/market';
import type { FirmIndId } from '../../engine/firm/types';

export interface Tip { title: string; why: string; merit: string; risk: string; conf: '低' | '中' | '高'; go?: [string, string] }
export type AdviceCtx =
  | { kind: 'stock'; cid: string }
  | { kind: 'firm'; id: string }
  | { kind: 'found'; ind: FirmIndId; capital: number; emp: number; loan: number; cash: number; months: number }
  | { kind: 'ipo'; id: string }
  | { kind: 'world' };

const man = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(Math.abs(v) >= 1e10 ? 0 : 1)}億円` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万円`);
const pc = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

function stockTips(cid: string): Tip[] {
  const g = game, c = g.company(cid);
  if (!c) return [];
  const out: Tip[] = [];
  const h = g.s.holdings[cid];
  const dm = divMetrics(c, g.fxOf(c));
  // 同じ業種の上場企業の株価収益率（中央値）と比べる
  const peers = g.s.companies.filter((x) => x.sector === c.sector && x.status === 'listed' && x.id !== c.id).map((x) => divMetrics(x, g.fxOf(x)).per).filter((v): v is number => v !== null && v > 0 && v < 200).sort((a, b) => a - b);
  const medPe = peers.length ? peers[Math.floor(peers.length / 2)] : null;
  if (h && h.shares > 0) {
    const avg = h.cost / h.shares, pl = c.price / avg - 1;
    const share = (h.shares * c.price) / Math.max(1, g.stockValue());
    if (pl <= -0.15) out.push({ title: '損切りを検討する局面', why: `取得単価 ${Math.round(avg).toLocaleString()}円に対して ${pc(pl)}。${c.margin < 0 ? '会社は赤字です。' : ''}`, merit: '損失を確定させて、資金を見通しの良い投資先に回せます（売却損は年内の利益と相殺されます）', risk: '売った後に反発することもあります。業績が崩れていないなら、持ち続ける判断もあります', conf: '中' });
    if (pl >= 0.3) out.push({ title: '一部の利益確定を検討', why: `含み益 ${pc(pl)}。保有株式の${pc(share)}をこの銘柄が占めています`, merit: '上昇分の一部を確保し、値下がりへの備えになります', risk: 'さらに上がった場合の利益を逃します。売却益には約20%の税金がかかります', conf: '中' });
    else if (share > 0.35) out.push({ title: '1銘柄への集中を減らす', why: `保有株式の${pc(share)}がこの銘柄です`, merit: '1社の悪材料で資産が大きく減るのを避けられます', risk: '分散するとこの銘柄が大きく上がったときの利益は小さくなります', conf: '高' });
  }
  if (medPe && dm.per) {
    const r = dm.per / medPe;
    if (r < 0.75) out.push({ title: '同業より割安な水準', why: `株価収益率 ${dm.per.toFixed(1)}倍（同業の中央値 ${medPe.toFixed(1)}倍）`, merit: '業績が保たれれば、見直されて上がる余地があります', risk: '割安には理由（成長の鈍化・業績悪化の予想）があることも多いです', conf: '低' });
    else if (r > 1.5) out.push({ title: '同業より割高な水準', why: `株価収益率 ${dm.per.toFixed(1)}倍（同業の中央値 ${medPe.toFixed(1)}倍）`, merit: '高い成長が続けば、この水準でも買われ続けることがあります', risk: '成長が鈍ると、大きく下がりやすい水準です', conf: '低' });
  }
  if (c.earningsDay - g.day >= 0 && c.earningsDay - g.day <= 5) out.push({ title: '決算発表が近い', why: `あと${c.earningsDay - g.day}日で決算発表です`, merit: '予想を上回れば上がる可能性があります', risk: '予想を下回ると大きく下がることがあります。発表前に買い増すかは慎重に', conf: '中' });
  const y10 = g.bondYield(10);
  if (dm.yld > 0 && dm.yld > y10 / 100 + 0.01) out.push({ title: '配当利回りが国債を上回る', why: `配当利回り ${pc(dm.yld, 2)}・10年国債 ${y10.toFixed(2)}%`, merit: '持っている間、定期的な現金収入が見込めます', risk: '業績が悪化すると減配されることがあり、株価は国債より大きく動きます', conf: '中' });
  if (dayChange(c) <= -0.06) out.push({ title: '本日大きく下げています', why: `前日比 ${pc(dayChange(c), 1)}`, merit: '一時的な売られすぎなら買う機会になります', risk: '悪材料が出ていることがあります。関連ニュースを先に確認しましょう', conf: '低' });
  return out;
}

function firmTips(id: string): Tip[] {
  const sim = game.firm, f = sim?.firm(id);
  if (!sim || !f || f.state !== 'active') return [];
  const out: Tip[] = [];
  const m = metrics(f);
  const need = needStaff(f);
  const burn = Math.max(0, -m.ebitda) / 12;
  if (f.ap > 0) out.push({ title: 'まず資金を入れる', why: `支払いの延滞が ${man(f.ap)} あります`, merit: '倒産を避け、取引先・銀行の信用を守れます', risk: '増資は持株比率が下がり、借入は利息がかかります', conf: '高', go: [`/firm/${id}/fund`, '資金調達へ'] });
  else if (burn > 0 && f.cash < burn * 6) out.push({ title: '資金が尽きる前に調達する', why: `今の赤字（月 ${man(burn)}）が続くと、現金は約${Math.max(0, Math.floor(f.cash / burn))}か月分です`, merit: '余裕のあるうちのほうが、良い条件で借りられます', risk: '赤字の原因を直さないと、調達しても同じことが起きます', conf: '中', go: [`/firm/${id}/fund`, '資金調達へ'] });
  if (f.ind !== 'conv' && f.ind !== 'holding' && need > 0) {
    if (f.emp > need * 1.2) out.push({ title: '人員が多すぎる', why: `従業員 ${f.emp}人・事業に必要なのは約${Math.round(need)}人`, merit: `採用目標を合わせると、年 ${man((f.emp - need) * 450e4)} 前後の人件費が減ります`, risk: '人員削減は退職金がかかり、士気と信用が下がります。採用目標を下げて自然に減らす方法もあります', conf: '高', go: [`/firm/${id}/hr`, '人事へ'] });
    else if (f.emp < need * 0.8) out.push({ title: '人手が足りない', why: `従業員 ${f.emp}人・事業に必要なのは約${Math.round(need)}人`, merit: '拠点の能力を使い切れていないので、採用で売上が伸びる見込みです', risk: '人件費が先に増えます。人手不足の時期は採用に時間がかかります', conf: '中', go: [`/firm/${id}/hr`, '人事へ'] });
  }
  const bad = f.segs.find((s) => s.units > 0 && s.op30 < 0 && f.segs.length > 1);
  if (bad) out.push({ title: `不採算の${FIRM_IND[bad.ind].name}を見直す`, why: `直近30日の事業の利益が赤字（年換算 ${man(bad.op30 * 12)}）`, merit: '撤退・売却すれば会社全体の利益率が上がります', risk: '立ち上がりの途中なら、待てば黒字になることもあります', conf: '中', go: [`/firm/${id}/biz`, '事業へ'] });
  if (f.playerCeo && f.execPay * 12 > Math.max(0, m.op) * 0.5 && f.execPay > 50e4) out.push({ title: '役員報酬が利益に比べて高い', why: `役員報酬 年 ${man(f.execPay * 12)}・営業利益 年 ${man(m.op)}`, merit: '会社に現金を残せば、拠点の増設や借入の返済に回せます', risk: '個人の手取りは減ります。配当で受け取る方法もあります', conf: '中', go: [`/firm/${id}/hr`, '人事へ'] });
  if (m.op > 0 && f.cash > Math.max(5e7, (m.rev - m.op) / 12 * 6) && f.segs.some((s) => s.op30 > 0)) out.push({ title: '黒字の拠点を増やす余地', why: `現金 ${man(f.cash)}・営業利益 年 ${man(m.op)}`, merit: '拠点が増えるほど本社の経費が薄まり、利益率が上がります', risk: '立ち上がりの数か月は赤字になります。景気が悪くなると回収に時間がかかります', conf: '中', go: [`/firm/${id}/biz`, '事業へ'] });
  return out;
}

function foundTips(x: Extract<AdviceCtx, { kind: 'found' }>): Tip[] {
  const d = FIRM_IND[x.ind];
  const out: Tip[] = [];
  if (x.months < 6) out.push({ title: '資本金が少なめ', why: `売上がなくても続けられる期間は約${Math.max(0, x.months)}か月です。${d.unit}の立ち上がりには約${d.ramp}日かかります`, merit: '資本金を増やすか、最初の人数を減らすと、黒字になるまで持ちこたえられます', risk: '自己資金を多く入れると、失敗したときの個人の損失も大きくなります', conf: '高' });
  const margin = steadyMargin(d);
  if (margin < 0.06) out.push({ title: '利益率の低い業種', why: `標準的な規模での営業利益率は約${pc(margin, 1)}です`, merit: '景気に左右されにくく、規模が大きくなれば安定して稼げます', risk: '拠点が少ないうちは本社の経費や役員報酬で赤字になりやすいです', conf: '中' });
  else if (margin > 0.15) out.push({ title: '利益率の高い業種', why: `標準的な規模での営業利益率は約${pc(margin, 1)}です`, merit: '軌道に乗れば大きく稼げます', risk: '立ち上がりが遅い・初期費用が大きい・競争が激しいことが多いです', conf: '中' });
  if (x.loan > 0) out.push({ title: '個人保証つきの借入', why: `創業融資 ${man(x.loan)}`, merit: '持株比率を下げずに資金を増やせます', risk: '会社が倒産すると、返しきれなかった分をあなたが返済します', conf: '高' });
  if (x.capital > x.cash * 0.6) out.push({ title: '手元の現金の大半を出資する', why: `出資額 ${man(x.capital)}・あなたの現金 ${man(x.cash)}`, merit: '会社の資金に余裕ができます', risk: '生活費や他の投資に回すお金がなくなります。一部は手元に残すのが無難です', conf: '中' });
  if (d.license) out.push({ title: `${d.license.name}が必要`, why: `取得費用 ${man(d.license.cost)}`, merit: '参入できる会社が少ないため、競争は比較的穏やかです', risk: '費用と最低資本金のハードルがあります', conf: '高' });
  return out;
}

function ipoTips(id: string): Tip[] {
  const sim = game.firm, f = sim?.firm(id);
  if (!sim || !f || f.listing.status !== 'private') return [];
  const c = compareListing(sim, f, 'growth');
  const m = metrics(f);
  const out: Tip[] = [];
  const net = c.listed.raise - c.listed.prep - c.listed.upkeep * 3;
  out.push({ title: net > 0 ? '上場で調達できる額が費用を上回る見込み' : '上場の費用に見合わない可能性', why: `公募で約${man(c.listed.raise)}・準備費用 約${man(c.listed.prep)}・上場維持費 年 約${man(c.listed.upkeep)}`, merit: '大きな資金を株式で集められ、知名度と採用でも有利になります', risk: '株価の変動・決算の開示・アクティビスト・敵対的買収の対象になります。IPO市場が冷えると公募価格が下がります', conf: '低' });
  if (m.growth < 0.1 && m.op > 0) out.push({ title: '非上場のままでも育てられる', why: `売上の伸びは ${pc(m.growth)}・営業利益 年 ${man(m.op)}`, merit: '上場の費用がかからず、長期の判断をしやすいままです', risk: '大きな資金が必要になったときの選択肢が限られます', conf: '中' });
  return out;
}

function worldTips(): Tip[] {
  const g = game, wx = g.wx, home = wx.country('mizuho');
  const out: Tip[] = [];
  const big = g.s.news.filter((n) => n.importance >= 3 && g.day - n.day <= 10).slice(0, 2);
  for (const n of big) out.push({ title: n.title, why: '直近10日の重大な経済ニュースです', merit: '関係する業界・企業の株価や事業の売上に影響が出る可能性があります（ニュースの詳細に関係先があります）', risk: '影響の大きさや期間は予想どおりになるとは限りません', conf: '低', go: ['/news', 'ニュースを見る'] });
  const ph = home.phase;
  if (ph === 'recession' || ph === 'crisis' || ph === 'depression') out.push({ title: '国内は景気の後退局面', why: '景気指標が悪化しています', merit: '株価が下がった局面での積立は、長い目で見ると平均の買値を下げられます', risk: '底がいつかは分かりません。生活費の現金を確保してから', conf: '低', go: ['/world', '世界経済を見る'] });
  if (home.rate - home.rateEff > 0.4) out.push({ title: '金利の上昇が続いている', why: `政策金利 ${home.rate.toFixed(2)}%`, merit: '銀行・保険には追い風、預金・国債の利回りが上がります', risk: '借入の多い会社・不動産・成長株には逆風です', conf: '中' });
  return out;
}

export function tipsFor(ctx: AdviceCtx): Tip[] {
  try {
    if (ctx.kind === 'stock') return stockTips(ctx.cid);
    if (ctx.kind === 'firm') return firmTips(ctx.id);
    if (ctx.kind === 'found') return foundTips(ctx);
    if (ctx.kind === 'ipo') return ipoTips(ctx.id);
    return worldTips();
  } catch { return []; }
}

/** アドバイザーの提案（根拠・期待できること・リスク）。提案がなければ何も出さない */
export function AdviceBox({ ctx, max = 3, title = 'アドバイザーの提案' }: { ctx: AdviceCtx; max?: number; title?: string }) {
  rev.value;
  const tips = tipsFor(ctx).slice(0, max);
  if (!tips.length) return null;
  return (
    <section class="panel advice">
      <div class="panel-head"><h2><MessagesSquare />{title}</h2><a class="link" href={hrefOf('/advisor')}>相談する<ArrowRight /></a></div>
      <ul class="advice-list">
        {tips.map((t) => (
          <li>
            <div class="advice-t"><b>{t.title}</b><span class={cls('tag', t.conf === '高' ? 'pos' : t.conf === '低' ? '' : 'gold')}>確からしさ {t.conf}</span></div>
            <dl>
              <div><dt>根拠</dt><dd>{t.why}</dd></div>
              <div><dt>期待できること</dt><dd>{t.merit}</dd></div>
              <div><dt>リスク</dt><dd>{t.risk}</dd></div>
            </dl>
            {t.go && <a class="btn sm" href={hrefOf(t.go[0])}>{t.go[1]}<ArrowRight /></a>}
          </li>
        ))}
      </ul>
      <p class="tiny sub advice-note">公開されている数字からの見立てで、将来を約束するものではありません。最後はあなたが判断してください。</p>
    </section>
  );
}
