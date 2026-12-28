# Holobox demo stage

One app for client demonstrations. The Holobox shows your videos and projects, and a phone controls it.

## Start it

You need [Node.js](https://nodejs.org) 20.19 or newer, and Chrome or Edge, on the computer that drives the Holobox.

**Windows:** double-click `Start Holobox.bat`. The first start takes a minute while it installs.

**Any system:**

```
npm install
npm run build
npm run kiosk
```

The first start prints a password in the black window. Choose your own with `npm run set-password`, then restart the app. To leave the full-screen browser press Alt+F4 (Cmd+Q on a Mac).

If Windows asks about the firewall, allow access on **private networks**. Without that, phones cannot connect.

### Connect a phone

1. Sign in on the Holobox.
2. Put the phone on the same Wi-Fi.
3. Scan the QR code, or open the address below it and enter the 6-digit code. The access password also works.

The phone stays connected for 7 days, also after it was locked or lost Wi-Fi.

## The admin page

Open `http://localhost:4100/admin` on the Holobox computer, or the phone address with `/admin` at the end from any phone or computer on the same Wi-Fi. The phone remote also has it in its menu, under "Manage videos and links".

Sign in with the access password. There you can add, edit and delete videos and project links, and choose their pictures. Changes show on the Holobox and the phone right away. A phone that was connected by QR code must still enter the password here.

Deleting a video deletes its file from the Holobox computer, so keep your own copies.

The admin page changes the same files described below, so you can use either way.

## Update from an earlier version

Unzip the new version into a new folder, then copy your own `public` folder, `data` folder and `holobox.config.json` over the ones in it.

## Add a video by hand

Copy the file into `public/videos`. It appears on both screens within a few seconds, without a restart.

- `Welding_Training.mp4` is shown as "Welding Training".
- Use MP4 with H.264 video. WebM works too.
- The Holobox takes a picture from the video by itself. To choose your own, put an image with the same name in `public/thumbnails`, such as `Welding_Training.jpg`.
- For descriptions and categories, add `public/videos/videos.json`:

```json
{
  "Welding_Training.mp4": { "name": "Welding training", "description": "VR training for new welders.", "category": "VR" }
}
```

## Add a project by hand

Edit `public/links/projects.json`. Changes appear within a few seconds.

```json
[
  {
    "name": "Project A",
    "url": "https://project-a.example.com",
    "category": "AI",
    "description": "One line for the card.",
    "thumbnail": "/thumbnails/project-a.png"
  }
]
```

Only `name` and `url` are required. Without a thumbnail the card gets its own artwork. You can also split projects over several `.json` files in the same folder. If an entry has a mistake, the phone's menu says which one.

A project that is only a folder of web files can run without internet: put it in `public/apps/my-project` and use `"url": "/apps/my-project/"`.

### How projects open

The app asks each website whether it may be shown inside another page.

- If yes, it opens inside the stage.
- If not, it opens in its own full-screen tab, and the phone closes that tab when you go back.

You can decide yourself with `"openMode": "embed"` or `"openMode": "window"`. Use `window` for a project whose **login does not work** inside the stage, because browsers often block sign-in cookies there.

## Kiosk mode and other browsers

`npm run kiosk` (and the `.bat` file) starts Chrome or Edge with its own profile. That gives you:

- a touchpad and keyboard on the phone for using the open project,
- projects in their own tab, opened and closed from the phone,
- sound without touching the Holobox first.

Because the profile is new, sign in to your projects once in that browser. It remembers them.

You can also open the address in any browser. Videos and embedded projects work the same, but there is no touchpad, and the browser may ask for one touch before it allows sound or new windows.

The touchpad works through a browser control port that only this computer can reach. Do not use the kiosk browser for private browsing.

## Your brand

Edit `holobox.config.json` for the company name, welcome text and port. Replace `public/brand/logo.svg`, or point `logo` to another file in `public/brand`. Restart afterwards.

## Security

- Everything except the sign-in screen, the logo and the app's own code requires a sign-in. That includes the video files.
- The password is stored only as a salted hash in `data`. Five wrong attempts lock a device out for a minute.
- QR codes and codes work once and expire after two and a half minutes. A phone paired this way can control the Holobox, but cannot act as one or change content.
- "Lock the Holobox" on the phone returns it to the password screen.
- On a local network the app uses plain http, so use your own Wi-Fi and not a guest network. To run it on the internet, put it behind an https proxy that passes on the `Host` header, and set `publicUrl` and `trustProxy` (usually `1`).

## If something does not work

| What you see | What to do |
| --- | --- |
| The phone cannot open the address | Same Wi-Fi? Firewall allowed? Some guest networks keep devices apart. If the computer has several networks, set `publicUrl`, such as `http://192.168.1.20:4100`. |
| The QR code does not scan on the Holobox glass | White areas can look see-through. Enter the 6-digit code. |
| "This video cannot be played here" | Convert it to MP4 with H.264, for example with HandBrake. |
| A project stays white or asks to sign in again and again | Set `"openMode": "window"` for it. |
| Forgot the password | Run `npm run set-password` and restart. |

## For developers

`npm run dev` starts the server and a hot-reloading page on port 5173. `npm test` runs the server tests. After changing anything in `src`, run `npm run build`.

```
server/    sign-in, pairing, shared state, folder discovery, browser control
src/       the Holobox screen (HoloboxPage), the phone remote (RemotePage) and the admin page (AdminPage)
public/    your content, read live and never bundled
data/      created on first start: password hash, sessions, captured pictures
```

The server owns the state. Both devices send commands to it over Socket.IO and draw what comes back, so they cannot drift apart.
