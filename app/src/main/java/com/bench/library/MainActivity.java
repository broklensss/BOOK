package com.bench.library;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.os.Environment;
import android.provider.MediaStore;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.net.URL;
import java.util.HashMap;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.local";
    private static final String RAW = "raw.githubusercontent.com";
    private static final int REQ_PDF = 2;
    private static final int REQ_AUDIO = 3;

    private final Object lock = new Object();
    private WebView web;
    private PdfRenderer renderer;
    private ParcelFileDescriptor pfd;
    private ApkServer apkServer;
    private HotspotHelper hotspot;
    private boolean fsOn;
    private TextToSpeech tts;
    private boolean ttsReady;
    private String pendingText;
    private float pendingRate = 0.9f;
    private float pendingPitch = 1f;
    private String pendingVoice = "";
    private static final int REQ_PERM = 3;
    private static final int REQ_STORAGE = 4;
    private static final int REQ_SEND = 5;
    private static final int REQ_PDFVIEW = 7;
    private boolean fastWifi = true, p2pTried;
    private android.net.wifi.WifiManager.WifiLock wifiLock;
    private android.graphics.pdf.PdfRenderer pdfDoc;
    private android.os.ParcelFileDescriptor pdfFd;
    private int pdfGen;
    private Uri pendingPdf;
    private final Object pdfLock = new Object();
    private static final int REQ_TSTORE = 6;
    private TransferServer transfer;
    private final java.util.List<TransferServer.Item> pendingFiles = new java.util.ArrayList<TransferServer.Item>();
    private boolean transferMode, transferReceive, transferWithApp;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return serve(r.getUrl(), r.getRequestHeaders());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !HOST.equals(Uri.parse(url).getHost());
            }
        });
        if (b == null) {
            pendingPdf = pdfFrom(getIntent());
            web.loadUrl("https://" + HOST + "/index.html");
        }
        else web.restoreState(b);
    }

    // ---------- request routing ----------

    private WebResourceResponse serve(Uri u, Map<String, String> hdr) {
        String h = u.getHost();
        if (HOST.equals(h)) {
            String lp = u.getPath();
            if (lp != null && lp.startsWith("/_pdf/")) return pdfPage(lp);
            return asset(u);
        }
        String p = u.getPath();
        if (p != null && AUDIO_RE.matcher(p).find()) {
            File af = audioFile(u.toString());
            if (af.isFile()) return serveAudioFile(af, p, hdr);
        }
        if (RAW.equals(h) && p != null && p.contains("/library/") && !p.contains("/library/audio/")) return proxy(u, p);
        if (h != null && p != null && bookHosts.contains(h.toLowerCase()) && BOOKFILE_RE.matcher(p).find())
            return proxy(u, "/" + h.toLowerCase() + p);
        return null;
    }

    // ---------- offline audio (private storage, removed with the app) ----------

    private static final java.util.regex.Pattern AUDIO_RE = java.util.regex.Pattern.compile(
            "\\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|amr|mp4)$", java.util.regex.Pattern.CASE_INSENSITIVE);
    // hosts (e.g. your own file server) that hold book pages; their images/text are cached like GitHub's
    private final java.util.Set<String> bookHosts = java.util.Collections.synchronizedSet(new java.util.HashSet<String>());
    private static final java.util.regex.Pattern BOOKFILE_RE = java.util.regex.Pattern.compile(
            "\\.(jpe?g|png|webp|dat|txt|json)$", java.util.regex.Pattern.CASE_INSENSITIVE);
    private final ExecutorService dlPool = Executors.newSingleThreadExecutor();
    private volatile int dlGen = 0;

    private File audioDir() {
        File d = new File(getFilesDir(), "audio");
        d.mkdirs();
        return d;
    }

    private File audioFile(String url) {
        String k;
        try {
            byte[] b = MessageDigest.getInstance("SHA-1").digest(url.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < b.length; i++) sb.append(String.format("%02x", b[i] & 0xff));
            k = sb.toString();
        } catch (Exception e) {
            k = String.valueOf(url.hashCode());
        }
        return new File(audioDir(), k + ".a");
    }

    private static long dirSize(File d, boolean skipText) {
        long n = 0;
        File[] fs = d.listFiles();
        if (fs == null) return 0;
        for (int i = 0; i < fs.length; i++) {
            File f = fs[i];
            if (f.isDirectory()) n += dirSize(f, skipText);
            else if (!(skipText && (f.getName().endsWith(".json") || f.getName().endsWith(".txt")))) n += f.length();
        }
        return n;
    }

    private static class LimIn extends InputStream {
        private final InputStream in;
        private long left;
        LimIn(InputStream in, long left) { this.in = in; this.left = left; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int c = in.read();
            if (c >= 0) left--;
            return c;
        }
        @Override public int read(byte[] b, int o, int l) throws IOException {
            if (left <= 0) return -1;
            int n = in.read(b, o, (int) Math.min(l, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public void close() throws IOException { in.close(); }
    }

    private WebResourceResponse serveAudioFile(File f, String path, Map<String, String> hdr) {
        try {
            long len = f.length(), a = 0, z = len - 1;
            String rg = null;
            if (hdr != null) {
                for (Map.Entry<String, String> e : hdr.entrySet()) {
                    if ("range".equalsIgnoreCase(e.getKey())) rg = e.getValue();
                }
            }
            boolean part = false;
            if (rg != null && rg.startsWith("bytes=")) {
                String[] x = rg.substring(6).split("-", -1);
                try {
                    if (x[0].length() > 0) {
                        a = Long.parseLong(x[0].trim());
                        if (x.length > 1 && x[1].trim().length() > 0) z = Math.min(z, Long.parseLong(x[1].trim()));
                    } else if (x.length > 1 && x[1].trim().length() > 0) {
                        a = Math.max(0, len - Long.parseLong(x[1].trim()));
                    }
                    part = true;
                } catch (NumberFormatException ignored) { }
            }
            if (a > z || a >= len) {
                Map<String, String> m = cors();
                m.put("Content-Range", "bytes */" + len);
                return new WebResourceResponse("text/plain", "UTF-8", 416, "Range Not Satisfiable", m,
                        new ByteArrayInputStream(new byte[0]));
            }
            FileInputStream in = new FileInputStream(f);
            if (a > 0) in.skip(a);
            Map<String, String> m = cors();
            m.put("Accept-Ranges", "bytes");
            m.put("Content-Length", String.valueOf(z - a + 1));
            if (part) m.put("Content-Range", "bytes " + a + "-" + z + "/" + len);
            return new WebResourceResponse(audioMime(path), null, part ? 206 : 200, part ? "Partial Content" : "OK", m,
                    new LimIn(in, z - a + 1));
        } catch (IOException e) {
            return status(500, "Read error");
        }
    }

    private String audioMime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".mp3")) return "audio/mpeg";
        if (l.endsWith(".m4a") || l.endsWith(".mp4")) return "audio/mp4";
        if (l.endsWith(".aac")) return "audio/aac";
        if (l.endsWith(".ogg") || l.endsWith(".oga") || l.endsWith(".opus")) return "audio/ogg";
        if (l.endsWith(".wav")) return "audio/wav";
        if (l.endsWith(".flac")) return "audio/flac";
        return "application/octet-stream";
    }

    private void audioReport(String url, String st, long n) {
        js("window.onAudioDl&&window.onAudioDl(" + JSONObject.quote(url) + "," + JSONObject.quote(st) + "," + n + ")");
    }

    private void downloadAudio(String url, int gen) {
        if (gen != dlGen) { audioReport(url, "cancel", 0); return; }
        File f = audioFile(url);
        if (f.isFile() && f.length() > 0) { audioReport(url, "skip", f.length()); return; }
        File t = new File(f.getPath() + ".part");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(12000);
            c.setReadTimeout(30000);
            int code = c.getResponseCode();
            if (code != 200) { audioReport(url, "err:HTTP " + code, 0); return; }
            long total = c.getContentLength();
            if (total > 0 && getFilesDir().getUsableSpace() < total + 50L * 1024 * 1024) {
                audioReport(url, "err:مساحة الهاتف غير كافية", 0);
                return;
            }
            InputStream in = c.getInputStream();
            FileOutputStream out = new FileOutputStream(t);
            byte[] buf = new byte[32768];
            long got = 0, last = 0;
            int n;
            try {
                while ((n = in.read(buf)) > 0) {
                    if (gen != dlGen) throw new IOException("cancel");
                    out.write(buf, 0, n);
                    got += n;
                    if (got - last >= 524288) { last = got; audioReport(url, "p", got); }
                }
            } finally {
                try { in.close(); } catch (IOException ignored) { }
                try { out.close(); } catch (IOException ignored) { }
            }
            f.delete();
            if (!t.renameTo(f)) { audioReport(url, "err:Cache error", 0); return; }
            audioReport(url, "ok", got);
        } catch (IOException e) {
            t.delete();
            String m = String.valueOf(e.getMessage());
            audioReport(url, "cancel".equals(m) ? "cancel" : "err:" + m, 0);
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private WebResourceResponse asset(Uri u) {
        String p = u.getPath();
        if (p == null || p.equals("/")) p = "/index.html";
        try {
            InputStream in = getAssets().open("www" + p);
            return new WebResourceResponse(mime(p), "UTF-8", 200, "OK", cors(), in);
        } catch (IOException e) {
            return status(404, "Not Found");
        }
    }

    // Library files come from GitHub and are cached in the app's private storage.
    // Uninstalling the app removes the cache together with the app.
    private WebResourceResponse proxy(Uri u, String path) {
        File dir = new File(getFilesDir(), "cache");
        dir.mkdirs();
        File f = new File(dir, path.replaceAll("[^A-Za-z0-9._-]", "_"));
        boolean isIndex = path.endsWith(".json") || path.endsWith(".txt");
        if (isIndex || !f.exists()) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(u.toString()).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(25000);
                int code = c.getResponseCode();
                if (code == 200) {
                    File t = new File(dir, f.getName() + ".tmp");
                    copy(c.getInputStream(), new FileOutputStream(t));
                    f.delete();
                    if (!t.renameTo(f)) return status(500, "Cache error");
                } else if (code == 404 && !f.exists()) {
                    return status(404, "Not Found");
                } else if (!f.exists()) {
                    return status(504, "Bad Gateway");
                }
            } catch (IOException e) {
                if (!f.exists()) return status(504, "Offline");
            } finally {
                if (c != null) c.disconnect();
            }
        }
        try {
            return new WebResourceResponse(mime(path), isIndex ? "UTF-8" : null, 200, "OK", cors(),
                    new FileInputStream(f));
        } catch (IOException e) {
            return status(500, "Read error");
        }
    }

    private WebResourceResponse status(int code, String text) {
        return new WebResourceResponse("text/plain", "UTF-8", code, text, cors(),
                new ByteArrayInputStream(new byte[0]));
    }

    private Map<String, String> cors() {
        Map<String, String> m = new HashMap<String, String>();
        m.put("Access-Control-Allow-Origin", "*");
        return m;
    }

    private String mime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "application/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json")) return "application/json";
        if (l.endsWith(".txt")) return "text/plain";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        try {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            try { in.close(); } catch (IOException ignored) { }
            try { out.close(); } catch (IOException ignored) { }
        }
    }

    // ---------- PDF -> page images (admin upload) ----------

    private void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript(code, null);
            }
        });
    }

    private void closePdf() {
        try { if (renderer != null) renderer.close(); } catch (Throwable ignored) { }
        try { if (pfd != null) pfd.close(); } catch (Throwable ignored) { }
        renderer = null;
        pfd = null;
    }

    private void openPdf(Uri u) {
        String name = "book";
        Cursor c = null;
        try {
            c = getContentResolver().query(u, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int ix = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (ix >= 0) name = c.getString(ix);
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        try {
            int count;
            synchronized (lock) {
                closePdf();
                File f = new File(getCacheDir(), "pick.pdf");
                copy(getContentResolver().openInputStream(u), new FileOutputStream(f));
                pfd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
                renderer = new PdfRenderer(pfd);
                count = renderer.getPageCount();
            }
            js("window.onPdf&&window.onPdf(" + JSONObject.quote(name) + "," + count + ")");
        } catch (Throwable e) {
            js("window.onPdf&&window.onPdf(null,0)");
        }
    }

    private File audioFile() {
        return new File(getCacheDir(), "pick.audio");
    }

    private void openAudio(Uri u) {
        String name = "audio";
        Cursor c = null;
        try {
            c = getContentResolver().query(u, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int ix = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (ix >= 0) name = c.getString(ix);
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        try {
            File f = audioFile();
            copy(getContentResolver().openInputStream(u), new FileOutputStream(f));
            js("window.onAudioPicked&&window.onAudioPicked(" + JSONObject.quote(name) + "," + f.length() + ")");
        } catch (Throwable e) {
            js("window.onAudioPicked&&window.onAudioPicked(null,0)");
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_AUDIO) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.onAudioPicked&&window.onAudioPicked(null,0)");
                return;
            }
            final Uri au = data.getData();
            new Thread(new Runnable() {
                @Override
                public void run() {
                    openAudio(au);
                }
            }).start();
            return;
        }
        if (req == REQ_PDFVIEW) {
            if (res == RESULT_OK && data != null && data.getData() != null) {
                try {
                    getContentResolver().takePersistableUriPermission(data.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Throwable ignored) {
                }
                loadPdf(data.getData());
            }
            return;
        }
        if (req == REQ_SEND) {
            if (res != RESULT_OK || data == null) {
                js("window.onFilesPicked&&window.onFilesPicked(0,0)");
                return;
            }
            final Intent di = data;
            new Thread(new Runnable() {
                @Override
                public void run() {
                    collectFiles(di);
                }
            }).start();
            return;
        }
        if (req == REQ_PDF) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.onPdf&&window.onPdf(null,0)");
                return;
            }
            final Uri u = data.getData();
            new Thread(new Runnable() {
                @Override
                public void run() {
                    openPdf(u);
                }
            }).start();
        } else super.onActivityResult(req, res, data);
    }

    // ---------- file transfer (any files, phone to phone, no internet) ----------

    private void collectFiles(Intent data) {
        java.util.List<Uri> uris = new java.util.ArrayList<Uri>();
        if (data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        java.util.List<TransferServer.Item> list = new java.util.ArrayList<TransferServer.Item>();
        long total = 0;
        for (Uri u : uris) {
            String name = "file", mime = getContentResolver().getType(u);
            long size = -1;
            android.database.Cursor c = null;
            try {
                c = getContentResolver().query(u, null, null, null, null);
                if (c != null && c.moveToFirst()) {
                    int ni = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                    int si = c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                    if (ni >= 0 && c.getString(ni) != null) name = c.getString(ni);
                    if (si >= 0 && !c.isNull(si)) size = c.getLong(si);
                }
            } catch (Throwable ignored) {
            } finally {
                if (c != null) c.close();
            }
            if (size < 0) {
                try {
                    android.content.res.AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(u, "r");
                    if (afd != null) {
                        size = afd.getLength();
                        afd.close();
                    }
                } catch (Throwable ignored) {
                }
            }
            list.add(new TransferServer.Item(u, name, mime, size));
            if (size > 0) total += size;
        }
        synchronized (pendingFiles) {
            pendingFiles.clear();
            pendingFiles.addAll(list);
        }
        js("window.onFilesPicked&&window.onFilesPicked(" + list.size() + "," + (total / 1024) + ")");
    }

    private String startTransferInternal(boolean receive, boolean withApp) throws IOException {
        if (transfer != null) transfer.stop();
        String ips = localAddresses();
        if (ips.length() == 0) return "";
        byte[] rb = new byte[6];
        new java.security.SecureRandom().nextBytes(rb);
        StringBuilder tk = new StringBuilder();
        for (byte b : rb) tk.append("abcdefghijkmnpqrstuvwxyz23456789".charAt((b & 0xff) % 32));
        transfer = new TransferServer(this, tk.toString(), receive);
        java.util.List<TransferServer.Item> all = new java.util.ArrayList<TransferServer.Item>();
        if (withApp && !receive) {
            File apk = copyApk();
            all.add(new TransferServer.Item(Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.NAME),
                    "BookApp.apk", "application/vnd.android.package-archive", apk.length()));
        }
        if (!receive) {
            synchronized (pendingFiles) {
                all.addAll(pendingFiles);
            }
        }
        transfer.addAll(all);
        int port = transfer.start();
        try {
            startService(new Intent(this, TransferService.class));
        } catch (Throwable ignored) {
        }
        try {
            if (wifiLock == null) {
                wifiLock = ((android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE))
                        .createWifiLock(android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "library:transfer");
                wifiLock.setReferenceCounted(false);
            }
            wifiLock.acquire();
        } catch (Throwable ignored) {
        }
        return port + "|" + ips + "|" + tk;
    }

    // ---------- sharing the app itself ----------

    private File copyApk() throws IOException {
        File out = ApkProvider.apkFile(this);
        copy(new FileInputStream(new File(getApplicationInfo().sourceDir)), new FileOutputStream(out));
        return out;
    }

    private String localAddresses() {
        StringBuilder sb = new StringBuilder();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                String n = ni.getName().toLowerCase();
                if (!ni.isUp() || ni.isLoopback() || n.startsWith("rmnet") || n.startsWith("ccmni")
                        || n.startsWith("pdp") || n.startsWith("tun") || n.startsWith("dummy")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) {
                        if (sb.length() > 0) sb.append(',');
                        sb.append(a.getHostAddress());
                    }
                }
            }
        } catch (Exception ignored) {
        }
        String[] parts = sb.length() == 0 ? new String[0] : sb.toString().split(",");
        StringBuilder first = new StringBuilder(), rest = new StringBuilder();
        for (String ip : parts) {
            StringBuilder target = ip.endsWith(".1") ? first : rest;
            if (target.length() > 0) target.append(',');
            target.append(ip);
        }
        if (first.length() > 0 && rest.length() > 0) first.append(',');
        return first.toString() + rest.toString();
    }

    private String startServerInternal() throws IOException {
        if (apkServer != null) apkServer.stop();
        String ips = localAddresses();
        if (ips.length() == 0) return "";
        File f = copyApk();
        apkServer = new ApkServer(f);
        int port = apkServer.start();
        return port + "|" + ips;
    }

    private long apkTotalKb() {
        try {
            return ApkProvider.apkFile(this).length() / 1024;
        } catch (Throwable e) {
            return 0;
        }
    }

    private void beginHotspot() {
        if (Build.VERSION.SDK_INT < 26) {
            js("window.onHotspot&&window.onHotspot({ok:false,reason:'old'})");
            return;
        }
        if (Build.VERSION.SDK_INT >= 23) {
            String perm = Build.VERSION.SDK_INT >= 33 ? "android.permission.NEARBY_WIFI_DEVICES"
                    : Manifest.permission.ACCESS_FINE_LOCATION;
            if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{perm}, REQ_PERM);
                return;
            }
        }
        launchHotspot();
    }

    private void launchHotspot() {
        p2pTried = false;
        if (transferMode && fastWifi && Build.VERSION.SDK_INT >= 29
                && ((android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).isWifiEnabled()) {
            startP2p("fast");
            return;
        }
        startLoh();
    }

    private void startLoh() {
        if (hotspot == null) hotspot = new HotspotHelper();
        hotspot.start(this, new HotspotHelper.Result() {
            @Override
            public void ok(final String ssid, final String pass) {
                hotspotUp(ssid, pass);
            }

            @Override
            public void fail(String why) {
                // the private-hotspot API is picky on many phones: fall back to a Wi-Fi Direct group, which
                // phones and iPhones can join like a normal Wi-Fi network
                if (transferMode && !p2pTried && (why.equals("nochan") || why.equals("incompat") || why.equals("generic") || why.equals("tether"))) {
                    startP2p(why);
                } else {
                    js("window.onHotspot&&window.onHotspot({ok:false,reason:" + JSONObject.quote(why) + "})");
                }
            }
        });
    }

    private void hotspotUp(String ssid, String pass) {
        hotspotUp(ssid, pass, 0);
    }

    private void hotspotUp(final String ssid, final String pass, final int freq) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String r = "";
                    // the network interface gets its address a moment after the hotspot reports "started"
                    for (int i = 0; i < 14 && r.length() == 0; i++) {
                        r = transferMode ? startTransferInternal(transferReceive, transferWithApp) : startServerInternal();
                        if (r.length() == 0) Thread.sleep(500);
                    }
                    if (r.length() == 0) {
                        stopNetworks();
                        js("window.onHotspot&&window.onHotspot({ok:false,reason:'noip'})");
                        return;
                    }
                    String[] a = r.split("\\|");
                    JSONObject o = new JSONObject();
                    o.put("ok", true);
                    o.put("ssid", ssid);
                    o.put("pass", pass);
                    if (freq > 0) o.put("band", freq > 4900 ? "5" : "2.4");
                    o.put("port", a[0]);
                    o.put("ips", a[1]);
                    if (transferMode && a.length > 2) o.put("token", a[2]);
                    js("window.onHotspot&&window.onHotspot(" + o.toString() + ")");
                } catch (Throwable e) {
                    stopNetworks();
                    js("window.onHotspot&&window.onHotspot({ok:false,reason:'error'})");
                }
            }
        }).start();
    }

    // ---------- Wi-Fi Direct group as a fallback "hotspot" ----------

    private android.net.wifi.p2p.WifiP2pManager p2pMgr;
    private android.net.wifi.p2p.WifiP2pManager.Channel p2pCh;
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());

    private void startP2p(final String firstWhy) {
        p2pTried = true;
        new Thread(new Runnable() {
            @Override
            public void run() {
                android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                if (!wm.isWifiEnabled() && Build.VERSION.SDK_INT < 29) {
                    try {
                        wm.setWifiEnabled(true);
                    } catch (Throwable ignored) {
                    }
                    for (int i = 0; i < 25 && !wm.isWifiEnabled(); i++) {
                        try {
                            Thread.sleep(200);
                        } catch (InterruptedException ignored) {
                        }
                    }
                }
                if (!wm.isWifiEnabled()) {
                    js("window.onHotspot&&window.onHotspot({ok:false,reason:'wifioff'})");
                    return;
                }
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        createP2pGroup(firstWhy);
                    }
                });
            }
        }).start();
    }

    private void p2pFail(String firstWhy) {
        if (firstWhy.equals("fast")) {
            // Wi-Fi Direct was only the faster first choice: go on with the normal private hotspot
            ui.post(new Runnable() {
                @Override
                public void run() {
                    startLoh();
                }
            });
            return;
        }
        js("window.onHotspot&&window.onHotspot({ok:false,reason:" + JSONObject.quote("p2p:" + firstWhy) + "})");
    }

    private void createP2pGroup(final String firstWhy) {
        try {
            p2pMgr = (android.net.wifi.p2p.WifiP2pManager) getSystemService(WIFI_P2P_SERVICE);
            if (p2pMgr == null) {
                p2pFail(firstWhy);
                return;
            }
            p2pCh = p2pMgr.initialize(this, getMainLooper(), null);
            p2pMgr.removeGroup(p2pCh, null);   // a stale group would make createGroup fail
            ui.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        makeGroup(firstWhy, Build.VERSION.SDK_INT >= 29 && fastWifi);
                    } catch (Throwable e) {
                        p2pFail(firstWhy);
                    }
                }
            }, 700);
        } catch (Throwable e) {
            p2pFail(firstWhy);
        }
    }

    // same network name and password every time, so phones that joined before reconnect by themselves
    private String groupPass() {
        android.content.SharedPreferences sp = getSharedPreferences("transfer", MODE_PRIVATE);
        String s = sp.getString("pass", null);
        if (s == null) {
            s = String.valueOf(10000000 + new java.security.SecureRandom().nextInt(90000000));
            sp.edit().putString("pass", s).apply();
        }
        return s;
    }

    private void makeGroup(final String firstWhy, final boolean fiveGhz) {
        android.net.wifi.p2p.WifiP2pManager.ActionListener al = new android.net.wifi.p2p.WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                pollP2p(firstWhy, 0);
            }

            @Override
            public void onFailure(int reason) {
                if (fiveGhz) makeGroup(firstWhy, false);
                else p2pFail(firstWhy);
            }
        };
        try {
            if (fiveGhz && Build.VERSION.SDK_INT >= 29) {
                android.net.wifi.p2p.WifiP2pConfig cfg = new android.net.wifi.p2p.WifiP2pConfig.Builder()
                        .setNetworkName("DIRECT-bk-Library")
                        .setPassphrase(groupPass())
                        .setGroupOperatingBand(android.net.wifi.p2p.WifiP2pConfig.GROUP_OWNER_BAND_5GHZ)
                        .build();
                p2pMgr.createGroup(p2pCh, cfg, al);
            } else {
                p2pMgr.createGroup(p2pCh, al);
            }
        } catch (Throwable e) {
            if (fiveGhz) makeGroup(firstWhy, false);
            else p2pFail(firstWhy);
        }
    }

    private void pollP2p(final String firstWhy, final int n) {
        try {
            p2pMgr.requestGroupInfo(p2pCh, new android.net.wifi.p2p.WifiP2pManager.GroupInfoListener() {
                @Override
                public void onGroupInfoAvailable(android.net.wifi.p2p.WifiP2pGroup g) {
                    if (g != null && g.isGroupOwner() && g.getNetworkName() != null) {
                        hotspotUp(g.getNetworkName(), g.getPassphrase() == null ? "" : g.getPassphrase(),
                                Build.VERSION.SDK_INT >= 29 ? g.getFrequency() : 0);
                    } else if (n < 14) {
                        ui.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                pollP2p(firstWhy, n + 1);
                            }
                        }, 500);
                    } else {
                        p2pFail(firstWhy);
                    }
                }
            });
        } catch (Throwable e) {
            p2pFail(firstWhy);
        }
    }

    // ---------- PDF reader (rendered by Android itself, works offline) ----------

    private static Uri pdfFrom(Intent i) {
        if (i == null || !Intent.ACTION_VIEW.equals(i.getAction())) return null;
        Uri u = i.getData();
        return u != null && "content".equals(u.getScheme()) ? u : null;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        Uri u = pdfFrom(i);
        if (u != null) loadPdf(u);
    }

    private void closePdfLocked() {
        try {
            if (pdfDoc != null) pdfDoc.close();
        } catch (Throwable ignored) {
        }
        try {
            if (pdfFd != null) pdfFd.close();
        } catch (Throwable ignored) {
        }
        pdfDoc = null;
        pdfFd = null;
    }

    private void loadPdf(final Uri u) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                JSONObject o = new JSONObject();
                try {
                    o.put("uri", u.toString());
                    String name = "PDF";
                    android.database.Cursor c = null;
                    try {
                        c = getContentResolver().query(u, null, null, null, null);
                        if (c != null && c.moveToFirst()) {
                            int ni = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                            if (ni >= 0 && c.getString(ni) != null) name = c.getString(ni);
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        if (c != null) c.close();
                    }
                    o.put("name", name);
                    synchronized (pdfLock) {
                        closePdfLocked();
                        android.os.ParcelFileDescriptor fd;
                        try {
                            fd = getContentResolver().openFileDescriptor(u, "r");
                        } catch (Throwable e) {
                            o.put("reason", "gone");
                            fd = null;
                        }
                        if (fd != null) {
                            try {
                                pdfDoc = new android.graphics.pdf.PdfRenderer(fd);
                                pdfFd = fd;
                                pdfGen++;
                                android.graphics.pdf.PdfRenderer.Page first = pdfDoc.openPage(0);
                                o.put("ratio", (double) first.getHeight() / first.getWidth());
                                first.close();
                                o.put("gen", pdfGen);
                                o.put("pages", pdfDoc.getPageCount());
                                o.put("ok", true);
                            } catch (SecurityException e) {
                                o.put("reason", "locked");
                                fd.close();
                            } catch (Throwable e) {
                                o.put("reason", "bad");
                                closePdfLocked();
                                fd.close();
                            }
                        }
                    }
                } catch (Throwable ignored) {
                }
                js("window.onPdfOpened&&window.onPdfOpened(" + o.toString() + ")");
            }
        }).start();
    }

    // /_pdf/{document}/{page}/{width in pixels} -> JPEG of that page
    private WebResourceResponse pdfPage(String path) {
        byte[] out = new byte[0];
        try {
            String[] a = path.split("/");
            int gen = Integer.parseInt(a[2]), n = Integer.parseInt(a[3]), w = Integer.parseInt(a[4]);
            android.graphics.Bitmap bm = null;
            synchronized (pdfLock) {
                if (pdfDoc != null && gen == pdfGen && n >= 0 && n < pdfDoc.getPageCount()) {
                    android.graphics.pdf.PdfRenderer.Page pg = pdfDoc.openPage(n);
                    w = Math.max(300, Math.min(2200, w));
                    int h = (int) Math.max(1, (long) w * pg.getHeight() / pg.getWidth());
                    if (h > 4500) {
                        w = w * 4500 / h;
                        h = 4500;
                    }
                    bm = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888);
                    bm.eraseColor(android.graphics.Color.WHITE);
                    pg.render(bm, null, null, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    pg.close();
                }
            }
            if (bm != null) {
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                bm.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, b);
                bm.recycle();
                out = b.toByteArray();
            }
        } catch (Throwable ignored) {
        }
        return new WebResourceResponse("image/jpeg", null, new java.io.ByteArrayInputStream(out));
    }

    private void stopNetworks() {
        try {
            stopService(new Intent(this, TransferService.class));
        } catch (Throwable ignored) {
        }
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Throwable ignored) {
        }
        if (hotspot != null) hotspot.stop();
        try {
            if (p2pMgr != null && p2pCh != null) p2pMgr.removeGroup(p2pCh, null);
        } catch (Throwable ignored) {
        }
    }

    private void saveApkNow() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                String res = "";
                try {
                    File src = copyApk();
                    if (Build.VERSION.SDK_INT >= 29) {
                        ContentValues v = new ContentValues();
                        v.put(MediaStore.Downloads.DISPLAY_NAME, "BookApp.apk");
                        v.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive");
                        v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                        if (u != null) {
                            copy(new FileInputStream(src), getContentResolver().openOutputStream(u));
                            res = "Download/BookApp.apk";
                        }
                    } else {
                        File d = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                        d.mkdirs();
                        copy(new FileInputStream(src), new FileOutputStream(new File(d, "BookApp.apk")));
                        res = "Download/BookApp.apk";
                    }
                } catch (Throwable e) {
                    res = "";
                }
                js("window.onApkSaved&&window.onApkSaved(" + JSONObject.quote(res) + ")");
            }
        }).start();
    }

    private void beginSaveApk() {
        // Disabled on purpose: the app must leave no file on the phone after it is uninstalled.
        if (true) {
            js("window.onApkSaved&&window.onApkSaved('')");
            return;
        }
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            return;
        }
        saveApkNow();
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req == REQ_STORAGE) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) saveApkNow();
            else js("window.onApkSaved&&window.onApkSaved('')");
        } else if (req == REQ_TSTORE) {
            // the person taps "receive" again after granting
        } else if (req == REQ_PERM) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) launchHotspot();
            else js("window.onHotspot&&window.onHotspot({ok:false,reason:'perm'})");
        } else super.onRequestPermissionsResult(req, perms, results);
    }

    // ---------- full screen reading ----------

    private void applyFs(boolean on) {
        fsOn = on;
        View d = getWindow().getDecorView();
        if (on) {
            if (Build.VERSION.SDK_INT >= 28) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30
                        ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                        : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                getWindow().setAttributes(lp);
            }
            if (Build.VERSION.SDK_INT >= 30) {
                // Android 11+: the old systemUiVisibility flags are unreliable, use the insets controller.
                getWindow().setDecorFitsSystemWindows(false);
                WindowInsetsController c = getWindow().getInsetsController();
                if (c != null) {
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    c.hide(WindowInsets.Type.systemBars());
                }
                return;
            }
            d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        } else {
            if (Build.VERSION.SDK_INT >= 30) {
                getWindow().setDecorFitsSystemWindows(true);
                WindowInsetsController c = getWindow().getInsetsController();
                if (c != null) c.show(WindowInsets.Type.systemBars());
                return;
            }
            d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && fsOn) applyFs(true);
    }

    // ---------- text to speech (read aloud) ----------

    private void doSpeak(String text, float rate, float pitch, String voice) {
        if (tts == null || !ttsReady) return;
        int r = tts.setLanguage(new Locale("ar"));
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
            js("window.onTts&&window.onTts('nolang')");
            return;
        }
        if (voice != null && voice.length() > 0) {
            try {
                for (android.speech.tts.Voice v : tts.getVoices()) {
                    if (v.getName().equals(voice)) {
                        tts.setVoice(v);
                        break;
                    }
                }
            } catch (Throwable ignored) {
            }
        }
        tts.setPitch(pitch);
        tts.setSpeechRate(rate);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "u" + System.nanoTime());
    }

    private void listVoices() {
        JSONArray arr = new JSONArray();
        try {
            if (tts != null && ttsReady) {
                for (android.speech.tts.Voice v : tts.getVoices()) {
                    if (v.getLocale() != null && "ar".equals(v.getLocale().getLanguage())) {
                        JSONObject o = new JSONObject();
                        o.put("n", v.getName());
                        o.put("l", v.getLocale().toString());
                        o.put("net", v.isNetworkConnectionRequired());
                        arr.put(o);
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        js("window.onVoices&&window.onVoices(" + arr.toString() + ")");
    }

    private void beginSpeak(String text, float rate, float pitch, String voice) {
        if (tts == null) {
            pendingText = text;
            pendingRate = rate;
            pendingPitch = pitch;
            pendingVoice = voice;
            tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
                @Override
                public void onInit(int status) {
                    if (status == TextToSpeech.SUCCESS) {
                        ttsReady = true;
                        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                            @Override
                            public void onStart(String id) {
                            }

                            @Override
                            public void onDone(String id) {
                                js("window.onSpeakDone&&window.onSpeakDone()");
                            }

                            @Override
                            public void onError(String id) {
                                js("window.onSpeakDone&&window.onSpeakDone()");
                            }

                            @Override
                            public void onRangeStart(String id, int start, int end, int frame) {
                                js("window.onSpeakRange&&window.onSpeakRange(" + start + "," + end + ")");
                            }
                        });
                        if (pendingText != null && pendingText.length() > 0) doSpeak(pendingText, pendingRate, pendingPitch, pendingVoice);
                        else listVoices();
                        pendingText = null;
                    } else {
                        tts = null;
                        js("window.onTts&&window.onTts('fail')");
                    }
                }
            });
        } else {
            doSpeak(text, rate, pitch, voice);
        }
    }

    private class Bridge {
        @JavascriptInterface
        public void fullscreen(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyFs(on);
                }
            });
        }

        @JavascriptInterface
        public void speak(final String text, final float rate, final float pitch, final String voice) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    beginSpeak(text, rate, pitch, voice);
                }
            });
        }

        @JavascriptInterface
        public void listVoices() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (tts == null) beginSpeak("", 1f, 1f, "");
                    else MainActivity.this.listVoices();
                }
            });
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (tts != null) tts.stop();
                }
            });
        }

        @JavascriptInterface
        public void ttsInstall() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
                        startActivity(i);
                    } catch (Exception e) {
                        js("window.toast&&window.toast('افتح إعدادات الصوت وثبّت الصوت العربي')");
                    }
                }
            });
        }

        @JavascriptInterface
        public void startHotspot() {
            transferMode = false;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    beginHotspot();
                }
            });
        }

        @JavascriptInterface
        public void shareApp() {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        copyApk();
                        final Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.NAME);
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                Intent i = new Intent(Intent.ACTION_SEND);
                                i.setType("application/vnd.android.package-archive");
                                i.putExtra(Intent.EXTRA_STREAM, uri);
                                i.setClipData(ClipData.newRawUri("apk", uri));
                                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                startActivity(Intent.createChooser(i, "BookApp"));
                            }
                        });
                    } catch (Throwable e) {
                        js("window.toast&&window.toast('تعذّر الإرسال')");
                    }
                }
            }).start();
        }

        // returns "port|ip1,ip2" or "" when no network address is available
        @JavascriptInterface
        public synchronized String startServer() {
            try {
                return startServerInternal();
            } catch (Throwable e) {
                return "";
            }
        }

        @JavascriptInterface
        public void saveApk() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    beginSaveApk();
                }
            });
        }

        // "requests|downloadsStarted|downloadsDone|lastError"
        @JavascriptInterface
        public String serverStatus() {
            ApkServer s = apkServer;
            if (s == null) return "0|0|0|";
            return s.hits + "|" + s.started + "|" + s.done + "|" + s.lastErr + "|" + (s.sent / 1024) + "|" + (apkTotalKb());
        }

        @JavascriptInterface
        public synchronized void stopServer() {
            if (apkServer != null) apkServer.stop();
            apkServer = null;
            if (hotspot != null) hotspot.stop();
        }

        // ----- file transfer -----
        @JavascriptInterface
        public void pickFiles() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.setType("*/*");
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    try {
                        startActivityForResult(i, REQ_SEND);
                    } catch (Exception e) {
                        web.evaluateJavascript("window.onFilesPicked&&window.onFilesPicked(0,0)", null);
                    }
                }
            });
        }

        // false while the storage permission (Android 9 and older) is still missing; it is requested here
        @JavascriptInterface
        public boolean storageReady() {
            if (Build.VERSION.SDK_INT >= 29 || Build.VERSION.SDK_INT < 23) return true;
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return true;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_TSTORE);
                }
            });
            return false;
        }

        // same Wi-Fi / existing hotspot; returns "port|ip1,ip2|token" or ""
        @JavascriptInterface
        public synchronized String startTransfer(boolean receive, boolean withApp) {
            try {
                transferMode = true;
                return startTransferInternal(receive, withApp);
            } catch (Throwable e) {
                return "";
            }
        }

        // creates a private network first; the result arrives in window.onHotspot
        @JavascriptInterface
        public void startTransferHotspot(final boolean receive, final boolean withApp) {
            transferMode = true;
            transferReceive = receive;
            transferWithApp = withApp;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    beginHotspot();
                }
            });
        }

        // ----- helpers so the page can guide the person when the network cannot start by itself -----
        @JavascriptInterface
        public boolean locationOn() {
            return HotspotHelper.locationEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public boolean wifiOn() {
            try {
                return ((android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).isWifiEnabled();
            } catch (Throwable e) {
                return false;
            }
        }

        // silent only on Android 9 and older; newer Android forbids apps from switching Wi-Fi on
        @JavascriptInterface
        public boolean enableWifi() {
            try {
                android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                if (wm.isWifiEnabled()) return true;
                if (Build.VERSION.SDK_INT >= 29) return false;
                return wm.setWifiEnabled(true);
            } catch (Throwable e) {
                return false;
            }
        }

        @JavascriptInterface
        public String localIps() {
            return localAddresses();
        }

        private void open(final Intent i, final Intent fallback) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        startActivity(i);
                    } catch (Throwable e) {
                        try {
                            startActivity(fallback);
                        } catch (Throwable ignored) {
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void openLocationSettings() {
            Intent i = new Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS);
            open(i, new Intent(android.provider.Settings.ACTION_SETTINGS));
        }

        @JavascriptInterface
        public void openWifiPanel() {
            Intent i = Build.VERSION.SDK_INT >= 29 ? new Intent(android.provider.Settings.Panel.ACTION_WIFI)
                    : new Intent(android.provider.Settings.ACTION_WIFI_SETTINGS);
            open(i, new Intent(android.provider.Settings.ACTION_WIFI_SETTINGS));
        }

        @JavascriptInterface
        public void openHotspotSettings() {
            Intent i = new Intent();
            i.setClassName("com.android.settings", "com.android.settings.TetherSettings");
            open(i, new Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS));
        }

        @JavascriptInterface
        public void setFast(boolean on) {
            fastWifi = on;
        }

        @JavascriptInterface
        public void viewPdfPick() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.setType("application/pdf");
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    try {
                        startActivityForResult(i, REQ_PDFVIEW);
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        // the PDF the app was opened with, asked for once the page is ready
        @JavascriptInterface
        public synchronized void takePendingPdf() {
            if (pendingPdf != null) loadPdf(pendingPdf);
            pendingPdf = null;
        }

        @JavascriptInterface
        public void openPdfUri(String uri) {
            loadPdf(Uri.parse(uri));
        }

        @JavascriptInterface
        public void closePdf() {
            synchronized (pdfLock) {
                closePdfLocked();
            }
        }

        @JavascriptInterface
        public void clearFiles() {
            synchronized (pendingFiles) {
                pendingFiles.clear();
            }
        }

        @JavascriptInterface
        public String transferStatus() {
            TransferServer t = transfer;
            return t == null ? "{}" : t.statusJson();
        }

        @JavascriptInterface
        public synchronized void stopTransfer() {
            if (transfer != null) transfer.stop();
            transfer = null;
            transferMode = false;
            synchronized (pendingFiles) {
                pendingFiles.clear();
            }
            stopNetworks();
        }

        @JavascriptInterface
        public void pickPdf() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.setType("application/pdf");
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    try {
                        startActivityForResult(Intent.createChooser(i, "PDF"), REQ_PDF);
                    } catch (Exception e) {
                        web.evaluateJavascript("window.onPdf&&window.onPdf(null,0)", null);
                    }
                }
            });
        }

        // opens a Telegram link in the Telegram app / browser (only t.me links are allowed)
        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !url.startsWith("https://t.me/")) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void pickAudio() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.setType("audio/*");
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    try {
                        startActivityForResult(Intent.createChooser(i, "Audio"), REQ_AUDIO);
                    } catch (Exception e) {
                        web.evaluateJavascript("window.onAudioPicked&&window.onAudioPicked(null,0)", null);
                    }
                }
            });
        }

        // base64 of bytes [off, off+len) of the picked audio file ("" on failure)
        @JavascriptInterface
        public String audioChunk(int off, int len) {
            RandomAccessFile r = null;
            try {
                r = new RandomAccessFile(audioFile(), "r");
                r.seek(off);
                byte[] buf = new byte[len];
                int n = 0;
                while (n < len) {
                    int k = r.read(buf, n, len - n);
                    if (k < 0) break;
                    n += k;
                }
                if (n < len) {
                    byte[] t = new byte[n];
                    System.arraycopy(buf, 0, t, 0, n);
                    buf = t;
                }
                return Base64.encodeToString(buf, Base64.NO_WRAP);
            } catch (Throwable t) {
                return "";
            } finally {
                if (r != null) {
                    try { r.close(); } catch (IOException ignored) { }
                }
            }
        }

        // returns "width:height:base64jpeg" or "" on failure
        @JavascriptInterface
        public String renderPage(int idx, int width) {
            synchronized (lock) {
                if (renderer == null || idx < 0 || idx >= renderer.getPageCount()) return "";
                PdfRenderer.Page p = null;
                Bitmap bm = null;
                try {
                    p = renderer.openPage(idx);
                    int h = Math.round(width * (float) p.getHeight() / (float) p.getWidth());
                    bm = Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888);
                    bm.eraseColor(Color.WHITE);
                    p.render(bm, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    bm.compress(Bitmap.CompressFormat.JPEG, 72, o);
                    return width + ":" + h + ":" + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
                } catch (Throwable t) {
                    return "";
                } finally {
                    if (p != null) p.close();
                    if (bm != null) bm.recycle();
                }
            }
        }

        @JavascriptInterface
        public void setBookHost(String host) {
            if (host != null && host.matches("[A-Za-z0-9.-]{3,100}")) bookHosts.add(host.toLowerCase());
        }

        @JavascriptInterface
        public void dlAudio(final String url) {
            if (url == null || !url.startsWith("http")) return;
            final int g = dlGen;
            dlPool.execute(new Runnable() {
                @Override
                public void run() {
                    downloadAudio(url, g);
                }
            });
        }

        @JavascriptInterface
        public void dlCancel() {
            dlGen++;
        }

        @JavascriptInterface
        public boolean hasAudio(String url) {
            File f = audioFile(url);
            return f.isFile() && f.length() > 0;
        }

        @JavascriptInterface
        public void delAudio(String url) {
            audioFile(url).delete();
        }

        @JavascriptInterface
        public String storageInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("audio", dirSize(audioDir(), false));
                o.put("cache", dirSize(new File(getFilesDir(), "cache"), true));
                o.put("free", getFilesDir().getUsableSpace());
                return o.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void clearDownloads() {
            dlGen++;
            File[] a = audioDir().listFiles();
            if (a != null) for (int i = 0; i < a.length; i++) a[i].delete();
            File[] c = new File(getFilesDir(), "cache").listFiles();
            if (c != null) for (int i = 0; i < c.length; i++) {
                String nm = c[i].getName();
                if (!(nm.endsWith(".json") || nm.endsWith(".txt"))) c[i].delete();
            }
        }

        @JavascriptInterface
        public void keepOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }

    // ---------- lifecycle ----------

    @Override
    protected void onSaveInstanceState(Bundle o) {
        super.onSaveInstanceState(o);
        web.saveState(o);
    }

    @Override
    protected void onDestroy() {
        synchronized (lock) { closePdf(); }
        if (apkServer != null) apkServer.stop();
        if (transfer != null) transfer.stop();
        stopNetworks();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack?window.appBack():false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (!"true".equals(v)) finish();
            }
        });
    }
}
