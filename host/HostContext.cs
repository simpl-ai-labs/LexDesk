using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

partial class HostContext : ApplicationContext
{
    public const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run", RunName = "LexDesk";
    static readonly MethodInfo ShowTrayMenu = typeof(NotifyIcon).GetMethod("ShowContextMenu", BindingFlags.Instance | BindingFlags.NonPublic);

    readonly string appDir;
    readonly NotifyIcon tray;
    readonly Icon trayOwnedIcon;
    readonly MenuItem settingsItem, toggleWallItem, gamingItem, randomItem, reloadItem, autoStartItem, exitItem;
    readonly System.Windows.Forms.Timer mainTimer, pointerTimer;
    readonly EventWaitHandle exitEvent, menuEvent, settingsEvent;
    readonly DesktopScanner scanner = new DesktopScanner();
    readonly List<WallpaperMonitorForm> forms = new List<WallpaperMonitorForm>();
    readonly List<WallpaperMonitorForm> deadForms = new List<WallpaperMonitorForm>();

    SettingsWindow settingsWin;
    IntPtr winEventHook = IntPtr.Zero;
    Native.WinEventDelegate winEventProc;
    DateTime lastZFix = DateTime.MinValue;
    DateTime saveDue = DateTime.MaxValue, nextRandomSwitch = DateTime.MaxValue, remountDue = DateTime.MaxValue;
    string lastPrimaryIcons = "", lastSharePath = null, lastApprovedMediaPath = null;
    List<Native.RECT> cachedIcons = new List<Native.RECT>();
    bool wasLeftDown = false, downOnDesktop = false, wasOnDesktop = false, exiting = false;
    Native.POINT downPt, lastPtr, lastRawPt = new Native.POINT { X = int.MinValue, Y = int.MinValue };
    int zCheckTick = 0;

    public HostContext(string appDir, bool openSettingsOnStart, bool noActivate = false)
    {
        this.appDir = appDir;
        AppSettings.Load();
        Log.Write("LexDesk started. DataDir=" + AppPaths.DataDir);

        exitEvent = new EventWaitHandle(false, EventResetMode.AutoReset, Program.ExitEventName);
        menuEvent = new EventWaitHandle(false, EventResetMode.AutoReset, Program.MenuEventName);
        settingsEvent = new EventWaitHandle(false, EventResetMode.AutoReset, Program.SettingsEventName);
        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;

        settingsItem = new MenuItem("Открыть LexDesk…", delegate { OpenSettings(); }) { DefaultItem = true };
        toggleWallItem = new MenuItem("Отключить обои", delegate { SetWallpaperDisabled(!AppSettings.WallpaperDisabled); });
        gamingItem = new MenuItem("Игровой режим (клики на столе)", delegate { SetGamingMode(!AppSettings.GamingMode); });
        randomItem = new MenuItem("Случайный режим", delegate { SetRandomMode(!AppSettings.RandomMode); });
        reloadItem = new MenuItem("Перезагрузить сцену", delegate { foreach (var f in forms) f.Reload(); });
        autoStartItem = new MenuItem("Запускать с Windows", delegate { SetAutoStart(!IsAutoStart()); });
        exitItem = new MenuItem("Выход (вернуть обычные обои)", delegate { ExitApp(); });

        tray = new NotifyIcon();
        string icoPath = Path.Combine(AppPaths.ExeDir, "LexDesk.ico");
        if (File.Exists(icoPath)) trayOwnedIcon = new Icon(icoPath);
        tray.Icon = trayOwnedIcon ?? SystemIcons.Application;
        tray.Text = "LexDesk — Живые адаптивные обои";
        tray.ContextMenu = new ContextMenu(new[] {
            settingsItem, toggleWallItem, gamingItem, randomItem, reloadItem, autoStartItem, new MenuItem("-"), exitItem
        });
        tray.MouseUp += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowMenu(); };
        tray.DoubleClick += delegate { OpenSettings(); };
        tray.Visible = true;
        WebViewHost.RequestExit = ExitApp;
        SyncTrayChecks();

        ScheduleNextRandom();
        if (!AppSettings.WallpaperDisabled) MountWallpapers();

