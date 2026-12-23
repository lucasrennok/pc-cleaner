# So pergunta. Quem sao os aparelhos da rede: MAC, nome e o que eles contam de si mesmos.
# Entrada: locais (enderecos da rede de casa) e nomes (todos os que podem ter um nome).
# Com varrer, pergunta primeiro a todos os locais e so procura o nome de quem existe.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
# Um endereco so vira pergunta se for mesmo um endereco
function So-Enderecos($lista) { $ip = $null; @(foreach ($i in @($lista)) { if ($i -and [Net.IPAddress]::TryParse([string]$i, [ref]$ip)) { $ip } }) }
$locais = So-Enderecos $e.locais
# Tudo ao mesmo tempo, porque quem esta desligado demora para nao responder
$pings = @(foreach ($ip in $locais) { [pscustomobject]@{ ip = $ip.ToString(); t = (New-Object Net.NetworkInformation.Ping).SendPingAsync($ip, 1000) } })
function Ler-Vizinhos {
    Get-NetNeighbor | Where-Object { "$($_.State)" -notin 'Unreachable', 'Incomplete' -and $_.LinkLayerAddress -match '^([0-9A-Fa-f]{2}[-:]){5}[0-9A-Fa-f]{2}$' -and $_.LinkLayerAddress -notmatch '^(00[-:]){5}00$|^(FF[-:]){5}FF$' } |
        ForEach-Object { [pscustomobject]@{ ip = [string]$_.IPAddress; mac = [string]$_.LinkLayerAddress } }
}
$nomes = @($e.nomes)
if ($e.varrer) {
    $ate = [DateTime]::Now.AddSeconds(3)
    while ([DateTime]::Now -lt $ate -and @($pings | Where-Object { -not $_.t.IsCompleted }).Count) { Start-Sleep -Milliseconds 100 }
    $daqui = @{}
    foreach ($ip in $locais) { $daqui[$ip.ToString()] = 1 }
    $nomes = @(@(Ler-Vizinhos) | Where-Object { $daqui[$_.ip] } | ForEach-Object { $_.ip })
}
$buscas = @(foreach ($ip in So-Enderecos $nomes) { [pscustomobject]@{ ip = $ip.ToString(); t = [Net.Dns]::GetHostEntryAsync($ip) } })
$upnp = @()
# O proprio Windows faz a procura, entao o firewall nao pergunta nada
if ($locais.Count) {
    try {
        foreach ($d in (New-Object -ComObject UPnP.UPnPDeviceFinder -ErrorAction Stop).FindByType('upnp:rootdevice', 0)) {
            $u = $null
            if (-not [Uri]::TryCreate([string]$d.PresentationURL, [UriKind]::Absolute, [ref]$u)) { continue }
            $upnp += [pscustomobject]@{ ip = $u.Host; nome = [string]$d.FriendlyName; fabricante = [string]$d.ManufacturerName; modelo = ([string]$d.ModelName + ' ' + [string]$d.ModelNumber).Trim() }
        }
    }
    catch { $upnp = @($upnp) }
}
$fim = [DateTime]::Now.AddSeconds(6)
while ([DateTime]::Now -lt $fim -and @(@($pings) + @($buscas) | Where-Object { $_ -and -not $_.t.IsCompleted }).Count) { Start-Sleep -Milliseconds 100 }
$rota = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Where-Object { $_.NextHop -ne '0.0.0.0' } | Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1
Gravar-Saida $Saida ([pscustomobject]@{
    roteador = [string]$rota.NextHop
    # Depois dos pings, para a tabela ja ter quem respondeu
    vizinhos = @(Ler-Vizinhos)
    nomes = @($buscas | Where-Object { "$($_.t.Status)" -eq 'RanToCompletion' } | ForEach-Object { [pscustomobject]@{ ip = $_.ip; nome = [string]$_.t.Result.HostName } })
    respondem = @($pings | Where-Object { "$($_.t.Status)" -eq 'RanToCompletion' -and "$($_.t.Result.Status)" -eq 'Success' } | ForEach-Object { $_.ip })
    upnp = @($upnp)
})
