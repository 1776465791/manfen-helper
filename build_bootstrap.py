#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 满分助手 userscript + 本地依赖打包成 Playwright 可注入的 bootstrap.js。

注入顺序（等价于 Tampermonkey 的 @require 顺序）:
  GM shim -> Vue -> vue-demi -> window.Vue -> Pinia -> ElementPlus -> md5 -> jQuery -> userscript
userscript 本体在 DOMContentLoaded 后执行（等价于 @run-at document-end）。
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
VENDOR = ROOT / "vendor"
REPO = ROOT / "XueXi-Tong-helper-manfenzhushou-main"
USERSCRIPT = REPO / "满分助手-2.2.4.user.js"
OUT = VENDOR / "bootstrap.js"

GM_SHIM = r"""
/* ===== GM_* shim (Tampermonkey 兼容层) ===== */
(function () {
  if (window.__GM_SHIM_READY__) return;
  window.__GM_SHIM_READY__ = true;
  var NS = "mfsz:";
  /* config 必须跨子域共享：i.chaoxing.com / mooc1.chaoxing.com / mooc2-ans.chaoxing.com
     是不同的 origin，localStorage 各存一份会让 AI 配置只在一个页面上生效。
     所以 config 额外同步到 .chaoxing.com 的 cookie，其他键仍用 localStorage。 */
  var CFG_COOKIE = "mfsz_cfg";
  function cookieDomain() {
    var h = location.hostname;
    if (!h || /^[\d.]+$/.test(h) || h === "localhost") return "";
    var parts = h.split(".");
    if (parts.length < 2) return "";
    return "; domain=." + parts.slice(-2).join(".");
  }
  function readCookieCfg() {
    try {
      var m = document.cookie.match(new RegExp("(?:^|; )" + CFG_COOKIE + "=([^;]*)"));
      if (!m) return null;
      var v = JSON.parse(decodeURIComponent(m[1]));
      return v && typeof v === "object" ? v : null;
    } catch (e) { return null; }
  }
  function writeCookieCfg(obj) {
    try {
      var s = encodeURIComponent(JSON.stringify(obj));
      var d = cookieDomain();
      /* 先删掉可能存在的 host-only 副本，否则 document.cookie 会同时读到新旧两份，
         面板里改了设置却"不生效" */
      document.cookie = CFG_COOKIE + "=; path=/; max-age=0";
      document.cookie = CFG_COOKIE + "=" + s + "; path=/; max-age=31536000" + d + "; SameSite=Lax";
    } catch (e) {}
  }
  var store = {
    get: function (k, d) {
      if (k === "config") {
        var c = readCookieCfg();
        if (c) return c;
      }
      try {
        var v = localStorage.getItem(NS + k);
        if (v === null) return d;
        var parsed = JSON.parse(v);
        if (k === "config" && parsed && typeof parsed === "object") writeCookieCfg(parsed);
        return parsed;
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {}
      if (k === "config") writeCookieCfg(v);
    }
  };
  var resources = window.__GM_RESOURCES__ || {};
  var styles = [];
  window.unsafeWindow = window;
  window.GM_info = {
    script: { name: "【超星学习通满分助手】", version: "2.2.4", namespace: "askAuto" },
    scriptHandler: "GM-shim", version: "2.2.4"
  };
  window.GM_getValue = function (k, d) { return store.get(k, d); };
  window.GM_setValue = function (k, v) { store.set(k, v); };
  window.GM_deleteValue = function (k) { try { localStorage.removeItem(NS + k); } catch (e) {} };
  window.GM_listValues = function () {
    var out = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(NS) === 0) out.push(k.slice(NS.length));
    }
    return out;
  };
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
  window.GM_getResourceText = function (name) {
    var v = resources[name];
    return typeof v === "string" ? v : "";
  };
  window.GM_getResourceURL = function () {
    return "data:text/plain;base64,";
  };
  /* 跨域：本 profile 启动时带 --disable-web-security，fetch 可直连第三方题库/AI 接口 */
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
            status: r.status, statusText: r.statusText, readyState: 4,
            responseHeaders: Array.from(r.headers.entries()).map(function (e) { return e[0] + ": " + e[1]; }).join("\r\n"),
            finalUrl: r.url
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
        else if (d.ontimeout && String(e).indexOf("abort") >= 0) d.ontimeout(e);
      });
    return { abort: function () { ctrl.abort(); } };
  };
})();
"""

