@echo off
cd /d "%~dp0"
title Holobox demo stage
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist node_modules (call npm install || (pause & exit /b 1))
if not exist dist\index.html (call npm run build || (pause & exit /b 1))
call npm run kiosk
pause
