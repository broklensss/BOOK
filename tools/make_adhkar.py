# -*- coding: utf-8 -*-
"""Builds assets/www/data/adhkar.json.
Sources: adhkar_source_hisn.json (rn0x/Adhkar-json, Hisn al-Muslim) and adhkar_source_morning_evening.json
(Seen-Arabic/Morning-And-Evening-Adhkar-DB). Quranic passages are replaced by the exact mushaf text from quran.json."""
import json, re, os
T = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(T, '../app/src/main/assets/www/data/')
Q = json.load(open(W + 'quran.json', encoding='utf8'))

def sk(t):
    t = re.sub('[أإآٱ]', 'ا', t)
    t = ''.join(c for c in t if 'ء' <= c <= 'ي' and c != 'ـ')
    t = re.sub('[اوىيءئؤ]', '', t).replace('ة', 'ت').replace('ه', 'ه')
    return re.sub(r'(.)\1+', r'\1', t)          # uthmani writes some doubled letters once

SUR = []   # per surah: (letters, start positions of words, words as (ayah, index))
for s in Q:
    letters = ''; starts = {}; ends = {}; words = []
    for a, (kf, std) in enumerate(zip(s['v'], s['c']), 1):
        w_std = [w for w in std.split() if sk(w) or re.search('[ء-ي]', w)]
        w_kf = [w for w in kf.replace('\xa0', ' ').split() if re.search('[ء-ي]', w)]
        for i, w in enumerate(w_std):
            starts.setdefault(len(letters), len(words))
            k = sk(w)
            letters += k; ends[len(letters)] = len(words); words.append((a, i))
    SUR.append((letters, starts, ends, words))

def find_quran(text):
    """returns (surah, first_word, last_word) when text is exactly a run of whole Quran words"""
    k = ''.join(sk(w) for w in text.split())
    if len(k) < 6: return None
    for n, (letters, starts, ends, words) in enumerate(SUR, 1):
        p = letters.find(k)
        while p >= 0:
            if p in starts and p + len(k) in ends: return (n, starts[p], ends[p + len(k)])
            p = letters.find(k, p + 1)
    return None

def mark(n): return '\xa0' + ''.join(chr(0x660 + int(c)) for c in str(n))

def mushaf(m):
    n, i, j = m; s = Q[n - 1]; words = SUR[n - 1][3]
    out_kf = []; out_std = []
    a1, w1 = words[i]; a2, w2 = words[j]
    for a in range(a1, a2 + 1):
        kf = [w for w in s['v'][a - 1].replace('\xa0', ' ').split() if re.search('[ء-ي]', w)]
        std = [w for w in s['c'][a - 1].split() if sk(w) or re.search('[ء-ي]', w)]
        lo = w1 if a == a1 else 0; hi = w2 + 1 if a == a2 else len(std)
        whole_end = hi >= len(std)
        out_kf.append(' '.join(kf[lo:hi] if not whole_end else kf[lo:]) + (mark(a) if whole_end else ''))
        out_std.append(' '.join(std[lo:hi]))
    ref = '%d:%d' % (n, a1) + ('-%d' % a2 if a2 != a1 else '')
    return ['q', ' '.join(out_kf), ' '.join(out_std), ref]

BISM = ['q', Q[0]['v'][0], Q[0]['c'][0], '1:1']
report = []

def clean(t):
    t = t.replace('ـ', '').replace('((', '«').replace('))', '»').replace('*', '')
    t = re.sub(r' +([\u064b-\u0652])', r'\1', t)        # a vowel mark separated from its letter
    t = re.sub('\u064e\u0627\u064e', '\u064e\u0627', t)   # stray vowel on a long alef (قَاَلَ)
    t = re.sub(r'\s+([،,.:؛])', r'\1', t)
    t = re.sub(r'\s+', ' ', t).strip(' \n\r\t.,،')
    if t.startswith('«') and t.endswith('»') and t.count('«') == 1: t = t[1:-1].strip()
    return t

def segments(text, ident):
    parts = []
    def plain(t):
        t = clean(t)
        if not t: return
        if sk(t) == sk(BISM[2]): parts.append(BISM); return
        b = re.search(r'بسم الله الرحمن الرحيم\s*$', t)
        if b:
            plain(t[:b.start()]); parts.append(BISM); return
        if not re.search('[ء-ي]', t): return
        parts.append(['t', t])
    pos = 0
    for m in re.finditer(r'﴿(.*?)﴾', text, re.S):
        plain(text[pos:m.start()])
        inner = m.group(1)
        found = find_quran(inner)
        if not found:                                     # several verses that may skip a basmala
            sub = [x for x in re.split(r'بسم الله الرحمن الرحيم', inner) if x.strip()]
            f2 = [find_quran(x) for x in sub]
            if sub and all(f2): parts.extend(mushaf(f) for f in f2)
            else: report.append((ident, inner[:90])); parts.append(['t', '﴿' + clean(inner) + '﴾'])
        else: parts.append(mushaf(found))
        pos = m.end()
    tail = text[pos:]
    bare = clean(tail)
    f = find_quran(bare) if pos == 0 and len(sk(bare)) >= 12 else None   # a whole item that is Quran without brackets
    if f: parts.append(mushaf(f))
    else: plain(tail)
    return parts

H = json.load(open(os.path.join(T, 'adhkar_source_hisn.json'), encoding='utf8'))
M = json.load(open(os.path.join(T, 'adhkar_source_morning_evening.json'), encoding='utf-8-sig'))
out = []
for cid, name, fa, kind in [(1, 'أذكار الصباح', 'اذکار صبح', 1), (200, 'أذكار المساء', 'اذکار شام', 2)]:
    items = []
    for x in sorted(M, key=lambda x: x['order']):
        if x['type'] not in (0, kind): continue
        src = re.sub(r'\s+', ' ', x.get('source') or '').strip()
        items.append({'p': segments(x['content'], (cid, x['order'])), 'n': int(x['count']), 's': src if len(src) <= 150 else src[:150].rsplit(' ', 1)[0] + '…'})
    out.append({'id': cid, 'c': name, 'fa': fa, 'a': items})
for c in H:
    if c['id'] == 1: continue
    out.append({'id': c['id'], 'c': c['category'].strip(), 'a': [{'p': segments(x['text'], (c['id'], i)), 'n': int(x.get('count') or 1)} for i, x in enumerate(c['array'])]})
json.dump(out, open(W + 'adhkar.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
q = sum(1 for c in out for x in c['a'] for p in x['p'] if p[0] == 'q')
print('categories', len(out), 'items', sum(len(c['a']) for c in out), 'mushaf passages', q, 'unmatched', len(report))
for r in report: print('  UNMATCHED', r)
for c in out[:2]:
    for x in c['a'][:6]: print(c['id'], x['n'], [(p[0], p[3] if p[0] == 'q' else p[1][:40]) for p in x['p']])
