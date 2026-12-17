// 0〜17歳の子ども時代（年表形式）。本編の世界経済は18歳から始まる（子ども時代は Game.day を進めない）
// ・進め方：「次の思い出へ」で次の出来事まで、お小遣い・お祝い・活動費・親の世帯の月を数えながらまとめて進める
// ・選択は全体で12〜20回（年齢に合った内容。家計や職業の判断は0〜2歳ではさせない）
// ・親の世帯は独立した簡易予算：任意の教育・活動の支援（年額の上限は kid_tune.ts の仮係数）。未使用分は本人に入らない
// ・本人のお金（お小遣い・お祝い・アルバイト・本人の買い物）は独立した台帳（kid.book）。18歳で1回だけ本編の現金に移す
// ・世帯所得で愛情・性格・能力・将来の成功を決めない。所得帯で変わるのは、親が負担できる任意の費用の上限だけ
import type { SkillId } from '../career/skills';
import type { Household } from './birth_stats';
import { bandIndex } from './birth_stats';
import { ALLOWANCE, INTEREST_NAME, KID_SUPPORT_CAP, NEW_YEAR_GIFT, NEW_YEAR_GIFT_THREE, PART_TIME_HOURS_WEEK, PART_TIME_WAGE, type Interest } from './kid_tune';
import { KID_DAYS, LIFE_DAYS_MONTH, LIFE_DAYS_YEAR, type KidState, type LogEntry, type LtState, type Person, type PersonKind } from './types';

/** 子ども時代の処理に必要な窓口（LifetimeSim が実装） */
export interface KidHost {
  readonly st: LtState;
  rnd(): number;
  log(d: number, t: string, k: LogEntry['k'], tone?: LogEntry['tone']): void;
  addPerson(day: number, kind: PersonKind, t: string, bond?: number, extra?: Partial<Person>): Person;
  memo(p: Person | undefined, day: number, t: string): void;
  person(id: number | undefined): Person | undefined;
}

export interface KidOpt {
  id: string;
  label: string;
  desc: string;
  /** 費用（円）：活動は年額（毎年の誕生日に請求）、それ以外は1回 */
  cost?: number;
  /** 毎年かかる活動（この年齢まで） */
  yearly?: number;
  /** 本人の貯金から払う（親の支援を使わない） */
  own?: boolean;
  int?: Partial<Record<Interest, number>>;
  sk?: Partial<Record<SkillId, number>>;
}
export interface KidEvent {
  id: string;
  /** 年齢（年。小数可） */
  at: number;
  title: string;
  /** 記録だけ（選択なし）の出来事は text を返す */
  memo?: (h: KidHost, k: KidState) => string | null;
  /** 選択の説明 */
  why?: (h: KidHost, k: KidState) => string;
  opts?: (h: KidHost, k: KidState) => KidOpt[];
  /** 選んだ後の処理（人物・記録など） */
  apply?: (h: KidHost, k: KidState, o: KidOpt, day: number) => string | void;
  /** この出来事が起こる条件（乱数を使う出来事は apply 側で） */
  cond?: (h: KidHost, k: KidState) => boolean;
}

const HH_FAMILY: Record<Household, string> = { couple: '両親', single: '親', three: '祖父母と両親', other: '一緒に暮らす家族' };
const pick = <T,>(h: KidHost, xs: T[]): T => xs[Math.floor(h.rnd() * xs.length) % xs.length];
const addInt = (k: KidState, x?: Partial<Record<Interest, number>>) => { for (const [a, v] of Object.entries(x ?? {})) k.int[a] = (k.int[a] ?? 0) + (v ?? 0); };
const addSk = (k: KidState, x?: Partial<Record<SkillId, number>>) => { for (const [a, v] of Object.entries(x ?? {})) k.sk[a] = (k.sk[a] ?? 0) + (v ?? 0); };
const family = (h: KidHost) => h.st.people.find((p) => p.kind === 'family');
const friendOf = (h: KidHost, k: KidState, tag: string) => h.person(k.fr[tag]);

