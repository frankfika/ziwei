# AGENTS.md

紫微助手 —— 排盘引擎 + 解读数据集检索 + 浏览器端 + **眼镜端 AIUI 智能体**的 monorepo。

> ⚠️ **接手「眼镜端 / Rokid 赛事」这条线 → 先读 [`apps/rokid-agent/AI-HANDOFF.md`](apps/rokid-agent/AI-HANDOFF.md)**
> （任务是什么、怎么参与、当前状态、交互契约、已知坑、待办清单 —— 一份总纲，别的文档都是它的展开）。
> 浏览器端（`apps/web`）的活看 `apps/web/` 与 `docs/`。

## 工作目录（先确认，别凭记忆）

- 本 repo 有**两个工作目录**，共享同一个 `.git`：
  - `/Users/fangchen/Baidu/GitHub/ziwei` → 停在 `main`，**别在这里做 rokid 改动**
  - `/Users/fangchen/Baidu/GitHub/ziwei-rokid-wt` → `feat/rokid-spatial-joy-2026`，**rokid 的活在这里做**
- **git 没有 subbranch**：`feat/rokid-spatial-joy-2026` 与 `main` **平级**（并列的还有 `feat/overseas-monetization`）。
  当前领先 main 181 个 commit、**落后 3 个**，**尚未合并**（`main` 上根本没有 `apps/rokid-agent/`）。
- 开工三件套：`git status --short && git log --oneline -5 && git branch --show-current`
- **只 `git add` 明确列出的路径**，绝不用 `git add -A`；发现别人的在途改动 → **报告，不要覆盖、不要提交**。
  （本 repo 真出过并发写入事故：另一个进程 `git commit -a` + `git checkout main` 把目录移走了。）

## Setup commands

- Install: `pnpm install --frozen-lockfile`（**pnpm workspace**，依赖里有 `workspace:*`，npm 不认）
- ⚠️ **跑验证前先 `pnpm install --frozen-lockfile`** —— worktree 的 `node_modules` **不跟分支更新**，
  切了分支 / 拉了新代码后它可能还是旧的（2026-12-02 实测：worktree 里装的是 11-12 的依赖，
  `apps/web` 报 `Cannot find module 'qrcode'` —— 那**不是代码坏了**，是依赖没装全）。
  **别把「依赖没装全」误判成「代码坏了」。**
- Test: `npm test`（CI 同款；2026-12-02 实测 23 文件 / 306 通过 / 0 失败）
- Typecheck: `npm run typecheck`（2026-12-02 起 9 个包全过）
- 引文降级自测: `npm run citation:selftest`
- 追问模块自测: `npm run ask:selftest`
- 眼镜端手势回归: `node apps/rokid-agent/scripts/simulate-interaction-chain.mjs`（页面级，40/40）
- 合规禁用词门禁: `npm run compliance:check`（TIER1 命中退出码 1）
- 端侧引擎指纹核对: `node apps/rokid-agent/scripts/build-engine.mjs --check`
- 浏览器端开发: `npm run web:dev`
- Node 20（`engines` 下限，CI 也用 20），pnpm 10。

## Project layout

- `apps/rokid-agent/` — **眼镜端 AIUI 智能体**（`pages/index/index.ink` + `lib/*` + `assets/engine.js`），本届赛事的交付物
- `apps/web/` — 浏览器端 + 后端路由 `/api/agent/{chart,reading,ask}`
- `packages/chart-engine/` — 排盘引擎源码；眼镜端跑的是它的**打包产物** `apps/rokid-agent/assets/engine.js`
- `packages/reading-index/` — 解读数据集索引（674,976 盘 × 13 维）
- `packages/ask/` `packages/core/` `packages/citation-guard/` — 追问 / 共享类型 / 引文降级
- `apps/cli/` — 命令行入口
- `tests/` — 全仓测试（`tests/rokid_*.test.ts` 守眼镜端；`tests/golden/` 是 9 份金标准盘）
- `docs/` — 架构 / 数据 / 部署 / 键语义说明
- `data/` — 数据集，**56 GB 不进 git**（被 gitignore），缺数据时相关用例会 skip

## 眼镜端硬边界（改 `apps/rokid-agent/` 前必读）

1. 排盘只走**确定性引擎**，不允许模型代算星曜
2. 解读只从**数据集原文检索**，不允许模型凭空生成
3. **不做人生决策建议**（只讲盘面上客观存在的结构性事实）
4. 检索键 `YYYY-MM-DD-时辰序号-性别` 严格一致（时辰序号 0–11，子=0；23 点按次日排盘）
5. 眼镜端与 Web 端口径一致：运限层「今年」取**公历年**，农历年到正月初一才换
6. **合规禁用词 25 个**（`apps/rokid-agent/PROPOSAL.md` §9.3）—— 界面文案与提审材料一律不得出现

## ink 运行时限制（踩了就是页面坏掉）

- 模板**不支持三元表达式**：不要写 `{{a ? b : c}}`，用 `ink:if` 分两行渲染
- `<text>` **不认 `\n`**：换行必须在数据层变成结构（一段一个文本节点），不要靠 `white-space: pre-wrap`
- 模板里的 **HTML 注释会被当成文字渲染**
- 网络请求只能从 **Page 侧**发起（Agent Worker 没有 `fetch`）；`wx.request` 优先、`fetch` 兜底，别在别处直接用 `fetch`
- 没有 `AbsoluteOrientationSensor` 首帧时（1.5 s 超时）退回加速度计，再不行退镜腿手势
- 镜腿**没有独立按键**，只有 `GlobalHook` 手势契约 —— 见 `apps/rokid-agent/README.md` §5.1 与 `lib/temple-input.js`

## Code style

- TypeScript strict；`apps/rokid-agent/lib/` 是**纯 ESM、零第三方依赖**（AIUI 工程不允许装 npm 包）
- 注释写「**为什么**」，不写「做了什么」
- `assets/engine.js` 是**自动生成产物，勿手改**；改 `packages/chart-engine/` 后重新打包（指纹会变，提审材料要写新指纹）
- 提交信息：conventional commits（`feat(rokid):` / `fix(rokid):` / `docs(rokid):`）

## Testing instructions

- 改眼镜端 ⇒ `npm test` 必须全绿；新行为加测试，放同包 `tests/rokid_*.test.ts`
- `tests/rokid_agent.test.ts` 用 9 份金标准盘逐字段比对**打包产物 vs 源码引擎**（不归一化）—— 改了引擎必须让这个绿
- ⚠️ **模拟器不能当真机证据**：没有 IMU、方向与真机相反、手势时序是写死的常量（商店那次驳回就死在这层）

## PR & commit conventions

- 分支从 `feat/rokid-spatial-joy-2026` 走；**不要直接推 main**
- CI（`.github/workflows/ci.yml`）= pnpm install + typecheck + test + citation:selftest + ask:selftest
- 推完之后要在 AIUI Studio 用 `?import_from_github=` 重新导入；
  **判据是工程树里出现新文件**，不是「已同步」徽标（实测过徽标亮着但工程树少文件）

## 不可逆动作要授权

「**提交审核**」「**提交作品**」「签署合同」「重新打包并保存」「代填账号凭据」——
都要**先拿到 Frank 的明确授权**。不点、不代填。

## Security

- 不提交任何凭据 / `.env`
- 仓库根有**他人的未跟踪文件**（`articles/`、`frankfika*.jpeg`）—— **不要提交**
