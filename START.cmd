@echo off
setlocal
title Kavach - Black Clover
cd /d "%~dp0" || exit /b 1
set "NODE_OPTIONS="
set "NODE_PATH="
if not exist "runtime\node.exe" goto missing
if not exist "node_modules\mailauth\package.json" goto missing
echo Opening Kavach on this PC...
"runtime\node.exe" --disable-warning=ExperimentalWarning "src\start.cjs"
if errorlevel 1 pause
exit /b
:missing
echo Extract the complete ZIP first. Use the START file inside the Kavach folder.
pause
exit /b 1
