using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text;

class DesktopScanner : IDisposable
{
    IntPtr listView, proc, mem;

    static IntPtr FindListView()
    {
        IntPtr defView = IntPtr.Zero;
        IntPtr progman = Native.FindWindow("Progman", null);
        if (progman != IntPtr.Zero) defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (defView == IntPtr.Zero)
        {
            Native.EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                IntPtr d = Native.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (d != IntPtr.Zero) { defView = d; return false; }
                return true;
            }, IntPtr.Zero);
        }
        return defView == IntPtr.Zero ? IntPtr.Zero : Native.FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
    }

    bool Open()
    {
        Close();
        listView = FindListView();
        if (listView == IntPtr.Zero) return false;
        uint pid;
        Native.GetWindowThreadProcessId(listView, out pid);
        proc = Native.OpenProcess(0x0008 | 0x0010 | 0x0020, false, pid);
        if (proc == IntPtr.Zero) return false;
        mem = Native.VirtualAllocEx(proc, IntPtr.Zero, new IntPtr(64), 0x1000 | 0x2000, 0x04);
        return mem != IntPtr.Zero;
    }

    public List<Native.RECT> ReadAllIcons(out bool visible, bool includeDesktopWidgets, HashSet<IntPtr> ownHandles)
    {
        visible = false;
        if (listView == IntPtr.Zero || mem == IntPtr.Zero || !Native.IsWindow(listView))
        {
            if (!Open()) return null;
        }
        visible = Native.IsWindowVisible(listView);
        var result = new List<Native.RECT>();
        if (visible)
        {
            int count = (int)Native.SendMessage(listView, 0x1004 /* LVM_GETITEMCOUNT */, IntPtr.Zero, IntPtr.Zero);
            var origin = new Native.POINT();
            Native.ClientToScreen(listView, ref origin);
            for (int i = 0; i < count; i++)
            {
                var r = new Native.RECT();
                IntPtr n;
                if (!Native.WriteProcessMemory(proc, mem, ref r, 16, out n)) { Close(); return null; }
                Native.SendMessage(listView, 0x100E /* LVM_GETITEMRECT */, new IntPtr(i), mem);
                if (!Native.ReadProcessMemory(proc, mem, out r, 16, out n)) { Close(); return null; }
                r.Left += origin.X; r.Right += origin.X; r.Top += origin.Y; r.Bottom += origin.Y;
                if (r.Right > r.Left && r.Bottom > r.Top) result.Add(r);
            }
        }

        if (includeDesktopWidgets)
        {
            AppendWidgetBounds(result, ownHandles);
        }
        return result;
    }

    static void AppendWidgetBounds(List<Native.RECT> list, HashSet<IntPtr> ownHandles)
    {
        Native.EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (ownHandles != null && ownHandles.Contains(h)) return true;
            if (!Native.IsWindowVisible(h) || Native.IsZoomed(h)) return true;
            int cloaked = 0;
            if (Native.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            int ex = Native.GetWindowLong(h, Native.GWL_EXSTYLE);
            if ((ex & Native.WS_EX_TOOLWINDOW) == 0) return true;
            var cls = new StringBuilder(64);
            Native.GetClassName(h, cls, 64);
            string c = cls.ToString();
            if (c.Contains("Rainmeter") || c.Contains("Fences") || c.Contains("DesktopGadget") || c.Contains("Widget"))
            {
                Native.RECT wr;
                if (Native.GetWindowRect(h, out wr))
                {
                    int w = wr.Right - wr.Left, ht = wr.Bottom - wr.Top;
                    if (w >= 48 && w <= 900 && ht >= 48 && ht <= 900) list.Add(wr);
                }
            }
            return true;
        }, IntPtr.Zero);
    }

    public static string BuildMonitorIconsJson(List<Native.RECT> all, bool visible, Rectangle monitorBounds)
    {
        var sb = new StringBuilder();
        sb.Append("{\"t\":\"icons\",\"vis\":").Append(visible ? "true" : "false").Append(",\"r\":[");
        bool first = true;
        if (all != null)
        {
            for (int i = 0; i < all.Count; i++)
            {
                Native.RECT r = all[i];
                if (r.Right <= monitorBounds.Left || r.Left >= monitorBounds.Right ||
                    r.Bottom <= monitorBounds.Top || r.Top >= monitorBounds.Bottom) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('[')
                  .Append(r.Left - monitorBounds.X).Append(',')
                  .Append(r.Top - monitorBounds.Y).Append(',')
                  .Append(r.Right - monitorBounds.X).Append(',')
                  .Append(r.Bottom - monitorBounds.Y).Append(']');
            }
        }
        sb.Append("]}");
        return sb.ToString();
    }

    public static bool IsDesktopUnderPoint(Native.POINT pt)
    {
        IntPtr h = Native.WindowFromPoint(pt);
        if (h == IntPtr.Zero) return false;
        IntPtr root = Native.GetAncestor(h, 2 /* GA_ROOT */);
        var sb = new StringBuilder(64);
        Native.GetClassName(h, sb, 64);
        string c1 = sb.ToString();
        sb.Clear();
        if (root != IntPtr.Zero) Native.GetClassName(root, sb, 64);
        string c2 = sb.ToString();
        return c1 == "SysListView32" || c1 == "SHELLDLL_DefView" || c1 == "Progman" || c1 == "WorkerW"
            || c2 == "Progman" || c2 == "WorkerW";
    }

    public static bool HitsAnyIcon(List<Native.RECT> all, int x, int y)
    {
        if (all == null) return false;
        for (int i = 0; i < all.Count; i++)
        {
            Native.RECT r = all[i];
            if (x >= r.Left && x <= r.Right && y >= r.Top && y <= r.Bottom) return true;
        }
        return false;
    }

    // Проверяет для каждого монитора, перекрыт ли рабочий стол развёрнутым или полноэкранным окном (с учётом Z-order Win+D)
    public static bool[] ComputeMonitorOcclusion(IList<Rectangle> monitorBounds, HashSet<IntPtr> ownHandles, bool pauseOnMaximized)
    {
        int n = monitorBounds.Count;
        var occluded = new bool[n];
        if (n == 0) return occluded;

        Native.EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (ownHandles != null && ownHandles.Contains(h)) return true;
            // Если дошли по Z-order до родителя SHELLDLL_DefView (например, после Win+D), все окна ниже лежат ПОД рабочим столом
            if (Native.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) return false;
            if (!Native.IsWindowVisible(h) || Native.IsIconic(h)) return true;
            int cloaked = 0;
            if (Native.DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;

            int style = Native.GetWindowLong(h, Native.GWL_STYLE);
            if ((style & Native.WS_CHILD) != 0) return true;
            int ex = Native.GetWindowLong(h, Native.GWL_EXSTYLE);
            if ((ex & (Native.WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW | Native.WS_EX_LAYERED)) != 0) return true;

            var cls = new StringBuilder(64);
            Native.GetClassName(h, cls, 64);
            string c = cls.ToString();
            if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd"
                || c == "Windows.UI.Core.CoreWindow" || c == "DummyDWMListenerWindow" || c == "ForegroundStaging"
                || c == "Shell_LightDismissOverlay" || c == "EdgeUiInputTopWndClass" || c == "XamlExplorerHostIslandWindow"
                || c == "ImmersiveBackgroundWindow" || c == "MultitaskingViewFrame" || c == "CEF-OSC-WIDGET"
                || c.StartsWith("Windows.UI.Input.", StringComparison.Ordinal))
                return true;

            Native.RECT wr;
            if (!Native.GetWindowRect(h, out wr)) return true;
            int ww = wr.Right - wr.Left, wh = wr.Bottom - wr.Top;
            if (ww < 400 || wh < 300) return true;

            bool zoomed = Native.IsZoomed(h);
            bool allDone = true;
            for (int i = 0; i < n; i++)
            {
                if (occluded[i]) continue;
                Rectangle mb = monitorBounds[i];
                bool fullCover = wr.Left <= mb.Left && wr.Top <= mb.Top && wr.Right >= mb.Right && wr.Bottom >= mb.Bottom;
                if (fullCover)
                {
                    occluded[i] = true;
                    continue;
                }
                if (pauseOnMaximized)
                {
                    int ix0 = Math.Max(mb.Left, wr.Left), iy0 = Math.Max(mb.Top, wr.Top);
                    int ix1 = Math.Min(mb.Right, wr.Right), iy1 = Math.Min(mb.Bottom, wr.Bottom);
                    if (ix1 > ix0 && iy1 > iy0)
                    {
                        long inter = (long)(ix1 - ix0) * (iy1 - iy0);
                        long mArea = Math.Max(1L, (long)mb.Width * mb.Height);
                        if ((zoomed && inter * 100 >= mArea * 70) || inter * 100 >= mArea * 86)
                            occluded[i] = true;
                    }
                }
                if (!occluded[i]) allDone = false;
            }
            return !allDone;
        }, IntPtr.Zero);

        return occluded;
    }

    void Close()
    {
        if (mem != IntPtr.Zero && proc != IntPtr.Zero) Native.VirtualFreeEx(proc, mem, IntPtr.Zero, 0x8000);
        if (proc != IntPtr.Zero) Native.CloseHandle(proc);
        mem = proc = IntPtr.Zero;
    }

    public void Dispose() { Close(); }
}
