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
rem Cu python\cameras.json se analizeaza toate camerele de acolo (cele fara video sunt sarite).
set "ARGS=--source "%SRC%""
if exist "python\cameras.json" set "ARGS=--cameras python\cameras.json"
start "Crowd Analytics - analiza (nu inchide)" /min cmd /c "for /l %%i in (0,0,1) do %PY% python\detect.py %ARGS% --no-preview --din-scurtatura"
rem Si serverul paginilor de pe 5173 (pentru celelalte ecrane din meniul „Ecrane”), daca nu merge deja.
powershell -NoProfile -Command "if(-not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)){ Start-Process -FilePath '%PY%' -ArgumentList '-m','http.server','5173','--directory','web' -WindowStyle Minimized }"
rem Asteapta pana raspunde pagina, apoi o deschide.
powershell -NoProfile -Command "for($i=0;$i -lt 40;$i++){ try { Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5174/video.html' -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 300 } }"
rem Deschide pagina in Chrome (sau in browserul implicit, daca Chrome lipseste).
if "%~1"=="--fara-pagina" goto :eof
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (start "" "%CHROME%" --new-window "http://127.0.0.1:5174/video.html") else (start "" "http://127.0.0.1:5174/video.html")
