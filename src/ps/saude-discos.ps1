# So le. O que cada disco diz da propria saude. O numero de serie nao sai daqui, so um codigo feito dele.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$sha = [Security.Cryptography.SHA256]::Create()
# So administradores conseguem ler esta previsao
$previstas = @(Get-CimInstance -Namespace 'root\wmi' -ClassName MSStorageDriver_FailurePredictStatus | Where-Object { $_.PredictFailure } | ForEach-Object { [string]$_.InstanceName })
$modelos = @(foreach ($p in $previstas) { foreach ($d in Get-CimInstance Win32_DiskDrive) { if ($d.PNPDeviceID -and $p.StartsWith($d.PNPDeviceID, [StringComparison]::OrdinalIgnoreCase)) { [string]$d.Index } } })
Gravar-Saida $Saida @(Get-PhysicalDisk | ForEach-Object {
    $c = $_ | Get-StorageReliabilityCounter
    $id = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$($_.UniqueId)$($_.SerialNumber)"))).Replace('-', '').Substring(0, 16)
    [pscustomobject]@{ id = $id; nome = [string]$_.FriendlyName; tipo = [string]$_.MediaType; saude = [string]$_.HealthStatus
        desgaste = $c.Wear; erros = $c.ReadErrorsUncorrected; prevista = $modelos -contains [string]$_.DeviceId }
})