        mainTimer = new System.Windows.Forms.Timer { Interval = 750 };
        mainTimer.Tick += delegate { TickMain(); };
        mainTimer.Start();

        pointerTimer = new System.Windows.Forms.Timer { Interval = 55 };
        pointerTimer.Tick += delegate { TickPointer(); };
        pointerTimer.Start();

        if (openSettingsOnStart) OpenSettings(noActivate);
    }

    void OnDisplaySettingsChanged(object sender, EventArgs e) { ScheduleRemount(); }

    void SyncTrayChecks()
    {
        toggleWallItem.Checked = AppSettings.WallpaperDisabled;
        toggleWallItem.Text = AppSettings.WallpaperDisabled ? "Включить живые обои" : "Отключить обои";
        gamingItem.Checked = AppSettings.GamingMode;
        randomItem.Checked = AppSettings.RandomMode;
        autoStartItem.Checked = IsAutoStart();
    }

    void ScheduleRemount() { remountDue = DateTime.Now.AddMilliseconds(800); }
    void SaveSoon() { saveDue = DateTime.Now.AddMilliseconds(400); }

    void ScheduleNextRandom()
    {
        if (!AppSettings.RandomMode) { nextRandomSwitch = DateTime.MaxValue; return; }
        int mins = Math.Max(1, AppSettings.RandomIntervalMin);
        nextRandomSwitch = DateTime.Now.AddMinutes(mins);
    }

    void EnsureWinEventHook()
    {
        if (winEventHook != IntPtr.Zero) return;
        IntPtr progman = Native.FindWindow("Progman", null);
        if (progman == IntPtr.Zero) return;
        IntPtr defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (defView == IntPtr.Zero) return;

        uint pid;
        Native.GetWindowThreadProcessId(progman, out pid);
        winEventProc = delegate(IntPtr hook, uint ev, IntPtr hwnd, int idObj, int idChild, uint thread, uint time)
        {
            if (idObj == 0 && !exiting && (DateTime.UtcNow - lastZFix).TotalMilliseconds > 120)
            {
                lastZFix = DateTime.UtcNow;
                EnsureAllZOrder();
            }
        };
        winEventHook = Native.SetWinEventHook(0x8000, 0x8004, IntPtr.Zero, winEventProc, pid, 0, 0);
    }

    void ReleaseWinEventHook()
    {
        if (winEventHook != IntPtr.Zero)
        {
            try { Native.UnhookWinEvent(winEventHook); } catch { }
            winEventHook = IntPtr.Zero;
        }
    }

    // Держит цепочку Z-order для ВСЕХ мониторов на Windows 11: SHELLDLL_DefView -> forms[0] -> forms[1] -> ... -> WorkerW (HWND_BOTTOM)
    void EnsureAllZOrder()
    {
        if (forms.Count == 0 || exiting) return;
        IntPtr progman = Native.FindWindow("Progman", null);
        if (progman == IntPtr.Zero) return;
        IntPtr defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (defView == IntPtr.Zero) return;

        IntPtr anchor = defView;
        for (int i = 0; i < forms.Count; i++)
        {
            var f = forms[i];
            if (f == null || f.IsDisposed || !f.IsHandleCreated || !f.IsRaisedProgman) continue;
            if (Native.GetWindow(anchor, 2 /* GW_HWNDNEXT */) != f.Handle)
            {
                Native.SetWindowPos(f.Handle, anchor, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
            }
            anchor = f.Handle;
        }

        // Сначала собираем все WorkerW без мутации во время FindWindowEx, затем опускаем в самый низ
        var workers = new List<IntPtr>();
        for (IntPtr w = Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null); w != IntPtr.Zero;
             w = Native.FindWindowEx(progman, w, "WorkerW", null))
        {
            workers.Add(w);
        }
        for (int i = 0; i < workers.Count; i++)
        {
            IntPtr w = workers[i];
            if (Native.GetWindow(w, 2) != IntPtr.Zero)
                Native.SetWindowPos(w, new IntPtr(1) /* HWND_BOTTOM */, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
        }
    }

    void MountWallpapers()
    {
        UnmountWallpapers();
        if (AppSettings.WallpaperDisabled) return;

        string url = ThemesManager.ResolvePageUrl(appDir, AppSettings.Theme);
        if (url == null)
        {
            AppSettings.Theme = "beach";
            url = ThemesManager.ResolvePageUrl(appDir, "beach");
        }
        if (url == null) return;

        Screen[] screens = AppSettings.MultiMonitor ? Screen.AllScreens : new[] { Screen.PrimaryScreen };
        Rectangle world = ComputeWorldBounds(screens);
        long epoch = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

        foreach (Screen scr in screens)
        {
            Rectangle b = scr.Bounds;
            bool primary = scr.Primary;
            var f = new WallpaperMonitorForm(appDir, url, b, primary);
            f.InitialSettingsJson = delegate { return Json.Stringify(Json.Obj("t", "settings", "v", AppSettings.For(AppSettings.Theme))); };
            f.DisplayLayoutJson = delegate
            {
                return Json.Stringify(Json.Obj(
                    "t", "displayLayout",
                    "multi", screens.Length > 1 && AppSettings.CrossScreen,
                    "x", b.X - world.X, "y", b.Y - world.Y,
                    "w", b.Width, "h", b.Height,
                    "worldW", world.Width, "worldH", world.Height,
                    "epochMs", epoch
                ));
            };
            if (primary)
            {
                f.RecordProgress += delegate(string p) { PostToSettings("{\"t\":\"recProgress\",\"p\":" + p + "}"); };
            }
            f.NeedsRemount += ScheduleRemount;
            forms.Add(f);
            f.Show();
        }
        EnsureAllZOrder();
        EnsureWinEventHook();
        Log.Write("Mounted wallpapers on " + forms.Count + " monitor(s) for theme " + AppSettings.Theme);
    }

    void UnmountWallpapers()
    {
        ReleaseWinEventHook();
        foreach (var f in forms)
        {
            f.Shutdown();
            deadForms.Add(f);
        }
        forms.Clear();
    }

    static Rectangle ComputeWorldBounds(Screen[] screens)
    {
        int x0 = int.MaxValue, y0 = int.MaxValue, x1 = int.MinValue, y1 = int.MinValue;
        foreach (Screen s in screens)
        {
            if (s.Bounds.Left < x0) x0 = s.Bounds.Left;
            if (s.Bounds.Top < y0) y0 = s.Bounds.Top;
            if (s.Bounds.Right > x1) x1 = s.Bounds.Right;
            if (s.Bounds.Bottom > y1) y1 = s.Bounds.Bottom;
        }
        return new Rectangle(x0, y0, Math.Max(1, x1 - x0), Math.Max(1, y1 - y0));
    }

    void TickMain()
    {
        while (deadForms.Count > 0)
        {
            var d = deadForms[0];
            deadForms.RemoveAt(0);
            try { d.Dispose(); } catch { }
        }
        if (exitEvent.WaitOne(0)) { ExitApp(); return; }
        if (menuEvent.WaitOne(0)) ShowMenu();
        if (settingsEvent.WaitOne(0)) OpenSettings();
        if (DateTime.Now >= saveDue) { saveDue = DateTime.MaxValue; AppSettings.Save(); }
        if (DateTime.Now >= remountDue && !exiting)
        {
            remountDue = DateTime.MaxValue;
            MountWallpapers();
        }
        if (AppSettings.RandomMode && !AppSettings.WallpaperDisabled && DateTime.Now >= nextRandomSwitch)
        {
            PickRandomTheme();
            ScheduleNextRandom();
        }

        if ((++zCheckTick & 3) == 0) EnsureAllZOrder();

        var own = new HashSet<IntPtr>();
        foreach (var f in forms) if (!f.IsDisposed && f.IsHandleCreated) own.Add(f.Handle);
        if (settingsWin != null && !settingsWin.IsDisposed && settingsWin.IsHandleCreated) own.Add(settingsWin.Handle);

        bool vis;
        var allRects = scanner.ReadAllIcons(out vis, AppSettings.AvoidWidgets, own);
        if (allRects != null)
        {
            cachedIcons = allRects;
            string priJson = DesktopScanner.BuildMonitorIconsJson(allRects, vis, Screen.PrimaryScreen.Bounds);
            if (priJson != lastPrimaryIcons)
            {
                lastPrimaryIcons = priJson;
                PostToSettings(priJson);
            }
            foreach (var f in forms)
            {
                string mJson = f.IsPrimary ? priJson : DesktopScanner.BuildMonitorIconsJson(allRects, vis, f.MonitorBounds);
                f.PushIcons(mJson);
            }
        }

        PollPauseForMonitors(own);
    }

    void PollPauseForMonitors(HashSet<IntPtr> own)
    {
        if (forms.Count == 0) return;

        bool lowPowerPauseAll = false;
        if (AppSettings.LowPowerMode)
        {
            IntPtr fg = Native.GetForegroundWindow();
            IntPtr settingsHwnd = (settingsWin != null && !settingsWin.IsDisposed && settingsWin.IsHandleCreated) ? settingsWin.Handle : IntPtr.Zero;
            if (fg != IntPtr.Zero && fg != settingsHwnd && (own == null || !own.Contains(fg)) && Native.IsWindowVisible(fg))
            {
                var sb = new StringBuilder(64);
                Native.GetClassName(fg, sb, 64);
                string cls = sb.ToString();
                if (cls != "Progman" && cls != "WorkerW" && cls != "Shell_TrayWnd" && cls != "Shell_SecondaryTrayWnd")
                    lowPowerPauseAll = true;
            }
        }

        if (lowPowerPauseAll)
        {
            for (int i = 0; i < forms.Count; i++) forms[i].SetPaused(true);
            return;
        }
        var mBounds = new List<Rectangle>(forms.Count);
        for (int i = 0; i < forms.Count; i++) mBounds.Add(forms[i].MonitorBounds);
        bool[] occluded = DesktopScanner.ComputeMonitorOcclusion(mBounds, own, AppSettings.PauseOnMaximized);

        for (int i = 0; i < forms.Count; i++)
            forms[i].SetPaused(occluded[i]);
    }

    void TickPointer()
    {
        if (forms.Count == 0 || AppSettings.WallpaperDisabled) return;
        bool wantInteractive = AppSettings.GamingMode || AppSettings.Theme.StartsWith("custom-", StringComparison.OrdinalIgnoreCase);
        if (!wantInteractive) return;

        Native.POINT pt;
        if (!Native.GetCursorPos(out pt)) return;
        bool leftDown = (Native.GetAsyncKeyState(0x01) & 0x8000) != 0;
        if (pt.X == lastRawPt.X && pt.Y == lastRawPt.Y && leftDown == wasLeftDown) return;
        lastRawPt = pt;

        bool onDesktop = DesktopScanner.IsDesktopUnderPoint(pt);

        if (onDesktop)
        {
            if (!wasOnDesktop || pt.X != lastPtr.X || pt.Y != lastPtr.Y)
            {
                lastPtr = pt;
                foreach (var f in forms)
                {
                    bool inside = f.MonitorBounds.Contains(pt.X, pt.Y);
                    if (inside)
                        f.Post("{\"t\":\"pointer\",\"x\":" + (pt.X - f.MonitorBounds.X) + ",\"y\":" + (pt.Y - f.MonitorBounds.Y) + ",\"down\":" + (leftDown ? "true" : "false") + ",\"inside\":true}");
                    else
                        f.Post("{\"t\":\"pointer\",\"x\":-999,\"y\":-999,\"down\":false,\"inside\":false}");
                }
            }
        }
        else if (wasOnDesktop)
        {
            foreach (var f in forms)
                f.Post("{\"t\":\"pointer\",\"x\":-999,\"y\":-999,\"down\":false,\"inside\":false}");
        }
        wasOnDesktop = onDesktop;

        if (leftDown && !wasLeftDown)
        {
            downPt = pt;
            downOnDesktop = onDesktop;
        }
        else if (!leftDown && wasLeftDown)
        {
            if (downOnDesktop && onDesktop)
            {
                int dx = Math.Abs(pt.X - downPt.X), dy = Math.Abs(pt.Y - downPt.Y);
                if (dx <= 8 && dy <= 8 && !DesktopScanner.HitsAnyIcon(cachedIcons, pt.X, pt.Y))
                {
                    foreach (var f in forms)
                    {
                        if (f.MonitorBounds.Contains(pt.X, pt.Y))
                            f.Post("{\"t\":\"pointerClick\",\"x\":" + (pt.X - f.MonitorBounds.X) + ",\"y\":" + (pt.Y - f.MonitorBounds.Y) + ",\"button\":0}");
                    }
                }
            }
            downOnDesktop = false;
        }
        wasLeftDown = leftDown;
    }

    void PickRandomTheme()
    {
        var readyIds = new List<string>();
        foreach (var th in ThemesManager.LoadBuiltIn(appDir))
            if ((th["status"] as string) == "ready") readyIds.Add((string)th["id"]);
        foreach (var th in ThemesManager.LoadCustom())
            readyIds.Add((string)th["id"]);

        var pool = new List<string>();
        foreach (string id in readyIds)
            if (AppSettings.RandomSelected.Count == 0 || AppSettings.RandomSelected.Contains(id))
                pool.Add(id);
        if (pool.Count == 0) pool = readyIds;
        if (pool.Count <= 1) return;

        pool.Remove(AppSettings.Theme);
        var rnd = new Random();
        SwitchTheme(pool[rnd.Next(pool.Count)], true);
    }

    void SwitchTheme(string id, bool notifyUi)
    {
        string url = ThemesManager.ResolvePageUrl(appDir, id);
        if (url == null) return;
        AppSettings.Theme = id;
        if (AppSettings.WallpaperDisabled)
        {
            AppSettings.WallpaperDisabled = false;
            SyncTrayChecks();
            MountWallpapers();
        }
        else
        {
            if (forms.Count == 0) MountWallpapers();
            else foreach (var f in forms) f.LoadPage(url);
        }
        SaveSoon();
        if (notifyUi)
            PostToSettings(Json.Stringify(Json.Obj("t", "themeChanged", "id", id, "params", AppSettings.Params, "state", AppSettings.ExportState())));
    }

    void SetWallpaperDisabled(bool disabled)
    {
        AppSettings.WallpaperDisabled = disabled;
        SyncTrayChecks();
        if (disabled) UnmountWallpapers(); else MountWallpapers();
        SaveSoon();
        PostToSettings(Json.Stringify(Json.Obj("t", "hostState", "state", AppSettings.ExportState())));
    }

    void SetGamingMode(bool on)
    {
        AppSettings.GamingMode = on;
        SyncTrayChecks();
        SaveSoon();
        PostToSettings(Json.Stringify(Json.Obj("t", "hostState", "state", AppSettings.ExportState())));
    }

    void SetRandomMode(bool on)
    {
        AppSettings.RandomMode = on;
        SyncTrayChecks();
        ScheduleNextRandom();
        SaveSoon();
        PostToSettings(Json.Stringify(Json.Obj("t", "hostState", "state", AppSettings.ExportState())));
    }

    public void OpenSettings(bool noActivate = false)
    {
        if (exiting) return;
        if (settingsWin == null || settingsWin.IsDisposed)
        {
            settingsWin = new SettingsWindow(appDir, this) { NoActivateOnFirstShow = noActivate };
            settingsWin.FormClosed += delegate { settingsWin = null; };
            settingsWin.Disposed += delegate { CompactMemory(); };
        }
        if (settingsWin.WindowState == FormWindowState.Minimized) settingsWin.WindowState = FormWindowState.Normal;
        if (noActivate)
        {
            settingsWin.Show();
            Native.ShowWindow(settingsWin.Handle, 4 /* SW_SHOWNOACTIVATE */);
            settingsWin.NoActivateOnFirstShow = false;
        }
        else
        {
            settingsWin.Show();
            Native.ShowWindow(settingsWin.Handle, Native.SW_RESTORE);
            settingsWin.Activate();
        }
    }

    void PostToSettings(string json)
    {
        if (settingsWin != null && !settingsWin.IsDisposed) settingsWin.Post(json);
    }

    WallpaperMonitorForm PrimaryForm()
    {
        foreach (var f in forms) if (f.IsPrimary) return f;
        return forms.Count > 0 ? forms[0] : null;
    }
}
