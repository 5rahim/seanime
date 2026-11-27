<p align="center">
<a href="https://seanime.app/">
<img src="docs/images/seanime-logo.png" alt="preview" width="70px"/>
</a>
</p>

<h1 align="center"><b>Soranime</b></h1>

Soranime is a GPL-3.0 fork of [Seanime](https://github.com/5rahim/seanime) with expanded anime discovery. It is based on Seanime v3.10.5.

- **Discover → Anime** has an Origin filter for all countries, excluding donghua, Japan, or China. Chinese entries display a Donghua label based on AniList’s country of origin.
- **Discover → Donghua** lists Chinese animation from AniList with title search, sorting, and pagination.
- **Discover → Studios** searches AniList studios and production companies by name and browses their credited titles. The main-studio filter narrows the list to primary credits.

The server uses a separate `Soranime` data directory by default. To run alongside Seanime, start `soranime.exe --port 43212` on Windows or `./soranime --port 43212` on Linux/macOS. Open `http://127.0.0.1:43212/discover` and complete the setup wizard on your first visit. Soranime builds are installed manually.

### Soranime Desktop

Soranime Desktop uses the Seanime Denshi Electron shell and built-in MPV player. On Windows, keep the contents of the desktop distribution together and double-click `Soranime Desktop.exe`. The desktop app starts its bundled Soranime server on an available localhost port and uses a separate desktop profile. Complete the setup wizard on the first launch.

The [desktop build guide](seanime-denshi/README.md) covers the Electron package and bundled server.

### Build from source on Windows

From the repository root, use Go 1.27.1 and Node.js 22.12 or newer within the Node 22 line.

```powershell
Push-Location seanime-web
npm ci
npm run build
Pop-Location
New-Item -ItemType Directory -Force web | Out-Null
Copy-Item seanime-web/out/* web -Recurse -Force
go build -tags nosystray -trimpath -o soranime.exe .
```

See the [upstream build guide](DEVELOPMENT_AND_BUILD.md) for other platforms. The Studio and Donghua catalogs use AniList metadata and cover only titles and credits available in that catalog. The rest of this README describes the upstream project.

<p align="center">
<img src="https://s3.seanime.app/sea/img-20260508-090529-ioc20pjr--sq2.webp" alt="preview" width="100%"/>
</p>

<p align="center">
  <a href="https://seanime.app/docs">Documentation</a> |
  <a href="https://github.com/5rahim/seanime/releases">Latest release</a> |
  <a href="https://seanime.app/docs/policies">Copyright</a>
</p>

<div align="center">
  <a href="https://github.com/5rahim/seanime/releases">
    <img src="https://img.shields.io/github/v/release/5rahim/seanime?style=flat-square&color=blue" alt="" />
  </a>
  <a href="https://github.com/5rahim/seanime/releases">
    <img src="https://img.shields.io/github/downloads/5rahim/seanime/total?style=flat-square&color=blue" alt="" />
  </a>
	<a href="https://discord.gg/Aruz7wdAaf">
	  <img src="https://img.shields.io/discord/1224767201551192224?style=flat-square&logo=Discord&color=blue&label=Discord" alt="discord">
	</a>
  <a href="https://github.com/sponsors/5rahim">
    <img src="https://img.shields.io/static/v1?label=Sponsor&style=flat-square&message=%E2%9D%A4&logo=GitHub&color=%23fe8e86" alt="" />
  </a>
</div>


<h5 align="center">
Leave a star if you like the project! ⭐️
</h5>

## About

Seanime is a **media server** with a **web interface** and **desktop app** for managing your local library, streaming anime and reading manga.

> [!IMPORTANT]
>Seanime does not provide, host, or distribute any media content. Users are responsible for obtaining media through legal means and complying with their local laws. Extensions listed on the app are unaffiliated with Seanime and may be removed if they violated copyright laws. </strong>


## Features

- **Cross-platform**: Web interface and desktop app for Windows, Linux, and macOS, companion and mobile server apps for iOS and Android
- **Seanime Denshi**: Desktop client with built-in libmpv-based video player (support for SSA/ASS subtitles, shaders, and more)
- **Seanime Tenji**: Companion app for iOS and Android to browse your library, manage your AniList, stream content, and enjoy offline access. Connect to your existing Seanime server or host your own directly on your mobile device with the Mobile Server app
- **AniList Integration**: Browse and manage your lists, discover anime and manga
- **Custom Sources**: Support for adding non-AniList anime and manga series 
- **Library Management**: Fast and smart scanning of local files without strict naming conventions or folder structures
- **Torrent Integration**: Built-in torrent search engine via extensions and downloading support with qBittorrent, Transmission, Torbox, Real-Debrid, AllDebrid and Premiumize
- **Torrent Streaming**: Stream torrents directly to the media player without waiting for downloads (supports Bittorrent, Torbox, Real-Debrid, AllDebrid and Premiumize)
- **Online Streaming**: Watch anime from online sources directly within the app via extensions
- **Auto Downloader**: Automatically track and download new episodes with customizable filters and advanced features (prioritization, scoring, delay, etc.)
- **Extension Marketplace**: In-app repository to install and manage extensions for online streaming, manga sources, and torrent providers
- **Manga Reader**: Read chapters from your local library or via extensions with a unified interface
- **Transcoding & Direct Play**: Stream your library to any device web browser with on-the-fly transcoding or direct play
- **External Player Support**: Seamless integration with MPV, VLC, and MPC-HC on desktop
- **Mobile Player Integration**: Open files and streams in mobile players (Outplayer, VLC, etc.) via intents or deep links
- **Playlists**: Create and manage playlists for a seamless binge watching experience
- **Customizable UI**: Personalize the interface with color themes, background images, and layout options
- **Discord Rich Presence**: Display your watching activity automatically
- **Offline Mode**: Access your anime and manga library without an internet connection
- **Schedule**: Track upcoming releases and missed episodes

## Get started

Read the installation guide to set up Seanime on your device.

<p align="center">
<a href="https://seanime.app/docs" style="font-size:18px;" align="center">
How to install Seanime
</a>
</p>

<br>

## Goal

This is a one-person project and may not meet every use case. If it doesn’t fully fit your needs, other tools might be a better match.

### Not planned

- Built-in support for other trackers such as MyAnimeList, Trakt, SIMKL, etc.
- Built-in support for other media players
- Built-in localization (translations)


Consider sponsoring or sharing the project if you want to see more features implemented.

## Sponsors

The maintenance of this project is made possible by the sponsors.

<p align="center">
<!-- real-sponsors --><a href="https://github.com/aquaryuo"><img src="https:&#x2F;&#x2F;github.com&#x2F;aquaryuo.png" width="60px" alt="User avatar: aquaryuo" /></a><!-- real-sponsors -->
<!-- real-sponsors --><a href="https://github.com/osayed0001"><img src="https:&#x2F;&#x2F;github.com&#x2F;osayed0001.png" width="60px" alt="User avatar: osayed0001" /></a><!-- real-sponsors -->
</p>

## Tech stack

* Server: [Go](https://go.dev/)
* Frontend: [React](https://reactjs.org/), [Rsbuild/Rspack](https://rsbuild.rs/), [Tanstack Router](https://tanstack.com/router)
* Seanime Denshi: [Electron](https://www.electronjs.org/)

## Development and Build

Building from source is straightforward, you'll need [Node.js](https://nodejs.org/en/download) and [Go](https://go.dev/doc/install) installed on your system.
Development and testing might require additional configuration.

[Read more here](https://github.com/5rahim/seanime/blob/main/DEVELOPMENT_AND_BUILD.md)

<br>

<br>

> [!NOTE]
> For copyright-related requests, please contact the maintainer using the contact information provided on [the website](https://seanime.app/docs/policies).
