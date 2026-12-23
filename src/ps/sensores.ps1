# Fica aberto enquanto o app acompanha as temperaturas. Recebe um pedido JSON por linha e responde com uma leitura.
# Se o app fechar, travar ou parar de pedir por 15 segundos, a ventoinha e o clock voltam ao automatico.
$ErrorActionPreference = 'SilentlyContinue'
$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')
Add-Type -ErrorAction Stop -ReferencedAssemblies System.Core -TypeDefinition @'
using System;
using System.IO.MemoryMappedFiles;
using System.Runtime.InteropServices;
using System.Text;
public static class Nvml {
    const string L = "nvml.dll";
    [StructLayout(LayoutKind.Sequential)] public struct Uso { public uint gpu; public uint memoria; }
    [StructLayout(LayoutKind.Sequential)] public struct Mem { public ulong total; public ulong livre; public ulong usada; }
    [DllImport(L)] static extern int nvmlInit_v2();
    [DllImport(L)] static extern int nvmlDeviceGetHandleByIndex_v2(uint i, out IntPtr d);
    [DllImport(L)] static extern int nvmlDeviceGetName(IntPtr d, byte[] nome, uint n);
    [DllImport(L)] static extern int nvmlDeviceGetTemperature(IntPtr d, int sensor, out uint t);
    [StructLayout(LayoutKind.Sequential)] public struct Grau { public uint versao; public int sensor; public int temperatura; }
    [DllImport(L)] static extern int nvmlDeviceGetTemperatureV(IntPtr d, ref Grau g);
    [DllImport(L)] static extern int nvmlDeviceGetTemperatureThreshold(IntPtr d, int tipo, out uint t);
    [DllImport(L)] static extern int nvmlDeviceGetUtilizationRates(IntPtr d, out Uso u);
    [DllImport(L)] static extern int nvmlDeviceGetClockInfo(IntPtr d, int tipo, out uint c);
    [DllImport(L)] static extern int nvmlDeviceGetMaxClockInfo(IntPtr d, int tipo, out uint c);
    [DllImport(L)] static extern int nvmlDeviceGetPowerUsage(IntPtr d, out uint mw);
    [DllImport(L)] static extern int nvmlDeviceGetMemoryInfo(IntPtr d, out Mem m);
    [DllImport(L)] static extern int nvmlDeviceGetCurrentClocksThrottleReasons(IntPtr d, out ulong r);
    [DllImport(L)] static extern int nvmlDeviceGetNumFans(IntPtr d, out uint n);
    [DllImport(L)] static extern int nvmlDeviceGetFanSpeed_v2(IntPtr d, uint f, out uint v);
    [DllImport(L)] static extern int nvmlDeviceSetFanSpeed_v2(IntPtr d, uint f, uint v);
    [DllImport(L)] static extern int nvmlDeviceSetDefaultFanSpeed_v2(IntPtr d, uint f);
    [DllImport(L)] static extern int nvmlDeviceSetFanControlPolicy(IntPtr d, uint f, int p);
    [DllImport(L)] static extern int nvmlDeviceSetGpuLockedClocks(IntPtr d, uint min, uint max);
    [DllImport(L)] static extern int nvmlDeviceResetGpuLockedClocks(IntPtr d);
    static IntPtr d = IntPtr.Zero;
    public static bool Abrir() {
        try { return nvmlInit_v2() == 0 && nvmlDeviceGetHandleByIndex_v2(0, out d) == 0; }
        catch (Exception) { return false; }
    }
    public static string Nome() { byte[] b = new byte[96]; return nvmlDeviceGetName(d, b, 96) == 0 ? Encoding.ASCII.GetString(b).Split('\0')[0] : ""; }
    // A NVIDIA vai tirar a primeira chamada em um driver futuro. A segunda e a substituta.
    public static double Temp() {
        uint v;
        try { if (nvmlDeviceGetTemperature(d, 0, out v) == 0) return (double)v; } catch (Exception) { }
        Grau g = new Grau(); g.versao = 12 | (1 << 24);
        try { if (nvmlDeviceGetTemperatureV(d, ref g) == 0) return (double)g.temperatura; } catch (Exception) { }
        return -1;
    }
    public static double Freio() { uint v; return nvmlDeviceGetTemperatureThreshold(d, 1, out v) == 0 ? (double)v : -1; }
    public static double Uso_() { Uso u; return nvmlDeviceGetUtilizationRates(d, out u) == 0 ? (double)u.gpu : -1; }
    public static double Clock() { uint v; return nvmlDeviceGetClockInfo(d, 0, out v) == 0 ? (double)v : -1; }
    public static double ClockMaximo() { uint v; return nvmlDeviceGetMaxClockInfo(d, 0, out v) == 0 ? (double)v : -1; }
    public static double Watts() { uint v; return nvmlDeviceGetPowerUsage(d, out v) == 0 ? v / 1000.0 : -1; }
    public static double MemUsada() { Mem m; return nvmlDeviceGetMemoryInfo(d, out m) == 0 ? (double)m.usada : -1; }
    public static double MemTotal() { Mem m; return nvmlDeviceGetMemoryInfo(d, out m) == 0 ? (double)m.total : -1; }
    // 0x20 e 0x40: freio por calor, no driver e na placa
    public static bool Calor() { ulong r; return nvmlDeviceGetCurrentClocksThrottleReasons(d, out r) == 0 && (r & 0x60) != 0; }
    public static int Ventoinhas() { uint n; try { return nvmlDeviceGetNumFans(d, out n) == 0 ? (int)n : 0; } catch (Exception) { return 0; } }
    public static double Ventoinha(int f) { uint v; return nvmlDeviceGetFanSpeed_v2(d, (uint)f, out v) == 0 ? (double)v : -1; }
    public static int Mudar(int f, int v) { return nvmlDeviceSetFanSpeed_v2(d, (uint)f, (uint)v); }
    public static void Automatica(int f) {
        nvmlDeviceSetDefaultFanSpeed_v2(d, (uint)f);
        // Em alguns drivers a chamada acima fixa a velocidade em vez de voltar a curva da placa
        try { nvmlDeviceSetFanControlPolicy(d, (uint)f, 0); } catch (Exception) { }
    }
    public static int TetoClock(int mhz) { return mhz > 0 ? nvmlDeviceSetGpuLockedClocks(d, 210, (uint)mhz) : nvmlDeviceResetGpuLockedClocks(d); }
}
public static class Grafica {
    // O mesmo contador que o Gerenciador de Tarefas mostra. Vale para NVIDIA, AMD e Intel.
    [StructLayout(LayoutKind.Sequential)] struct Lista { public uint n; public IntPtr itens; }
    [StructLayout(LayoutKind.Sequential)] struct Pergunta { public uint placa; public int tipo; public IntPtr dados; public uint tamanho; }
    [StructLayout(LayoutKind.Sequential)] struct Fim { public uint placa; }
    [DllImport("gdi32.dll")] static extern int D3DKMTEnumAdapters2(ref Lista l);
    [DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref Pergunta p);
    [DllImport("gdi32.dll")] static extern int D3DKMTCloseAdapter(ref Fim f);
    static bool Perguntar(uint placa, int tipo, IntPtr b, int tamanho) {
        Marshal.Copy(new byte[tamanho], 0, b, tamanho);
        Pergunta p = new Pergunta(); p.placa = placa; p.tipo = tipo; p.dados = b; p.tamanho = (uint)tamanho;
        return D3DKMTQueryAdapterInfo(ref p) == 0;
    }
    public static string[] Ler() {
        System.Collections.Generic.List<string> r = new System.Collections.Generic.List<string>();
        IntPtr itens = Marshal.AllocHGlobal(20 * 32), b = Marshal.AllocHGlobal(8192);
        try {
            Lista l = new Lista(); l.n = 32; l.itens = itens;
            if (D3DKMTEnumAdapters2(ref l) != 0) return new string[0];
            for (int i = 0; i < l.n; i++) {
                uint placa = (uint)Marshal.ReadInt32(itens, i * 20);
                // 62 = desempenho, com a temperatura em decimos de grau no byte 56. 65 = nome.
                int t = Perguntar(placa, 62, b, 64) ? Marshal.ReadInt32(b, 56) : 0;
                if (t > 0 && t < 1300) r.Add((t / 10.0).ToString(System.Globalization.CultureInfo.InvariantCulture) + "=" + (Perguntar(placa, 65, b, 8192) ? Marshal.PtrToStringUni(b) : ""));
                Fim f = new Fim(); f.placa = placa; D3DKMTCloseAdapter(ref f);
            }
        }
        catch (Exception) { }
        finally { Marshal.FreeHGlobal(itens); Marshal.FreeHGlobal(b); }
        return r.ToArray();
    }
}
public static class Notebook {
    // InsydeDCHU.dll: a biblioteca que o Control Center 3 instala e usa para falar com o notebook.
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string f, IntPtr z, uint o);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr m, string n);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int FLer(int c, byte[] b);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int FMandar(int c, byte[] b, int n);
    static FLer ler; static FMandar mandar;
    public static bool Abrir(string dll) {
        try {
            // So procura dependencias na pasta dela e no System32
            IntPtr m = LoadLibraryEx(dll, IntPtr.Zero, 0x100 | 0x800);
            IntPtr a = GetProcAddress(m, "GetDCHU_Data_Buffer"), c = GetProcAddress(m, "SetDCHU_Data");
            if (m == IntPtr.Zero || a == IntPtr.Zero || c == IntPtr.Zero) return false;
            ler = (FLer)Marshal.GetDelegateForFunctionPointer(a, typeof(FLer));
            mandar = (FMandar)Marshal.GetDelegateForFunctionPointer(c, typeof(FMandar));
            return true;
        }
        catch (Exception) { return false; }
    }
    // Ela devolve o numero do comando quando da certo, e escreve um byte alem dos 256. Por isso a folga.
    public static byte[] Ler(int c) { byte[] b = new byte[4096]; return ler(c, b) == c ? b : null; }
    public static bool Mandar(int c, uint v) { byte[] b = new byte[256]; BitConverter.GetBytes(v).CopyTo(b, 0); return mandar(c, b, 4) == c; }
}
public static class Afterburner {
    // Memoria que o MSI Afterburner publica para outros programas lerem. So existe com ele aberto.
    public static string[] Ler() {
        try {
            using (MemoryMappedFile m = MemoryMappedFile.OpenExisting("MAHMSharedMemory", MemoryMappedFileRights.Read))
            using (MemoryMappedViewAccessor v = m.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read)) {
                if (v.ReadUInt32(0) != 0x4D41484D) return new string[0];
                uint cab = v.ReadUInt32(8), n = Math.Min(v.ReadUInt32(12), 256), tam = v.ReadUInt32(16);
                string[] r = new string[n];
                for (uint i = 0; i < n; i++) {
                    long p = cab + (long)i * tam;
                    byte[] b = new byte[260];
                    v.ReadArray(p, b, 0, 260);
                    float x = v.ReadSingle(p + 1300);
                    r[i] = Encoding.ASCII.GetString(b).Split('\0')[0] + "=" + x.ToString(System.Globalization.CultureInfo.InvariantCulture);
                }
                return r;
            }
        }
        catch (Exception) { return new string[0]; }
    }
}
'@
Add-Type -AssemblyName System.Windows.Forms
. "$PSScriptRoot\marcas.ps1"
$placa = [Nvml]::Abrir()
$fansNvidia = if ($placa) { [Nvml]::Ventoinhas() } else { 0 }
$controle = $(if ($fansNvidia) { 'nvidia' } else { $null })
# Notebook de outra marca, com os comandos de marcas.ps1
$marca = $null
$mandouMarca = $null
$sistema = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1
$maquina = [pscustomobject]@{ fabricante = [string]$sistema.Manufacturer; modelo = [string]$sistema.Model
    notebook = [bool]($sistema.PCSystemType -eq 2 -or (Get-CimInstance Win32_Battery | Select-Object -First 1))
    clevo = [string]$sistema.Manufacturer -match 'clevo' -or [bool](Get-CimInstance Win32_PnPEntity -Filter "DeviceID LIKE 'ACPI\\CLV0001%'" | Select-Object -First 1) }
