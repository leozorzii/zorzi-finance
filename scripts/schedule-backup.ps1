<#
.SYNOPSIS
  Cria (ou remove) uma tarefa diária do Windows que faz o backup do banco SQLite.
.EXAMPLE
  .\scripts\schedule-backup.ps1                 # todo dia às 12:00, guarda os 14 mais novos
  .\scripts\schedule-backup.ps1 -Time 21:30 -Keep 30
  .\scripts\schedule-backup.ps1 -Remove
.NOTES
  Não pede administrador. A tarefa é do seu usuário e roda com você conectado; se o computador
  estava desligado no horário, roda depois. Rodar de novo troca a tarefa anterior. O que ela lê é o
  backend/.env (variáveis deste terminal não chegam até ela).
#>
param(
    [string]$Time = '12:00',
    [ValidateRange(1, 3650)][int]$Keep = 14,
    [string]$TaskName = 'Zorzi Finance - backup diario',
    [switch]$Remove
)
$ErrorActionPreference = 'Stop'

if ($Remove) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Tarefa '$TaskName' removida. Os backups já feitos continuam na pasta."
    } else {
        Write-Host "Não há tarefa '$TaskName'."
    }
    exit 0
}

$backend = Join-Path (Split-Path $PSScriptRoot -Parent) 'backend'
# pythonw é o Python sem janela: nada pisca na tela na hora do backup.
$python = Join-Path $backend '.venv\Scripts\pythonw.exe'
if (-not (Test-Path $python)) {
    Write-Host 'Falta o ambiente do backend. Rode `uv sync` em backend/.' -ForegroundColor Red
    exit 1
}

$action = New-ScheduledTaskAction -Execute $python -WorkingDirectory $backend `
    -Argument "-m app.backup auto --once-per-day --keep $Keep"
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$principal = New-ScheduledTaskPrincipal -LogonType Interactive -RunLevel Limited `
    -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
# Por padrão o Windows não roda tarefas na bateria nem recupera o horário perdido.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries

$null = Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings -Force
Write-Host "Tarefa '$TaskName' criada: todo dia às $Time, guardando os $Keep backups mais novos."
Write-Host 'Para conferir se rodou: Get-ScheduledTaskInfo -TaskName' "'$TaskName'" '(LastTaskResult 0 = deu certo).'
