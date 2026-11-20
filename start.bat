@echo off
title K-Download
echo ===================================================
echo   Starting K-Download Universal Video Downloader
echo ===================================================
echo.
echo [TIP] To download TikTok Short Drama or restricted videos:
echo   1. Install "Get cookies.txt LOCALLY" extension in Chrome
echo   2. Log in to TikTok in Chrome, then export cookies
echo   3. Save the file as "tiktok_cookies.txt" in this folder
echo   (For other sites, save as "cookies.txt" in this folder)
echo.

echo [1/2] Starting Backend (Node.js API + Python Flask)...
start "K-Download Backend" cmd /k "cd /d "%~dp0backend" && npm start"

echo [2/2] Starting Frontend (React Vite)...
start "K-Download Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo.
echo Both servers are starting up!
echo Frontend will be ready at: http://localhost:3000
echo.
