# ChatApp2 Windows Wi-Fi Direct app

This is a native Windows companion/prototype for nearby PC-to-PC chat. It uses Windows' Wi-Fi Direct APIs and TCP sockets on the Wi-Fi Direct link. It does not use PeerJS, WebRTC, Supabase, Cloudflare, a router, or an internet relay.

## Requirements

- Windows 10 or Windows 11.
- A Wi-Fi adapter and driver that support Wi-Fi Direct.
- .NET 8 SDK.
- Visual Studio 2022 with the .NET desktop workload, or the .NET 8 SDK.

## Build

Open `ChatApp2.WifiDirect.csproj` in Visual Studio and build it, or run:

```powershell
dotnet restore
dotnet build -c Release
```

Run the resulting `ChatApp2.WifiDirect.exe` on each Windows PC.

## Connect

1. On one PC, click **Start nearby room**.
2. On the other PC, click **Find nearby PCs**.
3. Select the room PC and click **Connect to selected PC**.
4. Approve Windows pairing/connection prompts if shown.
5. Send text messages or files (10 MB maximum in this first version).

The room PC acts as the Wi-Fi Direct group owner and relays chat packets to the connected devices. This is the normal Windows Wi-Fi Direct group topology; no internet host or cloud signaling server is involved. Multiple clients can connect to the room PC if the Wi-Fi adapter/driver supports it.

## Important limitations

- This is a separate native Windows app. It does not yet replace the GitHub Pages website or carry over its games, screen sharing, saved history, and full UI.
- The first version supports text and small file transfers only.
- Windows Wi-Fi Direct support varies by Wi-Fi adapter and driver. If Windows cannot start an advertisement or discover another PC, check the adapter's Wi-Fi Direct support and Windows Wi-Fi settings.
- The first version uses a group owner. It is not a fully hostless mesh network.
- The app has not been built or tested on physical PCs in this environment. Test it on two Wi-Fi Direct-capable Windows PCs before relying on it.

## References

- [Microsoft Wi-Fi Direct API](https://learn.microsoft.com/en-us/uwp/api/windows.devices.wifidirect)
- [Microsoft Wi-Fi Direct sample](https://learn.microsoft.com/en-us/samples/microsoft/windows-universal-samples/wifidirect/)
