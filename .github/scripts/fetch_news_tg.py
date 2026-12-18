#!/usr/bin/env python3
"""Reads the latest posts of a Telegram channel with a (secondary) Telegram account and keeps them
in library/news.json - same format as fetch_news.py, so the app needs no change.
Needs the secrets TG_API_ID, TG_API_HASH and TG_SESSION (made once with tools/make_session.py).
The account must have joined the channel."""
import asyncio
import datetime
import json
import os
import sys

from telethon import TelegramClient
from telethon.sessions import StringSession

CHANNEL = os.environ.get('TG_CHANNEL', 'DarAltowhid_online')
OUT = os.environ.get('NEWS_OUT', 'library/news.json')
KEEP = 60
MAX_TEXT = 1500
FETCH = 40


def fail(msg):
    print('::error title=Telegram channel::%s' % msg)
    print('ERROR: %s' % msg)
    sys.exit(1)


def load_old():
    try:
        with open(OUT, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


async def run():
    try:
        api_id = int(os.environ['TG_API_ID'])
        api_hash = os.environ['TG_API_HASH']
        session = os.environ['TG_SESSION']
    except Exception:
        fail('secrets TG_API_ID / TG_API_HASH / TG_SESSION are missing or wrong')
    client = TelegramClient(StringSession(session), api_id, api_hash)
    await client.connect()
    try:
        if not await client.is_user_authorized():
            fail('the saved Telegram session is no longer valid. Run tools/make_session.py again and update the TG_SESSION secret.')
        try:
            ent = await client.get_entity(CHANNEL)
        except Exception as e:
            fail('cannot open @%s with this account (%s). Is the account a member of the channel?' % (CHANNEL, e))
        title = getattr(ent, 'title', None) or CHANNEL
        found = []
        async for m in client.iter_messages(ent, limit=FETCH):
            text = (m.message or '').strip()[:MAX_TEXT]
            media = []
            if m.photo:
                media.append('photo')
            if m.video or m.video_note:
                media.append('video')
            if m.voice or m.audio:
                media.append('audio')
            if m.document and not (m.video or m.video_note or m.voice or m.audio):
                media.append('file')
            if m.poll:
                media.append('poll')
            if not text and not media:
                continue
            d = m.date.astimezone(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S+00:00')
            p = {'id': m.id, 'd': d, 'x': text, 'l': 'https://t.me/%s/%d' % (CHANNEL, m.id)}
            if media:
                p['m'] = media
            if m.fwd_from:
                p['fw'] = 1
            found.append(p)
        return title, found
    finally:
        await client.disconnect()


def main():
    old = load_old()
    posts = {p['id']: p for p in old.get('posts', []) if isinstance(p, dict) and 'id' in p}
    title, found = asyncio.run(run())
    got = 0
    for p in found:
        if p['id'] not in posts:
            got += 1
        else:
            if posts[p['id']].get('i') and 'i' not in p:
                p['i'] = posts[p['id']]['i']
        posts[p['id']] = p
    out = sorted(posts.values(), key=lambda p: -p['id'])[:KEEP]
    data = {'ch': CHANNEL, 'title': title, 'link': 'https://t.me/%s' % CHANNEL, 'posts': out}
    if old.get('posts') != out or old.get('title') != title:
        data['updated'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    else:
        data['updated'] = old.get('updated', '')
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('%d new post(s), %d kept' % (got, len(out)))


if __name__ == '__main__':
    main()
