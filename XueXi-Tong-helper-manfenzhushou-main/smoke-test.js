// 离线冒烟测试：用最小 DOM / Vue / Pinia 桩执行脚本，验证组件 setup + render 不报错。
const fs = require("fs");
const path = require("path");

let failures = [];
process.on("uncaughtException", (err) => {
	failures.push(err);
	console.error("UNCAUGHT", err);
});

let fakeDoc = null;
function makeElement(tag) {
	const el = {
		tagName: String(tag || "div").toUpperCase(),
		id: "",
		className: "",
		style: { cssText: "", setProperty() {} },
		children: [],
		ownerDocument: fakeDoc,
		_shadow: null,
		append(...nodes) { this.children.push(...nodes); },
		appendChild(node) { this.children.push(node); return node; },
		remove() {},
		addEventListener() {},
		removeEventListener() {},
		dispatchEvent() {},
		attachShadow() { this._shadow = { append() {}, children: [] }; return this._shadow; },
		getClientRects() { return [{}]; },
		getBoundingClientRect() { return { left: 100, top: 100, width: 356, height: 600, right: 456, bottom: 700 }; },
		setPointerCapture() {},
		releasePointerCapture() {},
		querySelector() { return null; },
		querySelectorAll() { return []; },
		closest() { return null; },
		hasAttribute() { return false; },
		setAttribute() {},
		getAttribute() { return null; },
		scrollIntoView() {},
		classList: { add() {}, remove() {}, contains() { return false; } },
		dataset: {}
	};
	return el;
}

const fakeDocument = {
	documentElement: Object.assign(makeElement("html"), { _attrs: new Set(), hasAttribute(name) { return this._attrs.has(name); }, setAttribute(name) { this._attrs.add(name); } }),
	head: makeElement("head"),
	body: makeElement("body"),
	createElement: (tag) => makeElement(tag),
	getElementById: () => null,
	querySelector: () => null,
	querySelectorAll: () => [],
	addEventListener() {},
	removeEventListener() {},
	dispatchEvent() {},
	defaultView: null
};
fakeDoc = fakeDocument;
fakeDocument.body.ownerDocument = fakeDocument;
fakeDocument.head.ownerDocument = fakeDocument;
fakeDocument.documentElement.ownerDocument = fakeDocument;

const fakeWindow = {
	document: fakeDocument,
	length: 0,
	frames: [],
	location: { pathname: "/", href: "http://localhost/", search: "" },
	innerWidth: 1200,
	innerHeight: 900,
	top: null,
	addEventListener() {},
	removeEventListener() {},
	postMessage() {},
	setInterval() { return 0; },
	clearInterval() {},
	setTimeout() { return 0; },
	clearTimeout() {},
	getComputedStyle() { return { width: "356px" }; },
	ResizeObserver: class { observe() {} disconnect() {} },
	Event: class { constructor(type) { this.type = type; } }
};
fakeWindow.top = fakeWindow;
fakeDocument.defaultView = fakeWindow;
fakeDocument.defaultView.document = fakeDocument;

function makeVue() {
	const mounted = [];
	function walk(node) {
		if (node == null || typeof node === "string" || typeof node === "number") return;
		if (Array.isArray(node)) return node.forEach(walk);
		if (typeof node === "object" && node.__vnode) walk(node.children);
	}
	const vue = {
		Fragment: Symbol("Fragment"),
		h(type, props, children) {
			if (typeof type === "object" && type && typeof type.setup === "function") {
				const inst = type.setup(props || {}, { emit() {}, expose() {} });
				if (typeof inst === "function") inst();
				else if (inst && typeof inst.render === "function") inst.render();
				return { __vnode: true, children: [] };
			}
			const el = makeElement(type);
			if (props && props.ref && typeof props.ref === "object" && "value" in props.ref) props.ref.value = el;
			walk(children);
			return { __vnode: true, children: [children] };
		},
		ref(value) { return { value }; },
		reactive(obj) { return obj; },
		computed(fn) { return { get value() { return fn(); } }; },
		watch() { return () => {}; },
		nextTick() { return Promise.resolve(); },
		onMounted(fn) { mounted.push(fn); },
		onBeforeUnmount() {},
		createApp(component, props) {
			return {
				use() { return this; },
				mount() {
					const inst = component.setup(props || {}, { emit() {}, expose() {} });
					if (typeof inst === "function") inst();
					else if (inst && typeof inst.render === "function") inst.render();
					mounted.splice(0).forEach((fn) => fn());
				},
				unmount() {}
			};
		},
		createElementVNode() { return { __vnode: true, children: [] }; },
		openBlock() {}, createElementBlock() { return { __vnode: true }; },
		toDisplayString: String, normalizeClass: (v) => v, normalizeStyle: (v) => v,
		createTextVNode: () => ({ __vnode: true }), createCommentVNode: () => null,
		withDirectives: (v) => v, vShow: {}, vModelText: {}, vModelCheckbox: {}, vModelDynamic: {},
		renderList: (list, fn) => (list || []).map(fn), createBlock: () => ({ __vnode: true }),
		Teleport: Symbol("Teleport"), withCtx: (fn) => fn, resolveComponent: () => null,
		defineComponent: (c) => c
	};
	vue.__mounted = mounted;
	return vue;
}

