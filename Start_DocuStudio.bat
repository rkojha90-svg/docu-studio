@echo off
title DocuStudio Server
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start_DocuStudio.ps1"
