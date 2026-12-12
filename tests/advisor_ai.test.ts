// v26.4.4 アドバイザーの担当のAI枠（AIアドバイザー・月額2.5万円を基準に賃金連動）
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { AI_ADVISOR } from '../src/engine/advisor/defs';
import { deserialize, serialize } from '../src/engine/save';

const mk = (cash = 1_000_000) => { const g = new Game(newState('normal', 9), new SeededRng([9, 2, 3, 4])); g.s.cash = cash; g.guardMs = 0; g.decisionsOn = false; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };

describe('AIアドバイザーの契約', () => {
  test('契約すると1か月分を払い、担当がAIになる。やめると元の担当に戻る', () => {
    const g = mk(), adv = g.advisor;
    adv.setPersona('growth');
    const fee = adv.aiFee();
    expect(fee).toBe(Math.round(AI_ADVISOR.fee * g.career.wageIdx() / 100) * 100);
    const cash0 = g.s.cash;
    expect(adv.hireAi().ok).toBe(true);
    expect(g.s.cash).toBeCloseTo(cash0 - fee, 0);
    expect(adv.aiOn).toBe(true);
    expect(adv.st.persona).toBe(AI_ADVISOR.basis);
    expect(adv.hireAi().ok).toBe(false);
    expect(adv.endAi().ok).toBe(true);
    expect(adv.aiOn).toBe(false);
    expect(adv.st.persona).toBe('growth');
    // 支払い済みの期間内に戻すときは払わない
    const cash1 = g.s.cash;
    expect(adv.hireAi().ok).toBe(true);
    expect(g.s.cash).toBe(cash1);
  });

  test('人の担当を選ぶとAIの担当は終わる', () => {
    const g = mk(), adv = g.advisor;
    adv.hireAi();
    adv.setPersona('risk');
    expect(adv.aiOn).toBe(false);
    expect(adv.st.persona).toBe('risk');
  });

  test('月に1回更新し、払えないときは契約前の担当に戻して知らせる', () => {
    const g = mk(), adv = g.advisor;
    adv.setPersona('income');
    adv.hireAi();
    const paid0 = adv.st.fees;
    days(g, 21);
    expect(adv.aiOn).toBe(true);
    expect(adv.st.fees).toBeGreaterThan(paid0);
    g.s.cash = 0;
    days(g, 21);
    expect(adv.aiOn).toBe(false);
    expect(adv.st.persona).toBe('income');
    expect(adv.st.notices.some((n) => n.title.includes('AIアドバイザー'))).toBe(true);
  });

  test('現金が足りなければ契約できない', () => {
    const g = mk(1000);
    expect(g.advisor.hireAi().ok).toBe(false);
    expect(g.advisor.aiOn).toBe(false);
  });

  test('保存して読み込んでも契約が続く。旧セーブ（項目なし）は契約なし', () => {
    const g = mk(), adv = g.advisor;
    adv.hireAi();
    const s2 = deserialize(serialize(g.s));
    const g2 = new Game(s2, new SeededRng([9, 2, 3, 4]));
    expect(g2.advisor.aiOn).toBe(true);
    delete (s2.advisor as { ai?: unknown }).ai;
    expect(new Game(s2, new SeededRng([9, 2, 3, 4])).advisor.aiOn).toBe(false);
  });
});

describe('AIアドバイザーはほかのアドバイザーの全機能を使える（v26.4.5）', () => {
  test('無料の契約ランクでも、担当のあいだは専属プライベートと同じ機能になり、やめると元に戻る', () => {
    const g = mk(5_000_000), adv = g.advisor;
    expect(adv.st.tier).toBe('free');
    expect(adv.rank).toBe(0);
    expect(adv.ask('世界経済の見通しは？').locked).toBeTruthy();
    adv.hireAi();
    expect(adv.tierEff).toBe('private');
    expect(adv.rank).toBe(3);
    expect(adv.st.tier).toBe('free');
    for (const q of ['世界経済の見通しは？', '将来の資産をシミュレーションして', 'セカンドオピニオンを聞きたい', '総合レポートを出して']) expect(adv.ask(q).locked, q).toBeFalsy();
    expect(adv.setAuto(true).ok).toBe(true);
    expect(adv.autoOn).toBe(true);
    adv.endAi();
    expect(adv.rank).toBe(0);
    expect(adv.autoOn).toBe(false);
  });

  test('分析の方針を10人の考え方から選べ、担当中は優先順位に使う。次の契約でも覚えている', () => {
    const g = mk(), adv = g.advisor;
    adv.setPersona('stable');
    expect(adv.setAiBasis('growth').ok).toBe(false);
    adv.hireAi();
    expect(adv.setAiBasis('risk').ok).toBe(true);
    expect(adv.st.persona).toBe('risk');
    expect(adv.aiOn).toBe(true);
    adv.endAi();
    expect(adv.st.persona).toBe('stable');
    adv.hireAi();
    expect(adv.st.persona).toBe('risk');
    const back = deserialize(serialize(g.s));
    expect(back.advisor?.ai?.basis).toBe('risk');
  });
});
