# So le. Quem usa a camera e o microfone, e onde um espiao de teclado ou de senhas costuma se prender.
# A linha de comando dos programas e olhada aqui dentro, e so sai a resposta "parece mineracao".
param([string]$Entrada, [string]$Saida)
. "$PSScriptRoot\comum.ps1"
$e = $(if ($Entrada) { Ler-Entrada $Entrada } else { $null })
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
# So a assinatura de uma lista de arquivos, para o app dizer se um programa conhecido e mesmo do dono
if ($e.assinaturas) {
    Gravar-Saida $Saida @(foreach ($c in @($e.assinaturas)) { [pscustomobject]@{ caminho = [string]$c; assinatura = (Assinatura $c) } })
    return
}
# ---------- Procura mais funda por keylogger, so quando a pessoa pede ----------
$capturas = @(); $scripts = @(); $injetadas = @()
if ($e.completo) {
    Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
public static class Leitor {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern uint QueryDosDevice(string letra, StringBuilder volume, int tamanho);
    // C: para \Device\HarddiskVolume3
    public static string Volume(string letra) {
        try { StringBuilder s = new StringBuilder(512); return QueryDosDevice(letra, s, 512) == 0 ? "" : s.ToString(); }
        catch (Exception) { return ""; }
    }
    // Bibliotecas de antivirus aparecem como \\?\GLOBALROOT\Device\HarddiskVolume3\pasta, e assim o Windows nao acha o arquivo
    public static string Comum(string caminho, string[] letras, string[] volumes) {
        int i = caminho.IndexOf("\\Device\\", StringComparison.OrdinalIgnoreCase);
        if (i < 0) return caminho.StartsWith("\\\\?\\") && caminho.Length > 6 && caminho[5] == ':' ? caminho.Substring(4) : caminho;
        string resto = caminho.Substring(i);
        for (int n = 0; n < letras.Length; n++)
            if (volumes[n].Length > 0 && resto.StartsWith(volumes[n] + "\\", StringComparison.OrdinalIgnoreCase)) return letras[n] + resto.Substring(volumes[n].Length);
        return caminho;
    }
    static readonly string[] Nomes = { "SetWindowsHookEx", "GetAsyncKeyState", "RegisterRawInputDevices", "GetRawInputData", "GetKeyboardState" };
    // Quais funcoes de captura de teclado o programa traz dentro dele
    public static string[] Funcoes(string arquivo) {
        System.Collections.Generic.List<string> r = new System.Collections.Generic.List<string>();
        try {
            if (new FileInfo(arquivo).Length > 60 * 1024 * 1024) return r.ToArray();
            string t = System.Text.Encoding.GetEncoding(28591).GetString(File.ReadAllBytes(arquivo));
            foreach (string n in Nomes) if (t.IndexOf(n, StringComparison.Ordinal) >= 0) r.Add(n);
        }
        catch (Exception) { }
        return r.ToArray();
    }
}
'@
    $abertos = @(Get-Process | Where-Object { $_.Path })
    $doWindows = "$env:SystemRoot\"
    foreach ($g in $abertos | Group-Object Path) {
        if ($g.Name.StartsWith($doWindows, [StringComparison]::OrdinalIgnoreCase)) { continue }
        # Com janela aberta e a vista nao e o jeito de um keylogger
        if (@($g.Group | Where-Object { [int64]$_.MainWindowHandle -ne 0 }).Count) { continue }
        $f = @([Leitor]::Funcoes($g.Name))
        if (-not $f.Count) { continue }
        $a = Assinatura $g.Name
        if ($a.situacao -ne 'Valid') { $capturas += [pscustomobject]@{ caminho = $g.Name; funcoes = $f; assinatura = $a } }
    }
    # Scripts abertos que leem o teclado
    foreach ($p in Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(pythonw?|py|pyw|node|wscript|cscript|powershell|pwsh|autohotkey\w*)\.exe$' }) {
        foreach ($m in [regex]::Matches([string]$p.CommandLine, '(?:"([^"]+\.(?:pyw?|js|vbs|ps1|ahk))"|(\S+\.(?:pyw?|js|vbs|ps1|ahk)))')) {
            $c = $(if ($m.Groups[1].Value) { $m.Groups[1].Value } else { $m.Groups[2].Value })
            if (-not [IO.File]::Exists($c) -or (New-Object IO.FileInfo $c).Length -gt 5MB) { continue }
            if ([IO.File]::ReadAllText($c) -match 'pynput|pyHook|keyboard\.(hook|on_press|record|read_event)|GetAsyncKeyState|SetWindowsHookEx|iohook|uiohook|InputHook\(') { $scripts += [pscustomobject]@{ caminho = $c; programa = [string]$p.Name } }
        }
    }
    # Bibliotecas que aparecem dentro de programas de outros donos. E assim que um gancho de teclado se espalha.
    $letras = @([IO.DriveInfo]::GetDrives() | ForEach-Object { $_.Name.TrimEnd('\') })
    $volumes = @($letras | ForEach-Object { [Leitor]::Volume($_) })
    $dentro = @{}
    foreach ($p in $abertos) {
        $casa = [IO.Path]::GetDirectoryName($p.Path)
        foreach ($m in $p.Modules) {
            $d = [Leitor]::Comum([string]$m.FileName, $letras, $volumes)
            if (-not $d -or $d.StartsWith($doWindows, [StringComparison]::OrdinalIgnoreCase) -or $d -notlike '*.dll') { continue }
            if (-not $dentro[$d]) { $dentro[$d] = @{} }
            $dentro[$d][$casa] = 1
        }
    }
    foreach ($d in $dentro.Keys) {
        if ($dentro[$d].Count -lt 3) { continue }
        $a = Assinatura $d
        if ($a.situacao -ne 'Valid') { $injetadas += [pscustomobject]@{ caminho = $d; programas = $dentro[$d].Count; assinatura = $a } }
    }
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
    ganchos = @($(if ($janelas.LoadAppInit_DLLs -eq 1) { [string]$janelas.AppInit_DLLs -split '[ ,;]+' | Where-Object { $_ } }) | ForEach-Object { [pscustomobject]@{ caminho = [string]$_; assinatura = (Assinatura $_) } })
    senhasDoWindows = @(@($lsa.'Notification Packages') + @($lsa.'Security Packages') + @($lsa.'Authentication Packages') | Where-Object { $_ -and $_ -ne '""' } | Select-Object -Unique | ForEach-Object {
        # Sem pasta nem extensao, o Windows procura na pasta do sistema
        $c = [IO.Path]::Combine("$env:SystemRoot\System32", [string]$_)
        if (-not [IO.Path]::HasExtension($c)) { $c += '.dll' }
        [pscustomobject]@{ nome = [string]$_; caminho = $c; assinatura = (Assinatura $c) } })
    capturas = @($capturas)
    scripts = @($scripts)
    injetadas = @($injetadas)
    completo = [bool]$e.completo
    login = [pscustomobject]@{ shell = [string]$login.Shell; entrada = [string]$login.Userinit }
    conexoes = @(Get-NetTCPConnection -State Established | ForEach-Object { [pscustomobject]@{ pid = [int]$_.OwningProcess; ip = [string]$_.RemoteAddress; porta = [int]$_.RemotePort } })
})
