# So le. Junta o que esta aberto, o que abre sozinho e o que chegou ha pouco, com a assinatura de cada arquivo.
# Com "arquivos" na entrada, olha so esses caminhos.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
$achados = @{}
function Juntar($caminho, $onde, $idProcesso) {
    if (-not $caminho -or -not [IO.File]::Exists($caminho)) { return }
    $k = $caminho.ToLower()
    if (-not $achados.ContainsKey($k)) { $achados[$k] = [pscustomobject]@{ caminho = $caminho; onde = @(); processos = @() } }
    if ($achados[$k].onde -notcontains $onde) { $achados[$k].onde += $onde }
    if ($idProcesso) { $achados[$k].processos += [int]$idProcesso }
}
$perigosas = '.exe', '.scr', '.com', '.pif', '.bat', '.cmd', '.vbs', '.vbe', '.jse', '.wsf', '.hta', '.ps1', '.msi'

if ($e.arquivos) { foreach ($a in $e.arquivos) { Juntar $a 'novo' $null } }
else {
    Get-CimInstance Win32_Process | ForEach-Object { Juntar $_.ExecutablePath 'aberto' $_.ProcessId }
    foreach ($chave in $chavesRun) { $k = Get-Item $chave; if ($k) { foreach ($n in $k.GetValueNames()) { Juntar (Obter-Caminho $k.GetValue($n)) 'inicializacao' $null } } }
    foreach ($p in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup')) {
        Get-ChildItem -LiteralPath $p -File | Where-Object { $perigosas -contains $_.Extension } | ForEach-Object { Juntar $_.FullName 'inicializacao' $null }
    }
    Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' } | ForEach-Object { foreach ($a in $_.Actions) { Juntar (Obter-Caminho $a.Execute) 'tarefa' $null } }
    Get-CimInstance Win32_Service | Where-Object { $_.StartMode -ne 'Disabled' } | ForEach-Object { Juntar (Obter-Caminho $_.PathName) 'servico' $null }
    Get-CimInstance Win32_SystemDriver | Where-Object { $_.State -eq 'Running' } | ForEach-Object {
        Juntar (Obter-Caminho ($_.PathName -replace '^\\SystemRoot', $env:SystemRoot -replace '^system32', "$env:SystemRoot\system32")) 'driver' $null }
    $desde = (Get-Date).AddDays(-30)
    $lugares = @(@($(if ($e.baixados) { $e.baixados } else { "$HOME\Downloads" }), 2), @($(if ($e.mesa) { $e.mesa } else { "$HOME\Desktop" }), 0), @($(if ($e.temp) { $e.temp } else { $env:TEMP }), 1), @($env:APPDATA, 0), @($env:LOCALAPPDATA, 0), @($env:PUBLIC, 2), @($env:ProgramData, 0))
    foreach ($l in $lugares) {
        Get-ChildItem -LiteralPath $l[0] -File -Recurse -Depth $l[1] -Force | Where-Object { $perigosas -contains $_.Extension -and $_.CreationTime -gt $desde } |
            Select-Object -First 200 | ForEach-Object { Juntar $_.FullName 'recente' $null }
    }
}
$itens = @(foreach ($a in $achados.Values) {
    $s = Get-AuthenticodeSignature -LiteralPath $a.caminho
    $f = [IO.FileInfo]$a.caminho
    # So o proprio Windows consegue gravar no que pertence ao TrustedInstaller
    $doWindows = $a.caminho -like "$env:SystemRoot\*" -and [string](Get-Acl -LiteralPath $a.caminho).Owner -match 'TrustedInstaller'
    [pscustomobject]@{ caminho = $a.caminho; doWindows = $doWindows; onde = @($a.onde); processos = @($a.processos); bytes = [double]$f.Length
        assinatura = [string]$s.Status; assinante = if ($s.SignerCertificate) { ($s.SignerCertificate.Subject -replace '^CN="?([^",]+).*$', '$1') } else { '' } }
})
$cfg = 'HKLM:\SYSTEM\CurrentControlSet\Control'
Gravar-Saida $Saida ([pscustomobject]@{
    itens = $itens
    antivirus = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object {
        [pscustomobject]@{ nome = $_.displayName; ligado = (($_.productState -shr 8) -band 0xF0) -eq 0x10; atualizado = ($_.productState -band 0xFF) -eq 0 } })
    secureBoot = (Get-ItemProperty "$cfg\SecureBoot\State").UEFISecureBootEnabled
    integridadeMemoria = (Get-ItemProperty "$cfg\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity").Enabled
    modoTeste = [string](Get-ItemProperty $cfg).SystemStartOptions -match 'TESTSIGNING'
    # Persistencia pelo WMI: some das listas comuns de inicializacao. BVTConsumer e SCM sao do Windows.
    wmi = @(Get-CimInstance -Namespace root/subscription -ClassName __EventConsumer | Where-Object {
        $_.CimClass.CimClassName -in 'CommandLineEventConsumer', 'ActiveScriptEventConsumer' -and $_.Name -ne 'BVTConsumer' } | ForEach-Object { [string]$_.Name })
})
