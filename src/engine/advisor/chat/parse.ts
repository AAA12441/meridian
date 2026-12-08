// 質問文の読み取り（v25）：何について（対象・分野）、何を知りたいか（理由・判断・方法・試算…）を分けて取り出す。
// 決まった質問文との一致ではなく、「対象 × 聞き方 × いまの画面 × 直前の会話」の組み合わせで回答の種類を決める。
// 外部のAI・乱数は使わない。
import type { Game } from '../../game';
import { SECTORS } from '../../data';
import { FUND_MAP, type FundId } from '../../funds/defs';
import { WORLD_MAP, isoOf } from '../../wx/world/registry';
import { normalize } from '../intent';
import { findCompanies, findCountries, findFirms, findFunds, playerFirms, resolveStock } from '../tools';
import type { ChatMem, Ref } from './types';

export interface Feat {
  why: boolean; should: boolean; whatif: boolean; howto: boolean; compare: boolean; evalq: boolean; forecast: boolean; explain: boolean; screen: boolean; proscons: boolean;
  buy: boolean; sell: boolean; pick: boolean; todo: boolean;
  /** これ・この（いま見ている画面の対象） */
  deictic: boolean;
  /** それ・その・さっきの（直前の会話の対象） */
  anaphor: boolean;
  /** その中で・どれが・どっち（直前に挙げた候補から選ぶ） */
  listRef: boolean;
  dStock: boolean; dPf: boolean; dFirm: boolean; dWorld: boolean; dMoney: boolean; dCareer: boolean; dEstate: boolean; dCasino: boolean; dNews: boolean;
}

export interface Screen { kind: 'stock' | 'lstock' | 'fund' | 'firm' | 'firmNew' | 'country' | 'world' | 'news' | 'portfolio' | 'casino' | 'career' | 'estate' | 'dividend' | 'advisor' | 'home' | 'other'; ref?: Ref }

export interface Parse {
  raw: string; n: string; f: Feat;
  refs: Ref[];
  /** 金額（円） */
  amount?: number;
  years?: number;
  sector?: { id: string; name: string };
  screen: Screen;
  route: string;
}

const re = {
  why: /(なぜ|何故|どうして|なんで|理由|原因|わけは|要因)/,
  should: /(べき|ほうが(いい|良い|よい)|方が(いい|良い|よい)|していい|して良い|どうすれば|どうしたら|どうすべき|おすすめ|お勧め|買い時|売り時|いいですか|良いですか|いい\??$|か\?$)/,
  whatif: /(したら|すると|あったら|買ったら|売ったら|投資したら|どうなる|なったら|場合)/,
  howto: /(方法|やり方|するには|には(どう|何)|手順|始め方|どうやって|仕方|コツ|条件)/,
  compare: /(比較|比べ|くらべ|どっち|どちら|違い|vs|対)/,
  evalq: /(評価|分析|診断|点検|チェック|どう(思|見|です|でしょう|かな|\?|$)|大丈夫|問題(は|が)?(ある|ない)|状況|状態)/,
  forecast: /(予測|予想|見通し|今後|将来|\d+年後|これから|可能性|確率)/,
  explain: /(とは|って(何|なに|どういう)|意味|解説|説明|しくみ|仕組み|どういうこと|何ですか|なんですか)/,
  screen: /(この画面|このページ|この(表|グラフ|チャート|数字|指標)|画面の見方|見方|読み方)/,
  proscons: /(メリット|デメリット|利点|欠点|長所|短所|良い点|悪い点)/,
  buy: /(買|購入|投資(し|す)|仕込)/,
  sell: /(売|手放|損切|利確|利益確定|処分)/,
  pick: /(おすすめ|お勧め|オススメ|有望|狙い目|何を買|どれを買|どの(株|銘柄|ファンド)|買うべき(株|銘柄)|(株|銘柄|ファンド).{0,10}(教えて|紹介|選んで|探して|ある\?|は\?))/,
  todo: /(何を?(す|やれ|した)|次に|優先|やること|どうすれば(いい|良い|よい)|どうしたら(いい|良い|よい)|どうすべき|一手)/,
  deictic: /(これ|この(株|銘柄|会社|企業|国|ファンド|物件|ニュース)|こちら|ここ(は|の|を|で)|表示(中|されている))/,
  anaphor: /(それ|その(株|銘柄|会社|企業|国|ファンド)|そこ(は|の|を)|さっきの|先ほどの|同じ(株|銘柄|会社))/,
  listRef: /(その中|この中|そのうち|中で|うちで|どれ(が|を|に)|どっち|どちら|それら|この[2-9二三四五]社|その[2-9二三四五]社)/,
  dStock: /(株|銘柄|ファンド|投資信託|etf|インデックス|per|pbr|配当|損切|利確|利益確定|含み(損|益)|値上が|値下が|下落|上昇|急落|急騰)/,
  dPf: /(ポートフォリオ|保有(株|資産|銘柄)|持ち株|資産配分|分散|運用)/,
  dFirm: /(会社|自社|経営|事業|従業員|社員|人件費|固定費|赤字|黒字|倒産|上場|起業|拠点|店舗|工場|施設|設備投資|倉庫|発電所|研究所|稼働率|資金繰り|資金調達|増資|株主(構成|総会)|役員報酬)/,
  dWorld: /(世界|経済|景気|金利|利上げ|利下げ|インフレ|デフレ|物価|gdp|為替|円安|円高|ドル|成長(率|して|してる)|失業|中央銀行|貿易|不況|好況|リセッション)/,
  dMoney: /(資産|お金|稼|貯|借金|返済|ローン|負債|生活費|支出|節約|優先|目標|改善|プレイ|収入|貯金|家計)/,
  dCareer: /(仕事|転職|就職|求人|職業|キャリア|年収|月収|給料|給与|スキル|資格|講座|勉強|学校)/,
  dEstate: /(不動産|物件|家賃|空室|入居)/,
  dCasino: /(カジノ|ギャンブル|賭け|ルーレット|スロット|ブラックジャック|バカラ|ポーカー|ダイス|ハイロー|ハイ&ロー|宝くじ|競馬|馬券|ジャックポット|必勝)/,
  dNews: /(ニュース|報道|出来事|イベント)/,
};

