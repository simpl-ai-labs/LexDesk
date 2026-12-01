using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;

partial class HostContext
{
    public void OnSettingsMessage(string raw, SettingsWindow sender)
    {
        var m = Json.Parse(raw) as Dictionary<string, object>;
        if (m == null) return;
        string t = m.ContainsKey("t") ? m["t"] as string : "";
        switch (t)
        {
            case "hello":
                SendInitPayload();
                break;
            case "theme":
                SwitchTheme(m["id"] as string, false);
                PostToSettings(Json.Stringify(Json.Obj("t", "hostState", "state", AppSettings.ExportState())));
                break;
            case "set":
            {
                string th = m["theme"] as string, key = m["key"] as string;
                if (th == null || key == null) return;
                AppSettings.For(th)[key] = m["value"];
                if (th == AppSettings.Theme)
                {
                    string patch = Json.Stringify(Json.Obj("t", "settings", "v", Json.Obj(key, m["value"])));
                    foreach (var f in forms) f.Post(patch);
                }
                SaveSoon();
                break;
            }
            case "reset":
            {
                string th = m["theme"] as string;
                if (th == null) return;
                AppSettings.Params.Remove(th);
                if (th == AppSettings.Theme) foreach (var f in forms) f.Post("{\"t\":\"reset\"}");
                SaveSoon();
                break;
            }
            case "updateHostState":
                ApplyHostPatch(m);
                break;
            case "autostart":
                SetAutoStart(m.ContainsKey("v") && m["v"] is bool && (bool)m["v"]);
                PostToSettings(Json.Stringify(Json.Obj("t", "autostart", "v", IsAutoStart())));
                break;
            case "clearPickedMedia":
                lastApprovedMediaPath = null;
                break;
            case "pickMedia":
            {
                string picked = sender.PickMediaFile();
                if (!string.IsNullOrEmpty(picked) && File.Exists(picked))
                {
                    lastApprovedMediaPath = picked;
                    sender.Post(Json.Stringify(Json.Obj("t", "pickedMedia", "ok", true, "name", Path.GetFileName(picked))));
                }
                break;
            }
            case "createBuilderTheme":
            {
                try
                {
                    var card = ThemesManager.CreateBuilderTheme(m, lastApprovedMediaPath);
                    lastApprovedMediaPath = null;
                    SendCustomList();
                    if (card != null) SwitchTheme((string)card["id"], true);
                }
                catch (Exception ex) { sender.Post(Json.Stringify(Json.Obj("t", "toast", "error", true, "msg", ex.Message))); }
                break;
            }
            case "importLocalTheme":
            {
                bool folder = m.ContainsKey("folder") && m["folder"] is bool && (bool)m["folder"];
                string src = sender.PickLocalThemePackage(folder);
                if (string.IsNullOrEmpty(src)) break;
                try
                {
                    var card = ThemesManager.ImportLocalTheme(src);
                    SendCustomList();
                    if (card != null) SwitchTheme((string)card["id"], true);
                }
                catch (Exception ex) { sender.Post(Json.Stringify(Json.Obj("t", "toast", "error", true, "msg", ex.Message))); }
                break;
            }
            case "reloadCustomTheme":
            {
                string id = m["id"] as string;
                try
                {
                    var updated = ThemesManager.ReloadCustomTheme(id);
                    if (updated != null)
                    {
                        SendCustomList();
                        if (id == AppSettings.Theme) foreach (var f in forms) f.Reload();
                        sender.Post(Json.Stringify(Json.Obj("t", "toast", "msg", "Файлы темы обновлены")));
                    }
                    else
                    {
                        sender.Post(Json.Stringify(Json.Obj("t", "toast", "msg", "Исходная папка или архив темы не найдены")));
                    }
                }
                catch (Exception ex) { sender.Post(Json.Stringify(Json.Obj("t", "toast", "error", true, "msg", ex.Message))); }
                break;
            }
            case "deleteCustomTheme":
            {
                string id = m["id"] as string;
                try
                {
                    if (id == AppSettings.Theme) SwitchTheme("beach", true);
                    if (ThemesManager.DeleteCustomTheme(id)) SendCustomList();
                }
                catch (Exception ex) { sender.Post(Json.Stringify(Json.Obj("t", "toast", "error", true, "msg", "Не удалось удалить тему: " + ex.Message))); }
                break;
            }
            case "share":
            {
                var pf = PrimaryForm();
                if (pf == null) { PostShareResult(false, null, "Сначала включите обои"); break; }
                pf.RequestSnapshot(OnShareImage);
                break;
            }
            case "shareVideo":
            {
                var pf = PrimaryForm();
                if (pf == null) { PostShareResult(false, null, "Сначала включите обои"); break; }
                pf.RequestRecording(OnShareVideo);
                break;
            }
            case "openShare":
                if (lastSharePath != null && File.Exists(lastSharePath)) Process.Start(lastSharePath);
                break;
            case "revealShare":
                if (lastSharePath != null && File.Exists(lastSharePath)) Process.Start("explorer.exe", "/select,\"" + lastSharePath + "\"");
                break;
            case "openDataFolder":
                Process.Start("explorer.exe", "\"" + AppPaths.CustomThemesDir + "\"");
                break;
            case "openStorageRoot":
                Process.Start("explorer.exe", "\"" + AppPaths.DataDir + "\"");
                break;
        }
    }

