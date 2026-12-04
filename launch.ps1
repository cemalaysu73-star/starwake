# =============================================================
#  STARWAKE - launcher
#  Starts a tiny local web server and opens the game in your
#  default browser. Falls back to opening the file directly.
# =============================================================
$ErrorActionPreference = 'SilentlyContinue'
Set-Location $PSScriptRoot

Write-Host ""
Write-Host "    S T A R W A K E" -ForegroundColor Cyan
Write-Host "    an infinite procedural space odyssey" -ForegroundColor DarkCyan
Write-Host ""

$port = 8123
$url  = "http://localhost:$port/index.html"

# find a Python interpreter
$py = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $py) { $py = (Get-Command py -ErrorAction SilentlyContinue).Source }

if ($py) {
    Write-Host "Starting local server on $url" -ForegroundColor Green
    Write-Host "Your browser will open in a moment."
    Write-Host ""
    $server = Start-Process -FilePath $py -ArgumentList "-m","http.server","$port" -WindowStyle Minimized -PassThru
    Start-Sleep -Milliseconds 900
    Start-Process $url
    Write-Host "Game is running. Press ENTER here to STOP the server and quit." -ForegroundColor Yellow
    [void](Read-Host)
    if ($server) { Stop-Process -Id $server.Id -Force }
} else {
    Write-Host "Python not found - opening the game directly." -ForegroundColor Yellow
    Start-Process (Join-Path $PSScriptRoot "index.html")
}
