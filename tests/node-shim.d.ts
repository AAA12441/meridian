// テストでファイルを書き出すための最小限の型（@types/node を依存に加えないため）
declare module 'node:fs' {
  export function writeFileSync(path: string, data: string): void;
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void;
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, enc: string): string;
}
