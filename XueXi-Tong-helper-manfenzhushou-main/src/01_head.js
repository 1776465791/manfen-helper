// ==UserScript==
// @name         💯【超星学习通满分助手】支持任务点自动跳转|章节测验、作业、考试全网检索答案，简答题支持chatgpt对接|音频、视频全自动静音播放|可视化参数配置
// @namespace    askAuto
// @version      2.2.1
// @author       shushoujiu
// @description  💯超星学习通满分助手（DeepSeek AI 增强版）：题库检索 + AI 自动答题，内置 API Key 调试面板；挂机自动完成视频/音频/文档/测验/作业/考试。
// @icon         https://vitejs.dev/logo.svg
// @match        *://*.chaoxing.com/*
// @match        *://*.edu.cn/*
// @match        *://*.nbdlib.cn/*
// @match        *://*.hnsyu.net/*
// @match        *://*.gdhkmooc.com/*
// @require      https://cdn.jsdelivr.net/npm/vue@3.3.4/dist/vue.global.prod.js
// @require      https://cdn.jsdelivr.net/npm/vue-demi@0.14.0/lib/index.iife.js
// @require      data:application/javascript,window.Vue%3DVue%3B
// @require      https://cdn.jsdelivr.net/npm/pinia@2.1.6/dist/pinia.iife.prod.js
// @require      https://cdn.jsdelivr.net/npm/element-plus@2.3.12/dist/index.full.min.js
// @require      https://cdn.jsdelivr.net/npm/blueimp-md5@2.19.0/js/md5.min.js
// @require      https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js
// @resource     element-plus  https://cdn.jsdelivr.net/npm/element-plus@2.3.12/dist/index.css
// @resource     ttf           https://www.forestpolice.org/ttf/2.0/table.json
// @connect      cx.icodef.com
// @connect      tk.enncy.cn
// @connect      api.muketool.com
// @connect      api.tikuhai.com
// @connect      api.deepseek.com
// @connect      *
// @grant        GM_addStyle
// @grant        GM_getResourceText
// @grant        GM_getValue
// @grant        GM_info
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @run-at       document-end
// @antifeature  ads      脚本可能包含第三方接口广告
// @antifeature  payment  脚本存在第三方答题接口付费功能
// ==/UserScript==

