@echo off
rem Creeaza pe desktop scurtaturile proiectului (si le sterge pe cele vechi).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=[Environment]::GetFolderPath('Desktop'); $s=New-Object -ComObject WScript.Shell; $dir='%~dp0';" ^
  "foreach($o in @('Crowd Analytics','Crowd Analytics - Simulare','Crowd Analytics - Analiza video')){ Remove-Item -LiteralPath (Join-Path $d ($o+'.lnk')) -ErrorAction SilentlyContinue };" ^
  "$list=@(@('Qup DEMO','Qup DEMO.bat','','137'),@('Qup 0 - Toate ecranele','porneste.bat','start.html','13'),@('Qup 1 - Prezentare','porneste.bat','slides.html','115'),@('Qup 2 - Simulare camere','porneste.bat','index.html','14'),@('Qup 3 - Analiza video','Crowd Analytics - Analiza video.bat','','204'),@('Qup 4 - Panoul lui Selly','porneste.bat','panou.html','21'),@('Qup 5 - ENCORE','porneste.bat','encore.html','168'));" ^
  "foreach($n in $list){ $l=$s.CreateShortcut((Join-Path $d ($n[0]+'.lnk'))); $l.TargetPath=(Join-Path $dir $n[1]); $l.Arguments=$n[2]; $l.WorkingDirectory=$dir; $l.IconLocation=($env:SystemRoot+'\System32\shell32.dll,'+$n[3]); $l.WindowStyle=7; $l.Save() }"
echo Gata: pe desktop sunt scurtaturile Qup 0 - Qup 5.
pause