    void ApplyHostPatch(Dictionary<string, object> m)
    {
        bool remount = false;
        if (m.ContainsKey("wallpaperDisabled") && m["wallpaperDisabled"] is bool)
        {
            SetWallpaperDisabled((bool)m["wallpaperDisabled"]);
            return;
        }
        if (m.ContainsKey("gamingMode") && m["gamingMode"] is bool) AppSettings.GamingMode = (bool)m["gamingMode"];
        if (m.ContainsKey("randomMode") && m["randomMode"] is bool) { AppSettings.RandomMode = (bool)m["randomMode"]; ScheduleNextRandom(); }
        if (m.ContainsKey("randomIntervalMin")) { AppSettings.RandomIntervalMin = Convert.ToInt32(m["randomIntervalMin"]); ScheduleNextRandom(); }
        if (m.ContainsKey("randomSelected") && m["randomSelected"] is System.Collections.IEnumerable)
        {
            AppSettings.RandomSelected.Clear();
            foreach (object x in (System.Collections.IEnumerable)m["randomSelected"])
                if (x is string) AppSettings.RandomSelected.Add((string)x);
        }
        if (m.ContainsKey("multiMonitor") && m["multiMonitor"] is bool && AppSettings.MultiMonitor != (bool)m["multiMonitor"])
        {
            AppSettings.MultiMonitor = (bool)m["multiMonitor"]; remount = true;
        }
        if (m.ContainsKey("crossScreen") && m["crossScreen"] is bool && AppSettings.CrossScreen != (bool)m["crossScreen"])
        {
            AppSettings.CrossScreen = (bool)m["crossScreen"]; remount = true;
        }
        if (m.ContainsKey("secondaryScale"))
        {
            int sc = Convert.ToInt32(m["secondaryScale"]);
            if (sc != AppSettings.SecondaryScale) { AppSettings.SecondaryScale = sc; remount = true; }
        }
        if (m.ContainsKey("lowPowerMode") && m["lowPowerMode"] is bool)
        {
            AppSettings.LowPowerMode = (bool)m["lowPowerMode"];
            foreach (var f in forms) f.Post("{\"t\":\"lowPower\",\"v\":" + (AppSettings.LowPowerMode ? "true" : "false") + "}");
        }
        if (m.ContainsKey("pauseOnMaximized") && m["pauseOnMaximized"] is bool) AppSettings.PauseOnMaximized = (bool)m["pauseOnMaximized"];
        if (m.ContainsKey("avoidWidgets") && m["avoidWidgets"] is bool) AppSettings.AvoidWidgets = (bool)m["avoidWidgets"];
        if (m.ContainsKey("uiTheme") && m["uiTheme"] is string)
        {
            AppSettings.UiTheme = (string)m["uiTheme"];
            if (settingsWin != null && !settingsWin.IsDisposed) settingsWin.ApplyTitleBarTheme();
        }
        if (m.ContainsKey("lang") && m["lang"] is string) AppSettings.Lang = (string)m["lang"];

        SyncTrayChecks();
        SaveSoon();
        if (remount && !AppSettings.WallpaperDisabled) MountWallpapers();
        PostToSettings(Json.Stringify(Json.Obj("t", "hostState", "state", AppSettings.ExportState())));
    }

    void SendInitPayload()
    {
        Rectangle scr = Screen.PrimaryScreen.Bounds;
        PostToSettings(Json.Stringify(Json.Obj(
            "t", "init",
            "theme", AppSettings.Theme,
            "params", AppSettings.Params,
            "state", AppSettings.ExportState(),
            "customThemes", ThemesManager.LoadCustom(),
            "screen", Json.Obj("w", scr.Width, "h", scr.Height, "monitors", Screen.AllScreens.Length),
            "autostart", IsAutoStart(),
            "dataDir", AppPaths.DataDir,
            "shareDir", AppPaths.ShareOutputDir
        )));
        if (!string.IsNullOrEmpty(lastPrimaryIcons)) PostToSettings(lastPrimaryIcons);
    }

    void SendCustomList()
    {
        PostToSettings(Json.Stringify(Json.Obj("t", "customThemes", "list", ThemesManager.LoadCustom(), "params", AppSettings.Params)));
    }

