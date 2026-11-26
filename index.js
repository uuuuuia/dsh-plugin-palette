/**
 * @local/palette — host half.
 *
 * Serves the loopback-only HTTP routes the browser half paints the palette from:
 *
 *   GET /api/palette/lens          a magnified crop around the screen pointer (Windows)
 *   GET /api/palette/lens/off      drop the click hook and the frozen bitmap
 *   GET /api/palette/lens/warm     start the helper process without capturing
 *   GET /api/palette/pick/overlay  show the frozen full-screen backdrop with a palette hole
 *   GET /api/palette/pick/overlay/off  close that backdrop
 *
 * Every route is fenced to a direct loopback browser request instead: the socket is
 * loopback, no proxy stood in between, the Host header names a loopback authority, and a
 * same-origin browser marker is present. Picking only reads pixels; nothing is written.
 */

import { execFile, spawn } from 'node:child_process'
import { createReadStream, promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Stable cordis plugin name. */
export const name = 'dsh-palette'

/** The Web GUI's HTTP carrier owns the routes. */
export const inject = ['webServer']

/** Route family root. */
const API = '/api/dsh-palette'

/** The project this workbench was requested for. */
const LENS_SIZE = 17

/**
 * Long-lived Windows PowerShell that answers one command per input line.
 *
 * Electron does not implement the EyeDropper API, and a browser cannot read pixels
 * outside its own document, so the Host lends its desktop: the script reads the
 * pointer position, grabs a small crop around it with GDI, and writes one JSON line
 * with the centre colour, the pointer position, and the crop as base64 PNG. The
 * browser scales that crop with nearest-neighbour filtering, which is the magnifier.
 *
 * Commands: `frame` captures one frame, `arm` starts a low-level mouse hook that
 * turns a left click into the sample point and swallows that click (so the click
 * never reaches the application under the pointer), `disarm` removes the hook, and
 * `exit` ends the process. The hook is a native Win32 facility; there is no browser
 * API that can intercept a click outside the page.
 */
const LENS_SCRIPT = `
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class DpiAware
{
    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    public static bool Enable()
    {
        bool ok = SetProcessDpiAwarenessContext(new IntPtr(-4));
        if (!ok) { ok = SetProcessDPIAware(); }
        return ok;
    }
}

public static class ClickHook
{
    private const int WH_MOUSE_LL = 14;
    private const int WM_LBUTTONDOWN = 0x0201;
    private const int WM_LBUTTONUP = 0x0202;
    private const int WM_RBUTTONDOWN = 0x0204;
    private const int WM_RBUTTONUP = 0x0205;
    private const int WM_QUIT = 0x0012;

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSLLHOOKSTRUCT { public POINT pt; public int mouseData; public int flags; public int time; public IntPtr extra; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG { public IntPtr hwnd; public int message; public IntPtr wParam; public IntPtr lParam; public int time; public POINT pt; }

    private delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern IntPtr SetWindowsHookEx(int idHook, HookProc proc, IntPtr module, uint threadId);
    [DllImport("user32.dll")]
    private static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hook, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")]
    private static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")]
    private static extern bool PostThreadMessage(uint threadId, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")]
    private static extern void Sleep(int milliseconds);

    private static HookProc proc;
    private static IntPtr hook = IntPtr.Zero;
    private static Thread thread;
    private static uint threadId;
    private static volatile bool active;
    private static volatile bool leftClick;
    private static volatile bool rightClick;
    private static volatile bool leftDown;
    private static volatile bool rightDown;
    private static int clickX;
    private static int clickY;

    public static bool Armed { get { return active; } }
    public static int ClickX { get { return clickX; } }
    public static int ClickY { get { return clickY; } }

    public static bool Start()
    {
        if (thread != null) { return active; }
        thread = new Thread(Run);
        thread.IsBackground = true;
        thread.Start();
        for (int i = 0; i < 100 && hook == IntPtr.Zero; i++) { Sleep(5); }
        if (hook == IntPtr.Zero) { thread = null; return false; }
        leftClick = false;
        rightClick = false;
        leftDown = false;
        rightDown = false;
        active = true;
        return true;
    }

    public static void Stop()
    {
        active = false;
        if (thread == null) { return; }
        if (threadId != 0) { PostThreadMessage(threadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero); }
        thread.Join(400);
        thread = null;
    }

    public static bool TakeLeft()
    {
        if (!leftClick) { return false; }
        leftClick = false;
        return true;
    }

    public static bool TakeRight()
    {
        if (!rightClick) { return false; }
        rightClick = false;
        return true;
    }

    private static void Run()
    {
        threadId = GetCurrentThreadId();
        proc = Hook;
        hook = SetWindowsHookEx(WH_MOUSE_LL, proc, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) { threadId = 0; return; }
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }
        UnhookWindowsHookEx(hook);
        hook = IntPtr.Zero;
        threadId = 0;
    }

    private static IntPtr Hook(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0 && active)
        {
            int message = wParam.ToInt32();
            // Report a gesture only on its release, so both halves are swallowed before
            // the hook is removed; reporting on press would leak the release.
            if (message == WM_LBUTTONDOWN)
            {
                MSLLHOOKSTRUCT data = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                clickX = data.pt.X;
                clickY = data.pt.Y;
                leftDown = true;
                return new IntPtr(1);
            }
            if (message == WM_LBUTTONUP)
            {
                if (leftDown) { leftDown = false; leftClick = true; }
                return new IntPtr(1);
            }
            if (message == WM_RBUTTONDOWN)
            {
                rightDown = true;
                return new IntPtr(1);
            }
            if (message == WM_RBUTTONUP)
            {
                if (rightDown) { rightDown = false; rightClick = true; }
                return new IntPtr(1);
            }
        }
        return CallNextHookEx(IntPtr.Zero, nCode, wParam, lParam);
    }
}
'@
Add-Type -TypeDefinition $source
[void][DpiAware]::Enable()
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$size = ${LENS_SIZE}
$half = [int][math]::Floor($size / 2)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput())
$writer.AutoFlush = $true
$armed = $false
$frozen = $null
$frozenX = 0
$frozenY = 0
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'exit') { break }
  if ($line -eq 'arm') {
    if (-not $armed) { $armed = [ClickHook]::Start() }
    continue
  }
  if ($line -eq 'disarm') {
    if ($armed) { [ClickHook]::Stop(); $armed = $false }
    continue
  }
  if ($line -eq 'freeze') {
    if ($null -eq $frozen) {
      $virtual = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $frozenX = $virtual.X
      $frozenY = $virtual.Y
      $frozen = New-Object System.Drawing.Bitmap $virtual.Width, $virtual.Height
      $frozenGraphics = [System.Drawing.Graphics]::FromImage($frozen)
      $frozenGraphics.CopyFromScreen($virtual.X, $virtual.Y, 0, 0, (New-Object System.Drawing.Size $virtual.Width, $virtual.Height))
      $frozenGraphics.Dispose()
    }
    continue
  }
  if ($line -eq 'live') {
    if ($null -ne $frozen) {
      $frozen.Dispose()
      $frozen = $null
    }
    continue
  }
  $clicked = $false
  $cancelled = $false
  $point = [System.Windows.Forms.Cursor]::Position
  if ($armed) {
    if ([ClickHook]::TakeRight()) {
      $cancelled = $true
      [ClickHook]::Stop()
      $armed = $false
    } elseif ([ClickHook]::TakeLeft()) {
      $clicked = $true
      $point = New-Object System.Drawing.Point([ClickHook]::ClickX, [ClickHook]::ClickY)
    }
  }
  $bitmap = New-Object System.Drawing.Bitmap $size, $size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $frozenFrame = $false
  if ($null -ne $frozen) {
    $frozenFrame = $true
    $sourceX = $point.X - $frozenX - $half
    $sourceY = $point.Y - $frozenY - $half
    $maxX = $frozen.Width - $size
    $maxY = $frozen.Height - $size
    if ($sourceX -lt 0) { $sourceX = 0 }
    if ($sourceY -lt 0) { $sourceY = 0 }
    if ($sourceX -gt $maxX) { $sourceX = $maxX }
    if ($sourceY -gt $maxY) { $sourceY = $maxY }
    $graphics.DrawImage($frozen, (New-Object System.Drawing.Rectangle 0, 0, $size, $size), (New-Object System.Drawing.Rectangle $sourceX, $sourceY, $size, $size), [System.Drawing.GraphicsUnit]::Pixel)
  } else {
    $graphics.CopyFromScreen($point.X - $half, $point.Y - $half, 0, 0, (New-Object System.Drawing.Size $size, $size))
  }
  $graphics.Dispose()
  $centre = $bitmap.GetPixel($half, $half)
  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  $png = [Convert]::ToBase64String($stream.ToArray())
  $stream.Dispose()
  $hex = '#{0:X2}{1:X2}{2:X2}' -f $centre.R, $centre.G, $centre.B
  $armedText = 'false'
  if ($armed) { $armedText = 'true' }
  $clickedText = 'false'
  if ($clicked) { $clickedText = 'true' }
  $cancelledText = 'false'
  if ($cancelled) { $cancelledText = 'true' }
  $frozenText = 'false'
  if ($frozenFrame) { $frozenText = 'true' }
  $writer.WriteLine('{"hex":"' + $hex + '","x":' + $point.X + ',"y":' + $point.Y + ',"png":"' + $png + '","armed":' + $armedText + ',"clicked":' + $clickedText + ',"cancelled":' + $cancelledText + ',"frozen":' + $frozenText + '}')
}
if ($armed) { [ClickHook]::Stop() }
`

/** The live lens process, its stdout buffer, and the pending frame reader. */
let lensState = null

/** Stop the lens process and settle any waiting frame. */
function lensStop() {
  const state = lensState
  lensState = null
  lensArmed = false
  lensMode = null
  if (state === null) return
  if (state.idle !== null) clearTimeout(state.idle)
  if (state.pending !== null) {
    state.pending.reject(new Error('The screen picker stopped'))
    state.pending = null
  }
  try {
    state.child.stdin.write('exit\n')
  } catch {
    // The pipe may already be closed.
  }
  try {
    state.child.kill()
  } catch {
    // Already gone.
  }
}

/**
 * Start the lens process when it is not running.
 * @returns the live lens state.
 */
function lensEnsure() {
  if (lensState !== null && lensState.child.exitCode === null) return lensState
  const child = spawn(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', LENS_SCRIPT],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
  )
  const state = { child, buffer: '', pending: null, idle: null }
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    state.buffer += chunk
    let index = state.buffer.indexOf('\n')
    while (index >= 0) {
      const line = state.buffer.slice(0, index).trim()
      state.buffer = state.buffer.slice(index + 1)
      index = state.buffer.indexOf('\n')
      if (line === '') continue
      const pending = state.pending
      state.pending = null
      if (pending !== null) pending.resolve(line)
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', () => {
    // Diagnostics only; a broken script surfaces as a frame timeout.
  })
  child.on('exit', () => {
    if (lensState === state) lensState = null
  })
  child.on('error', () => {
    if (lensState === state) lensState = null
  })
  lensState = state
  // A process started by a warm-up request is reclaimed when it is never used.
  state.idle = setTimeout(() => lensStop(), 60000)
  return state
}

