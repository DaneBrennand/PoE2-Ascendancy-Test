# (user 14:26) a black cover where the game window opens, so the browser's empty grey window (about 1-2 s before the
# page first paints) is never seen. Shown (topmost, never activated, no taskbar entry) BEFORE the browser starts; the
# launcher waits for the ready file. It closes once the game page has set its title + 0.7 s (the page paints black right
# after), or after 25 s whatever happens. Args are the browser's window flags (scaled units): X Y W H.
param([int]$X, [int]$Y, [int]$W, [int]$H, [string]$Ready)
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Windows.Forms; using System.Runtime.InteropServices; using System.Diagnostics;
public class SlayerCover : Form {
  [DllImport("user32.dll")] static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  IntPtr game = IntPtr.Zero;
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; return p; } }   // NOACTIVATE | TOOLWINDOW | TOPMOST
  DateTime t0 = DateTime.Now, seen = DateTime.MinValue; Timer tm = new Timer();
  public static void Run(int x, int y, int w, int h, string ready) {
    try { if (SetProcessDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero) SetProcessDPIAware(); } catch { }
    double s = Math.Max(1.0, GetDpiForSystem() / 96.0); int pad = 10;   // (the browser frame's invisible resize border)
    var f = new SlayerCover(); f.FormBorderStyle = FormBorderStyle.None; f.BackColor = Color.Black; f.ShowInTaskbar = false; f.TopMost = true;
    f.StartPosition = FormStartPosition.Manual; f.Bounds = new Rectangle((int)(x * s) - pad, (int)(y * s) - pad, (int)(w * s) + 2 * pad, (int)(h * s) + 2 * pad);
    f.Shown += (a, b) => { f.Refresh(); try { System.IO.File.WriteAllText(ready, "1"); } catch { } };
    f.tm.Interval = 30; f.tm.Tick += (a, b) => f.Poll(); f.tm.Start(); Application.Run(f);
  }
  void Poll() {
    if ((DateTime.Now - t0).TotalSeconds > 25) { Close(); return; }
    if (seen == DateTime.MinValue) {
      foreach (var n in new[] { "chrome", "msedge" }) foreach (var p in Process.GetProcessesByName(n)) { try { if (p.MainWindowTitle.StartsWith("SLAYER") && p.StartTime > t0.AddSeconds(-2)) { seen = DateTime.Now; game = p.MainWindowHandle; } } catch { } }
    } else if ((DateTime.Now - seen).TotalMilliseconds > 700) {
      // the game window to the front, exactly under the cover (raised through topmost and back: needs no focus rights),
      // then the cover goes
      if (game != IntPtr.Zero) { ShowWindow(game, 9); SetWindowPos(game, new IntPtr(-1), 0, 0, 0, 0, 0x0013); SetWindowPos(game, new IntPtr(-2), 0, 0, 0, 0, 0x0013); SetForegroundWindow(game); }
      Close(); }
  }
}
'@
[SlayerCover]::Run($X, $Y, $W, $H, $Ready)
