/* ============================================================
 * U校园 自动连做（一键批量）
 *
 * 上游工作台其实已经内置了「扫描全部 → 一键全选 → 批量处理勾选」的批量能力，
 * 做完一题会自动切下一个任务；只是要手动点三下。这里把它包成一条命令：
 *   控制台 __unipusAutoFlow()  或  面板菜单「连做：扫描全部并批量处理」
 *
 * 面板在 #unipus-ai-helper-host 的 shadowRoot 里，所有按钮都要从 shadowRoot 取。
 * ============================================================ */
(function () {
  if (window.__unipusAutoFlowReady) return;
  window.__unipusAutoFlowReady = true;

  var TAG = "[U校园·连做]";
  var HOST_ID = "unipus-ai-helper-host";
  var running = false;

  function log(m) { console.log(TAG + " " + m); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function shadow() {
    var h = document.getElementById(HOST_ID);
    return h && h.shadowRoot ? h.shadowRoot : null;
  }

  function findBtn(pattern) {
    var s = shadow();
    if (!s) return null;
    var re = new RegExp(pattern);
    return Array.prototype.find.call(s.querySelectorAll("button"), function (b) {
      return re.test(String((b.innerText || "").trim()));
    }) || null;
  }

  function click(pattern, label) {
    var b = findBtn(pattern);
    if (!b) { log("没找到按钮「" + label + "」"); return false; }
    b.click();
    log("已点击「" + label + "」");
    return true;
  }

  // 只勾未完成任务：label.uph-task 里 class 带 is-todo/is-doing 的是未完成，
  // is-done/is-finish/is-complete 或文本含「已完成」的是已完成
  function checkUndone() {
    var s = shadow();
    if (!s) return { checked: 0, skippedDone: 0 };
    var rows = s.querySelectorAll("label.uph-task, [class*='uph-task']");
    var checked = 0, skippedDone = 0;
    Array.prototype.forEach.call(rows, function (row) {
      var cb = row.querySelector('input[type="checkbox"]');
      if (!cb) return;
      var cls = String(row.className || "");
      var txt = String(row.innerText || "");
      var done = /is-done|is-finished|is-complete|is-passed/i.test(cls) || /已完成/.test(txt);
      if (done) {
        if (cb.checked) { cb.click(); }
        skippedDone++;
        return;
      }
      if (!cb.checked) { cb.click(); }
      checked++;
    });
    return { checked: checked, skippedDone: skippedDone };
  }

  function stats() {
    var s = shadow();
    if (!s) return null;
    var boxes = Array.prototype.slice.call(s.querySelectorAll('input[type="checkbox"]'));
    return { total: boxes.length, checked: boxes.filter(function (b) { return b.checked; }).length };
  }

  async function run(opts) {
    opts = opts || {};
    if (running) { log("已经在跑了"); return { skipped: true }; }
    running = true;
    try {
      if (!shadow()) { log("面板还没出来：先点开工作台（或刷新页面）"); return { err: "no-panel" }; }

      log("第 1 步：扫描全部任务");
      if (!click("扫描全部", "扫描全部")) return { err: "no-scan" };
      for (var i = 0; i < 10; i++) {
        await sleep(1000);
        var st = stats();
        if (st && st.total > 0) { log("扫描到 " + st.total + " 个任务"); break; }
      }

      // 第 2 步：勾选策略
      //  a) 用户已经手动勾过 → 尊重他的选择，不再动复选框
      //  b) 没勾过 → 只勾「未完成」的任务，已完成的绝对不碰（避免重做）
      var st2 = stats();
      var preChecked = st2 ? st2.checked : 0;
      var preTotal = st2 ? st2.total : 0;

      if (preChecked > 0 && preChecked < preTotal) {
        log("第 2 步：检测到你已手动勾选 " + preChecked + "/" + preTotal + " 个，按你的选择批量处理");
      } else {
        log("第 2 步：按状态勾选未完成任务（跳过已完成）");
        var marked = checkUndone();
        log("已勾选未完成 " + marked.checked + " 个，取消勾选已完成 " + marked.skippedDone + " 个");
        st2 = stats();
      }

      log("第 3 步：批量处理勾选（之后由工作台自动切下一题）");
      if (!click("批量处理勾选", "批量处理勾选")) return { err: "no-batch" };

      await sleep(2500);
      log("已启动。工作台会按顺序处理，做完一题自动跳下一个；随时可以点「停止处理」");
      return { ok: true, tasks: st2 ? st2.total : null };
    } finally {
      running = false;
    }
  }

  window.__unipusAutoFlow = function () { return run(); };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("连做：扫描全部并批量处理", function () { run(); });
  } catch (e) {}

  console.log(TAG + " 已就绪：__unipusAutoFlow() 或面板菜单「连做：扫描全部并批量处理」");
})();
/* ------------------------------------------------------------
 * 内容页自驱：ucontent 是新标签页，和 uai 没有父子关系，
 * 上游的 postMessage(parent) 批量通道在这里断掉 —— 表现就是
 * "批量勾选后跳到题目页就不管用了"。
 * 这里让内容页自己检测题目变化并主动点「处理当前页」，不依赖父窗口。
 * ------------------------------------------------------------ */
