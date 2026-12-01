using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

static class AppPaths
{
    public static readonly string ExeDir = AppDomain.CurrentDomain.BaseDirectory;
    public static readonly string ProjectRoot = ResolveProjectRoot();
    public static readonly string AppDir = Path.Combine(ProjectRoot, "app");
    public static readonly string DataDir = ResolveDataDir();
    public static readonly string TempDir = EnsureSubDir("tmp");
    public static readonly string WebView2DataDir = Path.Combine(DataDir, "WebView2");
    public static readonly string CustomThemesDir = EnsureSubDir("custom-themes");
    public static readonly string ShareOutputDir = ResolveShareDir();

    static string ResolveProjectRoot()
    {
        string exeDir = Path.GetFullPath(ExeDir);
        if (Directory.Exists(Path.Combine(exeDir, "app")))
            return exeDir;
        string devRoot = Path.GetFullPath(Path.Combine(exeDir, @"..\.."));
        if (Directory.Exists(Path.Combine(devRoot, "app")))
            return devRoot;
        return exeDir;
    }

    static bool TryEnsureWritableDir(string path)
    {
        try
        {
            Directory.CreateDirectory(path);
            string probe = Path.Combine(path, ".write_test_" + Guid.NewGuid().ToString("N"));
            File.WriteAllText(probe, "");
            File.Delete(probe);
            return true;
        }
        catch { return false; }
    }

    static string ResolveDataDir()
    {
        string env = Environment.GetEnvironmentVariable("LEXDESK_DATA_DIR");
        string candidate = !string.IsNullOrEmpty(env) ? Path.GetFullPath(env) : Path.Combine(ProjectRoot, "data");
        if (TryEnsureWritableDir(candidate)) return candidate;
        string fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LexDesk");
        TryEnsureWritableDir(fallback);
        return fallback;
    }

    static string EnsureSubDir(string name)
    {
        string p = Path.Combine(DataDir, name);
        try { Directory.CreateDirectory(p); } catch { }
        return p;
    }

    static string ResolveShareDir()
    {
        string env = Environment.GetEnvironmentVariable("LEXDESK_SHARE_DIR");
        string dir = !string.IsNullOrEmpty(env)
            ? Path.GetFullPath(env)
            : Path.Combine(ProjectRoot, "exports");
        if (TryEnsureWritableDir(dir)) return dir;
        string fallback = Path.Combine(DataDir, "exports");
        TryEnsureWritableDir(fallback);
        return fallback;
    }
}

static class Log
{
    public static readonly string FilePath = Path.Combine(AppPaths.DataDir, "host.log");
    static readonly object Sync = new object();

    public static void Write(string msg)
    {
        try
        {
            lock (Sync)
            {
                File.AppendAllText(FilePath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + msg + "\r\n", Encoding.UTF8);
            }
        }
        catch { }
    }
}

static class Json
{
    static readonly JavaScriptSerializer S = CreateSerializer();
    static JavaScriptSerializer CreateSerializer()
    {
        var s = new JavaScriptSerializer();
        s.MaxJsonLength = 64 * 1024 * 1024;
        return s;
    }
    public static object Parse(string s) { return S.DeserializeObject(s); }
    public static string Stringify(object o) { return S.Serialize(o); }
    public static Dictionary<string, object> Obj(params object[] kv)
    {
        var d = new Dictionary<string, object>();
        for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
        return d;
    }
}

static class AppSettings
{
    static readonly string FilePath = Path.Combine(AppPaths.DataDir, "settings.json");

    public static string Theme = "beach";
    public static bool WallpaperDisabled = false;
    public static bool GamingMode = true;
    public static bool RandomMode = false;
    public static int RandomIntervalMin = 60;
    public static List<string> RandomSelected = new List<string>();
    public static bool MultiMonitor = true;
    public static bool CrossScreen = true;
    public static int SecondaryScale = 100;
    public static bool LowPowerMode = false;
    public static bool PauseOnMaximized = true;
    public static bool AvoidWidgets = true;
    public static string UiTheme = "auto";
    public static string Lang = "ru";
    public static Dictionary<string, Dictionary<string, object>> Params = new Dictionary<string, Dictionary<string, object>>();

    public static void Load()
    {
        try
        {
            if (!File.Exists(FilePath)) return;
            var root = Json.Parse(File.ReadAllText(FilePath, Encoding.UTF8)) as Dictionary<string, object>;
            if (root == null) return;
            Theme = GetStr(root, "theme", Theme);
            WallpaperDisabled = GetBool(root, "wallpaperDisabled", WallpaperDisabled);
            GamingMode = GetBool(root, "gamingMode", GamingMode);
            RandomMode = GetBool(root, "randomMode", RandomMode);
            RandomIntervalMin = GetInt(root, "randomIntervalMin", RandomIntervalMin);
            MultiMonitor = GetBool(root, "multiMonitor", MultiMonitor);
            CrossScreen = GetBool(root, "crossScreen", CrossScreen);
            SecondaryScale = GetInt(root, "secondaryScale", SecondaryScale);
            LowPowerMode = GetBool(root, "lowPowerMode", LowPowerMode);
            PauseOnMaximized = GetBool(root, "pauseOnMaximized", PauseOnMaximized);
            AvoidWidgets = GetBool(root, "avoidWidgets", AvoidWidgets);
            UiTheme = GetStr(root, "uiTheme", UiTheme);
            Lang = GetStr(root, "lang", Lang);

            object rs;
            if (root.TryGetValue("randomSelected", out rs) && rs is System.Collections.IEnumerable)
            {
                RandomSelected.Clear();
                foreach (object item in (System.Collections.IEnumerable)rs)
                    if (item is string) RandomSelected.Add((string)item);
            }

            object pv;
            if (root.TryGetValue("params", out pv) && pv is Dictionary<string, object>)
            {
                foreach (var kv in (Dictionary<string, object>)pv)
                {
                    var d = kv.Value as Dictionary<string, object>;
                    if (d != null) Params[kv.Key] = d;
                }
            }
        }
        catch (Exception ex) { Log.Write("Settings load failed: " + ex.Message); }
    }

