SLAYER - Secret Duelist Ascendancy
Concept Vertical Slice (non-commercial fan concept prototype)
================================================================

PLAY
  Double-click "Play SLAYER.bat".
  The game opens in its own Chrome / Edge window (F11 toggles fullscreen). Closing the window ends it.
  The first launch takes a little longer while the graphics shaders are compiled; later launches are faster.

REQUIREMENTS
  - Windows 10 / 11
  - Google Chrome or Microsoft Edge (Edge ships with Windows)
  - A dedicated graphics card is strongly recommended (the game renders at high quality)
  - A gamepad (Xbox / PlayStation) or keyboard + mouse

  Nothing is installed and nothing is downloaded: a small local server (PowerShell, part of Windows) serves the
  "game" folder to the browser window and stops when the window closes. The browser profile it uses (shader
  cache) is kept in %LOCALAPPDATA%\SlayerAscendancyDemo - delete that folder to clear it.
  If Windows asks to allow PowerShell / the local server, allow it (it only listens on this PC: 127.0.0.1).

CONTROLS
  Press H / F1 (keyboard) or Start / Options (gamepad) in game for the full control list for your device.
  Start in the training grounds; Ascend (V or Up arrow / D-pad up) to take the bone form; warp to the
  Boss Sanctum (B or Left arrow / D-pad left) to fight the Arbiter of Divinity.

CREDITS
  Fonts: Cormorant Garamond / Cormorant SC - SIL Open Font License (game/assets/fonts/OFL-LICENSE.txt).
  Sound effects: see game/assets/audio/CREDITS.md (CC0 / CC BY recordings, credited there).
  3D engine: three.js (MIT licence).
  Path of Exile 2 is a trademark of Grinding Gear Games. This is an unofficial concept prototype, not for sale.
