using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

class SettingsWindow : Form
{
    readonly WebView2 web;
    readonly HostContext host;
    readonly string appDir;
    Icon ownedIcon;
    public bool NoActivateOnFirstShow;
    protected override bool ShowWithoutActivation { get { return NoActivateOnFirstShow; } }

    public SettingsWindow(string appDir, HostContext host)
    {
        this.appDir = appDir;
        this.host = host;
        Text = "LexDesk";
        AccessibleName = "LexDesk";
        ShowIcon = true;
        string icoPath = Path.Combine(AppPaths.ExeDir, "LexDesk.ico");
        if (File.Exists(icoPath))
        {
            ownedIcon = new Icon(icoPath);
            Icon = ownedIcon;
        }

        StartPosition = FormStartPosition.CenterScreen;
        float s = Native.GetDpiForSystem() / 96f;
        ClientSize = new Size((int)(1220 * s), (int)(820 * s));
        MinimumSize = new Size((int)(960 * s), (int)(680 * s));
        BackColor = IsDarkTheme() ? Color.FromArgb(23, 23, 23) : Color.White;

        web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
    }

    static bool IsDarkTheme()
    {
        if (AppSettings.UiTheme == "dark") return true;
        if (AppSettings.UiTheme == "light") return false;
        try
        {
            object v = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
            return v != null && Convert.ToInt32(v) == 0;
        }
        catch { return false; }
    }

    public void ApplyTitleBarTheme()
    {
        if (!IsHandleCreated) return;
        bool dark = IsDarkTheme();
        int darkVal = dark ? 1 : 0;
        int color = dark ? 0x00171717 : 0x00FFFFFF;
        Native.DwmSetWindowAttribute(Handle, 20, ref darkVal, 4);
        Native.DwmSetWindowAttribute(Handle, 35, ref color, 4);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyTitleBarTheme();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x001A) ApplyTitleBarTheme();
        base.WndProc(ref m);
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            var env = await WebViewHost.GetEnvironmentAsync();
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = web.CoreWebView2;
            try { core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low; } catch { }
            core.SetVirtualHostNameToFolderMapping("app.local", appDir, CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping("custom.local", AppPaths.CustomThemesDir, CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping("share.local", AppPaths.ShareOutputDir, CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            // Инжектирует мост строго внутри iframe предпросмотра (не затрагивая верхний документ settings.html!)
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if (window !== window.top) {\n" + WallpaperMonitorForm.BridgeScript + "\n}");
            if (IsDisposed) return;
            core.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs a)
            {
                try { host.OnSettingsMessage(a.TryGetWebMessageAsString(), this); }
                catch (Exception ex) { Log.Write("Settings message error: " + ex.Message); }
            };
            core.Navigate("https://app.local/settings.html?v=" + Uri.EscapeDataString(Application.ProductVersion));
        }
        catch (Exception ex)
        {
            if (IsDisposed) return;
            Log.Write("SettingsWindow startup failed: " + ex);
            WebViewHost.HandleInitFailure(ex, this);
            Close();
        }
    }

    public void Post(string json)
    {
        try
        {
            if (!IsDisposed && web.CoreWebView2 != null)
                web.CoreWebView2.PostWebMessageAsString(json);
        }
        catch { }
    }

    public string PickMediaFile()
    {
        using (var dlg = new OpenFileDialog())
        {
            dlg.Title = "Выберите фото или видео для вашей темы";
            dlg.Filter = "Изображения и видео (*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.mp4;*.webm)|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.mp4;*.webm";
            string pics = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
            if (!string.IsNullOrEmpty(pics) && Directory.Exists(pics)) dlg.InitialDirectory = pics;
            return dlg.ShowDialog(this) == DialogResult.OK ? dlg.FileName : null;
        }
    }

    public string PickLocalThemePackage(bool pickFolder)
    {
        if (pickFolder)
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Выберите папку с локальной темой (содержащую index.html и опциональный deskland.json)";
                if (Directory.Exists(AppPaths.ProjectRoot)) dlg.SelectedPath = AppPaths.ProjectRoot;
                return dlg.ShowDialog(this) == DialogResult.OK ? dlg.SelectedPath : null;
            }
        }
        using (var dlg = new OpenFileDialog())
        {
            dlg.Title = "Импорт локальной темы (.zip или .html)";
            dlg.Filter = "Пакеты тем (*.zip;*.html;*.htm)|*.zip;*.html;*.htm";
            if (Directory.Exists(AppPaths.ProjectRoot)) dlg.InitialDirectory = AppPaths.ProjectRoot;
            return dlg.ShowDialog(this) == DialogResult.OK ? dlg.FileName : null;
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            try { if (web != null) web.Dispose(); } catch { }
            if (ownedIcon != null)
            {
                try { ownedIcon.Dispose(); } catch { }
                ownedIcon = null;
            }
        }
        base.Dispose(disposing);
    }
}