/** 「100万円」「1.5億」「3000万」「50,000円」→ 円。単位（億・万・円）がない数字は金額とみなさない */
export function parseAmount(text: string): number | undefined {
  const t = text.normalize('NFKC').replace(/,/g, '');
  const m = /(\d+(?:\.\d+)?)\s*(兆|億|千万|百万|万|千)?\s*(円)?/g;
  let best: number | undefined;
  for (let x = m.exec(t); x; x = m.exec(t)) {
    if (!x[2] && !x[3]) continue;
    const after = t.slice(x.index + x[0].length, x.index + x[0].length + 2);
    if (/^(年|か月|ヶ月|日|株|社|人|%|倍|件)/.test(after)) continue;
    const mul = x[2] === '兆' ? 1e12 : x[2] === '億' ? 1e8 : x[2] === '千万' ? 1e7 : x[2] === '百万' ? 1e6 : x[2] === '万' ? 1e4 : x[2] === '千' ? 1e3 : 1;
    let v = parseFloat(x[1]) * mul;
    // 「1億5000万円」のように続く場合
    const rest = /^(\d+)\s*(万)/.exec(t.slice(x.index + x[0].length));
    if (x[2] === '億' && rest) v += parseFloat(rest[1]) * 1e4;
    if (v > 0 && (best === undefined || v > best)) best = Math.round(v);
  }
  return best;
}

