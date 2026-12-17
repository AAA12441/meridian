// 人生モード（v34）：0〜17歳の子ども時代（年表形式）・抽選の根拠・18歳の独立（引き継ぎ）の画面
// 子ども時代は本編の世界経済を進めない。売買・借入・賭け事は画面でもエンジンでも止める（18歳から。賭け事は20歳から）
import { useState } from 'preact/hooks';
import { Baby, Sparkles, Users, Scale, Wallet, ArrowRight, Home, GraduationCap, Briefcase, Store, Wrench, Check, Info } from 'lucide-preact';
import { game, rev, hrefOf, navigate, toast } from '../../store';
import { cls, yen } from '../../format';
import { PixelFace } from '../../components/PixelFace';
import { GOALS, KIND_NAME } from '../../../engine/lifetime/data';
import { BIRTH_TABLES, INCOME_TABLE, HOUSEHOLD_TABLE, ORDER_TABLE, rowOf, probOf, BIRTH_STATS_VERSION } from '../../../engine/lifetime/birth_stats';
import { supCap, topInterests } from '../../../engine/lifetime/kid';
import { HIGHER_SUPPORT, LOAN_MONTHLY } from '../../../engine/lifetime/kid_tune';
import { SKILL_MAP, type SkillId } from '../../../engine/career/skills';
import type { GoalId } from '../../../engine/lifetime/types';

const L = () => game.life;
const pctS = (x: number) => `${(x * 100).toFixed(1)}%`;

/** 子ども時代に開ける画面（ほかの画面は子ども時代の画面に置き換える） */
export function childAllowed(r: string): boolean { return r === '/settings' || r === '/help'; }

export function ChildApp({ path }: { path: string }) {
  rev.value;
  const p = path.split('/').filter(Boolean);
  if (p[0] === 'life' && p[1] === 'why') return <WhyPage />;
  if (p[0] === 'life' && p[1] === 'family') return <FamilyPage />;
  if (L().kidReady()) return <Handover />;
  return <Childhood />;
}

function FamilyLine() {
  const b = game.s.lt!.birth!;
  return (
    <div class="kid-family">
      <span class="tag">{rowOf(HOUSEHOLD_TABLE, b.hh).label.replace('のみの世帯', '').replace('の世帯', '')}</span>
      <span class="tag">{rowOf(ORDER_TABLE, b.order).label}</span>
      <span class="tag">世帯の所得 {rowOf(INCOME_TABLE, b.band).label}</span>
    </div>
  );
}

function KidHero() {
  const l = L(), k = game.s.lt!.kid!;
  const a = l.ageExact();
  return (
    <section class="panel life-hero"><div class="panel-body">
      <div class="life-hero-top">
        <div><div class="tiny sub">子ども時代（0〜17歳）</div><div class="life-age">{Math.floor(a)}<small>歳</small></div></div>
        <div class="life-hero-goal"><span class="tiny sub">自分の貯金</span><b class="num">{yen(Math.round(k.sav))}</b></div>
      </div>
      <div class="life-agebar" aria-label={`${Math.floor(a)}歳。18歳まで残り${Math.max(0, 18 - Math.floor(a))}年`}>
        <div class="lab-track"><i style={{ width: `${Math.min(1, a / 18) * 100}%` }} />{[3, 6, 12, 15].map((x) => <span class="lab-tick" style={{ left: `${x / 18 * 100}%` }} />)}</div>
        <div class="lab-legend"><span>0歳</span><span>6歳 小学校・12歳 中学校・15歳 高校</span><span>18歳</span></div>
      </div>
      <p class="kid-note small"><Info />18歳から本編の世界経済が始まります。それまでは思い出をたどる年表形式で、世界の時間は進みません。</p>
    </div></section>
  );
}

