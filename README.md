# 满分助手 · 网课自动刷课 + AI 自动答题（学习通 / 超星）

> 本机部署版：不用装 Tampermonkey，双击一个 bat 就打开 Chrome 并注入脚本。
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
- [日常使用](#日常使用)
- [操作手册](#操作手册)
  - [刷课（章节任务点）](#刷课章节任务点)
  - [作业 / 章节测验](#作业--章节测验)
  - [填空题（UEditor）](#填空题ueditor)
  - [考试](#考试)
- [常见问题](#常见问题)
- [目录结构](#目录结构)
- [技术说明](#技术说明)
- [使用约定](#使用约定)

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
├─ 一键启动.bat              # 双击这个（首次运行自动建桌面快捷方式）
├─ create-shortcut.vbs       # 建桌面快捷方式（中文名，纯 ASCII 脚本）
├─ 使用说明.txt              # 纯文本版手册
├─ start.bat                 # 老入口（等价）
├─ launcher.mjs              # 启动器：Chrome + 持久化 profile + 注入
├─ launcher.py               # Python 版启动器（备用）
├─ build_bootstrap.py        # 把 userscript + 本地依赖打成注入包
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

## 使用约定

- 本工具用于**个人学习效率**，AI 生成的答案请自行核对，尤其是主观题与多选题。
- 程序默认**不提交**作业与考试，提交前请确认真实掌握程度。
- 请遵守所在学校的课程与考试规定；由使用方式产生的后果由使用者承担。
- 上游脚本：`满分助手 2.2.4`，本项目为**本机部署封装 + 新版页面适配层**。