/** Serialises frame requests: the lens answers one line at a time. */
let lensQueue = Promise.resolve()

/** Whether the Host believes the click hook is installed. */
let lensArmed = false

/** Whether frames come from the live screen or from one frozen capture. */
let lensMode = null

/**
 * Switch the frame source once per session.
 * @param mode - `live` or `frozen`.
 */
function lensSetMode(mode) {
  if (lensMode === mode) return
  lensMode = mode
  lensSend(mode === 'frozen' ? 'freeze' : 'live')
}

/**
 * Send one command to the lens process without waiting for a frame.
 * @param line - `arm`, `disarm`, or `exit`.
 */
function lensSend(line) {
  const state = lensEnsure()
  if (state.idle !== null) clearTimeout(state.idle)
  // While the click hook is installed, silence means the page is gone: drop it quickly.
  state.idle = setTimeout(() => lensStop(), lensArmed ? 5000 : 20000)
  try {
    state.child.stdin.write(line + '\n')
  } catch {
    lensStop()
  }
}

/** Install the click hook once. */
function lensArm() {
  if (lensArmed) return
  lensArmed = true
  lensSend('arm')
}

/** Remove the click hook once. */
function lensDisarm() {
  if (!lensArmed) return
  lensArmed = false
  lensSend('disarm')
}

