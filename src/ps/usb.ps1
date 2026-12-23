# So le. O que esta ligado no USB agora, com as partes de cada aparelho juntas pelo codigo que o Windows da a ele.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$raiz = 'HKLM:\SYSTEM\CurrentControlSet\Enum\'
$doPc = '{00000000-0000-0000-FFFF-FFFFFFFFFFFF}'
$grupos = @{}; $de = @{}; $desligados = @()
foreach ($p in Get-CimInstance Win32_PnPEntity) {
    $id = [string]$p.PNPDeviceID
    if (-not $id) { continue }
    $c = [string](Get-ItemProperty -LiteralPath "$raiz$id").ContainerID
    if (-not $c -or $c -eq $doPc) { continue }
    $de[$id] = $c
    if ($p.PNPClass -eq 'DiskDrive' -and $p.ConfigManagerErrorCode -eq 22) { $desligados += $id }
    if (-not $grupos.ContainsKey($c)) { $grupos[$c] = @() }
    $grupos[$c] += [pscustomobject]@{ id = $id; classe = [string]$p.PNPClass; nome = [string]$p.Name; fabricante = [string]$p.Manufacturer }
}
$aparelhos = @(foreach ($c in $grupos.Keys) { if ($grupos[$c] | Where-Object { $_.id -match '^USB\\VID_' }) { [pscustomobject]@{ container = $c; partes = @($grupos[$c]) } } })
$comUsb = @($aparelhos | ForEach-Object { $_.container })
$letras = @{}; $sistema = @{}
foreach ($p in Get-Partition) {
    if ($p.IsBoot -or $p.IsSystem) { $sistema["$($p.DiskNumber)"] = $true }
    if ("$($p.DriveLetter)" -match '^[A-Za-z]$') { $letras["$($p.DiskNumber)"] = @($letras["$($p.DiskNumber)"]) + "$($p.DriveLetter):" }
}
$discos = @(foreach ($d in Get-CimInstance Win32_DiskDrive) {
    $c = $de[[string]$d.PNPDeviceID]
    if ($c -and $comUsb -contains $c) { [pscustomobject]@{ id = [string]$d.PNPDeviceID; container = $c; letras = @($letras["$($d.Index)"] | Where-Object { $_ }); bytes = [long]$d.Size; sistema = [bool]$sistema["$($d.Index)"] } }
})
Gravar-Saida $Saida ([pscustomobject]@{ aparelhos = $aparelhos; discos = $discos; desligados = $desligados })
