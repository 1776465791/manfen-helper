Option Explicit
Dim fso, sh, base, desktop, target, lnkPath, s
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")
base = fso.GetParentFolderName(WScript.ScriptFullName)
desktop = sh.SpecialFolders("Desktop")
target = base & "\一键启动.bat"
lnkPath = desktop & "\满分助手刷课.lnk"
Set s = sh.CreateShortcut(lnkPath)
s.TargetPath = target
s.WorkingDirectory = base
s.IconLocation = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe,0"
s.Description = "打开 Chrome 并注入满分助手（学习通刷课 / 自动答题）"
s.WindowStyle = 1
s.Save