(async function(vue, pinia, element_plus, jquery, blueimp_md5) {
	"use strict";
	var __create = Object.create;
	var __defProp$1 = Object.defineProperty;
	var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
	var __getOwnPropNames = Object.getOwnPropertyNames;
	var __getProtoOf = Object.getPrototypeOf;
	var __hasOwnProp = Object.prototype.hasOwnProperty;
	var __copyProps = (to, from, except, desc) => {
		if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
			key = keys[i];
			if (!__hasOwnProp.call(to, key) && key !== except) __defProp$1(to, key, {
				get: ((k) => from[k]).bind(null, key),
				enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
			});
		}
		return to;
	};
	var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp$1(target, "default", {
		value: mod,
		enumerable: true
	}) : target, mod));
	var __publicField = (obj, key, value) => {
		key = typeof key !== "symbol" ? key + "" : key;
		if (key in obj) Object.defineProperty(obj, key, {
			enumerable: true,
			configurable: true,
			writable: true,
			value
		});
		else obj[key] = value;
	};
	pinia = __toESM(pinia);
	element_plus = __toESM(element_plus);
	jquery = __toESM(jquery);
	blueimp_md5 = __toESM(blueimp_md5);
	var _GM_addStyle = (() => typeof GM_addStyle != "undefined" ? GM_addStyle : void 0)();
	var _GM_getResourceText = (() => typeof GM_getResourceText != "undefined" ? GM_getResourceText : void 0)();
	var _GM_getValue = (() => typeof GM_getValue != "undefined" ? GM_getValue : void 0)();
	var _GM_info = (() => typeof GM_info != "undefined" ? GM_info : void 0)();
	var _GM_setValue = (() => typeof GM_setValue != "undefined" ? GM_setValue : void 0)();
	var _GM_xmlhttpRequest = (() => typeof GM_xmlhttpRequest != "undefined" ? GM_xmlhttpRequest : void 0)();
	var _unsafeWindow = (() => typeof unsafeWindow != "undefined" ? unsafeWindow : void 0)();
	try {
		window.addEventListener("error", (event) => console.error("[满分助手] 运行错误", event.error || event.message));
		window.addEventListener("unhandledrejection", (event) => console.error("[满分助手] 未处理的 Promise 错误", event.reason));
	} catch {}
	var cssLoader = (name) => _GM_addStyle(_GM_getResourceText(name));
	cssLoader("element-plus");
	var DEFAULT_AI_BASE = "https://api.deepseek.com";
	var DEFAULT_AI_MODEL = "deepseek-chat";
	var getConfig = () => {
		var _a;
		var saved = _GM_getValue("config");
		return Object.assign({}, defaultConfig$1, saved && typeof saved === "object" ? saved : {});
	};
	var defaultConfig$1 = {
		debugger: false,
		autoAnswer: true,
		autoVideo: true,
		autoJump: true,
		autoSubmit: true,
		thtoken: "",
		yztoken: "",
		gptKey: "",
		gptModel: "gpt-3.5-turbo",
		gpt: false,
		gptType: [
			"0",
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7"
		],
		interval: 3,
		answerInterval: 3,
		minAccuracy: .8,
		autoExam: true,
		hideExam: false,
		notice: "本脚本仅供学习交流使用，严禁用于商业用途，否则后果自负！",
		aiEnable: false,
		aiKey: "",
		aiModel: DEFAULT_AI_MODEL,
		aiBaseUrl: DEFAULT_AI_BASE,
		aiFirst: false,
		aiTimeout: 60
	};
	var userConfig = [
		{
			name: "base",
			label: "基础配置",
			config: [
				{
					name: "interval",
					label: "通用间隔(秒)",
					type: "number",
					value: defaultConfig$1.interval,
					desc: "通用间隔，用于脚本运行切换"
				},
				{
					name: "answerInterval",
					label: "答题间隔(秒)",
					type: "number",
					value: defaultConfig$1.answerInterval,
					desc: "控制答题速度"
				},
				{
					name: "thtoken",
					label: "题库海秘钥",
					type: "input",
					value: defaultConfig$1.thtoken,
					desc: "非必填，购买后可获得，填写完请保存再刷新页面"
				},
				{
					name: "yztoken",
					label: "一之题库秘钥",
					type: "input",
					value: defaultConfig$1.yztoken,
					desc: "非必填，购买后可获得，填写完请保存再刷新页面"
				}
			]
		},
		{
			name: "ai",
			label: "AI 答题",
			config: [
				{
					name: "aiEnable",
					label: "启用 AI 答题",
					type: "switch",
					value: defaultConfig$1.aiEnable,
					desc: "题库查不到答案时，自动调用 DeepSeek 补答"
				},
				{
					name: "aiKey",
					label: "DeepSeek API Key",
					type: "input",
					secret: true,
					placeholder: "sk-********************************",
					value: defaultConfig$1.aiKey,
					desc: "在 platform.deepseek.com 创建，仅保存在本机"
				},
				{
					name: "aiModel",
					label: "模型名称",
					type: "input",
					placeholder: "deepseek-chat",
					value: defaultConfig$1.aiModel,
					desc: "deepseek-chat 更快；deepseek-reasoner 推理更强但更慢"
				},
				{
					name: "aiBaseUrl",
					label: "接口地址",
					type: "input",
					placeholder: "https://api.deepseek.com",
					value: defaultConfig$1.aiBaseUrl,
					desc: "兼容 OpenAI 格式的中转地址，填到域名或 /v1 均可"
				},
				{
					name: "aiFirst",
					label: "AI 优先",
					type: "switch",
					value: defaultConfig$1.aiFirst,
					desc: "先问 AI，再查题库；适合简答题较多的课程"
				}
			]
		},
		{
			name: "chapter",
			label: "章节配置",
			config: [
				{
					name: "autoAnswer",
					label: "自动答题",
					type: "switch",
					value: defaultConfig$1.autoAnswer,
					desc: "开启后，会自动答题"
				},
				{
					name: "autoVideo",
					label: "自动视频",
					type: "switch",
					value: defaultConfig$1.autoVideo,
					desc: "开启后，会自动观看视频"
				},
				{
					name: "autoJump",
					label: "自动切换",
					type: "switch",
					value: defaultConfig$1.autoVideo,
					desc: "开启后，会自动切换章节"
				},
				{
					name: "autoSubmit",
					label: "自动提交",
					type: "switch",
					value: defaultConfig$1.autoSubmit,
					desc: "开启后，会自动提交答案"
				},
				{
					name: "minAccuracy",
					label: "最低正确率",
					type: "input",
					value: defaultConfig$1.minAccuracy,
					desc: "不满足最低正确率则不会自动提交答案"
				}
			]
		},
		{
			name: "exam",
			label: "作业/考试配置",
			config: [{
				name: "autoExam",
				label: "考试自动切换",
				type: "switch",
				value: defaultConfig$1.autoExam,
				desc: "开启后，会考试会自动切换"
			}]
		}
	];
	var useformStore = pinia.defineStore({
		id: "formstore",
		state: () => ({
			forminput: getConfig(),
			dialogV: false,
			activeName: "base"
		}),
		actions: { saveConfig(forminput) {
			_GM_setValue("config", forminput);
		} }
	});
	var log = (data, type = "info") => {
		var _a;
		const style = `color: ${{
			info: "orange",
			success: "green",
			error: "red"
		}[type]}; font-weight: bold;`;
		if (Array.isArray(data) || "object" == typeof data ? console.log(`%c${JSON.stringify(data, null, 2)}`, style) : console.log(`%c${data}`, style), defaultConfig$1.debugger) {
			const caller = (((_a = new Error().stack) == null ? void 0 : _a.split("\n")) || [])[2].trim();
			console.log(`${caller}`);
		}
	};
	var sleep = (time) => new Promise((resolve) => {
		setTimeout(() => {
			resolve();
		}, 1e3 * time);
	});
	var waitIframeLoaded = (iframe, timeout = 15e3) => new Promise((resolve) => {
		if (!iframe) return resolve(false);
		let settled = false;
		const finish = (ok) => {
			if (settled) return;
			settled = true;
			clearInterval(timer);
			clearTimeout(guard);
			iframe.removeEventListener("load", onLoad);
			resolve(ok);
		};
		const onLoad = () => finish(true);
		const check = () => {
			if (settled) return;
			try {
				const doc = iframe.contentDocument;
				if (!doc) return finish(true);
				if (doc.readyState === "complete") finish(true);
			} catch {
				finish(true);
			}
		};
		const timer = setInterval(check, 200);
		const guard = setTimeout(() => finish(false), timeout);
		iframe.addEventListener("load", onLoad);
		check();
	});
	var waitElementLoaded = (iframeWindow, selector, timeout = 15e3) => new Promise((resolve) => {
		const started = Date.now();
		const timer = setInterval(() => {
			let found = false;
			try {
				found = !!iframeWindow.document.querySelector(selector);
			} catch {
				found = false;
			}
			if (found) {
				clearInterval(timer);
				resolve(true);
			} else if (timeout && Date.now() - started >= timeout) {
				clearInterval(timer);
				resolve(false);
			}
		}, 100);
	});
	var AI_TYPE_NAMES = {
		0: "单选题",
		1: "多选题",
		2: "填空题",
		3: "判断题",
		4: "简答题",
		5: "名词解释",
		6: "论述题",
		7: "计算题",
		9: "填空题"
	};
	var aiChatUrl = (config) => {
		const base = String(config && config.aiBaseUrl || DEFAULT_AI_BASE).trim().replace(/\/+$/, "");
		if (!base) return `${DEFAULT_AI_BASE}/chat/completions`;
		return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
	};
	var aiFriendlyError = (status, body, raw) => {
		var _a, _b, _c;
		let detail = "";
		try {
			const data = typeof body === "string" ? JSON.parse(body) : body;
			detail = ((_a = data == null ? void 0 : data.error) == null ? void 0 : _a.message) || ((_b = data == null ? void 0 : data.message) == null ? void 0 : _b) || "";
		} catch (e) {
			detail = "";
		}
		if (!detail && raw) detail = String(raw).slice(0, 160);
		const map = {
			400: "请求格式错误",
			401: "API Key 无效或已过期（401）",
			402: "账户余额不足（402）",
			403: "无访问权限（403），请检查 Key 或模型",
			404: "接口地址或模型不存在（404），请检查接口地址与模型名称",
			422: "请求参数不合法（422）",
			429: "请求过于频繁或额度用尽（429）",
			500: "DeepSeek 服务器错误（500）",
			502: "DeepSeek 网关错误（502）",
			503: "DeepSeek 服务繁忙（503）"
		};
		return `${map[status] || `请求失败（${status || "网络错误"}）`}${detail ? `：${detail}` : ""}`;
	};
	var aiRequest = (config, messages, options = {}) => new Promise((resolve) => {
		const started = Date.now();
		const finish = (payload) => resolve(Object.assign({
			ok: false,
			latency: Date.now() - started,
			reply: "",
			model: (config == null ? void 0 : config.aiModel) || DEFAULT_AI_MODEL,
			usage: null,
			error: ""
		}, payload));
		if (!config || !String(config.aiKey || "").trim()) {
			finish({ error: "还没有填写 DeepSeek API Key，请先在「AI 答题」里填写并自动保存" });
			return;
		}
		if (typeof _GM_xmlhttpRequest !== "function") {
			finish({ error: "当前脚本管理器不支持 GM_xmlhttpRequest，无法请求 AI 接口" });
			return;
		}
		var timeout = Math.max(5, Number(config.aiTimeout) || 60) * 1e3;
		const model = String(config.aiModel || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
		const payload = {
			model,
			messages,
			stream: false,
			max_tokens: options.maxTokens || 2048
		};
		if (!/reasoner/i.test(model)) payload.temperature = options.temperature == null ? 0.2 : options.temperature;
		_GM_xmlhttpRequest({
			method: "POST",
			url: aiChatUrl(config),
			data: JSON.stringify(payload),
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${String(config.aiKey).trim()}`
			},
			timeout,
			onload: (res) => {
				if (res.status >= 200 && res.status < 300) {
					try {
						const data = JSON.parse(res.responseText);
						const message = data.choices && data.choices[0] && data.choices[0].message || {};
						const reply = String(message.content || "").trim();
						if (!reply) {
							finish({
								status: res.status,
								error: "接口返回成功，但内容为空（可能触发了内容过滤）",
								usage: data.usage || null
							});
							return;
						}
						finish({
							ok: true,
							status: res.status,
							reply,
							model: data.model || (config == null ? void 0 : config.aiModel) || DEFAULT_AI_MODEL,
							usage: data.usage || null
						});
					} catch (e) {
						finish({
							status: res.status,
							error: `返回内容不是合法 JSON：${String(res.responseText || "").slice(0, 160)}`
						});
					}
					return;
				}
				finish({
					status: res.status,
					error: aiFriendlyError(res.status, res.responseText, res.responseText)
				});
			},
			ontimeout: () => finish({ error: `请求超时（${Math.round(timeout / 1e3)} 秒），请检查网络或接口地址` }),
			onerror: (err) => finish({ error: `网络请求失败：${(err == null ? void 0 : err.error) || (err == null ? void 0 : err.message) || "请检查网络或接口地址"}` })
		});
	});
	var aiBuildPrompt = (question, type, options) => {
		const typeName = AI_TYPE_NAMES[type] || AI_TYPE_NAMES[String(type)] || "题目";
		const optionList = Array.isArray(options) ? options.filter((item) => String(item || "").trim()) : [];
		const optionText = optionList.map((item, index) => `${String.fromCharCode(65 + index)}. ${item}`).join("\n");
		const head = "你是一名严谨的高校课程助教，负责给出可以直接填入答题系统的参考答案。只输出答案本身，不要解释、不要 Markdown、不要引号、不要重复题目。";
		switch (String(type)) {
			case "0":
				return { system: head, user: `${typeName}：请从选项中选出唯一正确的一项，只输出一个大写字母（A/B/C/D…）。\n\n题目：${question}\n${optionText ? `选项：\n${optionText}` : ""}` };
			case "1":
				return { system: head, user: `${typeName}：请选出所有正确选项，只输出选项字母并按字母顺序连写（例如 ABD）。\n\n题目：${question}\n${optionText ? `选项：\n${optionText}` : ""}` };
			case "3":
				return { system: head, user: `${typeName}：只输出「正确」或「错误」两个词之一。\n\n题目：${question}` };
			case "2":
			case "9":
				return { system: head, user: `${typeName}：按顺序给出每个空的答案，用竖线 | 分隔；如果只有一个空就只给一段内容。不要写「第1空」。\n\n题目：${question}` };
			default:
				return { system: head, user: `${typeName}：给出简洁、准确、可直接提交的答案；分点作答时用 1. 2. 3. 起行，不要超过 400 字。\n\n题目：${question}` };
		}
	};
	var aiParseAnswer = (reply, type, options) => {
		const content = String(reply || "").replace(/\r/g, "").trim();
		const optionList = Array.isArray(options) ? options : [];
		const toOptionText = (letterIndex) => optionList[letterIndex] != null ? optionList[letterIndex] : String.fromCharCode(65 + letterIndex);
		const normalizeLetter = (raw) => {
			let text = String(raw || "");
			const labelled = text.match(/^(?:答案|正确答案|选项)\s*(?:是|为)?\s*[:：]?\s*(.+)$/) || text.match(/^(?:answers?|options?|correct\s*answer)\s*[:：]\s*(.+)$/i);
			if (labelled) text = labelled[1];
			const leading = text.match(/^\s*["'“”‘’]?\s*([A-Ha-h](?:\s*[、,，.。\/和\s]?\s*[A-Ha-h])*)/);
			const picked = leading ? leading[1] : text;
			return picked.replace(/[^A-Ha-h]/g, "").toUpperCase();
		};
		switch (String(type)) {
			case "0": {
				const plain = normalizeLetter(content).slice(0, 1);
				const fallback = normalizeLetter((content.match(/[A-H]/) || [])[0] || "").slice(0, 1);
				const letter = plain || fallback;
				if (!letter) return { answer: [], error: `AI 没有返回可识别的选项字母：${content.slice(0, 80)}` };
				const index = letter.charCodeAt(0) - 65;
				if (optionList.length && index >= optionList.length) return { answer: [], error: `AI 返回的选项 ${letter} 超出题目选项范围` };
				return { answer: [toOptionText(index)], error: "" };
			}
			case "1": {
				const letters = Array.from(new Set(normalizeLetter(content).split(""))).sort();
				const picked = letters.filter((letter) => {
					const index = letter.charCodeAt(0) - 65;
					return !optionList.length || index < optionList.length;
				});
				if (!picked.length) return { answer: [], error: `AI 没有返回可识别的选项字母：${content.slice(0, 80)}` };
				return { answer: picked.map((letter) => toOptionText(letter.charCodeAt(0) - 65)), error: "" };
			}
			case "3": {
				const yes = /正确|对的|是|√|true|^t$|^y$/i.test(content);
				const no = /错误|错的|否|×|false|^f$|^n$/i.test(content);
				if (yes === no) return { answer: [], error: `AI 没有给出明确判断：${content.slice(0, 80)}` };
				return { answer: [yes ? "正确" : "错误"], error: "" };
			}
			case "2":
			case "9": {
				let parts = content.split(/\s*\|\s*|\n+/).map((item) => item.replace(/^第?\s*\d+\s*空\s*[:：]?\s*/, "").replace(/^\d+[.、)]\s*/, "").trim()).filter((item) => item.length > 0);
				if (!parts.length) return { answer: [], error: `AI 返回内容为空：${content.slice(0, 80)}` };
				return { answer: parts, error: "" };
			}
			default: {
				const text = content.replace(/^答案\s*[:：]\s*/i, "").trim();
				if (!text) return { answer: [], error: "AI 返回内容为空" };
				return { answer: [text], error: "" };
			}
		}
	};
	var aiAnswerQuestion = async (config, questionData, options = {}) => {
		const prompt = aiBuildPrompt(questionData.question, questionData.type, questionData.options);
		const result = await aiRequest(config, [
			{ role: "system", content: prompt.system },
			{ role: "user", content: prompt.user }
		], { maxTokens: options.maxTokens || 1200, temperature: options.temperature });
		if (!result.ok) return { form: "DeepSeek AI", answer: [], raw: "", error: result.error, latency: result.latency, model: result.model };
		const parsed = aiParseAnswer(result.reply, questionData.type, questionData.options);
		return {
			form: "DeepSeek AI",
			answer: parsed.answer,
			raw: result.reply,
			error: parsed.error,
			latency: result.latency,
			model: result.model,
			usage: result.usage
		};
	};
	var aiTestConnection = async (config) => {
		const result = await aiRequest(config, [{ role: "user", content: "回复两个字：收到" }], { maxTokens: 64, temperature: 0 });
		return {
			ok: result.ok,
			latency: result.latency,
			status: result.status,
			reply: result.reply,
			model: result.model,
			usage: result.usage,
			error: result.error,
			endpoint: aiChatUrl(config)
		};
	};
	var useAskStore = pinia.defineStore({
		id: "ask",
		state: () => ({
			dialogVisible: true,
			count: 0,
			questionList: [],
			task: {
				name: "暂未加载",
				work: {
					questionList: [],
					inx: 0
				},
				video: [],
				log: [],
				status: ""
			}
		}),
		actions: {
			reset() {
				this.task.name = "暂未加载", this.task.work = {
					questionList: [],
					inx: 0
				}, this.task.video = [], this.task.status = "", this.count = 0;
			},
			select(index) {
				this.task.work.questionList[index].selected = true, this.task.work.inx = index;
				try {
					this.task.work.questionList[index].dom.scrollIntoView({ block: "center" });
				} catch (e) {
					log(e, "error");
				}
			},
			get(index) {
				return this.task.work.questionList[index];
			},
			insert(question) {
				this.task.work.questionList.push(question);
			},
			update(index, question) {
				this.task.work.questionList[index] = question;
			},
			log(msg, level = "info") {
				this.task.log.length > 20 && this.task.log.shift(), this.task.log.push({
					time: new Date().toLocaleTimeString(),
					msg,
					type: level
				});
			},
			msg(msg) {
				this.task.status = msg;
			}
		}
	});
	var POSITION_KEY = "manfen:panel-position";
	var DRAG_THRESHOLD = 5;
	function readPosition() {
		try {
			const saved = _GM_getValue(POSITION_KEY);
			if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) return saved;
		} catch {}
		return null;
	}
	function useFloatingPanel(panel, launcher, visible) {
		const saved = readPosition();
		const position = (0, vue.ref)(saved ? {
			left: `${saved.left}px`,
			top: `${saved.top}px`
		} : {
			right: "20px",
			top: "72px"
		});
		const dragging = (0, vue.ref)(false);
		let origin;
		let observer;
		let ownerWindow;
		let suppressLauncherClick = false;
		const activeElement = () => visible.value ? panel.value : launcher.value;
		function place(left, top) {
			const element = activeElement();
			if (!element?.getClientRects().length || !ownerWindow) return;
			const rect = element.getBoundingClientRect();
			const maxX = Math.max(12, ownerWindow.innerWidth - rect.width - 12);
			const maxY = Math.max(12, ownerWindow.innerHeight - rect.height - 12);
			position.value = {
				left: `${Math.max(12, Math.min(left, maxX))}px`,
				top: `${Math.max(12, Math.min(top, maxY))}px`
			};
		}
		function clamp() {
			const rect = activeElement()?.getBoundingClientRect();
			if (rect) place(rect.left, rect.top);
		}
		function observeElements() {
			observer.disconnect();
			observer.observe(panel.value);
			if (launcher.value) observer.observe(launcher.value);
		}
		function startDrag(event) {
			if (event.button !== 0 || event.isPrimary === false || origin) return;
			const isLauncher = event.currentTarget === launcher.value;
			if (!isLauncher && event.target.closest("button, a, input, textarea, select")) return;
			const rect = activeElement().getBoundingClientRect();
			origin = {
				pointerId: event.pointerId,
				isLauncher,
				x: event.clientX,
				y: event.clientY,
				left: rect.left,
				top: rect.top
			};
			suppressLauncherClick = false;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		function moveDrag(event) {
			if (!origin || event.pointerId !== origin.pointerId) return;
			const dx = event.clientX - origin.x;
			const dy = event.clientY - origin.y;
			if (!dragging.value && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
			dragging.value = true;
			if (origin.isLauncher) suppressLauncherClick = true;
			place(origin.left + dx, origin.top + dy);
		}
		function endDrag(event) {
			if (!origin || event.pointerId !== origin.pointerId) return;
			origin = void 0;
			const moved = dragging.value;
			dragging.value = false;
			if (!moved) return;
			try {
				_GM_setValue(POSITION_KEY, {
					left: parseFloat(position.value.left),
					top: parseFloat(position.value.top)
				});
			} catch (error) {
				console.warn("满分助手：悬浮窗位置保存失败", error);
			}
		}
		function consumeDragClick(event) {
			const ignore = suppressLauncherClick && event.detail !== 0;
			suppressLauncherClick = false;
			return ignore;
		}
		(0, vue.onMounted)(() => {
			ownerWindow = panel.value.ownerDocument.defaultView;
			ownerWindow.addEventListener("resize", clamp);
			observer = new ownerWindow.ResizeObserver(clamp);
			observeElements();
			const panelWidth = parseFloat(ownerWindow.getComputedStyle(panel.value).width) || 356;
			place(saved?.left ?? ownerWindow.innerWidth - panelWidth - 20, saved?.top ?? 72);
		});
		(0, vue.watch)(visible, async () => {
			await (0, vue.nextTick)();
			if (!observer || !panel.value) return;
			observeElements();
			clamp();
		});
		(0, vue.onBeforeUnmount)(() => {
			observer?.disconnect();
			ownerWindow?.removeEventListener("resize", clamp);
			observer = void 0;
		});
		return {
			position,
			dragging,
			startDrag,
			moveDrag,
			endDrag,
			consumeDragClick
		};
	}
