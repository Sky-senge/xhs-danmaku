using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("小红书弹幕姬")]
[assembly: AssemblyProduct("小红书弹幕姬")]
[assembly: AssemblyCompany("Sky-senge")]
[assembly: AssemblyDescription("小红书直播弹幕 OBS 浏览器源")]
// AssemblyVersion / AssemblyFileVersion 由 build-portable.mjs 按 package.json 版本生成（见 build/AssemblyInfo.generated.cs）

static class Program
{
    const int BasePort = 8787;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(baseDir, "runtime", "node.exe");
        string appDir = Path.Combine(baseDir, "app");
        string entry = Path.Combine(appDir, "src", "index.js");
        string dataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "xhs-danmaku", "data");
        string logDir = Path.Combine(dataDir, "logs");

        bool created;
        using (Mutex mutex = new Mutex(true, "XhsDanmakuPortableLauncher", out created))
        {
            if (!File.Exists(node) || !File.Exists(entry))
            {
                Fail("程序文件不完整：找不到 " + (File.Exists(node) ? entry : node) + "\n请重新解压完整的压缩包后再运行。", logDir);
                return;
            }

            try
            {
                Directory.CreateDirectory(logDir);

                if (!created)
                {
                    // 已经有一个实例在跑：直接把控制台窗口再打开一次
                    int runningPort = FindRunningPort();
                    OpenWindow(runningPort > 0 ? runningPort : BasePort);
                    return;
                }

                int port = FindRunningPort();
                if (port <= 0)
                {
                    port = PickFreePort();
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = node;
                    psi.Arguments = "\"" + entry + "\" --no-open --port " + port;
                    psi.WorkingDirectory = appDir;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.EnvironmentVariables["XHS_DANMAKU_DATA_DIR"] = dataDir;
                    psi.EnvironmentVariables["ELECTRON_RUN_AS_NODE"] = "";
                    Process p = Process.Start(psi);

                    bool up = false;
                    for (int i = 0; i < 120; i++)
                    {
                        Thread.Sleep(250);
                        if (IsUp(port)) { up = true; break; }
                        if (p.HasExited) break;
                    }
                    if (!up)
                    {
                        string detail = "";
                        try { detail = p.HasExited ? ("退出码 " + p.ExitCode) : "启动超时"; } catch { }
                        Fail("本地服务没有启动成功（" + detail + "）。\n\n日志目录：" + logDir + "\n请把这个目录里的日志发给开发者排查。", logDir);
                        return;
                    }
                }
                OpenWindow(port);
            }
            catch (Exception ex)
            {
                Fail("启动失败：" + ex.Message + "\n\n日志目录：" + logDir, logDir);
            }
            finally
            {
                GC.KeepAlive(mutex);
            }
        }
    }

    static void Fail(string message, string logDir)
    {
        try
        {
            Directory.CreateDirectory(logDir);
            File.AppendAllText(Path.Combine(logDir, "launcher-error.log"),
                DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message.Replace("\n", " | ") + "\r\n");
        }
        catch { }
        MessageBox.Show(message, "小红书弹幕姬", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    static bool IsUp(int port)
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
            req.Timeout = 1200;
            req.ReadWriteTimeout = 1200;
            req.Proxy = null;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                return resp.StatusCode == HttpStatusCode.OK;
            }
        }
        catch
        {
            return false;
        }
    }

    static int FindRunningPort()
    {
        for (int p = BasePort; p < BasePort + 12; p++)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + p + "/api/health");
                req.Timeout = 800;
                req.ReadWriteTimeout = 800;
                req.Proxy = null;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
                {
                    string body = sr.ReadToEnd();
                    if (resp.StatusCode == HttpStatusCode.OK && body.IndexOf("\"version\"", StringComparison.Ordinal) >= 0) return p;
                }
            }
            catch { }
        }
        return -1;
    }

    static bool PortFree(int port)
    {
        try
        {
            TcpListener l = new TcpListener(IPAddress.Loopback, port);
            l.Start();
            l.Stop();
            return true;
        }
        catch
        {
            return false;
        }
    }

    static int PickFreePort()
    {
        for (int p = BasePort; p < BasePort + 12; p++)
        {
            if (PortFree(p)) return p;
        }
        return BasePort;
    }

    static string FindEdge()
    {
        string[] candidates = new string[]
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Edge\Application\msedge.exe"),
        };
        foreach (string c in candidates)
        {
            if (File.Exists(c)) return c;
        }
        return null;
    }

    static void OpenWindow(int port)
    {
        string url = "http://127.0.0.1:" + port + "/admin";
        string edge = FindEdge();
        if (edge != null)
        {
            string profile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "xhs-danmaku", "app-window");
            try
            {
                Directory.CreateDirectory(profile);
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = edge;
                psi.Arguments = "--app=" + url + " --user-data-dir=\"" + profile +
                    "\" --window-size=1560,1000 --no-first-run --no-default-browser-check --no-service-autorun --disable-sync";
                psi.UseShellExecute = false;
                Process.Start(psi);
                return;
            }
            catch { }
        }
        try { Process.Start(url); } catch { }
    }
}
