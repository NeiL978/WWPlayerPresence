// Local read-only Win32 window metadata probe. No credentials or network access.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

class WWPlayerProbe {
    delegate bool EnumProc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc fn, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc fn, IntPtr p);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int count);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    static string Text(IntPtr h) { var b=new StringBuilder(2048); GetWindowText(h,b,b.Capacity); return b.ToString().Trim(); }
    static bool IsPlayer(IntPtr h) {
        try { uint pid; GetWindowThreadProcessId(h,out pid); using(var p=Process.GetProcessById((int)pid)) return String.Equals(Path.GetFileName(p.MainModule.FileName),"WWPlayer.exe",StringComparison.OrdinalIgnoreCase); }
        catch { return false; }
    }
    static void Main() {
        var titles=new HashSet<string>();
        EnumWindows((h,p)=>{
            if(Text(h)!="WWPlayer" || !IsPlayer(h)) return true;
            EnumChildWindows(h,(ch,q)=>{
                if(Text(ch)=="WWPlayer Video") EnumChildWindows(ch,(v,r)=>{
                    var t=Text(v);
                    if(t!="" && t!="WWPlayer" && t!="WWPlayer Video" && t!="WWPlayer Controls" && t!="Chrome Legacy Window") titles.Add(t);
                    return true;
                },IntPtr.Zero);
                return true;
            },IntPtr.Zero);
            return true;
        },IntPtr.Zero);
        string title=null;
        if(titles.Count==1) foreach(var t in titles) title=t;
        Console.OutputEncoding=new UTF8Encoding(false);
        Console.Write(new JavaScriptSerializer().Serialize(new {title=title}));
    }
}
