#!/usr/bin/env python3
"""Reads the public web preview of a Telegram channel (https://t.me/s/<channel>) and keeps the
latest posts in library/news.json, which the app shows in its "الأخبار" tab.
Only public channels with the web preview enabled can be read. No bot or token is needed.

    python3 fetch_news.py                 # normal run (CI)
    python3 fetch_news.py --file page.html   # parse a saved page (testing)
"""
import html
import json
import os
import re
import sys
import urllib.error
import urllib.request

CHANNEL = os.environ.get('TG_CHANNEL', 'DarAltowhid_online')
OUT = os.environ.get('NEWS_OUT', 'library/news.json')
KEEP = 60            # posts kept in news.json
MAX_TEXT = 1500      # characters kept per post
MAX_PAGES = 3        # preview pages read per run (about 20 posts each)
UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/124.0 Safari/537.36')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def fail(msg):
    # "::error::" shows the reason in the Annotations box of the GitHub run page
    print('::error title=Telegram channel::%s' % msg)
    print('ERROR: %s' % msg)
    sys.exit(1)


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'fa,ar;q=0.9,en;q=0.5'})
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=30) as r:
            return r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if 300 <= e.code < 400:
            fail('t.me redirected %s to %s. This means the channel has NO public web preview '
                 '(the owner turned it off), so its posts cannot be read this way.' % (url, e.headers.get('Location')))
        fail('t.me answered HTTP %d for %s' % (e.code, url))
    except Exception as e:
        fail('could not reach %s: %s' % (url, e))


def clean_text(raw):
    t = re.sub(r'<br\s*/?>', '\n', raw, flags=re.I)
    t = re.sub(r'</(p|div|li)>', '\n', t, flags=re.I)
    t = re.sub(r'<[^>]+>', '', t)
    t = html.unescape(t).replace('\r', '')
    t = re.sub(r'[ \t\u00a0]+', ' ', t)
    t = re.sub(r' ?\n ?', '\n', t)
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    return t[:MAX_TEXT]


def parse(page, channel):
    """returns (channel_title, posts[], oldest_id_on_page)"""
    m = re.search(r'<meta property="og:title" content="([^"]*)"', page)
    title = html.unescape(m.group(1)).strip() if m else channel
    posts = []
    chunks = re.split(r'<div class="tgme_widget_message_wrap', page)[1:]
    for c in chunks:
        m = re.search(r'data-post="([^"/]+)/(\d+)"', c)
        if not m or m.group(1).lower() != channel.lower():
            continue
        pid = int(m.group(2))
        tm = re.search(r'<time[^>]*datetime="([^"]+)"', c)
        tx = re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', c, flags=re.S)
        text = clean_text(tx.group(1)) if tx else ''
        media = []
        img = re.search(r"tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)", c)
        if img:
            media.append('photo')
        if 'tgme_widget_message_video' in c or 'tgme_widget_message_roundvideo' in c:
            media.append('video')
        if 'tgme_widget_message_voice' in c:
            media.append('audio')
        if 'tgme_widget_message_document' in c:
            media.append('file')
        if 'tgme_widget_message_poll' in c:
            media.append('poll')
        if not text and not media:
            continue    # service message
        p = {'id': pid, 'd': tm.group(1) if tm else '', 'x': text,
             'l': 'https://t.me/%s/%d' % (channel, pid)}
        if media:
            p['m'] = media
        if img:
            p['i'] = html.unescape(img.group(1))
        if 'tgme_widget_message_forwarded_from' in c:
            p['fw'] = 1
        posts.append(p)
    before = re.search(r'tme_messages_more[^>]*data-before="(\d+)"', page)
    return title, posts, int(before.group(1)) if before else None


def load_old():
    try:
        with open(OUT, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


def main():
    old = load_old()
    posts = {p['id']: p for p in old.get('posts', []) if isinstance(p, dict) and 'id' in p}
    title = old.get('title') or CHANNEL

    if len(sys.argv) > 2 and sys.argv[1] == '--file':
        pages = [(open(sys.argv[2], encoding='utf-8').read())]
    else:
        pages = None

    got = 0
    before = None
    for n in range(MAX_PAGES):
        if pages is not None:
            if n >= len(pages):
                break
            page = pages[n]
        else:
            url = 'https://t.me/s/%s' % CHANNEL + ('?before=%d' % before if before else '')
            page = fetch(url)
        t, found, before = parse(page, CHANNEL)
        if n == 0 and 'tgme_widget_message' not in page:
            if 'tgme_channel_info' in page:
                print('WARNING: the channel preview opened but shows no posts yet.')
            elif 'tgme_page_title' in page:
                fail('t.me shows only the channel header page, no posts. The channel has NO public web preview, '
                     'so its posts cannot be read this way.')
            else:
                fail('t.me returned a page that is not a channel preview (%d bytes). Telegram may be blocking GitHub servers.' % len(page))
        title = t or title
        for p in found:
            if p['id'] not in posts:
                got += 1
            posts[p['id']] = p
        if not before or len(posts) >= KEEP:
            break

    if not posts:
        print('WARNING: no public posts found for @%s. The channel owner may have disabled the web preview.' % CHANNEL)

    out = sorted(posts.values(), key=lambda p: -p['id'])[:KEEP]
    data = {'ch': CHANNEL, 'title': title, 'link': 'https://t.me/%s' % CHANNEL, 'posts': out}
    # keep the file byte-identical when nothing changed, so no empty commits are made
    if old.get('posts') != out or old.get('title') != title:
        data['updated'] = __import__('datetime').datetime.now(__import__('datetime').timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    else:
        data['updated'] = old.get('updated', '')
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('%d new post(s), %d kept' % (got, len(out)))


if __name__ == '__main__':
    main()
