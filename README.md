# TFT 助手（tft-overlay）

当前版本：1.0.0

云顶之弈（TFT）桌面悬浮窗辅助工具：新版前端 **op.gg 数据看板**（阵容 / 英雄 / 强化符文 / 装备 / 合成推荐 / 收藏对比 6 页）+ Rust 后端（仅数据层与窗口外观逻辑）。

---

## 功能概览

- **新前端架构（`app/`，参与构建）**：Vite 8 + React 19 + TypeScript strict + Vitest；源码在 `app/src/`，`npm run verify` 依次执行 typecheck → check:lines（单文件 ≤ 500 行）→ test → build；`npm run build` 输出到仓库根目录 `dist/`（`base: './'`，资源相对路径 `./assets/...`），由 Cargo 构建时嵌入 exe；`src-tauri/tauri.conf.json` 的 `build.frontendDist` 已指向 `../dist`。无边框、置顶、可拖动悬浮窗（默认 `460 × 760`，最小 `460 × 560`，支持置顶开关、**收起为标题栏小条/展开**、最小化/关闭）；**6 个功能模块**（阵容 / 英雄 / 强化符文 / 装备 / 合成推荐 / 收藏对比）以图标按钮并入标题栏同一行（折叠小条内仍可点，点击先展开再切页），标题栏同排还有状态指示圆点 + 刷新按钮；窗口启用透明 + 系统亚克力（Acrylic）背景，桌面或下层窗口颜色经系统模糊透出（Win10 1809+ / Win11；不支持时降级为半透明深色），界面采用 Windows 11 Dark 中性深灰 + `#60cdff` accent 主题；页面采用**固定头部**（标题栏 + 当前页筛选条/子标签条一体玻璃）与独立滚动内容区（`.page-scroll` 为唯一滚动容器，滚动条只在内容区右侧，筛选条不随列表滚动）。
- **前端全部位于 `app/`（Vite + React + TypeScript）**：前端源码、样式与构建配置均在 `app/`，不再有旧前端目录参与构建或嵌入 exe；Rust 后端仅保留数据层与窗口外观逻辑。
- **op.gg 数据实时抓取**：走 op.gg 中文站 RSC 接口；直连成功后写入本地缓存，网络/解析失败时自动回退到最近一次成功缓存（`cache.fromCache: true`，只提示“离线缓存”，不报错）；标题栏状态指示器（状态圆点，悬停 tooltip 展示完整状态）展示数据来源、缓存时间与补丁/版本，旁边刷新按钮支持全局刷新当前页。
- **op.gg 装备详情补充（v1.4）**：经 op.gg 装备详情 RSC 页面（`GET https://op.gg/zh-cn/tft/meta-trends/item/{itemKey}?region={region}&tier={tier}`，命令 `opgg_item_detail`）获取**装备统计摘要与全量适配英雄排行**；独立缓存（模块 `item-detail`）、失败回退；用于装备详情和合成推荐页的适配英雄区块。旧 op.gg 官方 MCP 命令 `opgg_item_champions` 保留注册与后端测试，但新 UI 不再调用任何 MCP 命令。
- **数据看板（新 UI 6 页）**：
  - **阵容**：op.gg 阵容排行（地区/段位/时间窗筛选）、阵容详情（含 7×4 站位棋盘）、搜索/排序、收藏与对比篮。
  - **英雄**：英雄排行（搜索/费用筛选/排序）、英雄详情（对局表现统计、三件套推荐出装、单件装备统计、适配阵容反查）。
  - **强化符文**：强化符文梯度（`OP > S > A > B > C`）、品质筛选与搜索。
  - **装备**：图鉴（合成速查：点选 1–2 个基础散件列出可合成成装、全部装备分组列表、装备详情：配方 + **装备统计摘要 + 适配英雄排行（op.gg）**，数据来自 `opgg_item_detail`）与排行（成装/神器/光明装备/纹章/辅助装分类排行；图鉴模式下不预取排行统计，切到排行才加载）。
  - **合成推荐**：三个子标签——「散件合成」（按已有散件计数实时计算可合成成装与适配阵容，卡片底部提供 **适配英雄（op.gg）** 按需展开入口，数据来自 `opgg_item_detail`，默认按全部段位 `ALL` 查询）、「英雄出装」、「阵容匹配」（按英雄权重匹配度排序 Top 10）。
  - **收藏对比**：本地收藏管理、最多 3 套阵容并排对比；收藏详情保留快照并尝试补齐当前站位信息。
- **可观测与容错**：收藏与 op.gg 缓存均带缺失或损坏容错与原子写。

> 当前注册命令共 **12 个**：数据看板命令 11 个（`opgg_*` 8 + `favorites_*` 3）+ 旧 op.gg MCP 兼容命令 1 个（`opgg_item_champions`，保留注册与测试）。新 UI 当前仅调用数据看板所需的 11 个命令（不调用旧 MCP 命令）。

---

## 技术栈与目录结构

| 层 | 说明 |
| --- | --- |
| 桌面壳 | Tauri 2.13（`tauri` 2.13.1，`tauri-build` 2.8.1）；无边框透明亚克力窗口（`transparent: true` + `windowEffects.effects: ["acrylic"]`，Windows 侧由 Tauri 内置的 `window-vibrancy` 0.8.1 应用，无需额外直接依赖）；窗口配置见 `src-tauri/tauri.conf.json`（`frontendDist: "../dist"`），权限见 `src-tauri/capabilities/default.json` |
| 后端 | Rust（edition 2021，本机 `rustc`/`cargo` 1.100.1）；`reqwest`（rustls-tls）、`tokio`、`serde` / `serde_json`、`chrono`、`windows` 0.62.2（仅窗口外观/贴靠所需的 DWM、GDI、HiDpi、Shell、消息与键鼠 API） |
| 前端（新，`app/`） | Vite 8.4.4 + React 19.3.1 + TypeScript 7.0.2（strict）+ Vitest 5.1.2 + Testing Library + jsdom + `@tauri-apps/api` 2.13.0；无路由库/状态库/CSS 框架/外链字体；原生全局 CSS + `tokens.css`；`npm run build` 输出仓库根目录 `dist/`（`index.html` + `assets/index-*.js` + `assets/index-*.css`，引用 `./assets/...`），供 Cargo 嵌入 |
| 数据源 | op.gg 中文站 RSC（`https://op.gg/zh-cn/tft/...`，含装备详情 `meta-trends/item/{itemKey}`；旧 op.gg 官方 MCP 命令仅保留后端兼容，新 UI 不再调用） |
| 测试与检查 | 新前端 `cd app && npm run verify`（typecheck / check:lines ≤ 500 行 / Vitest 84 个测试文件、649 个用例 / Vite build）；`cargo test`（64 passed、0 failed、0 ignored；含联网 op.gg/MCP live 测试） |

