# Ventoinha de notebooks de outras marcas, pelo caminho que o programa de cada fabricante usa. Usado por sensores.ps1.
# Cada marca diz como ler, mandar e devolver. "ajuste" e "percentual" ou "maximo", quando so da para ligar tudo.
# De onde vieram os comandos: g-helper (ASUS), tcc-g15 e alienware-wmi do Linux (Dell), LenovoLegionToolkit (Lenovo),
# OmenHwCtl e hp-wmi do Linux (HP) e acer-wmi do Linux (Acer).
Add-Type -ErrorAction Stop -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Asus {
    // O driver que a ASUS instala em todo notebook dela
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string n, uint a, uint s, IntPtr z, uint c, uint f, IntPtr t);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint c, byte[] e, uint te, byte[] s, uint ts, ref uint n, IntPtr z);
    static IntPtr h = new IntPtr(-1);
    public static bool Abrir() {
        try { h = CreateFile(@"\\.\ATKACPI", 0xC0000000, 3, IntPtr.Zero, 3, 0x80, IntPtr.Zero); return h != new IntPtr(-1); }
        catch (Exception) { return false; }
    }
    static byte[] Chamar(uint metodo, uint item, byte[] dados) {
        byte[] e = new byte[12 + dados.Length], s = new byte[16];
        BitConverter.GetBytes(metodo).CopyTo(e, 0); BitConverter.GetBytes((uint)(4 + dados.Length)).CopyTo(e, 4);
        BitConverter.GetBytes(item).CopyTo(e, 8); dados.CopyTo(e, 12);
        uint n = 0;
        return DeviceIoControl(h, 0x0022240C, e, (uint)e.Length, s, 16, ref n, IntPtr.Zero) ? s : new byte[16];
    }
    // Negativo quer dizer que o modelo nao tem
    public static int Ler(uint item) { return BitConverter.ToInt32(Chamar(0x53545344, item, new byte[4]), 0) - 65536; }
    public static bool TemCurva(uint item) { foreach (byte b in Chamar(0x53545344, item, new byte[4])) if (b != 0) return true; return false; }
    public static bool Mandar(uint item, byte[] dados) { return BitConverter.ToInt32(Chamar(0x53564544, item, dados), 0) == 1; }
}
'@

function Achar-Wmi($classe) { Get-WmiObject -Namespace 'root\WMI' -Class $classe -ErrorAction SilentlyContinue | Select-Object -First 1 }
# O primeiro valor que o metodo devolve, seja qual for o nome dele
function Saida-Wmi($r) {
    foreach ($p in $r.PSObject.Properties) { if ($p.Name -notlike '__*' -and $p.Name -notin 'ReturnValue', 'PSComputerName' -and $p.Value -is [ValueType]) { return $p.Value } }
    return $null
}
function Grau($t) { if ($t -gt 0 -and $t -lt 126) { return [int]$t }; return $null }
function Exigir-Certo($ok) { if (-not $ok) { throw 'O notebook recusou o comando da ventoinha' } }

function Marca-Asus {
    if (-not [Asus]::Abrir()) { return $null }
    $modo = [Asus]::Ler(0x00120075)
    $curva = $modo -ge 0 -and [Asus]::TemCurva(0x00110024)
    return @{
        nome = 'asus'
        ajuste = $(if ($curva) { 'percentual' } else { $null })
        modo = $(if ($modo -in 0, 1, 2) { $modo } else { 0 })
        ler = {
            foreach ($f in @('Processador', 0x00110013, 0x00120094), @('Placa de video', 0x00110014, 0x00120097)) {
                $v = [Asus]::Ler($f[1]) -band 0xFFFF
                @{ nome = $f[0]; rpm = $(if ($v -le 120) { $v * 100 } else { $null }); porcento = $null; temp = (Grau ([Asus]::Ler($f[2]))) }
            }
        }
        mandar = { param($p, $m)
            # Uma curva reta na velocidade pedida, que ainda assim vai a 100% em 90 graus, mesmo se o app travar
            $c = [byte[]](30, 40, 50, 60, 70, 80, 90, 100, $p, $p, $p, $p, $p, $p, 100, 100)
            Exigir-Certo ([Asus]::Mandar(0x00110024, $c))
            [Asus]::Mandar(0x00110025, $c) | Out-Null
        }
        # Escolher o modo de novo apaga a curva
        devolver = { param($m) [Asus]::Mandar(0x00120075, [BitConverter]::GetBytes([uint32]$m.modo)) | Out-Null }
    }
}

