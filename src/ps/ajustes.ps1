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
if ($e.acao -eq 'ler') {
    # BatteryStatus 1 = usando a bateria
    $naTomada = -not @(Get-CimInstance Win32_Battery | Where-Object { $_.BatteryStatus -eq 1 }).Count
    $guid = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'
    Gravar-Saida $Saida ([pscustomobject]@{
        valores = @(foreach ($v in @($e.valores)) { [pscustomobject]@{ chave = $v.chave; nome = $v.nome; valor = (Get-ItemProperty -LiteralPath $v.chave -Name $v.nome).($v.nome) } })
        servicos = @(foreach ($n in @($e.servicos)) { [pscustomobject]@{ nome = $n; estado = (Ler-Servico $n) } })
        # O controle deslizante de energia do Windows, que fica por cima do plano
        sobreposicao = [string](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes').$(if ($naTomada) { 'ActiveOverlayAcPowerScheme' } else { 'ActiveOverlayDcPowerScheme' })
        naTomada = $naTomada
        nomes = @(foreach ($l in @(& $powercfg /list)) { if ($l -match "($guid)\s*\((.+)\)") { [pscustomobject]@{ guid = $Matches[1]; nome = $Matches[3] } } })
        plano = [regex]::Match((& $powercfg /getactivescheme), $guid).Value
        planos = @([regex]::Matches((& $powercfg /list | Out-String), $guid) | ForEach-Object { $_.Value })
    })
    return
}
Gravar-Saida $Saida @(foreach ($o in @($e.ops)) {
    $erro = $null
    try {
        switch ($o.tipo) {
            'valor' {
                if ($null -eq $o.valor) { Remove-ItemProperty -LiteralPath $o.chave -Name $o.nome -ErrorAction SilentlyContinue }
                else {
                    if (-not (Test-Path -LiteralPath $o.chave)) { New-Item -Path $o.chave -Force -ErrorAction Stop | Out-Null }
                    New-ItemProperty -LiteralPath $o.chave -Name $o.nome -Value ([int]$o.valor) -PropertyType DWord -Force -ErrorAction Stop | Out-Null
                }
            }
            'servico' {
                if ($o.inicio) { Set-Service -Name $o.nome -StartupType $o.inicio -ErrorAction Stop }
                if ($o.rodar) { Start-Service -Name $o.nome -ErrorAction Stop } else { Stop-Service -Name $o.nome -Force -ErrorAction Stop }
            }
            'plano' { & $powercfg /setactive $o.guid; if ($LASTEXITCODE) { throw 'O Windows recusou o plano de energia' } }
            default { throw 'Ajuste desconhecido' }
        }
    }
    catch { $erro = $_.Exception.Message }
    [pscustomobject]@{ ok = -not $erro; erro = $erro }
})
