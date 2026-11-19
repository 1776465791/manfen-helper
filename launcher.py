#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""满分助手 · 本机部署启动器

用真实 Chrome + 持久化 profile 打开网课站点，自动把「满分助手 2.2.4」注入每个页面。
你只需要在弹出的浏览器里扫码/账号登录，脚本自己接管刷课、答题、跳章。

用法:
  python launcher.py                 # 默认打开学习通登录页
  python launcher.py --url <URL>     # 打开指定课程/登录页
  python launcher.py --profile D:\x  # 指定 profile 目录
  python launcher.py --no-inject     # 只开浏览器，不注入脚本（排查用）
"""
import argparse
import pathlib
import sys
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent
BOOTSTRAP = ROOT / "vendor" / "bootstrap.js"
DEFAULT_PROFILE = ROOT / "browser-profile"
DEFAULT_URL = "https://i.chaoxing.com/base"

CHROME_CANDIDATES = [
    r"C:\Users\%s\AppData\Local\Google\Chrome\Application\chrome.exe" % pathlib.Path.home().name,
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]

LAUNCH_ARGS = [
    "--disable-web-security",                 # GM_xmlhttpRequest shim 需要跨域（题库/AI 接口）
    "--disable-features=IsolateOrigins,site-per-process",
    "--allow-running-insecure-content",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-blink-features=AutomationControlled",
]


def find_browser():
    for p in CHROME_CANDIDATES:
        if pathlib.Path(p).exists():
            return p
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--profile", default=str(DEFAULT_PROFILE))
    ap.add_argument("--no-inject", action="store_true")
    ap.add_argument("--headless", action="store_true")
    args = ap.parse_args()

    if not args.no_inject and not BOOTSTRAP.exists():
        sys.exit("缺少 vendor/bootstrap.js，先执行: python build_bootstrap.py")

    exe = find_browser()
    pathlib.Path(args.profile).mkdir(parents=True, exist_ok=True)

    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        kwargs = dict(
            user_data_dir=args.profile,
            headless=args.headless,
            args=LAUNCH_ARGS,
            ignore_default_args=["--enable-automation", "--disable-extensions"],
            viewport=None,
            no_viewport=True,
        )
        if exe:
            kwargs["executable_path"] = exe
        else:
            kwargs["channel"] = "chromium"

        ctx = p.chromium.launch_persistent_context(**kwargs)
        if not args.no_inject:
            ctx.add_init_script(path=str(BOOTSTRAP))

        # 让每个新页面都打印脚本日志 / 报错
        def wire(page):
            page.on("console", lambda m: print("  [page]", m.text) if "[满分助手]" in (m.text or "") else None)
            page.on("pageerror", lambda e: print("  [pageerror]", str(e).splitlines()[0][:200]))

        for pg in ctx.pages:
            wire(pg)
        ctx.on("page", wire)

        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(args.url, wait_until="domcontentloaded", timeout=90000)

        print("=" * 68)
        print("浏览器已启动，profile:", args.profile)
        print("注入脚本:", "已启用 (满分助手 2.2.4 + AI 答题)" if not args.no_inject else "已关闭")
        print("下一步：在这个窗口里登录网课平台 -> 进入课程章节页")
        print("右侧/右下角出现「满分助手」悬浮按钮后，点开设置好（AI Key / 自动切换 / 自动提交）再点开始。")
        print("登录状态会保存在上面的 profile 里，下次启动免登录。")
        print("关闭浏览器窗口即退出；终端保持打开可看到脚本日志。")
        print("=" * 68)

        stop = threading.Event()
        try:
            while not stop.is_set():
                time.sleep(0.5)
                if not ctx.pages:
                    break
        except KeyboardInterrupt:
            pass
        finally:
            try:
                ctx.close()
            except Exception:
                pass


if __name__ == "__main__":
    main()