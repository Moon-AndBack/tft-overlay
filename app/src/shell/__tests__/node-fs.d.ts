/**
 * 测试专用最小声明：项目 tsconfig 仅加载 vite/client（未安装 @types/node），
 * 而 Vitest 运行在 Node 环境中。仅声明测试里用到的 node:fs 子集，避免 any / @ts-ignore。
 */
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}