function Marca-Dell {
    $w = Achar-Wmi 'AWCCWmiMethodFunction'
    if (-not $w) { return $null }
    $resumo = [uint32](Saida-Wmi $w.Thermal_Information([uint32]2))
    $n = $resumo -band 0xFF
    if ($n -lt 1 -or $n -gt 6) { return $null }
    $fans = @(for ($i = 0; $i -lt $n; $i++) {
        $id = [uint32](Saida-Wmi $w.Thermal_Information([uint32](3 + $i * 0x100))) -band 0xFF
        @{ id = $id; sensor = [uint32](Saida-Wmi $w.GetFanSensors([uint32](2 + $id * 0x100))) -band 0xFF }
    })
    return @{
        nome = 'dell'; ajuste = 'percentual'; w = $w; fans = $fans
        modo = [uint32](Saida-Wmi $w.Thermal_Information([uint32]0x0B)) -band 0xFF
        ler = { param($m)
            $i = 0
            foreach ($f in $m.fans) {
                $rpm = Saida-Wmi $m.w.Thermal_Information([uint32](5 + $f.id * 0x100))
                @{ nome = $(if ($i -eq 0) { 'Processador' } elseif ($i -eq 1) { 'Placa de video' } else { "Ventoinha $($i + 1)" }); rpm = $(if ($rpm -lt 20000) { [int]$rpm } else { $null })
                    porcento = $null; temp = (Grau (Saida-Wmi $m.w.Thermal_Information([uint32](4 + $f.sensor * 0x100)))) }
                $i++
            }
        }
        # No modo personalizado (0), cada ventoinha soma a velocidade pedida a que o notebook ja usa
        mandar = { param($p, $m)
            Exigir-Certo ((Saida-Wmi $m.w.Thermal_Control([uint32]1)) -eq 0)
            foreach ($f in $m.fans) { Exigir-Certo ((Saida-Wmi $m.w.Thermal_Control([uint32](2 + $f.id * 0x100 + $p * 0x10000))) -eq 0) }
        }
        devolver = { param($m)
            foreach ($f in $m.fans) { $m.w.Thermal_Control([uint32](2 + $f.id * 0x100)) | Out-Null }
            $m.w.Thermal_Control([uint32](1 + $m.modo * 0x100)) | Out-Null
        }
    }
}

function Marca-Lenovo {
    $w = Achar-Wmi 'LENOVO_FAN_METHOD'
    if (-not $w -or $null -eq (Saida-Wmi $w.Fan_GetCurrentFanSpeed(0))) { return $null }
    return @{
        nome = 'lenovo'; ajuste = 'maximo'; w = $w
        ler = { param($m)
            foreach ($f in @('Processador', 0, 3), @('Placa de video', 1, 4)) {
                @{ nome = $f[0]; rpm = [int](Saida-Wmi $m.w.Fan_GetCurrentFanSpeed($f[1])); porcento = $null; temp = (Grau (Saida-Wmi $m.w.Fan_GetCurrentSensorTemperature($f[2]))) }
            }
        }
        mandar = { param($p, $m) $m.w.Fan_Set_FullSpeed(1) | Out-Null }
        devolver = { param($m) $m.w.Fan_Set_FullSpeed(0) | Out-Null }
    }
}