/**
 * Read one magnifier frame from the lens process.
 * @returns the parsed frame: centre colour, pointer position, and base64 PNG crop.
 */
function lensFrame() {
  const run = lensQueue.then(() => readLensFrame())
  lensQueue = run.then(() => undefined, () => undefined)
  return run
}

/**
 * Ask the live lens process for one frame.
 * @returns the parsed frame.
 */
function readLensFrame() {
  const state = lensEnsure()
  if (state.pending !== null) return Promise.reject(new Error('The screen picker is busy'))
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      state.pending = null
      lensStop()
      reject(new Error('The screen picker did not answer'))
    }, 4000)
    state.pending = {
      resolve: (line) => {
        clearTimeout(timer)
        try {
          const frame = JSON.parse(line)
          if (typeof frame.hex !== 'string' || typeof frame.png !== 'string') {
            reject(new Error('The screen picker returned an unexpected frame'))
            return
          }
          resolve(frame)
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      reject: (error) => {
        clearTimeout(timer)
        reject(error)
      },
    }
    state.child.stdin.write('frame\n')
    if (state.idle !== null) clearTimeout(state.idle)
    state.idle = setTimeout(() => lensStop(), lensArmed ? 5000 : 20000)
  })
}

/**
 * Serve one magnifier frame for the palette's screen picker.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
async function lensHandler(req, res) {
  if (!admit(req, res)) return
  if (!isGet(req, res)) return
  if (process.platform !== 'win32') {
    writeJson(res, 501, fail('unsupported', 'Screen picking is implemented for Windows only'))
    return
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  // `click=1` asks for the native hook: a left click then becomes the sample point and
  // never reaches the window underneath. `freeze=1` serves frames from one capture.
  lensSetMode(url.searchParams.get('freeze') === '1' ? 'frozen' : 'live')
  if (url.searchParams.get('click') === '1') lensArm()
  try {
    const frame = await lensFrame()
    writeJson(res, 200, frame)
  } catch (error) {
    lensStop()
    writeJson(res, 500, fail('lens-failed', error instanceof Error ? error.message : String(error)))
  }
}

/**
 * Drop the click hook; the next frame keeps following the pointer without it.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
async function lensOffHandler(req, res) {
  if (!admit(req, res)) return
  if (!isGet(req, res)) return
  if (lensState !== null) {
    lensDisarm()
    // Drop a frozen capture so the next frozen session starts from a fresh screen.
    lensSetMode('live')
  }
  writeJson(res, 200, { ok: true })
}

/**
 * Start the lens process without capturing anything, so the first real frame is fast.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
async function lensWarmHandler(req, res) {
  if (!admit(req, res)) return
  if (!isGet(req, res)) return
  if (process.platform !== 'win32') {
    writeJson(res, 501, fail('unsupported', 'Screen picking is implemented for Windows only'))
    return
  }
  try {
    lensEnsure()
    writeJson(res, 200, { ok: true })
  } catch (error) {
    writeJson(res, 500, fail('lens-failed', error instanceof Error ? error.message : String(error)))
  }
}

/**
 * One frozen picker build. Bump the version when the source below changes, so a
 * cached executable is never reused for different code.
 */
