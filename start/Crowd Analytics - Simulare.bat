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
start "" "http://localhost:5173/index.html"