export const KID_EVENTS: KidEvent[] = [
  { id: 'birth', at: 0, title: 'あなたが生まれました', memo: (h) => { const b = h.st.birth!; return `${HH_FAMILY[b.hh]}のもとに、${b.order === 'first' ? '第1子' : b.order === 'second' ? '第2子' : '第3子以上'}として生まれた`; } },
  {
    id: 'gift', at: 0.5, title: '最初の贈り物', memo: (h, k) => {
      const b = h.st.birth!;
      const [item, i] = pick(h, [['絵本', 'read'], ['積み木', 'craft'], ['小さなボール', 'play'], ['音の出るおもちゃ', 'art']] as [string, Interest][]);
      addInt(k, { [i]: 1 });
      const who = b.hh === 'three' ? '祖父母' : b.hh === 'single' ? '親' : b.hh === 'other' ? '一緒に暮らす家族' : '両親';
      const t = `${who}から${item}をもらい、いつも手に持っていた`;
      k.first ??= t;
      return t;
    },
  },
  {
    id: 'walk', at: 1.5, title: 'はじめの一歩', memo: (h, k) => {
      const [t, i] = pick(h, [['歩けるようになり、公園の砂場がお気に入りになった', 'play'], ['よく本をめくって、絵を指さしていた', 'read'], ['音楽が流れると体をゆらしていた', 'art'], ['近所の子と同じおもちゃで遊ぶようになった', 'social']] as [string, Interest][]);
      addInt(k, { [i]: 1 });
      return t;
    },
  },
  {
    id: 'play3', at: 3.2, title: '好きな遊び', why: () => '3歳になりました。いちばん夢中になった遊びを選びます（どれを選んでも、あとから別の得意を育てられます）',
    opts: () => [
      { id: 'book', label: '絵本を読んでもらう', desc: '言葉と想像する力が育つ', int: { read: 2 } },
      { id: 'blocks', label: '積み木で何かをつくる', desc: '手先と工夫する力が育つ', int: { craft: 2 } },
      { id: 'outside', label: '外で走り回る', desc: '体力がつき、外が好きになる', int: { play: 2 } },
      { id: 'pretend', label: '友達とごっこ遊び', desc: '人と一緒に遊ぶのが好きになる', int: { social: 2 } },
    ],
  },
  {
    id: 'home4', at: 4.5, title: '家族の変化', memo: (h, k) => {
      const x = h.rnd();
      if (x < 0.25) { const up = h.rnd() < 0.5; k.inc = Math.max(0, Math.min(9, k.inc + (up ? 1 : -1))); return up ? '親が転職し、家計に少し余裕ができた' : '親が転職し、しばらく家計を引き締めることになった'; }
      if (x < 0.45) return '家族で引っ越し、新しい町の保育園に通い始めた';
      return '家族で動物園に出かけ、帰り道でずっと動物の話をしていた';
    },
  },
  {
    id: 'sib', at: 5.2, title: 'きょうだい', memo: (h, k) => {
      const b = h.st.birth!;
      if (b.order === 'first') { if (h.rnd() < 0.35) { const p = h.addPerson(h.st.day0 + k.d, 'family', '弟か妹として生まれた', 55); return `${p.name}が生まれ、お兄さん・お姉さんになった`; } return '家ではひとりで遊ぶ時間が多く、自分で遊びを考えるのが得意になった'; }
      return b.order === 'second' ? '上のきょうだいのまねをして、できることが増えた' : '上のきょうだいたちに囲まれて、にぎやかに育った';
    },
  },
  {
    id: 'school6', at: 6.0, title: '小学校で初めての友達', why: () => '小学校に入りました。最初に仲良くなった友達を選びます。この友達との思い出は、大人になってからの出来事につながることがあります',
    opts: () => [
      { id: 'craft', label: '工作が好きな子と秘密基地をつくる', desc: 'ものづくりが好きになる', int: { craft: 2, social: 1 } },
      { id: 'read', label: '本が好きな子と図書館に通う', desc: '読書と調べものが好きになる', int: { read: 2, study: 1 } },
      { id: 'play', label: 'クラスのみんなと外遊び', desc: '友達が多くなる', int: { play: 2, social: 1 } },
    ],
    apply: (h, k, o, day) => {
      const memo = { craft: '小学校で一緒に秘密基地をつくった', read: '小学校で一緒に図書館に通った', play: '小学校で毎日一緒に外で遊んだ' }[o.id] ?? '小学校の友達';
      const p = h.addPerson(day, 'friend', memo, 50, { ck: o.id });
      k.fr[o.id] = p.id;
      return `${p.name}と友達になった`;
    },
  },
  {
    id: 'allow7', at: 7.0, title: 'はじめてのお小遣い', why: (h, k) => `お小遣いをもらうようになりました（月${ALLOWANCE[0][1].toLocaleString()}円）。いまの貯金は${Math.round(k.sav).toLocaleString()}円。欲しいおもちゃ（3,000円）があります`,
    opts: (h, k) => [
      { id: 'buy', label: 'いま買う', desc: 'すぐに遊べる。お小遣いは使いがちになる', cost: 3_000, own: true, int: { play: 1 } },
      { id: 'save', label: '夏まで貯めて、もっといい物を買う', desc: '待つのは長いが、貯める習慣がつく', int: { study: 1 } },
    ],
    apply: (h, k, o) => { k.keep = o.id === 'save' ? 0.5 : 0.2; return o.id === 'save' ? '夏まで貯めて、少し大きな物を買った' : 'おもちゃを買って、毎日遊んだ'; },
  },
  {
    id: 'after8', at: 8.0, title: '放課後の過ごし方', why: () => '放課後の時間をどう使うかを選びます。費用のかかる習い事は、家の支援の範囲で続けます（足りない年は自分の貯金から、それも足りなければやめます）',
    opts: () => [
      { id: 'library', label: '図書館で好きなことを調べる', desc: '費用はかからない。独学の習慣がつく', int: { read: 2, study: 2 } },
      { id: 'swim', label: 'スイミングに通う', desc: '体力がつく（年4.8万円・12歳まで）', cost: 48_000, yearly: 12, int: { play: 3 } },
      { id: 'english', label: '英会話教室に通う', desc: '英語に親しむ（年6万円・12歳まで）', cost: 60_000, yearly: 12, int: { read: 1 }, sk: { english: 8 } },
      { id: 'help', label: '家の手伝いをする', desc: 'お小遣いが少し増え、家族と過ごす時間が増える', int: { social: 1 } },
    ],
    apply: (h, k, o, day) => {
      if (o.id === 'help') { k.keep = Math.min(0.7, k.keep + 0.1); const f = family(h); if (f) { f.bond = Math.min(100, f.bond + 6); h.memo(f, day, '家の手伝いをよくしてくれた'); } }
      return { library: '放課後は図書館で、気になったことを調べるようになった', swim: 'スイミングに通い始めた', english: '英会話教室に通い始めた', help: '放課後は家の手伝いをして、家族とよく話した' }[o.id];
    },
  },
  {
    id: 'quarrel9', at: 9.0, title: '友達とのけんか', why: (h, k) => { const f = h.person(Object.values(k.fr)[0]); return `${f ? `${f.name}と` : '友達と'}ささいなことでけんかをしました。どうするかを選びます`; },
    opts: () => [
      { id: 'sorry', label: '自分から謝る', desc: '気まずさは一日で終わる', int: { social: 1 } },
      { id: 'talk', label: '先生や家族に相談してから話す', desc: '人に頼ることを覚える', int: { social: 1, study: 1 } },
      { id: 'space', label: 'しばらく別の子と遊ぶ', desc: '新しい友達ができるが、元の友達とは少し距離ができる', int: { play: 1 } },
    ],
    apply: (h, k, o, day) => {
      const f = h.person(Object.values(k.fr)[0]);
      if (!f) return undefined;
      if (o.id === 'space') { f.bond = Math.max(0, f.bond - 12); h.memo(f, day, 'けんかのあと、しばらく遊ばなくなった'); const p = h.addPerson(day, 'friend', '小学校で新しくできた友達', 40, { ck: 'play2' }); k.fr.play2 = p.id; return `${f.name}とは少し距離ができ、${p.name}と遊ぶようになった`; }
      f.bond = Math.min(100, f.bond + 8); h.memo(f, day, o.id === 'sorry' ? 'けんかのあと、自分から謝ってくれた' : 'けんかのあと、ちゃんと話し合った');
      return o.id === 'sorry' ? `${f.name}に自分から謝り、前より仲良くなった` : `相談してから${f.name}と話し合い、仲直りした`;
    },
  },
  {
    id: 'summer10', at: 10.0, title: '夏休みの自由研究', why: () => '夏休みの自由研究のテーマを選びます',
    opts: (h, k) => [
      { id: 'craft', label: friendOf(h, k, 'craft') ? `${friendOf(h, k, 'craft')!.name}と工作をする` : '段ボールで大きな工作をする', desc: 'ものづくりの腕が上がる', int: { craft: 2 } },
      { id: 'sky', label: '星と生き物を観察する', desc: '調べる力と理科が伸びる', int: { study: 2, tech: 1 } },
      { id: 'family', label: '家族の仕事を調べる', desc: '働くことを身近に感じる', int: { social: 2 } },
    ],
    apply: (h, k, o, day) => {
      const f = friendOf(h, k, 'craft');
      if (o.id === 'craft' && f) { f.bond = Math.min(100, f.bond + 8); h.memo(f, day, '夏休みに一緒に工作した'); return `${f.name}と一緒に大きな工作を完成させた`; }
      if (o.id === 'family') { const p = family(h); if (p) { p.bond = Math.min(100, p.bond + 5); h.memo(p, day, '仕事の話を聞かせてくれた'); } }
      return undefined;
    },
  },
  {
    id: 'want11', at: 11.2, title: '欲しいもの', why: (h, k) => `自転車（2万円）が欲しくなりました。いまの貯金は${Math.round(k.sav).toLocaleString()}円です`,
    opts: () => [
      { id: 'buy', label: '貯金で新しい自転車を買う', desc: '行ける場所が広がる', cost: 20_000, own: true, int: { play: 1 } },
      { id: 'used', label: '中古を探して安く買う', desc: '8,000円で済む。探す手間がかかる', cost: 8_000, own: true, int: { study: 1 } },
      { id: 'wait', label: 'もう少し貯める', desc: 'いまは我慢。貯金が残る' },
    ],
  },
  {
    id: 'club12', at: 12.0, title: '中学校の部活', why: () => '中学校に入りました。部活を選びます。部費は家の支援の範囲で、足りない年は自分の貯金から払います',
    opts: () => [
      { id: 'sport', label: '運動部', desc: '仲間と体を動かす（年3万円・15歳まで）', cost: 30_000, yearly: 15, int: { play: 3, social: 1 }, sk: { leadership: 3 } },
      { id: 'band', label: '吹奏楽・美術部', desc: '表現する力が育つ（年3万円・15歳まで）', cost: 30_000, yearly: 15, int: { art: 3 } },
      { id: 'science', label: '科学・パソコン部', desc: '機械やプログラムに触れる（年1万円・15歳まで）', cost: 10_000, yearly: 15, int: { tech: 3, study: 1 }, sk: { itbasic: 5 } },
      { id: 'home', label: '部活に入らず、自分の時間にする', desc: '費用はかからない。読書や勉強に時間を使える', int: { study: 1, read: 1 } },
    ],
  },
  {
    id: 'fest13', at: 13.3, title: '文化祭', why: () => '文化祭でのクラスの役割を選びます',
    opts: () => [
      { id: 'lead', label: '実行委員としてまとめる', desc: 'みんなをまとめる経験', int: { social: 2 }, sk: { leadership: 4, comm: 2 } },
      { id: 'make', label: '出し物の装飾をつくる', desc: 'ものづくりと表現', int: { craft: 1, art: 1 }, sk: { design: 3 } },
      { id: 'money', label: '会計係を引き受ける', desc: 'お金の出入りを記録する', int: { study: 1 }, sk: { office: 3, accounting: 2 } },
    ],
  },
  {
    id: 'shock14', at: 14.0, title: '家計の変化', cond: () => true,
    why: () => '親の収入が減り、家計を引き締めることになりました。自分にできることを選びます',
    opts: () => [
      { id: 'cut', label: '部活の遠征や習い事を控える', desc: '活動費が減る。家計は助かる', int: { study: 1 } },
      { id: 'give', label: 'お小遣いを家計に回す', desc: '自分の貯金は増えにくくなる', int: { social: 1 } },
      { id: 'help', label: '家の手伝いを増やす', desc: '時間を使うが、家族と支え合える', int: { social: 1 } },
    ],
    apply: (h, k, o, day) => {
      if (o.id === 'cut') for (const a of k.act) a.cost = Math.round(a.cost / 2);
      if (o.id === 'give') k.keep = 0;
      const f = family(h);
      if (f) { f.bond = Math.min(100, f.bond + (o.id === 'cut' ? 3 : 6)); h.memo(f, day, o.id === 'give' ? 'お小遣いを家計に回してくれた' : o.id === 'help' ? '苦しい時期に家の手伝いをしてくれた' : '活動を控えてくれた'); }
      return undefined;
    },
  },
  {
    id: 'work14', at: 14.6, title: '職場体験', why: () => '中学校の職場体験で、3日間働く場所を選びます',
    opts: () => [
      { id: 'shop', label: '商店街のお店', desc: '接客とお金のやり取りを体験する', int: { social: 1 }, sk: { service: 3, sales: 2 } },
      { id: 'factory', label: '町工場', desc: 'ものづくりの現場を体験する', int: { craft: 2 }, sk: { mech: 3 } },
      { id: 'office', label: '役所や会社の事務', desc: '書類と計算の仕事を体験する', int: { study: 1 }, sk: { office: 3 } },
      { id: 'care', label: '保育園・介護施設', desc: '人を支える仕事を体験する', int: { social: 2 }, sk: { comm: 3 } },
    ],
    apply: (h, k, o) => ({ shop: '商店街のお店で3日間働き、「いらっしゃいませ」が言えるようになった', factory: '町工場で3日間働き、機械の音と油のにおいを覚えた', office: '事務の仕事を体験し、書類の多さに驚いた', care: '保育園・介護施設で3日間働き、「ありがとう」と言われた' } as Record<string, string>)[o.id],
  },
  {
    id: 'hs15', at: 15.0, title: '高校の進路', why: (h, k) => `高校を選びます。家の支援の上限は今年 ${supCap(k).toLocaleString()}円（任意の教育・活動）。足りない分は自分の貯金（${Math.round(k.sav).toLocaleString()}円）から払うか、費用の少ない道を選べます`,
    opts: () => [
      { id: 'general', label: '公立の普通科', desc: '幅広く学ぶ（活動費 年3万円）', cost: 30_000, yearly: 18, int: { study: 2 }, sk: { math: 3, english: 3 } },
      { id: 'voc', label: '工業・商業科', desc: '仕事に直結する技術を学ぶ（年3万円）', cost: 30_000, yearly: 18, int: { craft: 1, tech: 1 }, sk: { mech: 8, office: 6, accounting: 3 } },
      { id: 'prep', label: '普通科に通い、塾で受験に備える', desc: '進学の準備（塾 年20万円）', cost: 200_000, yearly: 18, int: { study: 4 }, sk: { math: 8, english: 8 } },
      { id: 'online', label: '通信制で学び、16歳から働く', desc: '費用はかからない。働いて貯金ができる', int: { social: 1 }, sk: { service: 6 } },
    ],
    apply: (h, k, o) => { if (o.id === 'online') k.part = 16 * LIFE_DAYS_YEAR; return undefined; },
  },
  {
    id: 'side16', at: 16.0, title: '16歳の放課後', why: (h, k) => `16歳になりました。放課後の時間を選びます（アルバイトは学業と両立できる週${PART_TIME_HOURS_WEEK}時間まで・時給${PART_TIME_WAGE.toLocaleString()}円）`,
    cond: (h, k) => k.ch.hs15 !== 'online',
    opts: (h) => [
      { id: 'part', label: 'アルバイトをする', desc: '自分のお金を貯められる', int: { social: 1 }, sk: { service: 5, comm: 2 } },
      { id: 'tutor', label: '地域の子どもに勉強を教える', desc: 'ボランティア。教える力がつく', int: { social: 2, study: 1 }, sk: { comm: 4 } },
      { id: 'study', label: '受験勉強に集中する', desc: '進学の準備', int: { study: 3 }, sk: { math: 4, english: 4 } },
      { id: 'family', label: h.st.birth?.hh === 'three' ? '祖父母の手伝いをする' : '家族の手伝いをする', desc: '家族と支え合う時間', int: { social: 1 } },
    ],
    apply: (h, k, o, day) => {
      if (o.id === 'part') k.part = k.d;
      if (o.id === 'family' || o.id === 'tutor') { const f = family(h); if (f) { f.bond = Math.min(100, f.bond + 5); h.memo(f, day, o.id === 'family' ? '手伝いに来てくれた' : '地域の子に勉強を教えていた'); } }
      return { part: 'アルバイトを始めた', tutor: '地域の子どもたちに勉強を教え始めた', study: '受験勉強に集中した', family: '家族の手伝いをして、支え合って過ごした' }[o.id];
    },
  },
  {
    id: 'friend17', at: 17.0, title: '友達と将来の話', memo: (h, k) => {
      const tag = Object.keys(k.fr)[0];
      const f = friendOf(h, k, tag ?? '');
      if (!f) return '卒業後のことを考える時間が増えた';
      h.memo(f, h.st.day0 + k.d, '将来の話をした');
      return tag === 'craft' ? `${f.name}と「いつか一緒に何かをつくろう」と話した` : tag === 'read' ? `${f.name}と、図書館で調べた将来の仕事の話をした` : `${f.name}と、卒業してもまた集まろうと約束した`;
    },
  },
  {
    id: 'prep17', at: 17.4, title: '卒業までの半年', why: (h, k) => `卒業まであと半年です。18歳からの暮らしに向けて、残りの時間の使い方を選びます（いまの貯金 ${Math.round(k.sav).toLocaleString()}円）`,
    opts: (h, k) => [
      { id: 'cert', label: '資格の勉強をする', desc: '18歳からの仕事探しに役立つ', int: { study: 2 }, sk: { office: 4, itbasic: 3 } },
      { id: 'save', label: k.part !== undefined ? 'アルバイトを増やして貯金する' : '節約して貯金する', desc: '独立のときの手元のお金が増える', int: { social: 1 } },
      { id: 'friends', label: '友達や家族と過ごす', desc: '大切な人とのつながりが深まる', int: { social: 2, play: 1 } },
    ],
    apply: (h, k, o, day) => {
      if (o.id === 'save') { const w = k.part !== undefined ? PART_TIME_WAGE * PART_TIME_HOURS_WEEK * 4 * 3 : 10_000; k.sav += w; book(k, k.part !== undefined ? 'アルバイトを増やした分の貯金' : '節約して貯めた分', w, k.part !== undefined ? 'work' : 'allow'); }
      if (o.id === 'friends') { for (const p of h.st.people) if (p.st !== 'gone' && (p.kind === 'friend' || p.kind === 'family')) { p.bond = Math.min(100, p.bond + 5); } const f = family(h); if (f) h.memo(f, day, '卒業前に一緒に過ごす時間を増やしてくれた'); }
      return { cert: '卒業前に資格の勉強をした', save: '卒業前に貯金を増やした', friends: '卒業前の半年を、友達や家族と過ごした' }[o.id];
    },
  },
];