    public static void Save()
    {
        try
        {
            var data = Json.Obj(
                "version", 2,
                "theme", Theme,
                "wallpaperDisabled", WallpaperDisabled,
                "gamingMode", GamingMode,
                "randomMode", RandomMode,
                "randomIntervalMin", RandomIntervalMin,
                "randomSelected", RandomSelected,
                "multiMonitor", MultiMonitor,
                "crossScreen", CrossScreen,
                "secondaryScale", SecondaryScale,
                "lowPowerMode", LowPowerMode,
                "pauseOnMaximized", PauseOnMaximized,
                "avoidWidgets", AvoidWidgets,
                "uiTheme", UiTheme,
                "lang", Lang,
                "params", Params
            );
            File.WriteAllText(FilePath, Json.Stringify(data), new UTF8Encoding(false));
        }
        catch (Exception ex) { Log.Write("Settings save failed: " + ex.Message); }
    }

    public static Dictionary<string, object> For(string themeId)
    {
        Dictionary<string, object> d;
        if (!Params.TryGetValue(themeId, out d)) Params[themeId] = d = new Dictionary<string, object>();
        return d;
    }

    public static Dictionary<string, object> ExportState()
    {
        return Json.Obj(
            "wallpaperDisabled", WallpaperDisabled,
            "gamingMode", GamingMode,
            "randomMode", RandomMode,
            "randomIntervalMin", RandomIntervalMin,
            "randomSelected", RandomSelected,
            "multiMonitor", MultiMonitor,
            "crossScreen", CrossScreen,
            "secondaryScale", SecondaryScale,
            "lowPowerMode", LowPowerMode,
            "pauseOnMaximized", PauseOnMaximized,
            "avoidWidgets", AvoidWidgets,
            "uiTheme", UiTheme,
            "lang", Lang
        );
    }

    static string GetStr(Dictionary<string, object> d, string k, string def)
    {
        object v; return d.TryGetValue(k, out v) && v is string ? (string)v : def;
    }
    static bool GetBool(Dictionary<string, object> d, string k, bool def)
    {
        object v; return d.TryGetValue(k, out v) && v is bool ? (bool)v : def;
    }
    static int GetInt(Dictionary<string, object> d, string k, int def)
    {
        object v;
        if (!d.TryGetValue(k, out v) || v == null) return def;
        try { return Convert.ToInt32(v); } catch { return def; }
    }
}

static class WebViewHost
{
    static Task<CoreWebView2Environment> sharedEnvTask;
    static readonly object Sync = new object();
    static bool runtimePromptShown = false;
    public static Action RequestExit;

    public static Task<CoreWebView2Environment> GetEnvironmentAsync()
    {
        lock (Sync)
        {
            if (sharedEnvTask == null || sharedEnvTask.IsFaulted || sharedEnvTask.IsCanceled)
            {
                var opts = new CoreWebView2EnvironmentOptions
                {
                    AdditionalBrowserArguments = "--process-per-site --renderer-process-limit=2 --gpu-rasterization-msaa-sample-count=0"
                };
                sharedEnvTask = CoreWebView2Environment.CreateAsync(null, AppPaths.WebView2DataDir, opts);
            }
            return sharedEnvTask;
        }
    }

    public static void HandleInitFailure(Exception ex, IWin32Window owner = null)
    {
        lock (Sync)
        {
            if (runtimePromptShown) return;
            runtimePromptShown = true;
        }
        bool missingRuntime = ex is WebView2RuntimeNotFoundException
            || (!(ex is DllNotFoundException) && ex.Message != null && ex.Message.IndexOf("WebView2 Runtime", StringComparison.OrdinalIgnoreCase) >= 0);
        if (missingRuntime)
        {
            var res = MessageBox.Show(
                owner,
                "Для работы живых обоев требуется компонент Microsoft Edge WebView2 Runtime.\n\n" +
                "Он обычно уже встроен в Windows 10/11, но на этой системе не найден. Открыть официальную страницу загрузки Microsoft?",
                "LexDesk — Требуется WebView2 Runtime",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning);
            if (res == DialogResult.Yes)
            {
                try { Process.Start("https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section"); } catch { }
            }
            try { if (RequestExit != null) RequestExit(); else Application.Exit(); } catch { }
            return;
        }
        MessageBox.Show(owner, "Не удалось запустить движок обоев: " + ex.Message, "LexDesk", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
