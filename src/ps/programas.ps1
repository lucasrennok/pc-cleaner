param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"

$programas = @(foreach ($raiz in $raizesUninstall) {
    foreach ($k in Get-ChildItem $raiz) {
        $p = Get-ItemProperty -LiteralPath $k.PSPath
        if (-not $p.DisplayName -or $p.SystemComponent -eq 1 -or $p.ParentKeyName -or -not $p.UninstallString) { continue }
        [pscustomobject]@{
            chave = "$raiz\$($k.PSChildName)"; nome = [string]$p.DisplayName; versao = [string]$p.DisplayVersion
            empresa = [string]$p.Publisher; instaladoEm = [string]$p.InstallDate; kb = [double]$p.EstimatedSize; pasta = [string]$p.InstallLocation
        }
    }
})
$loja = @(Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.NonRemovable -and $_.SignatureKind -ne 'System' } | ForEach-Object {
    [pscustomobject]@{ pacote = $_.PackageFullName; nome = $_.Name; versao = [string]$_.Version; empresa = [string]$_.Publisher }
})
# O Windows guarda quando cada programa foi aberto (UserAssist, com os nomes em ROT13)
$usos = @(foreach ($guid in '{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}', '{F4E57C4B-2036-45F0-A9AB-443BCFE33D9F}') {
    $k = Get-Item "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist\$guid\Count"
    foreach ($n in $k.GetValueNames()) {
        $b = $k.GetValue($n)
        if ($b -isnot [byte[]] -or $b.Length -lt 68) { continue }
        $ft = [BitConverter]::ToInt64($b, 60)
        if ($ft -le 0) { continue }
        [pscustomobject]@{ nome = $n; quando = [DateTimeOffset]::FromFileTime($ft).ToUnixTimeMilliseconds() }
    }
})
Gravar-Saida $Saida ([pscustomobject]@{ programas = $programas; loja = $loja; usos = $usos })