/** 今年の親の支援（任意の教育・活動）の上限 */
export function supCap(k: KidState): number { return Math.round(KID_SUPPORT_CAP[k.inc] * k.mul); }
function supYear(k: KidState) {
  const age = Math.floor(k.d / LIFE_DAYS_YEAR);
  let y = k.sup.find((x) => x.age === age);
  if (!y) { y = { age, cap: supCap(k), used: 0 }; k.sup.push(y); if (k.sup.length > 20) k.sup.shift(); }
  return y;
}
/** 費用の払い方の見込み（親の支援→本人の貯金）。払えないときは null */
export function quote(k: KidState, cost: number, own = false): { sup: number; own: number } | null {
  if (!(cost > 0)) return { sup: 0, own: 0 };
  const y = supYear(k);
  const s = own ? 0 : Math.max(0, Math.min(cost, y.cap - y.used));
  const o = cost - s;
  if (o > k.sav + 1e-6) return null;
  return { sup: s, own: o };
}
function spend(h: KidHost, k: KidState, cost: number, label: string, own = false): boolean {
  const q = quote(k, cost, own);
  if (!q) return false;
  supYear(k).used += q.sup;
  if (q.own > 0) { k.sav -= q.own; book(k, label, -q.own, own ? 'buy' : 'act'); }
  return true;
}
function book(k: KidState, t: string, a: number, kind: KidState['book'][number]['k']) {
  k.book.push({ kd: k.d, t, a: Math.round(a), k: kind });
  if (k.book.length > 80) k.book.shift();
}
const allowanceAt = (age: number) => { let v = 0; for (const [a, x] of ALLOWANCE) if (age >= a) v = x; return v; };