```text
tft-overlay/
├─ README.md
├─ AGENTS.md                      # 新前端（app/）AI 协作约束、验证命令与测试要求
├─ dist/                          # 构建产物（生成物，不手改）：index.html + assets/*.js + assets/*.css（npm run build）；release/tft-overlay.exe（scripts/build-release.ps1）
├─ scripts/
│  ├─ build-release.ps1           # 一键 release 构建脚本：结束旧进程 → npm run build → cargo build --release → 复制 exe 到 dist/release/
│  └─ build-fast.ps1              # 日常测试用快速打包脚本：同流程但用 cargo build --profile fast，产物同样输出到 dist/release/
├─ docs/
│  ├─ api-contract.md            # v1 IPC 数据契约（末尾补录 v1.4 opgg_item_detail 与旧 opgg_item_champions）
│  └─ opgg-notes.md              # op.gg 抓取实测笔记
├─ app/                           # 新前端（参与构建）
│  ├─ package.json / package-lock.json / tsconfig.json / vite.config.ts / index.html
│  ├─ scripts/check-file-lines.mjs  # 单文件 ≤ 500 行检查脚本
│  └─ src/
│     ├─ main.tsx / App.tsx       # 入口与 Provider 组装（Toast/Filters/Favorites/Compare/Shell）
│     ├─ api/                     # Tauri invoke / 事件订阅封装；唯一允许 import @tauri-apps/api/* 的目录
│     ├─ types/                   # 跨模块共享类型（与 docs/api-contract.md 契约对应）
│     ├─ lib/                     # 纯函数与无副作用逻辑（dataCache 内存缓存、格式化、状态模型等）
│     ├─ state/                   # 全局状态与 hooks（shell/filters/favorites/compare/toast/query）
│     ├─ shell/                   # 标题栏、6 tab 导航、状态圆点/刷新、折叠/窗口控制、壳布局与错误边界
│     ├─ components/
│     │  ├─ ui/                   # 通用基础组件（Button/SearchBox/Segmented/SelectField/SafeImg/StateBlock/Toast 等）
│     │  └─ data/                 # 通用数据展示组件（CompCard/BoardGrid/UnitAvatar/PageOverview/McpHeroRow 等）
│     ├─ styles/                  # tokens.css、全局样式（base/shell/toolbars 等）与 styles/pages/ 页面样式
│     └─ pages/                   # 6 个页面目录（私有组件、logic.ts 与测试）：comps / champions / augments / items / recommend / favorites
└─ src-tauri/
   ├─ build.rs
   ├─ Cargo.toml / Cargo.lock
   ├─ tauri.conf.json            # 无边框置顶透明窗口 + 系统亚克力 windowEffects、frontendDist="../dist"
   ├─ capabilities/default.json  # main 窗口权限（拖拽/最小化/关闭/置顶/聚焦/折叠尺寸）
   ├─ icons/                     # 应用图标（32x32、128x128、128x128@2x、icon.ico）
   ├─ src/
   │  ├─ main.rs / lib.rs        # 入口、模块声明、12 个命令注册、窗口外观/贴靠逻辑
   │  ├─ opgg.rs                 # op.gg 中文站 8 个数据命令 + 缓存回退（含 opgg_item_detail）
   │  ├─ opgg_mcp.rs             # opgg_item_champions（旧 op.gg MCP 兼容命令，保留注册与测试，新 UI 不再调用）
   │  └─ local.rs                # favorites_list / favorites_save / favorites_remove
   └─ tests/fixtures/            # op.gg 抓取/解析测试样例（*.txt）
```

> `src-tauri/target/`、`src-tauri/gen/`、`app/node_modules/` 为 Cargo/Tauri 构建与依赖生成物，不纳入版本化结构；根目录 `dist/` 为前端构建产物（`index.html` + `assets/`，不手改；旧 `app/dist/` 已不再生成/使用，保留不删）；`dist/release/tft-overlay.exe` 为 `scripts/build-release.ps1` 输出的最终 exe 产物（同样不手改，由脚本重新生成）。

---

## 环境要求

- **Windows 10 / 11（x64）**：真·系统亚克力透明背景需 **Windows 10 1809+ 或 Windows 11**（Tauri 内置 `window-vibrancy` 0.8.1 应用）。Windows 11（build 22523+，即 22H2 及以后）使用 DWM 亚克力背景类型（`DWMSBT_TRANSIENTWINDOW`，采用系统主题 tint，配置里的 `color` 仅对 Win10 生效）；更早的 Win10 1809+ / Win11 走 `SetWindowCompositionAttribute` 并使用配置 `color: [18, 18, 24, 140]`。不支持亚克力的系统不会崩溃，窗口降级为半透明深色背景（无系统模糊）。另请确认系统设置「个性化 → 颜色 → 透明效果」已开启。
- **WebView2 Runtime**（Tauri 2 在 Windows 上渲染前端界面所需；Windows 11 通常已自带，Windows 10 可能需安装 Evergreen Runtime）。
- **Rust MSVC 工具链**（`rustc` / `cargo` 1.100+；本机验证版本 `rustc 1.100.1`、`cargo 1.100.1`）与 **Visual Studio Build Tools**（C++ 生成工具，提供链接器与 vcvars64.bat）。
- **Node.js + npm**：构建/验证新前端必需（`cd app && npm ci && npm run build`；`npm run verify` 需要 Node 运行 Vite/Vitest/检查脚本）；仅运行已构建好的 exe 不需要 Node。

