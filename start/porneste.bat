@echo off
rem Porneste serverul proiectului (port 5173) si deschide pagina data ca argument (ex: slides.html).
setlocal
cd /d "%~dp0.."
set "PAGE=%~1"
if "%PAGE%"=="" set "PAGE=start.html"
set "PY=py"
where py >nul 2>nul || set "PY=python"
rem Verifica daca serverul de pe 5173 e chiar al acestui proiect (un fisier-semn scris acum trebuie sa se vada prin el).
set "TOKEN=%RANDOM%%RANDOM%%RANDOM%"
> "web\data\server-check.txt" echo %TOKEN%
powershell -NoProfile -Command "$ok=$false; try { $ok = ((Invoke-WebRequest -UseBasicParsing 'http://localhost:5173/data/server-check.txt' -TimeoutSec 2).Content.Trim() -eq '%TOKEN%') } catch {}; if(-not $ok){ Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 500; Start-Process -FilePath '%PY%' -ArgumentList '-m','http.server','5173','--directory','web' -WindowStyle Minimized }"
rem Serverul AI (Claude), doar daca exista cheia (ai\.env).
if exist "ai\.env" if not exist "ai\node_modules" (pushd ai & call npm install & popd)
if exist "ai\.env" if exist "ai\node_modules" powershell -NoProfile -Command "if(-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)){ Start-Process -FilePath 'cmd' -ArgumentList '/c','npm start' -WorkingDirectory (Resolve-Path 'ai').Path -WindowStyle Minimized }"
rem Asteapta serverul, apoi deschide pagina.
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){ try { Invoke-WebRequest -UseBasicParsing 'http://localhost:5173/data/server-check.txt' -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 300 } }"
if "%PAGE%"=="--fara-pagina" goto :eof
start "" "http://localhost:5173/%PAGE%"
