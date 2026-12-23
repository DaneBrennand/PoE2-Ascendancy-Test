# Centres the game window on the primary screen once it has opened (user 23 Dec 11:58: the window kept opening off
# the edge of the screen). Chrome's --window-position is in scaled units and Chrome may also restore an old placement,
# so instead of predicting where it lands this waits for the real window and moves it itself, in real screen pixels:
# 2560x1400 (never larger than the work area), centred in the primary screen's work area. Run hidden alongside the
# browser by PLAY.bat / launch.ps1; it gives up after 40 s and touches nothing but the game's own window.
param([int]$PxW = 2560, [int]$PxH = 1400, [int]$TimeoutS = 40, [switch]$DryRun)
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class SlayerWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a, int b, ref RECT r, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
}
'@
# real pixels everywhere (per-monitor aware v2; the older call as a fallback)
if ([SlayerWin]::SetProcessDpiAwarenessContext([IntPtr](-4)) -eq [IntPtr]::Zero) { [SlayerWin]::SetProcessDPIAware() | Out-Null }
$wa = New-Object SlayerWin+RECT
[SlayerWin]::SystemParametersInfo(0x30, 0, [ref]$wa, 0) | Out-Null   # SPI_GETWORKAREA: the primary screen minus the taskbar
$aw = $wa.R - $wa.L; $ah = $wa.B - $wa.T
if ($aw -le 0 -or $ah -le 0) { exit }
$w = [Math]::Min($PxW, $aw); $h = [Math]::Min($PxH, $ah)
$x = $wa.L + [int](($aw - $w) / 2); $y = $wa.T + [int](($ah - $h) / 2)
$find = { Get-Process -Name chrome, msedge | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and ($_.MainWindowTitle -like '*SLAYER*' -or $_.MainWindowTitle -like '*127.0.0.1:87*') } | Select-Object -First 1 }
$t0 = Get-Date; $hwnd = [IntPtr]::Zero
while (((Get-Date) - $t0).TotalSeconds -lt $TimeoutS) { $p = & $find; if ($p) { $hwnd = $p.MainWindowHandle; break }; Start-Sleep -Milliseconds 150 }
if ($DryRun) { $r = New-Object SlayerWin+RECT; if ($hwnd -ne [IntPtr]::Zero) { [SlayerWin]::GetWindowRect($hwnd, [ref]$r) | Out-Null }; Write-Output "workarea $($wa.L),$($wa.T),$($wa.R),$($wa.B) target $x,$y ${w}x$h window $hwnd at $($r.L),$($r.T),$($r.R),$($r.B)"; exit }
if ($hwnd -eq [IntPtr]::Zero) { exit }
# place it now and again a moment later (Chrome can apply its own restored bounds just after the window appears)
foreach ($wait in 0, 400, 1200, 2500) {
  Start-Sleep -Milliseconds $wait
  if ([SlayerWin]::IsZoomed($hwnd)) { [SlayerWin]::ShowWindow($hwnd, 9) | Out-Null }   # un-maximise
  $r = New-Object SlayerWin+RECT; [SlayerWin]::GetWindowRect($hwnd, [ref]$r) | Out-Null
  if ($r.L -ne $x -or $r.T -ne $y -or ($r.R - $r.L) -ne $w -or ($r.B - $r.T) -ne $h) { [SlayerWin]::SetWindowPos($hwnd, [IntPtr]::Zero, $x, $y, $w, $h, 0x0014) | Out-Null }   # NOZORDER | NOACTIVATE
}
