package com.bench.library;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Small HTTP server for phone-to-phone file transfer without internet.
 * The other phone only needs a browser: it opens http://IP:PORT/TOKEN/ , downloads the shared files
 * and (in receive mode) uploads files to this phone. Every URL contains a random token.
 */
class TransferServer {
    private static final int BUF = 256 * 1024;   // large blocks: much higher throughput over Wi-Fi
    static class Item {
        final Uri uri;
        final String name, mime;
        final long size;

        Item(Uri uri, String name, String mime, long size) {
            this.uri = uri;
            this.name = name;
            this.mime = mime;
            this.size = size;
        }
    }

    private final Context ctx;
    private final String token;
    private final boolean receive;
    private final List<Item> items = new CopyOnWriteArrayList<Item>();
    private final List<Socket> open = Collections.synchronizedList(new ArrayList<Socket>());
    private ServerSocket server;
    private volatile boolean running;
    private byte[] page;

    final AtomicInteger hits = new AtomicInteger(), sentFiles = new AtomicInteger(), recvFiles = new AtomicInteger();
    final AtomicLong sentBytes = new AtomicLong(), recvBytes = new AtomicLong();
    volatile String lastErr = "";

    /** one entry per phone that talked to the server (many phones can be connected at the same time) */
    static class Client {
        final AtomicInteger done = new AtomicInteger(), active = new AtomicInteger();
        volatile long seen;
    }

    private final Map<String, Client> clients = new ConcurrentHashMap<String, Client>();
    private final Map<String, String> activeNames = new ConcurrentHashMap<String, String>();

    private Client client(String ip) {
        Client c = clients.get(ip);
        if (c == null) {
            Client n = new Client();
            Client o = ((ConcurrentHashMap<String, Client>) clients).putIfAbsent(ip, n);
            c = o == null ? n : o;
        }
        c.seen = System.currentTimeMillis();
        return c;
    }
    final List<String> recvNames = Collections.synchronizedList(new ArrayList<String>());

    TransferServer(Context ctx, String token, boolean receive) {
        this.ctx = ctx.getApplicationContext();
        this.token = token;
        this.receive = receive;
    }

    void addAll(List<Item> l) {
        items.addAll(l);
    }

    int start() throws IOException {
        ServerSocket s = null;
        for (int p = 8200; p < 8300 && s == null; p++) {
            try {
                ServerSocket t = new ServerSocket();
                t.setReuseAddress(true);
                t.setReceiveBufferSize(1 << 20);
                t.bind(new java.net.InetSocketAddress(p), 256);
                s = t;
            } catch (IOException ignored) {
                s = null;
            }
        }
        if (s == null) throw new IOException("no free port");
        server = s;
        running = true;
        final ServerSocket ss = s;
        new Thread(new Runnable() {
            @Override
            public void run() {
                while (running) {
                    try {
                        final Socket c = ss.accept();
                        new Thread(new Runnable() {
                            @Override
                            public void run() {
                                handle(c);
                            }
                        }).start();
                    } catch (IOException e) {
                        break;
                    }
                }
            }
        }).start();
        return s.getLocalPort();
    }

