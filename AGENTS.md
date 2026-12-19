# AGENTS.md — TFT 助手新前端（app/）AI 协作约束

本文件约束所有在本仓库参与新 UI 开发的人与 AI 代理。开始任何任务前先读完本文件；任务描述与本文件冲突时，先向用户确认。

## 0. 阶段与范围

- 新 UI 位于 `app/`（Vite + React 19 + TypeScript strict），**前端唯一源码目录是 `app/`**；M4 已完成 **6 个数据页 + 壳**的完整迁移与测试（占位页已全部替换为真实页面），不包含自动D牌页。
- **自动D牌不在当前新 UI 范围**：新 UI 中不得包含自动D牌页面、其 20 个自动化命令、`autoroll://state` 事件、相关组件或样式；后续如需实现，按新阶段规划并经用户确认后再加回。
- 旧版前端已删除（原 legacy 只读参考，内含尚未迁移的自动D牌页代码）；前端唯一源码目录是 `app/`，不得引用已删除的旧版前端代码。Rust 后端自动化 P1 模块与 20 个命令已按用户要求移除（2026-12-18），`src-tauri/` 仅保留数据层与窗口外观逻辑。
- Rust 后端（`src-tauri/src/**`）与 `docs/*` 契约文件**冻结不改**（仅允许按任务要求在文末追加说明性备注，如标明新 UI 位于 `app/`）。需要变更接口时停下来向用户说明，不得自行改后端或契约。
- 构建产物统一输出到**仓库根目录 `dist/`**（`D:\Projects\tft-overlay\dist`）：`app/vite.config.ts` 的 `build.outDir` 为 `'../dist'`，`src-tauri/tauri.conf.json` 的 `frontendDist` 为 `"../dist"`（相对 `src-tauri/` 解析为根 `dist/`，由 cargo 构建时嵌入；旧版前端已删除、不再被嵌入）。两者必须保持指向同一根 `dist/`；该字段已按用户要求变更（2026-12-19），其余任务仍不得擅自改动 `frontendDist` 或 `outDir`。
- **release exe 产物统一输出到根 `dist/release/tft-overlay.exe`**（2026-12-19 起）：构建请用 `pwsh -File scripts/build-release.ps1`（或严格遵守顺序：清 `dist/release` → `npm run build` → 确认 `dist/` 内无 exe → `cargo build --release` → 复制 exe 到 `dist/release/`）。原因：Tauri codegen 会遍历 `frontendDist`（根 `dist/`）并嵌入全部文件，若 `dist/release/tft-overlay.exe` 在 cargo 构建时已存在会被整个嵌入新 exe；而 `npm run build` 的 `emptyOutDir: true` 会清空整个 `dist/`（含 `release/`）。脚本在构建前还会自动结束运行中的 `tft-overlay.exe`（用户已授权）。
- 当前验证状态（M4.5 集成修复 + M5 切换 + 全局自绘 Tooltip / 英雄技能提示 + 根 `dist/` 统一输出）：`app/` 下 `npm run verify` 全绿（typecheck / check:lines 312 文件最大 494 行 / test 102 个测试文件、795 个用例 / build 输出根 `dist/index.html` + `assets/*.js` + `assets/*.css`）；`cargo test` 64 passed（此前记录，本次未重跑）；release 产物此前嵌入 `app/dist/` 资源，本次未重建 release（旧 `app/dist/` 已不再使用，保留不删）。

## 1. 技术栈与目录

- Vite 8 + React 19 + TypeScript 7（strict）+ Vitest 5 + `@tauri-apps/api` 2.13。
- 测试环境为 jsdom + Testing Library；样式为原生全局 CSS。
- 不引入路由库、状态库、CSS 框架/UI 库、ESLint 或外链字体；不启用 TS 路径别名（无 `paths`）。
- `app/src/` 目录职责：
  - `api/`：Tauri `invoke` 与事件订阅的封装；**唯一允许 `import` `@tauri-apps/api/*` 的目录**。
  - `types/`：跨模块共享的类型定义，与 `docs/api-contract.md` 契约一一对应。
  - `lib/`：纯函数与无副作用逻辑，不依赖 React/DOM，可独立测试。
  - `state/`：全局状态与 hooks（页面状态、刷新注册、数据缓存等）。
  - `shell/`：窗口外壳、标题栏、导航、布局与折叠等壳层组件。
  - `components/ui/`：通用基础组件（按钮、下拉、弹层、`SafeImg` 等）。
  - `components/data/`：通用数据展示组件（列表、表格、图鉴卡片、状态占位等）。
  - `styles/`：全局样式、`tokens.css` 与 `styles/pages/` 页面样式。
  - `pages/`：6 个页面目录；页面私有组件、`logic.ts` 与测试放在各自页面目录内。
- 只有 `src/api/**` 可以 import `@tauri-apps/api/*`；其它目录（pages/state/components/shell 等）一律经 `src/api/` 调用后端。
- 禁止使用 `window.__TAURI__`（含 `withGlobalTauri` 暴露的全局对象）；统一使用 `@tauri-apps/api` 并在 `src/api/` 内封装。