export function newKid(band: string): KidState {
  return { d: 0, months: 0, sav: 0, book: [], sup: [], inc: bandIndex(band as never), mul: 1, keep: 0.3, int: {}, sk: {}, ch: {}, ev: 0, act: [], fr: {}, acc: { allow: 0, work: 0 } };
}

/** 子ども時代の日を to まで進める（月：お小遣い・アルバイト、誕生日：お年玉・活動費・1年のまとめ） */
function advance(h: KidHost, k: KidState, to: number) {
  to = Math.min(KID_DAYS, to);
  while (k.d < to) {
    const nextM = (Math.floor(k.d / LIFE_DAYS_MONTH) + 1) * LIFE_DAYS_MONTH;
    k.d = Math.min(nextM, to);
    if (k.d % LIFE_DAYS_MONTH !== 0) continue;
    k.months++;
    const age = Math.floor((k.d - 1) / LIFE_DAYS_YEAR);
    // お小遣い（使った残りだけ貯金に）
    const al = allowanceAt(age) * k.keep;
    if (al > 0) { k.sav += al; k.acc.allow += al; }
    // アルバイト（16歳から・学業と両立できる時間。半分を貯金に）
    if (k.part !== undefined && k.d > k.part && age >= 16) { const w = PART_TIME_WAGE * PART_TIME_HOURS_WEEK * 4 * 0.5; k.sav += w; k.acc.work += w; }
    if (k.d % LIFE_DAYS_YEAR === 0) birthdayKid(h, k);
  }
}
function birthdayKid(h: KidHost, k: KidState) {
  const age = k.d / LIFE_DAYS_YEAR;
  const prev = age - 1;
  if (k.acc.allow > 0) book(k, `お小遣いの残り（${prev}歳）`, k.acc.allow, 'allow');
  if (k.acc.work > 0) book(k, `アルバイトの手取りの貯金（${prev}歳）`, k.acc.work, 'work');
  k.acc = { allow: 0, work: 0 };
  if (age >= 3 && age < 18) {
    const g = NEW_YEAR_GIFT + (h.st.birth?.hh === 'three' ? NEW_YEAR_GIFT_THREE : 0);
    k.sav += g; book(k, `お年玉（${age}歳）`, g, 'gift');
  }
  // 続けている活動の今年の費用（親の支援→足りなければ本人の貯金。どちらも足りなければやめる）
  for (const a of [...k.act]) {
    if (age >= a.until) { k.act = k.act.filter((x) => x !== a); continue; }
    if (!spend(h, k, a.cost, `${a.label}の費用（${age}歳）`, a.own)) {
      k.act = k.act.filter((x) => x !== a);
      h.log(h.st.day0 + k.d, `家計の都合で${a.label}をやめた`, 'kid', 'neu');
    }
  }
}

