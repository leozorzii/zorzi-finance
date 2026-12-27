<#
.SYNOPSIS
  Roda no seu computador as mesmas conferências do CI, em paralelo.
.EXAMPLE
  .\scripts\check.ps1          # backend, frontend e repositório
  .\scripts\check.ps1 -E2E     # e também os testes de ponta a ponta
.NOTES
  Não cobre o Postgres nem o Docker Compose: esses ficam com o CI.
#>
param([switch]$E2E)

$root = Split-Path $PSScriptRoot -Parent

$groups = [ordered]@{
    'backend'            = @('backend', 'uv run ruff check .', 'uv run ruff format --check .', 'uv run pytest -q')
    'frontend: testes'   = @('frontend', 'npm run lint', 'npm run test')
    'frontend: build'    = @('frontend', 'npm run typecheck', 'npm run build')
    'repositorio'        = @('.',
        'uv run --project backend python scripts/check_private_files.py --range origin/main..HEAD',
        'uv run --project backend ruff check --config backend/pyproject.toml scripts',
        'uv run --project backend ruff format --check --config backend/pyproject.toml scripts',
        'uv run --project backend pytest -q scripts')
}

# Cada grupo é um processo separado; dentro dele, para no primeiro comando que falhar.
$run = {
    param($folder, $commands)
    Set-Location $folder
    foreach ($command in $commands) {
        "> $command"
        cmd /c "$command 2>&1"
        if ($LASTEXITCODE -ne 0) { "FALHOU: $command"; return $false }
    }
    return $true
}

function Show-Result($name, $output) {
    $ok = $output[-1] -eq $true
    Write-Host ("{0,-20} {1}" -f $name, $(if ($ok) { 'ok' } else { 'FALHOU' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
    if (-not $ok) { $output | Select-Object -SkipLast 1 | ForEach-Object { Write-Host "    $_" } }
    return $ok
}

$jobs = foreach ($name in $groups.Keys) {
    $folder, $commands = $groups[$name]
    Start-Job -Name $name -ScriptBlock $run -ArgumentList (Join-Path $root $folder), $commands
}
$allOk = $true
foreach ($job in $jobs) {
    $output = @(Receive-Job $job -Wait -AutoRemoveJob)
    if (-not (Show-Result $job.Name $output)) { $allOk = $false }
}

# Por último e sozinho: sobe a API e o front, e disputar CPU com os testes o deixaria instável.
if ($E2E) {
    $output = @(& $run (Join-Path $root 'frontend') @('npm run e2e'))
    Set-Location $root
    if (-not (Show-Result 'ponta a ponta' $output)) { $allOk = $false }
}

if (-not $allOk) { exit 1 }
