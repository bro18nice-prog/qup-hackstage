@echo off
rem Deschide fisierul ai\.env in Notepad ca sa lipesti cheia Claude. Fisierul nu se urca pe GitHub.
cd /d "%~dp0.."
if not exist "ai\.env" (
  > "ai\.env" echo ANTHROPIC_API_KEY=
  >> "ai\.env" echo # Teste: claude-haiku-5-5 (aproape gratuit). Demo in fata juriului: claude-opus-5-5
  >> "ai\.env" echo QUP_CONCLUZII_MODEL=claude-haiku-5-5
)
start "" notepad "ai\.env"
echo Lipeste cheia dupa ANTHROPIC_API_KEY= , salveaza (Ctrl+S) si inchide Notepad.
echo Apoi porneste din nou scurtatura Crowd Analytics - Simulare.
pause
