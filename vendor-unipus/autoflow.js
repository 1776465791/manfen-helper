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
 * 内容页自驱 v2（可跳过）
 *
 * ucontent 是新标签页，和 uai 没有父子关系，上游的 postMessage(parent)
 * 批量通道在这里断掉 —— 表现就是「批量勾选后跳到题目页就不管用了」。
 * 所以内容页自己驱动：检测新任务 -> 点「处理当前页」-> 完成页点「继续学习」。
 *
 * v2 补掉的两个死等点（2026-12-15 实测）：
 *  1) 写作/翻译题走 Iwrite 评测，点「提交」会弹「本单元仅记录第一次作答的得分，
 *     确定提交吗？」，没人点「确定」-> 一直 评测中 -> 永不前进。
 *     现每轮先扫这个 ant-modal，自动点「确定」。
 *  2) 前端轮询 grade/content 拿到 GradeStatus:0 就不再变化（服务端评测不返回），
 *     spinner 永远转。旧逻辑 `if (isEvaluating()) return;` 直接死等。
 *     现给硬超时（默认 90s），超时后点左侧目录的下一个节点，直接跳过本题。
 *
 * 可调：__unipusSetStuckMs(60000)  或 localStorage['unipus:autoflow.v2']
 * 手动：__unipusSkipTask() 立即跳过当前题
 * ------------------------------------------------------------ */