### 本机构建注意（VS Build Tools 开发环境）

本机（`D:\Projects\tft-overlay`）的 Rust MSVC 链接需要先进入 Visual Studio Build Tools 开发环境，并显式指定工具集版本 `VCToolsVersion=14.52.37025`。请在 **PowerShell** 中使用带引号的包装命令：

```powershell
cmd /c 'set "VCToolsVersion=14.52.37025" && call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul && cd /d D:\Projects\tft-overlay\src-tauri && cargo build'
```

- 说明：`VCToolsVersion=14.52.37025` 与 `C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\...\vcvars64.bat` 对应本机已安装的 VS 18 Build Tools；若在其他机器构建，请替换为本机实际 VS 安装路径/工具集版本，或直接在已加载开发环境的命令行中运行。
- 若你已经在 **正常的 VS Developer 命令行**（例如 “x64 Native Tools Command Prompt for VS” 或已执行过 `vcvars64.bat` 的终端）中，并已 `cd` 到 `src-tauri`，可直接运行 `cargo build` 等命令，无需上面的 `cmd /c ...` 包装。
- 下文的 `cargo test` / `cargo run` / `cargo build --release` 同样可套用该包装：把命令末尾的 `cargo build` 换成对应 cargo 命令即可。

---

## 构建与运行

新前端与 Tauri 后端分两步构建（完整包装命令见上一节）。**发版使用一键 release 构建脚本 `scripts/build-release.ps1`；日常测试迭代使用快速打包脚本 `scripts/build-fast.ps1`**（流程与产物路径完全相同，仅 Cargo 构建改用自定义 `fast` profile，产物同样输出到 `dist\release\tft-overlay.exe`）：

**一键 release 构建（`scripts/build-release.ps1`，发版用）**：

