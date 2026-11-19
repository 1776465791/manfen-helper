Option Explicit
' Create a desktop shortcut to the launcher (ASCII-only file, Chinese name built with ChrW)
Dim fso, sh, base, desktop, lnkPath, target, nm, desc, s
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")
base = fso.GetParentFolderName(WScript.ScriptFullName)
desktop = sh.SpecialFolders("Desktop")
nm = ChrW(28385) & ChrW(20998) & ChrW(21161) & ChrW(25163) & ChrW(21047) & ChrW(35838)
desc = ChrW(25171) & ChrW(24320) & " Chrome + Manfen Helper"
lnkPath = desktop & "\" & nm & ".lnk"
If fso.FileExists(lnkPath) Then WScript.Quit 0
target = base & "\" & ChrW(19968) & ChrW(38190) & ChrW(21551) & ChrW(21160) & ".bat"
If Not fso.FileExists(target) Then target = base & "\start.bat"
Set s = sh.CreateShortcut(lnkPath)
s.TargetPath = target
s.WorkingDirectory = base
s.IconLocation = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe,0"
s.Description = desc
s.WindowStyle = 1
s.Save