using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using Windows.Devices.Enumeration;
using Windows.Devices.WiFiDirect;
using Windows.Networking.Sockets;
using Windows.Storage.Streams;
using Windows.Networking;

namespace ChatApp2.WifiDirect;

public sealed class NearbyDevice
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "Nearby PC";
}

public sealed record ChatLine(string Header, string Body);
public sealed record IncomingFile(string Name, byte[] Data);

internal sealed class WirePacket
{
    public string Type { get; set; } = "";
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Text { get; set; } = "";
    public string FileName { get; set; } = "";
    public string Data { get; set; } = "";
}

internal sealed class PeerConnection : IDisposable
{
    private readonly StreamSocket socket;
    private readonly IDisposable? keepAlive;
    private readonly DataReader reader;
    private readonly DataWriter writer;
    private readonly SemaphoreSlim writeLock = new(1, 1);
    private bool closed;

    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string Name { get; set; } = "Nearby PC";
    public event Action<PeerConnection, WirePacket>? PacketReceived;
    public event Action<PeerConnection>? Closed;

    public PeerConnection(StreamSocket stream, IDisposable? keepAlive = null)
    {
        socket = stream;
        this.keepAlive = keepAlive;
        reader = new DataReader(stream.InputStream) { InputStreamOptions = InputStreamOptions.Partial };
        writer = new DataWriter(stream.OutputStream) { UnicodeEncoding = UnicodeEncoding.Utf8 };
    }

    public void Start() => _ = ReadLoopAsync();

    public async Task SendAsync(WirePacket packet)
    {
        if (closed) return;
        var bytes = JsonSerializer.SerializeToUtf8Bytes(packet);
        if (bytes.Length > 12 * 1024 * 1024) throw new InvalidOperationException("Message is too large.");
        await writeLock.WaitAsync();
        try
        {
            if (closed) return;
            writer.WriteInt32(bytes.Length);
            writer.WriteBytes(bytes);
            await writer.StoreAsync();
            await writer.FlushAsync();
        }
        finally
        {
            writeLock.Release();
        }
    }

    private async Task ReadLoopAsync()
    {
        try
        {
            while (!closed)
            {
                var headerBytes = await reader.LoadAsync(4);
                if (headerBytes < 4) break;
                var length = reader.ReadInt32();
                if (length < 1 || length > 12 * 1024 * 1024) break;
                var loaded = await reader.LoadAsync((uint)length);
                if (loaded < (uint)length) break;
                var bytes = new byte[length];
                reader.ReadBytes(bytes);
                var packet = JsonSerializer.Deserialize<WirePacket>(bytes);
                if (packet != null) PacketReceived?.Invoke(this, packet);
            }
        }
        catch { }
        finally
        {
            Close();
        }
    }

    private void Close()
    {
        if (closed) return;
        closed = true;
        try { reader.Dispose(); } catch { }
        try { writer.Dispose(); } catch { }
        try { socket.Dispose(); } catch { }
        try { keepAlive?.Dispose(); } catch { }
        Closed?.Invoke(this);
    }

    public void Dispose() => Close();
}

public sealed class WifiDirectRoom : IDisposable
{
    private const string Port = "48765";
    private const int MaxFileBytes = 10 * 1024 * 1024;
    private readonly string localId = Guid.NewGuid().ToString("N");
    private readonly string localName = Environment.MachineName;
    private readonly Dictionary<string, DeviceInformation> discovered = new();
    private readonly Dictionary<StreamSocketListener, WiFiDirectDevice> pending = new();
    private readonly List<PeerConnection> peers = new();
    private readonly object peerLock = new();
    private DeviceWatcher? watcher;
    private WiFiDirectAdvertisementPublisher? publisher;
    private WiFiDirectConnectionListener? connectionListener;
    private PeerConnection? hostConnection;
    private WiFiDirectDevice? clientDevice;
    private bool isHost;

    public event Action<string>? Log;
    public event Action<NearbyDevice[]>? DevicesChanged;
    public event Action<ChatLine>? MessageReceived;
    public event Action<IncomingFile>? FileReceived;
    public event Action<int>? PeerCountChanged;

