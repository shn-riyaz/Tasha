// Reads Windows' own per-app volume meters (the ones in the Volume mixer). It never records any sound:
// a meter gives one number from 0 to 1 per app, for speakers and for microphones.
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

    /// Prints "<mic open 0|1> <mic level> <speaker level>" 20 times a second until the reader goes away.
    public static void Run(string app)
    {
        var sessions = new List<Session>();
        for (int tick = 0; ; tick++)
        {
            if (tick % 20 == 0) sessions = Find(app);              // look for new audio streams once a second
            bool open = false; float mic = 0, speaker = 0;
            foreach (var s in sessions)
            {
                int state; if (((ISessionControl2)s.Control).GetState(out state) != 0 || state != 1) continue;
                float peak; if (((IMeter)s.Control).GetPeakValue(out peak) != 0) continue;
                if (s.Mic) { open = true; mic = Math.Max(mic, peak); } else speaker = Math.Max(speaker, peak);
            }
            Console.Out.WriteLine(string.Format(CultureInfo.InvariantCulture, "{0} {1:0.000} {2:0.000}", open ? 1 : 0, mic, speaker));
            Console.Out.Flush();
            Thread.Sleep(50);
        }
    }
}
