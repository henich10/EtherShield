@echo off
cd /d "%~dp0"
where node >nul 2>nul || goto pasdenode
if not exist node_modules\.bin\hardhat.cmd call npm install || goto erreur
call npm run compile || goto erreur
netstat -ano | findstr "LISTENING" | findstr ":8545 " >nul && goto portoccupe
start "Noeud CertiChain" cmd /k npm run node
set /a essais=0
:attente
set /a essais+=1
if %essais% gtr 30 goto erreur
timeout /t 2 /nobreak >nul
netstat -ano | findstr "LISTENING" | findstr ":8545 " >nul || goto attente
call npm run deploy || goto erreur
call npm run samples || goto erreur
call npm run batch || goto erreur
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
call npm run serve
pause
exit /b 0
:pasdenode
echo Node.js est introuvable. Installez Node.js 22 LTS puis relancez.
pause
exit /b 1
:portoccupe
echo Le port 8545 est deja utilise. Fermez l'ancienne fenetre du noeud puis relancez.
pause
exit /b 1
:erreur
echo Une erreur est survenue. Lisez le message ci-dessus.
pause
exit /b 1