    public async Task StartHostingAsync()
    {
        if (publisher != null) return;
        try
        {
            connectionListener = new WiFiDirectConnectionListener();
            connectionListener.ConnectionRequested += OnConnectionRequested;
            publisher = new WiFiDirectAdvertisementPublisher();
            publisher.Advertisement.IsAutonomousGroupOwnerEnabled = true;
            publisher.Advertisement.ListenStateDiscoverability = WiFiDirectAdvertisementListenStateDiscoverability.Normal;
            publisher.StatusChanged += (_, e) =>
            {
                Log?.Invoke("Wi-Fi Direct room: " + e.Status + (e.Error == WiFiDirectError.Success ? "" : " · " + e.Error));
            };
            publisher.Start();
            isHost = true;
            Log?.Invoke("Starting nearby room. Approve Windows pairing requests when they appear.");
            await Task.Delay(250);
            if (publisher.Status == WiFiDirectAdvertisementPublisherStatus.Aborted)
                throw new InvalidOperationException("Windows could not start Wi-Fi Direct. Check that Wi-Fi is enabled and the adapter supports Wi-Fi Direct.");
        }
        catch (Exception ex)
        {
            StopHosting();
            Log?.Invoke("Could not start Wi-Fi Direct: " + ex.Message);
            throw;
        }
    }

    public void StartDiscovery()
    {
        if (watcher?.Status == DeviceWatcherStatus.Started) return;
        discovered.Clear();
        watcher = DeviceInformation.CreateWatcher(
            WiFiDirectDevice.GetDeviceSelector(WiFiDirectDeviceSelectorType.AssociationEndpoint),
            new[] { "System.Devices.Aep.CanPair", "System.Devices.Aep.IsPaired", "System.Devices.WiFiDirect.InformationElements" },
            DeviceInformationKind.AssociationEndpoint);
        watcher.Added += (_, info) =>
        {
            lock (discovered) discovered[info.Id] = info;
            PublishDevices();
        };
        watcher.Updated += (_, update) =>
        {
            lock (discovered)
            {
                if (discovered.TryGetValue(update.Id, out var old))
                    discovered[update.Id] = old;
            }
            PublishDevices();
        };
        watcher.Removed += (_, update) =>
        {
            lock (discovered) discovered.Remove(update.Id);
            PublishDevices();
        };
        watcher.EnumerationCompleted += (_, _) => PublishDevices();
        watcher.Start();
        Log?.Invoke("Searching for nearby Wi-Fi Direct PCs…");
    }

    private void PublishDevices()
    {
        NearbyDevice[] result;
        lock (discovered)
            result = discovered.Values
                .Where(d => !string.IsNullOrWhiteSpace(d.Id))
                .Select(d => new NearbyDevice { Id = d.Id, Name = string.IsNullOrWhiteSpace(d.Name) ? "Nearby PC" : d.Name })
                .OrderBy(d => d.Name)
                .ToArray();
        DevicesChanged?.Invoke(result);
    }

    public async Task ConnectAsync(NearbyDevice target)
    {
        if (isHost) throw new InvalidOperationException("This PC is currently hosting the nearby room.");
        if (hostConnection != null) throw new InvalidOperationException("Already connected to a room.");
        DeviceInformation? info;
        lock (discovered) discovered.TryGetValue(target.Id, out info);
        info ??= await DeviceInformation.CreateFromIdAsync(target.Id);
        if (info == null) throw new InvalidOperationException("The selected device is no longer available.");

        Log?.Invoke("Requesting Wi-Fi Direct connection to " + target.Name + "…");
        if (!info.Pairing.IsPaired)
        {
            var pairing = await info.Pairing.PairAsync();
            if (pairing.Status != DevicePairingResultStatus.Paired &&
                pairing.Status != DevicePairingResultStatus.AlreadyPaired)
                throw new InvalidOperationException("Windows pairing was not completed: " + pairing.Status);
        }

        var device = await WiFiDirectDevice.FromIdAsync(info.Id);
        if (device == null) throw new InvalidOperationException("Windows could not open the Wi-Fi Direct device.");
        var endpoint = device.GetConnectionEndpointPairs().FirstOrDefault();
        if (endpoint == null)
        {
            device.Dispose();
            throw new InvalidOperationException("Windows did not provide a Wi-Fi Direct network endpoint.");
        }

        var socket = new StreamSocket();
        try
        {
            clientDevice = device;
            await socket.ConnectAsync(endpoint.RemoteHostName, Port);
            var connection = new PeerConnection(socket, device) { Name = target.Name };
            hostConnection = connection;
            connection.PacketReceived += OnClientPacket;
            connection.Closed += OnPeerClosed;
            connection.Start();
            await connection.SendAsync(new WirePacket { Type = "hello", Id = localId, Name = localName });
            Log?.Invoke("Connected directly to " + target.Name + ".");
            PeerCountChanged?.Invoke(1);
        }
        catch
        {
            socket.Dispose();
            try { device.Dispose(); } catch { }
            clientDevice = null;
            throw;
        }
    }

