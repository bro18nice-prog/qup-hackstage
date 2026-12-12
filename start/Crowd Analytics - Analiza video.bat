@echo off
setlocal
cd /d "%~dp0.."
set "PY=py"
where py >nul 2>nul || set "PY=python"
rem Serverul paginilor (port 5173), pornit o singura data, minimizat.
powershell -NoProfile -Command "if(-not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)){ Start-Process -FilePath '%PY%' -ArgumentList '-m','http.server','5173','--directory','web' -WindowStyle Minimized }"
rem Serverul AI (Claude), doar daca exista cheia (ai\.env). Pachetele se instaleaza o singura data.
if exist "ai\.env" if not exist "ai\node_modules" (pushd ai & call npm install & popd)
if exist "ai\.env" if exist "ai\node_modules" powershell -NoProfile -Command "if(-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)){ Start-Process -FilePath 'cmd' -ArgumentList '/c','npm start' -WorkingDirectory (Resolve-Path 'ai').Path -WindowStyle Minimized }"
timeout /t 2 /nobreak >nul
rem Pachetele pentru analiza video stau pe C: (C:\qup-libs), ca sa nu depinda de spatiul de pe discul lui Python.
set "PYTHONPATH=C:\qup-libs"
%PY% -c "import cv2, numpy; cv2.HOGDescriptor" 2>nul || %PY% -m pip install --target C:\qup-libs --upgrade "opencv-python>=4.8,<5" "numpy>=2"
rem Sursa: primul video gasit in python\video sau in tests (mp4, mov, avi, mkv), altfel camera laptopului.
set "SRC=0"
for /f "usebackq delims=" %%F in (`powershell -NoProfile -Command "$f = Get-ChildItem -Path 'python\video','tests' -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\.(mp4|mov|avi|mkv|webm)$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if ($f) { $f.FullName }"`) do set "SRC=%%F"
rem Un video aflat in alta parte (alt disc): calea lui, pe un rand, in python\video\sursa.txt
if exist "python\video\sursa.txt" set /p SRC=<"python\video\sursa.txt"
echo Sursa video: %SRC%
rem Opreste o analiza pornita inainte, ca sa nu scrie doua deodata.
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*detect.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
rem Analiza ruleaza intr-o fereastra minimizata si porneste singura din nou daca se opreste.
start "Crowd Analytics - detectie" /min cmd /c "for /l %%i in (0,0,1) do %PY% python\detect.py --source "%SRC%" --no-preview"
timeout /t 3 /nobreak >nul
start "" "http://localhost:5173/video.html"
