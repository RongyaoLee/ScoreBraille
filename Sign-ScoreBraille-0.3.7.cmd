@echo off
title ScoreBraille v0.3.7 - native offline signing
setlocal
cd /d "%~dp0work\offline037"
if errorlevel 1 goto failed
set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
"%CSC%" /nologo /target:exe /reference:System.Security.dll /out:OfflineSign.exe native\OfflineSign.cs
if errorlevel 1 goto failed
"%CD%\OfflineSign.exe"
if errorlevel 1 goto failed
exit /b 0
:failed
echo Please send the error message, not the key files.
pause
exit /b 1
