@echo off
rem QUP DEMO: un singur click pentru tot demo-ul.
rem 1) ia ultima versiune de pe GitHub, 2) porneste serverul paginilor (5173) si serverul AI (daca exista cheia),
rem 3) porneste analiza video pe toate camerele (5174), 4) deschide ecranul de start in Chrome, ca aplicatie.
setlocal
cd /d "%~dp0.."
title Qup DEMO
echo Qup DEMO: pregatesc tot...
where git >nul 2>nul && git pull --ff-only -q 2>nul
call "%~dp0porneste.bat" --fara-pagina
call "%~dp0Crowd Analytics - Analiza video.bat" --fara-pagina
set "URL=http://localhost:5173/start.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (start "" "%CHROME%" --app=%URL% --start-maximized) else (start "" "%URL%")
echo Gata. Ferestrele minimizate (serverul si analiza) raman deschise cat tine demo-ul.
timeout /t 4 /nobreak >nul
