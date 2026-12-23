# Diz qual programa esta na frente e se ele ocupa a tela toda. So escreve quando muda. Sai quando o app fecha.
$ErrorActionPreference = 'SilentlyContinue'
$env:PSModulePath = [IO.Path]::Combine($PSHOME, 'Modules')
Add-Type -ErrorAction Stop -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Frente {
    [StructLayout(LayoutKind.Sequential)] public struct R { public int e, t, d, b; }
    [StructLayout(LayoutKind.Sequential)] public struct M { public int tam; public R tela; public R uso; public uint f; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr h, ref M m);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool h, uint p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint f, StringBuilder s, ref uint n);
    public static uint Pid; public static string Caminho; public static bool Cheia;
    public static void Ler() {
        Pid = 0; Caminho = ""; Cheia = false;
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero || h == GetShellWindow()) return;
        GetWindowThreadProcessId(h, out Pid);
        // Permissao minima: funciona ate com jogos que tem anti-cheat, sem encostar neles
        IntPtr p = OpenProcess(0x1000, false, Pid);
        if (p != IntPtr.Zero) {
            StringBuilder s = new StringBuilder(1024); uint n = 1024;
            if (QueryFullProcessImageName(p, 0, s, ref n)) Caminho = s.ToString();
            CloseHandle(p);
        }
        R r; M m = new M(); m.tam = Marshal.SizeOf(typeof(M));
        if (GetWindowRect(h, out r) && GetMonitorInfo(MonitorFromWindow(h, 2), ref m))
            Cheia = r.e <= m.tela.e && r.t <= m.tela.t && r.d >= m.tela.d && r.b >= m.tela.b;
    }
}
'@
$entrada = New-Object IO.StreamReader([Console]::OpenStandardInput())
$saida = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object Text.UTF8Encoding($false)))
$saida.AutoFlush = $true
$fim = $entrada.ReadLineAsync()
$antes = ''
do {
    [Frente]::Ler()
    $agora = "$([Frente]::Pid)|$([Frente]::Cheia)"
    if ($agora -ne $antes) {
        $antes = $agora
        $saida.WriteLine((ConvertTo-Json -Compress -InputObject ([pscustomobject]@{ pid = [int][Frente]::Pid; caminho = [Frente]::Caminho; telaCheia = [Frente]::Cheia })))
    }
} until ($fim.Wait(4000))