const PICKER_VERSION = 'v4'

/**
 * Frozen backdrop (Snipaste style), compiled once into a small executable.
 *
 * It captures the virtual screen and shows it back in a borderless topmost window whose
 * region excludes a rectangular hole over the palette, so the palette stays visible while
 * everything else is frozen. The colour still comes from the palette's own frozen
 * magnifier and its click hook; this window only supplies the frozen picture. When the
 * hole fails to reveal the window below (a coordinate mismatch), the backdrop aborts with
 * `hole-missed` so the picker degrades to the palette-only preview instead of hiding it.
 */
const PICKER_SOURCE = `using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

static class PalettePicker
{
    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int width, int height);
    [DllImport("gdi32.dll")]
    private static extern int CombineRgn(IntPtr destination, IntPtr source1, IntPtr source2, int mode);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern int SetWindowRgn(IntPtr window, IntPtr region, bool redraw);

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        public int x;
        public int y;
    }

    private static Bitmap snapshot;
    private static Rectangle screen;
    private static string resultFile;
    private static string failure;

    [STAThread]
    private static void Main(string[] args)
    {
        try
        {
            resultFile = args.Length > 0 ? args[0] : null;
            int holeX = args.Length > 1 ? int.Parse(args[1]) : 0;
            int holeY = args.Length > 2 ? int.Parse(args[2]) : 0;
            int holeWidth = args.Length > 3 ? int.Parse(args[3]) : 0;
            int holeHeight = args.Length > 4 ? int.Parse(args[4]) : 0;
            int holeRadius = args.Length > 5 ? int.Parse(args[5]) : 0;
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4)))
            {
                SetProcessDPIAware();
            }
            screen = SystemInformation.VirtualScreen;
            Rectangle hole = new Rectangle(holeX - screen.X, holeY - screen.Y, holeWidth, holeHeight);
            snapshot = new Bitmap(screen.Width, screen.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (Graphics graphics = Graphics.FromImage(snapshot))
            {
                graphics.CopyFromScreen(screen.X, screen.Y, 0, 0, new Size(screen.Width, screen.Height));
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Backdrop(screen, hole, holeRadius));
        }
        catch (Exception error)
        {
            failure = error.GetType().Name + ": " + error.Message;
        }
        Write();
    }

    private static void Write()
    {
        if (resultFile != null)
        {
            try
            {
                string text;
                if (failure != null)
                {
                    text = "error=" + failure.Replace((char)13, ' ').Replace((char)10, ' ');
                }
                else
                {
                    text = "cancel";
                }
                File.WriteAllText(resultFile, text, Encoding.UTF8);
            }
            catch { }
        }
        if (snapshot != null) { snapshot.Dispose(); }
    }

    private sealed class Backdrop : Form
    {
        private readonly Rectangle hole;
        private readonly int holeRadius;
        private readonly Timer watchdog;
        private bool closing;

        public Backdrop(Rectangle virtualScreen, Rectangle holeRect, int radius)
        {
            hole = holeRect;
            holeRadius = radius;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = virtualScreen;
            TopMost = true;
            ShowInTaskbar = false;
            BackColor = Color.Black;
            watchdog = new Timer();
            watchdog.Interval = 90000;
            watchdog.Tick += delegate { Cancel(); };
            watchdog.Start();
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= 0x08000000;
                return cp;
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (hole.Width > 0 && hole.Height > 0)
            {
                IntPtr full = CreateRectRgn(0, 0, ClientSize.Width, ClientSize.Height);
                IntPtr inner = holeRadius > 0
                    ? CreateRoundRectRgn(hole.X, hole.Y, hole.Right, hole.Bottom, holeRadius * 2, holeRadius * 2)
                    : CreateRectRgn(hole.X, hole.Y, hole.Right, hole.Bottom);
                CombineRgn(full, full, inner, 4);
                DeleteObject(inner);
                SetWindowRgn(Handle, full, true);
                POINT centre = new POINT();
                centre.x = hole.X + screen.X + hole.Width / 2;
                centre.y = hole.Y + screen.Y + hole.Height / 2;
                IntPtr under = WindowFromPoint(centre);
                IntPtr root = GetAncestor(under, 2);
                if (root == Handle)
                {
                    failure = "hole-missed";
                    Cancel();
                    return;
                }
            }
            Invalidate();
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            Cancel();
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            e.Graphics.DrawImage(snapshot, ClientRectangle, 0, 0, snapshot.Width, snapshot.Height, GraphicsUnit.Pixel);
        }

        private void Cancel()
        {
            if (closing) { return; }
            closing = true;
            Close();
        }
    }
}
`

