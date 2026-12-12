@echo off
rem O singura data: lasa telefonul sa se conecteze la laptop (portul 5175), pe orice retea (si pe hotspot).
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" & exit /b)
netsh advfirewall firewall delete rule name="Qup telefon" >nul 2>&1
netsh advfirewall firewall add rule name="Qup telefon" dir=in action=allow protocol=TCP localport=5175 profile=any
echo.
echo Gata: telefonul se poate conecta la laptop pe portul 5175.
pause
