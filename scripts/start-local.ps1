Write-Host "TaskFlow local development" -ForegroundColor Cyan
Write-Host ""
Write-Host "Run these commands in TWO separate terminals:" -ForegroundColor Yellow
Write-Host ""
Write-Host "Terminal 1 (database):" -ForegroundColor Green
Write-Host "  cd nextjs_space"
Write-Host "  npm run db:start"
Write-Host ""
Write-Host "Terminal 2 (first time only, then app):" -ForegroundColor Green
Write-Host "  cd nextjs_space"
Write-Host "  npm run db:setup    # first time only"
Write-Host "  npm run dev"
Write-Host ""
Write-Host "Open: http://localhost:3000" -ForegroundColor Cyan
Write-Host "Login: admin / admin123" -ForegroundColor Cyan