function Marca-Hp {
    $w = Get-CimInstance -Namespace 'root\wmi' -ClassName 'hpqBIntM' -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $w) { return $null }
    $m = @{
        nome = 'hp'; ajuste = 'maximo'; w = $w
        pedir = { param($m, [uint32]$tipo, [byte[]]$dados, $tamanho)
            $e = New-CimInstance -ClassName 'hpqBDataIn' -ClientOnly -Namespace 'root\wmi' -Property @{ Command = [uint32]0x20008; CommandType = $tipo; hpqBData = $dados; Size = [uint32]$dados.Length; Sign = [byte[]](0x53, 0x45, 0x43, 0x55) }
            $r = Invoke-CimMethod -InputObject $m.w -MethodName "hpqBIOSInt$tamanho" -Arguments @{ InData = $(if ($e.PSObject.BaseObject -is [CimInstance]) { $e.PSObject.BaseObject } else { $e }) }
            if ($null -eq $r -or $r.OutData.rwReturnCode -ne 0) { return $null }
            return , [byte[]]@($r.OutData.Data)
        }
        ler = { param($m)
            $v = & $m.pedir $m 0x2D ([byte[]](0, 0, 0, 0)) '128'
            $t = & $m.pedir $m 0x23 ([byte[]](1, 0, 0, 0)) '4'
            $i = 0
            foreach ($nome in 'Processador', 'Placa de video') { @{ nome = $nome; rpm = $(if ($v) { [int]$v[$i] * 100 } else { $null }); porcento = $null; temp = $null }; $i++ }
        }
        mandar = { param($p, $m) if ($null -eq (& $m.pedir $m 0x27 ([byte[]](1, 0, 0, 0)) '0')) { throw 'O notebook recusou o comando da ventoinha' } }
        devolver = { param($m) & $m.pedir $m 0x27 ([byte[]](0, 0, 0, 0)) '0' | Out-Null }
    }
    # So os modelos de jogo (OMEN e Victus) respondem
    if ($null -eq (& $m.pedir $m 0x2D ([byte[]](0, 0, 0, 0)) '128')) { return $null }
    return $m
}

function Marca-Acer {
    # O nome da classe muda, mas o numero dela e sempre este
    $classe = Get-WmiObject -Namespace 'root\WMI' -List -ErrorAction SilentlyContinue | Where-Object { [string]$_.Qualifiers['guid'].Value -eq '{7A4DDFE7-5B5D-40B4-8595-4408E0CC7F56}' } | Select-Object -First 1
    $w = $(if ($classe) { Achar-Wmi $classe.Name } else { $null })
    if (-not $w) { return $null }
    $m = @{
        nome = 'acer'; ajuste = 'percentual'; w = $w
        # O primeiro byte da resposta e zero quando deu certo
        sensor = { param($m, $id) $r = [uint64](Saida-Wmi $m.w.GetGamingSysInfo([uint32](1 + $id * 0x100))); if ($r -band 0xFF) { return $null }; return [int](($r -shr 8) -band 0xFFFF) }
        ler = { param($m)
            foreach ($f in @('Processador', 2, 1), @('Placa de video', 6, 10)) { @{ nome = $f[0]; rpm = (& $m.sensor $m $f[1]); porcento = $null; temp = (Grau (& $m.sensor $m $f[2])) } }
        }
        # Bit 0 e a ventoinha do processador e bit 3 a da placa. Modos: 1 automatico, 2 maximo, 3 escolhido
        mandar = { param($p, $m)
            Exigir-Certo (((Saida-Wmi $m.w.SetGamingFanBehavior([uint64]0xC30009)) -band 0xFF) -eq 0)
            foreach ($id in 1, 4) { Exigir-Certo (((Saida-Wmi $m.w.SetGamingFanSpeed([uint64]($id + $p * 0x100))) -band 0xFF) -eq 0) }
        }
        devolver = { param($m) $m.w.SetGamingFanBehavior([uint64]0x410009) | Out-Null }
    }
    if ($null -eq (& $m.sensor $m 2)) { return $null }
    return $m
}

function Abrir-Marca($fabricante) {
    if ($fabricante -match 'asus') { return Marca-Asus }
    if ($fabricante -match 'dell|alienware') { return Marca-Dell }
    if ($fabricante -match 'lenovo') { return Marca-Lenovo }
    if ($fabricante -match '^hp|hewlett') { return Marca-Hp }
    if ($fabricante -match 'acer') { return Marca-Acer }
    return $null
}
