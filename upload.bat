@echo off
cd /d "%~dp0"
where git >nul 2>nul
if errorlevel 1 goto nogit
git config user.email >nul 2>nul || git config user.email "user@example.com"
git config user.name >nul 2>nul || git config user.name "user"
if not exist ".git" git init
git symbolic-ref HEAD refs/heads/main
git remote get-url origin >nul 2>nul
if not errorlevel 1 goto sync
:ask
echo.
echo Paste your GitHub repository link and press Enter.
echo It must look like: https://github.com/yourname/yourrepo.git
set /p REPO=Link: 
echo %REPO%| findstr /b /i "https://github.com/" >nul
if errorlevel 1 goto badlink
git remote add origin %REPO%
:sync
echo.
echo Syncing with GitHub...
git fetch origin
git rev-parse --verify origin/main >nul 2>nul
if errorlevel 1 goto push
git reset --mixed origin/main
rem Bring back ONLY library files that exist on GitHub but not in this folder
rem (books added from inside the app). Files in this folder are kept as they are.
git ls-files -d library > "%TEMP%\gone.txt"
git checkout --pathspec-from-file="%TEMP%\gone.txt" >nul 2>nul
if errorlevel 1 for /f "usebackq delims=" %%f in ("%TEMP%\gone.txt") do git checkout -- "%%f"
:push
git add -A
git commit -m "update"
git push -u origin main
echo.
echo If you see errors above, send them to me.
echo If not: open your repo on GitHub, tab Actions, wait 3-5 minutes,
echo then the APK appears in Releases.
pause
exit /b
:badlink
echo.
echo That is not a GitHub link. Try again.
goto ask
:nogit
echo Git is not installed. Opening the download page.
echo Install it with default options, then double click upload.bat again.
start https://git-scm.com/download/win
pause
