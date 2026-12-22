# Game window placement for the launchers. Prints "W,H X,Y" for Chrome's --window-size / --window-position:
# a 2560x1400 window in REAL screen pixels (Chrome takes these flags in scaled units, so on a 4K screen at 150 %
# a plain --window-size=2560,1440 filled the whole screen), centred on the primary screen's work area, never larger
# than it. Also forgets the profile's saved window placement (Chrome restores e.g. maximised over --window-size).
param([string]$ProfileDir, [int]$PxW = 2560, [int]$PxH = 1400)
$W = $PxW; $H = $PxH; $X = 0; $Y = 0
try {
  Add-Type -AssemblyName System.Windows.Forms
  $log = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width   # scaled units (this process is not DPI aware yet)
  Add-Type -Namespace W32 -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
  [W32.Dpi]::SetProcessDPIAware() | Out-Null
  $phys = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width   # real pixels
  $s = [Math]::Max(1.0, $phys / [double]$log)
  $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea        # real pixels now
  $pw = [Math]::Min($PxW, $wa.Width); $ph = [Math]::Min($PxH, $wa.Height)
  $W = [int][Math]::Round($pw / $s); $H = [int][Math]::Round($ph / $s)
  $X = [int][Math]::Round(($wa.X + ($wa.Width - $pw) / 2) / $s); $Y = [int][Math]::Round(($wa.Y + ($wa.Height - $ph) / 2) / $s)
} catch { }
try {
  $pref = Join-Path $ProfileDir 'Default\Preferences'
  if ($ProfileDir -and (Test-Path $pref)) { $j = [IO.File]::ReadAllText($pref)
    $n = [regex]::Replace($j, '"app_window_placement":\{(?:[^{}]|\{[^{}]*\})*\}', '"app_window_placement":{}')
    $n = [regex]::Replace($n, '"window_placement":\{[^{}]*\}', '"window_placement":{}')
    if ($n -ne $j) { [IO.File]::WriteAllText($pref, $n, (New-Object Text.UTF8Encoding $false)) } }
} catch { }
Write-Output "$W,$H $X,$Y"