(function () {
  if (!/ucontent\.unipus\.cn$/i.test(location.hostname)) return;
  if (window.__unipusContentDriver) return;
  window.__unipusContentDriver = true;

  var TAG2 = "[U校园·内容页自驱]";

  /* ---------- 可调参数 ---------- */
  var DEF = {
    stuckMs: 15000,      // 评测中超过这么久 -> 重新点提交；再不行就跳过本题
    submitRetries: 2,    // 卡住时最多补点几次「提交」
    minGapMs: 9000,      // 两次「处理当前页」的最小间隔
    maxAttempts: 2,      // 同一任务最多处理几次
    navWaitMs: 6000,     // 点目录跳转后等页面切换的时间
    evalSubmitAfterMs: 20000 // 评测中多久后补点提交
  };
  var C = (function () {
    var d = {}, k;
    for (k in DEF) d[k] = DEF[k];
    try {
      var raw = localStorage.getItem("unipus:autoflow.v2");
      if (raw) {
        var o = JSON.parse(raw) || {};
        for (k in o) if (o[k] != null && o[k] !== "") d[k] = Number(o[k]) || d[k];
      }
    } catch (e) {}
    return d;
  })();
  window.__unipusAutoFlowCfg = C;
  window.__unipusSetStuckMs = function (ms) {
    C.stuckMs = Math.max(15000, Number(ms) || DEF.stuckMs);
    try { localStorage.setItem("unipus:autoflow.v2", JSON.stringify(C)); } catch (e) {}
    log2("评测卡死阈值 = " + Math.round(C.stuckMs / 1000) + "s");
    return C.stuckMs;
  };

  function log2(m) { console.log(TAG2 + " " + m); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function vis(e) { return !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length)); }
  function txt(e) { return String((e && e.innerText) || "").replace(/\s+/g, " ").trim(); }
  function shadow2() {
    var h = document.getElementById("unipus-ai-helper-host");
    return h && h.shadowRoot ? h.shadowRoot : null;
  }

  /* ---------- 状态 ---------- */
  var handledTask = "";     // 已处理过的任务标识（面包屑），同一任务只处理一次
  var attempts = {};        // taskKey -> 处理次数
  var lastRun = 0, lastNext = 0, lastSkip = 0, lastSubmit = 0, lastModal = 0, navAt = 0;
  var evalSince = 0, retries = 0;
  var skipped = {};         // taskKey -> 跳过原因（同一任务只跳一次，避免反复刷）

  /* ---------- 面板按钮 ---------- */
  function panelBtn(re) {
    var s = shadow2();
    if (!s) return null;
    return Array.prototype.find.call(s.querySelectorAll("button"), function (b) {
      return re.test(txt(b));
    }) || null;
  }
  function processBtn() { return panelBtn(/处理当前页/); }

  /* ---------- 页面上的按钮 ---------- */
  function pageSubmitBtn() {
    var list = document.querySelectorAll("a.btn, button, a[class*='btn']");
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!vis(e)) continue;
      if (/提\s*交|交\s*卷/.test(txt(e))) return e;
    }
    return null;
  }
  function nextBtn() {
    var list = document.querySelectorAll("a.btn, a[class*='btn'], button, [role='button']");
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!vis(e)) continue;
      if (/^(继续学习|下一题|下一个|下一节)$/.test(txt(e))) return e;
    }
    return null;
  }

  /* ---------- 提交确认弹窗：真正卡死一切的那一步 ---------- */
  function confirmModal() {
    var now = Date.now();
    if (now - lastModal < 3000) return false;
    var modals = document.querySelectorAll(".ant-modal, .ant-modal-confirm, [role='dialog']");
    for (var i = 0; i < modals.length; i++) {
      var m = modals[i];
      if (!vis(m)) continue;
      var body = txt(m);
      if (!/确定提交|仅记录第一次|提交吗|确认提交/.test(body)) continue;
      var btns = m.querySelectorAll("button, .ant-btn, a");
      for (var j = 0; j < btns.length; j++) {
        if (!vis(btns[j])) continue;
        if (/^确\s*定$|^确\s*认$|^好$/.test(txt(btns[j]))) {
          lastModal = now;
          btns[j].click();
          log2("已点「确定」确认提交弹窗");
          return true;
        }
      }
    }
    return false;
  }

  /* ---------- 状态判断 ---------- */
  function isEvaluating() {
    var spins = document.querySelectorAll(".ant-spin-spinning, [class*='ant-spin']");
    for (var i = 0; i < spins.length; i++) {
      if (!vis(spins[i])) continue;
      if (/评测中|提交中|保存中/.test(txt(spins[i]))) return true;
    }
    return false;
  }
  function isFinishedPage() {
    var t = document.body ? String(document.body.innerText || "") : "";
    return /答题小结|提交时间|提交平均分|答题情况/.test(t);
  }
  function hasEmptyInput() {
    var ins = document.querySelectorAll('.fill-blank-reply input, .question-inputbox-input, textarea');
    var empty = 0;
    for (var i = 0; i < ins.length; i++) {
      if (!vis(ins[i])) continue;
      if (!String(ins[i].value || "").trim()) empty++;
    }
    return empty;
  }

  /* ---------- 任务标识 / 目录跳转 ---------- */
  function crumbLast() {
    var crumb = document.querySelector('.ant-breadcrumb, [class*="breadcrumb"], [class*="Breadcrumb"]');
    if (!crumb) return "";
    var links = crumb.querySelectorAll("a, .ant-breadcrumb-link, span");
    var last = "";
    for (var i = 0; i < links.length; i++) {
      var t = txt(links[i]);
      if (t && !/^[>\/·]+$/.test(t)) last = t;
    }
    return last.replace(/\s+/g, "");
  }
  function taskKey() {
    var crumb = document.querySelector('.ant-breadcrumb, [class*="breadcrumb"], [class*="Breadcrumb"]');
    var t = crumb ? txt(crumb) : (document.title || "");
    t = String(t).replace(/\s+/g, "");
    if (!t) {
      var h = document.querySelector("h1,h2,[class*='title'],[class*='Title']");
      t = String((h && h.innerText) || "").replace(/\s+/g, "").slice(0, 80);
    }
    return t;
  }
  function nodeName(n) {
    var e = n.querySelector(".pc-menu-node-name") || n;
    return txt(e).replace(/\s+/g, "");
  }

  // 点左侧目录的下一个节点 —— 这是唯一可靠的「跳过本题」通道
  function skipToNextNode(reason) {
    var shown = document.querySelector(".pc-slier-menu-container.show");
    var scope = shown || document;
    var shownNodes = Array.prototype.slice.call(scope.querySelectorAll(".pc-slider-menu-micro"));
    if (!shownNodes.length) { log2("没找到左侧目录，无法跳过（" + reason + "）"); return false; }

    var want = crumbLast();
    var cur = null;
    for (var i = 0; i < shownNodes.length; i++) {
      if (nodeName(shownNodes[i]) === want) { cur = shownNodes[i]; break; }
    }

    var all = Array.prototype.slice.call(document.querySelectorAll(".pc-slider-menu-micro"));
    var idx = cur ? all.indexOf(cur) : -1;
    var next = idx >= 0 ? all[idx + 1] : null;

    // 本单元最后一个 -> 下一个单元的第一个
    if (!next && shown) {
      var containers = Array.prototype.slice.call(document.querySelectorAll(".pc-slier-menu-container"));
      var nc = containers[containers.indexOf(shown) + 1];
      next = nc ? nc.querySelector(".pc-slider-menu-micro") : null;
    }
    if (!next) { log2("已经是最后一个任务，无法继续跳（" + reason + "）"); return false; }

    var target = next.querySelector(".pc-menu-node-name") || next;
    var before = crumbLast();
    target.click();
    navAt = Date.now();
    handledTask = "";
    log2("跳过「" + (want || "当前题") + "」（" + reason + "）-> 下一个：" + nodeName(next));

    // 4.5s 后校验是否真的切走了；没切走就补一枪 pointer 事件
    setTimeout(function () {
      if (crumbLast() === before) {
        try {
          ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (ev) {
            target.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window }));
          });
          log2("目录点击没生效，已补发鼠标事件重试：" + nodeName(next));
        } catch (e) { log2("补发点击失败：" + String(e)); }
      }
    }, 4500);
    return true;
  }
  window.__unipusSkipTask = function () { return skipToNextNode("手动跳过"); };

  /* ---------- 主循环 ---------- */
  function tick() {
    var now = Date.now();
    if (now - navAt < C.navWaitMs) return;      // 刚点过目录，等它切页

    // 0) 提交确认弹窗：先点掉，否则一直「评测中」
    if (confirmModal()) return;

    // 1) 评测中
    if (isEvaluating()) {
      if (!evalSince) { evalSince = now; retries = 0; }

      // 1a) 页面上还有空的作答框 -> 说明根本没填，别傻等
      if (hasEmptyInput() > 0 && now - lastRun > C.minGapMs) {
        var pb = processBtn();
        if (pb) { pb.click(); lastRun = now; log2("评测中但仍有空作答框 -> 重新点「处理当前页」"); return; }
      }

      // 1b) 卡太久：补点「提交」（会弹出确认框，下一轮自动确定）
      if (now - evalSince > C.evalSubmitAfterMs && retries < C.submitRetries && now - lastSubmit > 20000) {
        var sb = pageSubmitBtn();
        if (sb) { sb.click(); lastSubmit = now; retries++; log2("评测超过 " + Math.round((now - evalSince) / 1000) + "s，补点「提交」（第 " + retries + " 次）"); return; }
      }

      // 1c) 还是不动 -> 硬超时，跳过本题
      if (now - evalSince > C.stuckMs && now - lastSkip > 15000) {
        var key0 = taskKey();
        if (key0) skipped[key0] = "评测卡死";
        lastSkip = now;
        evalSince = 0; retries = 0;
        if (!skipToNextNode("评测中超过 " + Math.round(C.stuckMs / 1000) + "s")) {
          log2("跳不过去，先点「停止处理」收手，避免死循环");
          var stop = panelBtn(/停止处理/);
          if (stop) stop.click();
        }
        return;
      }
      return;
    }
    evalSince = 0; retries = 0;

    // 2) 完成页 / 有「继续学习」-> 进下一题
    var nb = nextBtn();
    if (nb && now - lastNext > 15000) {
      lastNext = now;
      navAt = now;
      nb.click();
      log2("任务已完成 -> 点「" + txt(nb) + "」进入下一个");
      handledTask = "";
      return;
    }
    if (isFinishedPage()) return;

    // 3) 正常答题页
    var key = taskKey();
    if (!key) return;
    if (skipped[key]) return;                 // 已判定跳过的题：不再碰
    if (key === handledTask) return;
    if (now - lastRun < C.minGapMs) return;

    if ((attempts[key] || 0) >= C.maxAttempts) {
      if (now - lastSkip > 15000) {
        lastSkip = now;
        skipped[key] = "多次处理未完成";
        skipToNextNode("已处理 " + C.maxAttempts + " 次仍未完成");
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
      log2("新任务 -> 处理当前页（第 " + attempts[key] + " 次）");
    }, 2500);
  }

  setInterval(tick, 4000);
  log2("已启动 v2：处理当前页 / 自动确认提交弹窗 / 评测卡死 " +
    Math.round(C.stuckMs / 1000) + "s 后跳过本题（__unipusSkipTask() 可手动跳过）");
})();
