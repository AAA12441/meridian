import { test } from 'vitest';
import { THEMES, computeRtp, estimateStats } from '../src/casino/slots';
test('rtp', () => { for (const t of THEMES) { const r = computeRtp(t); const st = estimateStats(t, 20000);
  console.log(t.id, (r.total*100).toFixed(2), 'fs 1/'+Math.round(1/r.freeTriggerRate), 'bonus 1/'+Math.round(1/r.bonusRate), 'hit', (st.hitRate*100).toFixed(1), 'sd', st.sd.toFixed(2)); } });