```powershell
cd D:\Projects\tft-overlay
pwsh -File scripts\build-release.ps1
# 或 Windows PowerShell 5.1：
# powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

脚本固定按以下顺序执行，任何一步失败即终止并输出明确错误：

1. 结束正在运行的 `tft-overlay.exe`（`taskkill /IM tft-overlay.exe /F`，不存在则忽略；用户已授权构建前自动结束旧进程）；
2. 在 `app/` 执行 `npm run build`（Vite 会清空并重建根 `dist/`：`index.html` + `assets/`）；
3. 确认并清理 `dist/` 内的旧 exe（`dist\release\` 及残留 `*.exe`），避免旧 exe 被 Tauri 嵌入新 exe；
4. 通过 `vcvars64.bat` 执行 `cargo build --release`（产物 `src-tauri\target\release\tft-overlay.exe`，原件保留）；
5. 复制 exe 到 **`D:\Projects\tft-overlay\dist\release\tft-overlay.exe`**，并打印最终产物路径、大小、时间与 SHA-256。

**最终 exe 产物路径：`D:\Projects\tft-overlay\dist\release\tft-overlay.exe`**。

**日常测试快速打包（`scripts/build-fast.ps1`，日常测试用）**：

```powershell
cd D:\Projects\tft-overlay
pwsh -File scripts\build-fast.ps1
# 或 Windows PowerShell 5.1：
powershell -ExecutionPolicy Bypass -File scripts\build-fast.ps1
```

- 流程与顺序同 `build-release.ps1`（结束旧进程 → `npm run build` → 清理 `dist/` 内旧 exe → vcvars64 包装 `cargo build --profile fast` → 复制 exe 到 `dist\release\tft-overlay.exe`，保留 `src-tauri\target\fast\` 原件）；**最终产物路径同为 `D:\Projects\tft-overlay\dist\release\tft-overlay.exe`**，可直接运行同一个 exe。
- `[profile.fast]` 继承 `release`（保留 `opt-level = 3`、`strip = true`、无 `debug_assertions`，仍为窗口程序、不弹黑控制台），但关闭 LTO（`lto = false`）并提高并行度（`codegen-units = 16`），日常改 Rust 后的增量打包约 80 秒（release 为 thin LTO + `codegen-units = 1`，约 3–4 分钟）。
- 注意：首次使用 `fast` profile 时需从零编译全部依赖到独立目录 `src-tauri\target\fast\`（约 6 分钟，仅一次）；之后改 Rust 的增量为几十秒。发版仍请用 `scripts\build-release.ps1`。

**为什么必须严格按此顺序**：

- Tauri codegen 会遍历 `frontendDist`（根 `dist/`）下的**全部文件**并压缩嵌入 exe——若 cargo 构建时 `dist/release/tft-overlay.exe` 已存在，旧 exe 会被整个嵌入新 exe（体积膨胀、可能夹带旧内容）；
- `npm run build` 时 Vite 的 `emptyOutDir: true` 会**清空整个根 `dist/`**（包括 `dist/release/`），因此不能先复制 exe 再前端构建；
- 所以顺序必须是：前端构建 → 确认 `dist/` 内无 exe → cargo release 构建（此时根 `dist/` 只含最新前端资源）→ 再复制 exe 到 `dist/release/`。复制完成后不要再直接执行 cargo 构建（除非先清理 `dist/release/` 或重新跑脚本）。

| 目的 | 目录 | 命令 | 说明 |
| --- | --- | --- | --- |
| **一键 Release 构建** | 仓库根 | `pwsh -File scripts\build-release.ps1` | **发版用**：结束旧进程 → `npm run build` → 清理 `dist/` 内旧 exe → `cargo build --release` → 复制 exe 到 `dist\release\tft-overlay.exe` |
| **日常快速打包（Fast）** | 仓库根 | `pwsh -File scripts\build-fast.ps1` | **日常测试用**：流程同 release，Cargo 改用 `cargo build --profile fast`（继承 release、无 LTO、codegen-units 16，产物源 `src-tauri\target\fast\tft-overlay.exe`），同样复制到 `dist\release\tft-overlay.exe` |
| 安装前端依赖 | `app/` | `npm ci` | 按 `package-lock.json` 干净安装 |
| 前端校验 | `app/` | `npm run verify` | 依次执行 `typecheck → check:lines → test → build`；提交前必须全绿 |
| 前端构建 | `app/` | `npm run build` | 生产构建到仓库根目录 `dist/`（`outDir: '../dist'`；`emptyOutDir: true` 会清空整个 `dist/`；`index.html` + `assets/index-*.js` + `assets/index-*.css`，资源引用 `./assets/...`） |
| 开发服务器 | `app/` | `npm run dev` | Vite dev server（端口 1420，strictPort） |
| Debug 构建 | `src-tauri/` | `cargo build` | 产物 `src-tauri\target\debug\tft-overlay.exe`；需先完成前端构建（或确认根 `dist/` 最新） |
| Release 构建（手动） | `src-tauri/` | `cargo build --release` | 产物 `src-tauri\target\release\tft-overlay.exe`；需先完成前端构建并确保 `dist/` 内无旧 exe；最终 exe 由脚本复制到 `dist\release\tft-overlay.exe`（见下方手动流程） |
| 运行应用 | `src-tauri/` | `cargo run` | 启动 Tauri 桌面窗口（需要可用的 Windows GUI 会话；本次集成收尾**未启动 GUI** 做人工实机验证） |
| 全量测试 | `src-tauri/` | `cargo test` | 64 项通过（0 failed、0 ignored），含 op.gg / MCP 联网 live 测试；需要联网 |

**手动构建**（不使用脚本时也必须遵守上述顺序）：

```powershell
cd D:\Projects\tft-overlay\app
npm ci
npm run verify
# 若只改了前端、未做 verify：至少执行 npm run build 生成最新根 dist
# 并确认 dist\release 不存在（npm run build 会清空整个 dist；若仍有旧 exe 请先删除）
cmd /c 'set "VCToolsVersion=14.52.37025" && call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul && cd /d D:\Projects\tft-overlay\src-tauri && cargo build --release'
# 构建完成后复制 exe 到 dist\release\：
New-Item -ItemType Directory -Path D:\Projects\tft-overlay\dist\release -Force
Copy-Item D:\Projects\tft-overlay\src-tauri\target\release\tft-overlay.exe D:\Projects\tft-overlay\dist\release\tft-overlay.exe -Force
```

- **必须先生成最新根 `dist/` 再执行 cargo 构建**：`src-tauri/tauri.conf.json` 的 `build.frontendDist` 为 `../dist`（相对 `src-tauri/` 解析为仓库根 `dist/`），Tauri codegen 会把根 `dist/` 中的全部文件压缩嵌入 exe；旧 `app/dist/` 已不再被读取（保留不删）。若旧 `tft-overlay.exe` 仍在运行导致替换/复制失败（“拒绝访问”，os error 5 或复制被占用），请先关闭旧实例（脚本会自动执行 `taskkill /IM tft-overlay.exe /F`）再重试。
- **不要保留 `dist/release/` 直接再次执行 `cargo build/build --release`**：已复制到 `dist/release/` 的 exe 位于 `frontendDist` 内，会被下一轮构建嵌入；跑脚本时脚本会在 cargo 构建前自动清理，手动构建则需自行先删除 `dist/release/`。
- **release profile**（`src-tauri/Cargo.toml`）：`opt-level = 3` + `lto = "thin"` + `codegen-units = 1` + `strip = true`，减小 exe 体积并提升运行速度（全量 release 构建约 10 分钟）。
- **fast profile**（`src-tauri/Cargo.toml`）：`[profile.fast] inherits = "release"` + `lto = false` + `codegen-units = 16`，继承 `opt-level = 3` / `strip = true` / 无 `debug_assertions`（不弹 debug 控制台），用于日常测试快速打包（exe 约 15.3 MiB，略大于 release）；发版仍用 release。

**Release 产物**（M5 将 `frontendDist` 切换为 `../app/dist` 后实际重建成功，0 error / 0 warning；带 vcvars 包装命令总耗时 87.35 秒，cargo 输出 `Finished release profile [optimized] target(s) in 1m 23s`；构建时无旧实例占用，未触发关闭重试）：

- 路径：`D:\Projects\tft-overlay\src-tauri\target\release\tft-overlay.exe`
- 大小：**15,883,776 字节（约 15.15 MiB / 15.9 MB）**
- 构建时间：2026-12-18 00:26:31（本地时间）
- 嵌入资源核对：
  - `app/dist` 的 3 个文件全部命中：`index.html`（438 B）、`assets/index-BVAtK39N.css`（104,065 B）、`assets/index-CJ7wozci.js`（430,979 B）；
  - `src-tauri/target/release/build/tft-overlay/*/out/tauri-codegen-assets/` 中对应的 3 个 brotli 压缩资源解压后与 `app/dist` 文件逐字节一致（SHA-256 相同），其压缩字节均直接命中 exe；文件名 `index-CJ7wozci.js` / `index-BVAtK39N.css` / `index.html` 在 exe 中可见；
  - `src-tauri/target/release/tft-overlay.d` 依赖清单列出 3 个 `app/dist` 文件。
  - 注：`tauri-codegen-assets/` 目录会保留历史构建的旧压缩文件（未自动清理），本次新增/命中的是 2026-12-18 00:25:12 生成的 3 个文件。
- **前端构建产物（`app/dist/`，M5，2026-12-18 00:24:36）**：
  - `dist/index.html`：438 字节（0.43 kB），引用 `./assets/index-CJ7wozci.js` 与 `./assets/index-BVAtK39N.css`
  - `dist/assets/index-BVAtK39N.css`：104,065 字节（104.06 kB，gzip 17.66 kB）
  - `dist/assets/index-CJ7wozci.js`：430,979 字节（430.97 kB，gzip 128.03 kB）

**Release 产物（v1.4 装备详情 `opgg_item_detail`，2026-12-18 18:31:19）**：

- 构建：`cargo build --release` 经 vcvars 包装命令成功（0 error / 0 warning；`Finished release profile [optimized] target(s) in 30.70s`；构建时无旧实例占用，未触发关闭重试）。
- 路径：`D:\Projects\tft-overlay\src-tauri\target\release\tft-overlay.exe`
- 大小：**16,053,760 字节（约 15.31 MiB / 16.05 MB）**；SHA-256：`8A6DB6B864888BEF8E01456B43366F12EED8F77514AD8894F84A4FF4203FFFAF`
- 嵌入资源核对（3/3 逐字节命中当前 `app/dist`，压缩字节均直接命中 exe）：
  - `assets/index-yPtoHU9Q.js`（444,360 B）← `tauri-codegen-assets/6e5a063d331fa6bfeb16ecdd565a44217aae1e42d9cbd2627522c8cbf6572f3e.js`（brotli 116,838 B），解压后 SHA-256 `9f30154bf1b852d05c68e499fc637aecd7aaa27146c10839884a1a8743a5ec84`；
  - `assets/index-WXQy1pVX.css`（106,809 B）← `tauri-codegen-assets/ec646241f6174a5e44dbbe9b6591fed5a9f60f40df85874d27c5975b598a21af.css`（brotli 16,277 B），解压后 SHA-256 `36245ad520ddd8e2fca68294b13f2dd9fc1fe20d851026c3c611c8890b719272`；
  - `index.html`（438 B）← `tauri-codegen-assets/8029f734381d053c8383a88290d398f8c2b0a9e8c3be2646cf15f3cdd7466bb9.html`（brotli 208 B），解压后 SHA-256 `7367b5b412e6a430f464354d19c56b6dca6c1a17bea264f900341c3bac41aec3`。
- 解压 JS 核对：包含 `opgg_item_detail`、`meta-trends/item/`、`op.gg 装备详情`、`适配英雄排行（op.gg）`、`适配英雄（op.gg）`；不含 `tft_list_champions_for_item`、`opgg_item_champions`、`useItemMcp`、`MCP`（EXE 仍含后端保留的 `opgg_item_champions` 符号，属预期）。
- **前端构建产物（`app/dist/`，v1.4，2026-12-18 18:28:31）**：`index.html` 438 B（0.43 kB）、`assets/index-WXQy1pVX.css` 106,809 B（106.80 kB，gzip 18.34 kB）、`assets/index-yPtoHU9Q.js` 444,360 B（444.36 kB，gzip 132.70 kB）。

**Release 产物（2026-12-19 根 `dist/` + `dist/release/tft-overlay.exe`）**：

- 构建：`pwsh -File scripts\build-release.ps1` 端到端实跑成功（退出码 0；启动时无运行实例；前端 `npm run build` 170 modules；vcvars64 包装 `cargo build --release` 输出 `Finished release profile [optimized] target(s) in 3m 38s`，cargo 耗时 221.7 秒）。
- 最终产物路径：`D:\Projects\tft-overlay\dist\release\tft-overlay.exe`（`src-tauri\target\release\tft-overlay.exe` 原件保留，两者 SHA-256 一致）
- 大小：**14,631,424 字节（约 13.95 MiB）**；SHA-256：`D867DB7E22F05527A1C3E0897CAADC4F6F35CDA0D7566FDEC1AF915F6F7A2646`
- 时间：2026-12-19 22:56:16（本地时间）
- 嵌入核对：cargo 构建时根 `dist/` 仅含前端 3 个文件（`index.html` 2,607 B、`assets/index-B6ubDP-X.css` 127,365 B、`assets/index-t7bzs-mw.js` 457,879 B），无 `dist/release/` 或旧 exe；exe 中可见当前前端资源名 `index-B6ubDP-X.css` / `index-t7bzs-mw.js` / `index.html`，exe 大小未因嵌入旧 exe 而膨胀。

---

## 数据与配置位置

应用数据根目录按以下顺序解析（取第一个可用且非空的路径）：

1. `%LOCALAPPDATA%\tft-overlay\`（正常情况）
2. `%APPDATA%\tft-overlay\`
3. `<当前工作目录>\tft-overlay\`

正常运行时，`%LOCALAPPDATA%\tft-overlay\` 下包含：

| 路径 | 内容 |
| --- | --- |
| `cache\` | op.gg 数据缓存（含 `item-detail_<16位fnv1a64>.json`，按 `itemKey:region:tier` 一个文件；旧 `item-champions_<hash>.json` 不再被新 UI 使用）；直连失败时按同模块/同参数/同实体回退到缓存，保留原写入时间 |
| `favorites.json` | 本地收藏的阵容快照（`{ favorites: [{ comp, savedAt }] }`，最多按 `savedAt` 新到旧排序） |

其他本地状态：新前端各页的 op.gg 查询结果在应用进程内 `app/src/lib/dataCache.ts` 做内存缓存（重启清空）；全局筛选、对比篮、收藏状态由 `app/src/state/` 下各 Provider 管理。

---

## 使用说明

### 窗口操作（标题栏）

- **拖动**：按住标题栏空白处或应用标题可拖动整个无边框窗口；折叠后标题栏仍是拖拽区。
- **无系统贴靠 / 无最大化**：本窗口已取消 Windows 贴靠（Aero Snap）与最大化——拖到屏幕顶部/左右边缘不会最大化或半屏贴靠，双击标题栏不会最大化，`Win+↑/←/→` 不触发贴靠/最大化；仅对本窗口生效，不改系统贴靠设置。手动拖动窗口四边/四角仍可调整大小（最小 `460 × 560`，折叠态仍可拖边调整），收起/展开、置顶、最小化、关闭保持原行为。
- **置顶**：`已置顶` 按钮切换窗口置顶（`alwaysOnTop`）。
- **收起 / 展开**：点击置顶与最小化之间的 `⌃` 按钮，窗口折叠为只保留标题栏的 `44 px` 小条（先记录当前逻辑尺寸并临时降低最小高度到 `460 × 44`，再缩到标题栏高度）；按钮图标旋转为 `⌄`、提示变为「展开窗口」，此时仅标题栏可见、仍可拖动。再次点击恢复折叠前的尺寸与最小尺寸 `460 × 560`。折叠状态仅保存在内存中，不自动展开；重启应用回到默认展开尺寸。窗口常量见新前端 `app/src/shell/useWindowChrome.ts`（默认 `460 × 760`、最小 `460 × 560`、折叠高 `44`）。
- **最小化 / 关闭**：常规窗口操作。
- **模块切换（标题栏内导航）**：**6 个功能模块**（阵容 / 英雄 / 强化符文 / 装备 / 合成推荐 / 收藏对比）以紧凑图标按钮并入标题栏同一行（品牌区与窗口按钮之间），悬停显示名称，当前页高亮；折叠为小条时图标、状态圆点/刷新按钮与窗口按钮仍可见可点，点击 tab 会先自动展开窗口再切到该页。`≤680px` 隐藏品牌文字、`≤560px` 隐藏置顶文字；tab/窗口按钮固定 28px、品牌 mark 22px 等尺寸不随窗口宽度变化，最小 `460` 宽下 6 个图标 + 状态圆点/刷新 + 4 个窗口按钮 + 品牌 mark 全部可点且不横向溢出。
- **真·亚克力透明背景（Windows 11 Dark 主题）**：窗口启用系统透明 + 亚克力（`src-tauri/tauri.conf.json` 中 `transparent: true` 与 `windowEffects.effects: ["acrylic"]`），桌面或下层窗口的颜色经系统亚克力模糊透出；新前端 `app/src/styles/tokens.css` 与 `shell.css` 中的 `.app` 使用中性深灰半透明 tint（`#202020` 系：`rgba(32,32,32,0.46) → rgba(22,22,22,0.46)`，无蓝紫光晕与噪点）与玻璃层，不再铺不透明底色。根容器圆角 `--app-radius: 8px` 与 Windows 11 DWM 系统圆角对齐，Rust 侧启动时另通过 `DwmSetWindowAttribute` 显式设置主窗口系统圆角（`DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND`）并去除 DWM 边框线（`DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE`），避免圆角弧带出现浅色缝隙/光晕。标题栏与页面固定筛选条统一使用 `--header-bg: rgba(32,32,32,0.72)` + `backdrop-filter: var(--blur-bar)`（`blur(30px) saturate(160%)`）拼成一个无缝玻璃头部，仅在筛选条底边用 1px 细描边 + 轻投影与下方滚动内容区分层；内部输入/下拉/分段/胶囊筛选控件使用 Win11 浅白半透明填充（`rgba(255,255,255,0.06)`，hover `0.083`，聚焦底部 accent 蓝线）；主题 token 为 `#202020/#272727/#2d2d2d/#323232` 基底、`#ffffff` / 78% / 54% 文字、`#60cdff` accent（hover `#4cc2ff`、pressed `#47b1e8`）、`#6ccb5f` success、`#fce100` caution、`#ff99a4` critical，无蓝紫装饰渐变。需 **Windows 10 1809+ 或 Windows 11** 且开启系统「透明效果」；不支持亚克力时不会崩溃，自动降级为半透明深色无系统模糊（文字仍可读）。若希望减少透光、提高文字对比度，可调高 `app/src/styles/` 中 `.app` 渐变/工具栏的 alpha；若完全看不到系统模糊，请检查系统版本与「透明效果」开关、远程桌面/虚拟机/显卡驱动是否支持 DWM 模糊。

### 查询页（数据看板）

启动后默认进入「阵容」页，通过标题栏内的 6 个图标标签（悬停显示名称）在 **阵容 / 英雄 / 强化符文 / 装备 / 合成推荐 / 收藏对比** 六页之间切换。

- **数据来源与刷新**：标题栏状态指示器（状态圆点；悬停查看完整状态文本）显示“实时数据 / 离线缓存 / 加载中 / 加载失败 / 本地收藏”等状态，完整文本包含更新/缓存时间与补丁/版本（`title` 中另含数据版本、区域、样本对局等 meta 提示）；点击旁边的刷新按钮强制重新请求当前页数据（刷新中按钮禁用并旋转；`fromCache: true` 时只是离线提示，不是错误）。界面不再设独立状态栏行，内容区顶部间距相应收紧。阵容页的筛选（地区/段位/时间窗）会作为同页及跨页复用数据的参数。
- **固定头部与滚动区**：标题栏（44px）下方紧贴当前页的筛选条/搜索条（阵容、英雄、强化符文、装备）或合成推荐子标签条（`.rec-top`），两者共用同一玻璃底拼成固定头部；筛选条不随列表滚动，唯一滚动容器是标题栏/头部下方的 `.page-scroll`，滚动条只出现在内容区右侧（不再位于筛选条右侧）。收藏对比及各页详情视图无顶部筛选条，其滚动区直接从标题栏下沿开始；从详情返回列表时保留并恢复离开前的列表滚动位置。
- **阵容 / 英雄 / 强化符文**：分别查看 op.gg 排行、详情、梯度；英雄详情内可看三件套推荐出装、单件装备统计与本地反查的适配阵容。
- **装备**：列表页分「图鉴 / 排行」两种模式。图鉴模式可搜索、按类别分组，并通过「合成速查」点选 1–2 个基础散件查看可合成成装；点开任意装备进入详情，在「配方」之后显示 **装备统计摘要**（场次/吃鸡率/前四率/平均名次 + 版本/段位/区域/缓存时间）与 **「适配英雄排行（op.gg）」** 区块（`opgg_item_detail`；初始前 10 名可展开全部，展示吃鸡率/前四率/平均名次、来源 `op.gg 装备详情 · meta-trends/item/{itemKey}` 及缓存时间；失败或空数据可重试）。排行模式按成装/神器/光明装备/纹章/辅助装分类展示 `opgg_item_stats` 统计（图鉴模式不预取排行数据，切到排行才按需加载）。
- **合成推荐**：三个子标签——「散件合成」按已选散件数量列出可合成成装，并在每张成装卡片底部提供 **「适配英雄（op.gg）」** 按钮（`opgg_item_detail`，按 `ALL` 段位懒加载，默认收起、点击后加载前 5 名，可展开更多）；「英雄出装」查看指定英雄的推荐出装与适配阵容；「阵容匹配」勾选已有英雄按权重（核心 2 / 主力 1 / 灵活位 0.5）计算匹配度 Top 10。
- **收藏对比**：收藏的阵容快照保存在 `favorites.json`；对比视图可从全部收藏 ∪ 对比篮（按 `comp.id` 去重）中选择最多 3 套阵容并排对比。

---

## 风险与合规声明

自动化功能已于 2026-12-18 移除；当前版本仅提供 op.gg 数据看板与本地收藏功能，op.gg 数据仅供参考。

---

## 测试与文档索引

### 测试与静态检查

- **新前端 `npm run verify`（v1.4 装备详情，全绿）**：
  - `npm run typecheck`：`tsc --noEmit` 通过。
  - `npm run check:lines`：287 个文件（`app/src` 下 ts/tsx/css），最大 498 行（`src/pages/recommend/__tests__/champ.test.tsx`），全部 ≤ 500 行。
  - `npm run test`：**84 个测试文件、649 个用例全部通过**（Vitest 5.1.2 + jsdom，12.70 秒）。
  - `npm run build`：Vite 8.4.4 构建成功（166 modules，175ms），产物见[构建与运行](#构建与运行)。
- `cargo test`（经 VS 开发环境包装命令运行）：**64 passed; 0 failed; 0 ignored**（测试执行 29.88 秒；桌面主程序 0 项测试）。其中包含需要联网的 op.gg / 旧 MCP 兼容命令 live 测试；网络抖动时先检查网络环境再重试。完整命令：

  ```powershell
  cmd /c 'set "VCToolsVersion=14.52.37025" && call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul && cd /d D:\Projects\tft-overlay\src-tauri && cargo test'
  ```

- `cargo build --release`：v1.4 重建成功（0 error / 0 warning，cargo 30.70s；exe 16,053,760 字节，2026-12-18 18:31:19；当前 `app/dist` 3/3 资源逐字节嵌入）；产物、大小、时间与嵌入核对见[构建与运行](#构建与运行)。
- 命令注册：`src-tauri/src/lib.rs` 的 `generate_handler!` 共 **12 个命令**（`opgg_*` 8 + `favorites_*` 3 + 旧 MCP 兼容命令 `opgg_item_champions` 1）；`src-tauri/src` 无 `not implemented` 残留。新 UI 实际调用其中数据看板相关命令（`opgg_*` 8、`favorites_*` 3），不调用旧 `opgg_item_champions`（新 UI 不再调用任何 MCP 命令）。

### 文档索引

| 文档 | 内容 |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | 新前端（`app/`）AI 协作约束：阶段与范围、目录职责、硬性规则（≤500 行等）、构建与验证命令、测试要求、命名与提交前检查、窗口常量（默认 460×760 / 最小 460×560 / 折叠 460×44） |
| [`README.md`](README.md) | 项目总说明（本文件） |
| [`docs/api-contract.md`](docs/api-contract.md) | v1 数据 IPC 契约（`opgg_*` 8 命令、`favorites_*` 3 命令、数据结构、缓存/错误/窗口约定）；末尾补录 `opgg_item_champions`（旧 op.gg MCP）小节与 v1.1–v1.4 追加变更（含 `opgg_item_detail`） |
| [`docs/opgg-notes.md`](docs/opgg-notes.md) | op.gg 中文站抓取与 RSC 解析的实测笔记 |

---

## 已知限制

以下为当前版本的已知限制：

1. **`opgg_item_champions` 为旧 MCP 兼容命令、`opgg_item_detail` 为装备详情新数据源**：`opgg_item_champions` 在 v1 数据契约冻结后新增，保留注册与后端测试，但新 UI 不再调用（装备详情与合成推荐的适配英雄统一改用 `opgg_item_detail`，数据源 `meta-trends/item/{itemKey}`）；当前注册命令共 12 个。
2. **装备图鉴模式不预取排行统计**：切到「排行」模式才加载 `opgg_item_stats`。

---

## 变更记录

- **2026-12-17/18（M4 → M4.5 → M5 → M6）**：
  - **M4**：新前端 `app/`（Vite 8 + React 19 + TypeScript strict）完成 6 个数据页迁移（comps / champions / augments / items / recommend / favorites）与壳层（标题栏、6 tab 导航、状态圆点/刷新、折叠/窗口控制、错误边界、Tauri 降级横幅）。
  - **M4.5 集成修复**：重写 `app/src/shell/__tests__/App.test.tsx` 为真实页面集成测试（mock `src/api` 最小数据，覆盖默认落在阵容页、6 个 tab 切换与各页真实标题/结构/数据、Tauri 运行与降级、全局错误监听）；`app/src/shell/nav.ts` 的 `PageParams` 扩展为同时兼容旧扁平字段 `view?: 'compare'`、`tab?: 'craft' | 'champ' | 'match'`（保留嵌套 `favorites?` / `recommend?`）；`useItemStatsQuery(filters, enabled?)` 增加可选 `enabled`，装备页仅「排行」模式启用 stats 查询（图鉴模式不再预取），同步更新 `items` 页调用与 `guideView` / `rankView` / `opggQueries` 测试；`AGENTS.md` 窗口最小尺寸更正为 460 宽（默认 460×760、最小 460×560、折叠 460×44、展开恢复 460×560）；`npm run verify` 全绿（typecheck / check:lines 269 文件最大 485 行 / test 74 文件 559 用例 / build）。
  - **M5 切换与构建**：`src-tauri/tauri.conf.json` 仅将 `build.frontendDist` 指向新前端构建产物 `"../app/dist"`；`app/dist` 最新（`index.html` 438 B、`assets/index-BVAtK39N.css` 104,065 B、`assets/index-CJ7wozci.js` 430,979 B，引用 `./assets/...`）；带 vcvars 包装重建 release 成功（0 error / 0 warning；cargo 1m 23s，总 87.35 秒；exe 15,883,776 字节，2026-12-18 00:26:31）；嵌入核对：`app/dist` 3/3 资源压缩后命中 exe 且解压与源文件逐字节一致，`tft-overlay.d` 列出 3 个 `app/dist` 文件；`cargo test` 227 passed（0 failed，1 项 ignored 文档测试）。
  - **M6 文档**：同步本 README（新前端架构、目录结构、构建命令、release 产物/嵌入核对、测试数、6 tab 使用说明、变更记录）与 `AGENTS.md`（阶段状态、`frontendDist` 指向、当前验证状态、最小尺寸修正、文档索引）；`docs/api-contract.md` 与 Rust 源码均未改动；未启动 GUI。
- **2026-12-18（v1.4 装备详情 `opgg_item_detail`）**：后端新增 `opgg_item_detail`（`meta-trends/item/{itemKey}?region&tier`，解析 `detail` 局部子树，归一化 `item/stats/champions/meta`，缓存 `item-detail:{itemKey}:{region}:{tier}`，`__invalid__` 404 不写缓存）并在 `lib.rs` 注册；保留 `opgg_item_champions`（后端与测试不变）。前端 `types/item.ts` 新增 `ItemDetail*` 类型、移除旧 `ItemChampions*`；`api/opgg.ts` 移除 `itemChampions` 并新增 `itemDetail`；新增 `useItemDetail` / `useItemDetailMap`（删 `useItemMcp`）；装备详情（`ItemsPage` 透传 region/tier → `ItemDetailView` → `ItemChampionsSection`，含统计摘要与适配英雄排行）与合成推荐（`CraftChampionsPanel`，tier=ALL 懒加载）数据源全部切到 `opgg_item_detail`，UI 去除 MCP 字样。`docs/api-contract.md` 追加 v1.4 小节、`docs/opgg-notes.md` 追加第 10 节。`npm run verify` 全绿（287 文件最大 498 行；84 测试文件 649 用例；dist 3 文件）；`cargo test` 237 passed（1 ignored 文档测试）；release 重建成功（16,053,760 字节，2026-12-18 18:31:19，SHA-256 `8A6DB6B8…FFFAF`，嵌入 3/3 资源解压与 dist 一致，JS 含 `opgg_item_detail`/`meta-trends/item/` 且不含旧 MCP 文案）；未启动 GUI。
- **2026-12-19（exe 产物统一输出到 `dist/release/` + 一键构建脚本）**：新增 `scripts/build-release.ps1`（UTF-8 with BOM，兼容 PowerShell 5.1/7）：结束运行中的 `tft-overlay.exe`（`taskkill /IM tft-overlay.exe /F`，不存在忽略，用户已授权）→ `app/` 下 `npm run build`（清空并重建根 `dist/`）→ 清理 `dist/` 内旧 exe（含 `dist/release/`，避免被 Tauri codegen 嵌入）→ vcvars64 包装的 `cargo build --release` → 复制 exe 到 `dist/release/tft-overlay.exe`（保留 target 原件），任一步失败即终止并报错；同步更新本 README（目录结构、构建与运行、Release 产物、变更记录）与 `AGENTS.md`（第 0/2/3 节）。脚本端到端实跑成功（前端构建 170 modules；cargo `Finished release profile [optimized] target(s) in 3m 38s`，总 221.7 秒；最终 exe 14,631,424 字节，2026-12-19 22:56:16，SHA-256 `D867DB7E…A2646`，与 target 原件一致；根 `dist/` 仍含 `index.html` + `assets/`）；未改动 `app/src/**`、`src-tauri/src/**`、`app/vite.config.ts`、`src-tauri/tauri.conf.json`、`docs/**`；未启动 GUI。
- **2026-12-19（构建产物统一输出到根 `dist/`）**：按用户要求将前端构建产物统一输出到仓库根目录 `dist/`：`app/vite.config.ts` 的 `build.outDir` 由 `'dist'` 改为 `'../dist'`（`emptyOutDir: true` 保持，构建会清空根 `dist/` 再写入），`src-tauri/tauri.conf.json` 的 `build.frontendDist` 由 `"../app/dist"` 改为 `"../dist"`（相对 `src-tauri/` 解析为根 `dist/`）；仅此两处配置改动（另同步本文档与 `AGENTS.md` 的当前路径描述，带日期的历史构建记录保留原样）。`npm run verify` 全绿（typecheck / check:lines 312 文件最大 494 行 / test 102 测试文件 795 用例 / build：170 modules，输出 `../dist/index.html` 2.60 kB、`../dist/assets/index-B6ubDP-X.css` 127.36 kB、`../dist/assets/index-t7bzs-mw.js` 457.87 kB），产物生成于根 `dist/`；旧 `app/dist/` 不再使用、保留未删（可由用户自行清理）；本次未构建 release exe，留待统一构建验证嵌入。
- **2026-12-20（日常测试快速打包 fast profile + `scripts/build-fast.ps1`）**：`src-tauri/Cargo.toml` 新增 `[profile.fast]`（`inherits = "release"`、`lto = false`、`codegen-units = 16`，保留 `opt-level = 3` / `strip = true` / 无 `debug_assertions`）；新增 `scripts/build-fast.ps1`（UTF-8 with BOM，兼容 PS 5.1/7；流程同 `build-release.ps1`，Cargo 改为 vcvars64 包装的 `cargo build --profile fast`，产物源 `src-tauri\target\fast\tft-overlay.exe`，复制到 `dist\release\tft-overlay.exe`）；同步更新本 README（目录结构、构建与运行、命令表、profile 说明、变更记录）与 `AGENTS.md` 第 3 节；未改动 `build-release.ps1`、`app/**`、`src-tauri/src/**`、`docs/**`、`tauri.conf.json`、`vite.config.ts`。实跑验证：首次 fast 全量冷编译（新 profile 独立 target 目录）`Finished fast profile [optimized] target(s) in 5m 52s`（cargo 355.7 秒，脚本先结束了运行中的 `tft-overlay.exe` PID 13224）；第二次增量（无源码改动重编 crate）`Finished fast profile [optimized] target(s) in 1m 13s`（cargo 76.2 秒，端到端 80.1 秒）；产物 `dist\release\tft-overlay.exe` 16,044,032 字节（15.30 MiB），`src-tauri\target\fast\tft-overlay.exe` 原件保留；未启动 GUI。
