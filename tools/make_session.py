"""Run ONCE on your own computer with the SECONDARY Telegram account:
    pip install telethon
    python make_session.py
It asks for api_id, api_hash, the phone number and the login code, then prints a long
text (the session). Put that text in the GitHub secret TG_SESSION. Never share it:
whoever has it can use that Telegram account."""
from telethon import TelegramClient
from telethon.sessions import StringSession

api_id = int(input('api_id: ').strip())
api_hash = input('api_hash: ').strip()
with TelegramClient(StringSession(), api_id, api_hash) as c:
    s = c.session.save()
open('session.txt', 'w').write(s)
print('\nDone. The session was saved in session.txt (copy its content into the TG_SESSION secret, then delete the file).')
