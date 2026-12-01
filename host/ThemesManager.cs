using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

static class ThemesManager
{
    const long MaxSingleFileBytes = 100L * 1024 * 1024;
    const long MaxTotalExtractBytes = 150L * 1024 * 1024;

    static readonly HashSet<string> AllowedPackageExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        ".html", ".htm", ".js", ".mjs", ".css", ".json",
        ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico", ".avif",
        ".mp4", ".webm", ".woff", ".woff2", ".ttf", ".otf", ".glsl", ".vert", ".frag", ".txt"
    };

    static readonly HashSet<string> AllowedMediaExt = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".mp4", ".webm"
    };

    public static bool ValidateCustomId(string themeId, out string folder, out string destDir)
    {
        folder = null; destDir = null;
        if (string.IsNullOrEmpty(themeId) || !themeId.StartsWith("custom-", StringComparison.OrdinalIgnoreCase)) return false;
        string sub = themeId.Substring("custom-".Length);
        if (string.IsNullOrEmpty(sub) || sub.Contains("..") || sub.Contains("/") || sub.Contains("\\") || sub.Contains(":")) return false;
        string rootFull = Path.GetFullPath(AppPaths.CustomThemesDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string cand = Path.GetFullPath(Path.Combine(AppPaths.CustomThemesDir, sub));
        if (!cand.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase)) return false;
        folder = sub;
        destDir = cand;
        return true;
    }

    static string EscapeRelUrl(string rel)
    {
        string[] parts = (rel ?? "").Replace('\\', '/').Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
        for (int i = 0; i < parts.Length; i++) parts[i] = Uri.EscapeDataString(parts[i]);
        return string.Join("/", parts);
    }

    static bool IsSafeChildPath(string baseDir, string relPath, out string resolved)
    {
        resolved = null;
        if (string.IsNullOrEmpty(relPath) || Path.IsPathRooted(relPath) || relPath.Contains("..")) return false;
        string root = Path.GetFullPath(baseDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string full = Path.GetFullPath(Path.Combine(baseDir, relPath.Replace('/', Path.DirectorySeparatorChar)));
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return false;
        resolved = full;
        return true;
    }

    public static List<Dictionary<string, object>> LoadBuiltIn(string appDir)
    {
        var list = new List<Dictionary<string, object>>();
        try
        {
            string path = Path.Combine(appDir, "themes.json");
            var root = Json.Parse(File.ReadAllText(path, Encoding.UTF8)) as Dictionary<string, object>;
            if (root == null || !root.ContainsKey("themes")) return list;
            foreach (object o in (System.Collections.IEnumerable)root["themes"])
            {
                var th = o as Dictionary<string, object>;
                if (th != null) list.Add(th);
            }
        }
        catch (Exception ex) { Log.Write("LoadBuiltIn failed: " + ex.Message); }
        return list;
    }

    public static List<Dictionary<string, object>> LoadCustom()
    {
        var list = new List<Dictionary<string, object>>();
        try
        {
            if (!Directory.Exists(AppPaths.CustomThemesDir)) return list;
            foreach (string dir in Directory.GetDirectories(AppPaths.CustomThemesDir))
            {
                var item = ReadCustomFolder(dir);
                if (item != null) list.Add(item);
            }
        }
        catch (Exception ex) { Log.Write("LoadCustom failed: " + ex.Message); }
        return list;
    }

    static Dictionary<string, object> ReadJsonOrEmpty(string path)
    {
        if (!File.Exists(path)) return new Dictionary<string, object>();
        try { return (Json.Parse(File.ReadAllText(path, Encoding.UTF8)) as Dictionary<string, object>) ?? new Dictionary<string, object>(); }
        catch { return new Dictionary<string, object>(); }
    }

    static Dictionary<string, object> ReadCustomFolder(string dir)
    {
        try
        {
            string folderName = Path.GetFileName(dir);
            string id = "custom-" + folderName;
            var meta = ReadJsonOrEmpty(Path.Combine(dir, "deskland.json"));
            var sys = ReadJsonOrEmpty(Path.Combine(dir, ".lexdesk.json"));

            string kind = sys.ContainsKey("customKind") && sys["customKind"] is string
                ? (string)sys["customKind"]
                : (meta.ContainsKey("customKind") && meta["customKind"] is string ? (string)meta["customKind"] : "local");

            string entryCandidate = meta.ContainsKey("entry") && meta["entry"] is string
                ? (string)meta["entry"]
                : (sys.ContainsKey("entry") && sys["entry"] is string ? (string)sys["entry"] : "index.html");

            string resolvedEntry;
            if (!IsSafeChildPath(dir, entryCandidate, out resolvedEntry) || !File.Exists(resolvedEntry))
            {
                string[] htmls = Directory.GetFiles(dir, "*.html", SearchOption.TopDirectoryOnly);
                if (htmls.Length == 0) return null;
                entryCandidate = Path.GetFileName(htmls[0]);
            }

            string pageUrl = "https://custom.local/" + Uri.EscapeDataString(folderName) + "/" + EscapeRelUrl(entryCandidate);
            string title = meta.ContainsKey("title") && meta["title"] is string ? (string)meta["title"] : folderName;
            string desc = meta.ContainsKey("desc") && meta["desc"] is string ? (string)meta["desc"] : "Пользовательская тема";
            bool adaptive = !meta.ContainsKey("adaptive") || !(meta["adaptive"] is bool) || (bool)meta["adaptive"];
            string thumb = meta.ContainsKey("thumbCss") && meta["thumbCss"] is string
                ? (string)meta["thumbCss"]
                : "linear-gradient(135deg, #2b5876 0%, #4e4376 100%)";

            foreach (string tb in new[] { "thumb.webp", "thumb.png", "thumb.jpg", "media.png", "media.jpg", "media.jpeg", "media.webp" })
            {
                string tbPath = Path.Combine(dir, tb);
                if (File.Exists(tbPath))
                {
                    thumb = "url(https://custom.local/" + Uri.EscapeDataString(folderName) + "/" + Uri.EscapeDataString(tb) + "?t=" + File.GetLastWriteTimeUtc(tbPath).Ticks + ") center / cover no-repeat, " + thumb;
                    break;
                }
            }

            string srcPath = sys.ContainsKey("sourcePath") && sys["sourcePath"] is string ? (string)sys["sourcePath"] : "";
            bool canReload = kind == "local" && !string.IsNullOrEmpty(srcPath) && (File.Exists(srcPath) || Directory.Exists(srcPath));

            var card = Json.Obj(
                "id", id,
                "folder", folderName,
                "tab", "custom",
                "customKind", kind,
                "canReload", canReload,
                "name", title,
                "desc", desc,
                "adaptive", adaptive,
                "status", "ready",
                "product", "free",
                "locked", false,
                "page", pageUrl,
                "thumb", thumb
            );
            if (meta.ContainsKey("groups")) card["groups"] = meta["groups"];
            if (meta.ContainsKey("builderConfig")) card["builderConfig"] = meta["builderConfig"];
            return card;
        }
        catch (Exception ex)
        {
            Log.Write("ReadCustomFolder failed (" + dir + "): " + ex.Message);
            return null;
        }
    }

    public static string ResolvePageUrl(string appDir, string themeId)
    {
        if (string.IsNullOrEmpty(themeId)) return null;
        if (themeId.StartsWith("custom-", StringComparison.OrdinalIgnoreCase))
        {
            foreach (var c in LoadCustom())
                if ((c["id"] as string) == themeId) return c["page"] as string;
            return null;
        }
        foreach (var th in LoadBuiltIn(appDir))
        {
            if ((th["id"] as string) == themeId && (th["status"] as string) == "ready")
            {
                string page = th["page"] as string;
                if (string.IsNullOrEmpty(page)) return null;
                return page.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? page : "https://app.local/" + page;
            }
        }
        return null;
    }

    static string SafeSlug(string raw)
    {
        string s = Regex.Replace(raw ?? "theme", @"[^a-zA-Z0-9_-]+", "-").Trim('-');
        if (string.IsNullOrEmpty(s)) s = "theme";
        if (s.Length > 24) s = s.Substring(0, 24);
        return s.ToLowerInvariant() + "-" + DateTime.Now.ToString("MMddHHmmss");
    }

    static string SafeHexColor(string c)
    {
        return c != null && Regex.IsMatch(c, @"^#[0-9a-fA-F]{6}$") ? c : "#38bdf8";
    }

    // Визуальный конструктор «Новая тема» (same-origin index.html в custom.local для чистых снимков и видео!)
    public static Dictionary<string, object> CreateBuilderTheme(Dictionary<string, object> req, string approvedMediaPath)
    {
        string title = req.ContainsKey("title") && req["title"] is string ? ((string)req["title"]).Trim() : "Моя тема";
        if (string.IsNullOrEmpty(title)) title = "Моя тема";
        if (title.Length > 40) title = title.Substring(0, 40);

        bool useMedia = req.ContainsKey("usePickedMedia") && req["usePickedMedia"] is bool && (bool)req["usePickedMedia"];
        int styleIdx = req.ContainsKey("islandStyle") ? Math.Max(0, Math.Min(4, Convert.ToInt32(req["islandStyle"]))) : 0;
        int particleIdx = req.ContainsKey("particles") ? Math.Max(0, Math.Min(5, Convert.ToInt32(req["particles"]))) : 0;
        string accent = SafeHexColor(req.ContainsKey("accent") ? req["accent"] as string : "#38bdf8");
        string bgGrad = req.ContainsKey("bgPreset") && req["bgPreset"] is string ? Regex.Replace((string)req["bgPreset"], @"[^a-z]", "") : "ocean";

        string slug = SafeSlug(title);
        string destDir = Path.Combine(AppPaths.CustomThemesDir, slug);
        Directory.CreateDirectory(destDir);

        try
        {
            string mediaFile = "";
            bool isVideo = false;
            if (useMedia && !string.IsNullOrEmpty(approvedMediaPath) && File.Exists(approvedMediaPath))
            {
                string ext = Path.GetExtension(approvedMediaPath).ToLowerInvariant();
                if (!AllowedMediaExt.Contains(ext)) throw new ArgumentException("Формат файла не поддерживается");
                var fi = new FileInfo(approvedMediaPath);
                if (fi.Length > MaxSingleFileBytes) throw new InvalidOperationException("Медиафайл превышает допустимый лимит 100 МБ");
                isVideo = ext == ".mp4" || ext == ".webm";
                mediaFile = "media" + ext;
                File.Copy(approvedMediaPath, Path.Combine(destDir, mediaFile), true);
            }

        string defaultsJson = Json.Stringify(Json.Obj(
            "islandStyle", styleIdx, "particles", particleIdx, "accent", accent, "bgPreset", bgGrad
        ));
        string html = "<!DOCTYPE html>\n<html lang=\"ru\"><head><meta charset=\"UTF-8\"><title>LexDesk</title>" +
            "<style>html,body{margin:0;height:100%;overflow:hidden;background:#0f172a}#bgVideo{position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;display:none;pointer-events:none}#art{position:fixed;inset:0;width:100vw;height:100vh;display:block}</style></head><body>" +
            "<video id=\"bgVideo\" muted loop playsinline autoplay></video><canvas id=\"art\"></canvas>" +
            "<script>window.__customMediaUrl=" + Json.Stringify(string.IsNullOrEmpty(mediaFile) ? "" : ("./" + mediaFile)) + ";window.__customDefaults=" + defaultsJson + ";</script>" +
            "<script src=\"https://app.local/scenes/scene-engine.js\"></script>" +
            "<script src=\"https://app.local/scenes/custom-scene.js\"></script>" +
            "<script src=\"https://app.local/share.js\"></script></body></html>";
        File.WriteAllText(Path.Combine(destDir, "index.html"), html, new UTF8Encoding(false));

        var groups = new object[] {
            Json.Obj("name", "Вокруг значков", "params", new object[] {
                Json.Obj("key", "islandStyle", "label", "Стиль островков", "hint", "Как фон обтекает значки рабочего стола", "default", styleIdx,
                    "options", new string[] { "Жидкое стекло", "Песчаный берег", "Белые облака", "Мягкое свечение", "Неоновый контур" }),
                Json.Obj("key", "sigma", "label", "Радиус вокруг значков", "hint", "Насколько широко расходятся островки от ярлыков", "min", 40, "max", 180, "step", 2, "default", 82, "unit", "px"),
                Json.Obj("key", "warp", "label", "Органичность формы", "hint", "Извилистость краёв вокруг групп значков", "min", 0, "max", 70, "step", 1, "default", 26)
            }),
            Json.Obj("name", "Живая атмосфера", "params", new object[] {
                Json.Obj("key", "particles", "label", "Частицы и погода", "default", particleIdx,
                    "options", new string[] { "Светлячки", "Снежинки", "Лепестки сакуры", "Мягкий дождь", "Звёздная пыль", "Выкл" }),
                Json.Obj("key", "density", "label", "Количество частиц", "min", 0, "max", 120, "step", 5, "default", 45),
                Json.Obj("key", "speed", "label", "Скорость движения", "min", 0.2, "max", 2.5, "step", 0.1, "default", 1.0, "format", "times")
            })
        };

        var meta = Json.Obj(
            "title", title,
            "desc", isVideo ? "Видео-обои с адаптивными островками вокруг значков" : (!string.IsNullOrEmpty(mediaFile) ? "Своё изображение с живыми островками" : "Авторская процедурная тема"),
            "adaptive", true,
            "entry", "index.html",
            "thumbCss", "linear-gradient(135deg, " + accent + " 0%, #1e293b 100%)",
            "builderConfig", Json.Obj("accent", accent, "bgPreset", bgGrad, "islandStyle", styleIdx, "particles", particleIdx),
            "groups", groups
        );
        File.WriteAllText(Path.Combine(destDir, "deskland.json"), Json.Stringify(meta), new UTF8Encoding(false));
        File.WriteAllText(Path.Combine(destDir, ".lexdesk.json"), Json.Stringify(Json.Obj("customKind", "builder", "entry", "index.html")), new UTF8Encoding(false));

        string themeId = "custom-" + slug;
        var initial = AppSettings.For(themeId);
        initial["islandStyle"] = styleIdx;
        initial["particles"] = particleIdx;
        initial["accent"] = accent;
        initial["bgPreset"] = bgGrad;
        AppSettings.Save();

        return ReadCustomFolder(destDir);
        }
        catch
        {
            try { if (Directory.Exists(destDir)) Directory.Delete(destDir, true); } catch { }
            throw;
        }
    }

    public static Dictionary<string, object> ImportLocalTheme(string sourcePath)
    {
        if (string.IsNullOrEmpty(sourcePath)) throw new ArgumentException("Путь не указан");
        string baseName = Path.GetFileNameWithoutExtension(sourcePath);
        if (string.IsNullOrEmpty(baseName)) baseName = Path.GetFileName(sourcePath.TrimEnd('\\', '/'));
        string slug = SafeSlug(baseName);
        string destDir = Path.Combine(AppPaths.CustomThemesDir, slug);
        Directory.CreateDirectory(destDir);

        try
        {
            string defaultEntry = "index.html";
            if (File.Exists(sourcePath))
            {
                string ext = Path.GetExtension(sourcePath).ToLowerInvariant();
                if (ext == ".zip")
                {
                    ExtractSafeZip(sourcePath, destDir);
                }
                else if (ext == ".html" || ext == ".htm")
                {
                    CopySingleHtmlBundle(sourcePath, destDir, out defaultEntry);
                }
                else throw new ArgumentException("Выберите .html файл, .zip архив или папку с темой");
            }
            else if (Directory.Exists(sourcePath))
            {
                CopyDirectorySafe(sourcePath, destDir);
            }
            else throw new FileNotFoundException("Файл или папка не найдены");

            string metaPath = Path.Combine(destDir, "deskland.json");
            var meta = ReadJsonOrEmpty(metaPath);
            if (!meta.ContainsKey("title")) meta["title"] = baseName;
            File.WriteAllText(metaPath, Json.Stringify(meta), new UTF8Encoding(false));

            string entry = meta.ContainsKey("entry") && meta["entry"] is string ? (string)meta["entry"] : defaultEntry;
            File.WriteAllText(Path.Combine(destDir, ".lexdesk.json"),
                Json.Stringify(Json.Obj("customKind", "local", "sourcePath", sourcePath, "entry", entry)),
                new UTF8Encoding(false));

            var card = ReadCustomFolder(destDir);
            if (card == null) throw new InvalidOperationException("В выбранном пакете не найден HTML-файл темы");
            return card;
        }
        catch
        {
            try { if (Directory.Exists(destDir)) Directory.Delete(destDir, true); } catch { }
            throw;
        }
    }

    static void CopySingleHtmlBundle(string htmlFile, string destDir, out string entryName)
    {
        var fi = new FileInfo(htmlFile);
        if (fi.Length > MaxSingleFileBytes) throw new InvalidOperationException("Файл превышает допустимый лимит");
        entryName = Path.GetFileName(htmlFile);
        File.Copy(htmlFile, Path.Combine(destDir, entryName), true);

        string parent = Path.GetDirectoryName(htmlFile);
        if (!string.IsNullOrEmpty(parent))
        {
            foreach (string sidecar in new[] { "deskland.json", "thumb.webp", "thumb.png", "thumb.jpg" })
            {
                string sp = Path.Combine(parent, sidecar);
                if (File.Exists(sp) && new FileInfo(sp).Length <= 5 * 1024 * 1024)
                    File.Copy(sp, Path.Combine(destDir, sidecar), true);
            }
            string assetsDir = Path.Combine(parent, "assets");
            if (Directory.Exists(assetsDir))
                CopyDirectorySafe(assetsDir, Path.Combine(destDir, "assets"));
        }
    }

    public static Dictionary<string, object> ReloadCustomTheme(string themeId)
    {
        string folder, destDir;
        if (!ValidateCustomId(themeId, out folder, out destDir) || !Directory.Exists(destDir)) return null;
        var sys = ReadJsonOrEmpty(Path.Combine(destDir, ".lexdesk.json"));
        string src = sys.ContainsKey("sourcePath") && sys["sourcePath"] is string ? (string)sys["sourcePath"] : "";
        if (string.IsNullOrEmpty(src)) return null;

        if (Directory.Exists(src))
        {
            CopyDirectorySafe(src, destDir);
        }
        else if (File.Exists(src))
        {
            string ext = Path.GetExtension(src).ToLowerInvariant();
            if (ext == ".zip") ExtractSafeZip(src, destDir);
            else if (ext == ".html" || ext == ".htm") { string dummy; CopySingleHtmlBundle(src, destDir, out dummy); }
            else return null;
        }
        else return null;

        return ReadCustomFolder(destDir);
    }

    public static bool DeleteCustomTheme(string themeId)
    {
        string folder, destDir;
        if (!ValidateCustomId(themeId, out folder, out destDir) || !Directory.Exists(destDir)) return false;
        for (int attempt = 0; attempt < 4; attempt++)
        {
            try { Directory.Delete(destDir, true); break; }
            catch { if (attempt == 3) throw; System.Threading.Thread.Sleep(90); }
        }
        AppSettings.Params.Remove(themeId);
        AppSettings.Save();
        return true;
    }

    static void ExtractSafeZip(string zipPath, string destDir)
    {
        string fullRoot = Path.GetFullPath(destDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        long totalBytes = 0;
        int count = 0;
        byte[] buf = new byte[65536];

        using (ZipArchive archive = ZipFile.OpenRead(zipPath))
        {
            string commonPrefix = FindSingleRootFolder(archive);
            foreach (ZipArchiveEntry entry in archive.Entries)
            {
                if (string.IsNullOrEmpty(entry.Name)) continue;
                string rel = entry.FullName.Replace('\\', '/');
                if (!string.IsNullOrEmpty(commonPrefix) && rel.StartsWith(commonPrefix))
                    rel = rel.Substring(commonPrefix.Length);
                if (string.IsNullOrEmpty(rel) || Path.IsPathRooted(rel) || rel.StartsWith("/") || rel.StartsWith(".") || rel.Contains("..") || rel.Contains("/."))
                    continue;
                string ext = Path.GetExtension(rel);
                if (!AllowedPackageExt.Contains(ext)) continue;
                if (++count > 160) break;

                string outPath = Path.GetFullPath(Path.Combine(destDir, rel.Replace('/', Path.DirectorySeparatorChar)));
                if (!outPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(outPath));

                long fileBytes = 0;
                using (Stream src = entry.Open())
                using (FileStream dst = File.Create(outPath))
                {
                    int read;
                    while ((read = src.Read(buf, 0, buf.Length)) > 0)
                    {
                        fileBytes += read;
                        totalBytes += read;
                        if (fileBytes > MaxSingleFileBytes || totalBytes > MaxTotalExtractBytes)
                            throw new InvalidOperationException("Превышен допустимый размер архива темы");
                        dst.Write(buf, 0, read);
                    }
                }
            }
        }
    }

    static string FindSingleRootFolder(ZipArchive archive)
    {
        string root = null;
        foreach (ZipArchiveEntry e in archive.Entries)
        {
            string p = e.FullName.Replace('\\', '/');
            int idx = p.IndexOf('/');
            if (idx <= 0) return "";
            string first = p.Substring(0, idx + 1);
            if (root == null) root = first;
            else if (root != first) return "";
        }
        return root ?? "";
    }

    static void CopyDirectorySafe(string srcDir, string destDir)
    {
        int count = 0;
        long totalBytes = 0;
        string fullSrc = Path.GetFullPath(srcDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string fullDest = Path.GetFullPath(destDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        Directory.CreateDirectory(destDir);

        foreach (string file in Directory.GetFiles(fullSrc, "*", SearchOption.AllDirectories))
        {
            string rel = file.Substring(fullSrc.Length).TrimStart('\\', '/');
            if (rel.StartsWith(".") || rel.Contains("\\.") || rel.Contains("node_modules")) continue;
            string ext = Path.GetExtension(file);
            if (!AllowedPackageExt.Contains(ext)) continue;
            var fi = new FileInfo(file);
            if (fi.Length > MaxSingleFileBytes) continue;
            totalBytes += fi.Length;
            if (totalBytes > MaxTotalExtractBytes || ++count > 160) break;

            string target = Path.GetFullPath(Path.Combine(destDir, rel));
            if (!target.StartsWith(fullDest, StringComparison.OrdinalIgnoreCase)) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            File.Copy(file, target, true);
        }
    }
}
