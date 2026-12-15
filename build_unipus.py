#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 UnipusAI-Helper 油猴脚本打成 Playwright 可注入的 bundle（U校园专用）。

与 build_bootstrap.py 的区别：
- U校园脚本自带全部依赖（无 @require），不需要拼 Vue/Pinia/ElementPlus
- 多一个 GM_registerMenuCommand（菜单命令 → 这里映射成控制台提示）
- 输出到 vendor-unipus/bootstrap-unipus.js
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
USERSCRIPT = ROOT.parent / "u-campus" / "unipus-ai-helper.user.js"
OUT_DIR = ROOT / "vendor-unipus"
OUT = OUT_DIR / "bootstrap-unipus.js"

GM_SHIM = r"""
/* ===== GM_* shim for UnipusAI-Helper ===== */
(function () {
  if (window.__GM_SHIM_READY__) return;
  window.__GM_SHIM_READY__ = true;
  var NS = "unipus:";
  var CFG_COOKIE = "unipus_cfg";

  function cookieDomain() {
    var h = location.hostname;
    if (!h || /^[\d.]+$/.test(h) || h === "localhost") return "";
    var parts = h.split(".");
    if (parts.length < 2) return "";
    return "; domain=." + parts.slice(-2).join(".");
  }

  /* 存储：localStorage 为主。
   * 但 uai.unipus.cn / ucloud.unipus.cn / ucontent.unipus.cn 是不同 origin，
   * localStorage 各存一份 —— 用户在 uai 填的 API 配置，进 ucloud 课程页就"未配置"。
   * 所以把上游真实配置键 unipus.config.v1 额外同步到 .unipus.cn 的 cookie。 */
  var SYNC_KEYS = { "unipus.config.v1": 1 };
  function readCookie(key) {
    try {
      var m = document.cookie.match(new RegExp("(?:^|; )" + CFG_COOKIE + "_" + encodeURIComponent(key) + "=([^;]*)"));
      if (!m) return null;
      return JSON.parse(decodeURIComponent(m[1]));
    } catch (e) { return null; }
  }
  function writeCookie(key, val) {
    try {
      var name = CFG_COOKIE + "_" + encodeURIComponent(key);
      document.cookie = name + "=; path=/; max-age=0";
      document.cookie = name + "=" + encodeURIComponent(JSON.stringify(val)) +
        "; path=/; max-age=31536000" + cookieDomain() + "; SameSite=Lax";
    } catch (e) {}
  }

  var store = {
    get: function (k, d) {
      if (SYNC_KEYS[k]) {
        var c = readCookie(k);
        if (c !== null) return c;
      }
      try {
        var v = localStorage.getItem(NS + k);
        if (v === null) return d;
        var parsed = JSON.parse(v);
        if (SYNC_KEYS[k]) writeCookie(k, parsed);
        return parsed;
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {}
      if (SYNC_KEYS[k]) writeCookie(k, v);
    },
    del: function (k) {
      try { localStorage.removeItem(NS + k); } catch (e) {}
      if (SYNC_KEYS[k]) writeCookie(k, null);
    },
    list: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(NS) === 0) out.push(k.slice(NS.length));
        }
      } catch (e) {}
      return out;
    }
  };

  window.unsafeWindow = window;
  window.GM_info = {
    script: { name: "UnipusAI-Helper", version: "0.2.0", namespace: "https://github.com/YSJohnson/UnipusAI-Helper" },
    scriptHandler: "GM-shim", version: "0.2.0"
  };
  /* 预置：只补 base_url / model，api_key 留给用户自己填。
   * 上游判断"已配置"的条件是 base_url + api_key + model 三者都非空。 */
  try {
    var CFG = store.get("unipus.config.v1", null);
    if (!CFG || typeof CFG !== "object") CFG = {};
    var changed = false;
    if (!String(CFG.base_url || "").trim()) { CFG.base_url = "https://dashscope.aliyuncs.com/compatible-mode/v1"; changed = true; }
    if (!String(CFG.model || "").trim()) { CFG.model = "deepseek-v4.1-flash"; changed = true; }
    if (changed) {
      store.set("unipus.config.v1", CFG);
      console.log("[U校园] 已预置接口地址与模型，只需在面板填 API Key");
    }
  } catch (e) {}

  window.GM_getValue = function (k, d) { return store.get(k, d); };
  window.GM_setValue = function (k, v) { store.set(k, v); };
  window.GM_deleteValue = function (k) { store.del(k); };
  window.GM_listValues = function () { return store.list(); };

  var styles = [];
  window.GM_addStyle = function (css) {
    styles.push(css);
    function mount() {
      var s = document.createElement("style");
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    }
    if (document.head || document.documentElement) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
    return true;
  };
  window.GM_getResourceText = function () { return ""; };
  window.GM_getResourceURL = function () { return "data:text/plain;base64,"; };

  /* 油猴的菜单命令：没有浏览器菜单，映射成控制台调用 + 首次摘要 */
  var menuCmds = [];
  var menuSeq = 0;
  window.GM_registerMenuCommand = function (caption, fn) {
    var id = "menucmd-" + (++menuSeq);
    menuCmds.push({ id: id, caption: caption, fn: fn });
    try {
      window.__unipusMenu = window.__unipusMenu || {};
      window.__unipusMenu[caption] = fn;
      if (menuCmds.length === 1) {
        console.log("[U校园] 可用菜单命令已挂到 window.__unipusMenu，例如 __unipusMenu['" + caption + "]()");
      }
    } catch (e) {}
    return id;
  };
  window.GM_unregisterMenuCommand = function (id) {
    menuCmds = menuCmds.filter(function (m) { return m.id !== id; });
  };

  /* 跨域：profile 启动时带 --disable-web-security，fetch 可直连各模型服务商 */
  window.GM_xmlhttpRequest = function (d) {
    d = d || {};
    var ctrl = new AbortController();
    var timer = d.timeout ? setTimeout(function () { ctrl.abort(); }, d.timeout) : null;
    var headers = d.headers || {};
    var init = { method: (d.method || "GET").toUpperCase(), headers: headers, signal: ctrl.signal };
    if (d.data !== undefined && init.method !== "GET") init.body = d.data;
    fetch(d.url, init)
      .then(function (r) {
        return r.text().then(function (txt) {
          if (timer) clearTimeout(timer);
          var resp = {
            status: r.status, statusText: r.statusText, readyState: 4, finalUrl: r.url,
            responseHeaders: Array.from(r.headers.entries()).map(function (e) { return e[0] + ": " + e[1]; }).join("\r\n")
          };
          if ((d.responseType || "text") === "json") {
            try { resp.response = JSON.parse(txt); } catch (e) { resp.response = txt; }
          } else { resp.response = txt; resp.responseText = txt; }
          if (d.onload) d.onload(resp);
        });
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        if (d.onerror) d.onerror({ error: String(e), status: 0, readyState: 4 });
        else if (d.ontimeout) d.ontimeout(e);
      });
    return { abort: function () { ctrl.abort(); } };
  };
})();
"""


