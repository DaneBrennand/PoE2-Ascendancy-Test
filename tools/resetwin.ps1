# Game window placement for the launchers. Prints "W,H X,Y" for Chrome's --window-size / --window-position:
# a 2560x1400 window in REAL screen pixels (Chrome takes these flags in scaled units, so on a 4K screen at 150 %
# a plain --window-size=2560,1440 filled the whole screen), centred on the primary screen's work area, never larger
# than it. Also forgets the profile's saved window placement (Chrome restores e.g. maximised over --window-size).
param([string]$ProfileDir, [int]$PxW = 2560, [int]$PxH = 1400)
$W = $PxW; $H = $PxH; $X = 0; $Y = 0
try {
  # (12:23) the real fix: work out the screen in real pixels and the display scale straight from Windows, then hand Chrome
  # its flags in its own scaled units, so it OPENS at 2560x1400 real pixels, centred (no move / resize after it appears).
  # (The old way read the scale through WinForms, which was already DPI-aware and cached, so it saw no scaling and a
  # 125 % screen got a 3200x1750 window off to the right.)
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class SlayerDpi {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a, int b, ref RECT r, int c);
}
'@
  if ([SlayerDpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) -eq [IntPtr]::Zero) { [SlayerDpi]::SetProcessDPIAware() | Out-Null }
  $s = [Math]::Max(1.0, [SlayerDpi]::GetDpiForSystem() / 96.0)              # 1.25 at 125 %, 1.5 at 150 %
  $wa = New-Object SlayerDpi+RECT; [SlayerDpi]::SystemParametersInfo(0x30, 0, [ref]$wa, 0) | Out-Null   # work area, real pixels
  $aw = $wa.R - $wa.L; $ah = $wa.B - $wa.T
  if ($aw -gt 0 -and $ah -gt 0) {
    $pw = [Math]::Min($PxW, $aw); $ph = [Math]::Min($PxH, $ah)
    $W = [int][Math]::Round($pw / $s); $H = [int][Math]::Round($ph / $s)
    $X = [int][Math]::Round(($wa.L + ($aw - $pw) / 2) / $s); $Y = [int][Math]::Round(($wa.T + ($ah - $ph) / 2) / $s) }
} catch { }
try {
  $pref = Join-Path $ProfileDir 'Default\Preferences'
  if ($ProfileDir -and (Test-Path $pref)) { $j = [IO.File]::ReadAllText($pref)
    $n = [regex]::Replace($j, '"app_window_placement":\{(?:[^{}]|\{[^{}]*\})*\}', '"app_window_placement":{}')
    $n = [regex]::Replace($n, '"window_placement":\{[^{}]*\}', '"window_placement":{}')
    if ($n -ne $j) { [IO.File]::WriteAllText($pref, $n, (New-Object Text.UTF8Encoding $false)) } }
} catch { }
Write-Output "$W,$H $X,$Y"
