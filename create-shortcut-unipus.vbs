Option Explicit
' Desktop shortcut for U Campus launcher (ASCII file, Chinese name via ChrW)
Dim fso, sh, base, desktop, lnkPath, target, nm, s
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")
base = fso.GetParentFolderName(WScript.ScriptFullName)
desktop = sh.SpecialFolders("Desktop")
' "U????"
nm = ChrW(85) & ChrW(26657) & ChrW(22253) & ChrW(21161) & ChrW(25163)
lnkPath = desktop & "\" & nm & ".lnk"
If fso.FileExists(lnkPath) Then WScript.Quit 0
' "????-U??.bat"
target = base & "\" & ChrW(19968) & ChrW(38190) & ChrW(21551) & ChrW(21160) & "-U" & ChrW(26657) & ChrW(22253) & ".bat"
If Not fso.FileExists(target) Then WScript.Quit 0
Set s = sh.CreateShortcut(lnkPath)
s.TargetPath = target
s.WorkingDirectory = base
s.IconLocation = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe,0"
s.Description = "Open Chrome for U Campus (UnipusAI-Helper)"
s.WindowStyle = 1
s.Save