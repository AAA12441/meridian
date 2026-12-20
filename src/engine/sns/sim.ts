// ゲーム内SNS「Z」（v40・セーブ v43）。SnsSim は Extension（game.sns、状態 s.sns、独自の乱数 s.sns.rs）。
// ・投稿の材料は公表済みのニュース（事実）・企業グループの検討中の案件（関係者の噂＝本当）・根拠のない噂（誤り）・公開情報からの予想。
//   未公表の値（内部の真の値・相手の判断）を投稿に出さない。噂の真偽は判明するまで画面に出さない。
// ・市場への影響は小さく、上限つき（1社1日 SNS_TUNE.cap）。噂の翌日に株価へ、否定・訂正で一部戻る。
//   プレイヤーが SNS の画面を開くかどうかで結果は変わらない（処理はすべてエンジンの日次）。
// ・プレイヤーの投稿は意見・予想だけ（市場は動かない）。公式の投稿は自分が社長の会社だけ。1日5件まで。
// ・アカウントは架空。実在の人物・v38 で終了したライバルの人物を作らない。
import type { Game } from '../game';
import type { Company } from '../types';
import type { Extension } from '../ext';
import type { CalEvent } from '../calendar';
import type { IndustryId } from '../wx/types';
import { INDUSTRY_MAP } from '../wx/industries';
import { testFlags } from '../features';
import type { AccKind, PostKind, SnsAccount, SnsPost, SnsState } from './types';

export const SNS_TUNE = {
  /** 1日に投稿にするニュースの数・噂（関係者の漏えい）の確率（検討中の案件1件・1日）・根拠のない噂（1日） */
  newsPerDay: 10, leakP: 0.06, fakeP: 0.12,
  /** 予想の期限（日）・アナリストの予想の頻度（1人・1日） */
  predDays: 60, predP: 0.06,
  /** 噂の株価への影響：フォロワー100万・信頼度100で最大（対数）・1社1日の上限・否定で戻る割合 */
  infK: 0.006, cap: 0.015, back: 0.6,
  /** プレイヤーの投稿（1日）・文字数 */
  myPerDay: 5, maxLen: 140,
  /** 保存する投稿の数 */
  keep: 900,
};

const SUR = ['相沢', '朝比奈', '五十嵐', '一ノ瀬', '雨宮', '柏木', '桐生', '久遠', '黒川', '小早川', '早乙女', '白鳥', '瀬戸', '高城', '橘', '月島', '鳴海', '七瀬', '野々村', '葉山', '氷室', '深町', '真柴', '水城', '宮坂', '八雲', '結城', '若林', '御影', '東雲'];
const GIV = ['蒼', '彩', '樹', '凛', '湊', '颯', '澪', '透', '悠', '真琴', '慧', '遥', '律', '要', '環', '燈', '朔', '紬', '奏', '響'];
const HANDLE = ['macro', 'chart', 'value', 'dividend', 'growth', 'deep', 'quiet', 'night', 'early', 'tide', 'cycle', 'alpha', 'ledger', 'bond', 'yield', 'frontier', 'signal', 'atlas', 'harbor', 'summit'];
const NICK = ['株の観測所', '高配当の庭', '決算メモ', '夜のチャート', '景気の温度計', '割安株ノート', '業界の裏話', '週末の投資家', 'テーマ株研究会', '指数の羅針盤'];
const KINDS: [AccKind, number][] = [['analyst', 9], ['journalist', 6], ['insider', 5], ['retail', 14], ['influencer', 6], ['bot', 4], ['gov', 2]];
const ALL_IND: IndustryId[] = Object.keys(INDUSTRY_MAP) as IndustryId[];

export const newSns = (seed: number, day: number): SnsState => ({
  v: 1, rs: ((seed * 2246822519) ^ 0x3c6ef372) >>> 0 || 13, np: 1, na: 1, acc: [], posts: [],
  me: { a: '', fol: [], mute: [], day: -1, n: 0 }, nid: 0, inf: [],
  stat: { posts: 0, rumor: 0, rTrue: 0, rFalse: 0, pred: 0, hit: 0, miss: 0, den: 0, cor: 0 }, last: day - 1,
});

