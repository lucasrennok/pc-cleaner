# Le ou muda os ajustes de desempenho. As chaves possiveis vem de src/main/ajustes.ts.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
$powercfg = "$env:SystemRoot\System32\powercfg.exe"
function Ler-Servico($n) {
    $s = Get-Service -Name $n
    if (-not $s) { return $null }
    return [pscustomobject]@{ inicio = [string]$s.StartType; rodando = [string]$s.Status -eq 'Running' }
}
$wifiGrupo = '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1'
$wifiItem = '12bbebe6-58d6-4636-95bb-3217ef867c1a'
function Ler-Wifi {
    if (-not @(Get-NetAdapter -Physical | Where-Object { [string]$_.PhysicalMediaType -match '802\.11' }).Count) { return $null }
    # Os dois ultimos numeros sao o valor na tomada e na bateria, em qualquer idioma
    $n = @([regex]::Matches((& $powercfg /query SCHEME_CURRENT $wifiGrupo $wifiItem | Out-String), '0x[0-9a-fA-F]{8}') | ForEach-Object { [Convert]::ToInt32($_.Value, 16) })
    if ($n.Count -lt 2) { return $null }
    return $n[$n.Count - 2]
}
if ($e.acao -eq 'ler') {
    # BatteryStatus 1 = usando a bateria
    $naTomada = -not @(Get-CimInstance Win32_Battery | Where-Object { $_.BatteryStatus -eq 1 }).Count
    $guid = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'
    Gravar-Saida $Saida ([pscustomobject]@{
        valores = @(foreach ($v in @($e.valores)) { [pscustomobject]@{ chave = $v.chave; nome = $v.nome; valor = (Get-ItemProperty -LiteralPath $v.chave -Name $v.nome).($v.nome) } })
        servicos = @(foreach ($n in @($e.servicos)) { [pscustomobject]@{ nome = $n; estado = (Ler-Servico $n) } })
        wifi = (Ler-Wifi)
        recursos = @(foreach ($n in @($e.recursos)) { $r = Get-CimInstance Win32_OptionalFeature -Filter "Name='$($n -replace '[^A-Za-z0-9-]')'" | Where-Object { $_.Name -eq $n }; if ($r) { [pscustomobject]@{ nome = $n; ligado = $r.InstallState -eq 1 } } })
        usaMaquinaVirtual = [bool]((Get-Service -Name 'com.docker.service') -or @(Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Lxss').Count)
        # O controle deslizante de energia do Windows, que fica por cima do plano
        sobreposicao = [string](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes').$(if ($naTomada) { 'ActiveOverlayAcPowerScheme' } else { 'ActiveOverlayDcPowerScheme' })
        naTomada = $naTomada
        nomes = @(foreach ($l in @(& $powercfg /list)) { if ($l -match "($guid)\s*\((.+)\)") { [pscustomobject]@{ guid = $Matches[1]; nome = $Matches[3] } } })
        plano = [regex]::Match((& $powercfg /getactivescheme), $guid).Value
        planos = @([regex]::Matches((& $powercfg /list | Out-String), $guid) | ForEach-Object { $_.Value })
    })
    return
}
$respostas = @(foreach ($o in @($e.ops)) {
    $erro = $null
    try {
        switch ($o.tipo) {
            'valor' {
                if ($null -eq $o.valor) { Remove-ItemProperty -LiteralPath $o.chave -Name $o.nome -ErrorAction SilentlyContinue }
                else {
                    if (-not (Test-Path -LiteralPath $o.chave)) { New-Item -Path $o.chave -Force -ErrorAction Stop | Out-Null }
                    if ($o.valor -is [string]) { New-ItemProperty -LiteralPath $o.chave -Name $o.nome -Value $o.valor -PropertyType String -Force -ErrorAction Stop | Out-Null }
                    else { New-ItemProperty -LiteralPath $o.chave -Name $o.nome -Value ([int]$o.valor) -PropertyType DWord -Force -ErrorAction Stop | Out-Null }
                }
            }
            'servico' {
                if ($o.inicio) { Set-Service -Name $o.nome -StartupType $o.inicio -ErrorAction Stop }
                if ($o.rodar) { Start-Service -Name $o.nome -ErrorAction Stop } else { Stop-Service -Name $o.nome -Force -ErrorAction Stop }
            }
            'plano' { & $powercfg /setactive $o.guid | Out-Null; if ($LASTEXITCODE) { throw 'O Windows recusou o plano de energia' } }
            'wifi' {
                & $powercfg /setacvalueindex SCHEME_CURRENT $wifiGrupo $wifiItem ([int]$o.nivel) | Out-Null
                if ($LASTEXITCODE) { throw 'O Windows recusou a mudanca no Wi-Fi' }
                & $powercfg /setactive SCHEME_CURRENT | Out-Null
            }
            'recurso' {
                if ($o.ligar) { Enable-WindowsOptionalFeature -Online -FeatureName $o.nome -All -NoRestart -WarningAction SilentlyContinue -ErrorAction Stop | Out-Null }
                else { Disable-WindowsOptionalFeature -Online -FeatureName $o.nome -NoRestart -WarningAction SilentlyContinue -ErrorAction Stop | Out-Null }
            }
            default { throw 'Ajuste desconhecido' }
        }
    }
    catch { $erro = $_.Exception.Message }
    [pscustomobject]@{ ok = -not $erro; erro = $erro }
})
# Estes dois o Windows so le ao entrar. Avisando, valem na hora. Se falhar, ficam para o proximo login.
if (@($e.ops | Where-Object { $_.chave -like '*Control Panel\Mouse' }).Count) {
    try {
        Add-Type -Namespace PCCleaner -Name Mouse -MemberDefinition '[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint acao, uint n, int[] valor, uint avisar);'
        $m = Get-ItemProperty -LiteralPath 'HKCU:\Control Panel\Mouse'
        [PCCleaner.Mouse]::SystemParametersInfo(4, 0, [int[]]@([int]$m.MouseThreshold1, [int]$m.MouseThreshold2, [int]$m.MouseSpeed), 2) | Out-Null
    }
    catch { $null = $_ }
}
if (@($e.ops | Where-Object { $_.nome -eq 'ToastEnabled' }).Count) { Get-Service -Name 'WpnUserService*' | Restart-Service -Force }
Gravar-Saida $Saida $respostas
