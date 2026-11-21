/* ============================================================
 * 新版学习通作业/测验页答题适配器（2026 DOM）
 * 目标：/mooc-ans/mooc2/work/dowork、/mooc2/work/dowork、/work/doHomeWorkNew
 *
 * 2026 版结构：
 *   选择题  .questionLi[typename] > h3.mark_name 题干
 *           .answerBg[onclick=addChoice] 选项，字母在 span.num_option[data]
 *           选中后 aria-checked="true"，答案写进 input#answer{qid}
 *   填空题  <div class="Answer">
 *             <span class="tiankong">第1空</span>
 *             <div class="divText"><div class="textDIV">
 *               <div id="edui29" class="edui-editor">…<iframe id="ueditor_0">…
 *           每空一个 UEditor 富文本实例，普通 input 拿不到内容
 *           空数在 input[name=tiankongsize{qid}].value
 *   提交    a.completeBtn (submitValidate())
 *
 * 适配器独立走「解析 → 问 AI → 点选项 / 写 UEditor」，永不自动提交。
 * ============================================================ */
(function () {
  if (window.__mfNewdomAdapterRun) return;

  var TAG = "[满分助手·新版]";
  var running = false;
  var LOG = [];

  function isWorkPath() {
    var p = String(location.pathname || "").replace(/\/+$/, "");
    return /\/mooc2\/work\/dowork$/i.test(p) ||
           /\/work\/doHomeWorkNew$/i.test(p) ||
           /\/work\/selectWorkQuestionYiPiYue$/i.test(p);
  }

  function log(msg, kind) {
    var line = TAG + " " + msg;
    LOG.push(line);
    if (kind === "error") console.error(line);
    else console.log(line);
    paintStatus();
  }

  function cfg() {
    try { return window.GM_getValue ? (window.GM_getValue("config", {}) || {}) : {}; } catch (e) { return {}; }
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function chatUrl() {
    var c = cfg();
    var base = String(c.aiBaseUrl || "").replace(/\/+$/, "");
    if (!base) return "";
    return /\/chat\/completions$/i.test(base) ? base : base + "/chat/completions";
  }

  /* ===== 本地题库（自建，免费，不依赖任何付费接口） =====
   * 每题按「题干+选项」归一化成签名存 localStorage：命中直接复用，
   * 未命中走 AI，答对后写回。用得越久命中率越高，等于自己攒库。
   * 控制台入口：__mfQBankStats() / __mfQBankExport() / __mfQBankImport(json)
   */
  var QB_KEY = "mfsz:qbank";
  var QB_LIMIT = 5000;

  function qbLoad() {
    try { return JSON.parse(localStorage.getItem(QB_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function qbSave(db) {
    try { localStorage.setItem(QB_KEY, JSON.stringify(db)); } catch (e) {}
  }
  function normQ(q) {
    var s = String(q.stem || "") + "||" +
      (q.opts || []).map(function (o) { return (o.letter || "") + "." + (o.text || ""); }).join("|");
    return s.replace(/\s+/g, "").replace(/[（）()【】\[\]　,，.。:：;；"'“”]/g, "").toLowerCase();
  }
  function qhash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function qbGet(q) {
    var db = qbLoad(), k = qhash(normQ(q)), e = db[k];
    if (e && e.a) {
      e.hit = (e.hit || 0) + 1;
      e.t = Date.now();
      qbSave(db);
      return e;
    }
    return null;
  }
  function qbPut(q, ans) {
    if (!ans) return;
    var db = qbLoad(), k = qhash(normQ(q)), old = db[k];
    db[k] = { a: ans, t: Date.now(), hit: old ? (old.hit || 0) : 0, q: String(q.stem || "").slice(0, 100) };
    var keys = Object.keys(db);
    if (keys.length > QB_LIMIT) {
      keys.sort(function (a, b) { return (db[a].t || 0) - (db[b].t || 0); });
      keys.slice(0, keys.length - QB_LIMIT).forEach(function (x) { delete db[x]; });
    }
    qbSave(db);
  }

  window.__mfQBankStats = function () {
    var db = qbLoad(), keys = Object.keys(db);
    var hit = keys.reduce(function (n, k) { return n + (db[k].hit || 0); }, 0);
    return { entries: keys.length, totalHits: hit, limit: QB_LIMIT };
  };
  window.__mfQBankExport = function () { return JSON.stringify(qbLoad()); };
  window.__mfQBankImport = function (json) {
    try {
      var incoming = typeof json === "string" ? JSON.parse(json) : json;
      var db = qbLoad(), added = 0;
      Object.keys(incoming || {}).forEach(function (k) {
        if (!db[k] && incoming[k] && incoming[k].a) { db[k] = incoming[k]; added++; }
      });
      qbSave(db);
      return { added: added, total: Object.keys(db).length };
    } catch (e) { return { error: String(e.message || e) }; }
  };
  var SYSTEM_PROMPT =
    "你是中国高校课程作业答题助手。严格按用户给的选项/题型作答，只输出最终答案本身，" +
    "不要解释、不要复述题目。选择题只输出选项字母（多选连写如 ABD）；" +
    "判断题只输出「正确」或「错误」；填空题按空序输出每个空的答案，用 | 分隔，不要带序号；" +
    "简答题直接给要点短文。";

  async function askAI(userPrompt) {
    var c = cfg();
    var key = String(c.aiKey || "").trim();
    var url = chatUrl();
    if (!key || !url) throw new Error("AI 未配置（缺 Key 或接口地址）");
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, Math.max(15, Number(c.aiTimeout) || 90) * 1000);
    var started = Date.now();
    try {
      var res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
          model: c.aiModel || "deepseek-v4.1-flash",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
          stream: false,
          max_tokens: 800,
          temperature: 0.1,
        }),
        signal: ctrl.signal,
      });
      var txt = await res.text();
      if (!res.ok) throw new Error("HTTP " + res.status + " " + txt.slice(0, 120));
      var data = JSON.parse(txt);
      var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      return { text: String(content || "").trim(), ms: Date.now() - started };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- 解析 ---------- */

  function blankCount(el, qid) {
    var n = el.querySelector('input[name^="tiankongsize"]');
    var v = n ? Number(n.value) : 0;
    if (v > 0) return v;
    // 退路：数 "第N空" 标签
    return el.querySelectorAll(".tiankong").length || 0;
  }

  function parseOneEl(el) {
    if (!el) return null;
    {
      var type = el.getAttribute("typename") || "";
      var qid = String(el.id || "").replace(/^question/, "");
      var h3 = el.querySelector("h3.mark_name") || el.querySelector("h3");
      var stem = h3 ? (h3.innerText || h3.textContent || "") : "";
      stem = stem.replace(/^\s*\d+\s*[.、]\s*/, "")
                 .replace(/[（(]\s*(单选题|多选题|判断题|填空题|简答题|论述题|名词解释|计算题|其他)\s*[）)]/g, "")
                 .replace(/\s+/g, " ").trim();
      var optEls = el.querySelectorAll(".answerBg");
      var opts = [];
      for (var j = 0; j < optEls.length; j++) {
        var o = optEls[j];
        var letterEl = o.querySelector(".num_option");
        var letter = letterEl ? String(letterEl.getAttribute("data") || letterEl.innerText || "").trim() : "";
        var text = String(o.innerText || "").replace(/\s+/g, " ").trim();
        if (letter && text.indexOf(letter) === 0) text = text.slice(letter.length).trim();
        opts.push({ el: o, letter: letter, text: text });
      }
      // 多选题有时 .num_option 没有 data/文本，按位置补 A/B/C/D
      for (var p2 = 0; p2 < opts.length; p2++) {
        if (!opts[p2].letter) opts[p2].letter = String.fromCharCode(65 + p2);
      }
      return {
        el: el, qid: qid, type: type, stem: stem, opts: opts,
        blanks: /填空/.test(type) ? blankCount(el, qid) : 0,
      };
    }
  }

  function parseQuestions() {
    var nodes = document.querySelectorAll(".questionLi");
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var one = parseOneEl(nodes[i]);
      if (one) out.push(one);
    }
    return out;
  }

  function parseByQid(qid) {
    return parseOneEl(document.getElementById("question" + qid) || null);
  }

  function buildPrompt(q) {
    var lines = ["题型：" + (q.type || "未知"), "题目：" + q.stem];
    if (q.opts.length) {
      lines.push("选项：");
      q.opts.forEach(function (o) { lines.push((o.letter || "?") + ". " + o.text); });
      if (/多选/.test(q.type)) lines.push("（多选题，可能有多个正确选项，连写字母）");
      else if (/判断/.test(q.type)) lines.push("（判断题，输出 正确 或 错误）");
      else lines.push("（单选题，只输出一个字母）");
    } else if (/填空/.test(q.type)) {
      var n = q.blanks || 1;
      lines.push("（填空题，共 " + n + " 个空，按空序输出 " + n + " 个答案，用 | 分隔，只要答案词本身）");
    } else {
      lines.push("（简答/论述题，给 2-4 句要点）");
    }
    return lines.join("\n");
  }

  /* ---------- 选择/判断 ---------- */

  function clickOption(o) {
    o.el.click();
    return o.el.getAttribute("aria-checked") === "true";
  }

  function judgeMatch(opts, wantTrue) {
    var words = wantTrue ? ["正确", "对", "是", "√", "T", "true"] : ["错误", "错", "否", "×", "F", "false"];
    for (var i = 0; i < opts.length; i++) {
      var t = (opts[i].letter + " " + opts[i].text).toLowerCase();
      for (var k = 0; k < words.length; k++) {
        if (t.indexOf(String(words[k]).toLowerCase()) >= 0) return opts[i];
      }
    }
    return null;
  }

  /* ---------- 填空：UEditor ---------- */

  function editorBoxes(q) {
    var boxes = [];
    // UEditor 容器：id=eduiNN，内容在同容器 iframe 里
    var boxesEls = q.el.querySelectorAll('[id^="edui"], [class*="edui-editor"]');
    var seen = {};
    for (var i = 0; i < boxesEls.length; i++) {
      var box = boxesEls[i];
      var ifr = box.querySelector("iframe");
      if (!ifr || seen[ifr.id || i]) continue;
      seen[ifr.id || i] = 1;
      boxes.push({ kind: "ueditor", host: box, iframe: ifr });
    }
    if (boxes.length) return boxes;
    // 普通输入兜底
    var plain = q.el.querySelectorAll('input[type="text"], textarea');
    for (var k = 0; k < plain.length; k++) {
      if (!plain[k].disabled) boxes.push({ kind: "input", el: plain[k] });
    }
    return boxes;
  }

  function findUEByIframe(ifr) {
    try {
      var UE = window.UE;
      if (!UE || !UE.instants) return null;
      for (var k in UE.instants) {
        var ed = UE.instants[k];
        if (ed && ed.iframe && ed.iframe.id === ifr.id) return ed;
      }
    } catch (e) {}
    return null;
  }

  function setUEditor(box, text) {
    // 1) 官方实例：按 iframe.id 反查 UE.instants，setContent 最可靠
    try {
      var ed = findUEByIframe(box.iframe);
      if (ed && ed.setContent) {
        ed.setContent("<p>" + String(text).replace(/[<>&]/g, function (c) {
          return { "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c];
        }) + "</p>");
        if (ed.sync) { try { ed.sync(); } catch (e) {} }
        return "UEset:" + (ed.key || box.iframe.id);
      }
    } catch (e) {}
    // 2) 兜底：直接写 iframe 文档（UEditor 的 getContent 读的就是 body.innerHTML）
    try {
      var doc = box.iframe.contentDocument || (box.iframe.contentWindow && box.iframe.contentWindow.document);
      if (!doc || !doc.body) return "";
      doc.body.innerHTML = "";
      var p = doc.createElement("p");
      p.textContent = text;
      doc.body.appendChild(p);
      return "iframe:" + (box.iframe.id || "ok");
    } catch (e) {
      return "";
    }
  }

  function splitBlanks(answer, n) {
    var raw = String(answer || "").replace(/[\r\n]+/g, "|");
    var parts = raw.split(/[|｜;；]/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });
    if (parts.length === 1 && n > 1) {
      // AI 可能用 、 / , 分隔
      var alt = raw.split(/[、,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (alt.length > 1) parts = alt;
    }
    // 去掉 "第1空：" 之类前缀
    parts = parts.map(function (s) { return s.replace(/^第\s*\d+\s*空\s*[:：]?\s*/, "").trim(); });
    return parts;
  }

  function verifyBoxes(boxes) {
    var n = 0;
    boxes.forEach(function (b) {
      try {
        if (b.kind === "ueditor") {
          var ed = findUEByIframe(b.iframe);
          var c = ed ? String(ed.getContent()) : (b.iframe.contentDocument ? b.iframe.contentDocument.body.innerHTML : "");
          if (String(c).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim()) n++;
        } else if (b.el && String(b.el.value || "").trim()) n++;
      } catch (e) {}
    });
    return n;
  }

  async function fillBlank(q, answer) {
    // 多空题 / 靠下的题，UEditor 实例可能是懒初始化，写一次拿不到就重试
    try { q.el.scrollIntoView({ block: "center" }); } catch (e) {}
    var last = { ok: false, why: "没找到填空输入区" };
    for (var attempt = 0; attempt < 5; attempt++) {
      var boxes = editorBoxes(q);
      if (!boxes.length) { await sleep(900); continue; }
      var parts = splitBlanks(answer, q.blanks || boxes.length);
      if (!parts.length) return { ok: false, why: "AI 空答案" };
      var detail = [];
      for (var i = 0; i < boxes.length; i++) {
        var text = parts[i] != null ? parts[i] : (parts[0] || "");
        var b = boxes[i];
        if (b.kind === "ueditor") {
          var r = setUEditor(b, text);
          if (r) detail.push(r);
        } else {
          b.el.value = text;
          b.el.dispatchEvent(new Event("input", { bubbles: true }));
          b.el.dispatchEvent(new Event("change", { bubbles: true }));
          b.el.dispatchEvent(new Event("blur", { bubbles: true }));
          detail.push("input");
        }
      }
      await sleep(400);
      var okCount = verifyBoxes(boxes);
      last = { ok: okCount > 0, why: okCount + "/" + boxes.length + " 空[" + (attempt + 1) + "试] " + detail.join(",") };
      if (okCount >= boxes.length || okCount > 0) return last;
      await sleep(900);
    }
    return last;
  }

  function applyAnswer(q, raw) {
    var answer = String(raw || "").trim();
    if (!answer) return { ok: false, why: "AI 空回复" };

    if (q.opts.length) {
      if (/判断/.test(q.type)) {
        var wantTrue = /^(正确|对|是|√|t|true)/i.test(answer.replace(/[。.\s]/g, ""));
        var hit = judgeMatch(q.opts, wantTrue);
        if (!hit) return { ok: false, why: "判断题选项未匹配：" + answer };
        return { ok: clickOption(hit), why: hit.letter || "判断" };
      }
      var letters = (answer.toUpperCase().match(/[A-Z]/g) || []).join("");
      if (!letters) return { ok: false, why: "未解析出选项字母：" + answer.slice(0, 40) };
      var picked = [];
      for (var i = 0; i < q.opts.length; i++) {
        var o = q.opts[i];
        if (o.letter && letters.indexOf(o.letter.toUpperCase()) >= 0) {
          if (o.el.getAttribute("aria-checked") !== "true") clickOption(o);
          picked.push(o.letter);
        }
      }
      if (!picked.length) {
        // 字母对不上时按选项文本兜底（AI 可能直接回了选项内容）
        var norm = function (s) { return String(s).replace(/[\s，。、；：:"'（）()]/g, ""); };
        var ansNorm = norm(answer);
        for (var t2 = 0; t2 < q.opts.length; t2++) {
          var o2 = q.opts[t2];
          var ot = norm(o2.text);
          if (!ot) continue;
          if (ansNorm.indexOf(ot) >= 0 || (ot.length >= 4 && ansNorm.indexOf(ot.slice(0, 6)) >= 0)) {
            if (o2.el.getAttribute("aria-checked") !== "true") clickOption(o2);
            picked.push(o2.letter);
          }
        }
      }
      if (!picked.length) return { ok: false, why: "字母/文本都没匹配上：" + answer.slice(0, 40) };
      return { ok: true, why: picked.join("") };
    }

    if (/填空/.test(q.type)) return fillBlank(q, answer);

    // 简答：优先 UEditor，其次 textarea/contenteditable
    var boxes = editorBoxes(q);
    if (boxes.length) return fillBlank(q, answer);
    var box = q.el.querySelector("textarea") || q.el.querySelector("[contenteditable=true]");
    if (!box) return { ok: false, why: "没找到答题框" };
    if (box.isContentEditable) box.innerText = answer;
    else box.value = answer;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return { ok: true, why: "文本" };
  }

  function paintStatus() {
    var id = "mf-newdom-status";
    var box = document.getElementById(id);
    if (!box) {
      box = document.createElement("div");
      box.id = id;
      box.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483001;max-width:340px;" +
        "background:rgba(22,133,108,.94);color:#fff;font:12px/1.5 system-ui;padding:8px 11px;" +
        "border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.25);white-space:pre-wrap;";
      (document.body || document.documentElement).appendChild(box);
    }
    box.textContent = LOG.slice(-7).join("\n");
  }

  async function run() {
    if (running) return;
    running = true;
    try {
      var qs = [];
      for (var wait = 0; wait < 40; wait++) {
        qs = parseQuestions();
        if (qs.length) break;
        await sleep(500);
      }
      if (!qs.length) { log("没找到题目（.questionLi 为空），不做处理", "error"); return; }
      log("检测到新版作业页，共 " + qs.length + " 题，开始 AI 作答");

      var ok = 0, fail = 0;
      var qids = qs.map(function (x) { return x.qid; });
      for (var i = 0; i < qids.length; i++) {
        // 每次按 qid 取最新节点：学习通会重绘题目 DOM，旧引用会脱离文档（写入无效）
        var q = parseByQid(qids[i]) || qs[i];
        log("作答 " + (i + 1) + "/" + qids.length + "（" + (q.type || "?") + "）");
        try {
          var cached = qbGet(q);
          var r = cached ? { text: cached.a, ms: 0, cached: true } : await askAI(buildPrompt(q));
          var res = await applyAnswer(q, r.text);
          if (res.ok) {
            ok++;
            if (!cached) qbPut(q, r.text);
            log("  √ " + (i + 1) + " -> " + res.why +
              (cached ? "（本地题库命中，0ms）" : "（" + r.ms + "ms，已入库）"));
          }
          else { fail++; log("  × " + (i + 1) + " " + res.why, "error"); }
        } catch (e) {
          fail++;
          log("  × " + (i + 1) + " " + String(e.message || e).slice(0, 100), "error");
        }
        await sleep(400);
      }
      log("完成：成功 " + ok + "，失败 " + fail + "；已填入答案，未自动提交");
      log("核对无误后点页面「提交」；或控制台执行 __mfSubmitWork()");
      // 作业/考试提交不可撤销，适配器永不自动提交，只提供手动入口
    } finally {
      running = false;
    }
  }

  function boot() {
    if (window.__mfNewdomAdapterRun) return true;
    if (!isWorkPath()) return false;
    window.__mfNewdomAdapterRun = true;
    window.__mfAnswerNow = run;
    window.__mfSubmitWork = function () {
      var btn = document.querySelector("a.completeBtn") || document.querySelector(".completeBtn");
      if (!btn) { log("没找到提交按钮", "error"); return false; }
      btn.click();
      log("已点击提交");
      return true;
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { setTimeout(run, 2500); }, { once: true });
    } else {
      setTimeout(run, 2500);
    }
    return true;
  }

  if (!boot()) {
    var n = 0;
    var t = setInterval(function () {
      if (boot() || ++n > 120) clearInterval(t);
    }, 500);
  }
})();

/* ===== 考试页结构探测（只为定位 DOM，不答题） =====
 * 在线考试在 mooc1-api.chaoxing.com/exam-ans/exam/test/reVersionTestStartNew，
 * 结构可能和作业页不同，抓到一次结构就能补适配。
 */
(function () {
  var p = String(location.pathname || "");
  if (!/\/exam-ans\//.test(p)) return;
  var n = 0;
  var timer = setInterval(function () {
    if (++n > 40) { clearInterval(timer); return; }
    var stats = {
      url: p.slice(0, 60),
      questionLi: document.querySelectorAll(".questionLi").length,
      TiMu: document.querySelectorAll(".TiMu").length,
      mark_item: document.querySelectorAll(".mark_item").length,
      answerBg: document.querySelectorAll(".answerBg").length,
      textInput: document.querySelectorAll('input[type="text"], textarea').length,
      iframes: document.querySelectorAll("iframe").length,
      bodyCls: document.body ? String(document.body.className).slice(0, 40) : null,
    };
    if (stats.questionLi || stats.TiMu || stats.mark_item) {
      console.log("[满分助手·考试探测] " + JSON.stringify(stats));
      var first = document.querySelector(".questionLi, .TiMu, .mark_item");
      if (first) console.log("[满分助手·考试探测·结构] " + first.outerHTML.replace(/\s+/g, " ").slice(0, 700));
      clearInterval(timer);
    }
  }, 3000);
})();