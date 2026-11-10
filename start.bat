@echo off
title FumbleCut AI - Studio Launch
echo ========================================================
echo  FumbleCut AI - Autonomous Voiceover Auto-Editor
echo  Initializing Studio Environment...
echo ========================================================
echo.

:: Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

:: Check FFmpeg
where ffmpeg >nul 2>nul
if %errorlevel% neq 0 (
    echo [WARNING] FFmpeg is not found in PATH.
    echo Silence detection and crossfading will require FFmpeg.
)

:: Install dependencies if node_modules missing
if not exist "node_modules\" (
    echo [INFO] First run detected. Installing dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo.
echo [INFO] Starting FumbleCut AI on http://localhost:3000...
echo.
call npm run dev
pause