# Duas portas para o mesmo chip do notebook: 'dchu' e a do Control Center 3, que tambem le sem administrador,
# e 'wmi' e a dos modelos mais antigos, que so responde a administradores.
$porta = $null
$clevo = $null
$abriu = $false
$estados = @{ dchu = 'ausente'; wmi = 'ausente' }
$dllNotebook = @('ControlCenter\DCHU\InsydeDCHU.dll', 'ControlCenter\InsydeDCHU.dll') | ForEach-Object { [IO.Path]::Combine([string]${env:ProgramFiles(x86)}, $_.Replace('\', [string][IO.Path]::DirectorySeparatorChar)) }

function Abrir-Notebook($semDchu) {
    $script:abriu = $true
    if ($semDchu) { $script:estados.dchu = 'desligado' }
    else {
        # So do lugar onde o Control Center instala, que so um administrador pode mudar, e com assinatura valida
        foreach ($dll in $dllNotebook) {
            if (-not [IO.File]::Exists($dll)) { continue }
            if ([string](Get-AuthenticodeSignature -LiteralPath $dll).Status -ne 'Valid') { $script:estados.dchu = 'assinatura'; continue }
            if (-not [Notebook]::Abrir($dll)) { $script:estados.dchu = 'naoabriu'; continue }
            $b = [Notebook]::Ler(12)
            if ($b -and (($b[18] -gt 0 -and $b[18] -lt 126) -or ($b[21] -gt 0 -and $b[21] -lt 126))) { $script:porta = 'dchu'; $script:estados.dchu = 'ok'; break }
            $script:estados.dchu = 'recusou'
        }
    }
    if (-not $script:porta) {
        $c = Get-WmiObject -Namespace 'root\WMI' -Class CLEVO_GET -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($c) {
            if ($null -ne $c.Fan1Info().Data) { $script:clevo = $c; $script:porta = 'wmi'; $script:estados.wmi = 'ok' }
            else { $script:estados.wmi = 'recusou' }
        }
    }
    if ($script:porta) { $script:controle = 'clevo' }
    elseif ($maquina.notebook) {
        try { $script:marca = Abrir-Marca $maquina.fabricante } catch { $script:marca = $null }
        if ($script:marca.ajuste) { $script:controle = $script:marca.nome }
    }
}
$mandando = $false
$teto = $false
$ultimoComando = $null
# Notebooks com base Clevo falam dois dialetos na mesma porta:
#   raw  velocidade de 0 a 255 por ventoinha; 0x0F devolve as quatro ao notebook (tuxedo-drivers, ClevoPyCC)
#   g5   porcentagem unica; 1 assume e 0 devolve ao notebook (Gigabyte G5)
# Sem saber qual e, o app so le. Errar aqui poderia deixar uma ventoinha parada.
$dialeto = $null

function Descobrir($contadores) {
    # O contador do dialeto raw cai quando gira mais (4300 rpm = 500). O do g5 sobe junto (6000 rpm = 375).
    $c = @($contadores | Where-Object { $_ -gt 0 })
    if (-not $c.Count) { return $null }
    if (@($c | Where-Object { $_ -ge 450 }).Count) { return 'raw' }
    if (@($c | Where-Object { $_ -le 400 }).Count -eq $c.Count) { return 'g5' }
    return $null
}
function Mandar-Velocidade([uint32]$v) {
    $script:ultimoComando = $v
    if ($porta -eq 'dchu') { if (-not [Notebook]::Mandar(0x68, $v)) { throw 'O notebook recusou o comando da ventoinha' } } else { $clevo.SetFanDuty($v) | Out-Null }
}
function Mandar-Automatico([uint32]$v) {
    $script:ultimoComando = $null
    if ($porta -eq 'dchu') { [Notebook]::Mandar(0x69, $v) | Out-Null } else { $clevo.SetFanAutoDuty($v) | Out-Null }
}
function Devolver { Mandar-Automatico $(if ($script:dialeto -eq 'g5') { 0 } else { 0x0F }) }
# Cada ventoinha: contador de giros, velocidade como o notebook informa e a temperatura ao lado dela
function Ler-Notebook {
    if ($porta -eq 'dchu') {
        $b = [Notebook]::Ler(12)
        if (-not $b) {
            Soltar
            $script:porta = $null
            $script:controle = $(if ($fansNvidia) { 'nvidia' } else { $null })
            $script:estados.dchu = 'recusou'
            return @()
        }
        $r = @(foreach ($i in 0, 1) { @{ contador = ([int]$b[2 + 2 * $i] -shl 8) -bor $b[3 + 2 * $i]; bruto = [int]$b[16 + 3 * $i]; temp = [int]$b[18 + 3 * $i] } })
        if (-not $script:dialeto) { $script:dialeto = Descobrir @($r | ForEach-Object { $_.contador }) }
        return $r
    }
    $rpm = [uint32]$clevo.GetFan12RPM().Data
    $metades = @(($rpm -band 0xFFFF), (($rpm -shr 16) -band 0xFFFF))
    if (-not $script:dialeto) { $script:dialeto = Descobrir $metades }
    $g5 = $script:dialeto -eq 'g5'
    foreach ($i in 0, 1) {
        $x = [uint32]$(if ($i -eq 0) { $clevo.Fan1Info().Data } else { $clevo.Fan2Info().Data })
        # No g5 a ventoinha do processador vem na metade de cima, e a velocidade no segundo byte
        @{ contador = $metades[$(if ($g5) { 1 - $i } else { $i })]; bruto = $(if ($g5) { ($x -shr 8) -band 0xFF } else { $x -band 0xFF }); temp = ($x -shr 16) -band 0xFF }
    }
}

function Num($v) { if ($v -lt 0) { return $null }; return [math]::Round($v, 1) }
function Soltar {
    if ($script:mandando) {
        if ($porta) { Devolver } elseif ($controle -eq $marca.nome) { & $marca.devolver $marca; $script:mandouMarca = $null } else { for ($f = 0; $f -lt $fansNvidia; $f++) { [Nvml]::Automatica($f) } }
        $script:mandando = $false
    }
    if ($script:teto) { [Nvml]::TetoClock(0) | Out-Null; $script:teto = $false }
}
function Obedecer($e) {
    # O app pede para trocar quando a ventoinha nao obedece. Devolve nos dois dialetos, por garantia.
    if ($porta -and $e.dialeto -and $script:dialeto -and $e.dialeto -ne $script:dialeto) {
        Soltar
        $script:dialeto = [string]$e.dialeto
        Devolver
    }
    if ($null -eq $e.ventoinha) {
        if ($script:mandando) { $t = $script:teto; $script:teto = $false; Soltar; $script:teto = $t }
    }
    elseif ($controle) {
        $p = [math]::Min(100, [math]::Max(30, [int]$e.ventoinha))
        if ($porta) {
            if (-not $script:dialeto) { throw 'Ainda nao sei como este notebook controla a ventoinha' }
            if ($script:dialeto -eq 'g5') {
                if (-not $script:mandando) { Mandar-Automatico 1 }
                $script:mandando = $true
                Mandar-Velocidade $p
            }
            else {
                $script:mandando = $true
                $b = [uint32][math]::Round($p * 2.55)
                Mandar-Velocidade ($b + $b * 0x100 + $b * 0x10000)
            }
        }
        elseif ($controle -eq $marca.nome) {
            $script:mandando = $true
            # Alguns devolvem sozinhos depois de um tempo, entao repete a cada 30 segundos
            $agora = [Environment]::TickCount
            if (-not $mandouMarca -or $mandouMarca[0] -ne $p -or [math]::Abs($agora - $mandouMarca[1]) -gt 30000) {
                & $marca.mandar $p $marca
                $script:mandouMarca = @($p, $agora)
            }
        }
        else { $script:mandando = $true; for ($f = 0; $f -lt $fansNvidia; $f++) { if ([Nvml]::Mudar($f, $p) -ne 0) { throw 'A placa recusou a velocidade da ventoinha' } } }
    }
    # Algumas placas de notebook nao aceitam o teto. Os outros limites continuam valendo.
    if ($placa) {
        if ($e.tetoClock) { $script:teto = $true; [Nvml]::TetoClock([int]$e.tetoClock) | Out-Null }
        elseif ($script:teto) { [Nvml]::TetoClock(0) | Out-Null; $script:teto = $false }
    }
}
function Ler($erro) {
    $ab = @{}
    foreach ($l in [Afterburner]::Ler()) { $i = $l.LastIndexOf('='); $ab[$l.Substring(0, $i)] = [double]::Parse($l.Substring($i + 1), [Globalization.CultureInfo]::InvariantCulture) }
    $fans = @()
    $tClevo = $null
    $tVideo = $null
    if ($porta) {
        $n = 0
        foreach ($x in Ler-Notebook) {
            $g5 = $script:dialeto -eq 'g5'
            $t = $(if ($x.temp -gt 0 -and $x.temp -lt 126) { $x.temp } else { $null })
            if ($n -eq 0) { $tClevo = $t } else { $tVideo = $t }
            $volta = if (-not $x.contador) { 0 } elseif ($g5) { $x.contador * 16 } else { [math]::Round(2156220 / $x.contador) }
            $fans += [pscustomobject]@{ nome = $(if ($n -eq 0) { 'Processador' } else { 'Placa de video' }); porcento = $(if ($g5) { $x.bruto } else { [math]::Round($x.bruto / 2.55) }); rpm = $volta }
            $n++
        }
    }
    elseif ($marca) {
        $n = 0
        foreach ($x in @(& $marca.ler $marca)) {
            if ($n -eq 0) { $tClevo = $x.temp } elseif ($n -eq 1) { $tVideo = $x.temp }
            $fans += [pscustomobject]@{ nome = $x.nome; porcento = $x.porcento; rpm = $x.rpm }
            $n++
        }
    }
    elseif ($fansNvidia) {
        for ($f = 0; $f -lt $fansNvidia; $f++) { $fans += [pscustomobject]@{ nome = "Placa de video $($f + 1)"; porcento = (Num ([Nvml]::Ventoinha($f))); rpm = $ab['Fan tachometer'] } }
    }
    # Em notebooks com duas placas, a NVIDIA informa zero enquanto a dela dorme. Zero nunca e uma temperatura.
    $tNvidia = $(if ($placa) { Num ([Nvml]::Temp()) } else { $null })
    $dormindo = $placa -and $tNvidia -eq 0
    if (-not $tNvidia) { $tNvidia = $null }
    $doWindows = $(if ($null -eq $tNvidia) { @([Grafica]::Ler() | ForEach-Object { $i = $_.IndexOf('='); [pscustomobject]@{ temp = [double]::Parse($_.Substring(0, $i), [Globalization.CultureInfo]::InvariantCulture); nome = $_.Substring($i + 1) } }) } else { @() })
    if ($placa -and $null -eq $tNvidia) {
        $dela = $doWindows | Where-Object { $_.nome -match 'nvidia' } | Select-Object -First 1
        if ($dela) { $tNvidia = $dela.temp }
        elseif ($null -ne $tVideo) { $tNvidia = $tVideo }
    }
    $zona = $null
    if ($null -eq $ab['CPU temperature'] -and -not $tClevo) {
        $k = (Get-WmiObject Win32_PerfFormattedData_Counters_ThermalZoneInformation | Measure-Object HighPrecisionTemperature -Maximum).Maximum
        if ($k) { $zona = [math]::Round($k / 10 - 273.15, 1) }
    }
    [pscustomobject]@{
        placa = $(if ($placa) { [pscustomobject]@{ nome = [Nvml]::Nome(); temp = $tNvidia; dormindo = [bool]$dormindo; uso = (Num ([Nvml]::Uso_())); clock = (Num ([Nvml]::Clock())); clockMaximo = (Num ([Nvml]::ClockMaximo()))
                    watts = (Num ([Nvml]::Watts())); memoriaUsada = (Num ([Nvml]::MemUsada())); memoriaTotal = (Num ([Nvml]::MemTotal())); freadaPorCalor = [Nvml]::Calor(); limiteFabrica = (Num ([Nvml]::Freio())) } }
            elseif ($doWindows.Count -or $null -ne $tVideo) { [pscustomobject]@{ nome = $(if ($doWindows.Count) { $doWindows[0].nome } else { 'Placa de video' }); temp = $(if ($doWindows.Count) { $doWindows[0].temp } else { $tVideo }); dormindo = $false
                    uso = $null; clock = $null; clockMaximo = $null; watts = $null; memoriaUsada = $null; memoriaTotal = $null; freadaPorCalor = $false; limiteFabrica = $null } }
            else { $null })
        temperaturas = [pscustomobject]@{ afterburner = $ab['CPU temperature']; clevo = $tClevo; zona = $zona }
        fontes = [pscustomobject]@{ nvidia = $(if ($placa) { 'ok' } else { 'ausente' }); dchu = $estados.dchu; wmi = $estados.wmi; afterburner = $(if ($ab.Count) { 'ok' } else { 'ausente' }) }
        ventoinhas = @($fans)
        controle = $controle
        ajuste = $(if (-not $controle) { $null } elseif ($controle -eq $marca.nome) { $marca.ajuste } else { 'percentual' })
        pc = $maquina
        dialeto = $script:dialeto
        naTomada = [string][Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus -ne 'Offline'
        erro = $erro
    }
}

$entrada = New-Object IO.StreamReader([Console]::OpenStandardInput())
$saida = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object Text.UTF8Encoding($false)))
$saida.AutoFlush = $true
try {
    $espera = $entrada.ReadLineAsync()
    $parado = 0
    while ($true) {
        if (-not $espera.Wait(500)) {
            $parado += 500
            if ($parado -ge 15000) { Soltar }
            # Neste caminho o notebook retoma a ventoinha em cerca de um segundo, entao o comando e repetido
            elseif ($mandando -and $porta -eq 'dchu' -and $null -ne $ultimoComando) { [Notebook]::Mandar(0x68, $ultimoComando) | Out-Null }
            continue
        }
        $parado = 0
        if ($null -eq $espera.Result) { break }
        $erro = $null
        try {
            $pedido = $espera.Result | ConvertFrom-Json
            if (-not $abriu) { Abrir-Notebook $pedido.semNotebook }
            Obedecer $pedido
        } catch { $erro = $_.Exception.Message; Soltar }
        try { $r = Ler $erro } catch { $r = [pscustomobject]@{ erro = $_.Exception.Message } }
        $saida.WriteLine((ConvertTo-Json -InputObject $r -Depth 5 -Compress))
        $espera = $entrada.ReadLineAsync()
    }
}
finally { Soltar }
