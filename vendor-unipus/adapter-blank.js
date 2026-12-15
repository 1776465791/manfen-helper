/* ============================================================
 * U校园 填空题适配器（fill-blank-reply）
 *
 * 真实 DOM（2026-12 实测）：
 *   <div class="question-common-abs-question-container">
 *     <div class="question-wrap"> …题干 / 表格… </div>
 *     <div class="question-common-abs-reply">
 *       <div class="question-common-abs-scoop comp-scoop-reply fill-blank-reply">
 *         <span class="scoop-input-wrapper">
 *           <div class="comp-abs-input input-user-answer"><input></div>
 *
 * 上游脚本盯的是 .question-inputbox / textarea / contenteditable，
 * 这套 .fill-blank-reply 里的裸 <input>（无 type）它没覆盖，于是"识别不了填哪里"。
 * 实测：往这些 input 写值可以保留（React 受控但原生 setter + input 事件生效）。
 * ============================================================ */
(function () {
  if (window.__unipusBlankAdapter) return;
  window.__unipusBlankAdapter = true;

  var TAG = "[U校园·填空适配]";
  var running = false;

  function log(m) { console.log(TAG + " " + m); }

  function cfg() {
    try { return window.GM_getValue ? (window.GM_getValue("unipus.config.v1", {}) || {}) : {}; } catch (e) { return {}; }
  }
  function chatUrl() {
    var c = cfg();
    var b = String(c.base_url || "").replace(/\/+$/, "");
    if (!b) return "";
    return /\/chat\/completions$/i.test(b) ? b : b + "/chat/completions";
  }
  function ready() {
    var c = cfg();
    return !!(String(c.api_key || "").trim() && String(c.model || "").trim() && chatUrl());
  }

  async function ask(prompt) {
    var c = cfg();
    var key = String(c.api_key || "").trim();
    var url = chatUrl();
    if (!key || !url) throw new Error("AI 未配置（base_url / api_key / model 三者都要有）");
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    try {
      var r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
          model: c.model,
          messages: [
            { role: "system", content: "你是英语课程答题助手。只输出答案本身，多个空用 | 分隔，不要解释、不要编号。" },
            { role: "user", content: prompt },
          ],
          stream: false, max_tokens: 900, temperature: 0.1,
        }),
        signal: ctrl.signal,
      });
      var txt = await r.text();
      if (!r.ok) throw new Error("HTTP " + r.status + " " + txt.slice(0, 120));
      return JSON.parse(txt).choices[0].message.content.trim();
    } finally { clearTimeout(timer); }
  }

  function setVal(el, v) {
    var old = el.value;
    try {
      var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var d = Object.getOwnPropertyDescriptor(proto, "value");
      if (d && d.set) d.set.call(el, v); else el.value = v;
    } catch (e) { try { el.value = v; } catch (e2) { return false; } }
    if (el._valueTracker && el._valueTracker.setValue) { try { el._valueTracker.setValue(old); } catch (e) {} }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    return el.value === v;
  }

  function blocks() {
    var out = [];
    var replies = document.querySelectorAll(".fill-blank-reply");
    for (var i = 0; i < replies.length; i++) {
      var reply = replies[i];
      var inputs = Array.prototype.filter.call(
        reply.querySelectorAll('input:not([type=hidden]), textarea, [contenteditable="true"]'),
        function (el) { return el.offsetWidth || el.offsetHeight || el.getClientRects().length; }
      );
      if (!inputs.length) continue;
      var root = reply.closest(".question-common-abs-question-container") || reply.closest(".question-wrap") || reply.parentElement;
      var qtext = String((root && root.innerText) || "").replace(/\s+/g, " ").trim();
      out.push({ reply: reply, root: root, inputs: inputs, qtext: qtext });
    }
    return out;
  }

  // 量表题（1..7 打分）题干里带 "1 = Strongly disagree"，此时要求输出数字
  function isScale(qtext) {
    return /\b1\s*=\s*(Strongly|Not|Very)\b/i.test(qtext) || /\bscale\b/i.test(qtext);
  }

  function buildPrompt(b, idx, total) {
    var n = b.inputs.length;
    var lines = ["题目（第 " + (idx + 1) + "/" + total + " 组）：", b.qtext.slice(0, 1200), ""];
    if (isScale(b.qtext)) {
      lines.push("这是评分量表题，共 " + n + " 条陈述，每条从选项里选一个分值。");
      lines.push("请对每条给出一个数字分值，按陈述顺序用 | 分隔，共 " + n + " 个。");
    } else {
      lines.push("这题有 " + n + " 个空，请按顺序给出 " + n + " 个答案，用 | 分隔。");
      lines.push("如果是选词/短语填空，只输出要填的词或短语本身。");
    }
    return lines.join("\n");
  }

  function splitAns(ans, n) {
    var parts = String(ans || "").split(/[|｜]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length === 1 && n > 1) {
      var alt = String(ans).split(/[、,，;；\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (alt.length >= n) parts = alt;
    }
    if (isScaleFromParts(parts)) {
      var nums = String(ans).match(/\b[1-7]\b/g);
      if (nums && nums.length >= n) parts = nums;
    }
    return parts;
  }
  function isScaleFromParts(parts) {
    return parts.length && parts.every(function (p) { return /^[1-7]$/.test(p); });
  }

  async function run(force) {
    if (running) return { skipped: "running" };
    running = true;
    try {
      var list = blocks();
      if (!list.length) { log("本页没有 .fill-blank-reply 填空块"); return { blocks: 0 }; }
      if (!ready()) { log("AI 未配置，先在工作台设置里填 base_url / api_key / model"); return { error: "no-ai" }; }

      log("发现 " + list.length + " 个填空块，共 " + list.reduce(function (a, b) { return a + b.inputs.length; }, 0) + " 空");
      var ok = 0, fail = 0;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        // force=false 时跳过已填过的组
        var filled = b.inputs.filter(function (el) { return String(el.value || "").trim(); }).length;
        if (!force && filled === b.inputs.length) { log("第 " + (i + 1) + " 组已填满，跳过"); continue; }
        try {
          var ans = await ask(buildPrompt(b, i, list.length));
          var parts = splitAns(ans, b.inputs.length);
          var wrote = 0;
          for (var k = 0; k < b.inputs.length; k++) {
            var v = parts[k] != null ? parts[k] : (parts[0] || "");
            if (!v) continue;
            if (setVal(b.inputs[k], v)) wrote++;
          }
          if (wrote) { ok++; log("第 " + (i + 1) + " 组填入 " + wrote + "/" + b.inputs.length + " 空 -> " + parts.slice(0, b.inputs.length).join(" | ")); }
          else { fail++; log("第 " + (i + 1) + " 组写入 0 空（AI 返回：" + String(ans).slice(0, 60) + "）"); }
        } catch (e) {
          fail++;
          log("第 " + (i + 1) + " 组失败：" + String(e.message || e).slice(0, 100));
        }
      }
      log("完成：成功 " + ok + " 组，失败 " + fail + " 组");
      return { ok: ok, fail: fail };
    } finally { running = false; }
  }

  window.__unipusFillBlank = function () { return run(true); };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("填空：填充当前页", function () { run(true); });
  } catch (e) {}

  // 自动：页面出现未填的填空块时，等 3 秒自动跑一次（只跑一次，避免和上游抢）
  var autoDone = false;
  setTimeout(function () {
    if (autoDone) return;
    var list = blocks();
    if (!list.length) return;
    var need = list.some(function (b) { return b.inputs.some(function (el) { return !String(el.value || "").trim(); }); });
    if (need) { autoDone = true; log("检测到未填写的填空块，自动处理"); run(false); }
  }, 3000);
  console.log(TAG + " 已就绪：__unipusFillBlank() 或面板菜单「填空：填充当前页」");
})();