export class SnsSim implements Extension {
  constructor(public g: Game) {
    const s = g.s;
    s.sns ??= newSns(s.seed ?? 1, g.day);
    const st = s.sns;
    st.inf ??= []; st.me ??= { a: '', fol: [], mute: [], day: -1, n: 0 };
    // 旧セーブは今日以降のニュースだけを材料にする（過去の投稿を作らない）
    if (!st.nid) st.nid = s.news.reduce((a, n) => Math.max(a, n.id), 0);
  }
  get st(): SnsState { return this.g.s.sns!; }
  get day() { return this.g.day; }
  on(): boolean { return this.g.mode === 'endless' && !!this.g.wx?.ready && !testFlags.snsOff; }
  rnd(): number {
    const st = this.st;
    let x = st.rs | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; st.rs = x >>> 0 || 1;
    return (st.rs % 1_000_003) / 1_000_003;
  }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.rnd() * a.length) % a.length]; }

  // ===================== Extension =====================
  stepDay(day: number) {
    const st = this.st;
    if (day <= st.last) return;
    st.last = day;
    if (!this.on()) return;
    if (!st.acc.length) this.seedAccounts();
    this.applyInfluence(day);
    this.fromNews(day);
    this.rumors(day);
    this.predictions(day);
    this.resolve(day);
    if (day % 20 === 0) this.monthly();
    if (st.posts.length > SNS_TUNE.keep) st.posts.length = SNS_TUNE.keep;
  }
  stepTick() { /* 日次だけ */ }
  assets() { return 0; }
  liabilities() { return 0; }
  calendar(): CalEvent[] { return []; }

  // ===================== アカウント =====================
  private seedAccounts() {
    const st = this.st;
    for (const [k, n] of KINDS) for (let i = 0; i < n; i++) this.newAccount(k);
    const me = this.addAcc({ nm: 'あなた', h: '@you', k: 'player', fol: 12, cred: 50, bias: 0, top: [], bio: 'このゲームのプレイヤー' });
    st.me.a = me.id;
  }
  private addAcc(a: Omit<SnsAccount, 'id' | 'hit' | 'miss' | 'd'>): SnsAccount {
    const st = this.st;
    const x: SnsAccount = { id: `A${st.na++}`, hit: 0, miss: 0, d: this.day, ...a };
    st.acc.push(x);
    return x;
  }
  private newAccount(k: AccKind): SnsAccount {
    const top = [this.pick(ALL_IND), this.pick(ALL_IND)];
    const person = `${this.pick(SUR)} ${this.pick(GIV)}`;
    const nick = this.pick(NICK);
    const h = `@${this.pick(HANDLE)}_${Math.floor(this.rnd() * 900 + 100)}`;
    const base: Record<AccKind, [string, string, number, number]> = {
      analyst: [person, `証券会社のアナリスト。${INDUSTRY_MAP[top[0]]?.name ?? ''}・${INDUSTRY_MAP[top[1]]?.name ?? ''}担当（架空）`, 5e4, 62],
      journalist: [`${person}｜経済記者`, '企業・市場の取材をしています（架空）', 8e4, 70],
      insider: [`${nick}`, '業界関係者を名乗る匿名のアカウント', 3e4, 45],
      retail: [`${this.pick(GIV)}@${nick}`, '個人投資家。長期保有が中心', 3e3, 48],
      influencer: [`${nick}チャンネル`, '投資の話題を毎日発信', 4e5, 40],
      bot: [`${nick}速報`, '自動投稿：ニュースの見出しを流します', 2e4, 55],
      gov: [k === 'gov' && this.st.acc.some((a) => a.k === 'gov') ? '証券取引等の監視窓口（架空）' : '経済統計の広報（架空）', '公的機関の広報アカウント（架空）', 1.5e5, 90],
      official: ['', '', 1e5, 75],
      player: ['', '', 10, 50],
    };
    const [nm, bio, fol, cred] = base[k];
    return this.addAcc({ nm, h, k, fol: Math.round(fol * (0.4 + this.rnd() * 1.4)), cred, bias: (this.rnd() - 0.5) * (k === 'influencer' || k === 'retail' ? 1.6 : 0.8), top, bio });
  }
  /** 企業の公式アカウント（大きな会社だけ。初めて話題になったときに作る） */
  official(c: Company): SnsAccount | null {
    const st = this.st;
    const ex = st.acc.find((a) => a.k === 'official' && a.cid === c.id);
    if (ex) return ex;
    if (c.pf || c.price * c.shares < 8e11 || st.acc.filter((a) => a.k === 'official').length >= 120) return null;
    const ent = this.g.s.corp?.byCid[c.id];
    const a = this.addAcc({ nm: `${c.name}【公式】`, h: `@${c.ticker.toLowerCase().replace(/[^a-z0-9]/g, '')}_official`, k: 'official', cid: c.id, ...(ent ? { ent } : {}), fol: Math.round(Math.min(2e6, c.price * c.shares / 1e7)), cred: 80, bias: 0, top: c.ind ? [c.ind] : [], bio: `${c.name}の公式アカウント（架空の企業）` });
    if (ent) { const e = this.g.s.corp?.ents.find((x) => x.id === ent); if (e && !e.off) e.off = this.day; }
    return a;
  }
  acc(id: string) { return this.st.acc.find((a) => a.id === id); }
  private byKind(k: AccKind) { return this.st.acc.filter((a) => a.k === k); }

  private post(a: SnsAccount, k: PostKind, t: string, x: Partial<SnsPost> = {}): SnsPost {
    const st = this.st;
    const h = (a.id.charCodeAt(1) * 31 + st.np * 17) % 97 / 97;
    const im = Math.round(a.fol * (0.05 + h * 0.2));
    const p: SnsPost = { id: st.np++, a: a.id, d: this.day, k, t, lk: Math.round(im * (0.01 + a.cred / 5000)), rp: Math.round(im * 0.002 * (k === 'rumor' ? 3 : 1)), im, ...x };
    st.posts.unshift(p);
    st.stat.posts++;
    return p;
  }

  // ===================== 事実（公表済みのニュース）と意見 =====================
  private fromNews(day: number) {
    const st = this.st, g = this.g;
    const fresh = g.s.news.filter((n) => n.id > st.nid);
    if (!fresh.length) return;
    st.nid = Math.max(st.nid, ...fresh.map((n) => n.id));
    const pick = fresh.filter((n) => n.importance >= 2 || n.ck || n.th).sort((a, b) => b.importance - a.importance).slice(0, SNS_TUNE.newsPerDay);
    const jr = this.byKind('journalist'), bots = this.byKind('bot'), an = this.byKind('analyst'), rt = [...this.byKind('retail'), ...this.byKind('influencer')];
    for (const n of pick) {
      const src = n.importance >= 3 || n.ck ? this.pick(jr) : this.pick(bots);
      const cid = n.companies[0];
      const fact = this.post(src, 'fact', `【${n.importance >= 3 ? '速報' : 'ニュース'}】${n.title}`, { nid: n.id, ...(n.ck ? { ck: n.ck } : {}), ...(cid ? { cid } : {}), ...(n.countries?.[0] ? { cty: n.countries[0] } : {}) });
      // 公式：関係する大きな会社が公表済みの事実を伝える（自分の会社の案件・決算だけ）
      if (n.ck && cid) {
        const c = g.company(cid);
        const off = c ? this.official(c) : null;
        if (off) this.post(off, 'official', `${n.title.replace(/^.*?：/u, '')}について、本日公表しました。詳細は公表資料をご覧ください。`, { nid: n.id, ck: n.ck, cid, re: fact.id });
      }
      // 意見：アナリスト・個人投資家（向きはニュースの論調と本人の偏りから。結果を約束しない）
      const nOp = n.importance >= 3 ? 3 : 1;
      for (let i = 0; i < nOp; i++) {
        const a = i === 0 && an.length ? this.pick(an) : this.pick(rt);
        const tone = (n.tone === 'pos' ? 0.5 : n.tone === 'neg' ? -0.5 : 0) + a.bias * 0.6 + (this.rnd() - 0.5) * 0.8;
        this.post(a, 'opinion', opinionText(tone, n.title, a.k), { nid: n.id, re: fact.id, ...(cid ? { cid } : {}) });
      }
    }
    void day;
  }

  // ===================== 噂・否定・訂正 =====================
  private rumors(day: number) {
    const st = this.st, g = this.g, corp = g.s.corp;
    const ins = this.byKind('insider'), inf = this.byKind('influencer');
    // 関係者の漏えい：検討中（未公表）の買収案件。本当の噂だが、内容は公開情報の範囲（金額は出さない）
    if (corp) for (const d of corp.deals) {
      if (d.st !== 'review' || d.k === 'minor') continue;
      if (st.posts.some((p) => p.ck === d.id && p.k === 'rumor')) continue;
      if (this.rnd() >= SNS_TUNE.leakP) continue;
      const b = corp.ents.find((e) => e.id === d.buyer), t = corp.ents.find((e) => e.id === d.tgt);
      const tc = t?.cid ? g.company(t.cid) : undefined;
      if (!b || !t || !tc) continue;
      const a = this.pick(ins);
      const p = this.post(a, 'rumor', `【未確認】${b.nm}が${t.nm}の買収を検討しているとの話。近く発表があるかも`, { ck: d.id, cid: tc.id, tr: true });
      st.stat.rumor++;
      this.influence(p, tc, +1);
    }
    // 根拠のない噂（誤り）：大きな上場会社について
    if (this.rnd() < SNS_TUNE.fakeP) {
      const big = g.s.companies.filter((c) => c.status === 'listed' && !c.pf && !c.action && c.price * c.shares > 1e12);
      if (big.length) {
        const c = this.pick(big);
        const a = this.rnd() < 0.5 ? this.pick(ins) : this.pick(inf);
        const up = this.rnd() < 0.5;
        const t = up ? this.pick([`${c.name}に大手からの買収提案が来ているらしい`, `${c.name}の新製品が大型受注を取ったと聞いた`, `${c.name}が大幅な増配を準備しているとの噂`])
          : this.pick([`${c.name}で大きな会計問題が見つかったらしい`, `${c.name}が大規模な増資を検討しているとの話`, `${c.name}の主力工場で事故があったとの情報`]);
        const p = this.post(a, 'rumor', `【未確認】${t}`, { cid: c.id, tr: false });
        st.stat.rumor++;
        this.influence(p, c, up ? +1 : -1);
      }
    }
    // 否定・訂正：誤りの噂は数日で会社が否定し、記者が訂正する
    for (const p of st.posts) {
      if (p.k !== 'rumor' || p.res || p.tr !== false || !p.cid) continue;
      const age = day - p.d;
      if (age < 2) continue;
      if (age > 30) break;
      const c = g.company(p.cid);
      if (!c) { p.res = 'false'; continue; }
      if (this.rnd() < 0.35 || age >= 8) {
        const off = this.official(c);
        const den = off ? this.post(off, 'denial', `一部で流れている情報について、当社が発表したものではなく、そのような事実はありません。`, { cid: c.id, re: p.id }) : null;
        const jr = this.pick(this.byKind('journalist'));
        this.post(jr, 'correct', `【訂正・確認】${c.name}をめぐる噂について${off ? '会社は否定しています' : '裏付けは取れていません'}。公表資料を確認してください。`, { cid: c.id, re: p.id });
        p.res = 'false';
        st.stat.rFalse++; st.stat.cor++; if (den) st.stat.den++;
        const a = this.acc(p.a);
        if (a) { a.miss++; a.cred = Math.max(5, a.cred - 4); }
        // 噂で動いた分の一部が戻る
        const i = st.inf.find((x) => x.p === p.id);
        const k = i ? i.k : 0;
        if (k) st.inf.push({ cid: c.id, k: -k * SNS_TUNE.back, d: day + 1, p: -p.id });
      }
    }
  }
  /** 噂の株価への影響（翌日に反映。フォロワー・信頼度で大きさが決まる。上限つき） */
  private influence(p: SnsPost, c: Company, dir: 1 | -1) {
    const a = this.acc(p.a);
    if (!a) return;
    const k = dir * SNS_TUNE.infK * Math.min(1, Math.log10(1 + a.fol) / 6) * (a.cred / 100);
    this.st.inf.push({ cid: c.id, k, d: this.day + 1, p: p.id });
  }
  private applyInfluence(day: number) {
    const st = this.st, g = this.g;
    const sum: Record<string, number> = {};
    const keep: SnsState['inf'] = [];
    for (const i of st.inf) {
      if (i.d > day) { keep.push(i); continue; }
      if (i.d === day) sum[i.cid] = (sum[i.cid] ?? 0) + i.k;
      if (i.d >= day - 40) keep.push({ ...i, d: i.d === day ? i.d : i.d }); // 記録（否定の戻りの計算用）
    }
    st.inf = keep.filter((i) => i.d >= day - 40);
    for (const [cid, k] of Object.entries(sum)) {
      const c = g.company(cid);
      if (!c || c.status === 'delisted') continue;
      c.pendingShock += Math.max(-SNS_TUNE.cap, Math.min(SNS_TUNE.cap, k));
    }
  }

  // ===================== 予想と答え合わせ =====================
  private predictions(day: number) {
    const st = this.st, g = this.g;
    const cands = g.s.companies.filter((c) => c.status === 'listed' && !c.action && c.price * c.shares > 3e11);
    if (!cands.length) return;
    for (const a of st.acc) {
      if (a.k !== 'analyst' && a.k !== 'influencer' && a.k !== 'retail') continue;
      const p = a.k === 'analyst' ? SNS_TUNE.predP : SNS_TUNE.predP / 3;
      if (this.rnd() >= p) continue;
      const pool = cands.filter((c) => c.ind && a.top.includes(c.ind));
      const c = this.pick(pool.length ? pool : cands);
      // 公開情報の手がかり：PER（業界の平均との差）・20日の値動き・本人の偏り。アナリストほど手がかりを重く見る
      const per = c.lastEps > 0 ? c.price / c.lastEps : 40;
      const same = cands.filter((x) => x.sector === c.sector && x.lastEps > 0);
      const avg = same.length ? same.reduce((s, x) => s + x.price / x.lastEps, 0) / same.length : per;
      const mom = c.candles.length > 20 ? c.price / c.candles[c.candles.length - 21].c - 1 : 0;
      const skill = a.k === 'analyst' ? 1 : 0.3;
      const sc = skill * ((avg - per) / Math.max(5, avg) * 1.2 + mom * 0.5) + a.bias * 0.4 + (this.rnd() - 0.5) * (a.k === 'analyst' ? 0.6 : 1.2);
      const up = sc >= 0;
      const tgt = Math.round(c.price * (up ? 1.1 + this.rnd() * 0.15 : 0.9 - this.rnd() * 0.12));
      this.post(a, 'pred', `${c.name}は${SNS_TUNE.predDays}日後に${up ? '上がる' : '下がる'}と予想。目安は${tgt.toLocaleString()}円前後。${up ? '割安感と業績の伸び' : '割高感と勢いの鈍化'}を見ています（予想であり結果は保証されません）`, { cid: c.id, pr: { cid: c.id, up, by: day + SNS_TUNE.predDays, px: c.price * c.shares } });
      st.stat.pred++;
    }
  }
  private resolve(day: number) {
    const st = this.st, g = this.g, corp = g.s.corp;
    for (const p of st.posts) {
      if (p.res) continue;
      if (p.k === 'pred' || (p.k === 'player' && p.pr)) {
        if (!p.pr || p.pr.by > day) continue;
        const c = g.company(p.pr.cid);
        if (!c) { p.res = 'miss'; continue; }
        const now = c.price * c.shares;
        const ok = p.pr.up ? now > p.pr.px : now < p.pr.px;
        p.res = ok ? 'hit' : 'miss';
        const a = this.acc(p.a);
        if (a) { if (ok) a.hit++; else a.miss++; a.cred = Math.max(5, Math.min(98, a.cred + (ok ? 1.5 : -1.5))); }
        if (ok) st.stat.hit++; else st.stat.miss++;
      } else if (p.k === 'rumor' && p.tr && p.ck && corp) {
        const d = corp.deals.find((x) => x.id === p.ck) ?? corp.past.find((x) => x.id === p.ck);
        if (!d) { if (day - p.d > 120) p.res = undefined; continue; }
        if (d.st !== 'review') {
          if (d.st === 'withdrawn' && day - p.d > 5) { continue; }
          p.res = 'true'; st.stat.rTrue++;
          const a = this.acc(p.a);
          if (a) { a.hit++; a.cred = Math.min(95, a.cred + 3); a.fol = Math.round(a.fol * 1.05); }
        }
      }
    }
  }
  private monthly() {
    for (const a of this.st.acc) {
      if (a.k === 'player') continue;
      const g = 1 + (a.cred - 50) / 2000 + (a.k === 'influencer' ? 0.01 : 0.003);
      a.fol = Math.max(10, Math.round(a.fol * g));
    }
  }

  // ===================== プレイヤーの操作（画面から） =====================
  me(): SnsAccount | undefined { const st = this.st; if (!st.acc.length) this.seedAccounts(); return this.acc(st.me.a); }
  private quota(): string | null {
    const st = this.st;
    if (st.me.day !== this.day) { st.me.day = this.day; st.me.n = 0; }
    if (st.me.n >= SNS_TUNE.myPerDay) return `1日に投稿できるのは${SNS_TUNE.myPerDay}件までです`;
    return null;
  }
  /** 意見・予想の投稿（市場は動かない。予想は期限に答え合わせ） */
  postMine(text: string, o: { cid?: string; up?: boolean } = {}): { ok: boolean; text: string } {
    if (!this.on()) return { ok: false, text: '無限モードで世界経済が動いているときに使えます' };
    const t = text.trim();
    if (!t) return { ok: false, text: '本文を入力してください' };
    if (t.length > SNS_TUNE.maxLen) return { ok: false, text: `${SNS_TUNE.maxLen}文字までです` };
    const q = this.quota();
    if (q) return { ok: false, text: q };
    const me = this.me()!;
    const c = o.cid ? this.g.company(o.cid) : undefined;
    if (o.cid && !c) return { ok: false, text: '銘柄が見つかりません' };
    const pr = c && o.up !== undefined ? { cid: c.id, up: o.up, by: this.day + SNS_TUNE.predDays, px: c.price * c.shares } : undefined;
    this.post(me, 'player', t, { ...(c ? { cid: c.id } : {}), ...(pr ? { pr } : {}) });
    this.st.me.n++;
    me.fol += 1 + Math.floor(this.rnd() * 3);
    return { ok: true, text: pr ? `予想を投稿しました（${SNS_TUNE.predDays}日後に答え合わせ）` : '投稿しました' };
  }
  /** 公式の投稿：自分が社長の会社だけ。会社の公式アカウントで発信する（株価は動かない・事実の発表の代わりにはならない） */
  postOfficial(fid: string, text: string): { ok: boolean; text: string } {
    const f = this.g.s.firm?.firms.find((x) => x.id === fid);
    if (!f || f.state !== 'active') return { ok: false, text: '会社が見つかりません' };
    if (!f.playerCeo) return { ok: false, text: '公式の投稿は、あなたが社長を務める会社だけです' };
    const t = text.trim();
    if (!t || t.length > SNS_TUNE.maxLen) return { ok: false, text: `1〜${SNS_TUNE.maxLen}文字で入力してください` };
    const q = this.quota();
    if (q) return { ok: false, text: q };
    const st = this.st;
    let a = st.acc.find((x) => x.k === 'official' && x.cid === `F:${fid}`);
    a ??= this.addAcc({ nm: `${f.name}【公式】`, h: `@firm${fid}`, k: 'official', cid: `F:${fid}`, fol: 50, cred: 70, bias: 0, top: [], bio: `${f.name}（あなたの会社）の公式アカウント` });
    this.post(a, 'official', t);
    st.me.n++;
    return { ok: true, text: '公式アカウントで投稿しました' };
  }
  follow(id: string, on: boolean) {
    const m = this.st.me;
    m.fol = m.fol.filter((x) => x !== id);
    if (on) m.fol.push(id);
  }
  mute(id: string, on: boolean) {
    const m = this.st.me;
    m.mute = m.mute.filter((x) => x !== id);
    if (on) m.mute.push(id);
  }

  // ===================== 画面用の読み取り（状態を変えない） =====================
  /** タイムライン。噂の内部の真偽は返さない（判明した結果 res だけ） */
  timeline(f: { tab?: 'all' | 'follow' | 'rumor' | 'pred' | 'mine'; cid?: string; ck?: string; acc?: string; n?: number } = {}): (Omit<SnsPost, 'tr'> & { acc: SnsAccount })[] {
    const st = this.st;
    const out: (Omit<SnsPost, 'tr'> & { acc: SnsAccount })[] = [];
    const n = f.n ?? 80;
    for (const p of st.posts) {
      if (st.me.mute.includes(p.a)) continue;
      if (f.cid && p.cid !== f.cid) continue;
      if (f.ck && p.ck !== f.ck) continue;
      if (f.acc && p.a !== f.acc) continue;
      if (f.tab === 'follow' && !st.me.fol.includes(p.a) && p.a !== st.me.a) continue;
      if (f.tab === 'rumor' && p.k !== 'rumor' && p.k !== 'denial' && p.k !== 'correct') continue;
      if (f.tab === 'pred' && !p.pr) continue;
      if (f.tab === 'mine' && p.a !== st.me.a && !st.acc.find((a) => a.id === p.a && a.cid?.startsWith('F:'))) continue;
      const acc = this.acc(p.a);
      if (!acc) continue;
      const { tr: _tr, ...rest } = p;
      void _tr;
      out.push({ ...rest, acc });
      if (out.length >= n) break;
    }
    return out;
  }
  /** 話題の銘柄（直近5日の言及数） */
  trending(n = 8): { cid: string; nm: string; k: number }[] {
    const st = this.st, g = this.g;
    const m: Record<string, number> = {};
    for (const p of st.posts) { if (this.day - p.d > 5) break; if (p.cid) m[p.cid] = (m[p.cid] ?? 0) + 1 + (p.k === 'rumor' ? 1 : 0); }
    return Object.entries(m).map(([cid, k]) => ({ cid, nm: g.company(cid)?.name ?? cid, k })).sort((a, b) => b.k - a.k).slice(0, n);
  }
  /** 予想の成績の上位（当たり数5件以上） */
  ranking(n = 10) {
    return this.st.acc.filter((a) => a.hit + a.miss >= 5).map((a) => ({ a, rate: a.hit / (a.hit + a.miss) })).sort((x, y) => y.rate - x.rate).slice(0, n);
  }
}

function opinionText(tone: number, title: string, k: AccKind): string {
  const head = title.length > 36 ? `${title.slice(0, 36)}…` : title;
  if (tone > 0.4) return k === 'analyst' ? `「${head}」は業績面でプラス材料。ただし株価がどこまで織り込んでいるかは要確認` : `「${head}」これは良いニュース。しばらく持ち続けたい`;
  if (tone < -0.4) return k === 'analyst' ? `「${head}」は短期的に重し。影響の大きさは次の決算で確かめたい` : `「${head}」うーん、これは厳しい。様子見かな`;
  return k === 'analyst' ? `「${head}」市場への影響は限定的とみる。詳しい数字を待ちたい` : `「${head}」どう動くか読めない。みんなはどう見てる？`;
}
