# So le. O que costuma fazer jogos travarem ou fecharem: memoria virtual, disco cheio, jogo em HD e sobreposicoes.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = $(if ($Entrada) { Ler-Entrada $Entrada } else { $null })
$abertos = @(Get-Process | ForEach-Object { [string]$_.ProcessName } | Select-Object -Unique)
if ($e.soAbertos) { Gravar-Saida $Saida ([pscustomobject]@{ abertos = $abertos; discos = @(); memoriaVirtual = $null }); return }
$fisicos = @{}
foreach ($d in Get-PhysicalDisk) { $fisicos[[string]$d.DeviceId] = [string]$d.MediaType }
$tipos = @{}
foreach ($p in Get-Partition) { if ($p.DriveLetter) { $tipos["$($p.DriveLetter):"] = $fisicos[[string]$p.DiskNumber] } }
Gravar-Saida $Saida ([pscustomobject]@{
    abertos = $abertos
    # O arquivo em uso e a prova de que a memoria virtual esta ligada, automatica ou nao
    memoriaVirtual = [bool]((Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile -or @(Get-CimInstance Win32_PageFileUsage).Count)
    discos = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 -and $_.Size } | ForEach-Object {
        [pscustomobject]@{ letra = [string]$_.DeviceID; livre = [double]$_.FreeSpace; total = [double]$_.Size; tipo = [string]$tipos[[string]$_.DeviceID] } })
})
