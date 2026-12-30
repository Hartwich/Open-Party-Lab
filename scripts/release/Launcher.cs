using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class Launcher
{
    private const uint ExecutionContinuous = 0x80000000;
    private const uint ExecutionSystemRequired = 0x00000001;
    private const uint ExecutionDisplayRequired = 0x00000002;
    private const string FirewallRuleName = "Open Party Lab (node.exe)";
    private const long MaxLogBytes = 2 * 1024 * 1024;
    private const int StartupMaxAttempts = 200;
    private const int StartupPollDelayMs = 150;
    private const int StartupSilentAttempts = 7;

    private static readonly bool IsGerman = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName.Equals("de", StringComparison.OrdinalIgnoreCase);

    private static string _logPath;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SetThreadExecutionState(uint flags);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    private static string T(string de, string en)
    {
        return IsGerman ? de : en;
    }

    private static string ResolveLogPath()
    {
        try
        {
            string dir = Path.Combine(Path.GetTempPath(), "Open-Party-Lab");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return Path.Combine(dir, "open-party-lab.log");
        }
        catch
        {
            try
            {
                return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "open-party-lab.log");
            }
            catch
            {
                return null;
            }
        }
    }

    private static string GetLogPath()
    {
        if (string.IsNullOrEmpty(_logPath))
        {
            _logPath = ResolveLogPath();
        }
        return _logPath;
    }

    private static string GetLogDisplayPath()
    {
        string path = GetLogPath();
        return string.IsNullOrEmpty(path) ? "open-party-lab.log" : path;
    }

    private static void SafeAppendLog(string line)
    {
        try
        {
            string path = GetLogPath();
            if (string.IsNullOrEmpty(path)) return;
            string dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            File.AppendAllText(path, "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + line + Environment.NewLine, Encoding.UTF8);
        }
        catch { }
    }

    private static TextWriter OpenServerLog()
    {
        try
        {
            string path = GetLogPath();
            if (string.IsNullOrEmpty(path)) return TextWriter.Null;
            string dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            bool append = true;
            if (File.Exists(path))
            {
                var info = new FileInfo(path);
                if (info.Length > MaxLogBytes) append = false;
            }
            return TextWriter.Synchronized(new StreamWriter(path, append, Encoding.UTF8) { AutoFlush = true });
        }
        catch
        {
            return TextWriter.Null;
        }
    }

    private static void SafeWriteLine(TextWriter writer, string line)
    {
        if (writer == null || line == null) return;
        try
        {
            writer.WriteLine(line);
            writer.Flush();
        }
        catch { }
    }

    private static void SafeWriteReportFile(string fileName, string content)
    {
        try
        {
            File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, fileName), content, Encoding.UTF8);
            return;
        }
        catch { }

        try
        {
            string dir = Path.Combine(Path.GetTempPath(), "Open-Party-Lab");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, fileName), content, Encoding.UTF8);
        }
        catch { }
    }

    private static void SafeShellOpen(string target)
    {
        if (string.IsNullOrEmpty(target)) return;
        try
        {
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        }
        catch (Exception error)
        {
            MessageBox.Show(
                T("Konnte nicht geöffnet werden:\r\n", "Could not open:\r\n") + target + "\r\n\r\n" + error.Message,
                "Open Party Lab",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
    }

    private static bool IsRoomCode(string value)
    {
        if (value == null || value.Length != 4) return false;
        foreach (char c in value)
        {
            if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))) return false;
        }
        return true;
    }

    private static string ReadRoomCode()
    {
        try
        {
            string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "room-code.txt");
            if (File.Exists(path))
            {
                string value = File.ReadAllText(path).Trim().ToUpperInvariant();
                if (IsRoomCode(value)) return value;
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return Guid.NewGuid().ToString("N").Substring(0, 4).ToUpperInvariant();
    }

    private static void TryWriteRoomCode(string roomCode)
    {
        try
        {
            File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "room-code.txt"), roomCode);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private enum FirewallState
    {
        Unknown,
        Allowed,
        Missing
    }

    private sealed class NetworkOption
    {
        public string IpAddress;
        public string Name;
        public string Description;
        public bool IsWireless;
        public bool IsEthernet;
        public bool IsVirtual;

        public int SortRank
        {
            get
            {
                if (!IsVirtual && IsWireless) return 0;
                if (!IsVirtual && IsEthernet) return 1;
                if (!IsVirtual) return 2;
                return 3;
            }
        }

        public override string ToString()
        {
            string suffix = IsVirtual ? " (" + T("virtuell", "virtual") + ")" : "";
            return Name + suffix + " — " + IpAddress;
        }
    }

    private sealed class HotspotSession
    {
        public string Name;
        public string Password;
        public string Address;
        public string Mode;
        public string Band;
        public int MaxClients;
        public string UpstreamId;
        public string RestoreConfig;
        public Bitmap WifiQr;
        public Process OfflineProcess;
    }

    private static bool IsPrivateIPv4(IPAddress address)
    {
        byte[] bytes = address.GetAddressBytes();
        return bytes.Length == 4 && (
            bytes[0] == 10 ||
            (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) ||
            (bytes[0] == 192 && bytes[1] == 168));
    }

    private static bool IsVirtualAdapter(string name, string description)
    {
        string combined = ((name ?? "") + " " + (description ?? "")).ToLowerInvariant();
        string[] virtualTokens = new string[]
        {
            "vethernet",
            "wsl",
            "hyper-v",
            "virtualbox",
            "vmware",
            "docker",
            "tailscale",
            "wireguard",
            "zerotier",
            "npcap",
            "bluetooth",
            "tap-windows"
        };
        foreach (string token in virtualTokens)
        {
            if (combined.IndexOf(token, StringComparison.Ordinal) >= 0) return true;
        }

        if (combined.IndexOf("virtual", StringComparison.Ordinal) >= 0)
        {
            if (combined.IndexOf("wi-fi direct", StringComparison.Ordinal) >= 0 ||
                combined.IndexOf("wifi direct", StringComparison.Ordinal) >= 0)
            {
                return false;
            }
            return true;
        }

        return false;
    }

    private static List<NetworkOption> GetNetworkOptions()
    {
        var options = new List<NetworkOption>();
        var seenIps = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        NetworkInterface[] interfaces;
        try
        {
            interfaces = NetworkInterface.GetAllNetworkInterfaces();
        }
        catch
        {
            return options;
        }

        foreach (NetworkInterface networkInterface in interfaces)
        {
            if (networkInterface.OperationalStatus != OperationalStatus.Up ||
                networkInterface.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                networkInterface.NetworkInterfaceType == NetworkInterfaceType.Tunnel)
            {
                continue;
            }

            bool isWireless = networkInterface.NetworkInterfaceType == NetworkInterfaceType.Wireless80211;
            bool isEthernet = networkInterface.NetworkInterfaceType == NetworkInterfaceType.Ethernet ||
                              networkInterface.NetworkInterfaceType == NetworkInterfaceType.GigabitEthernet ||
                              networkInterface.NetworkInterfaceType == NetworkInterfaceType.FastEthernetT ||
                              networkInterface.NetworkInterfaceType == NetworkInterfaceType.FastEthernetFx;
            bool isVirtual = IsVirtualAdapter(networkInterface.Name, networkInterface.Description);

            IPInterfaceProperties ipProps;
            try
            {
                ipProps = networkInterface.GetIPProperties();
            }
            catch
            {
                continue;
            }

            foreach (UnicastIPAddressInformation addressInfo in ipProps.UnicastAddresses)
            {
                if (addressInfo.Address.AddressFamily != AddressFamily.InterNetwork || !IsPrivateIPv4(addressInfo.Address))
                {
                    continue;
                }

                string ip = addressInfo.Address.ToString();
                if (!seenIps.Add(ip)) continue;

                options.Add(new NetworkOption
                {
                    IpAddress = ip,
                    Name = networkInterface.Name,
                    Description = networkInterface.Description,
                    IsWireless = isWireless,
                    IsEthernet = isEthernet,
                    IsVirtual = isVirtual
                });
            }
        }

        options.Sort(delegate(NetworkOption a, NetworkOption b)
        {
            int rankCompare = a.SortRank.CompareTo(b.SortRank);
            if (rankCompare != 0) return rankCompare;
            int nameCompare = string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
            if (nameCompare != 0) return nameCompare;
            return string.Compare(a.IpAddress, b.IpAddress, StringComparison.OrdinalIgnoreCase);
        });

        return options;
    }

    private static string FindLanIPv4()
    {
        List<NetworkOption> options = GetNetworkOptions();
        return options.Count > 0 ? options[0].IpAddress : null;
    }

    private static FirewallState CheckFirewallRule(string nodePath)
    {
        if (string.IsNullOrEmpty(nodePath)) return FirewallState.Unknown;
        try
        {
            string netsh = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "netsh.exe");
            var psi = new ProcessStartInfo(netsh, "advfirewall firewall show rule name=\"" + FirewallRuleName + "\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            using (var process = Process.Start(psi))
            {
                if (process == null) return FirewallState.Unknown;
                var outTask = process.StandardOutput.ReadToEndAsync();
                var errTask = process.StandardError.ReadToEndAsync();
                if (!process.WaitForExit(3000))
                {
                    try { process.Kill(); } catch { }
                    return FirewallState.Unknown;
                }
                string output = "";
                try { if (outTask.Wait(500)) output = outTask.Result ?? ""; } catch { }
                try { errTask.Wait(200); } catch { }
                if (process.ExitCode != 0) return FirewallState.Missing;

                string fullNodePath = Path.GetFullPath(nodePath);
                bool matchesPath = output.IndexOf(fullNodePath, StringComparison.OrdinalIgnoreCase) >= 0 ||
                                   output.IndexOf(nodePath, StringComparison.OrdinalIgnoreCase) >= 0;
                if (!matchesPath) return FirewallState.Missing;

                string[] lines = output.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                foreach (string rawLine in lines)
                {
                    string line = rawLine.Trim();
                    int colon = line.IndexOf(':');
                    if (colon < 0) continue;
                    string value = line.Substring(colon + 1).Trim();
                    if (line.StartsWith("Enabled:", StringComparison.OrdinalIgnoreCase) ||
                        line.StartsWith("Aktiviert:", StringComparison.OrdinalIgnoreCase))
                    {
                        if (value.Equals("No", StringComparison.OrdinalIgnoreCase) ||
                            value.Equals("Nein", StringComparison.OrdinalIgnoreCase))
                        {
                            return FirewallState.Missing;
                        }
                    }
                    else if (line.StartsWith("Action:", StringComparison.OrdinalIgnoreCase) ||
                             line.StartsWith("Aktion:", StringComparison.OrdinalIgnoreCase))
                    {
                        if (value.Equals("Block", StringComparison.OrdinalIgnoreCase) ||
                            value.Equals("Blockieren", StringComparison.OrdinalIgnoreCase))
                        {
                            return FirewallState.Missing;
                        }
                    }
                }
                return FirewallState.Allowed;
            }
        }
        catch
        {
            return FirewallState.Unknown;
        }
    }

    private static bool AllowFirewallRule(string nodePath, out string errorMessage)
    {
        errorMessage = null;
        try
        {
            string netsh = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "netsh.exe");
            string cmdExe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "cmd.exe");
            string fullNodePath = Path.GetFullPath(nodePath);
            string command = "\"" + netsh + "\" advfirewall firewall delete rule name=\"" + FirewallRuleName + "\" >nul 2>&1 & \"" +
                             netsh + "\" advfirewall firewall add rule name=\"" + FirewallRuleName + "\" dir=in action=allow program=\"" +
                             fullNodePath + "\" enable=yes profile=private,public";
            var psi = new ProcessStartInfo(cmdExe, "/s /c \"" + command + "\"")
            {
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using (var process = Process.Start(psi))
            {
                if (process == null)
                {
                    errorMessage = T("Der Firewall-Befehl konnte nicht gestartet werden.", "Could not start the firewall command.");
                    return false;
                }
                process.WaitForExit();
                if (process.ExitCode != 0)
                {
                    errorMessage = T("Windows konnte die Firewall-Regel nicht anlegen (Code ", "Windows could not add the firewall rule (code ") + process.ExitCode + ").";
                    return false;
                }
                return true;
            }
        }
        catch (Win32Exception ex)
        {
            if (ex.NativeErrorCode == 1223)
            {
                return false;
            }
            errorMessage = ex.Message;
            return false;
        }
        catch (Exception ex)
        {
            errorMessage = ex.Message;
            return false;
        }
    }

    private static string FormatFirewallStatus(FirewallState state)
    {
        if (state == FirewallState.Allowed)
        {
            return T("Firewall: Regel aktiv für node.exe.", "Firewall: allow rule active for node.exe.");
        }
        if (state == FirewallState.Missing)
        {
            return T("Firewall: Keine Regel für dieses Paket gefunden.", "Firewall: no rule found for this package.");
        }
        return T("Firewall: Status konnte nicht geprüft werden.", "Firewall: could not check status.");
    }

    private static HotspotSession CreateSession(string name, string password, string mode, string band, Dictionary<string, object> result)
    {
        return new HotspotSession
        {
            Name = name,
            Password = password,
            Address = (string)result["address"],
            Mode = mode,
            Band = band,
            MaxClients = Convert.ToInt32(result["maxClients"]),
            UpstreamId = result.ContainsKey("upstreamId") ? (string)result["upstreamId"] : "",
            RestoreConfig = result.ContainsKey("restoreConfig") ? (string)result["restoreConfig"] : ""
        };
    }

    private static HotspotSession StartOffline(string name, string password)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(root, "offline-hotspot.ps1");
        if (!File.Exists(script))
        {
            throw new Exception(T("Der Offline-Hotspot-Helfer (offline-hotspot.ps1) fehlt. Bitte das vollständige ZIP entpacken.", "The offline hotspot helper (offline-hotspot.ps1) is missing. Extract the complete ZIP."));
        }
        string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell", "v1.0", "powershell.exe");
        var info = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -File \"" + script + "\"")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        var process = Process.Start(info);
        try
        {
            var errors = process.StandardError.ReadToEndAsync();
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(name)));
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(password)));
            process.StandardInput.Flush();
            var line = process.StandardOutput.ReadLineAsync();
            if (!line.Wait(45000))
            {
                throw new Exception(T("Zeitüberschreitung beim Start des Offline-Hotspots. WLAN-Treiber prüfen.", "Offline hotspot startup timed out. Check your Wi-Fi driver."));
            }
            if (string.IsNullOrWhiteSpace(line.Result))
            {
                string errText = "";
                try { errText = errors.GetAwaiter().GetResult(); } catch { }
                throw new Exception(T("Windows konnte den Offline-Hotspot-Helfer nicht ausführen. ", "Windows could not run the offline hotspot helper. ") + errText);
            }
            var result = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(line.Result);
            if (!result.ContainsKey("success") || !(bool)result["success"])
            {
                throw new Exception(result.ContainsKey("error") ? (string)result["error"] : T("Offline-Hotspot konnte nicht gestartet werden.", "Could not start the offline hotspot."));
            }
            var session = CreateSession((string)result["name"], password, "offline", "0", result);
            session.OfflineProcess = process;
            return session;
        }
        catch
        {
            StopOffline(process);
            throw;
        }
    }

    private static void StopOffline(Process process)
    {
        try
        {
            // EOF also cleans up after a launcher crash. Do not touch other access points.
            try { process.StandardInput.Close(); } catch { }
            if (!process.WaitForExit(5000))
            {
                try { process.Kill(); } catch { }
                try { process.WaitForExit(); } catch { }
            }
        }
        finally
        {
            process.Dispose();
        }
    }

    private static void StopHotspot(HotspotSession session)
    {
        if (session.OfflineProcess != null)
        {
            StopOffline(session.OfflineProcess);
            return;
        }
        HotspotCommand("stop", session.Name, session.Password, session.UpstreamId, session.RestoreConfig, null);
    }

    private static Bitmap CreateWifiQr(string name, string password, bool controller)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(root, "wifi-qr.mjs");
        string nodePath = Path.Combine(root, "runtime", "node.exe");
        if (!File.Exists(script) || !File.Exists(nodePath)) return null;

        var info = new ProcessStartInfo(nodePath, "\"" + script + "\"" + (controller ? " --controller" : ""))
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        info.EnvironmentVariables["NODE_OPTIONS"] = "";
        info.EnvironmentVariables["NODE_PATH"] = "";
        using (var process = Process.Start(info))
        using (var stream = new MemoryStream())
        {
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(name ?? "")));
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(password ?? "")));
            process.StandardInput.Close();
            var errors = process.StandardError.ReadToEndAsync();
            process.StandardOutput.BaseStream.CopyTo(stream);
            process.WaitForExit();
            string error = "";
            try { error = errors.GetAwaiter().GetResult(); } catch { }
            if (process.ExitCode != 0) throw new Exception(error);
            stream.Position = 0;
            using (var image = Image.FromStream(stream))
            {
                return new Bitmap(image);
            }
        }
    }

    private static Dictionary<string, object> HotspotCommand(string action, string name, string password, string upstreamId, string restoreConfig, string band)
    {
        string script = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "hotspot.ps1");
        if (!File.Exists(script))
        {
            throw new Exception(T("Der Hotspot-Helfer (hotspot.ps1) fehlt. Bitte das vollständige ZIP entpacken.", "The hotspot helper (hotspot.ps1) is missing. Extract the complete ZIP."));
        }
        string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell", "v1.0", "powershell.exe");
        var info = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -File \"" + script + "\" -Action " + action)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        using (var process = Process.Start(info))
        {
            // Credentials stay on stdin, outside command lines and log files.
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(name ?? "")));
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(password ?? "")));
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(upstreamId ?? "")));
            process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(restoreConfig ?? "")));
            if (string.Equals(action, "start", StringComparison.OrdinalIgnoreCase))
            {
                process.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(band ?? "0")));
            }
            process.StandardInput.Close();
            var errorTask = process.StandardError.ReadToEndAsync();
            string output = process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            string error = "";
            try { error = errorTask.GetAwaiter().GetResult(); } catch { }
            if (string.IsNullOrWhiteSpace(output))
            {
                throw new Exception(T("Windows konnte den Hotspot-Helfer nicht ausführen. ", "Windows could not run the hotspot helper. ") + error);
            }
            var result = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(output.Trim());
            if (!result.ContainsKey("success") || !(bool)result["success"])
            {
                throw new Exception(result.ContainsKey("error") ? (string)result["error"] : T("Windows konnte den Hotspot nicht konfigurieren.", "Windows could not configure the hotspot."));
            }
            return result;
        }
    }

    private static string GetSetupStatusText(bool hotspotEnabled, int modeIndex)
    {
        if (!hotspotEnabled)
        {
            return T(
                "Nutze dein aktuelles Netzwerk oder erstelle einen Hotspot für Handys.\r\nWähle oben den passenden Netzwerkadapter für das beste Ergebnis.",
                "Use your current network, or create a hotspot for phones.\r\nPick the right network adapter above for best results.");
        }
        if (modeIndex == 1)
        {
            return T(
                "Offline-WLAN verbindet Handys direkt mit diesem PC (kein Internet).\r\nHinweis: Handys zeigen evtl. „Kein Internet — verbunden bleiben“ an.\r\nBitte auf dem Handy „Verbunden bleiben“ wählen. WLAN aktiviert lassen.",
                "Offline Wi-Fi connects phones directly to this PC (no internet).\r\nHint: Phones may warn \"No internet — stay connected\".\r\nChoose \"Stay connected\" on each phone. Keep Wi-Fi enabled.");
        }
        return T(
            "Windows-Mobiler-Hotspot teilt eine bestehende Internetverbindung.\r\nHotspot-Unterstützung und Gerätelimit hängen vom PC/Treiber ab.",
            "Windows Mobile hotspot shares an existing internet connection.\r\nHotspot support and the device limit depend on your PC/driver.");
    }

    private static bool ShowSetup(string nodePath, out HotspotSession session, out bool keepAwake, out string roomCode, out string selectedLanIp)
    {
        HotspotSession selected = null;
        List<NetworkOption> networkOptions = GetNetworkOptions();

        using (var window = new Form())
        using (var worker = new BackgroundWorker())
        {
            window.SuspendLayout();
            window.AutoScaleDimensions = new SizeF(96F, 96F);
            window.AutoScaleMode = AutoScaleMode.Dpi;
            window.Text = T("Open Party Lab · Netzwerkeinrichtung", "Open Party Lab · Network setup");
            window.FormBorderStyle = FormBorderStyle.FixedDialog;
            window.MaximizeBox = false;
            window.StartPosition = FormStartPosition.CenterScreen;

            var networkLabel = new Label
            {
                Text = T("Netzwerk (für bestehendes WLAN/LAN)", "Network (for existing Wi-Fi/LAN)"),
                Left = 20, Top = 12, Width = 500, Height = 18, UseMnemonic = false
            };
            var networkCombo = new ComboBox
            {
                Left = 20, Top = 31, Width = 500, DropDownStyle = ComboBoxStyle.DropDownList
            };
            if (networkOptions.Count > 0)
            {
                foreach (NetworkOption opt in networkOptions)
                {
                    networkCombo.Items.Add(opt);
                }
                networkCombo.SelectedIndex = 0;
            }
            else
            {
                networkCombo.Items.Add(T("Kein LAN/WLAN gefunden (localhost)", "No LAN/Wi-Fi found (localhost)"));
                networkCombo.SelectedIndex = 0;
            }

            var option = new CheckBox
            {
                Text = T("WLAN-Hotspot erstellen", "Create Wi-Fi hotspot"),
                Left = 20, Top = 63, Width = 500, Height = 24, Checked = false, UseMnemonic = false
            };

            var modeLabel = new Label
            {
                Text = T("Hotspot-Modus", "Hotspot mode"),
                Left = 20, Top = 92, Width = 500, Height = 18, UseMnemonic = false
            };
            var mode = new ComboBox
            {
                Left = 20, Top = 111, Width = 500, DropDownStyle = ComboBoxStyle.DropDownList, Enabled = false
            };
            mode.Items.AddRange(new object[]
            {
                T("Windows-Mobiler-Hotspot (Verbindung teilen)", "Windows Mobile hotspot (share a connection)"),
                T("Offline-WLAN (kein Internet erforderlich)", "Offline local Wi-Fi (no internet required)")
            });
            mode.SelectedIndex = 1;

            var bandLabel = new Label
            {
                Text = T("WLAN-Band (nur Windows-Mobiler-Hotspot)", "Wi-Fi band (Windows Mobile hotspot only)"),
                Left = 20, Top = 142, Width = 500, Height = 18, UseMnemonic = false
            };
            var bandCombo = new ComboBox
            {
                Left = 20, Top = 161, Width = 500, DropDownStyle = ComboBoxStyle.DropDownList, Enabled = false
            };
            bandCombo.Items.AddRange(new object[]
            {
                T("Auto (empfohlen)", "Auto (recommended)"),
                T("2,4 GHz (max. Kompatibilität)", "2.4 GHz (max compatibility)"),
                T("5 GHz (schneller / weniger Störungen)", "5 GHz (faster / less interference)")
            });
            bandCombo.SelectedIndex = 0;

            var nameLabel = new Label
            {
                Text = T("Netzwerkname", "Network name"),
                Left = 20, Top = 192, Width = 242, Height = 18, UseMnemonic = false
            };
            var name = new TextBox
            {
                Text = "Open-Party-Lab", Left = 20, Top = 211, Width = 242, Enabled = false
            };

            var passwordLabel = new Label
            {
                Text = T("Passwort", "Password"),
                Left = 278, Top = 192, Width = 242, Height = 18, UseMnemonic = false
            };
            var password = new TextBox
            {
                Text = Guid.NewGuid().ToString("N").Substring(0, 16), Left = 278, Top = 211, Width = 242, Enabled = false
            };

            var roomLabel = new Label
            {
                Text = T("Raumcode (4 Buchstaben oder Ziffern)", "Room code (4 letters or digits)"),
                Left = 20, Top = 242, Width = 500, Height = 18, UseMnemonic = false
            };
            var roomInput = new TextBox
            {
                Text = ReadRoomCode(), Left = 20, Top = 261, Width = 140, MaxLength = 4, CharacterCasing = CharacterCasing.Upper
            };

            var awakeOption = new CheckBox
            {
                Text = T("Laptop wach halten (Bildschirm bleibt an)", "Keep laptop awake while playing (screen stays on)"),
                Left = 20, Top = 292, Width = 500, Height = 24, Checked = true, UseMnemonic = false
            };

            var firewallLabel = new Label
            {
                Text = T("Firewall: Wird geprüft…", "Firewall: checking…"),
                Left = 20, Top = 322, Width = 280, Height = 34, TextAlign = ContentAlignment.MiddleLeft, UseMnemonic = false
            };
            var firewallBtn = new Button
            {
                Text = T("Firewall freigeben (Admin)", "Allow in Firewall (Admin)"),
                Left = 308, Top = 324, Width = 212, Height = 30, UseMnemonic = false
            };

            var status = new Label
            {
                Text = GetSetupStatusText(false, mode.SelectedIndex),
                Left = 20, Top = 364, Width = 500, Height = 68, UseMnemonic = false
            };

            var start = new Button
            {
                Text = T("Spiel starten", "Start game"),
                Left = 20, Top = 440, Width = 300, Height = 34, UseMnemonic = false
            };
            var cancel = new Button
            {
                Text = T("Abbrechen", "Cancel"),
                Left = 336, Top = 440, Width = 184, Height = 34, DialogResult = DialogResult.Cancel, UseMnemonic = false
            };

            window.Controls.AddRange(new Control[]
            {
                networkLabel, networkCombo,
                option,
                modeLabel, mode,
                bandLabel, bandCombo,
                nameLabel, name,
                passwordLabel, password,
                roomLabel, roomInput,
                awakeOption,
                firewallLabel, firewallBtn,
                status,
                start, cancel
            });
            window.ClientSize = new Size(540, 490);
            window.AcceptButton = start;
            window.CancelButton = cancel;
            window.ResumeLayout(false);

            Action refreshControls = delegate
            {
                bool hs = option.Checked;
                networkCombo.Enabled = !hs;
                mode.Enabled = hs;
                name.Enabled = hs;
                password.Enabled = hs;
                bandCombo.Enabled = hs && mode.SelectedIndex == 0;
                start.Text = hs ? T("Hotspot & Spiel starten", "Start hotspot & game") : T("Spiel starten", "Start game");
                status.Text = GetSetupStatusText(hs, mode.SelectedIndex);
                status.ForeColor = (hs && mode.SelectedIndex == 1) ? Color.FromArgb(140, 75, 0) : SystemColors.ControlText;
            };

            Action checkFirewallAsync = delegate
            {
                ThreadPool.QueueUserWorkItem(delegate
                {
                    FirewallState state = CheckFirewallRule(nodePath);
                    try
                    {
                        if (!window.IsDisposed && window.IsHandleCreated)
                        {
                            window.BeginInvoke(new MethodInvoker(delegate
                            {
                                if (window.IsDisposed) return;
                                firewallLabel.Text = FormatFirewallStatus(state);
                                if (state == FirewallState.Allowed) firewallLabel.ForeColor = Color.FromArgb(0, 110, 40);
                                else if (state == FirewallState.Missing) firewallLabel.ForeColor = Color.FromArgb(150, 70, 0);
                                else firewallLabel.ForeColor = SystemColors.ControlText;
                            }));
                        }
                    }
                    catch { }
                });
            };

            window.Shown += delegate
            {
                checkFirewallAsync();
            };

            option.CheckedChanged += delegate { refreshControls(); };
            mode.SelectedIndexChanged += delegate { refreshControls(); };

            firewallBtn.Click += delegate
            {
                if (!File.Exists(nodePath))
                {
                    MessageBox.Show(
                        T("Das portable Paket ist unvollständig (node.exe fehlt).", "The portable package is incomplete (node.exe is missing)."),
                        "Open Party Lab",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }
                firewallBtn.Enabled = false;
                firewallLabel.ForeColor = SystemColors.ControlText;
                firewallLabel.Text = T("Firewall: Warte auf Freigabe…", "Firewall: waiting for approval…");
                string err;
                bool ok = AllowFirewallRule(nodePath, out err);
                firewallBtn.Enabled = true;
                if (!ok && !string.IsNullOrEmpty(err))
                {
                    SafeAppendLog("Firewall rule error: " + err);
                    MessageBox.Show(err, "Open Party Lab", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
                checkFirewallAsync();
            };

            window.FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                if (worker.IsBusy) e.Cancel = true;
            };

            worker.DoWork += delegate(object sender, DoWorkEventArgs e)
            {
                var settings = (string[])e.Argument;
                string hsName = settings[0];
                string hsPassword = settings[1];
                string hsMode = settings[2];
                string hsBand = settings[3];
                Bitmap qr = null;
                HotspotSession createdSession = null;
                try
                {
                    if (hsMode == "offline")
                    {
                        createdSession = StartOffline(hsName, hsPassword);
                    }
                    else
                    {
                        createdSession = CreateSession(hsName, hsPassword, "mobile", hsBand, HotspotCommand("start", hsName, hsPassword, "", "", hsBand));
                    }
                    try
                    {
                        qr = CreateWifiQr(createdSession.Name, hsPassword, false);
                    }
                    catch (Exception qrErr)
                    {
                        SafeAppendLog("Wi-Fi QR generation failed: " + qrErr.Message);
                        qr = null;
                    }
                    createdSession.WifiQr = qr;
                    e.Result = createdSession;
                }
                catch
                {
                    if (qr != null) qr.Dispose();
                    if (createdSession != null)
                    {
                        try { StopHotspot(createdSession); } catch { }
                    }
                    throw;
                }
            };

            worker.RunWorkerCompleted += delegate(object sender, RunWorkerCompletedEventArgs e)
            {
                option.Enabled = roomInput.Enabled = awakeOption.Enabled = firewallBtn.Enabled = start.Enabled = cancel.Enabled = true;
                refreshControls();
                if (e.Error != null)
                {
                    status.ForeColor = Color.FromArgb(160, 0, 0);
                    status.Text = T(
                        "Hotspot-Einrichtung fehlgeschlagen. Du kannst es erneut versuchen oder dein aktuelles Netzwerk nutzen.",
                        "Hotspot setup failed. You can retry or use your current network.");
                    MessageBox.Show(e.Error.Message, T("Hotspot nicht verfügbar", "Hotspot unavailable"), MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                selected = (HotspotSession)e.Result;
                window.DialogResult = DialogResult.OK;
                window.Close();
            };

            start.Click += delegate
            {
                string code = roomInput.Text.Trim().ToUpperInvariant();
                if (!IsRoomCode(code))
                {
                    MessageBox.Show(
                        T("Bitte genau 4 Buchstaben (A-Z) oder Ziffern (0-9) als Raumcode verwenden.", "Use exactly 4 letters (A-Z) or digits (0-9) for the room code."),
                        T("Raumcode", "Room code"));
                    return;
                }
                if (!option.Checked)
                {
                    window.DialogResult = DialogResult.OK;
                    window.Close();
                    return;
                }
                string networkName = name.Text.Trim();
                int nameBytes = Encoding.UTF8.GetByteCount(networkName);
                if (nameBytes < 1 || nameBytes > 32 || password.Text.Length < 8 || password.Text.Length > 63)
                {
                    MessageBox.Show(
                        T("Verwende einen Netzwerknamen mit 1–32 UTF-8-Bytes und ein Passwort mit 8–63 druckbaren ASCII-Zeichen.", "Use a network name of 1–32 UTF-8 bytes and a password of 8–63 printable ASCII characters."),
                        T("Hotspot-Einstellungen", "Hotspot settings"));
                    return;
                }

                string selectedMode = mode.SelectedIndex == 1 ? "offline" : "mobile";
                string selectedBand = bandCombo.SelectedIndex == 1 ? "1" : (bandCombo.SelectedIndex == 2 ? "2" : "0");

                option.Enabled = networkCombo.Enabled = mode.Enabled = bandCombo.Enabled = roomInput.Enabled = awakeOption.Enabled = name.Enabled = password.Enabled = firewallBtn.Enabled = start.Enabled = cancel.Enabled = false;
                status.ForeColor = SystemColors.ControlText;
                status.Text = T("Hotspot wird gestartet. Bitte warten…", "Starting Windows hotspot. Please wait…");
                worker.RunWorkerAsync(new string[] { networkName, password.Text, selectedMode, selectedBand });
            };

            bool accepted = window.ShowDialog() == DialogResult.OK;
            session = selected;
            keepAwake = accepted && awakeOption.Checked;
            roomCode = roomInput.Text.Trim().ToUpperInvariant();
            selectedLanIp = null;
            if (accepted && networkOptions.Count > 0 && networkCombo.SelectedIndex >= 0 && networkCombo.SelectedIndex < networkOptions.Count)
            {
                selectedLanIp = networkOptions[networkCombo.SelectedIndex].IpAddress;
            }
            return accepted;
        }
    }

    private static bool ProbeServerHealth(int port)
    {
        try
        {
            var request = WebRequest.CreateHttp("http://127.0.0.1:" + port + "/health");
            request.Proxy = null;
            request.Timeout = 250;
            using (request.GetResponse())
            {
                return true;
            }
        }
        catch
        {
            return false;
        }
    }

    private static bool WaitForServerReady(Process server, int port, bool checkOnly, out bool userCanceled)
    {
        userCanceled = false;
        int attempt = 0;

        // Fast silent phase so SSD launches do not flicker a progress dialog.
        int initialLimit = checkOnly ? StartupMaxAttempts : StartupSilentAttempts;
        for (; attempt < initialLimit && !server.HasExited; attempt++)
        {
            if (ProbeServerHealth(port)) return true;
            Thread.Sleep(StartupPollDelayMs);
        }

        if (checkOnly || server.HasExited)
        {
            return false;
        }

        bool ready = false;
        bool canceled = false;
        int startAttempt = attempt;

        using (var progressForm = new Form())
        using (var worker = new BackgroundWorker())
        {
            progressForm.SuspendLayout();
            progressForm.AutoScaleDimensions = new SizeF(96F, 96F);
            progressForm.AutoScaleMode = AutoScaleMode.Dpi;
            progressForm.Text = "Open Party Lab";
            progressForm.FormBorderStyle = FormBorderStyle.FixedDialog;
            progressForm.MaximizeBox = false;
            progressForm.MinimizeBox = false;
            progressForm.StartPosition = FormStartPosition.CenterScreen;

            var statusLabel = new Label
            {
                Text = T(
                    "Server startet…\r\n(Ein Kaltstart vom USB-Stick kann bis zu 30 Sekunden dauern.)",
                    "Starting server…\r\n(A cold start from USB can take up to 30 seconds.)"),
                Left = 20, Top = 18, Width = 380, Height = 46, UseMnemonic = false
            };
            var progressBar = new ProgressBar
            {
                Left = 20, Top = 72, Width = 380, Height = 20, Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 30
            };
            var elapsedLabel = new Label
            {
                Text = "",
                Left = 20, Top = 100, Width = 260, Height = 20, UseMnemonic = false
            };
            var cancelBtn = new Button
            {
                Text = T("Abbrechen", "Cancel"),
                Left = 290, Top = 96, Width = 110, Height = 28, UseMnemonic = false
            };
            cancelBtn.Click += delegate
            {
                canceled = true;
                cancelBtn.Enabled = false;
                statusLabel.Text = T("Start wird abgebrochen…", "Canceling startup…");
            };

            progressForm.Controls.AddRange(new Control[] { statusLabel, progressBar, elapsedLabel, cancelBtn });
            progressForm.ClientSize = new Size(420, 138);
            progressForm.ResumeLayout(false);

            worker.WorkerReportsProgress = true;
            progressForm.FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                if (worker.IsBusy)
                {
                    canceled = true;
                    e.Cancel = true;
                }
            };

            worker.DoWork += delegate
            {
                for (int i = startAttempt; i < StartupMaxAttempts && !server.HasExited && !canceled; i++)
                {
                    if (ProbeServerHealth(port))
                    {
                        ready = true;
                        return;
                    }
                    if (i % 6 == 0)
                    {
                        worker.ReportProgress(i);
                    }
                    Thread.Sleep(StartupPollDelayMs);
                }
            };

            worker.ProgressChanged += delegate(object sender, ProgressChangedEventArgs e)
            {
                if (progressForm.IsDisposed) return;
                int seconds = (int)Math.Round(e.ProgressPercentage * (StartupPollDelayMs / 1000.0));
                elapsedLabel.Text = T("Vergangene Zeit: ", "Elapsed: ") + seconds + " s";
            };

            worker.RunWorkerCompleted += delegate
            {
                if (!progressForm.IsDisposed)
                {
                    progressForm.Close();
                }
            };

            progressForm.Shown += delegate
            {
                worker.RunWorkerAsync();
            };

            progressForm.ShowDialog();
        }

        userCanceled = canceled && !ready;
        return ready;
    }

    private static int FindAvailablePort()
    {
        for (int port = 3000; port <= 3099; port++)
        {
            var probe = new TcpListener(IPAddress.Any, port);
            probe.Server.ExclusiveAddressUse = true;
            try
            {
                probe.Start();
                return port;
            }
            catch (SocketException)
            {
                // Try the next port.
            }
            finally
            {
                probe.Stop();
            }
        }
        throw new Exception(T(
            "Kein freier Port zwischen 3000 und 3099. Bitte eine andere Anwendung schließen und erneut versuchen.",
            "No available port between 3000 and 3099. Close another application and try again."));
    }

    private static int Run(bool checkOnly)
    {
        HotspotSession session = null;
        bool keepAwake = false;
        string roomCode = ReadRoomCode();
        string selectedLanIp = FindLanIPv4();
        string nodePath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime", "node.exe");
        uint previousExecutionState = 0;

        if (!checkOnly)
        {
            if (!ShowSetup(nodePath, out session, out keepAwake, out roomCode, out selectedLanIp))
            {
                return 0;
            }
        }

        try
        {
            if (keepAwake)
            {
                // This request belongs to the main/UI thread. Restore it on the same thread.
                previousExecutionState = SetThreadExecutionState(ExecutionContinuous | ExecutionSystemRequired | ExecutionDisplayRequired);
                if (previousExecutionState == 0)
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), T("Windows konnte den Wachhalte-Modus nicht aktivieren.", "Windows could not enable keep-awake mode."));
                }
            }
            if (!checkOnly)
            {
                TryWriteRoomCode(roomCode);
            }
            return RunServer(checkOnly, session, keepAwake, roomCode, selectedLanIp);
        }
        finally
        {
            if (previousExecutionState != 0)
            {
                SetThreadExecutionState(previousExecutionState | ExecutionContinuous);
            }
            if (session != null)
            {
                try
                {
                    StopHotspot(session);
                }
                catch (Exception error)
                {
                    SafeAppendLog("Hotspot cleanup error: " + error.Message);
                    MessageBox.Show(
                        T(
                            "Das Spiel wurde beendet, aber der Hotspot konnte nicht gestoppt werden. Bitte in den Windows-Einstellungen für Mobiler Hotspot ausschalten.\r\n\r\n",
                            "The game stopped, but the hotspot could not be stopped. Turn it off in Windows Mobile hotspot settings.\r\n\r\n") + error.Message,
                        T("Hotspot-Bereinigung", "Hotspot cleanup"),
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning);
                }
                finally
                {
                    if (session.WifiQr != null) session.WifiQr.Dispose();
                }
            }
        }
    }

    private static int HotspotSmoke()
    {
        string name = "OpenPartyLab-Test-" + Guid.NewGuid().ToString("N").Substring(0, 8);
        string password = Guid.NewGuid().ToString("N").Substring(0, 16);
        var session = CreateSession(name, password, "mobile", "0", HotspotCommand("start", name, password, "", "", "0"));
        int exit;
        try
        {
            exit = RunServer(true, session, false, "PART", session.Address);
        }
        finally
        {
            StopHotspot(session);
        }
        SafeWriteReportFile(
            "hotspot-check.json",
            new JavaScriptSerializer().Serialize(new { success = exit == 0, address = session.Address, maxClients = session.MaxClients, cleanup = true }));
        return exit;
    }

    private static int RunServer(bool checkOnly, HotspotSession session, bool keepAwake, string roomCode, string selectedLanIp)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string nodePath = Path.Combine(root, "runtime", "node.exe");
        string appRoot = Path.Combine(root, "app");
        string serverPath = Path.Combine(appRoot, "server", "main.js");
        string logDisplayPath = GetLogDisplayPath();
        string lanIp = session == null ? selectedLanIp : session.Address;
        string publicHost = string.IsNullOrEmpty(lanIp) ? "127.0.0.1" : lanIp;

        if (!File.Exists(nodePath) || !File.Exists(serverPath))
        {
            throw new Exception(T(
                "Das portable Paket ist unvollständig. Bitte das vollständige ZIP vor dem Start entpacken.",
                "The portable package is incomplete. Please extract the complete ZIP before starting Open Party Lab."));
        }

        // Do not mistake another service's /health response for our own server.
        int port = FindAvailablePort();
        string origin = "http://" + publicHost + ":" + port + "/";
        string hostUrl = origin + "?room=" + Uri.EscapeDataString(roomCode);
        string controllerOrigin = origin + "controller/";
        string controllerUrl = controllerOrigin + "#join?room=" + Uri.EscapeDataString(roomCode);

        var startInfo = new ProcessStartInfo(nodePath, "\"" + serverPath + "\"")
        {
            WorkingDirectory = appRoot,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        startInfo.EnvironmentVariables["NODE_ENV"] = "production";
        startInfo.EnvironmentVariables["PORT"] = port.ToString();
        startInfo.EnvironmentVariables["HOST"] = "0.0.0.0";
        startInfo.EnvironmentVariables["RENDER"] = "false";
        startInfo.EnvironmentVariables["RENDER_EXTERNAL_URL"] = "";
        startInfo.EnvironmentVariables["NODE_OPTIONS"] = "";
        startInfo.EnvironmentVariables["NODE_PATH"] = "";
        startInfo.EnvironmentVariables["OPEN_PARTY_LAB_WEB_ROOT"] = Path.Combine(appRoot, "web");
        startInfo.EnvironmentVariables["PUBLIC_CONTROLLER_ORIGIN"] = controllerOrigin;
        startInfo.EnvironmentVariables["PRIMARY_ROOM_CODE"] = roomCode;

        if (session != null)
        {
            startInfo.EnvironmentVariables["OPEN_PARTY_LAB_HOTSPOT_SSID"] = session.Name ?? "";
            startInfo.EnvironmentVariables["OPEN_PARTY_LAB_HOTSPOT_PASSWORD"] = session.Password ?? "";
            startInfo.EnvironmentVariables["OPEN_PARTY_LAB_HOTSPOT_MODE"] = string.IsNullOrEmpty(session.Mode) ? "mobile" : session.Mode;
            startInfo.EnvironmentVariables["OPEN_PARTY_LAB_HOTSPOT_MAX_CLIENTS"] = session.MaxClients.ToString();
        }

        using (var log = OpenServerLog())
        using (var server = new Process { StartInfo = startInfo, EnableRaisingEvents = true })
        {
            SafeWriteLine(log, "--- Open Party Lab start " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " ---");
            SafeWriteLine(log, "Host URL: " + hostUrl);
            SafeWriteLine(log, "Controller URL: " + controllerOrigin);
            if (session != null)
            {
                SafeWriteLine(log, "Hotspot mode: " + (session.Mode ?? "mobile") + " | SSID: " + (session.Name ?? "") + " | Band: " + (session.Band ?? "0"));
            }

            server.OutputDataReceived += delegate(object sender, DataReceivedEventArgs args)
            {
                SafeWriteLine(log, args.Data);
            };
            server.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs args)
            {
                SafeWriteLine(log, args.Data);
            };

            server.Start();
            try
            {
                server.BeginOutputReadLine();
                server.BeginErrorReadLine();

                bool userCanceled;
                bool ready = WaitForServerReady(server, port, checkOnly, out userCanceled);
                if (userCanceled)
                {
                    return 0;
                }

                if (!ready)
                {
                    throw new Exception(T(
                        "Open Party Lab konnte nicht gestartet werden. Prüfe das Log für den genauen Serverfehler:\r\n",
                        "Open Party Lab could not start. Check the log for the exact server error:\r\n") + logDisplayPath);
                }

                if (checkOnly) return 0;

                if (string.IsNullOrEmpty(lanIp))
                {
                    MessageBox.Show(
                        T(
                            "Keine private LAN-IPv4-Adresse gefunden. Open Party Lab nutzt localhost, daher können sich Handys erst verbinden, wenn der PC mit einem LAN oder WLAN verbunden ist.",
                            "No private LAN IPv4 address was detected. Open Party Lab will use localhost, so phone controllers cannot connect until the computer is connected to a LAN or Wi-Fi network."),
                        "Open Party Lab",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning);
                }

                Bitmap controllerQr = null;
                try
                {
                    controllerQr = CreateWifiQr(controllerUrl, "", true);
                }
                catch (Exception qrErr)
                {
                    SafeWriteLine(log, "Controller QR generation failed: " + qrErr.Message);
                    controllerQr = null;
                }

                try
                {
                    using (var window = new Form())
                    using (var timer = new System.Windows.Forms.Timer { Interval = 1000 })
                    {
                        window.SuspendLayout();
                        window.AutoScaleDimensions = new SizeF(96F, 96F);
                        window.AutoScaleMode = AutoScaleMode.Dpi;
                        window.Text = keepAwake
                            ? T("Open Party Lab · Wach halten: an", "Open Party Lab · Keep awake: on")
                            : "Open Party Lab";

                        bool showWifi = session != null && session.WifiQr != null;
                        bool showControllerQr = controllerQr != null;
                        int middleWidth = 410;
                        int middle = showWifi ? 300 : 20;
                        int controllerLeft = middle + middleWidth + 20;
                        int clientWidth = showControllerQr ? (controllerLeft + 260 + 20) : (middle + middleWidth + 20);

                        window.FormBorderStyle = FormBorderStyle.FixedDialog;
                        window.MaximizeBox = false;
                        window.StartPosition = FormStartPosition.CenterScreen;

                        string infoText;
                        if (session == null)
                        {
                            infoText = T("Open Party Lab läuft.", "Open Party Lab is running.") + "\r\n\r\n" +
                                       T("Raumcode: ", "Room code: ") + roomCode + "\r\n" +
                                       T("Laptop wach halten: ", "Keep laptop awake: ") + (keepAwake ? T("an", "on") : T("aus", "off")) + "\r\n\r\n" +
                                       T("Handys: mit demselben WLAN verbinden.\r\nAdresse: ", "Phones: connect to the same Wi-Fi.\r\nAddress: ") + publicHost + ":" + port;
                        }
                        else if (string.Equals(session.Mode, "offline", StringComparison.OrdinalIgnoreCase))
                        {
                            infoText = T("Open Party Lab läuft.", "Open Party Lab is running.") + "\r\n\r\n" +
                                       T("Raumcode: ", "Room code: ") + roomCode + "\r\n" +
                                       T("Laptop wach halten: ", "Keep laptop awake: ") + (keepAwake ? T("an", "on") : T("aus", "off")) + "\r\n\r\n" +
                                       T("WLAN: ", "Wi-Fi: ") + session.Name + "\r\n" +
                                       T("Passwort: ", "Password: ") + session.Password + "\r\n" +
                                       T("Offline-WLAN · kein Internet.\r\nWenn das Handy „Kein Internet“ meldet, „Verbunden bleiben“ wählen.", "Offline local Wi-Fi · no internet.\r\nIf a phone warns \"No internet\", choose \"Stay connected\".");
                        }
                        else
                        {
                            infoText = T("Open Party Lab läuft.", "Open Party Lab is running.") + "\r\n\r\n" +
                                       T("Raumcode: ", "Room code: ") + roomCode + "\r\n" +
                                       T("Laptop wach halten: ", "Keep laptop awake: ") + (keepAwake ? T("an", "on") : T("aus", "off")) + "\r\n\r\n" +
                                       T("WLAN: ", "Wi-Fi: ") + session.Name + "\r\n" +
                                       T("Passwort: ", "Password: ") + session.Password + "\r\n" +
                                       (session.MaxClients > 0
                                           ? T("Windows-Hotspot-Limit: ", "Windows hotspot limit: ") + session.MaxClients + T(" Geräte", " devices")
                                           : T("Windows-Mobiler-Hotspot aktiv", "Windows Mobile hotspot active"));
                        }

                        var label = new Label
                        {
                            Text = infoText,
                            Left = middle, Top = 20, Width = middleWidth, Height = 206, UseMnemonic = false
                        };
                        var controllerLink = new LinkLabel
                        {
                            Text = controllerUrl,
                            Left = middle, Top = 232, Width = middleWidth, Height = 46, UseMnemonic = false
                        };
                        controllerLink.LinkClicked += delegate { SafeShellOpen(controllerUrl); };

                        var instruction = new Label
                        {
                            Text = session == null
                                ? T("Schließe dieses Fenster, um das Spiel zu beenden.", "Close this window to stop the game.")
                                : T("Schließe dieses Fenster, um Spiel und Hotspot zu beenden.", "Close this window to stop the game and hotspot."),
                            Left = middle, Top = 286, Width = middleWidth, Height = 40, UseMnemonic = false
                        };

                        var open = new Button
                        {
                            Text = T("Host öffnen", "Open host"),
                            Left = middle, Top = 340, Width = 134, Height = 34, UseMnemonic = false
                        };
                        open.Click += delegate { SafeShellOpen(hostUrl); };

                        var openLog = new Button
                        {
                            Text = T("Log öffnen", "Open log"),
                            Left = middle + 144, Top = 340, Width = 126, Height = 34, UseMnemonic = false
                        };
                        openLog.Click += delegate
                        {
                            string path = GetLogPath();
                            if (string.IsNullOrEmpty(path) || !File.Exists(path))
                            {
                                MessageBox.Show(
                                    T("Log-Datei wurde noch nicht gefunden:\r\n", "Log file was not found yet:\r\n") + logDisplayPath,
                                    "Open Party Lab",
                                    MessageBoxButtons.OK,
                                    MessageBoxIcon.Information);
                                return;
                            }
                            SafeShellOpen(path);
                        };

                        var stop = new Button
                        {
                            Text = T("Beenden", "Stop"),
                            Left = middle + 280, Top = 340, Width = 130, Height = 34, UseMnemonic = false
                        };
                        stop.Click += delegate { window.Close(); };

                        window.Controls.AddRange(new Control[] { label, controllerLink, instruction, open, openLog, stop });

                        if (showWifi)
                        {
                            window.Controls.Add(new Label
                            {
                                Text = T("1. WLAN beitreten", "1. Join Wi-Fi"),
                                Left = 20, Top = 20, Width = 260, Height = 24, UseMnemonic = false
                            });
                            window.Controls.Add(new PictureBox
                            {
                                Image = session.WifiQr,
                                SizeMode = PictureBoxSizeMode.Zoom,
                                BackColor = Color.White,
                                Left = 20, Top = 54, Width = 260, Height = 260
                            });
                        }

                        if (showControllerQr)
                        {
                            window.Controls.Add(new Label
                            {
                                Text = (showWifi ? "2. " : "") + T("Controller verbinden", "Connect controller"),
                                Left = controllerLeft, Top = 20, Width = 260, Height = 24, UseMnemonic = false
                            });
                            window.Controls.Add(new PictureBox
                            {
                                Image = controllerQr,
                                SizeMode = PictureBoxSizeMode.Zoom,
                                BackColor = Color.White,
                                Left = controllerLeft, Top = 54, Width = 260, Height = 260
                            });
                        }

                        window.ClientSize = new Size(clientWidth, 396);
                        window.ResumeLayout(false);

                        timer.Tick += delegate
                        {
                            if (session != null && session.OfflineProcess != null && session.OfflineProcess.HasExited)
                            {
                                timer.Stop();
                                MessageBox.Show(
                                    T("Der Offline-Hotspot wurde beendet. Bitte WLAN-Adapter prüfen und neu starten.", "The offline hotspot stopped. Check your Wi-Fi adapter and restart the launcher."),
                                    "Open Party Lab");
                                window.Close();
                                return;
                            }
                            if (server.HasExited)
                            {
                                timer.Stop();
                                MessageBox.Show(
                                    T("Der Server wurde beendet. Prüfe das Log:\r\n", "The server stopped. Check the log:\r\n") + logDisplayPath,
                                    "Open Party Lab");
                                window.Close();
                            }
                        };
                        timer.Start();
                        SafeShellOpen(hostUrl);
                        Application.Run(window);
                        return server.HasExited ? server.ExitCode : 0;
                    }
                }
                finally
                {
                    if (controllerQr != null) controllerQr.Dispose();
                }
            }
            finally
            {
                try
                {
                    if (!server.HasExited)
                    {
                        server.Kill();
                        server.WaitForExit();
                    }
                }
                catch { }
            }
        }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        try { SetProcessDPIAware(); } catch { }
        _logPath = ResolveLogPath();

        bool checkOnly = Array.IndexOf(args, "--check") >= 0;
        bool hotspotCheck = Array.IndexOf(args, "--hotspot-check") >= 0;
        bool hotspotSmoke = Array.IndexOf(args, "--hotspot-smoke") >= 0;

        if (!checkOnly && !hotspotCheck && !hotspotSmoke)
        {
            try { Application.EnableVisualStyles(); } catch { }
        }

        try
        {
            if (hotspotCheck)
            {
                var result = HotspotCommand("check", null, null, null, null, null);
                SafeWriteReportFile("hotspot-check.json", new JavaScriptSerializer().Serialize(result));
                return 0;
            }
            using (var singleInstance = new Mutex(false, "Local\\OpenPartyLabPortable"))
            {
                if (!singleInstance.WaitOne(0))
                {
                    throw new Exception(T(
                        "Open Party Lab läuft bereits. Bitte das vorhandene Fenster schließen, bevor du es erneut startest.",
                        "Open Party Lab is already running. Close its launcher window before starting again."));
                }
                try
                {
                    return hotspotSmoke ? HotspotSmoke() : Run(checkOnly);
                }
                finally
                {
                    singleInstance.ReleaseMutex();
                }
            }
        }
        catch (Exception error)
        {
            SafeAppendLog(error.Message);
            if (!checkOnly && !hotspotSmoke && !hotspotCheck)
            {
                MessageBox.Show(error.Message, "Open Party Lab", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            return 1;
        }
    }
}
