using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class WallpaperMonitorForm : Form
{
    public const string BridgeScript = @"
(function(){
  if (window.__lexDeskBridge) return;
  window.__lexDeskBridge = true;
  window.desklandIcons = [];
  window.desklandSettings = { brightness: 100, adaptive: 1 };
  window.desklandPaused = false;
  window.desklandPointer = { x: -999, y: -999, down: false, inside: false };

  var readySent = false;
  var inIframe = (window !== window.top);
  var wv = (!inIframe && window.chrome && window.chrome.webview) ? window.chrome.webview : null;
  if (wv && typeof wv.postMessage === 'function') {
    var origPost = wv.postMessage.bind(wv);
    wv.postMessage = function(msg) {
      if (msg === 'ready') {
        if (readySent) return;
        readySent = true;
      }
      return origPost(msg);
    };
  }

  function applyBrightness(v) {
    if (v === undefined || v === null) return;
    var b = Math.max(30, Math.min(100, Number(v) || 100));
    document.documentElement.style.filter = b >= 99.5 ? '' : ('brightness(' + (b / 100).toFixed(2) + ')');
  }

  function dispatchMsg(raw) {
    var m = raw;
    if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch(e) { return; } }
    if (!m || !m.t) return;
    var dpr = window.devicePixelRatio || 1;
    if (m.t === 'icons') {
      var list = (m.vis && Array.isArray(m.r)) ? m.r.map(function(b){
        return { x: b[0]/dpr, y: b[1]/dpr, w: (b[2]-b[0])/dpr, h: (b[3]-b[1])/dpr, px: b[0], py: b[1], pw: b[2]-b[0], ph: b[3]-b[1] };
      }) : [];
      window.desklandIcons = list;
      window.dispatchEvent(new CustomEvent('deskland:icons', { detail: list }));
    } else if (m.t === 'settings') {
      Object.assign(window.desklandSettings, m.v || {});
      if (m.v && m.v.brightness !== undefined) applyBrightness(m.v.brightness);
      window.dispatchEvent(new CustomEvent('deskland:settings', { detail: Object.assign({}, window.desklandSettings) }));
    } else if (m.t === 'reset') {
      window.desklandSettings = { brightness: 100, adaptive: 1 };
      applyBrightness(100);
      window.dispatchEvent(new CustomEvent('deskland:reset'));
    } else if (m.t === 'pause') {
      window.desklandPaused = !!m.v;
      window.dispatchEvent(new CustomEvent('deskland:pause', { detail: { paused: !!m.v } }));
    } else if (m.t === 'displayLayout') {
      window.desklandDisplayLayout = m;
      window.dispatchEvent(new CustomEvent('deskland:displayLayout', { detail: m }));
    } else if (m.t === 'pointer') {
      var px = m.x / dpr, py = m.y / dpr;
      window.desklandPointer = { x: px, y: py, down: !!m.down, inside: !!m.inside };
      window.dispatchEvent(new CustomEvent('deskland:pointer', { detail: window.desklandPointer }));
      if (m.inside) {
        var el = document.elementFromPoint(px, py) || document.body;
        if (el) el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: px, clientY: py }));
      }
    } else if (m.t === 'pointerClick') {
      var cx = m.x / dpr, cy = m.y / dpr;
      window.dispatchEvent(new CustomEvent('deskland:click', { detail: { x: cx, y: cy, button: m.button || 0 } }));
      if (!window.__usesSceneEngine && typeof window.addRipple === 'function') {
        try { window.addRipple(cx, cy, 1.35); } catch(e){}
      }
      var target = document.elementFromPoint(cx, cy);
      if (target && target.id !== 'art' && target.tagName !== 'CANVAS') {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
      }
    } else if (m.t === 'snapshot' && wv && !window.__hasDesklandShare) {
      var cv = document.querySelector('canvas');
      if (!cv) { wv.postMessage('snapshot|error|Эта локальная тема не содержит холста для снимка'); return; }
      try {
        var full = cv.toDataURL('image/png');
        var tc = document.createElement('canvas');
        tc.width = 520; tc.height = Math.max(1, Math.round(cv.height * 520 / Math.max(1, cv.width)));
        tc.getContext('2d').drawImage(cv, 0, 0, tc.width, tc.height);
        wv.postMessage('snapshot|' + tc.toDataURL('image/jpeg', 0.86) + '|' + full);
      } catch (err) {
        wv.postMessage('snapshot|error|' + (err && err.message || 'Ошибка снимка'));
      }
    } else if (m.t === 'record' && wv && !window.__hasDesklandShare) {
      wv.postMessage('record|error|Запись видео доступна для встроенных тем и тем конструктора');
    }
  }

  if (wv) {
    wv.addEventListener('message', function(ev){ dispatchMsg(ev.data); });
    window.addEventListener('load', function(){
      setTimeout(function(){ if (!readySent) { try { wv.postMessage('ready'); } catch(e){} } }, 120);
    });
  } else if (inIframe) {
    window.addEventListener('message', function(ev){ dispatchMsg(ev.data); });
    window.addEventListener('load', function(){
      setTimeout(function(){
        if (!window.__usesSceneEngine && !window.__hasDesklandShare) {
          try { window.parent.postMessage(JSON.stringify({ t: 'ready' }), '*'); } catch(e){}
        }
      }, 90);
    });
  }
})();
";

    readonly WebView2 web;
    readonly string appDir;
    public Rectangle MonitorBounds { get; private set; }
    public bool IsPrimary { get; private set; }
    public bool IsRaisedProgman { get { return raised; } }
    public IntPtr ParentDesktopHwnd { get { return parentHwnd; } }

    string pageUrl;
    IntPtr parentHwnd, insertAfter;
    bool raised, shuttingDown;
    string lastIcons = "";
    int lastPause = -1;

    public Func<string> InitialSettingsJson;
    public Func<string> DisplayLayoutJson;
    public event Action<string> RecordProgress;
    public event Action NeedsRemount;

    Action<string, string, string> snapshotDone;
    Timer snapshotTimeout;
    Action<string, string, string, string> recordDone;
    Timer recordTimeout, recordTickTimer, contextLostTimer;
    readonly List<DateTime> contextLostTimes = new List<DateTime>();

    protected override bool ShowWithoutActivation { get { return true; } }

    public WallpaperMonitorForm(string appDir, string pageUrl, Rectangle bounds, bool isPrimary)
    {
        this.appDir = appDir;
        this.pageUrl = AppendWallpaperQuery(pageUrl);
        this.MonitorBounds = bounds;
        this.IsPrimary = isPrimary;

        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Bounds = bounds;
        BackColor = Color.FromArgb(20, 32, 46);
        Text = "LexDeskWallpaper";

        web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
    }

    static string AppendWallpaperQuery(string url)
    {
        if (string.IsNullOrEmpty(url)) return "https://app.local/flat.html?wallpaper=1";
        return url + (url.Contains("?") ? "&wallpaper=1" : "?wallpaper=1");
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            if (!AttachToDesktop())
            {
                Log.Write("AttachToDesktop failed for monitor " + MonitorBounds);
                Shutdown();
                return;
            }
            var env = await WebViewHost.GetEnvironmentAsync();
            if (shuttingDown || IsDisposed) return;
            await web.EnsureCoreWebView2Async(env);
            if (shuttingDown || IsDisposed) return;

            var core = web.CoreWebView2;
            try { core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low; } catch { }
            core.SetVirtualHostNameToFolderMapping("app.local", appDir, CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping("custom.local", AppPaths.CustomThemesDir, CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(BridgeScript);
            if (shuttingDown || IsDisposed) return;

            core.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs a)
            {
                string msg = null;
                try { msg = a.TryGetWebMessageAsString(); } catch { }
                if (string.IsNullOrEmpty(msg)) return;
                if (msg.StartsWith("snapshot|")) { OnSnapshot(msg); return; }
                if (msg.StartsWith("recprogress|")) { if (RecordProgress != null) RecordProgress(msg.Substring(12)); return; }
                if (msg.StartsWith("record|")) { OnRecord(msg); return; }
                if (msg == "renderContextLost") { HandleRenderContextLost(); return; }
                if (msg == "ready")
                {
                    if (DisplayLayoutJson != null) Post(DisplayLayoutJson());
                    if (InitialSettingsJson != null) Post(InitialSettingsJson());
                    Post("{\"t\":\"lowPower\",\"v\":" + (AppSettings.LowPowerMode ? "true" : "false") + "}");
                    if (!string.IsNullOrEmpty(lastIcons)) Post(lastIcons);
                    if (lastPause >= 0) Post("{\"t\":\"pause\",\"v\":" + (lastPause == 1 ? "true" : "false") + "}");
                }
            };

            if (!IsPrimary && AppSettings.SecondaryScale != 100)
                web.ZoomFactor = Math.Max(0.5, Math.Min(1.5, AppSettings.SecondaryScale / 100.0));

            core.Navigate(pageUrl);
        }
        catch (Exception ex)
        {
            if (shuttingDown || IsDisposed) return;
            Log.Write("WallpaperMonitorForm startup failed: " + ex.Message);
            WebViewHost.HandleInitFailure(ex);
            Shutdown();
        }
    }

    public void LoadPage(string newUrl)
    {
        CancelPendingExports("Тема была переключена");
        contextLostTimes.Clear();
        if (contextLostTimer != null) { contextLostTimer.Stop(); contextLostTimer.Dispose(); contextLostTimer = null; }
        pageUrl = AppendWallpaperQuery(newUrl);
        if (web.CoreWebView2 == null) return;
        try
        {
            if (!IsPrimary)
                web.ZoomFactor = AppSettings.SecondaryScale == 100 ? 1.0 : Math.Max(0.5, Math.Min(1.5, AppSettings.SecondaryScale / 100.0));
            web.CoreWebView2.Navigate(pageUrl);
        }
        catch (Exception ex) { HandleWebDead(ex); }
    }

    void HandleRenderContextLost()
    {
        if (shuttingDown || IsDisposed || contextLostTimer != null) return;
        DateTime now = DateTime.UtcNow;
        contextLostTimes.RemoveAll(delegate(DateTime t) { return (now - t).TotalSeconds > 30.0; });
        if (contextLostTimes.Count >= 3)
        {
            Log.Write("WebGL recovery suppressed after 3 retries in 30s: " + pageUrl);
            return;
        }
        contextLostTimes.Add(now);
        contextLostTimer = new Timer { Interval = 1500 };
        contextLostTimer.Tick += delegate
        {
            if (contextLostTimer != null) { contextLostTimer.Stop(); contextLostTimer.Dispose(); contextLostTimer = null; }
            if (!shuttingDown && !IsDisposed) Reload();
        };
        contextLostTimer.Start();
    }

    public void Reload()
    {
        CancelPendingExports("Сцена перезагружена");
        if (web.CoreWebView2 == null) return;
        try { web.CoreWebView2.Reload(); } catch (Exception ex) { HandleWebDead(ex); }
    }

    public void Post(string json)
    {
        if (shuttingDown || web.CoreWebView2 == null) return;
        try { web.CoreWebView2.PostWebMessageAsString(json); }
        catch (InvalidOperationException ex) { HandleWebDead(ex); }
        catch (COMException ex) { HandleWebDead(ex); }
    }

    public void PushIcons(string iconsJson)
    {
        if (iconsJson == lastIcons) return;
        lastIcons = iconsJson;
        Post(iconsJson);
    }

    public void SetPaused(bool paused)
    {
        int p = paused ? 1 : 0;
        if (p == lastPause) return;
        lastPause = p;
        Post("{\"t\":\"pause\",\"v\":" + (paused ? "true" : "false") + "}");
    }

    void HandleWebDead(Exception ex)
    {
        if (shuttingDown) return;
        Log.Write("WebView2 dead on monitor " + MonitorBounds + ": " + ex.Message);
        Shutdown();
        if (NeedsRemount != null) NeedsRemount();
    }

    static IntPtr FindClassicWorker()
    {
        IntPtr host = IntPtr.Zero;
        Native.EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (Native.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) { host = h; return false; }
            return true;
        }, IntPtr.Zero);
        return host != IntPtr.Zero ? Native.FindWindowEx(IntPtr.Zero, host, "WorkerW", null) : IntPtr.Zero;
    }

    static void RequestWorkerW(IntPtr progman, Func<bool> ready)
    {
        IntPtr res;
        Native.SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(1), 0, 1000, out res);
        for (int i = 0; i < 15 && !ready(); i++) System.Threading.Thread.Sleep(80);
    }

    bool AttachToDesktop()
    {
        IntPtr progman = Native.FindWindow("Progman", null);
        if (progman == IntPtr.Zero) return false;
        IntPtr defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        raised = defView != IntPtr.Zero;

        if (raised)
        {
            if (Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null) == IntPtr.Zero)
                RequestWorkerW(progman, delegate { return Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null) != IntPtr.Zero; });
            parentHwnd = progman;
            insertAfter = defView;
            int ex = Native.GetWindowLong(Handle, Native.GWL_EXSTYLE);
            Native.SetWindowLong(Handle, Native.GWL_EXSTYLE, ex | Native.WS_EX_LAYERED);
            Native.SetLayeredWindowAttributes(Handle, 0, 255, Native.LWA_ALPHA);
        }
        else
        {
            IntPtr worker = FindClassicWorker();
            if (worker == IntPtr.Zero)
            {
                RequestWorkerW(progman, delegate { return FindClassicWorker() != IntPtr.Zero; });
                worker = FindClassicWorker();
            }
            if (worker == IntPtr.Zero) return false;
            parentHwnd = worker;
            insertAfter = IntPtr.Zero;
        }

        int style = Native.GetWindowLong(Handle, Native.GWL_STYLE);
        style = (style & ~(Native.WS_POPUP | Native.WS_CAPTION | Native.WS_THICKFRAME)) | Native.WS_CHILD | Native.WS_VISIBLE;
        Native.SetWindowLong(Handle, Native.GWL_STYLE, style);
        Native.SetParent(Handle, parentHwnd);

        var pt = new Native.POINT { X = MonitorBounds.X, Y = MonitorBounds.Y };
        Native.ScreenToClient(parentHwnd, ref pt);
        Native.SetWindowPos(Handle, insertAfter, pt.X, pt.Y, MonitorBounds.Width, MonitorBounds.Height,
            Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW | Native.SWP_FRAMECHANGED);
        return true;
    }

    public void RequestSnapshot(Action<string, string, string> done)
    {
        if (web.CoreWebView2 == null) { done(null, null, "Обои ещё загружаются"); return; }
        if (snapshotDone != null) { done(null, null, "Предыдущий снимок ещё создаётся"); return; }
        snapshotDone = done;
        snapshotTimeout = new Timer { Interval = 20000 };
        snapshotTimeout.Tick += delegate { FinishSnapshot(null, null, "Превышено время ожидания снимка"); };
        snapshotTimeout.Start();
        Post("{\"t\":\"snapshot\"}");
    }

    void OnSnapshot(string msg)
    {
        string[] p = msg.Split(new[] { '|' }, 3);
        if (p.Length < 3) FinishSnapshot(null, null, "Некорректные данные снимка");
        else if (p[1] == "error") FinishSnapshot(null, null, p[2]);
        else FinishSnapshot(p[1], p[2], null);
    }

    void FinishSnapshot(string thumb, string png, string err)
    {
        if (snapshotTimeout != null) { snapshotTimeout.Stop(); snapshotTimeout.Dispose(); snapshotTimeout = null; }
        var d = snapshotDone; snapshotDone = null;
        if (d != null) d(thumb, png, err);
    }

    public void RequestRecording(Action<string, string, string, string> done)
    {
        if (web.CoreWebView2 == null) { done(null, null, null, "Обои ещё загружаются"); return; }
        if (recordDone != null) { done(null, null, null, "Запись видео уже идёт"); return; }
        recordDone = done;
        recordTimeout = new Timer { Interval = 45000 };
        recordTimeout.Tick += delegate { FinishRecord(null, null, null, "Превышено время записи видео"); };
        recordTimeout.Start();
        // Нативный C#-тик 30 FPS не троттлится Chromium даже при многочасовой окклюзии монитора
        recordTickTimer = new Timer { Interval = 33 };
        recordTickTimer.Tick += delegate { if (recordDone != null) Post("{\"t\":\"recTick\"}"); };
        recordTickTimer.Start();
        Post("{\"t\":\"record\"}");
    }

    void OnRecord(string msg)
    {
        string[] p = msg.Split(new[] { '|' }, 4);
        if (p.Length >= 3 && p[1] == "error") FinishRecord(null, null, null, msg.Substring(13));
        else if (p.Length < 4) FinishRecord(null, null, null, "Некорректные данные видео");
        else FinishRecord(p[1], p[2], p[3], null);
    }

    void FinishRecord(string mime, string poster, string video, string err)
    {
        if (recordTickTimer != null) { recordTickTimer.Stop(); recordTickTimer.Dispose(); recordTickTimer = null; }
        if (recordTimeout != null) { recordTimeout.Stop(); recordTimeout.Dispose(); recordTimeout = null; }
        var d = recordDone; recordDone = null;
        if (d != null) d(mime, poster, video, err);
    }

    void CancelPendingExports(string reason)
    {
        if (contextLostTimer != null) { contextLostTimer.Stop(); contextLostTimer.Dispose(); contextLostTimer = null; }
        if (snapshotDone != null) FinishSnapshot(null, null, reason);
        if (recordDone != null) FinishRecord(null, null, null, reason);
    }

    public void Shutdown()
    {
        if (shuttingDown) return;
        shuttingDown = true;
        CancelPendingExports("Окно обоев закрыто");
        IntPtr parent = parentHwnd;
        try { web.Dispose(); } catch { }
        if (IsHandleCreated) { Native.SetParent(Handle, IntPtr.Zero); Hide(); }
        if (parent != IntPtr.Zero && Native.IsWindow(parent))
            Native.RedrawWindow(parent, IntPtr.Zero, IntPtr.Zero, 0x1 | 0x4 | 0x80 | 0x100);
        try { Close(); } catch { }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) CancelPendingExports("Окно обоев освобождено");
        base.Dispose(disposing);
    }
}
