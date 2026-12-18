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
