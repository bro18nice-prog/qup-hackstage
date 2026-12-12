@echo off
rem Un singur click: porneste analiza video si deschide pagina. Nu trebuie scrisa nicio comanda.
setlocal
cd /d "%~dp0.."
set "PY=py"
where py >nul 2>nul || set "PY=python"
rem Pachetele pentru analiza video stau pe C: (C:\qup-libs).
set "PYTHONPATH=C:\qup-libs"
%PY% -c "import cv2, numpy; cv2.HOGDescriptor" 2>nul || %PY% -m pip install --target C:\qup-libs --upgrade "opencv-python>=4.8,<5" "numpy>=2"
rem Sursa: calea din python\video\sursa.txt, altfel cel mai nou video din python\video sau tests, altfel camera laptopului.
set "SRC=0"
for /f "usebackq delims=" %%F in (`powershell -NoProfile -Command "$f = Get-ChildItem -Path 'python\video','tests' -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\.(mp4|mov|avi|mkv|webm)$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if ($f) { $f.FullName }"`) do set "SRC=%%F"
if exist "python\video\sursa.txt" set /p SRC=<"python\video\sursa.txt"
echo Sursa video: %SRC%
rem Opreste analiza pornita inainte din scurtatura, ca sa nu ruleze doua.
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*--din-scurtatura*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
rem Analiza (si pagina, pe portul 5174) intr-o fereastra minimizata, care o reporneste daca se opreste.
rem Camerele: python\cameras.local.json (caile de pe laptopul asta), altfel python\cameras.json.
rem Daca niciuna nu are video aici, analiza foloseste sursa gasita mai sus (clip sau camera laptopului).
set "CAMS="
if exist "python\cameras.json" set "CAMS=python\cameras.json"
if exist "python\cameras.local.json" set "CAMS=python\cameras.local.json"
set "ARGS=--source "%SRC%""
if defined CAMS set "ARGS=--cameras %CAMS% --source "%SRC%""
if defined CAMS echo Camere: %CAMS%
rem detect.py are paznicul lui (reporneste analiza daca se opreste sau se blocheaza); bucla de aici e plasa de siguranta.
start "Crowd Analytics - analiza (nu inchide)" /min cmd /c "for /l %%i in (0,0,1) do (%PY% python\detect.py %ARGS% --no-preview --din-scurtatura & timeout /t 3 /nobreak >nul)"
rem Asteapta pana raspunde pagina, apoi o deschide.
powershell -NoProfile -Command "for($i=0;$i -lt 40;$i++){ try { Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5174/video.html' -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 300 } }"
rem Deschide pagina in Chrome (sau in browserul implicit, daca Chrome lipseste).
start "" chrome "http://127.0.0.1:5174/video.html" 2>nul || start "" "http://127.0.0.1:5174/video.html"
rem Daca Python lipseste sau pachetele nu s-au instalat, fereastra minimizata arata de ce; pagina spune acelasi lucru.
