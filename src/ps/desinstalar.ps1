# Recebe a chave do registro (nunca um comando) e abre o desinstalador do proprio programa.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada

function Responder($ok, $erro) { Gravar-Saida $Saida ([pscustomobject]@{ ok = $ok; erro = $erro }); exit 0 }

if ($e.pacote) {
    $app = Get-AppxPackage | Where-Object { $_.PackageFullName -eq $e.pacote -and -not $_.NonRemovable }
    if (-not $app) { Responder $false 'O app nao foi encontrado' }
    try { Remove-AppxPackage -Package $app.PackageFullName -ErrorAction Stop; Responder $true $null } catch { Responder $false $_.Exception.Message }
}

$raiz = Split-Path $e.chave
if ($raizesUninstall -notcontains $raiz) { Responder $false 'Chave invalida' }
$p = Get-ItemProperty -LiteralPath $e.chave
# Qualquer programa consegue escrever em HKCU. Rodar dali como administrador daria os poderes do app a um comando forjado.
if ($e.administrador -and $raiz -like 'HKCU:*' -and $p.WindowsInstaller -ne 1) { Responder $false 'Foi instalado so para a sua conta. Abra o PC Cleaner sem administrador para desinstalar.' }
if (-not $p.UninstallString) { Responder $false 'Este programa nao informa como desinstalar. Use as Configuracoes do Windows.' }
try {
    $id = Split-Path $e.chave -Leaf
    if ($p.WindowsInstaller -eq 1 -and $id -match '^\{[0-9A-Fa-f-]{36}\}$') {
        $r = Start-Process ([IO.Path]::Combine([Environment]::SystemDirectory, 'msiexec.exe')) -ArgumentList "/x $id" -Wait -PassThru -ErrorAction Stop
    }
    else {
        $cmd = [Environment]::ExpandEnvironmentVariables($p.UninstallString).Trim()
        if ($cmd -match '^"([^"]+)"\s*(.*)$' -or $cmd -match '^(.+?\.exe)\s*(.*)$') { $exe = $Matches[1]; $args2 = $Matches[2] }
        else { Responder $false 'Comando de desinstalacao desconhecido. Use as Configuracoes do Windows.' }
        if ($args2) { $r = Start-Process $exe -ArgumentList $args2 -Wait -PassThru -ErrorAction Stop }
        else { $r = Start-Process $exe -Wait -PassThru -ErrorAction Stop }
    }
}
catch { Responder $false $_.Exception.Message }
# Quem decide se saiu e o registro, nao o codigo de saida: cada desinstalador usa um diferente.
Start-Sleep -Seconds 2
if (Test-Path -LiteralPath $e.chave) { Responder $false 'O programa continua instalado. A desinstalacao foi cancelada ou ainda esta aberta.' }
Responder $true $null