function Childhood() {
  const l = L(), st = game.s.lt!, k = st.kid!;
  const [last, setLast] = useState<{ title: string; text: string } | null>(null);
  const pend = l.kidPending();
  const born = k.d === 0 && k.ev === 0;
  const next = () => {
    const r = l.kidNext();
    if (r.text && r.ev) setLast({ title: r.ev.title, text: r.text });
    else if (r.ev && !l.kidPending()) setLast(null);
    else setLast(null);
    if (r.adult) setLast(null);
    window.scrollTo({ top: 0 });
  };
  const choose = (id: string) => {
    const r = l.kidChoose(id);
    if (!r.ok) { toast(r.text, 'neg'); return; }
    setLast({ title: '選んだこと', text: r.text });
  };
  const logs = st.log.filter((e) => e.k === 'kid' || e.d < st.day0 + 4320).slice().reverse();
  const y = Math.floor(k.d / 240), sup = k.sup.find((x) => x.age === y);
  const dear = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival').sort((a, b) => b.bond - a.bond).slice(0, 4);
  return (
    <div class="stack life-app kid-app">
      <KidHero />
      {born ? (
        <section class="panel kid-born"><div class="panel-body">
          <h1 class="life-res-title"><Baby />あなたが生まれました</h1>
          <FamilyLine />
          <p class="tiny sub">日本の統計を参考にした架空の家庭です。家庭の所得で、愛情・性格・能力・その後の人生は決まりません。</p>
          <div class="life-actions">
            <a class="btn sm" href={hrefOf('/life/family')}><Users />家族を見る</a>
            <button class="btn sm gold" onClick={next}><Sparkles />最初の思い出へ</button>
            <a class="btn sm ghost" href={hrefOf('/life/why')}><Scale />抽選の根拠</a>
          </div>
        </div></section>
      ) : pend ? (
        <section class="panel kid-choice"><div class="panel-head"><h2>{Math.floor(k.d / 240)}歳・{pend.title}</h2></div>
          <div class="panel-body">
            {pend.why && <p class="small">{pend.why(l as never, k)}</p>}
            <div class="kid-opts">
              {l.kidOptions(pend).map((o) => (
                <button class={cls('dq-choice', !o.ok && 'off')} disabled={!o.ok} onClick={() => choose(o.id)}>
                  <div class="dq-c-head"><b>{o.label}</b></div>
                  <div class="dq-c-off">{o.desc}</div>
                  {o.cost ? <div class="tiny sub">{o.yearly ? '毎年' : ''}{yen(o.cost)}{o.pay ? `：家の支援 ${yen(o.pay.sup)}・自分の貯金 ${yen(o.pay.own)}` : ''}{o.own ? '（自分のお金で）' : ''}</div> : <div class="tiny sub">費用なし</div>}
                  {!o.ok && <div class="tiny down">{o.why}</div>}
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section class="panel"><div class="panel-body">
          {last && <div class="kid-last"><b>{last.title}</b><p>{last.text}</p></div>}
          <button class="btn gold block" onClick={next}><Sparkles />次の思い出へ<ArrowRight /></button>
        </div></section>
      )}
      <div class="grid g-12">
        <section class="panel span-6"><div class="panel-head"><h2><Wallet />自分のお金と家の支援</h2><a class="btn sm ghost" href={hrefOf('/life/family')}>くわしく</a></div>
          <div class="panel-body life-kv">
            <div><span>自分の貯金</span><b>{yen(Math.round(k.sav))}</b></div>
            <div><span>今年の家の支援（習い事・部活など）</span><b>{yen(sup?.used ?? 0)}／上限 {yen(sup?.cap ?? supCap(k))}</b></div>
            <div><span>続けている活動</span><b>{k.act.length ? k.act.map((a) => a.label).join('・') : 'なし'}</b></div>
            <div><span>好きなこと</span><b>{topInterests(k).join('・') || 'これから'}</b></div>
            <p class="tiny sub">生活費（食費・住まい）は家族が負担しています。家の支援の使い残しは自分のお金になりません。</p>
          </div>
        </section>
        <section class="panel span-6"><div class="panel-head"><h2><Users />身近な人</h2></div>
          <div class="panel-body life-people-mini">
            {dear.map((p) => <div class="lpm"><PixelFace seed={p.face} size={32} age="young" label={`${p.name}さんの顔`} /><div><b>{p.name}</b><span class="tiny sub">{KIND_NAME[p.kind]}・{Math.round(p.bond)}</span></div></div>)}
          </div>
        </section>
      </div>
      <section class="panel"><div class="panel-head"><h2>思い出</h2></div>
        <div class="panel-body"><ol class="life-tl">{logs.slice(0, 60).map((e) => <li class={cls(e.tone)}><Baby /><span class="sub">{l.age(e.d)}歳</span><span>{e.t}</span></li>)}</ol></div>
      </section>
    </div>
  );
}

function FamilyPage() {
  const l = L(), st = game.s.lt!, k = st.kid!;
  const fam = st.people.filter((p) => p.kind === 'family');
  const BK: Record<string, string> = { allow: 'お小遣い', gift: 'お祝い', work: 'アルバイト', buy: '自分の買い物', act: '活動費（自分の分）' };
  return (
    <div class="stack life-app kid-app">
      <a class="btn sm ghost" href={hrefOf('/life')}>← 子ども時代に戻る</a>
      <section class="panel"><div class="panel-head"><h2><Users />家族</h2><a class="btn sm ghost" href={hrefOf('/life/why')}>抽選の根拠</a></div>
        <div class="panel-body">
          <FamilyLine />
          <div class="life-people-mini" style={{ marginTop: 8 }}>{fam.map((p) => <div class="lpm"><PixelFace seed={p.face} size={32} age="mid" label={`${p.name}さんの顔`} /><div><b>{p.name}</b><span class="tiny sub">{p.mem[0]?.t ?? '家族'}</span></div></div>)}</div>
          <p class="tiny sub">日本の統計を参考にした架空の家庭です。家庭の所得で変わるのは、家族が負担できる習い事・部活・進学の費用の上限だけです。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>家の支援（年ごと）</h2></div>
        <div class="panel-body" style={{ overflowX: 'auto' }}><table class="t life-tbl"><thead><tr><th>年齢</th><th>使った額</th><th>上限</th></tr></thead><tbody>{k.sup.slice().reverse().map((x) => <tr><td>{x.age}歳</td><td class="num">{yen(x.used)}</td><td class="num">{yen(x.cap)}</td></tr>)}</tbody></table>
          <p class="tiny sub">上限はゲーム独自の設定値です（統計の値ではありません）。食費・住まいなどの生活費は家族が負担し、この表には入りません。</p></div>
      </section>
      <section class="panel"><div class="panel-head"><h2><Wallet />自分のお金の記録</h2></div>
        <div class="panel-body" style={{ overflowX: 'auto' }}><table class="t life-tbl"><thead><tr><th>年齢</th><th>内容</th><th>金額</th></tr></thead><tbody>{k.book.slice().reverse().map((b) => <tr><td>{Math.floor(b.kd / 240)}歳</td><td>{b.t}<span class="tiny sub">（{BK[b.k]}）</span></td><td class={cls('num', b.a < 0 && 'down')}>{yen(b.a)}</td></tr>)}</tbody></table>
          <div class="life-kv" style={{ marginTop: 8 }}><div><span>いまの貯金</span><b>{yen(Math.round(k.sav))}</b></div><div><span>家族と暮らした月</span><b>{k.months}か月</b></div></div>
          <p class="tiny sub">お小遣いは使った残りだけを貯金に数えます。このお金は18歳の独立のときに1回だけ、本編の現金に移ります。{l.age() < 18 ? '' : ''}</p></div>
      </section>
    </div>
  );
}

function WhyPage() {
  const b = game.s.lt?.birth;
  return (
    <div class="stack life-app kid-app">
      <a class="btn sm ghost" href={hrefOf('/life')}>← 戻る</a>
      <section class="panel"><div class="panel-head"><h2><Scale />抽選の根拠</h2></div>
        <div class="panel-body small">
          <p>生まれる家庭は「日本の統計を参考にした架空の家庭」です。3つの項目を、それぞれの統計の割合で別々に1回だけ抽選しました（引き直しはしません）。難易度やシナリオでは変わりません。</p>
          <p class="tiny sub">3つを独立に組み合わせるのは簡略化で、実際の項目どうしの関係（たとえば所得と世帯の形）は再現していません。組み合わせの確率は実測の値ではありません。珍しさを優劣やレア度としては扱いません。統計の版：{BIRTH_STATS_VERSION}</p>
        </div>
      </section>
      {BIRTH_TABLES.map((t) => {
        const mine = !b ? '' : t.id === 'income' ? b.band : t.id === 'household' ? b.hh : b.order;
        return (
          <section class="panel"><div class="panel-head"><h2>{t.title}</h2></div>
            <div class="panel-body">
              <div style={{ overflowX: 'auto' }}><table class="t life-tbl"><thead><tr><th>項目</th><th>重み</th><th>確率</th></tr></thead><tbody>
                {(t.rows as { k: string; label: string; w: number }[]).map((r) => <tr class={cls(r.k === mine && 'kid-mine')}><td>{r.label}{r.k === mine && <span class="tag" style={{ marginLeft: 6 }}><Check />あなた</span>}</td><td class="num">{r.w.toLocaleString('ja-JP')}</td><td class="num">{pctS(probOf(t as never, r.k as never))}</td></tr>)}
                <tr><td class="sub">合計</td><td class="num">{t.total.toLocaleString('ja-JP')}</td><td class="num">100%</td></tr>
              </tbody></table></div>
              <ul class="life-list tiny">
                <li>出典：{t.source}（{t.where}）</li>
                <li>年：{t.year}</li>
                <li>対象：{t.population}</li>
                <li>注意：{t.note}</li>
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}

type Path = 'job' | 'school' | 'train' | 'solo';
function Handover() {
  const l = L(), st = game.s.lt!, k = st.kid!;
  const m = l.leaveMoney();
  const pl = l.adultPaths();
  const [path, setPath] = useState<Path>('job');
  const [prog, setProg] = useState<string>('');
  const [home, setHome] = useState(true);
  const [loan, setLoan] = useState(false);
  const [goal, setGoal] = useState<GoalId>('free');
  const [busy, setBusy] = useState(false);
  const sum = (kind: string) => k.book.filter((b) => b.k === kind).reduce((a, b) => a + b.a, 0);
  const list = pl.progs.filter((p) => (path === 'train' ? p.kunren : !p.kunren));
  const pr = pl.progs.find((p) => p.id === prog);
  const bh = l.billFor(home);
  const add = l.kidSkillAdds();
  const dear = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival').sort((a, b) => b.bond - a.bond).slice(0, 4);
  const needSchool = path === 'school' || path === 'train';
  const short = needSchool && pr ? Math.max(0, pr.rest - m.total) : 0;
  const can = !busy && (!needSchool || (!!pr && pr.ok && (short === 0 || loan)));
  const go = () => {
    setBusy(true);
    const r = l.becomeAdult({ path, prog: needSchool ? prog : undefined, home, loan: needSchool && loan, goal });
    setBusy(false);
    if (!r.ok) { toast(r.error ?? 'できませんでした', 'neg'); return; }
    toast(r.text ?? '', 'gold');
    navigate(path === 'job' ? '/career/jobs' : path === 'solo' ? '/solo' : '/life');
  };
  const P = ({ id, icon: I, t, d }: { id: Path; icon: typeof Home; t: string; d: string }) => (
    <button role="radio" aria-checked={path === id} class={cls('dq-choice', path === id && 'on')} onClick={() => { setPath(id); setProg(''); setLoan(false); }}>
      <div class="dq-c-head"><span class="dq-radio" aria-hidden="true">{path === id && <Check />}</span><I /><b>{t}</b></div><div class="dq-c-off">{d}</div>
    </button>
  );
  return (
    <div class="stack life-app kid-app">
      <section class="panel life-hero"><div class="panel-body">
        <div class="tiny sub">18歳・独立</div>
        <h1 class="life-res-title">ここから本編の世界経済が始まります</h1>
        <p class="small">進路と暮らし方を決めると、子どもの頃の貯金が本編の現金に移り、時間が動き始めます（1回だけ）。</p>
      </div></section>
      <div class="grid g-12">
        <section class="panel span-6"><div class="panel-head"><h2><Wallet />18歳で受け取るお金</h2></div>
          <div class="panel-body life-kv">
            <div><span>お小遣いの残り</span><b>{yen(Math.round(sum('allow')))}</b></div>
            <div><span>お年玉・お祝い</span><b>{yen(Math.round(sum('gift')))}</b></div>
            <div><span>アルバイト</span><b>{yen(Math.round(sum('work')))}</b></div>
            <div><span>自分の買い物・活動費</span><b class="down">{yen(Math.round(sum('buy') + sum('act')))}</b></div>
            <div><span>自分の貯金（合計）</span><b>{yen(m.sav)}</b></div>
            <div><span>家族からの独立祝い</span><b>{yen(m.gift)}</b></div>
            <div><span>受け取る合計</span><b class="gold">{yen(m.total)}</b></div>
            <p class="tiny sub">記録の一部は古い順に省いています。家族の資産は引き継ぎません。</p>
          </div>
        </section>
        <section class="panel span-6"><div class="panel-head"><h2><Users />これまでのつながりと力</h2></div>
          <div class="panel-body life-kv">
            {dear.map((p) => <div><span>{KIND_NAME[p.kind]}</span><b>{p.name}（{Math.round(p.bond)}）</b></div>)}
            <div><span>子どもの頃に伸びた力</span><b>{(Object.entries(add) as [SkillId, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, v]) => `${SKILL_MAP[s]?.name ?? s}+${v}`).join('・') || 'なし'}</b></div>
            <div><span>家族の学費の支援</span><b>{pl.sup > 0 ? `年${yen(home ? pl.sup : Math.round(pl.sup * 0.5))}まで（在学中）` : 'なし'}</b></div>
            <div><span>給付型の奨学金（返済不要）</span><b>{pl.grant > 0 ? `年${yen(pl.grant)}まで` : '対象外'}</b></div>
          </div>
        </section>
      </div>
      <section class="panel"><div class="panel-head"><h2>進路</h2></div>
        <div class="panel-body">
          <div class="dq-choices" role="radiogroup" aria-label="進路">
            <P id="job" icon={Briefcase} t="就職する" d="費用0円。求人に応募して働き始める（決まるまでは短期の仕事もある）" />
            <P id="school" icon={GraduationCap} t="進学する" d="大学・短大・専門学校。家族の支援・給付・貸与で学費をまかなう" />
            <P id="train" icon={Wrench} t="職業訓練を受ける" d="公的な職業訓練。受講料は無料か少額" />
            <P id="solo" icon={Store} t="小さく商売を始める" d="少ない元手の個人事業から。手元のお金の範囲で始める" />
          </div>
          {needSchool && (
            <div class="kid-progs">
              {list.map((p) => (
                <button class={cls('dq-choice', prog === p.id && 'on', !p.ok && 'off')} disabled={!p.ok} onClick={() => setProg(p.id)}>
                  <div class="dq-c-head"><b>{p.school}「{p.name}」</b><span class="tiny sub">{p.years}年</span></div>
                  <div class="tiny">1年目 {yen(p.first)}（入学金 {yen(p.entry)}・年 {yen(p.fee)}）→ 支援と給付 {yen(p.cover)}・自分で {yen(p.rest)}</div>
                  {!p.ok && <div class="tiny down">条件：{p.gaps.map((g) => `${SKILL_MAP[g.s as SkillId]?.name ?? g.s} ${g.need}（いま${Math.floor(g.have)}）`).join('・')}</div>}
                </button>
              ))}
              {pr && pr.rest > 0 && (
                <label class="small kid-loan"><input type="checkbox" checked={loan} onChange={(e) => setLoan(e.currentTarget.checked)} />貸与型の奨学金を使う（返済が必要な負債です。卒業後に月{yen(LOAN_MONTHLY)}ずつ返します）</label>
              )}
              {short > 0 && !loan && <p class="form-err">1年目の自分の負担 {yen(pr!.rest)} が受け取るお金 {yen(m.total)} を超えています。貸与型の奨学金を使うか、費用の少ない道（就職・職業訓練）を選べます。</p>}
              {HIGHER_SUPPORT[pl.band] === 0 && pl.grant === 0 && <p class="tiny sub">家族の支援はありません。</p>}
            </div>
          )}
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2><Home />暮らし方</h2></div>
        <div class="panel-body">
          <div class="seg" role="group" aria-label="暮らし方">
            <button class={home ? 'on' : ''} aria-pressed={home} onClick={() => setHome(true)}>実家から</button>
            <button class={!home ? 'on' : ''} aria-pressed={!home} onClick={() => setHome(false)}>一人暮らし</button>
          </div>
          <div class="life-kv" style={{ marginTop: 8 }}>
            <div><span>月の生活費の見込み（自分の負担）</span><b>{yen(bh.total)}</b></div>
            <div><span>受け取るお金で暮らせる期間（収入なし）</span><b>約{Math.floor(m.total / Math.max(1, bh.total))}か月</b></div>
          </div>
          <p class="tiny sub">{home ? '実家では住居費がかからず、食費の一部だけを家に入れます。あとから一人暮らしに変えられます。' : '住居費・食費が全額かかります。あとから実家に戻ることもできます。'}</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>人生の目標</h2></div>
        <div class="panel-body">
          <div class="goal-chips" role="radiogroup" aria-label="人生の目標">
            {GOALS.map((g) => <button role="radio" aria-checked={goal === g.id} class={cls('chip', goal === g.id && 'on')} title={g.desc} onClick={() => setGoal(g.id)}>{g.name}</button>)}
          </div>
          <p class="tiny sub" style={{ marginTop: 6 }}>{GOALS.find((g) => g.id === goal)?.desc}（あとから節目で変えられます）</p>
        </div>
      </section>
      <button class="btn gold block" disabled={!can} onClick={go}>この道で18歳の生活を始める</button>
      {needSchool && !pr && <p class="tiny sub">学校を選んでください。</p>}
    </div>
  );
}
