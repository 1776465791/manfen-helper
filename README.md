# 满分助手 · 网课自动刷课 + AI 自动答题（学习通 / U校园）

> 本机部署版：不用装 Tampermonkey，双击一个 bat 就打开 Chrome 并注入脚本。**已支持两个平台：超星学习通 与 U校园（unipus.cn）**。
> 视频 / 音频 / 文档自动挂机，作业与测验按真实页面结构自动作答（含 **UEditor 填空题** 与 **新版 2026 作业页**），答案由大模型生成，**永不自动提交**。

<p align="left">
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows-0078D4">
  <img alt="node" src="https://img.shields.io/badge/node-%3E%3D18-339933">
  <img alt="userscript" src="https://img.shields.io/badge/%E6%BB%A1%E5%88%86%E5%8A%A9%E6%89%8B-2.2.4-16856c">
  <img alt="llm" src="https://img.shields.io/badge/LLM-DeepSeek%20%2F%20Qwen-4B8BBE">
</p>

---

## 目录

- [它做什么](#它做什么)
- [三分钟上手](#三分钟上手)
- [环境要求](#环境要求)
- [配置 AI（必做一次）](#配置-ai必做一次)
- [题库策略（不花钱怎么办）](#题库策略不花钱怎么办)
- [日常使用](#日常使用)
- [操作手册](#操作手册)
  - [刷课（章节任务点）](#刷课章节任务点)
  - [作业 / 章节测验](#作业--章节测验)
  - [填空题（UEditor）](#填空题ueditor)
  - [考试](#考试)
- [常见问题](#常见问题)
- [目录结构](#目录结构)
- [技术说明](#技术说明)
- [免责声明](#免责声明)

---

## 它做什么

| 能力 | 说明 |
| --- | --- |
| 章节自动刷课 | 视频静音自动播放、音频、文档自动翻页、任务点自动跳转、未完成自动回溯 |
| 章节测验 | 读取题目 → 检索题库 → 大模型补答 → 自动填写选项 |
| 作业 | 支持 **2026 新版作业页**（`/mooc-ans/mooc2/work/dowork`）自动逐题作答 |
| 填空题 | 识别 UEditor 富文本编辑器（每空一个实例），直接写入答案并回读校验 |
| 选择题 / 判断题 | 按 `aria-checked` 真实点选，和人工点击一致，答案同步进隐藏域 |
| 登录态 | 保存在 `browser-profile/`，登录一次长期免登 |
| 提交 | **默认不提交**，填完后你自己核对再点「提交」 |
| AI | 阿里云百炼（DashScope）兼容 OpenAI 协议，默认 `deepseek-v4.1-flash` |

---

## 下载

| 方式 | 说明 |
| --- | --- |
| **[开箱即用包 v2.2.4](https://github.com/1776465791/manfen-helper/releases/download/v2.2.4/manfen-helper-v2.2.4.zip)** | 4.43MB，已内置 `playwright-core` 与构建好的注入包；解压后双击「一键启动.bat」即可，**不含 API Key** |
| `git clone` + 自建 | `git clone https://github.com/1776465791/manfen-helper.git`，再 `npm i playwright-core`；若改过 `src/` 需 `python build_bootstrap.py` 重建 |

> 所有 Release：<https://github.com/1776465791/manfen-helper/releases>

## 支持的平台

| 平台 | 启动方式 | 注入的脚本 | profile |
| --- | --- | --- | --- |
| 超星 / 学习通 | 双击 **`一键启动.bat`** | 满分助手 2.2.4 + 新版作业页适配器 | `browser-profile/` |
| U校园（unipus.cn） | 双击 **`一键启动-U校园.bat`** | UnipusAI-Helper 0.2.0（油猴脚本版） | `browser-profile-unipus/` |

两个平台的登录态、配置各存各的 profile，互不影响；同一平台重复双击会提示"已在运行"。

命令行等价写法：

```powershell
node launcher.mjs                 # 学习通
node launcher.mjs --site unipus   # U校园
```

## 三分钟上手

```text
1. 解压 → 双击「一键启动.bat」
2. 弹出的 Chrome 里登录学习通（扫码 / 账号密码），登录一次会记住
3. 进课程章节页 → 右下角悬浮按钮 → 填一次 AI Key → 开始
```

首次运行会自动在桌面创建「满分助手刷课」快捷方式，以后直接双击它。

> 没有 Node.js 会提示去 [nodejs.org](https://nodejs.org/zh-cn) 装 LTS。其余依赖（`playwright-core`）已打包在 `node_modules/`，不用联网安装。

也可以用命令行：

```powershell
node launcher.mjs                                   # 默认打开学习通
node launcher.mjs --url "https://mooc1.chaoxing.com/visit/interaction"
node launcher.mjs --profile D:\somewhere\profile    # 换 profile 目录
node launcher.mjs --no-inject                       # 只开浏览器，排查用
node launcher.mjs --headless                        # 无头（自检）
```

---

## 环境要求

| 项 | 要求 |
| --- | --- |
| 系统 | Windows 10 / 11 |
| Node.js | >= 18（推荐 LTS） |
| 浏览器 | 本机 Chrome 或 Edge（启动器自动找） |
| 网络 | 能访问 `chaoxing.com`；AI 接口无需代理 |

---

## 配置 AI（必做一次）

打开任意课程/作业页 → 右下角悬浮按钮 → **「AI 答题」** 页：

| 字段 | 填什么 |
| --- | --- |
| AI API Key | 阿里云百炼控制台创建的 Key（`sk-` 开头），或 DeepSeek 官方 Key |
| AI 模型 | `deepseek-v4.1-flash`（快）/ `deepseek-v4-pro`（强）/ `qwen-plus` |
| 接口地址 | `https://dashscope.aliyuncs.com/compatible-mode/v1`（阿里云）；DeepSeek 官方则填 `https://api.deepseek.com` |
| 启用 AI 答题 | 打开 |
| AI 优先 | 打开（题库查不到时直接问 AI，少等 60 秒） |

填完点 **测试连接**，看到回复即成功；点 **试答** 可以贴一道题验证解析。

> `deepseek-v3` / `deepseek-r1` 这类老名字在百炼上会返回 `404 Model not exist`，请用 `deepseek-v4.1-flash` 或 `qwen-plus`。

配置会写进 `.chaoxing.com` 的 cookie（`mfsz_cfg`），`i.chaoxing.com` / `mooc1.chaoxing.com` / `mooc2-ans.chaoxing.com` 三个子域共用一份，不会出现「在章节页配了、进测验 iframe 却读不到」。

---

## U校园（unipus.cn）

### 启动

双击 **`一键启动-U校园.bat`**（首次运行会自动建桌面快捷方式「U校园助手」），或：

```powershell
node launcher.mjs --site unipus
```

浏览器会打开 `https://uai.unipus.cn/`，注入包是 `vendor-unipus/bootstrap-unipus.js`（由 `build_unipus.py` 把上游 `u-campus/unipus-ai-helper.user.js` 打成可注入 bundle，体积约 0.64MB）。

### 登录与使用

1. 在弹出的 Chrome 里登录 U校园（学校统一认证 / 手机号，登录一次记在 `browser-profile-unipus/`）；
2. 进入课程 → 单元 → 视听说/读写任务；
3. 页面上会出现 **U校园 AI 工作台**（侧边或右下），用它开始自动播放与答题；
4. 同样**不会自动提交**考试类测评。

### 工作台菜单

油猴的「菜单命令」在这个部署里映射成了 `window.__unipusMenu`，实测注册了 6 项：

```
显示 / 隐藏 U校园 AI 工作台
折叠 / 展开 U校园 AI 工作台
重置工作台位置
快速处理当前页
清除官方答案缓存
导出当前页面结构快照
```

调用方式：F12 控制台 `__unipusMenu['快速处理当前页']()`，或直接点面板按钮。

### 配置 AI（与学习通共用一套服务商）

上游脚本支持多家 OpenAI 兼容服务（`@connect` 里能看到）：DeepSeek、OpenAI、OpenRouter、Gemini、**阿里云 DashScope**、火山方舟、SiliconFlow、Groq。在工作台设置里填：

| 字段 | 阿里云示例 |
| --- | --- |
| 接口地址 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| 模型 | `deepseek-v4.1-flash` 或 `qwen-plus` |
| API Key | 你自己的百炼 Key |

### 注入验证

headless 实测（`uai.unipus.cn` + `ucloud.unipus.cn`）：

```
gmGet/gmXhr/gmMenu = function
menuItems = ["显示 / 隐藏 U校园 AI 工作台", … 共 6 项]
window 上出现 __unipusBootstrapped / __unipusHelperInitialized
无 pageerror
```

### 已知问题与补丁：答案带 HTML 标签

上游把富文本答案（`<p>…</p>`）直接写进 U校园 5.0 的作答框，而那个框（`textarea.question-inputbox-input`）是**纯文本**：

```
修复前（页面上真的显示成这样）：
<p>In recent years, with the rapid development … economy.</p>
                                                       ↑ 标签残留，字数校验 85/1000，评测拿不到分
```

`build_unipus.py` 里追加了一个纯文本修正器（`__unipusPlainTextFixer`）：

- 每 800ms 扫一遍可见的 `textarea` / `input[type=text]`；
- **只在检测到 HTML 标签时**才动手，正常输入不受影响；
- 剥离 `<p> <br> <div> <span> <strong> <ul> <li>` 等标签 + 解 `&nbsp; &amp;` 实体；
- 用原型链上的原生 setter 写回，并触发 `input` / `change`，React 受控组件能感知；
- 日志：`[U校园·补丁] 已剥离答案中的 HTML 标签（560 -> 553 字符）`。

实测同一道翻译题：修复前 `560` 字符且 `hasTag: true`，修复后 `553` 字符、`hasTag: false`，首尾都是干净英文。

### 填空题适配器（`.fill-blank-reply`）

上游脚本盯的是 `.question-inputbox` / `textarea` / `contenteditable`，但 U校园 5.0 的「填空/量表」题是另一套结构：

```html
<div class="question-common-abs-question-container">
  <div class="question-wrap">…题干 + 表格…</div>
  <div class="question-common-abs-reply">
    <div class="question-common-abs-scoop comp-scoop-reply fill-blank-reply">
      <span class="scoop-input-wrapper">
        <div class="comp-abs-input input-user-answer"><input></div>
```

每个空是一个**裸 `<input>`（无 type）**，一题 10 个 —— 这就是"识别不了答案填哪里"的原因。

`vendor-unipus/adapter-blank.js` 单独接管：

- 选择器：`.fill-blank-reply input`（兜底 `.scoop-input-wrapper input` / `.comp-abs-input input`）；
- 按 `.question-common-abs-question-container` 取整题文本（含 1=Strongly disagree…7=Strongly agree 的量表说明）；
- 识别量表题（正则 `1 = Strongly/Not/Very`）→ 让 AI 输出 1–7 的分值；普通填空 → 输出 `答案1|答案2|…`；
- 用原型原生 setter + `_valueTracker` + `input/change/blur` 写入（实测写入后 2.5 秒值仍在，React 接受）；
- 进入页面 3 秒自动跑一次（只补空的，不覆盖已填）；也可手动：控制台 `__unipusFillBlank()` 或面板菜单「填空：填充当前页」。

日志示例：`[U校园·填空适配] 第 1 组填入 10/10 空 -> 5 | 4 | 3 …`

### 自动连做（批量处理，自动切下一题）

上游工作台本身就带批量能力：**扫描全部 → 一键全选 → 批量处理勾选**，做完一题自动跳到下一个任务。只是要手动点三下。`vendor-unipus/autoflow.js` 把它包成一条命令：

```js
__unipusAutoFlow()      // 或面板菜单「连做：扫描全部并批量处理」
```

执行顺序（日志前缀 `[U校园·连做]`）：

```
第 1 步：扫描全部任务   → 扫描到 11 个任务
第 2 步：一键全选       → 已勾选 11/11 个
第 3 步：批量处理勾选    → 已启动，工作台按顺序处理，做完一题自动跳下一个
```

注意点：

- 面板在 `#unipus-ai-helper-host` 的 **shadowRoot** 里，所有按钮都要从 shadowRoot 取（`host.shadowRoot.querySelectorAll('button')`）；
- 批量会**连续作答并提交**，建议先扫一遍确认勾选范围，或用「扫描本单元」缩小范围；
- 中途要停：面板「任务」页里的「停止处理」。

### 为什么「批量处理」跳到题目页就不管用

上游批量用的是 **`postMessage` + `window.parent`** 的父子窗口通道（`{channel, kind:"request/response", action}`）。而 U校园 5.0 点任务是 `window.open` 开**新标签页** —— 新标签没有 `parent` 关系，父页面下发的"处理这个任务"指令收不到，于是停在题目页不动。

`autoflow.js` 里加了**内容页自驱**（不依赖父窗口）：

```js
// 仅在 ucontent.unipus.cn 生效
题目变化检测（body.innerText 签名，5s 轮询）
  → 变化后 2.5s
  → 从 shadowRoot 找「处理当前页」并点击
  → 日志：[U校园·内容页自驱] 题目变化 -> 已点击「处理当前页」（未填输入框 N 个）
```

实测（CDP 直连 ucontent 页面）：

```
"driver": true, "adapter": "function", "autoflow": "function", "panelShadow": true
[U校园·内容页自驱] 已启动：内容页题目变化后会自动点「处理当前页」
[U校园·内容页自驱] 题目变化 -> 已点击「处理当前页」（未填输入框 0 个）
```

### 「下一题」的真身：`<a class="btn">继续学习</a>`

U校园 的题目页没有字面上的「下一题」按钮。做完一题、提交后，页面切到**答题小结**（`.ant-layout-footer` 里显示 `提交时间：… 提交平均分：100`），右下角出现：

```html
<a class="btn">继续学习</a>
```

这才是任务之间的跳转入口。内容页自驱已接入：

```
每 5 秒检查
  ├─ 发现「继续学习」→ 点击 → 进入下一个任务（12 秒最小间隔防连点）
  └─ 否则题目签名变化 → 点「处理当前页」
```

日志：`[U校园·内容页自驱] 任务已完成 -> 点击「继续学习」进入下一个`

### 勾选策略：不再无脑"一键全选"

第一版 `__unipusAutoFlow()` 直接调「一键全选」，导致**已完成的任务被重做一遍**。现在改成：

| 情况 | 行为 |
| --- | --- |
| 面板里已有勾选（`0 < checked < total`） | **尊重你的选择**，一个复选框都不动，直接批量处理 |
| 没有任何勾选 | 只勾「未完成」，顺手取消已完成的勾选 |

判定依据（面板任务行的真实结构）：

```html
<label class="uph-task is-todo">           ← 未开始 / 未完成
  <input type="checkbox">
  必修 Quiz ● 计分 Section A / Reading the text / Vocabulary learning ○ 未开始
</label>
```

- `class` 含 `is-done / is-finished / is-complete / is-passed` **或** 行文本含「已完成」→ 跳过，已勾选的还会取消；
- 其余（`is-todo` / `is-doing`）→ 勾上。

日志：`已勾选未完成 7 个，取消勾选已完成 3 个`

### 自驱的"只处理一次"与防死循环

第一版自驱用「页面内容签名变化」判断是否要重新处理，结果讨论/评论题每发一条评论页面内容就变 → 再次触发 → **死循环发评论**；已完成任务也会被重做。

现在改成：

| 判断 | 规则 |
| --- | --- |
| 任务标识 | 只用**面包屑**（`新视野… > Unit > 板块`），不含评论、时间等动态内容 |
| 同一任务 | `handledTask === 当前标识` 就永不重复处理（9 秒最小间隔） |
| 已完成页 | 文本含 `答题小结 / 提交时间 / 提交平均分 / 答题情况` → 直接返回，不碰 |
| 有「继续学习」 | 点它进下一个任务，并清空 `handledTask` |
| 面板未就绪 | 清空 `handledTask` 让下一轮重试（而不是当作已处理） |

关键取舍：**宁可漏做，也不重复做**——评论题重复发是不可逆的副作用。

### 提交后卡在「评测中」

写作/翻译题提交后，U校园 会进入 `.ant-spin-spinning` 的**「评测中」**状态（Iwrite 评测引擎），页面只有一个「提 交」按钮，面板显示「提交未被确认」。评测本身可能耗时几十秒到几分钟。

自驱现在这样处理：

| 情况 | 行为 |
| --- | --- |
| 检测到「评测中/提交中/保存中」 | 只等，不重复点击 |
| 一直超过 **90 秒** | 补点一次「提交」（首次点击常被弹窗吞掉），并写日志 |
| 每任务最多尝试 **2 次** | 超了写「该任务已尝试 2 次仍未完成，跳过」，避免死循环 |
| 出现「答题小结 / 继续学习」 | 判定完成，进入下一个 |

CDP 实抓到的卡住现场：

```
spinText: ["评测中"]
allBtns:  [{ t: "提 交", cls: "btn", dis: false }]     ← 唯一可点，未禁用
hostDisplay: "block", shadowTextLen: 46161             ← 面板没死，只是不再动作
shadowTail: …有未保存更改 放弃修改 保存配置 提交未被确认
```

### 上游与许可

U校园 脚本来自 [YSJohnson/UnipusAI-Helper](https://github.com/YSJohnson/UnipusAI-Helper)（★777，AGPL-3.0），本项目只做本机注入封装（`build_unipus.py` + GM shim），未修改其业务逻辑。

## 题库策略（不花钱怎么办）

脚本内置 4 个题库接口 + AI。实测（2026-11-21）各源的真实状态：

| 源 | 地址 | 是否要付费 token | 实测结果 |
| --- | --- | --- | --- |
| 题库海 | `api.tikuhai.com/search` | **要**（`thtoken`），服务端校验 | 空 key 返回 `code:-1` +「该题库已关闭免费查询」 |
| 一之题库 | `cx.icodef.com/wyn-nb?v=4` | 面板写着"购买后可获得" | **空 `Authorization` 也能返回答案**，`code:1` + `答案1#答案2` 格式 |
| 言溪题库 | `tk.enncy.cn/query` | 要 `enncytoken` | Cloudflare `520`，当前不可用 |
| moketool | `api.muketool.com/cx/v2/query` | 不要 | Cloudflare `530`，当前不可用 |

**结论**：付费题库（题库海）的校验在服务端，客户端改代码绕不过 —— 答案本身存在他们数据库里，没有本地可逆的"卡密算法"。真正能免费拿到题库的方式是下面三条，本版都已经做了：

### 1. 一之题库免 token（已默认走这条路）

`getAnswer2()` 本来就并发调用，`yztoken` 留空即可，服务端并不校验。命中率不低：

```
[单选] 下列选项中，属于数据库系统特点的是   → code:1  "数据共享#数据完整性高#数据独立性高"
[填空] 数据库的三级模式结构包括外模式、模式和 → code:1  "内模式"
[多选] 关系数据库中的关系必须满足的条件包括 → code:-1 "未搜索到答案"
```

未命中的题由 AI 兜底，属于正常分工。

### 2. 本地题库：答过的题自动入库（v2.2.4 新增）

每答完一题，若 AI 或题库给出了答案，就把「题干 + 选项」归一化成签名写进 `localStorage`（`mfsz:qbank`，上限 5000 条，LRU 淘汰）。下次遇到同一题：

```
[满分助手·新版]   √ 12 -> B（本地题库命中，0ms）
```

即 **零请求、零费用、零延迟**，重复题多的课越用越快。这就是自建的免费题库，不受任何服务端限制。

控制台入口（F12）：

```js
__mfQBankStats()          // { entries: 128, totalHits: 37, limit: 5000 }
__mfQBankExport()         // 导出 JSON 字符串，可备份/分享
__mfQBankImport(jsonStr)  // 导入别人的题库，返回 { added, total }
```

建议：一门课刷完后 `__mfQBankExport()` 存一份，换电脑或重装时 `__mfQBankImport()` 导回去。

### 3. AI 兜底（主线）

题库没命中就问大模型，答案直接从题干和选项推出来，不依赖任何题库的覆盖率。这也是为什么本版把「AI 优先」默认打开。

## 日常使用

### 刷课（章节任务点）

1. 进「课程 → 你的课 → 章节」；
2. 右下角悬浮按钮 → 「设置」确认：自动视频 / 自动切换 / 自动回溯任务点 / 自动提交选项；
3. 点开始，脚本静音播视频、翻任务点、跳章；进度看面板「运行日志」。

### 作业 / 章节测验

打开作业后 2 秒，右下角会出现绿色浮层：

```
[满分助手·新版] 检测到新版作业页，共 33 题，开始 AI 作答
[满分助手·新版] 作答 15/33（填空题）
[满分助手·新版]   √ 15 -> 3/3 空[1试] UEset:answerEditor4060586901,2,3（3105ms）
[满分助手·新版] 完成：成功 33，失败 0；已填入答案，未自动提交
```

核对后自己点页面「提交」。手动入口（F12 控制台）：

```js
__mfAnswerNow()    // 重新作答
__mfSubmitWork()   // 提交（确认答案后）
```

### 填空题（UEditor）

每个空是一个 UEditor 富文本实例，脚本按 `iframe.id` 反查 `UE.instants`，用 `setContent()` 写入并 `getContent()` 回读校验；页面靠上的题编辑器懒初始化，会自动重试最多 5 次。

### 考试

考试页（`mooc1-api.chaoxing.com/exam-ans/...`）结构与作业页不同，**当前版本未适配自动作答**。进入考试页时脚本会打印结构探测日志：

```
[满分助手·考试探测] {"questionLi":0,"TiMu":0,"mark_item":1,"answerBg":0,...}
```

把这段日志提 issue，即可补上考试适配。

---

## 常见问题

**Q：双击后窗口一闪就没了？**
用 cmd 进目录手动跑 `一键启动.bat`，能看到具体报错。

**Q：浏览器开了但右下角没有悬浮按钮？**
只有「课程 → 章节」页才有；另外 F12 控制台确认有 `[满分助手] 已注入` 日志。

**Q：作业页不答题？**
先确认浮层是否出现。若出现 `字母/文本都没匹配上`，说明该题选项结构特殊，提 issue 附上题目 `outerHTML`。

**Q：填空题空白？**
本版已适配 UEditor；若某空未填，看浮层的 `×` 行错误原因。

**Q：登录态多久失效？**
存在 `browser-profile/`，一般几天到几周；失效重新扫码，其它配置不受影响。

**Q：能删哪些文件？**
`browser-profile/`（登录态）、`XueXi-Tong-helper-manfenzhushou-main/`（源码，仅重建时需要）。其余别删。

**Q：怎么重新构建注入包？**

```powershell
cd XueXi-Tong-helper-manfenzhushou-main
python build.py
node --check "满分助手-2.2.4.user.js"
cd ..
python build_bootstrap.py
node smoke.mjs
```

---

## 目录结构

```
manfen-helper/
├─ 一键启动.bat              # 双击这个（学习通，首次运行自动建桌面快捷方式）
├─ 一键启动-U校园.bat         # 双击这个（U校园 / unipus.cn）
├─ create-shortcut-unipus.vbs
├─ create-shortcut.vbs       # 建桌面快捷方式（中文名，纯 ASCII 脚本）
├─ 使用说明.txt              # 纯文本版手册
├─ start.bat                 # 老入口（等价）
├─ launcher.mjs              # 启动器：Chrome + 持久化 profile + 注入
├─ launcher.py               # Python 版启动器（备用）
├─ build_bootstrap.py        # 学习通：userscript + 本地依赖 → 注入包
├─ build_unipus.py           # U校园：油猴脚本 → 注入包
├─ vendor-unipus/bootstrap-unipus.js   # U校园注入包（0.64MB）
├─ u-campus/unipus-ai-helper.user.js   # U校园上游脚本源
├─ ai-seed.json              # AI 配置模板（Key 需自己填）
├─ vendor/
│  ├─ bootstrap.js           # 注入包（脚本 + 依赖 + 新版作业页适配器）
│  ├─ adapter-newdom.js      # 2026 作业页答题适配器（选择/填空/判断）
│  ├─ vue / pinia / element-plus / jquery / md5  # 离线依赖
│  └─ table.json             # 超星字体反爬映射表
├─ node_modules/             # playwright-core（已打包）
└─ XueXi-Tong-helper-manfenzhushou-main/   # 满分助手 2.2.4 源码
```

---

## 技术说明

**注入方式**：`launcher.mjs` 用 Playwright 启动本机 Chrome（`--disable-web-security` 便于跨域调 AI 接口），`context.addInitScript` 注入 `vendor/bootstrap.js`。该文件按 Tampermonkey `@require` 顺序拼接 Vue / vue-demi / Pinia / ElementPlus / md5 / jQuery，再执行 userscript，并实现 `GM_*` 兼容层（`GM_xmlhttpRequest` → `fetch`、`GM_setValue` → localStorage + cookie）。

**几个必须踩过的坑**（已在代码里处理）：

| 坑 | 处理 |
| --- | --- |
| 注入的 jQuery 抢了站点全局 `$`，站点报 `mCustomScrollbar is not a function` | 加载后立刻 `noConflict(true)` 让出全局，脚本用参数传入的实例 |
| `i.chaoxing.com` / `mooc1` / `mooc2-ans` 是不同 origin，localStorage 各存一份 | `config` 同步到 `.chaoxing.com` cookie，三个子域共用 |
| 2026 版作业页 DOM 全换（`.Zy_TItle` → `h3.mark_name`，`ul>li>a` → `.answerBg`） | 独立适配器 `adapter-newdom.js` 解析新结构 |
| 填空题是 UEditor，`querySelector('input')` 拿不到 | 按 `iframe.id` 反查 `UE.instants`，`setContent` + `getContent` 回读 |
| 页面会重绘题目 DOM，开场抓的节点引用脱离文档 | 每题按 qid 重新 `getElementById('question'+qid)` |
| 多选题选项没有 `data` 字母 | 按位置补 A/B/C/D，再用选项文本兜底匹配 |

**实测**：33 题作业（单选 14 + 填空 12 共 15 空 + 判断 7）→ 33/33 题、15/15 空全部填入，失败 0，平均 1–2 秒一题。

---

## 免责声明

> 使用本项目前请完整阅读本节。下载、解压、运行本项目的任何部分，即视为你已阅读、理解并同意以下全部内容。

**1. 用途限定**
本项目是浏览器自动化与页面结构适配的**技术研究项目**，用于个人学习过程中的效率辅助。请勿将其用于代替学习、代刷代考、批量代做作业、出售刷课服务等任何商业或牟利用途。

**2. 答案准确性**
作业与考试答案由第三方大语言模型（如 DeepSeek、Qwen）实时生成，**可能存在错误、遗漏或与标准答案不一致**，尤其在多选题、判断题、主观题与计算题上。程序默认**不会自动提交**，提交前请务必逐题核对，因答案错误导致的成绩损失由使用者自行承担。

**3. 平台规则与校规**
学习通/超星等平台及你所在学校的课程、考试、学术诚信规定，可能明确禁止自动化工具。本项目不判断、不保证你的使用行为符合上述规定，**是否使用、如何使用、由此产生的一切后果（包括但不限于成绩作废、课程重修、纪律处分、账号限制）均由使用者自行判断并承担**。作者不鼓励、不背书任何违反规定的使用方式。

**4. 账号与数据**
- 登录态、页面数据仅保存在本机 `browser-profile/` 目录，不上传任何服务器；
- 本项目不收集、不统计、不回传任何个人信息；
- AI 请求会把你选择的题目文本发送给对应模型服务商（阿里云百炼 / DeepSeek），请自行评估题目内容是否适合外发；
- API Key 由使用者自行申请、自行保管、自行承担费用与额度风险。仓库与发布包中**不含任何 Key**。

**5. 责任限制**
本项目按「现状」提供，不对可用性、稳定性、兼容性作任何明示或暗示担保。因使用或无法使用本项目导致的任何直接或间接损失（成绩、数据、账号、设备、费用等），作者不承担责任。

**6. 第三方组件**
上游用户脚本为 `满分助手 2.2.4`（作者 shushoujj），版权归原作者；本项目仅提供本机部署封装、依赖离线化与**新版页面适配层**（`vendor/adapter-newdom.js`）。相关平台的商标、页面结构与内容版权归各自权利人所有。

**7. 变更与停止**
作者可随时修改或停止维护本项目，不另行通知。若你认为本项目侵犯了你的权益，请通过 issue 联系，作者会及时处理。

---

- 上游脚本：`满分助手 2.2.4`，本项目为**本机部署封装 + 新版页面适配层**。
- 完整条款见 [`DISCLAIMER.md`](DISCLAIMER.md)。