function makePinia() {
	const cache = new Map();
	return {
		defineStore(def) {
			const useStore = () => {
				if (cache.has(def.id)) return cache.get(def.id);
				const store = Object.assign({}, def.state ? def.state() : {});
				for (const [name, fn] of Object.entries(def.actions || {})) store[name] = fn.bind(store);
				cache.set(def.id, store);
				return store;
			};
			return useStore;
		},
		storeToRefs(store) {
			const refs = {};
			for (const key of Object.keys(store)) {
				if (typeof store[key] === "function") continue;
				refs[key] = {
					get value() { return store[key]; },
					set value(value) { store[key] = value; }
				};
			}
			return refs;
		},
		createPinia() { return { install() {} }; }
	};
}

const store = { config: undefined };
const gm = {
	GM_addStyle() {},
	GM_getResourceText() { return "{}"; },
	GM_getValue: (key) => store[key],
	GM_setValue: (key, value) => { store[key] = value; },
	GM_info: { script: { version: "2.2.0" } },
	GM_xmlhttpRequest(options) {
		// 模拟一个成功响应，便于验证调试面板逻辑
		setTimeout(() => options.onload({ status: 200, responseText: JSON.stringify({ model: "deepseek-chat", choices: [{ message: { content: "收到" } }], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } }) }), 5);
	}
};

const jqueryFn = function () { return { find() { return this; }, each() { return this; }, eq() { return this; }, click() {}, on() {} }; };
const md5Fn = () => "0123456789abcdef0123456789abcdef";

let source = fs.readFileSync(path.join(__dirname, "满分助手-2.2.4.user.js"), "utf8");
// 让设置面板在冒烟测试中直接展开（仅测试用）
source = source.replace("dialogV: false", "dialogV: true");
// 暴露内部函数用于单元断言（仅测试用）
source = source.replace("})(Vue, Pinia, ElementPlus, $, md5);", ";globalThis.__manfen_test = { aiParseAnswer, aiBuildPrompt, aiAnswerQuestion, aiTestConnection, aiRequest, aiChatUrl, start, getConfig };\n})(Vue, Pinia, ElementPlus, $, md5);");
const factory = new Function(
	"Vue", "Pinia", "ElementPlus", "$", "md5",
	"GM_addStyle", "GM_getResourceText", "GM_getValue", "GM_setValue", "GM_info", "GM_xmlhttpRequest",
	"unsafeWindow", "window", "document", "DOMParser",
	`return (function(){ ${source.replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, "")} })();`
);

try {
	factory(makeVue(), makePinia(), { ElMessageBox: { alert() {} }, ElNotification() {} }, jqueryFn, md5Fn,
		gm.GM_addStyle, gm.GM_getResourceText, gm.GM_getValue, gm.GM_setValue, gm.GM_info, gm.GM_xmlhttpRequest,
		fakeWindow, fakeWindow, fakeDocument, class { parseFromString() { return { getElementsByClassName: () => [] }; } });
} catch (err) {
	failures.push(err);
	console.error("FACTORY ERROR", err);
}

