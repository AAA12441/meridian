// 公開ページ（claude.ai のアーティファクト）上では、本人専用の保存領域にセーブを複製する。
// ブラウザのストレージが消えても、別の端末からでも続きから遊べるようにするため。
import type { CloudStore } from '../engine/save';

const CHUNK = 200_000; // 1ドキュメント256KiB未満に収める

export async function connectCloud(timeoutMs = 3500): Promise<CloudStore | null> {
  const host = (window as any).claude;
  if (!host?.use) return null;
  const timer = new Promise<null>((r) => setTimeout(() => r(null), timeoutMs));
  try {
    const [db, user] = await Promise.race([Promise.all([host.use('db'), host.use('user')]), timer.then(() => [null, null])]) as any[];
    if (!db || !user) return null;
    const id = await Promise.race([user.id(), timer]);
    if (!id) return null;
    const meta = db.doc(`data/users/${id}/save`);
    const chunks = meta.collection('chunks');
    let writing = false;
    return {
      async save(packed: string, savedAt: number) {
        if (writing) return false;
        writing = true;
        try {
          const prev = await meta.get();
          const oldGen = prev.exists ? (prev.data() as any).gen : null;
          const oldN = prev.exists ? (prev.data() as any).n : 0;
          const gen = Date.now().toString(36);
          const n = Math.ceil(packed.length / CHUNK);
          // 先に新しい世代の断片を書き、最後にメタ情報を切り替える（途中で閉じても旧データは壊れない）
          for (let i = 0; i < n; i++) await chunks.doc(`${gen}-${i}`).set({ d: packed.slice(i * CHUNK, (i + 1) * CHUNK) });
          await meta.set({ gen, n, savedAt, len: packed.length });
          for (let i = 0; i < oldN; i++) await chunks.doc(`${oldGen}-${i}`).delete().catch(() => undefined);
          return true;
        } catch { return false; } finally { writing = false; }
      },
      async load() {
        const m = await meta.get();
        if (!m.exists) return null;
        const { gen, n, len } = m.data() as any;
        let out = '';
        for (let i = 0; i < n; i++) {
          const c = await chunks.doc(`${gen}-${i}`).get();
          if (!c.exists) return null;
          out += (c.data() as any).d;
        }
        return out.length === len ? out : null;
      },
      async clear() {
        const m = await meta.get();
        if (m.exists) { const { gen, n } = m.data() as any; for (let i = 0; i < n; i++) await chunks.doc(`${gen}-${i}`).delete().catch(() => undefined); }
        await meta.delete();
      },
    };
  } catch { return null; }
}
