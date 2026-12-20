// 政治の状態をセーブ用に小さくする（既定値の欄を省く）。読み込み時に元に戻す
import type { Law, Party, PolState } from './types';
import { packPeople, unpackPeople } from './people/pack';
import { packAg, unpackAg } from './agenda/pack';

const P_DEF: Partial<Record<keyof Party, unknown>> = { founded: 0, bloc: false, geo: 0, leaders: 0, zero: 0, alive: true };
const L_DEF: Partial<Record<keyof Law, unknown>> = { amend: 0, yes: 0, no: 0, yesUp: null, noUp: null, reg: false };
const srcOf = (id: string): Party['src'] => (/-g\d+$/.test(id) ? 'gen' : /-E\d+$/.test(id) ? 'est' : 'real');
const isoOf = (id: string) => id.slice(0, id.indexOf('-'));

/** セーブ用の形（JSON.stringify の replacer から呼ぶ。元の状態は変えない） */
export function packPol(st: PolState): unknown {
  const p: Record<string, Record<string, unknown>> = {};
  for (const [id, x] of Object.entries(st.p)) {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) {
      if (k === 'id' || k === 'iso' || v === undefined) continue;
      if (k === 'src' && v === srcOf(id)) continue;
      if (k in P_DEF && P_DEF[k as keyof Party] === v) continue;
      o[k] = v;
    }
    p[id] = o;
  }
  const laws = st.laws.map((l) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(l)) {
      if (v === undefined) continue;
      if (k in L_DEF && L_DEF[k as keyof Law] === v) continue;
      if (k === 'sp' && Array.isArray(v) && !v.length) continue;
      o[k] = v;
    }
    return o;
  });
  const c: Record<string, unknown> = {};
  for (const [iso, x] of Object.entries(st.c)) { const { iso: _i, ...rest } = x; void _i; c[iso] = rest; }
  return { ...st, pk: 1, p, laws, c, ...(st.pp ? { pp: packPeople(st.pp) } : {}), ...(st.ag ? { ag: packAg(st.ag) } : {}) };
}

/** 読み込み時：省いた欄を戻す（古い形式はそのまま） */
export function unpackPol(d: any): void {
  if (!d || d.pk !== 1) return;
  delete d.pk;
  for (const [id, x] of Object.entries<any>(d.p ?? {})) {
    x.id = id; x.iso = isoOf(id); x.src ??= srcOf(id);
    for (const [k, v] of Object.entries(P_DEF)) if (!(k in x)) x[k] = v;
  }
  for (const l of d.laws ?? []) {
    for (const [k, v] of Object.entries(L_DEF)) if (!(k in l)) l[k] = v;
    l.sp ??= [];
  }
  for (const [iso, x] of Object.entries<any>(d.c ?? {})) x.iso = iso;
  if (d.pp) unpackPeople(d.pp);
  if (d.ag) unpackAg(d.ag);
}
