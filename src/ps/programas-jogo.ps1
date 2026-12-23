# Fecha, reabre ou muda a prioridade de programas, sempre pelo caminho exato.
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = Ler-Entrada $Entrada
function Achar($c) { @(Get-Process | Where-Object { $_.Path -eq $c }) }
Gravar-Saida $Saida @(foreach ($c in @($e.caminhos)) {
    $erro = $null
    $fez = $true
    try {
        $ps = Achar $c
        switch ($e.acao) {
            'fechar' {
                if (-not $ps) { $fez = $false; break }
                $comJanela = @($ps | Where-Object { $_.MainWindowHandle -ne 0 })
                foreach ($p in $comJanela) { $p.CloseMainWindow() | Out-Null }
                for ($i = 0; $i -lt 12 -and (Achar $c); $i++) { Start-Sleep -Milliseconds 500 }
                $sobrou = Achar $c
                # Uma janela que nao fechou pode estar perguntando se quer salvar: nunca forca
                if (@($sobrou | Where-Object { $_.MainWindowHandle -ne 0 }).Count) { throw 'O programa pediu alguma confirmacao e ficou aberto' }
                if ($sobrou) { $sobrou | Stop-Process -Force -ErrorAction Stop }
            }
            # Pelo Explorador, para abrir sem os poderes de administrador do app
            'abrir' { if ($ps) { $fez = $false } elseif ([IO.File]::Exists($c)) { Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList "`"$c`"" -ErrorAction Stop } else { throw 'O programa nao existe mais' } }
            'baixar' { if (-not $ps) { $fez = $false }; foreach ($p in $ps) { if ([string]$p.PriorityClass -eq 'Normal') { $p.PriorityClass = 'Idle' } } }
            'normalizar' { foreach ($p in $ps) { if ([string]$p.PriorityClass -eq 'Idle') { $p.PriorityClass = 'Normal' } } }
            'acelerar' { if (-not $ps) { $fez = $false }; foreach ($p in $ps) { if ([string]$p.PriorityClass -eq 'Normal') { $p.PriorityClass = 'High' } } }
            'desacelerar' { foreach ($p in $ps) { if ([string]$p.PriorityClass -eq 'High') { $p.PriorityClass = 'Normal' } } }
            default { throw 'Acao desconhecida' }
        }
    }
    catch { $erro = $_.Exception.Message; $fez = $false }
    [pscustomobject]@{ caminho = $c; fez = $fez; erro = $erro }
})
