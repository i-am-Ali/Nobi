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
echo Opening Nobi in your browser...
start http://localhost:3000

echo ==================================================
echo Nobi is live!
echo Open a normal window and an Incognito window to chat between Alice and Bob!
echo ==================================================
