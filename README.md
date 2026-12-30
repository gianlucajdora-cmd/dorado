# Dorado

A dark, iPhone-first web app for browsing films and series and playing them through your own Stremio-protocol add-on. It does not use the Stremio client, and it ships with no add-on or sources of its own.

Use it with content you have the right to watch.

The same code runs in two ways:

| | Vercel, or any Next.js host | GitHub Pages |
| --- | --- | --- |
| Server | Yes, for add-ons and subtitles | None. Your browser contacts them directly |
| Add-ons that refuse web pages, or only offer `http://` | Work | Do not work |

Titles, search and details come straight from the metadata source in both.

## Put it online

### Vercel

Import the repository at <https://vercel.com/new> and deploy it. No settings are needed. Every push to `main` deploys again.

### GitHub Pages

Every push to `main` runs `.github/workflows/deploy.yml`, which tests the app, builds it and publishes it to GitHub Pages. Turn this on once in the repository's **Settings > Pages** by setting the source to **GitHub Actions**. On a free GitHub plan the repository has to be public.

## Use it on your iPhone

1. Open the site in Safari.
2. Tap Share, then **Add to Home Screen**. Leave **Open as Web App** on.
3. Open Dorado from the Home Screen, go to **Settings**, and paste your add-on's `manifest.json` link. Do this in the Home Screen app, because it does not share saved settings with Safari.

The app has no login. Other visitors cannot see your settings, which stay on your phone, but anyone with the address can use the app with an add-on of their own.

**Never commit an add-on link or API key.** Links from debrid add-ons contain your credentials.

## Run it on a computer

You need Node.js 22.19 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. `npm test` runs the unit tests, and `npm run build` then `npm start` runs the finished app. `npm run build:static` writes the version without a server to `out/`. Set `BASE_PATH=/folder` when that site is served from a folder.

To use add-ons on your own network, such as `http://192.168.1.10:7000`, copy `.env.example` to `.env.local` and set `ALLOW_PRIVATE_ADDONS=1`. Never set this on a server that is reachable from the internet.

## What plays where on iPhone

| File | In the app | In VLC, Infuse or Outplayer |
| --- | --- | --- |
| MP4 or MOV with H.264 or HEVC, and AAC, AC-3 or E-AC-3 | Yes | Yes |
| HLS (`.m3u8`) | Yes | Yes |
| MKV, AVI | No | Yes |
| DTS or TrueHD audio | No | Depends on the app |
| Torrent (`infoHash` only) from an add-on | No | No. Use a debrid-configured link or a torrent app |

Many add-on results are MKV, so expect to use a player app often. `mpv://` is offered on computers only, because mpv has no iPhone app that opens those links. On a computer it needs a URL handler installed. Outplayer takes its place on iPhone.

iPhone and iPad use Safari's own video controls, for AirPlay, Picture in Picture and full-screen subtitles. Other browsers get Plyr, with hls.js for HLS.

## My videos

Downloads and plays torrents of videos you own, inside the browser. Add a magnet link or a `.torrent` file. It is separate from add-ons, and nothing passes through a server.

- **Needs iOS 26 or newer** and an `https://` address. Vercel and GitHub Pages both have one.
- **The torrent must be reachable from a web page.** Browsers cannot open ordinary BitTorrent connections. The torrent needs a `wss://` tracker with someone sharing it from a WebRTC client such as WebTorrent, or an `https://` web seed. Dorado says so if it has neither.
- **Use MP4 or MOV** with H.264 or HEVC video. iPhone cannot play MKV here.
- **Videos are deleted 12 hours after you add them** (`KEEP_MS` in `src/lib/web-torrent-link.ts`). A web app cannot run while it is closed, so if Dorado is closed at that moment they are deleted the next time any page of it opens.
- Keep Dorado open while downloading. iPhone pauses it in the background, and it carries on when you return.
- While Dorado is open, your device shares pieces with others on the same torrent, and they can see its IP address.

The engine in `public/vendor/webtorrent` and `public/torrent-sw.js` is [WebTorrent](https://github.com/webtorrent/webtorrent) 3.0.21 (MIT licence), copied from its `dist` folder.

## Folder structure

```
src/
  types/
    stremio.ts            Manifest, stream and subtitle types, plus the parsed stream
    media.ts              Titles, episodes, playback session, history, ratings
  app/
    page.tsx              Home
    browse/               Genres and sorting
    search/               Search
    title/                Detail page, seasons, episodes and streams
    watch/                Player
    watchlist/            Titles saved for later, and titles rated
    library/              My videos, downloaded to this device
    settings/             Add-on, TMDB key, playback, history
    manifest.ts           Home Screen app manifest
    api/                  Add-on, stream and subtitle requests. Files are named route.server.ts
                          so that the static build leaves them out
  components/             Screens and UI
  lib/
    api-client.ts         Everything the screens ask for: titles, add-on, streams, subtitles
    sources/              Requests from the browser, Cinemeta, TMDB
    server/               Requests from the server, with address checks
    parse-stream.ts       Reads quality, size, codecs and so on from stream text
    players.ts            Links that open other apps
    browser.ts            Site folder, address bar and icon paths
    genres.ts, sort.ts    Genre lists and sort orders
    recommend.ts          Picks for you, from ratings and genres
    subtitles.ts          SRT to WebVTT
    device-torrents.ts    My videos: downloading, streaming and deleting
    web-torrent-link.ts   Magnet links, and what a browser can reach and play
    storage.ts            Settings, history, watch list and ratings in localStorage
tests/                    Unit tests (npm test)
```

## Sorting

Browse loads more titles as you scroll, until the source runs out. Cinemeta only orders titles by popularity. For any other order the app takes the 500 most popular titles for that type and genre, sorts those, and says how many it sorted. With a TMDB key, TMDB sorts its whole catalogue. Its "Highest rated" list needs at least 300 votes per title.

## Ratings and picks

Each rating is saved in localStorage under `marquee.ratings` as a `RatingEntry` (`src/types/media.ts`): the title, 1 to 5 stars and its genres.

"Movies for you" and "Series for you" on Home come from those ratings (`src/lib/recommend.ts`). 4 and 5 stars raise a title's genres, 1 and 2 lower them, and 3 changes nothing. Ratings of the other type count half. The app loads popular titles from your three best-liked genres, then keeps those that match your taste overall and orders them by genre match and public rating. Titles you have rated or saved are left out. All of this happens on your device.

## Limits of the GitHub Pages version

- The add-on, subtitle host and metadata source must all accept requests from web pages (CORS). The Stremio protocol requires this of add-ons, but subtitle hosts may not. When a subtitle file is refused, download it and use **Load file** in the player.
- GitHub Pages is a secure site, so add-on links must start with `https://`.

## Privacy

- Your add-on link, TMDB key, history, watch list and ratings are kept in localStorage on your device.
- With a server, the add-on link passes through it for each request and is not stored. The TMDB key is only sent to TMDB.
- The title's IMDb id is sent to OpenSubtitles when you open the player. Turn this off in Settings.
- Links from debrid add-ons can contain your credentials. Treat "Copy URL" output as private.