/** 次の出来事（記録または選択）まで進める。選択を待っている間は進まない。18歳に着いたら 'adult' */
export function kidNext(h: KidHost): { ev?: KidEvent; text?: string; adult?: boolean } {
  const k = h.st.kid!;
  if (k.pend) return { ev: KID_EVENTS.find((e) => e.id === k.pend) };
  while (k.ev < KID_EVENTS.length) {
    const e = KID_EVENTS[k.ev];
    const at = Math.round(e.at * LIFE_DAYS_YEAR);
    if (at > k.d) advance(h, k, at);
    k.ev++;
    if (e.id === 'shock14') { if (h.rnd() >= 0.35) { const t = h.st.birth?.hh === 'three' ? '祖父母の家で夏休みを過ごし、昔の話をたくさん聞いた' : '家族で小さな旅行に出かけた'; h.log(h.st.day0 + k.d, t, 'kid'); return { text: t, ev: { ...e, title: '家族と過ごした夏' } }; } k.inc = Math.max(0, k.inc - 1); k.mul = 0.7; }
    if (e.cond && !e.cond(h, k)) continue;
    if (e.memo) {
      const t = e.memo(h, k);
      if (!t) continue;
      h.log(h.st.day0 + k.d, t, 'kid', e.id === 'birth' ? 'gold' : undefined);
      return { ev: e, text: t };
    }
    k.pend = e.id;
    return { ev: e };
  }
  advance(h, k, KID_DAYS);
  return { adult: true };
}

