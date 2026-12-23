param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$rota = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Where-Object { $_.NextHop -ne '0.0.0.0' } | Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1
$processos = @{}
Get-Process | ForEach-Object { $processos[$_.Id] = $_ }
Gravar-Saida $Saida ([pscustomobject]@{
    roteador = [string]$rota.NextHop
    adaptador = [string]$rota.InterfaceAlias
    dns = @((Get-DnsClientServerAddress -InterfaceIndex $rota.InterfaceIndex -AddressFamily IPv4).ServerAddresses)
    blindado = [bool]@(Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { "$($_.AllowInboundRules)" -eq 'False' }).Count
    # Os cortes que o app fez: nome da regra e programa
    cortes = @($k = Get-Item $chaveFirewall; if ($k) { foreach ($n in $k.GetValueNames()) { if ($n -like 'PCCleaner-*' -and [string]$k.GetValue($n) -match '\|App=([^|]+)\|') { [pscustomobject]@{ regra = $n; caminho = $Matches[1] } } } })
    conexoes = @(Get-NetTCPConnection | ForEach-Object {
        $p = $processos[[int]$_.OwningProcess]
        [pscustomobject]@{ local = $_.LocalAddress; porta = [int]$_.LocalPort; remoto = $_.RemoteAddress; portaRemota = [int]$_.RemotePort; estado = [string]$_.State
            programa = [string]$p.ProcessName; caminho = [string]$p.Path }
    })
})
