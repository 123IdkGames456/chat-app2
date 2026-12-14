using Microsoft.Win32;
using System.Windows;
using System.Windows.Input;

namespace ChatApp2.WifiDirect;

public partial class MainWindow : Window
{
    private readonly WifiDirectRoom room = new();
    private readonly List<NearbyDevice> devices = new();

    public MainWindow()
    {
        InitializeComponent();
        room.Log += text => Dispatcher.Invoke(() => StatusText.Text = text);
        room.DevicesChanged += items => Dispatcher.Invoke(() =>
        {
            devices.Clear();
            devices.AddRange(items);
            DevicesList.ItemsSource = null;
            DevicesList.ItemsSource = devices;
        });
        room.MessageReceived += line => Dispatcher.Invoke(() =>
        {
            ChatList.Items.Add(line);
            ChatList.ScrollIntoView(line);
        });
        room.PeerCountChanged += count => Dispatcher.Invoke(() => PeerCountText.Text = count + " connected");
        room.FileReceived += file => Dispatcher.Invoke(() => SaveIncomingFile(file));
    }

    private async void StartRoom_Click(object sender, RoutedEventArgs e)
    {
        StartRoomButton.IsEnabled = false;
        try
        {
            await room.StartHostingAsync();
            StatusText.Text = "Room is advertising over Wi-Fi Direct.";
        }
        catch (Exception ex)
        {
            StatusText.Text = ex.Message;
            StartRoomButton.IsEnabled = true;
        }
    }

    private void Find_Click(object sender, RoutedEventArgs e)
    {
        room.StartDiscovery();
        FindButton.IsEnabled = false;
        StatusText.Text = "Searching for nearby Wi-Fi Direct PCs…";
    }

    private void DevicesList_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
    {
        ConnectButton.IsEnabled = DevicesList.SelectedItem is NearbyDevice;
    }

    private async void Connect_Click(object sender, RoutedEventArgs e)
    {
        if (DevicesList.SelectedItem is not NearbyDevice target) return;
        ConnectButton.IsEnabled = false;
        try
        {
            await room.ConnectAsync(target);
            StatusText.Text = "Connected to " + target.Name;
        }
        catch (Exception ex)
        {
            StatusText.Text = "Connection failed: " + ex.Message;
            ConnectButton.IsEnabled = true;
        }
    }

    private async void Send_Click(object sender, RoutedEventArgs e)
    {
        var text = MessageInput.Text.Trim();
        if (text.Length == 0) return;
        try
        {
            await room.SendMessageAsync(text);
            MessageInput.Clear();
        }
        catch (Exception ex)
        {
            StatusText.Text = ex.Message;
        }
    }

    private void MessageInput_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            e.Handled = true;
            Send_Click(sender, new RoutedEventArgs());
        }
    }

    private async void File_Click(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFileDialog { Title = "Choose a file to send", CheckFileExists = true };
        if (dialog.ShowDialog() != true) return;
        try
        {
            await room.SendFileAsync(dialog.FileName);
            StatusText.Text = "Sent " + System.IO.Path.GetFileName(dialog.FileName);
        }
        catch (Exception ex)
        {
            StatusText.Text = "File send failed: " + ex.Message;
        }
    }

    private void SaveIncomingFile(IncomingFile file)
    {
        var dialog = new SaveFileDialog { FileName = file.Name, Title = "Save received file" };
        if (dialog.ShowDialog() != true) return;
        try
        {
            System.IO.File.WriteAllBytes(dialog.FileName, file.Data);
            StatusText.Text = "Saved " + file.Name;
        }
        catch (Exception ex)
        {
            StatusText.Text = "Could not save file: " + ex.Message;
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        room.Dispose();
        base.OnClosed(e);
    }
}