    private async void OnConnectionRequested(WiFiDirectConnectionListener sender, WiFiDirectConnectionRequestedEventArgs args)
    {
        var request = args.GetConnectionRequest();
        try
        {
            var info = request.DeviceInformation;
            if (!info.Pairing.IsPaired)
            {
                var pairing = await Application.Current.Dispatcher.InvokeAsync(
                    async () => await info.Pairing.PairAsync()).Task.Unwrap();
                if (pairing.Status != DevicePairingResultStatus.Paired &&
                    pairing.Status != DevicePairingResultStatus.AlreadyPaired)
                    throw new InvalidOperationException("Windows pairing was not completed: " + pairing.Status);
            }
            var device = await Application.Current.Dispatcher.InvokeAsync(
                async () => await WiFiDirectDevice.FromIdAsync(info.Id)).Task.Unwrap();
            if (device == null) throw new InvalidOperationException("Windows could not open the connecting device.");
            var endpoint = device.GetConnectionEndpointPairs().FirstOrDefault();
            if (endpoint == null) throw new InvalidOperationException("No network endpoint was supplied.");

            var socketListener = new StreamSocketListener();
            lock (pending) pending[socketListener] = device;
            socketListener.ConnectionReceived += OnHostSocketReceived;
            await socketListener.BindEndpointAsync(endpoint.LocalHostName, Port);
            Log?.Invoke("Wi-Fi Direct link established with " + info.Name + "; waiting for chat connection.");
        }
        catch (Exception ex)
        {
            Log?.Invoke("Incoming Wi-Fi Direct connection failed: " + ex.Message);
        }
        finally
        {
            request.Dispose();
        }
    }

    private void OnHostSocketReceived(StreamSocketListener sender, StreamSocketListenerConnectionReceivedEventArgs args)
    {
        WiFiDirectDevice? device;
        lock (pending)
        {
            if (!pending.Remove(sender, out device))
            {
                args.Socket.Dispose();
                return;
            }
        }
        sender.Dispose();
        var connection = new PeerConnection(args.Socket, device);
        connection.PacketReceived += OnHostPacket;
        connection.Closed += OnPeerClosed;
        connection.Start();
        lock (peerLock) peers.Add(connection);
        Log?.Invoke("A nearby PC opened a chat connection.");
        PeerCountChanged?.Invoke(GetPeerCount());
    }

    private async void OnHostPacket(PeerConnection sender, WirePacket packet)
    {
        if (packet.Type == "hello")
        {
            sender.Id = packet.Id;
            sender.Name = string.IsNullOrWhiteSpace(packet.Name) ? "Nearby PC" : packet.Name;
            Log?.Invoke(sender.Name + " joined the room.");
            await BroadcastAsync(new WirePacket { Type = "joined", Id = sender.Id, Name = sender.Name }, sender);
            PeerCountChanged?.Invoke(GetPeerCount());
            return;
        }
        if (packet.Type == "message")
        {
            var safe = new WirePacket { Type = "message", Id = sender.Id, Name = sender.Name, Text = packet.Text };
            MessageReceived?.Invoke(new ChatLine(sender.Name, packet.Text));
            await BroadcastAsync(safe, sender);
            return;
        }
        if (packet.Type == "file")
        {
            try
            {
                var bytes = Convert.FromBase64String(packet.Data);
                if (bytes.Length > MaxFileBytes) return;
                FileReceived?.Invoke(new IncomingFile(Path.GetFileName(packet.FileName), bytes));
                await BroadcastAsync(new WirePacket { Type = "file", Id = sender.Id, Name = sender.Name, FileName = Path.GetFileName(packet.FileName), Data = packet.Data }, sender);
            }
            catch { }
        }
    }