    void stop() {
        running = false;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
        }
        server = null;
        synchronized (open) {
            for (Socket c : open) {
                try {
                    c.close();
                } catch (IOException ignored) {
                }
            }
            open.clear();
        }
    }

    String statusJson() {
        try {
            JSONObject o = new JSONObject();
            int active = 0, finished = 0, total = items.size();
            long now = System.currentTimeMillis();
            int online = 0;
            for (Client c : clients.values()) {
                if (c.active.get() > 0) active++;
                if (total > 0 && c.done.get() >= total) finished++;
                if (c.active.get() > 0 || now - c.seen < 20000) online++;
            }
            o.put("hits", hits.get());
            o.put("clients", clients.size());
            o.put("online", online);
            o.put("active", active);
            o.put("finished", finished);
            o.put("sent", sentFiles.get());
            o.put("sentKb", sentBytes.get() / 1024);
            o.put("recv", recvFiles.get());
            o.put("recvKb", recvBytes.get() / 1024);
            o.put("err", lastErr);
            o.put("total", total);
            JSONArray cur = new JSONArray();
            int k = 0;
            for (String v : activeNames.values()) {
                if (k++ >= 3) break;
                cur.put(v);
            }
            o.put("cur", cur);
            JSONArray a = new JSONArray();
            synchronized (recvNames) {
                int from = Math.max(0, recvNames.size() - 5);
                for (int i = from; i < recvNames.size(); i++) a.put(recvNames.get(i));
            }
            o.put("names", a);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ---------- HTTP ----------

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int ch;
        while ((ch = in.read()) >= 0) {
            if (ch == '\n') break;
            if (ch != '\r') b.write(ch);
            if (b.size() > 8192) throw new IOException("header too long");
        }
        if (ch < 0 && b.size() == 0) return null;
        return b.toString("ISO-8859-1");
    }

    private static void reply(OutputStream o, int code, String text, String type, byte[] body, boolean head) throws IOException {
        String h = "HTTP/1.1 " + code + " " + text + "\r\nContent-Type: " + type
                + "\r\nContent-Length: " + body.length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        o.write(h.getBytes("ISO-8859-1"));
        if (!head) o.write(body);
        o.flush();
    }

    private void handle(Socket c) {
        open.add(c);
        try {
            c.setSoTimeout(60000);
            c.setTcpNoDelay(true);
            c.setSendBufferSize(1 << 20);
            BufferedInputStream in = new BufferedInputStream(c.getInputStream(), BUF);
            OutputStream o = c.getOutputStream();
            String line = readLine(in);
            if (line == null) return;
            String l, range = null;
            long clen = -1;
            while ((l = readLine(in)) != null && l.length() > 0) {
                String lc = l.toLowerCase();
                if (lc.startsWith("range:")) range = l.substring(6).trim();
                else if (lc.startsWith("content-length:")) {
                    try {
                        clen = Long.parseLong(l.substring(15).trim());
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            String[] parts = line.split(" ");
            String method = parts.length > 0 ? parts[0] : "GET";
            String path = parts.length > 1 ? parts[1] : "/";
            String query = "";
            int q = path.indexOf('?');
            if (q >= 0) {
                query = path.substring(q + 1);
                path = path.substring(0, q);
            }
            boolean head = method.equals("HEAD");
            String pre = "/" + token;
            if (!(path.equals(pre) || path.startsWith(pre + "/"))) {
                reply(o, 404, "Not Found", "text/plain", new byte[0], head);
                return;
            }
            hits.incrementAndGet();
            String ip = c.getInetAddress() == null ? "?" : c.getInetAddress().getHostAddress();
            client(ip);
            String rest = path.substring(pre.length());
            if (rest.length() == 0) {
                String h = "HTTP/1.1 302 Found\r\nLocation: " + pre + "/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                o.write(h.getBytes("ISO-8859-1"));
                o.flush();
            } else if (rest.equals("/")) {
                reply(o, 200, "OK", "text/html; charset=utf-8", pageBytes(), head);
            } else if (rest.equals("/list")) {
                JSONObject j = new JSONObject();
                JSONArray a = new JSONArray();
                for (int i = 0; i < items.size(); i++) {
                    Item it = items.get(i);
                    JSONObject x = new JSONObject();
                    x.put("id", i);
                    x.put("name", it.name);
                    x.put("size", it.size);
                    a.put(x);
                }
                j.put("items", a);
                j.put("receive", receive);
                reply(o, 200, "OK", "application/json; charset=utf-8", j.toString().getBytes("UTF-8"), head);
            } else if (rest.startsWith("/f/")) {
                int idx;
                try {
                    idx = Integer.parseInt(rest.substring(3));
                } catch (NumberFormatException e) {
                    idx = -1;
                }
                if (idx < 0 || idx >= items.size()) reply(o, 404, "Not Found", "text/plain", new byte[0], head);
                else sendFile(o, items.get(idx), range, head, ip);
            } else if (rest.equals("/all.zip") && !items.isEmpty()) {
                sendZip(o, head, ip);
            } else if (rest.equals("/up") && method.equals("POST")) {
                if (!receive) reply(o, 403, "Forbidden", "text/plain", "receive is off".getBytes("UTF-8"), false);
                else if (clen < 0) reply(o, 411, "Length Required", "text/plain", new byte[0], false);
                else receiveFile(in, o, query, clen, ip);
            } else {
                reply(o, 404, "Not Found", "text/plain", new byte[0], head);
            }
            o.flush();
            try {
                c.shutdownOutput();
                c.setSoTimeout(1500);
                while (in.read() >= 0) { /* let the peer finish */ }
            } catch (IOException ignored) {
            }
        } catch (Throwable e) {
            lastErr = String.valueOf(e.getMessage());
        } finally {
            open.remove(c);
            try {
                c.close();
            } catch (IOException ignored) {
            }
        }
    }

    private byte[] pageBytes() throws IOException {
        if (page == null) {
            InputStream in = ctx.getAssets().open("www/transfer.html");
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            in.close();
            page = b.toByteArray();
        }
        return page;
    }

    // ---------- download from this phone ----------

    private static String asciiName(String n) {
        return n.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    private void sendFile(OutputStream o, Item it, String range, boolean head, String ip) throws IOException {
        long total = it.size, from = 0, to = total - 1;
        boolean known = total >= 0, partial = false;
        if (known && range != null && range.startsWith("bytes=")) {
            try {
                String[] rg = range.substring(6).split("-", -1);
                if (rg[0].length() > 0) from = Long.parseLong(rg[0].trim());
                if (rg.length > 1 && rg[1].trim().length() > 0) to = Math.min(total - 1, Long.parseLong(rg[1].trim()));
                if (rg[0].length() == 0 && rg.length > 1 && rg[1].trim().length() > 0) {
                    from = Math.max(0, total - Long.parseLong(rg[1].trim()));
                    to = total - 1;
                }
                partial = from >= 0 && from <= to;
            } catch (NumberFormatException e) {
                partial = false;
            }
            if (!partial) {
                String h = "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + total
                        + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                o.write(h.getBytes("ISO-8859-1"));
                return;
            }
        }
        if (!partial) {
            from = 0;
            to = total - 1;
        }
        long len = known ? to - from + 1 : -1;
        String enc = URLEncoder.encode(it.name, "UTF-8").replace("+", "%20");
        String h = (partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n")
                + "Content-Type: " + (it.mime == null || it.mime.length() == 0 ? "application/octet-stream" : it.mime) + "\r\n"
                + (known ? "Content-Length: " + len + "\r\n" : "")
                + (partial ? "Content-Range: bytes " + from + "-" + to + "/" + total + "\r\n" : "")
                + (known ? "Accept-Ranges: bytes\r\n" : "")
                + "Cache-Control: no-store\r\n"
                + "Content-Disposition: attachment; filename=\"" + asciiName(it.name) + "\"; filename*=UTF-8''" + enc + "\r\n"
                + "Connection: close\r\n\r\n";
        o.write(h.getBytes("ISO-8859-1"));
        if (head) return;
        InputStream in = ctx.getContentResolver().openInputStream(it.uri);
        if (in == null) throw new IOException("cannot open " + it.name);
        Client cl = client(ip);
        String key = ip + "#" + Thread.currentThread().getId();
        activeNames.put(key, it.name);
        cl.active.incrementAndGet();
        try {
            long skipped = 0;
            while (skipped < from) {
                long k = in.skip(from - skipped);
                if (k <= 0) break;
                skipped += k;
            }
            byte[] buf = new byte[BUF];
            long left = known ? len : Long.MAX_VALUE;
            while (left > 0) {
                int n = in.read(buf, 0, (int) Math.min(buf.length, left));
                if (n <= 0) break;
                o.write(buf, 0, n);
                left -= n;
                sentBytes.addAndGet(n);
            }
            if (known && left > 0) throw new IOException("short read");
            o.flush();
            if (!known || to == total - 1) {
                sentFiles.incrementAndGet();
                cl.done.incrementAndGet();
            }
        } finally {
            cl.active.decrementAndGet();
            activeNames.remove(key);
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
    }

    // ---------- everything in one ZIP (one tap for the other phone) ----------

    private void sendZip(OutputStream o, boolean head, String ip) throws IOException {
        String h = "HTTP/1.1 200 OK\r\nContent-Type: application/zip\r\nCache-Control: no-store\r\n"
                + "Content-Disposition: attachment; filename=\"BookApp-files.zip\"\r\nConnection: close\r\n\r\n";
        o.write(h.getBytes("ISO-8859-1"));
        if (head) return;
        Client cl = client(ip);
        String key = ip + "#" + Thread.currentThread().getId();
        activeNames.put(key, "ZIP");
        cl.active.incrementAndGet();
        try {
            ZipOutputStream z = new ZipOutputStream(new java.io.BufferedOutputStream(o, BUF));
            z.setLevel(0);
            java.util.HashSet<String> used = new java.util.HashSet<String>();
            byte[] buf = new byte[BUF];
            for (Item it : items) {
                String n = cleanName(it.name);
                String base = n, ext = "";
                int dot = n.lastIndexOf('.');
                if (dot > 0) {
                    base = n.substring(0, dot);
                    ext = n.substring(dot);
                }
                for (int i = 1; used.contains(n); i++) n = base + " (" + i + ")" + ext;
                used.add(n);
                InputStream in = ctx.getContentResolver().openInputStream(it.uri);
                if (in == null) continue;
                try {
                    z.putNextEntry(new ZipEntry(n));
                    int r;
                    while ((r = in.read(buf)) > 0) {
                        z.write(buf, 0, r);
                        sentBytes.addAndGet(r);
                    }
                    z.closeEntry();
                } finally {
                    in.close();
                }
                sentFiles.incrementAndGet();
                cl.done.incrementAndGet();
            }
            z.finish();
            z.flush();
        } finally {
            cl.active.decrementAndGet();
            activeNames.remove(key);
        }
    }

    // ---------- upload to this phone ----------

    private static String cleanName(String raw) {
        String n = raw == null ? "" : raw;
        int s = Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\'));
        if (s >= 0) n = n.substring(s + 1);
        n = n.replaceAll("[\\p{Cntrl}:*?\"<>|]", "_").trim();
        if (n.startsWith(".")) n = "_" + n;
        if (n.length() > 120) n = n.substring(n.length() - 120);
        return n.length() == 0 ? "file" : n;
    }

    private static String mimeOf(String name) {
        int d = name.lastIndexOf('.');
        if (d >= 0) {
            String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(d + 1).toLowerCase());
            if (m != null) return m;
        }
        return "application/octet-stream";
    }

    private static File uniqueFile(File dir, String name) {
        File f = new File(dir, name);
        if (!f.exists()) return f;
        int d = name.lastIndexOf('.');
        String base = d > 0 ? name.substring(0, d) : name, ext = d > 0 ? name.substring(d) : "";
        for (int i = 1; i < 1000; i++) {
            f = new File(dir, base + " (" + i + ")" + ext);
            if (!f.exists()) return f;
        }
        return new File(dir, System.currentTimeMillis() + "_" + name);
    }

    private void receiveFile(InputStream in, OutputStream o, String query, long clen, String ip) throws IOException {
        String name = "file";
        for (String kv : query.split("&")) {
            if (kv.startsWith("name=")) {
                try {
                    name = URLDecoder.decode(kv.substring(5), "UTF-8");
                } catch (Exception ignored) {
                }
            }
        }
        name = cleanName(name);
        String mime = mimeOf(name);
        OutputStream out;
        Uri uri = null;
        File file = null;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/BookApp");
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = ctx.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("cannot create file");
            out = ctx.getContentResolver().openOutputStream(uri);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "BookApp");
            dir.mkdirs();
            file = uniqueFile(dir, name);
            out = new FileOutputStream(file);
        }
        if (out == null) throw new IOException("cannot open output");
        boolean ok = false;
        Client cl = client(ip);
        String key = ip + "#" + Thread.currentThread().getId();
        activeNames.put(key, name);
        cl.active.incrementAndGet();
        try {
            byte[] buf = new byte[BUF];
            long left = clen;
            while (left > 0) {
                int n = in.read(buf, 0, (int) Math.min(buf.length, left));
                if (n < 0) throw new IOException("connection lost");
                out.write(buf, 0, n);
                left -= n;
                recvBytes.addAndGet(n);
            }
            out.flush();
            ok = true;
        } finally {
            cl.active.decrementAndGet();
            activeNames.remove(key);
            try {
                out.close();
            } catch (IOException ignored) {
            }
            if (ok) {
                if (uri != null) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.IS_PENDING, 0);
                    ctx.getContentResolver().update(uri, v, null, null);
                }
                recvFiles.incrementAndGet();
                cl.done.incrementAndGet();
                recvNames.add(name);
            } else {
                if (uri != null) ctx.getContentResolver().delete(uri, null, null);
                if (file != null) file.delete();
            }
        }
        reply(o, 200, "OK", "text/plain", "ok".getBytes("UTF-8"), false);
    }
}
