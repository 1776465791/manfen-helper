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
  var lastRun = 0;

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
  function hasEmptyInput() {
    var ins = document.querySelectorAll('.fill-blank-reply input, .question-inputbox-input, textarea');
    var empty = 0;
    for (var i = 0; i < ins.length; i++) {
      if (!(ins[i].offsetWidth || ins[i].offsetHeight)) continue;
      if (!String(ins[i].value || "").trim()) empty++;
    }
    return empty;
  }

  // 答题小结页有 <a class="btn">继续学习</a> —— 这是任务间跳转入口
  var lastNext = 0;
  var handledTask = "";   // 已处理过的任务标识（面包屑），同一任务只处理一次
  var MIN_GAP = 9000;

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

  // 任务标识：用面包屑（新视野… > Unit > 板块），不含动态内容（评论/时间），
  // 这样同一任务内页面变化不会被误判成新任务 —— 这是"死循环发评论"的根因
  function taskKey() {
    var crumb = document.querySelector('.ant-breadcrumb, [class*="breadcrumb"], [class*="Breadcrumb"]');
    var t = crumb ? (crumb.innerText || "") : (document.title || "");
    t = String(t).replace(/\s+/g, "");
    if (!t) {
      var h = document.querySelector('h1,h2,[class*="title"],[class*="Title"]');
      t = String((h && h.innerText) || "").replace(/\s+/g, "").slice(0, 80);
    }
    return t;
  }

  function isFinishedPage() {
    var txt = document.body ? String(document.body.innerText || "") : "";
    return /答题小结|提交时间|提交平均分|答题情况/.test(txt);
  }

  var attempts = {};        // taskKey -> 处理次数（防止死循环，同时允许卡住后重试一次）
  var MAX_ATTEMPTS = 2;
  var evalStart = 0;        // "评测中" 起始时间
  var submitRetried = 0;    // 评测超时后补点提交的次数

  function isEvaluating() {
    var spins = document.querySelectorAll(".ant-spin-spinning, [class*='ant-spin']");
    for (var i = 0; i < spins.length; i++) {
      if (!(spins[i].offsetWidth || spins[i].offsetHeight)) continue;
      if (/评测中|提交中|保存中/.test(String(spins[i].innerText || ""))) return true;
    }
    return false;
  }

  function pageSubmitBtn() {
    var list = document.querySelectorAll('a.btn, button, a[class*="btn"]');
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!(e.offsetWidth || e.offsetHeight)) continue;
      if (/提\s*交|交\s*卷/.test(String((e.innerText || "").trim()))) return e;
    }
    return null;
  }

  function tick() {
    var now = Date.now();

    // 0) 评测中：只等，超过 90 秒补点一次「提交」（首次点击可能被弹窗吞掉）
    if (isEvaluating()) {
      if (!evalStart) evalStart = now;
      if (now - evalStart > 90000 && submitRetried < 1) {
        submitRetried++;
        var sb = pageSubmitBtn();
        if (sb) { sb.click(); log2("评测超过 90s，重新点「提交」一次"); }
        else { log2("评测超过 90s，但页面上没有提交按钮，继续等"); }
      }
      return;
    }
    evalStart = 0;
    submitRetried = 0;

    // A) 小结页 / 已有「继续学习」→ 已完成，交给跳转，不去重做
    var nb = nextBtn();
    if (nb && now - lastNext > 15000) {
      lastNext = now;
      nb.click();
      log2("任务已完成 -> 点「" + (nb.innerText || "").trim() + "」进入下一个");
      handledTask = "";
      return;
    }
    if (isFinishedPage()) return;

    // B) 同一任务只处理一次（不按页面内容签名判断，避免评论刷新触发死循环）
    var key = taskKey();
    if (!key) return;
    if (key === handledTask) return;
    if (now - lastRun < MIN_GAP) return;
    if ((attempts[key] || 0) >= MAX_ATTEMPTS) {
      if ((attempts[key] || 0) === MAX_ATTEMPTS) {
        attempts[key] = MAX_ATTEMPTS + 1;
        log2("该任务已尝试 " + MAX_ATTEMPTS + " 次仍未完成，跳过（避免死循环）");
      }
      return;
    }

    lastRun = now;
    handledTask = key;
    attempts[key] = (attempts[key] || 0) + 1;
    setTimeout(function () {
      var btn = processBtn();
      if (!btn) { handledTask = ""; log2("面板未就绪，等下一轮"); return; }
      btn.click();
      log2("新任务 -> 处理当前页（本任务只处理一次）");
    }, 2500);
  }
  setInterval(tick, 5000);
  log2("已启动：内容页题目变化后会自动点「处理当前页」");
})();