# 依赖必须跑在全局作用域（顶层 var -> window 属性），否则 pinia/element-plus/md5
# 拿不到彼此；只有 userscript 主体放到 DOMContentLoaded 里（等价 @run-at document-end）。
BOOTSTRAP_WRAPPER_HEAD = r"""
/* ===== 满分助手 bootstrap: userscript 主体（DOM 就绪后执行） ===== */
(function () {
  function boot() {
    try {
"""

BOOTSTRAP_WRAPPER_TAIL = r"""
    } catch (e) {
      console.error("[满分助手] bootstrap 异常", e);
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
"""


def read(p):
    return pathlib.Path(p).read_text(encoding="utf-8")


def main():
    for need in ["vue.global.prod.js", "vue-demi.iife.js", "pinia.iife.prod.js",
                 "element-plus.full.min.js", "md5.min.js", "jquery.min.js"]:
        if not (VENDOR / need).exists():
            sys.exit("缺少依赖: vendor/%s" % need)
    if not USERSCRIPT.exists():
        sys.exit("缺少 userscript: %s（先跑 python build.py）" % USERSCRIPT)

    css = (VENDOR / "element-plus.css").read_text(encoding="utf-8")
    ttf_path = VENDOR / "table.json"
    ttf = ttf_path.read_text(encoding="utf-8") if ttf_path.exists() else "{}"
    try:
        json.loads(ttf)
    except Exception:
        ttf = "{}"

    parts = []
    parts.append("window.__GM_RESOURCES__ = { 'element-plus': %s, 'ttf': %s };"
                 % (json.dumps(css), json.dumps(ttf)))
    parts.append(GM_SHIM)

    # 预置 AI 配置（阿里云百炼 / DashScope 兼容模式）；仅当还没填 key 或还指向 DeepSeek 官方时写入
    seed_path = ROOT / "ai-seed.json"
    if seed_path.exists():
        seed = json.loads(seed_path.read_text(encoding="utf-8"))
        parts.append(
            "(function(){\n"
            "  var SEED = %s;\n"
            "  try {\n"
            "    var cur = window.GM_getValue('config', null);\n"
            "    var cfg = (cur && typeof cur === 'object') ? cur : {};\n"
            "    var base = String(cfg.aiBaseUrl || '');\n"
            "    var need = !cfg.aiKey || !base || /api\\.deepseek\\.com/i.test(base);\n"
            "    if (need) {\n"
            "      for (var k in SEED) cfg[k] = SEED[k];\n"
            "      window.GM_setValue('config', cfg);\n"
            "      console.log('[满分助手] 已预置 AI 配置: %s | %s');\n"
            "    }\n"
            "  } catch (e) { console.error('[满分助手] 预置 AI 配置失败', e); }\n"
            "})();\n" % (json.dumps(seed, ensure_ascii=False),
                          seed.get("aiBaseUrl", ""), seed.get("aiModel", ""))
        )
        print("seed: %s / %s" % (seed.get("aiBaseUrl"), seed.get("aiModel")))

    parts.append("/* ---- vue ---- */\n" + read(VENDOR / "vue.global.prod.js"))
    parts.append("/* ---- vue-demi ---- */\n" + read(VENDOR / "vue-demi.iife.js"))
    parts.append("window.Vue = window.Vue || (typeof Vue !== 'undefined' ? Vue : undefined);")
    parts.append("window.Pinia = window.Pinia || (typeof Pinia !== 'undefined' ? Pinia : undefined);")
    parts.append("/* ---- pinia ---- */\n" + read(VENDOR / "pinia.iife.prod.js"))
    parts.append("window.ElementPlus = window.ElementPlus || (typeof ElementPlus !== 'undefined' ? ElementPlus : undefined);")
    parts.append("/* ---- element-plus ---- */\n" + read(VENDOR / "element-plus.full.min.js"))
    parts.append("window.ElementPlus = window.ElementPlus || (typeof ElementPlus !== 'undefined' ? ElementPlus : undefined);")

    # blueimp-md5 用 (this) 挂全局；注入上下文里 this 不一定指向 window，改为显式 window
    md5_src = read(VENDOR / "md5.min.js")
    md5_src = md5_src.replace("}(this);", "}(window);")
    parts.append("/* ---- md5 ---- */\n" + md5_src)
    parts.append("var md5 = window.md5; if (!md5) console.error('[满分助手] md5 依赖未就绪');")

    parts.append("/* ---- jquery ---- */\n" + read(VENDOR / "jquery.min.js"))
    # 站点自带 jQuery（nervous 框架 + mCustomScrollbar 等插件）依赖自己的 $，
    # 必须立刻 noConflict 让出全局，否则站点脚本会报 $(...).xxx is not a function
    parts.append("var __mf_jq = window.jQuery;")
    parts.append("try { __mf_jq = window.jQuery.noConflict(true); } catch (e) { console.error('[满分助手] jQuery noConflict 失败', e); }")
    us = read(USERSCRIPT)
    if "})(Vue, Pinia, ElementPlus, $, md5);" not in us:
        sys.exit("userscript 入口调用形式已变，请检查尾部 (Vue, Pinia, ElementPlus, $, md5)")
    # 传隔离后的 jQuery 实例：脚本内部只用参数 jquery，不碰全局 $
    us = us.replace("})(Vue, Pinia, ElementPlus, $, md5);",
                    "})(Vue, Pinia, ElementPlus, __mf_jq, md5);")

    # 站点非课程页（notice / noteyd 等）上报 "hosts is not iterable"，属 UI 显隐噪音，
    # 加守卫让它静默跳过，不影响课程页自动化
    guard_from = "function render() {\n\t\tfor (const [role, { host }] of hosts) {"
    guard_to = ("function render() {\n"
                "\t\tif (!(hosts instanceof Map)) { console.warn(\"[满分助手] hosts 未就绪，跳过 render\"); return; }\n"
                "\t\tfor (const [role, { host }] of hosts) {")
    if guard_from in us:
        us = us.replace(guard_from, guard_to)
    else:
        print("WARN: render 守卫未插入（源码缩进变化，跳过）")

    # onPageHide 里同样的非 Course 页噪音
    wait_from = "for (const [retry, owner] of waiting) owner.removeEventListener(HOSTS_CHANGED, retry);"
    wait_to = "if (waiting instanceof Map) for (const [retry, owner] of waiting) owner.removeEventListener(HOSTS_CHANGED, retry);"
    if wait_from in us:
        us = us.replace(wait_from, wait_to)

    # 面板文案跟着换成阿里云口径，避免看着 "DeepSeek API Key" 以为填错地方
    label_map = [
        ('label: "DeepSeek API Key"', 'label: "AI API Key（阿里云百炼 / DeepSeek 均可）"'),
        ('placeholder: "deepseek-chat"', 'placeholder: "deepseek-v4.1-flash"'),
        ('placeholder: "https://api.deepseek.com"',
         'placeholder: "https://dashscope.aliyuncs.com/compatible-mode/v1"'),
    ]
    for a, b in label_map:
        if a in us:
            us = us.replace(a, b)
        else:
            print("WARN: 文案未找到 -> %s" % a)

    parts.append("/* ---- userscript ---- */\n" + us)

    body = "\n".join(parts)
    out = BOOTSTRAP_WRAPPER_HEAD + body + BOOTSTRAP_WRAPPER_TAIL

    # 2026 版学习通作业页（/mooc2/work/dowork）结构全变，原脚本解析器只认旧 DOM。
    # 适配器必须放在 boot() 之外：userscript 在部分页面会抛异常（Vue/站点冲突），
    # 而 boot 的 try/catch 会连带后面的代码一起跳过。
    adapter = ROOT / "vendor" / "adapter-newdom.js"
    if adapter.exists():
        out += "\n/* ---- newdom answer adapter (独立作用域) ---- */\n" + adapter.read_text(encoding="utf-8")
    else:
        print("WARN: 缺少 vendor/adapter-newdom.js，新版作业页不会自动答题")

    OUT.write_text(out, encoding="utf-8")
    print("wrote %s (%.2f MB)" % (OUT, len(out.encode('utf-8')) / 1048576))


if __name__ == "__main__":
    main()