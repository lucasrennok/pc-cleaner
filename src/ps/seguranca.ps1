# So le. Nenhuma senha, token ou linha de comando completa sai daqui.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
function Valor($chave, $nome) { return (Get-ItemProperty -LiteralPath $chave).$nome }
$nt = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$pol = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Policies\System'
$so = Get-CimInstance Win32_OperatingSystem
$wl = Get-ItemProperty "$nt\Winlogon"
$net = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$kb = Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1
$maquina = @(Get-ChildItem Cert:\LocalMachine\Root, Cert:\LocalMachine\AuthRoot | ForEach-Object { $_.Thumbprint })

Gravar-Saida $Saida ([pscustomobject]@{
    windows = "$($so.Caption) $(Valor $nt 'DisplayVersion')"
    ultimaAtualizacao = if ($kb) { [DateTimeOffset]::new($kb.InstalledOn).ToUnixTimeMilliseconds() } else { $null }
    # productState: o segundo byte diz se esta ligado (0x10) e o ultimo se esta atualizado (0x00)
    antivirus = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object {
        [pscustomobject]@{ nome = $_.displayName; ligado = (($_.productState -shr 8) -band 0xF0) -eq 0x10; atualizado = ($_.productState -band 0xFF) -eq 0 } })
    firewallDesligado = @(Get-NetFirewallProfile | Where-Object { "$($_.Enabled)" -ne 'True' } | ForEach-Object { $_.Name })
    uac = (Valor $pol 'EnableLUA'); uacAviso = (Valor $pol 'ConsentPromptBehaviorAdmin')
    rdpBloqueado = (Valor 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server' 'fDenyTSConnections')
    smb1 = (Valor 'HKLM:\SYSTEM\CurrentControlSet\Services\LanmanServer\Parameters' 'SMB1')
    senhaDeLoginSalva = [bool]$wl.DefaultPassword
    proxyLigado = $net.ProxyEnable -eq 1; proxyAutomatico = [bool]$net.AutoConfigURL
    hosts = @(Get-Content "$env:SystemRoot\System32\drivers\etc\hosts" | Where-Object { $_ -match '^\s*[0-9a-fA-F:.]+\s' } | ForEach-Object { "$_".Trim() })
    depuradores = @(Get-ChildItem "$nt\Image File Execution Options" | Where-Object { $_.GetValue('Debugger') } | ForEach-Object { $_.PSChildName })
    certificados = @(Get-ChildItem Cert:\CurrentUser\Root | Where-Object { $maquina -notcontains $_.Thumbprint } | ForEach-Object { $_.Subject })
    sempreAdmin = @(foreach ($r in 'HKCU', 'HKLM') { $c = Get-Item "${r}:\Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers"
        if ($c) { $c.GetValueNames() | Where-Object { $c.GetValue($_) -match 'RUNASADMIN' } } })
    servicos = @(Get-CimInstance Win32_Service | ForEach-Object { $c = Obter-Caminho $_.PathName
        if ($c -match '\\(AppData|Temp)\\') { "$($_.DisplayName) ($c)" } })
    autoplayDesligado = (Valor 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\AutoplayHandlers' 'DisableAutoplay')
    autorunPolitica = @((Valor 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer' 'NoDriveTypeAutoRun'), (Valor 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer' 'NoDriveTypeAutoRun') | Where-Object { $null -ne $_ })[0]
    suporte = [pscustomobject]@{ compilacao = [int](Valor $nt 'CurrentBuildNumber'); versao = [string](Valor $nt 'DisplayVersion'); edicao = [string](Valor $nt 'EditionID')
        esu = (Valor 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows\ConsumerESU' 'ESUEligibility') }
    portas = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalAddress -in '0.0.0.0', '::' -and $_.LocalPort -lt 49152 } | Sort-Object LocalPort -Unique |
        ForEach-Object { [pscustomobject]@{ porta = $_.LocalPort; programa = [string](Get-Process -Id $_.OwningProcess).ProcessName } })
})