/** いま開いている画面と、そこに出ている対象 */
export function screenOf(g: Game, route: string): Screen {
  const p = route.split('/').filter(Boolean);
  if (p[0] === 'stock' && p[1]) { const c = g.company(p[1]); return { kind: 'stock', ref: c && c.status !== 'delisted' ? { k: 'stock', id: c.id, name: c.name } : undefined }; }
  if (p[0] === 'lstock' && p[1]) { const r = resolveStock(g, `L${p[1]}`); return { kind: 'lstock', ref: r.c ? { k: 'stock', id: r.c.id, name: r.c.name } : r.row ? { k: 'lstock', id: r.row.id, name: r.row.name } : undefined }; }
  if (p[0] === 'fund' && p[1]) { const d = FUND_MAP[p[1] as FundId]; return { kind: 'fund', ref: d ? { k: 'fund', id: d.id, name: d.short || d.name } : undefined }; }
  if (p[0] === 'firm') {
    if (p[1] === 'new') return { kind: 'firmNew' };
    const f = p[1] ? g.firm?.firm(p[1]) : undefined;
    return { kind: 'firm', ref: f ? { k: 'firm', id: f.id, name: f.name } : undefined };
  }
  if (p[0] === 'world') {
    if ((p[1] === 'n' || p[1] === 'country') && p[2]) { const d = WORLD_MAP[p[2].toUpperCase()] ?? WORLD_MAP[isoOf(p[2])]; return { kind: 'country', ref: d ? { k: 'country', id: d.iso, name: d.name } : undefined }; }
    return { kind: 'world' };
  }
  if (p[0] === 'news' || p[0] === 'calendar') return { kind: 'news' };
  if (p[0] === 'portfolio' || p[0] === 'history' || p[0] === 'funds' || p[0] === 'etf' || p[0] === 'market' || p[0] === 'stocks' || p[0] === 'sectors' || p[0] === 'bonds') return { kind: 'portfolio' };
  if (p[0] === 'dividend') return { kind: 'dividend' };
  if (p[0] === 'casino' || p[0] === 'lottery' || p[0] === 'racing') return { kind: 'casino' };
  if (p[0] === 'career' || p[0] === 'learn') return { kind: 'career' };
  if (p[0] === 'estate') return { kind: 'estate' };
  if (p[0] === 'advisor') return { kind: 'advisor' };
  return { kind: p.length ? 'other' : 'home' };
}

export function parse(g: Game, text: string, route: string): Parse {
  const raw = text.trim().slice(0, 300), n = normalize(raw);
  const f = {} as Feat;
  for (const k of Object.keys(re) as (keyof typeof re)[]) f[k] = re[k].test(n);
  const refs: Ref[] = [];
  for (const x of findFirms(raw, g)) refs.push({ k: 'firm', id: x.id, name: x.name });
  for (const c of findCompanies(raw, g.s.companies)) if (!refs.some((r) => r.name === c.name)) refs.push({ k: 'stock', id: c.id, name: c.name });
  if (!refs.some((r) => r.k === 'stock')) { const r = resolveStock(g, raw); if (r.row && !r.c) refs.push({ k: 'lstock', id: r.row.id, name: r.row.name }); }
  for (const id of findFunds(raw)) refs.push({ k: 'fund', id, name: FUND_MAP[id].short || FUND_MAP[id].name });
  for (const iso of findCountries(raw)) refs.push({ k: 'country', id: iso, name: WORLD_MAP[iso].name });
  const sec = SECTORS.find((s) => raw.includes(s.name) || s.name.split('・').some((w) => w.length >= 2 && raw.includes(w)));
  const ym = n.match(/(\d+)年(後|間|で)/) ?? (/(来年|1年後)/.test(n) ? ['', '1'] : /半年/.test(n) ? ['', '0.5'] : null);
  return { raw, n, f, refs, amount: parseAmount(raw), years: ym ? Math.max(0.5, Math.min(40, parseFloat(ym[1]))) : undefined, sector: sec ? { id: sec.id, name: sec.name } : undefined, screen: screenOf(g, route), route };
}

/**
 * 回答の対象を1つ決める。優先順位：
 * 1. 質問文に名前がある　2.「これ・この」→ いまの画面　3.「それ・その」→ 直前の会話
 * 4. どちらの言葉もないとき：画面を移動していなければ直前の会話の対象を、移動したあとなら画面の対象を優先
 */
export function pickRef(p: Parse, mem: ChatMem, kinds: Ref['k'][]): Ref | undefined {
  const ok = (r?: Ref) => (r && kinds.includes(r.k) ? r : undefined);
  const inText = p.refs.find((r) => kinds.includes(r.k));
  if (inText) return inText;
  const scr = ok(p.screen.ref), mm = ok(mem.focus);
  if (p.f.deictic && scr) return scr;
  if (p.f.anaphor && mm) return mm;
  if (mm && scr && mem.route === p.route) return mm;
  return scr ?? mm;
}

/** プレイヤーの会社のうち、質問の対象になる1社（名前 → 画面 → 会話 → 1社だけならそれ） */
export function pickFirm(g: Game, p: Parse, mem: ChatMem) {
  const fs = playerFirms(g);
  const r = pickRef(p, mem, ['firm']);
  const hit = r ? fs.find((f) => f.id === r.id) : undefined;
  return { firm: hit ?? (fs.length === 1 ? fs[0] : undefined), all: fs };
}