/** 選択肢と、費用の払い方の見込み（払えないものは理由つきで選べない） */
export function kidOptions(h: KidHost, e: KidEvent): (KidOpt & { ok: boolean; why?: string; pay?: { sup: number; own: number } })[] {
  const k = h.st.kid!;
  return (e.opts?.(h, k) ?? []).map((o) => {
    if (!o.cost) return { ...o, ok: true };
    const q = quote(k, o.cost, o.own);
    return q ? { ...o, ok: true, pay: q } : { ...o, ok: false, why: o.own ? '貯金が足りません' : '家の支援と自分の貯金を合わせても足りません' };
  });
}

/** 選ぶ（選択を待っている出来事だけ） */
export function kidChoose(h: KidHost, id: string): { ok: boolean; text: string } {
  const k = h.st.kid!;
  const e = KID_EVENTS.find((x) => x.id === k.pend);
  if (!e) return { ok: false, text: 'いま選ぶことはありません' };
  const o = kidOptions(h, e).find((x) => x.id === id);
  if (!o) return { ok: false, text: '選択肢が見つかりません' };
  if (!o.ok) return { ok: false, text: o.why ?? '選べません' };
  const day = h.st.day0 + k.d;
  if (o.cost) {
    if (o.yearly) { k.act.push({ id: `${e.id}:${o.id}`, label: o.label.replace(/に通う$|をする$/, ''), cost: o.cost, until: o.yearly, own: o.own }); if (!spend(h, k, o.cost, `${o.label}（${Math.floor(k.d / LIFE_DAYS_YEAR)}歳）`, o.own)) return { ok: false, text: '費用が足りません' }; }
    else if (!spend(h, k, o.cost, o.label, o.own)) return { ok: false, text: '費用が足りません' };
  }
  addInt(k, o.int); addSk(k, o.sk);
  k.ch[e.id] = o.id;
  k.pend = undefined;
  const t = e.apply?.(h, k, o, day) || `${e.title}：「${o.label}」を選んだ`;
  h.log(day, t, 'kid', 'pos');
  return { ok: true, text: t };
}

/** 興味と活動から、18歳で足すスキルのレベル */
export function kidSkills(k: KidState, INTEREST_SKILL: Record<Interest, [SkillId, number][]>, cap: number): Partial<Record<SkillId, number>> {
  const out: Partial<Record<SkillId, number>> = {};
  for (const [i, v] of Object.entries(k.int)) for (const [s, r] of INTEREST_SKILL[i as Interest] ?? []) out[s] = (out[s] ?? 0) + v * r;
  for (const [s, v] of Object.entries(k.sk)) out[s as SkillId] = (out[s as SkillId] ?? 0) + v;
  for (const s of Object.keys(out) as SkillId[]) out[s] = Math.round(Math.min(cap, out[s]!));
  return out;
}
export const topInterests = (k: KidState) => Object.entries(k.int).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i]) => INTEREST_NAME[i as Interest]);