## 2. 硬性规则

- **单文件 ≤ 500 行**：`app/src/` 下所有 `.ts`/`.tsx`/`.css`（含测试、`.d.ts`、样式；按物理行计数）上限 500 行；用 `npm run check:lines` 验证，超过必须拆分，接近上限提前拆分。
- **组件通用化**：优先复用 `components/ui`、`components/data` 与既有 hooks；重复出现两次以上的视觉/交互先抽通用组件；仅单页私有的组件留在 `pages/<page>/`，不要复制粘贴大段 JSX/CSS。
- TypeScript 严格模式：禁止 `any`、`@ts-ignore`、`@ts-expect-error`、`eval`（及 `new Function` 等动态执行）；未知数据先标 `unknown` 再用类型守卫收窄，不使用双重断言绕过检查。
- 每个异步区块都要有 **loading / error（含重试） / empty** 三态：加载中、失败可重试、空数据友好提示；不得只处理成功路径或无条件渲染空态。
- 缓存回退不算错误：`fromCache` 回退（数据来自缓存而非实时 IPC）不得展示错误态或错误 toast，仅在界面明确标注缓存来源即可。
- 样式只用**全局 CSS + `tokens.css` 变量 + 既有类名**；不引入 CSS Modules、CSS-in-JS、Tailwind 等 UI 方案，不引入外链字体，不写散落的内联样式（动态尺寸/进度类样式除外）。
- 所有图片走通用组件 `SafeImg`（加载失败兜底与占位）；禁止裸 `<img>` 绕过安全兜底。
- 面向用户的 UI 文案统一使用**简体中文**（专有名词与游戏术语除外）。
- **Tooltip 统一走 `GlobalTooltip` 自绘层**（Win11 dark 亚克力浮层）：组件继续写 `title`（悬停/聚焦时自动吸收为 `data-tooltip` 并移除原生 `title`），需要多行/预置富文本时直接写 `data-tooltip`（纯文本、`\n` 换行）；不要另造原生气泡或独立 tooltip 机制。阵容棋子/单位 tooltip 用 `lib/tooltip.ts` 的 `appendChampionAbility` 追加英雄技能（`技能：名称\n清洗后的描述`）。
- 不修改生成物与依赖目录：根目录 `dist/`（前端构建产物；`dist/release/tft-overlay.exe` 为 `scripts/build-release.ps1` 输出的最终 exe 产物；旧 `app/dist/` 已不再生成/使用，保留不删）、`app/node_modules/`、`src-tauri/target/`、`src-tauri/gen/` 等不得手改，也不要把它们的改动带入提交范围。
- 不启动 GUI、不运行会弹窗的真机程序；验证以无头测试、类型检查与构建为主。
- 不联网安装新依赖，除非任务明确要求；确需新库时先向用户说明用途与替代方案并获批准。

## 3. 构建与验证命令

以下命令在 `app/` 目录执行（PowerShell 示例：`cd D:\Projects\tft-overlay\app`）：

- `npm ci`：按 `package-lock.json` 干净重装依赖。
- `npm run dev`：启动 Vite 开发服务器（端口 1420，strictPort）。
- `npm run verify`：依次执行 `typecheck → check:lines → test → build`，提交前必须全绿。
- `npm run check:lines`：检查 `src` 下 ts/tsx/css 单文件 ≤ 500 行。
- `npm run test`：Vitest 单次运行全部测试；`npm run test:watch` 为监听模式。
- `npm run typecheck`：`tsc --noEmit`。
- `npm run build`：生产构建到仓库根目录 `dist/`（`app/vite.config.ts` 中 `outDir: '../dist'`；`base: './'`，资源相对路径；`emptyOutDir: true` 会清空整个 `dist/`，含 `dist/release/`）。

**一键 release 构建（发版用）**：在仓库根执行 `pwsh -File scripts\build-release.ps1`（Windows PowerShell 5.1 用 `powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1`）。脚本顺序：结束运行中的 `tft-overlay.exe`（`taskkill /IM tft-overlay.exe /F`，已授权）→ `app/` 下 `npm run build` → 清理 `dist/` 内旧 exe（含 `dist/release/`）→ 经 vcvars64 执行 `cargo build --release` → 复制 exe 到根 `dist/release/tft-overlay.exe`（保留 `src-tauri/target/release/` 原件）；任一步失败即终止并报错。

**日常测试快速打包（日常测试用）**：`pwsh -File scripts\build-fast.ps1`（PS 5.1 用 `powershell -ExecutionPolicy Bypass -File scripts\build-fast.ps1`）。流程与 `build-release.ps1` 相同，仅 Cargo 改为 `cargo build --profile fast`（`src-tauri/Cargo.toml` 的 `[profile.fast]` 继承 release，关闭 LTO、`codegen-units = 16`，仍无 `debug_assertions` 不弹控制台），产物源 `src-tauri/target/fast/tft-overlay.exe`，同样复制到根 `dist/release/tft-overlay.exe`；日常测试用 fast，发版用 release。

