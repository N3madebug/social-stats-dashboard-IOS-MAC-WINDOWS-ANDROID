# Social Stats

## [▶️ Open the app](https://n3madebug.github.io/social-stats-dashboard-IOS-MAC-WINDOWS-ANDROID/)

On iPhone or iPad, open it in Safari, then tap **Share → Add to Home Screen**.

Views, likes and comments for YouTube, TikTok and Instagram in one installable web app.

| Platform | How numbers get in |
|---|---|
| YouTube | Live: totals for your 10 latest videos, using your own API key |
| TikTok | Typed in or imported by you |
| Instagram | Typed in or imported by you |

For automatic Instagram and TikTok numbers, see [server/README.md](server/README.md).

## Publish it (GitHub Pages)
In the repo: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.

## Install it
Open the published address, then:
- **iPhone / iPad (Safari):** Share → Add to Home Screen
- **Android (Chrome):** menu → Install app / Add to Home screen
- **Windows (Chrome, Edge):** install icon in the address bar
- **Mac:** Safari → File → Add to Dock, or Chrome's install icon

## Get a YouTube API key
1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. Enable **YouTube Data API v3**.
3. Under **Credentials**, create an API key. Restrict it to that API and to your site's address.
4. In the app, open **Settings** and enter the key and your channel handle.

Never commit your key to this repo. The app stores it, and your numbers, only in your browser.
