# So le: drivers instalados, pecas com problema, drivers novos no Windows Update e avisos de DLL faltando.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$falhas = @()
$novos = @()
try {
    $busca = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
    $novos = @(foreach ($u in $busca.Search("IsInstalled=0 and IsHidden=0 and Type='Driver'").Updates) { [string]$u.Title })
}
catch { $falhas += "Windows Update: $($_.Exception.Message)" }
Gravar-Saida $Saida ([pscustomobject]@{
    drivers = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -match '^(DISPLAY|NET|MEDIA|BLUETOOTH)$' -and $_.DriverProviderName -and $_.DriverProviderName -ne 'Microsoft' } | ForEach-Object {
        [pscustomobject]@{ nome = [string]$_.DeviceName; classe = [string]$_.DeviceClass; fabricante = [string]$_.DriverProviderName; versao = [string]$_.DriverVersion
            data = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null }) }
    })
    problemas = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -and $_.ConfigManagerErrorCode -ne 45 } | ForEach-Object {
        [pscustomobject]@{ nome = [string]$(if ($_.Name) { $_.Name } else { $_.PNPDeviceID }); codigo = [int]$_.ConfigManagerErrorCode }
    })
    novos = $novos
    reclamacoes = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Application Popup'; Id = 26; StartTime = (Get-Date).AddDays(-60) } -MaxEvents 200 | Where-Object { $_.Message -match '\.dll' } | ForEach-Object {
        [pscustomobject]@{ texto = [string]$_.Message; quando = [DateTimeOffset]::new($_.TimeCreated).ToUnixTimeMilliseconds() }
    })
    falhas = $falhas
})