真机嵌入顺序：**先清理 `dist/` 内旧 exe（含 `dist/release/`）→ `npm run build` 生成最新根 `dist/` → 确认 `dist/` 内无 exe → 再执行 cargo 构建 → 构建后把 exe 复制到 `dist/release/tft-overlay.exe`**；不得跳过前端构建直接跑 cargo；不得在 `dist/release/tft-overlay.exe` 存在时直接跑 cargo（否则旧 exe 会被 Tauri codegen 嵌入新 exe）；也不得先复制 exe 再 `npm run build`（Vite `emptyOutDir: true` 会清空整个 `dist/`）。PowerShell 中通过 cmd 加载 vcvars64（保持引号）：

```powershell
cmd /c 'set "VCToolsVersion=14.52.37025" && call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul && cd /d D:\Projects\tft-overlay\src-tauri && cargo build'
```

- `cargo test` 同理：把末尾 `cargo build` 换成 `cargo test`；release 构建换成 `cargo build --release`。
- release profile（`src-tauri/Cargo.toml`）：thin LTO + codegen-units 1 + strip，减小 exe 体积并提升运行速度（全量 release 构建约 10 分钟）。
- 若旧 exe 正在运行导致写入/复制失败，先关闭旧进程（`scripts/build-release.ps1` 会自动执行 `taskkill /IM tft-overlay.exe /F`），再重新构建。

## 4. 新增/修改 checklist

- [ ] 纯逻辑放进 `src/lib/` 或页面目录的 `logic.ts`（纯函数、无 React/DOM 依赖），并配 `.test.ts` 单测；组件只负责展示与编排。
- [ ] 新组件 props 用显式 interface/type 类型化（不使用 `any`），文件 ≤ 500 行；优先复用 `components/ui`、`components/data` 与已有 hooks。
- [ ] 页面接入 `usePageStatus` + `useRegisterRefresh`（M3 之后；M3 之前不得自造另一套页面状态/刷新机制）。
- [ ] 异步请求具备竞态与卸载安全：用递增 seq 或取消标记，只接受最新请求结果；卸载后不 setState、不弹 toast。
- [ ] 可交互元素补齐 `aria-*`、`title`、键盘 Enter/Space 与可见焦点；图标按钮必须有可访问名称，不依赖 hover 作为唯一操作方式。
- [ ] 异步区块三态（loading/error 含重试/empty）完整；操作反馈 toast 完整（成功/失败区分，缓存回退不误报错误）。
- [ ] 页面与组件不直接调用后端 API：不直接 `invoke`、不 import `@tauri-apps/api`，一律经 `src/api/` 封装函数。
- [ ] 运行 `npm run verify` 全部通过（typecheck、check:lines、test、build），并确认无生成物或越界目录改动。

## 5. 测试要求

- 每个 `lib/` 纯逻辑模块与页面 `logic.ts` 都有同名 `.test.ts` 测试文件，覆盖正常路径与边界。
- 修改组件必须带 RTL 关键断言：渲染文本、交互回调、可访问性、三态与条件分支；优先按角色/文本查询，避免脆弱选择器。
- 状态与 hooks 测试通过 mock API 覆盖四类场景：成功、失败、缓存回退（`fromCache` 不算错误）、竞态/卸载（仅最新结果生效）；禁止真实网络与真实 IPC（mock `src/api/`，不实际调用 Tauri）。
- 必测边界（按涉及模块逐项覆盖）：
  - 缺字段/脏数据容错（可选字段缺失、未知枚举值不崩溃）。
  - 0 场对局统计。
  - 五费+ 匹配：`cost > 5` 仅匹配 6 费及以上，**不包含 5 费**。
  - 7 费棱彩。
  - 双同散件（两个相同散件）组合规则。
  - 越界/重复 cell（坐标越界、重复占格）。
  - 2/3 对比（双方案对比逻辑）。
  - MCP 空数组返回。
  - `NO_TAURI`（无 Tauri 环境时降级提示，不崩溃）。

## 6. 命名与提交前

- 组件文件与组件名用 `PascalCase`；hooks 以 `useXxx` 开头；函数/变量用 `camelCase`；模块级常量用 `UPPER_SNAKE_CASE`。
- 页面目录与页面 id 使用小写，固定 6 个：`comps` / `champions` / `augments` / `items` / `recommend` / `favorites`。
- 窗口常量（新 UI）：默认 **460×760**；最小 **460×560**；折叠高 **44**（折叠时最小 460×44，展开恢复 460×560）。不要在组件内另写其它窗口尺寸。
- 提交前运行 `npm run verify` 并确保全绿；无法执行或未通过的项必须如实说明。
- 不修改 `docs/api-contract.md` 等冻结契约（仅允许按任务要求在文末追加说明性备注）；契约理解有疑问先问用户。
- 页面任务的改动范围仅限 `src/pages/<page>/**` 与其专属 `styles/pages/<page>*.css`；需要改公共组件、state、api 或壳时另立任务或先获用户确认。

## 文档索引

- `README.md`（项目总说明）；`docs/api-contract.md`（IPC/数据契约）、`docs/opgg-notes.md`（OP.GG 数据说明）。