    void OnShareImage(string thumb, string png, string err)
    {
        if (err != null || png == null) { PostShareResult(false, null, err ?? "Не удалось создать снимок"); return; }
        try
        {
            int comma = png.IndexOf(',');
            byte[] bytes = Convert.FromBase64String(comma >= 0 ? png.Substring(comma + 1) : png);
            string path = Path.Combine(AppPaths.ShareOutputDir, "LexDesk " + DateTime.Now.ToString("yyyy-MM-dd HHmmss") + ".png");
            File.WriteAllBytes(path, bytes);
            lastSharePath = path;
            try
            {
                using (var ms = new MemoryStream(bytes))
                using (var img = Image.FromStream(ms))
                {
                    var data = new DataObject();
                    data.SetImage(new Bitmap(img));
                    data.SetData("PNG", false, new MemoryStream(bytes));
                    Clipboard.SetDataObject(data, true);
                }
            }
            catch { }
            PostToSettings(Json.Stringify(Json.Obj("t", "shareResult", "ok", true, "thumb", thumb, "path", path)));
        }
        catch (Exception ex) { PostShareResult(false, null, ex.Message); }
        finally { CompactMemory(); }
    }

    void OnShareVideo(string mime, string poster, string video, string err)
    {
        if (err != null || video == null) { PostShareResult(false, null, err ?? "Не удалось записать видео"); return; }
        try
        {
            int comma = video.IndexOf(',');
            byte[] bytes = Convert.FromBase64String(comma >= 0 ? video.Substring(comma + 1) : video);
            string name = "LexDesk " + DateTime.Now.ToString("yyyy-MM-dd HHmmss") + (mime == "video/webm" ? ".webm" : ".mp4");
            string path = Path.Combine(AppPaths.ShareOutputDir, name);
            File.WriteAllBytes(path, bytes);
            lastSharePath = path;
            try
            {
                var files = new System.Collections.Specialized.StringCollection { path };
                Clipboard.SetFileDropList(files);
            }
            catch { }
            PostToSettings(Json.Stringify(Json.Obj(
                "t", "shareResult", "ok", true, "kind", "video", "thumb", poster, "path", path,
                "url", "https://share.local/" + Uri.EscapeDataString(name)
            )));
        }
        catch (Exception ex) { PostShareResult(false, null, ex.Message); }
        finally { CompactMemory(); }
    }

    internal static void CompactMemory()
    {
        try
        {
            System.Runtime.GCSettings.LargeObjectHeapCompactionMode = System.Runtime.GCLargeObjectHeapCompactionMode.CompactOnce;
            GC.Collect(2, GCCollectionMode.Forced, true, true);
        }
        catch { }
    }

    void PostShareResult(bool ok, string path, string msg)
    {
        PostToSettings(Json.Stringify(Json.Obj("t", "shareResult", "ok", ok, "path", path, "msg", msg)));
    }

    void ShowMenu()
    {
        if (exiting) return;
        SyncTrayChecks();
        if (ShowTrayMenu != null) ShowTrayMenu.Invoke(tray, null);
    }

    static bool IsAutoStart()
    {
        try
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey))
            {
                string v = k == null ? null : k.GetValue(RunName) as string;
                return v != null && v.IndexOf(Application.ExecutablePath, StringComparison.OrdinalIgnoreCase) >= 0;
            }
        }
        catch { return false; }
    }

    void SetAutoStart(bool on)
    {
        try
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (on) k.SetValue(RunName, "\"" + Application.ExecutablePath + "\" --autostart");
                else k.DeleteValue(RunName, false);
            }
        }
        catch (Exception ex) { Log.Write("SetAutoStart error: " + ex.Message); }
        SyncTrayChecks();
    }

    public void ExitApp()
    {
        if (exiting) return;
        exiting = true;
        SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
        mainTimer.Stop(); mainTimer.Dispose();
        pointerTimer.Stop(); pointerTimer.Dispose();
        if (saveDue != DateTime.MaxValue) AppSettings.Save();
        if (settingsWin != null && !settingsWin.IsDisposed) { try { settingsWin.Close(); settingsWin.Dispose(); } catch { } }
        UnmountWallpapers();
        while (deadForms.Count > 0)
        {
            var d = deadForms[0]; deadForms.RemoveAt(0);
            try { d.Dispose(); } catch { }
        }
        tray.Visible = false;
        tray.Dispose();
        if (trayOwnedIcon != null) { try { trayOwnedIcon.Dispose(); } catch { } }
        scanner.Dispose();
        exitEvent.Dispose();
        menuEvent.Dispose();
        settingsEvent.Dispose();
        Log.Write("LexDesk exited cleanly.");
        ExitThread();
    }
}
