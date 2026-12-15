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

      log("第 2 步：一键全选");
      click("一键全选", "一键全选");
      await sleep(800);
      var st2 = stats();
      log("已勾选 " + (st2 ? st2.checked : "?") + "/" + (st2 ? st2.total : "?") + " 个");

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