/** Cached compilation of the frozen picker executable. */
let pickerBuild = null

/** One frozen picker at a time: the overlay owns the whole desktop. */
let pickerBusy = false

/** The running backdrop process, so the palette can close it. */
let pickerChild = null

/**
 * Run a short PowerShell command and capture its output.
 * @param script - command text.
 * @param timeoutMs - hard limit for the process.
 */
function runPowerShell(script, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs ?? 60000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(new Error((stderr || error.message).trim()))
          return
        }
        resolve(stdout)
      },
    )
  })
}

/**
 * Compile the frozen picker once into the temporary directory and reuse it.
 * @returns absolute path of the executable.
 */
function ensurePicker() {
  if (pickerBuild !== null) return pickerBuild
  pickerBuild = (async () => {
    const directory = path.join(os.tmpdir(), 'dsh-palette')
    await fsp.mkdir(directory, { recursive: true })
    const executable = path.join(directory, `palette-picker-${PICKER_VERSION}.exe`)
    try {
      await fsp.access(executable)
      return executable
    } catch {
      // Build it below.
    }
    const sourceFile = path.join(directory, `palette-picker-${PICKER_VERSION}.cs`)
    // A UTF-8 BOM keeps the Chinese hint text readable for the C# compiler.
    await fsp.writeFile(sourceFile, '\uFEFF' + PICKER_SOURCE, 'utf8')
    await runPowerShell(
      `Add-Type -Path '${sourceFile}' -OutputAssembly '${executable}' -OutputType WindowsApplication ` +
      '-ReferencedAssemblies System.Windows.Forms,System.Drawing',
      120000,
    )
    await fsp.access(executable)
    return executable
  })()
  pickerBuild.catch(() => {
    pickerBuild = null
  })
  return pickerBuild
}

