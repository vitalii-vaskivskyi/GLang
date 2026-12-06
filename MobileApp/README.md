# Dual Subs Words (Expo)

A React Native companion app for browsing saved words from the Dual Subs API. It supports searching words, translations, and source pages; opening a source video at the saved timestamp; deleting entries; refreshing the list; and configuring the API address.

## Start the app

Install Node.js 22.13 or newer, then from this folder:

```sh
npm install
npm start
```

Scan the QR code with Expo Go, or press `a` for an Android emulator or `i` for the iOS simulator. The app uses Expo SDK 58.

## Connect to the API

The API must be running and reachable from the device. Tap the gear in the app to change its address:

- Android emulator: `http://10.0.2.2:5080`
- iOS simulator: `http://localhost:5080`
- Physical phone: `http://<your-computer-LAN-IP>:5080`

For a physical phone, make sure the phone and computer are on the same network, and start ASP.NET Core listening on all interfaces, for example:

```sh
dotnet run --project ..\Api\SavedWordsApi\SavedWordsApi.csproj -- --urls http://0.0.0.0:5080
```

If Windows Firewall asks, allow the API on your private network. Avoid exposing this development API to public networks.

On a physical iPhone running in Expo Go, allow Expo Go in **Settings → Privacy & Security → Local Network**. For an iOS development or release build, the app includes the local-network permission description; rebuild the native app after changing `app.json`.
