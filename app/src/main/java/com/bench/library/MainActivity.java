package com.bench.library;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.local";
    private static final String RAW = "raw.githubusercontent.com";
    private static final int REQ_PDF = 2;

    private final Object lock = new Object();
    private WebView web;
    private PdfRenderer renderer;
    private ParcelFileDescriptor pfd;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return serve(r.getUrl());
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
        if (b == null) web.loadUrl("https://" + HOST + "/index.html");
        else web.restoreState(b);
    }

    // ---------- request routing ----------

    private WebResourceResponse serve(Uri u) {
        String h = u.getHost();
        if (HOST.equals(h)) return asset(u);
        String p = u.getPath();
        if (RAW.equals(h) && p != null && p.contains("/library/")) return proxy(u, p);
        return null;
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

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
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

    private class Bridge {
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
