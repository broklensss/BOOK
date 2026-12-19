#!/usr/bin/env python3
"""Bulk import: turns a folder of PDFs into ready-to-upload book folders for the app.

    pip install pymupdf
    python import_books.py  SRC_DIR  OUT_DIR  [--base https://files.example.com/books/] [--merge index.json]
                            [--width 1000] [--quality 70] [--ocr]

* every sub-folder of SRC_DIR becomes a category level:  SRC/علوم/حدیث/x.pdf  ->  category "علوم/حدیث"
* file name "المؤلف - عنوان الكتاب.pdf" gives author + title (without " - " the whole name is the title)
* per book OUT_DIR/<id>/ gets: p-001.jpg ... , text.dat (searchable text), toc.dat (table of contents)
* OUT_DIR/index.json = the merged library index (put it in library/index.json of the GitHub repo)
* --base : the public URL under which OUT_DIR's book folders will be uploaded (your server). The app then loads
           pages from  <base><id>/p-001.jpg . Without --base the books are expected inside library/ on GitHub.
* --ocr  : pages without a text layer are read with Tesseract (needs: pip install pytesseract + Tesseract with 'ara').
Re-running skips books that are already converted (the id is derived from the file path).
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time

try:
    import pymupdf as fitz  # PyMuPDF (new name)
except ImportError:
    try:
        import fitz  # PyMuPDF (old name)
    except ImportError:
        sys.exit('Install PyMuPDF first:  pip install pymupdf')


def book_id(rel):
    return 'b' + hashlib.sha1(rel.replace('\\', '/').encode('utf-8')).hexdigest()[:10]


def split_name(stem):
    for sep in (' - ', ' – ', ' — ', ' _ '):
        if sep in stem:
            a, t = stem.split(sep, 1)
            if a.strip() and t.strip():
                return a.strip(), t.strip()
    return '', stem.strip()


def ocr_page(page, zoom=2.0):
    try:
        import pytesseract
        from PIL import Image
        import io
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        img = Image.open(io.BytesIO(pix.tobytes('png')))
        return pytesseract.image_to_string(img, lang='ara')
    except Exception as e:
        print('   (OCR failed: %s)' % e)
        return ''


def convert(pdf, outdir, width, quality, ocr):
    doc = fitz.open(pdf)
    n = doc.page_count
    os.makedirs(outdir, exist_ok=True)
    texts, w0, h0, has_text = [], 0, 0, 0
    for i in range(n):
        page = doc[i]
        scale = width / max(1.0, page.rect.width)
        pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
        if i == 0:
            w0, h0 = pix.width, pix.height
        pix.save(os.path.join(outdir, 'p-%03d.jpg' % (i + 1)), jpg_quality=quality)
        t = page.get_text('text') or ''
        if ocr and len(t.strip()) < 15:
            t = ocr_page(page)
        t = re.sub(r'\s+', ' ', t).strip()
        if len(t) >= 15:
            has_text += 1
        texts.append(t)
        if (i + 1) % 25 == 0:
            print('   %d / %d' % (i + 1, n))
    tx = has_text >= max(1, n // 10)
    if tx:
        with open(os.path.join(outdir, 'text.dat'), 'w', encoding='utf-8') as f:
            json.dump({'pages': texts}, f, ensure_ascii=False, separators=(',', ':'))
    toc = [[lv, ttl.strip(), pg] for lv, ttl, pg in doc.get_toc(simple=True) if pg >= 1 and ttl.strip()]
    if toc:
        with open(os.path.join(outdir, 'toc.dat'), 'w', encoding='utf-8') as f:
            json.dump(toc, f, ensure_ascii=False, separators=(',', ':'))
    doc.close()
    return n, w0, h0, tx, bool(toc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('out')
    ap.add_argument('--base', default='')
    ap.add_argument('--merge', default='')
    ap.add_argument('--width', type=int, default=1000)
    ap.add_argument('--quality', type=int, default=70)
    ap.add_argument('--ocr', action='store_true')
    a = ap.parse_args()
    base = a.base.strip()
    if base and not base.endswith('/'):
        base += '/'

    old = {}
    if a.merge and os.path.isfile(a.merge):
        with open(a.merge, encoding='utf-8') as f:
            old = {b['id']: b for b in json.load(f).get('books', [])}
    meta_file = os.path.join(a.out, '.import_meta.json')
    meta = {}
    if os.path.isfile(meta_file):
        with open(meta_file, encoding='utf-8') as f:
            meta = json.load(f)

    pdfs = []
    for root, _, files in os.walk(a.src):
        for fn in files:
            if fn.lower().endswith('.pdf'):
                pdfs.append(os.path.join(root, fn))
    pdfs.sort()
    print('%d PDF file(s) found' % len(pdfs))
    os.makedirs(a.out, exist_ok=True)
    failed = []
    for k, pdf in enumerate(pdfs, 1):
        rel = os.path.relpath(pdf, a.src)
        bid = book_id(rel)
        parts = rel.replace('\\', '/').split('/')
        cat = '/'.join(p.strip() for p in parts[:-1] if p.strip())
        au, title = split_name(os.path.splitext(parts[-1])[0])
        print('[%d/%d] %s' % (k, len(pdfs), rel))
        info = meta.get(bid)
        if not info:
            try:
                n, w, h, tx, toc = convert(pdf, os.path.join(a.out, bid), a.width, a.quality, a.ocr)
            except Exception as e:
                print('   FAILED: %s' % e)
                failed.append(rel)
                continue
            info = {'count': n, 'w': w, 'h': h, 'tx': tx, 'toc': toc}
            meta[bid] = info
            with open(meta_file, 'w', encoding='utf-8') as f:
                json.dump(meta, f)
        else:
            print('   already converted, skipped')
        e = {'id': bid, 'title': title, 'count': info['count'], 'w': info['w'], 'h': info['h'],
             'added': old.get(bid, {}).get('added') or int(time.time() * 1000)}
        if au:
            e['au'] = au
        if cat:
            e['cat'] = cat
        if info.get('tx'):
            e['tx'] = 1
        if info.get('toc'):
            e['toc'] = 1
        if base:
            e['base'] = base + bid + '/'
        old[bid] = dict(old.get(bid, {}), **e)

    books = sorted(old.values(), key=lambda b: (b.get('cat', ''), b.get('title', '')))
    with open(os.path.join(a.out, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump({'books': books}, f, ensure_ascii=False, indent=1)
    print('\nDone. %d book(s) in index.json, %d failed.' % (len(books), len(failed)))
    for r in failed:
        print('  failed:', r)
    print('Next: upload the book folders from "%s" to %s and put index.json into library/index.json of the GitHub repo.'
          % (a.out, base or 'library/ in the repo'))


if __name__ == '__main__':
    main()
