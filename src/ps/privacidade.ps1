# So le. Quem usa a camera e o microfone, e onde um espiao de teclado ou de senhas costuma se prender.
# A linha de comando dos programas e olhada aqui dentro, e so sai a resposta "parece mineracao".
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
function Quando($v) { if ($v -gt 0) { return [DateTimeOffset]::FromFileTime([long]$v).ToUnixTimeMilliseconds() }; return $null }
function Ler-Uso($recurso) {
    foreach ($raiz in 'HKCU:', 'HKLM:') {
        $base = "$raiz\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$recurso"
        foreach ($k in @(Get-ChildItem $base) + @(Get-ChildItem "$base\NonPackaged")) {
            if (-not $k -or $k.PSChildName -eq 'NonPackaged') { continue }
            $inicio = $k.GetValue('LastUsedTimeStart')
            if (-not $inicio) { continue }
            $fim = $k.GetValue('LastUsedTimeStop')
            [pscustomobject]@{ recurso = $recurso; programa = ($k.PSChildName -replace '#', '\'); inicio = (Quando $inicio); fim = (Quando $fim); emUso = [bool]($null -ne $fim -and $fim -eq 0) }
        }
    }
}
function Assinatura($caminho) {
    if (-not $caminho -or -not [IO.File]::Exists($caminho)) { return $null }
    $s = Get-AuthenticodeSignature -LiteralPath $caminho
    return [pscustomobject]@{ situacao = [string]$s.Status; dono = $(if ($s.SignerCertificate) { ($s.SignerCertificate.Subject -replace '^CN="?([^",]+).*$', '$1') } else { '' }) }
}
$mineracao = 'stratum\+(tcp|ssl|tls)|--donate-level|--algo[= ](rx|kawpow|ethash|etchash|octopus|autolykos)|-o pool\.|--coin[= ]'
$lsa = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
$janelas = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows'
$login = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
Gravar-Saida $Saida ([pscustomobject]@{
    usos = @(Ler-Uso 'webcam') + @(Ler-Uso 'microphone')
    processos = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath } | ForEach-Object {
        [pscustomobject]@{ pid = [int]$_.ProcessId; nome = [string]$_.Name; caminho = [string]$_.ExecutablePath; minera = [string]$_.CommandLine -match $mineracao } })
    programas = @(foreach ($r in $raizesUninstall) { Get-ChildItem $r | ForEach-Object { [string]$_.GetValue('DisplayName') } | Where-Object { $_ } }) | Select-Object -Unique
    servicos = @(Get-CimInstance Win32_Service | Where-Object { $_.State -eq 'Running' } | ForEach-Object { [string]$_.DisplayName })
    # Filtros entre o teclado e o Windows. Veem cada tecla, entao so os conhecidos deveriam estar aqui.
    filtros = @(foreach ($f in (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e96b-e325-11ce-bfc1-08002be10318}').UpperFilters) {
        if (-not $f -or $f -eq 'kbdclass') { continue }
        $c = Obter-Caminho (([string](Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\$f").ImagePath) -replace '^\\SystemRoot', $env:SystemRoot -replace '^system32', "$env:SystemRoot\system32")
        [pscustomobject]@{ nome = [string]$f; caminho = [string]$c; assinatura = (Assinatura $c) } })
    # Bibliotecas que entram em todos os programas, ou que recebem a senha do Windows
    ganchos = @($(if ($janelas.LoadAppInit_DLLs -eq 1) { [string]$janelas.AppInit_DLLs -split '[ ,;]+' | Where-Object { $_ } }))
    senhasDoWindows = @(@($lsa.'Notification Packages') + @($lsa.'Security Packages') + @($lsa.'Authentication Packages') | Where-Object { $_ -and $_ -ne '""' } | Select-Object -Unique)
    login = [pscustomobject]@{ shell = [string]$login.Shell; entrada = [string]$login.Userinit }
    conexoes = @(Get-NetTCPConnection -State Established | ForEach-Object { [pscustomobject]@{ pid = [int]$_.OwningProcess; ip = [string]$_.RemoteAddress; porta = [int]$_.RemotePort } })
})