/**
 * Show the frozen backdrop until the palette picker closes it.
 *
 * The window is a still copy of the screen with a rectangular hole where the palette is,
 * so the palette stays visible while everything around it is frozen. It never picks: the
 * palette's frozen magnifier and its click hook stay authoritative.
 *
 * @param req - node HTTP request carrying `hole=x,y,width,height` in screen pixels.
 * @param res - node HTTP response.
 */
async function overlayHandler(req, res) {
  if (!admit(req, res)) return
  if (!isGet(req, res)) return
  if (process.platform !== 'win32') {
    writeJson(res, 501, fail('unsupported', 'The frozen backdrop is implemented for Windows only'))
    return
  }
  if (pickerBusy) {
    writeJson(res, 409, fail('busy', 'The frozen backdrop is already open'))
    return
  }
  pickerBusy = true
  try {
    const executable = await ensurePicker()
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const parts = (url.searchParams.get('hole') ?? '').split(',').map(part => Number.parseInt(part, 10))
    const hole = parts.length === 5 && parts.every(Number.isFinite)
      ? parts.map(String)
      : ['0', '0', '0', '0', '0']
    const resultFile = path.join(path.dirname(executable), `result-${process.pid}-${Date.now()}.json`)
    await new Promise((resolve, reject) => {
      const child = spawn(executable, [resultFile].concat(hole), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      pickerChild = child
      const timer = setTimeout(() => {
        try {
          child.kill()
        } catch {
          // Already gone.
        }
      }, 120000)
      child.on('error', (error) => {
        clearTimeout(timer)
        if (pickerChild === child) pickerChild = null
        reject(error)
      })
      child.on('exit', () => {
        clearTimeout(timer)
        if (pickerChild === child) pickerChild = null
        resolve()
      })
    })
    let output = ''
    try {
      output = (await fsp.readFile(resultFile, 'utf8')).trim()
    } catch {
      // No result file means the backdrop was closed directly.
    }
    await fsp.unlink(resultFile).catch(() => {})
    if (output.startsWith('error=')) {
      writeJson(res, 500, fail('picker-failed', output.slice(6)))
    } else {
      writeJson(res, 200, { cancelled: true })
    }
  } catch (error) {
    writeJson(res, 500, fail('picker-failed', error instanceof Error ? error.message : String(error)))
  } finally {
    pickerBusy = false
  }
}

/**
 * Close the frozen backdrop, if one is showing.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
async function overlayOffHandler(req, res) {
  if (!admit(req, res)) return
  if (!isGet(req, res)) return
  if (pickerChild !== null) {
    try {
      pickerChild.kill()
    } catch {
      // Already gone.
    }
    pickerChild = null
  }
  writeJson(res, 200, { ok: true })
}

/**
 * Read a bounded JSON request body.
 * @param req - node HTTP request.
 * @param maxBytes - hard cap for the body size.
 * @returns the parsed value, or undefined for an oversized or malformed body.
 */
export function apply(ctx) {
  const routes = [
    { kind: 'exact', path: API + '/lens', handler: lensHandler },
    { kind: 'exact', path: API + '/lens/off', handler: lensOffHandler },
    { kind: 'exact', path: API + '/lens/warm', handler: lensWarmHandler },
    { kind: 'exact', path: API + '/pick/overlay', handler: overlayHandler },
    { kind: 'exact', path: API + '/pick/overlay/off', handler: overlayOffHandler },
  ]

  ctx.effect(() => {
    const disposers = routes.map(route => ctx.webServer.register(route))
    return () => {
      for (const dispose of disposers.splice(0)) dispose()
    }
  }, 'palette: routes')

  // The magnifier keeps one PowerShell process alive between frames; the fiber owns it.
  ctx.effect(() => () => lensStop(), 'palette: lens process')
}

/**
 * Report machine facts the browser half needs to start browsing.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
function admit(req, res) {
  if (isLoopbackRequest(req)) return true
  writeJson(res, 403, fail('forbidden', 'Loopback browser requests only'))
  return false
}

/**
 * Refuse a non-GET request the way the route table documents.
 * @param req - node HTTP request.
 * @param res - node HTTP response.
 */
function isGet(req, res) {
  const method = req.method ?? 'GET'
  if (method === 'GET' || method === 'HEAD') return true
  res.setHeader('allow', 'GET, HEAD')
  writeJson(res, 405, fail('method', 'Only GET and HEAD are served'))
  return false
}

/**
 * Read the required absolute `path` query parameter.
 * @param req - node HTTP request.
 * @returns the resolved absolute path, or undefined when the value is unusable.
 */

function writeJson(res, status, body) {
  if (res.headersSent || res.writableEnded) return
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(payload)),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(payload)
}

