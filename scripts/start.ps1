<#
.SYNOPSIS
  Sobe o app com um comando: a API e a interface compilada. Ctrl+C encerra as duas.
.EXAMPLE
  .\scripts\start.ps1              # http://localhost:5173
  .\scripts\start.ps1 -Tailscale   # e liga o `tailscale serve`, para os seus outros aparelhos
.NOTES
  Faz o backup do dia (SQLite), a não ser com -NoBackup.
  Não migra o banco nem cria o usuário: avisa (e, sem banco, não sobe). Outras portas pedem o endereço novo em
  APP_ORIGINS (backend/.env).
#>
param(
    [int]$ApiPort = 8000,
    [int]$FrontPort = 5173,
    [switch]$Tailscale,
    [switch]$NoBackup
)

$root = Split-Path $PSScriptRoot -Parent
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'

function Stop-WithMessage($message) {
    Write-Host $message -ForegroundColor Red
    exit 1
}

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    Stop-WithMessage 'Não achei o uv. Instale: https://docs.astral.sh/uv/'
}
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Stop-WithMessage 'Não achei o npm. Instale o Node.js 22.12 ou mais novo.'
}
if (-not (Test-Path (Join-Path $frontend 'node_modules\vite\bin\vite.js'))) {
    Stop-WithMessage 'Faltam as dependências do front. Rode `npm install` em frontend/.'
}
if ($ApiPort -eq $FrontPort) { Stop-WithMessage 'A API e o front precisam de portas diferentes.' }
foreach ($port in $ApiPort, $FrontPort) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
        Stop-WithMessage "A porta $port já está em uso. O app já está aberto? Feche o outro programa ou escolha outra porta."
    }
}

# Tailscale: sem -Tailscale, só mostra o estado. Nunca usa o `funnel`.
$origins = @('--origin', "http://localhost:$FrontPort")
$tailscaleExe = (Get-Command tailscale -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $tailscaleExe -and (Test-Path "$env:ProgramFiles\Tailscale\tailscale.exe")) {
    $tailscaleExe = "$env:ProgramFiles\Tailscale\tailscale.exe"
}
if ($Tailscale -and -not $tailscaleExe) {
    Stop-WithMessage 'Não achei o Tailscale. Veja a seção Tailscale do README.'
}
if ($tailscaleExe) {
    Write-Host '--- Tailscale ---'
    & $tailscaleExe status
    & $tailscaleExe serve status
    if ($Tailscale) {
        $name = $null
        try { $name = ((& $tailscaleExe status --json) -join "`n" | ConvertFrom-Json).Self.DNSName } catch {}
        if ($name) { $origins += '--origin', "https://$($name.TrimEnd('.'))" }
    }
}

$children = @()
$previousProxy = $env:API_PROXY_TARGET
$previousTrust = $env:TRUST_PROXY
$exitCode = 0
Push-Location $backend
try {
    # Antes da conferência: se for preciso migrar, a cópia já existe. Se falhar, só avisa.
    if (-not $NoBackup) {
        & uv run python -m app.backup auto --once-per-day
        if ($LASTEXITCODE -ne 0) {
            Write-Host 'AVISO: o backup de hoje não foi feito (mensagem acima).' -ForegroundColor Yellow
        }
    }

    Set-Location $frontend
    Write-Host '--- Compilando a interface ---'
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'O build do front falhou.' }

    # Depois do build, para os avisos não sumirem no meio da saída dele.
    Set-Location $backend
    & uv run python -m app.preflight @origins
    if ($LASTEXITCODE -ne 0) { throw 'Não dá para subir o app (mensagem acima).' }

    # Os processos são chamados direto (sem `uv run` e `npm run` no meio), para encerrar limpo.
    $python = Join-Path $backend '.venv\Scripts\python.exe'
    # A API só escuta neste computador e recebe tudo pelo proxy do front, que informa em X-Real-IP
    # o aparelho de onde veio o pedido: sem isso, o limite de login contaria todos como um só.
    $env:TRUST_PROXY = 'true'
    $api = Start-Process $python -NoNewWindow -PassThru -WorkingDirectory $backend -ArgumentList `
        '-m', 'uvicorn', 'app.main:app', '--port', $ApiPort, '--no-proxy-headers'
    $children += $api

    $deadline = (Get-Date).AddSeconds(60)
    $ready = $false
    while (-not $ready) {
        if ($api.HasExited) { throw 'A API não subiu (mensagem acima).' }
        if ((Get-Date) -gt $deadline) { throw 'A API não respondeu em 60 segundos.' }
        Start-Sleep -Milliseconds 500
        try {
            $null = Invoke-WebRequest "http://127.0.0.1:$ApiPort/health" -UseBasicParsing -TimeoutSec 2
            $ready = $true
        } catch {}
    }

    $env:API_PROXY_TARGET = "http://127.0.0.1:$ApiPort"
    $front = Start-Process node -NoNewWindow -PassThru -WorkingDirectory $frontend -ArgumentList `
        'node_modules/vite/bin/vite.js', 'preview', '--port', $FrontPort, '--strictPort'
    $children += $front

    if ($Tailscale) {
        & $tailscaleExe serve --bg "http://localhost:$FrontPort"
        if ($LASTEXITCODE -eq 0) {
            Write-Host 'O `serve` continua ligado depois de fechar o app. Para desligar: tailscale serve reset'
        } else {
            Write-Host 'Não consegui ligar o `tailscale serve` (mensagem acima).' -ForegroundColor Yellow
        }
    }

    Write-Host "App no ar em http://localhost:$FrontPort (Ctrl+C para encerrar)" -ForegroundColor Green
    while (-not ($api.HasExited -or $front.HasExited)) { Start-Sleep -Milliseconds 500 }
    throw 'Um dos processos parou sozinho (mensagem acima). Encerrando o outro.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    $exitCode = 1
} finally {
    foreach ($child in $children) {
        # /T leva junto os processos que o filho abriu.
        if (-not $child.HasExited) { $null = & taskkill.exe /T /F /PID $child.Id }
    }
    $env:API_PROXY_TARGET = $previousProxy
    $env:TRUST_PROXY = $previousTrust
    Pop-Location
}
exit $exitCode
