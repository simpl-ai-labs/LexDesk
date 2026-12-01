using System;
using System.IO;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    public const string ExitEventName = "LexDeskHost_Exit";
    public const string MenuEventName = "LexDeskHost_Menu";
    public const string SettingsEventName = "LexDeskHost_Settings";

    static void Signal(string name)
    {
        Native.AllowSetForegroundWindow(-1);
        EventWaitHandle ev;
        if (EventWaitHandle.TryOpenExisting(name, out ev))
        {
            using (ev) ev.Set();
        }
    }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--exit") { Signal(ExitEventName); return; }
        if (args.Length > 0 && args[0] == "--menu") { Signal(MenuEventName); return; }
        if (args.Length > 0 && args[0] == "--settings") { Signal(SettingsEventName); return; }

        bool fromAutostart = Array.IndexOf(args, "--autostart") >= 0;
        bool wallpaperOff = Array.IndexOf(args, "--preview-only") >= 0;
        bool noActivate = Array.IndexOf(args, "--no-activate") >= 0;

        bool created;
        var mutex = new Mutex(true, "LexDeskHost_Singleton", out created);
        if (!created)
        {
            if (!fromAutostart) Signal(SettingsEventName);
            return;
        }

        // Гарантируем, что хост и дочерние процессы WebView2 используют TEMP внутри папки данных программы
        Environment.SetEnvironmentVariable("TEMP", AppPaths.TempDir);
        Environment.SetEnvironmentVariable("TMP", AppPaths.TempDir);

        if (!Native.SetProcessDpiAwarenessContext(new IntPtr(-4))) Native.SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += delegate(object s, ThreadExceptionEventArgs e) { Log.Write("UI exception: " + e.Exception); };
        AppDomain.CurrentDomain.UnhandledException += delegate(object s, UnhandledExceptionEventArgs e) { Log.Write("Unhandled: " + e.ExceptionObject); };

        if (wallpaperOff)
        {
            AppSettings.Load();
            AppSettings.WallpaperDisabled = true;
            AppSettings.Save();
        }

        string appDir = AppPaths.AppDir;
        if (!Directory.Exists(appDir))
        {
            MessageBox.Show("Не найдена папка интерфейса: " + appDir, "LexDesk");
            return;
        }

        Application.Run(new HostContext(appDir, !fromAutostart, noActivate));
        GC.KeepAlive(mutex);
    }
}