/**
 * One error body.
 * @param code - stable machine code.
 * @param message - human-readable detail.
 */
function fail(code, message) {
  return { error: { code, message } }
}

/**
 * Map a filesystem failure to a JSON error response.
 * @param res - node HTTP response.
 * @param error - the thrown value.
 */
/**
 * Whether a socket address is loopback (127/8, ::1, IPv4-mapped).
 * @param address - the socket remote address.
 */
function isLoopbackAddress(address) {
  if (typeof address !== 'string') return false
  const normalized = address.toLowerCase()
  if (normalized === '::1') return true
  if (normalized.startsWith('::ffff:')) return isIPv4Loopback(normalized.slice('::ffff:'.length))
  return isIPv4Loopback(normalized)
}

/**
 * Whether a dotted quad lives in 127/8.
 * @param value - dotted quad text.
 */
function isIPv4Loopback(value) {
  const parts = value.split('.')
  return parts.length === 4
    && parts[0] === '127'
    && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

/**
 * Whether a hostname names the loopback authority (localhost, [::1], 127/8).
 * @param hostname - URL hostname.
 */
function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  return isIPv4Loopback(hostname)
}

/**
 * Whether a reverse proxy stood between the browser and this Host.
 * @param req - node HTTP request.
 */
function isProxiedRequest(req) {
  return req.headers['cf-connecting-ip'] !== undefined
    || req.headers['x-forwarded-for'] !== undefined
}

/**
 * Request-level trust fence: a direct loopback browser request only.
 * @param req - node HTTP request.
 */
function isLoopbackRequest(req) {
  if (!isLoopbackAddress(req.socket?.remoteAddress)) return false
  if (isProxiedRequest(req)) return false
  const host = req.headers.host
  if (typeof host !== 'string') return false
  let hostUrl
  try {
    hostUrl = new URL('http://' + host)
  } catch {
    return false
  }
  if (!isLoopbackHostname(hostUrl.hostname)) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === hostUrl.host
  } catch {
    return false
  }
}
