# Desliga ou liga um disco do USB, como o Gerenciador de Dispositivos faz. Confere aqui de novo que nao e o disco do Windows.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
function Responder($ok, $erro) { Gravar-Saida $Saida ([pscustomobject]@{ ok = $ok; erro = $erro }); exit 0 }
$raiz = 'HKLM:\SYSTEM\CurrentControlSet\Enum\'
$id = [string]$e.disco
if ($id -notmatch '^(USBSTOR|SCSI)\\' -or $id -match '[*?\[\]]') { Responder $false 'Este item nao e um disco do USB' }
$todos = @(Get-CimInstance Win32_PnPEntity)
$disco = $todos | Where-Object { $_.PNPDeviceID -eq $id -and $_.PNPClass -eq 'DiskDrive' } | Select-Object -First 1
if (-not $disco) { Responder $false 'O disco nao esta mais ligado' }
$c = [string](Get-ItemProperty -LiteralPath "$raiz$id").ContainerID
$peloUsb = $c -and @($todos | Where-Object { $_.PNPDeviceID -match '^USB\\VID_' -and [string](Get-ItemProperty -LiteralPath "$raiz$($_.PNPDeviceID)").ContainerID -eq $c }).Count -gt 0
if (-not $peloUsb) { Responder $false 'Este disco nao esta no USB' }
try {
    if ($e.travar) {
        $n = (Get-CimInstance Win32_DiskDrive | Where-Object { $_.PNPDeviceID -eq $id } | Select-Object -First 1).Index
        if ($null -eq $n -or @(Get-Partition | Where-Object { $_.DiskNumber -eq $n -and ($_.IsBoot -or $_.IsSystem) }).Count) { Responder $false 'O Windows usa este disco' }
        Disable-PnpDevice -InstanceId $id -Confirm:$false -ErrorAction Stop
    } else { Enable-PnpDevice -InstanceId $id -Confirm:$false -ErrorAction Stop }
    Responder $true $null
} catch { Responder $false "$($_.Exception.Message)" }
