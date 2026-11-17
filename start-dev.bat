@echo off
title Nobi Development Launcher
echo ==================================================
echo   Starting Project Nobi Ecosystem
echo ==================================================

echo [1/2] Starting Go Backend Broker on http://localhost:8080 ...
start "Nobi Go Broker" cmd /k "cd services\broker && go run cmd/server/main.go"

echo [2/2] Starting Nobi Web Client on http://localhost:3000 ...
start "Nobi Web Client" cmd /k "node apps/web/server.js"

timeout /t 2 /nobreak >nul
echo Opening Alice in Browser ...
start http://localhost:3000/?user=alice

timeout /t 1 /nobreak >nul
echo Opening Bob in Browser ...
start http://localhost:3000/?user=bob

echo ==================================================
echo Nobi is live!
echo Alice and Bob windows are open side-by-side!
echo ==================================================