def main():
    if not USERSCRIPT.exists():
        sys.exit("缺少 userscript: %s\n先从 release 下载 unipus-ai-helper.user.js" % USERSCRIPT)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    us = USERSCRIPT.read_text(encoding="utf-8")
    # 去掉 ==UserScript== 元数据块（浏览器里当注释无害，但省 2KB 且避免误解）
    # 上游把富文本答案（<p>…</p>）直接写进 textarea/input，U校园 5.0 的作答框是纯文本，
    # 结果页面上出现 "</p>" 残留、字数校验错乱、评测拿不到分。
    # 这里追加一个修正器：只在这类控件里检测到 HTML 标签时才剥离，不动正常输入。
    FIXER = r"""
/* ===== 补丁：剥离写进 textarea/input 的 HTML 标签 ===== */
(function () {
  if (window.__unipusPlainTextFixer) return;
  window.__unipusPlainTextFixer = true;

  var TAG_RE = /<\/?(?:p|br|div|span|strong|em|b|i|u|ul|ol|li|h[1-6])\b[^>]*>/i;

  function stripTags(s) {
    return String(s)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function fixOne(el) {
    var v = el.value;
    if (!v || !TAG_RE.test(v)) return;
    var clean = stripTags(v);
    if (!clean) return;
    var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    try {
      var desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, clean);
      else el.value = clean;
    } catch (e) {
      try { el.value = clean; } catch (e2) { return; }
    }
    // React 受控组件：把旧值塞进 tracker，让框架认为值变了
    if (el._valueTracker && typeof el._valueTracker.setValue === "function") {
      try { el._valueTracker.setValue(v); } catch (e) {}
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    console.log("[U校园·补丁] 已剥离答案中的 HTML 标签（" + v.length + " -> " + clean.length + " 字符）");
  }

  function sweep() {
    var list = document.querySelectorAll('textarea, input[type="text"]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.readOnly || el.disabled) continue;
      if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) continue;
      fixOne(el);
    }
  }

  setInterval(sweep, 800);
  document.addEventListener("DOMContentLoaded", sweep, { once: true });
  console.log("[U校园·补丁] 纯文本修正器已装载");
})();
"""

    # 诊断器：上游识别不到题目时，把页面上所有可见输入控件 + 题干预图打到控制台，
    # 方便定位是哪一层的选择器没命中（面板菜单里会多一项「诊断：列出输入框」）。
    DIAG = r"""
/* ===== 诊断器：列出页面所有可见输入控件与题干容器 ===== */
(function () {
  if (window.__unipusDiag) return;
  window.__unipusDiag = function () {
    var pathOf = function (el, n) {
      var o = [], c = el;
      for (var k = 0; k < n && c; k++) {
        o.unshift(c.tagName.toLowerCase() + (c.className ? "." + String(c.className).split(/\s+/).slice(0, 2).join(".") : "") + (c.id ? "#" + c.id : ""));
        c = c.parentElement;
      }
      return o.join(" > ");
    };
    var rows = [];
    var sel = 'textarea, input:not([type=hidden]), [contenteditable="true"], [contenteditable=""]';
    document.querySelectorAll(sel).forEach(function (el, i) {
      var box = el.getBoundingClientRect();
      rows.push({
        i: i,
        tag: el.tagName,
        type: el.getAttribute("type"),
        cls: String(el.className || "").slice(0, 60),
        id: el.id || "",
        ce: el.getAttribute("contenteditable"),
        vis: !!(el.offsetWidth || el.offsetHeight),
        box: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
        val: String(el.value != null ? el.value : el.innerText || "").slice(0, 40),
        path: pathOf(el, 4),
        nearText: String((el.closest("[class*=question],[class*=Question],li,tr,div") || {}).innerText || "").replace(/\s+/g, " ").slice(0, 90),
      });
    });
    console.log("[U校园·诊断] 可见/全部输入控件 " + rows.length + " 个");
    rows.forEach(function (r) {
      console.log("[U校园·诊断] #" + r.i + " " + r.tag + (r.type ? "[" + r.type + "]" : "") +
        (r.ce !== null ? "[ce=" + r.ce + "]" : "") + " vis=" + r.vis +
        " cls=" + r.cls + " path=" + r.path + " | val=" + JSON.stringify(r.val) + " | near=" + JSON.stringify(r.nearText));
    });
    // 顺带报告题干容器候选
    var qc = document.querySelectorAll('[class*="question"],[class*="Question"],[class*="TiMu"],[class*="item"]');
    console.log("[U校园·诊断] 疑似题目容器 " + qc.length + " 个，前 6 个 class: " +
      Array.prototype.slice.call(qc, 0, 6).map(function (e) { return String(e.className).slice(0, 40); }).join(" || "));
    return rows;
  };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("诊断：列出输入框", function () { window.__unipusDiag(); });
  } catch (e) {}
  console.log("[U校园·诊断] 已就绪：控制台 __unipusDiag() 或面板菜单「诊断：列出输入框」");
})();
"""

    # 填空题适配器：上游不认 .fill-blank-reply 里的裸 input，这里单独接管
    BLANK = (OUT_DIR / "adapter-blank.js")
    if not BLANK.exists():
        BLANK = pathlib.Path(__file__).resolve().parent / "vendor-unipus" / "adapter-blank.js"
    blank_src = BLANK.read_text(encoding="utf-8") if BLANK.exists() else ""

    parts = [GM_SHIM, "\n/* ===== UnipusAI-Helper userscript ===== */\n", us, FIXER, DIAG]
    if blank_src:
        parts.append("\n/* ===== fill-blank adapter ===== */\n" + blank_src)
    else:
        print("WARN: 缺少 vendor-unipus/adapter-blank.js")

    # 自动连做：把「扫描全部 → 一键全选 → 批量处理勾选」包成一条命令
    AUTO = pathlib.Path(__file__).resolve().parent / "vendor-unipus" / "autoflow.js"
    if AUTO.exists():
        parts.append("\n/* ===== auto flow ===== */\n" + AUTO.read_text(encoding="utf-8"))
    else:
        print("WARN: 缺少 vendor-unipus/autoflow.js")
    out = "".join(parts)
    OUT.write_text(out, encoding="utf-8")
    print("wrote %s (%.2f MB, %d lines)" % (OUT, len(out.encode("utf-8")) / 1048576, out.count("\n") + 1))


if __name__ == "__main__":
    main()