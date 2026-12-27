// Reads Windows' own per-app volume meters (the ones in the Volume mixer). It never records any sound:
// a meter gives one number from 0 to 1 per app, for speakers and for microphones.
// It can also tell when a waiting command was allowed: "watch <port>" on its input names the claude process at the
// other end of that connection, and "ran" is printed as soon as that process starts a new shell.
// "mute" and "unmute" switch the app's microphone off and on in Windows. Windows remembers that per app, so it is
// always switched back on when the call ends, when her server stops for any reason, and when it starts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

public static class AudioMeter
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceEnumerator { int EnumAudioEndpoints(int flow, int mask, out IDeviceCollection devices); }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceCollection { int GetCount(out int n); int Item(int i, out IDevice device); }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionManager
    {
        int GetAudioSessionControl(IntPtr a, int b, out IntPtr c);
        int GetSimpleAudioVolume(IntPtr a, int b, out IntPtr c);
        int GetSessionEnumerator(out ISessionEnumerator e);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionEnumerator { int GetCount(out int n); int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object session); }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionControl2
    {
        int GetState(out int state);
        int GetDisplayName(out IntPtr s); int SetDisplayName(IntPtr s, IntPtr c);
        int GetIconPath(out IntPtr s); int SetIconPath(IntPtr s, IntPtr c);
        int GetGroupingParam(out Guid g); int SetGroupingParam(ref Guid g, IntPtr c);
        int RegisterAudioSessionNotification(IntPtr p); int UnregisterAudioSessionNotification(IntPtr p);
        int GetSessionIdentifier(out IntPtr s); int GetSessionInstanceIdentifier(out IntPtr s);
        int GetProcessId(out uint pid);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMeter { int GetPeakValue(out float peak); }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolume { int SetMasterVolume(float v, IntPtr c); int GetMasterVolume(out float v); int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr c); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute); }

    class Session { public bool Mic; public object Control; }

    static List<Session> Find(string app)
    {
        var found = new List<Session>();
        var devices = (IDeviceEnumerator)new DeviceEnumerator();
        for (int flow = 0; flow < 2; flow++)                       // 0 speakers, 1 microphones
        {
            IDeviceCollection list; if (devices.EnumAudioEndpoints(flow, 1, out list) != 0) continue;
            int n; list.GetCount(out n);
            for (int d = 0; d < n; d++)
            {
                IDevice device; if (list.Item(d, out device) != 0) continue;
                var iid = typeof(ISessionManager).GUID; object o;
                if (device.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
                ISessionEnumerator sessions; if (((ISessionManager)o).GetSessionEnumerator(out sessions) != 0) continue;
                int m; sessions.GetCount(out m);
                for (int i = 0; i < m; i++)
                {
                    object s; if (sessions.GetSession(i, out s) != 0) continue;
                    uint pid; ((ISessionControl2)s).GetProcessId(out pid);
                    try
                    {
                        using (var p = Process.GetProcessById((int)pid))
                            if (pid != 0 && string.Equals(p.ProcessName, app, StringComparison.OrdinalIgnoreCase))
                                found.Add(new Session { Mic = flow == 1, Control = s });
                    }
                    catch (ArgumentException) { }                  // the process has just ended
                }
            }
        }
        return found;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Entry { public uint Size, Usage, Pid; public IntPtr Heap; public uint Module, Threads, Parent; public int Priority; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Exe; }
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint what, uint pid);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr h, ref Entry e);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr h, ref Entry e);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
    [DllImport("iphlpapi")] static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int family, int kind, uint reserved);

    static uint OwnerOf(int port)
    {
        int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, 2, 5, 0);
        var table = Marshal.AllocHGlobal(size += 4096);
        try
        {
            if (GetExtendedTcpTable(table, ref size, false, 2, 5, 0) != 0) return 0;
            int rows = Marshal.ReadInt32(table);
            for (int i = 0; i < rows; i++)                          // state, address, port, address, port, pid
            {
                int at = 4 + i * 24, p = Marshal.ReadInt32(table, at + 8);
                if ((((p & 0xff) << 8) | ((p >> 8) & 0xff)) == port) { int pid = Marshal.ReadInt32(table, at + 20); if (pid != 0) return (uint)pid; }
            }
            return 0;
        }
        finally { Marshal.FreeHGlobal(table); }
    }

    static HashSet<uint> ShellsOf(uint parent)
    {
        var found = new HashSet<uint>(); var h = CreateToolhelp32Snapshot(2, 0);
        var e = new Entry(); e.Size = (uint)Marshal.SizeOf(typeof(Entry));
        for (bool ok = Process32FirstW(h, ref e); ok; ok = Process32NextW(h, ref e))
            if (e.Parent == parent && Array.IndexOf(new[] { "bash.exe", "powershell.exe", "pwsh.exe", "cmd.exe" }, e.Exe.ToLowerInvariant()) >= 0) found.Add(e.Pid);
        CloseHandle(h);
        return found;
    }

    [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct Monitor { public int Size; public Rect All, Work; public uint Flags; }
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out Rect r);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr m, ref Monitor i);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr v);

    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);

    /// Does this window cover its screen exactly? A maximised one does not: it stops at the taskbar or sticks out a little.
    static bool Fills(IntPtr h, out Monitor m)
    {
        m = new Monitor(); m.Size = Marshal.SizeOf(typeof(Monitor)); Rect r;
        return h != IntPtr.Zero && IsWindowVisible(h) && !IsIconic(h) && GetWindowRect(h, out r) && GetMonitorInfo(MonitorFromWindow(h, 2), ref m)
            && Math.Abs(r.L - m.All.L) <= 2 && Math.Abs(r.T - m.All.T) <= 2 && Math.Abs(r.R - m.All.R) <= 2 && Math.Abs(r.B - m.All.B) <= 2;      // scaling rounds
    }

    static IntPtr filling;
    /// "x y" of the screen some app fills completely (a video, game or presentation), or "none". It still counts while
    /// you work on another screen, until another window comes to the front on that one.
    static string FullScreen()
    {
        var front = GetForegroundWindow(); var name = new System.Text.StringBuilder(64); Monitor m, other;
        GetClassName(front, name, 64); var n = name.ToString();
        bool desktop = n == "Progman" || n == "WorkerW" || n.StartsWith("Shell_") || n.StartsWith("XamlExplorerHost");
        if (!desktop && Fills(front, out m)) filling = front;
        else if (filling != IntPtr.Zero && (!Fills(filling, out other) || (!desktop && MonitorFromWindow(front, 2) == MonitorFromWindow(filling, 2)))) filling = IntPtr.Zero;
        return Fills(filling, out m) ? (m.All.L + 10) + " " + (m.All.T + 10) : "none";
    }

    static volatile string order;
    static volatile bool closing;
    static void Listen() { string line; while ((line = Console.In.ReadLine()) != null) order = line.Trim(); closing = true; }
    static bool SetMic(List<Session> sessions, bool mute)
    {
        bool done = false;
        foreach (var s in sessions) if (s.Mic) done |= ((IVolume)s.Control).SetMute(mute, IntPtr.Zero) == 0;
        return done;
    }

    /// Prints "<mic open 0|1> <mic level> <speaker level>" 20 times a second until the reader goes away.
    public static void Run(string app)
    {
        var sessions = new List<Session>();
        uint watched = 0; HashSet<uint> before = null; bool muted = false, fresh = true; int shut = 0;
        string full = "none"; try { SetThreadDpiAwarenessContext((IntPtr)(-4)); } catch (EntryPointNotFoundException) { }       // real pixels on scaled screens
        new Thread(Listen) { IsBackground = true }.Start();
        for (int tick = 0; ; tick++)
        {
            if (tick % 20 == 0) sessions = Find(app);              // look for new audio streams once a second
            if (fresh && sessions.Exists(s => s.Mic)) { fresh = false; SetMic(sessions, false); }      // left over from a crash
            if (closing) { if (muted) SetMic(sessions, false); return; }
            if (tick % 14 == 0) { var f = FullScreen(); if (f != full) Console.Out.WriteLine("full " + (full = f)); }
            var now = order; order = null;
            if (now == "mute" || now == "unmute")
            {
                sessions = Find(app); bool want = now == "mute", ok = SetMic(sessions, want);
                if (ok) muted = want;
                Console.Out.WriteLine(ok ? (want ? "muted" : "unmuted") : "nomic");
            }
            else if (now != null)
            {
                int port; watched = now.StartsWith("watch ") && int.TryParse(now.Substring(6), out port) ? OwnerOf(port) : 0;
                if (watched != 0) before = ShellsOf(watched);
            }
            else if (watched != 0 && tick % 6 == 0 && !ShellsOf(watched).IsSubsetOf(before)) { watched = 0; Console.Out.WriteLine("ran"); }
            bool open = false; float mic = 0, speaker = 0;
            foreach (var s in sessions)
            {
                int state; if (((ISessionControl2)s.Control).GetState(out state) != 0 || state != 1) continue;
                float peak; if (((IMeter)s.Control).GetPeakValue(out peak) != 0) continue;
                if (s.Mic) { open = true; mic = Math.Max(mic, peak); } else speaker = Math.Max(speaker, peak);
            }
            shut = open ? 0 : shut + 1;
            if (muted && shut == 60) { SetMic(sessions, false); muted = false; fresh = true; Console.Out.WriteLine("unmuted"); }        // the call is over
            Console.Out.WriteLine(string.Format(CultureInfo.InvariantCulture, "{0} {1:0.000} {2:0.000}", open ? 1 : 0, mic, speaker));
            Console.Out.Flush();
            Thread.Sleep(50);
        }
    }
}