(function () {
  if (!/ucontent\.unipus\.cn$/i.test(location.hostname)) return;
  if (window.__unipusContentDriver) return;
  window.__unipusContentDriver = true;

  var TAG2 = "[U校园·内容页自驱]";
  var lastSig = "";
  var lastRun = 0;
  var MIN_GAP = 8000;

  function log2(m) { console.log(TAG2 + " " + m); }
  function shadow2() {
    var h = document.getElementById("unipus-ai-helper-host");
    return h && h.shadowRoot ? h.shadowRoot : null;
  }
  function processBtn() {
    var s = shadow2();
    if (!s) return null;
    return Array.prototype.find.call(s.querySelectorAll("button"), function (b) {
      return /处理当前页/.test(String((b.innerText || "").trim()));
    }) || null;
  }
  function sig() {
    var t = String(document.body.innerText || "").replace(/\s+/g, "");
    return t.length + "|" + t.slice(0, 80);
  }
  function hasEmptyInput() {
    var ins = document.querySelectorAll('.fill-blank-reply input, .question-inputbox-input, textarea');
    var empty = 0;
    for (var i = 0; i < ins.length; i++) {
      if (!(ins[i].offsetWidth || ins[i].offsetHeight)) continue;
      if (!String(ins[i].value || "").trim()) empty++;
    }
    return empty;
  }

  // 答题小结页有 <a class="btn">继续学习</a> —— 这就是"下一题"入口
  var lastNext = 0;
  function nextBtn() {
    var list = document.querySelectorAll('a.btn, a[class*="btn"], button, [role="button"]');
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!(e.offsetWidth || e.offsetHeight)) continue;
      var txt = String((e.innerText || "").trim());
      if (/^(继续学习|下一题|下一个|下一节)$/.test(txt)) return e;
    }
    return null;
  }

  function tick() {
    var now = Date.now();

    // A) 已完成：出现「继续学习」→ 直接进下一个任务
    var nb = nextBtn();
    if (nb && now - lastNext > 12000) {
      lastNext = now;
      nb.click();
      log2("任务已完成 -> 点击「" + (nb.innerText || "").trim() + "」进入下一个");
      lastSig = "";
      return;
    }

    // B) 未完成：题目变化才处理
    var s = sig();
    if (s === lastSig) return;
    if (now - lastRun < MIN_GAP) return;
    lastSig = s;

    // 等一小会儿让题目渲染完
    setTimeout(function () {
      var btn = processBtn();
      if (!btn) { log2("面板未就绪，跳过本次（题目已变化，等下一轮）"); lastSig = ""; return; }
      var empty = hasEmptyInput();
      lastRun = Date.now();
      btn.click();
      log2("题目变化 -> 已点击「处理当前页」（未填输入框 " + empty + " 个）");
    }, 2500);
  }

  setInterval(tick, 5000);
  log2("已启动：内容页题目变化后会自动点「处理当前页」");
})();