# BookApp
Online library with offline cache. Android 5.0+.
Books live in library/ (index.json + page images). The admin adds/removes books inside the app after logging in with a GitHub token.
library/index.json is managed on GitHub (by the app); upload.bat never overwrites it.
For a brand-new repo, copy an initial index.json into library/ once.

## Channel news (الأخبار tab)
`.github/workflows/news.yml` runs every 15 minutes, reads the public preview of the Telegram channel
(`https://t.me/s/<channel>`, set `TG_CHANNEL` in the workflow) and keeps the latest posts in `library/news.json`.
Run it once by hand: GitHub > Actions > "Fetch channel news" > Run workflow.
It only works for public channels that have the web preview enabled. If the repo has no activity for 60 days GitHub pauses scheduled runs; re-enable them in the Actions tab.

### Channel news via a Telegram account (when the channel has no web preview)
`.github/workflows/news.yml` runs `.github/scripts/fetch_news_tg.py` (Telethon). One-time setup:
1. Use a SECONDARY Telegram account and join the channel with it.
2. Get `api_id` / `api_hash` at https://my.telegram.org.
3. On your PC run `tools/make_session.py`; put its output in the repo secret `TG_SESSION`
   (plus secrets `TG_API_ID`, `TG_API_HASH`). Never share the session text.
`fetch_news.py` (web preview reader) is kept for channels that do have a public preview.

### Offline downloads
First launch asks whether to download the whole library (books + audio) or let the user choose. The header ⬇ button
opens the download manager; each book (⬇ in the reader), sheikh and track also has its own download button.
Books are cached by the proxy in `files/cache`, audio in `files/audio` (served with Range support by `MainActivity`).
Everything lives in the app's private storage and is removed with the app.

### Big library (v27)
* Categories are multi-level: `علوم/حدیث/صحاح` (use `/`). Home shows folders + breadcrumb. Books have an optional author (`au`).
* `tools/import_books.py` converts a whole folder of PDFs (sub-folders = categories, "Author - Title.pdf" = author/title)
  into page images + `text.dat` (full-text search) + `toc.dat` (table of contents) and builds `index.json`.
  With `--base https://your.server/books/` the pages are loaded from your own server (book field `base`).
* App: global full-text search, bookmarks + notes, book contents, continue reading, list/grid view.

### UX / stability (v28)
* Settings (Aa): theme auto/light/dark, text size. Favorites (☆) + sorting. Cached library shows instantly, then refreshes.
* Network calls to the GitHub API time out after 9 s and fall back to the raw CDN; a clear retry screen is shown when offline/filtered.
* CI now runs a JavaScript syntax check before building the APK.

### Arabic UI + polish (v29)
* Whole interface translated to Arabic (RTL), Vazirmatn font bundled in assets/www/fonts, SVG icons instead of emoji in the header and tabs, larger touch targets.
* Date format in news uses ar-EG.

### iPhone / web (PWA)
`python tools/make_pwa.py` builds docs/app (installable from Safari via Add to Home Screen). Enable GitHub Pages: Settings > Pages > main /docs. Open https://broklensss.github.io/BOOK/app/ on the iPhone.
Not available on iPhone: offline download manager, spoken reading (TTS), app-to-app sharing, PDF upload for admin.

### v2.1: more news channels + file transfer
* **News:** the admin can add/remove Telegram channels in the news tab ("+ قناة"). They are stored in `library/channels.json`; the `news.yml` action reads every channel into `library/news/<channel>.json` (public channels, same secrets as before).
* **File transfer (نقل الملفات):** header button. Send any files or receive files phone to phone without internet (private hotspot or same Wi-Fi). The other phone (Android, iPhone, PC) only opens the link in a browser. Received files are saved in Download/BookApp. Code: `TransferServer.java`, `assets/www/transfer.html`, `transfer.js`.

### v2.2
Transfer server serves many phones at once (tested with 20 simultaneous downloads), live count of connected devices, "download all" as one ZIP, send the app itself to everyone, tap a QR to enlarge it, server and hotspot stop when the window is closed.

### v2.3
Automatic network now has a full fallback chain: private hotspot, then Wi-Fi Direct group, then a guided screen (location / Wi-Fi / hotspot settings) that detects the switch and continues by itself. Links refresh if the phone address changes.

### v2.4
* Cleaner UI: bottom tabs (Books, Quran, Adhkar, Audio, News) and one "more" menu instead of a crowded top bar.
* Persian language (Settings > language). `assets/www/fa-dict.js` translates the interface at runtime.
* Quran: KFGQPC Hafs text (via fawazahmed0/quran-api), no translations (removed in v2.5), Amiri Quran font (OFL), recitation from everyayah.com.
* Adhkar: Hisn al-Muslim data from rn0x/Adhkar-json.

### v2.5
Quran translations removed (all three were by Shia translators). The Quran is shown in Arabic only.

### v2.6
New "Dawah" tab: Quran verses about tawhid, supplication and intercession (dawah.js; verse text is read from data/quran.json).

### v2.7
* Quran display uses the official KFGQPC Hafs v18 text with its matching font (fonts/hafs.ttf), from thetruetruth/quran-data-kfgqpc; standard-Unicode text is kept for copy. Juz 4 and 11 start points corrected.
* Adhkar rebuilt by tools/make_adhkar.py: morning and evening are separate lists (Seen-Arabic/Morning-And-Evening-Adhkar-DB, with sources), Quranic passages are replaced by the mushaf text, formatting cleaned. Font: Amiri.

### v2.8
Dawah: 12 topics, 65 passages (added: the call of the messengers, tawhid of worship follows from lordship, sacrifice, knowledge of the unseen, disowning on the Day of Judgment, exaggeration and blind following).

### v2.9
* Faster transfer: tries a 5 GHz Wi-Fi Direct network first (option "high speed"; same name/password every time), keeps the Wi-Fi radio at full power, 256 KB buffers, live MB/s.
* PDF reader (assets/www/pdf.js + PdfRenderer in MainActivity): any PDF on the phone, offline, zoom, go to page, night mode, recent files. Android only.

### v3.0
* The transfer keeps running when the person leaves the app or the screen is off (TransferService, foreground notification).
* The app appears in "open with" for PDF files.

### v3.1
Tidier books tab: search first, the book tools in one scrolling row (PDF included), smaller daily card.

### v3.2
The Quran tab search also looks inside the verses (ordinary spelling works for the Uthmani text).