    private void OnClientPacket(PeerConnection sender, WirePacket packet)
    {
        if (packet.Type == "message")
            MessageReceived?.Invoke(new ChatLine(packet.Name, packet.Text));
        else if (packet.Type == "file")
        {
            try
            {
                var bytes = Convert.FromBase64String(packet.Data);
                if (bytes.Length <= MaxFileBytes)
                    FileReceived?.Invoke(new IncomingFile(Path.GetFileName(packet.FileName), bytes));
            }
            catch { }
        }
        else if (packet.Type == "joined")
            Log?.Invoke(packet.Name + " joined the room.");
    }

    public async Task SendMessageAsync(string text)
    {
        var packet = new WirePacket { Type = "message", Id = localId, Name = localName, Text = text };
        MessageReceived?.Invoke(new ChatLine("You", text));
        if (isHost) await BroadcastAsync(packet, null);
        else if (hostConnection != null) await hostConnection.SendAsync(packet);
        else throw new InvalidOperationException("Connect to a nearby room first.");
    }

    public async Task SendFileAsync(string path)
    {
        var file = new FileInfo(path);
        if (!file.Exists) throw new FileNotFoundException("File not found.", path);
        if (file.Length > MaxFileBytes) throw new InvalidOperationException("Files are limited to 10 MB in this first version.");
        var packet = new WirePacket
        {
            Type = "file",
            Id = localId,
            Name = localName,
            FileName = file.Name,
            Data = Convert.ToBase64String(await File.ReadAllBytesAsync(path))
        };
        if (isHost)
        {
            await BroadcastAsync(packet, null);
        }
        else if (hostConnection != null)
            await hostConnection.SendAsync(packet);
        else
            throw new InvalidOperationException("Connect to a nearby room first.");
    }

    private async Task BroadcastAsync(WirePacket packet, PeerConnection? except)
    {
        PeerConnection[] snapshot;
        lock (peerLock) snapshot = peers.Where(p => p != except).ToArray();
        foreach (var peer in snapshot)
        {
            try { await peer.SendAsync(packet); }
            catch { peer.Dispose(); }
        }
    }

    private void OnPeerClosed(PeerConnection peer)
    {
        lock (peerLock) peers.Remove(peer);
        var wasHostConnection = hostConnection == peer;
        if (wasHostConnection) hostConnection = null;
        if (wasHostConnection && clientDevice != null)
        {
            try { clientDevice.Dispose(); } catch { }
            clientDevice = null;
        }
        PeerCountChanged?.Invoke(GetPeerCount());
        Log?.Invoke(peer.Name + " disconnected.");
    }

    private int GetPeerCount()
    {
        lock (peerLock) return peers.Count + (hostConnection == null ? 0 : 1);
    }

    private void StopHosting()
    {
        try { publisher?.Stop(); } catch { }
        publisher = null;
        if (connectionListener != null) connectionListener.ConnectionRequested -= OnConnectionRequested;
        connectionListener = null;
        lock (pending)
        {
            foreach (var item in pending)
            {
                try { item.Key.Dispose(); } catch { }
                try { item.Value.Dispose(); } catch { }
            }
            pending.Clear();
        }
        lock (peerLock)
        {
            foreach (var peer in peers) peer.Dispose();
            peers.Clear();
        }
        isHost = false;
    }

    public void Dispose()
    {
        try { watcher?.Stop(); } catch { }
        watcher = null;
        StopHosting();
        hostConnection?.Dispose();
        hostConnection = null;
        try { clientDevice?.Dispose(); } catch { }
        clientDevice = null;
    }
}