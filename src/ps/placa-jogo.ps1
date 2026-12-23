# Le ou muda qual placa de video cada jogo usa, no mesmo lugar da tela de Elementos graficos do Windows.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
$chave = 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
if ($e.acao -eq 'ler') {
    $k = Get-Item -LiteralPath $chave
    Gravar-Saida $Saida ([pscustomobject]@{
        placas = @(Get-CimInstance Win32_VideoController | ForEach-Object { [string]$_.Name })
        escolhas = @(if ($k) { foreach ($n in $k.GetValueNames()) { if ($n -match '^[A-Za-z]:\\') { [pscustomobject]@{ caminho = $n; valor = [string]$k.GetValue($n) } } } })
    })
    return
}
$erro = $null
try {
    if ($e.caminho -notmatch '^[A-Za-z]:\\[^"<>|*?]+\.exe$') { throw 'Caminho invalido' }
    if ($null -eq $e.valor) { Remove-ItemProperty -LiteralPath $chave -Name (Nome-Exato $e.caminho) -ErrorAction SilentlyContinue }
    else {
        if (-not (Test-Path -LiteralPath $chave)) { New-Item -Path $chave -Force -ErrorAction Stop | Out-Null }
        New-ItemProperty -LiteralPath $chave -Name $e.caminho -Value ([string]$e.valor) -PropertyType String -Force -ErrorAction Stop | Out-Null
    }
}
catch { $erro = $_.Exception.Message }
Gravar-Saida $Saida ([pscustomobject]@{ ok = -not $erro; erro = $erro })
