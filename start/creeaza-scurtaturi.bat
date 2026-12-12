@echo off
rem Creeaza pe desktop scurtaturile: Crowd Analytics, Crowd Analytics - Simulare, Crowd Analytics - Analiza video.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=[Environment]::GetFolderPath('Desktop'); $s=New-Object -ComObject WScript.Shell;" ^
  "foreach($n in @(@('Crowd Analytics','13'),@('Crowd Analytics - Simulare','14'),@('Crowd Analytics - Analiza video','204'))){" ^
  " $l=$s.CreateShortcut((Join-Path $d ($n[0]+'.lnk'))); $l.TargetPath=(Join-Path '%~dp0' ($n[0]+'.bat')); $l.WorkingDirectory='%~dp0';" ^
  " $l.IconLocation=($env:SystemRoot+'\System32\shell32.dll,'+$n[1]); $l.WindowStyle=7; $l.Save() }"
echo Gata: verifica desktopul.
pause