let api;
let checks = 0;
function assertEqual(actual, expected, label) {
	checks++;
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	if (a !== e) {
		failures.push(new Error(`${label}：期望 ${e}，实际 ${a}`));
		console.error(`ASSERT FAIL ${label}: expected ${e}, got ${a}`);
	}
}
function assertTrue(value, label) {
	checks++;
	if (!value) {
		failures.push(new Error(label));
		console.error(`ASSERT FAIL ${label}`);
	}
}

(async () => {
	await new Promise((r) => setTimeout(r, 30));
	api = globalThis.__manfen_test;
	assertTrue(!!api, "内部函数已暴露");
	fakeWindow.location = { pathname: "/mycourse/studentstudy", href: "http://localhost/mycourse/studentstudy?mooc2=1", search: "?mooc2=1" };
	let courseError = null;
	try {
		await api.start({ forminput: Object.assign({}, api.getConfig(), { interval: 1, autoJump: false }) });
	} catch (error) {
		courseError = error;
	}
	assertTrue(!courseError, `课程页启动不报错${courseError ? `：${courseError.message}` : ""}`);
	assertEqual(api.aiParseAnswer("ABD", "1", ["甲", "乙", "丙", "丁"]).answer, ["甲", "乙", "丁"], "多选解析");
	assertEqual(api.aiParseAnswer("A、C", "1", ["甲", "乙", "丙"]).answer, ["甲", "丙"], "多选解析（顿号分隔）");
	assertEqual(api.aiParseAnswer("答案：AC", "1", ["甲", "乙", "丙"]).answer, ["甲", "丙"], "多选解析（答案前缀）");
	assertEqual(api.aiParseAnswer("正确答案：B", "0", ["甲", "乙", "丙"]).answer, ["乙"], "单选解析");
	assertEqual(api.aiParseAnswer("Answer: B", "0", ["甲", "乙", "丙"]).answer, ["乙"], "单选解析（英文前缀）");
	assertEqual(api.aiParseAnswer("正确", "3").answer, ["正确"], "判断解析（正确）");
	assertEqual(api.aiParseAnswer("×", "3").answer, ["错误"], "判断解析（错误）");
	assertEqual(api.aiParseAnswer("北京 | 上海", "2").answer, ["北京", "上海"], "填空解析");
	assertEqual(api.aiParseAnswer("1. 第一点\n2. 第二点", "6").answer.length, 1, "简答解析");
	const noLetter = api.aiParseAnswer("我不确定", "0", ["甲", "乙"]);
	assertTrue(!!noLetter.error, "单选无字母时给出错误提示");

	const conn = await api.aiTestConnection({ aiKey: "sk-test", aiModel: "deepseek-chat" });
	assertTrue(conn.ok === true, "调试连接成功");
	assertEqual(conn.reply, "收到", "调试连接返回内容");
	assertTrue(conn.latency >= 0, "调试连接耗时");

	const noKey = await api.aiTestConnection({ aiKey: "" });
	assertTrue(noKey.ok === false && /API Key/.test(noKey.error), "缺少 Key 时提示");

	const answer = await api.aiAnswerQuestion({ aiKey: "sk-test", aiModel: "deepseek-chat" }, { question: "测试题", type: "4", options: [] });
	assertEqual(answer.form, "DeepSeek AI", "AI 答案来源名称");
	assertEqual(answer.answer, ["收到"], "AI 简答答案");

	assertEqual(api.aiChatUrl({ aiBaseUrl: "https://api.deepseek.com" }), "https://api.deepseek.com/chat/completions", "接口地址补全");
	assertEqual(api.aiChatUrl({ aiBaseUrl: "https://x.com/v1/chat/completions" }), "https://x.com/v1/chat/completions", "接口地址保留");
	assertEqual(api.aiChatUrl({ aiBaseUrl: "https://x.com/v1/" }), "https://x.com/v1/chat/completions", "接口地址去尾斜杠");

	if (failures.length) {
		console.error(`FAILED (${failures.length})`);
		process.exit(1);
	}
	console.log(`SMOKE TEST PASSED: 组件挂载/渲染正常，${checks} 项 AI 断言通过`);
	process.exit(0);
})();
