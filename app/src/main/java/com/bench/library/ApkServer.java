package com.bench.library;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;

/** Tiny HTTP server: another phone opens http://IP:PORT/ in its browser and downloads the APK. */
class ApkServer {
    private final File apk;
    private ServerSocket server;
    private volatile boolean running;
    volatile int hits, started, done;
    volatile long sent;
    volatile String lastErr = "";

    ApkServer(File apk) {
        this.apk = apk;
    }

    int start() throws IOException {
        ServerSocket s = null;
        for (int p = 8080; p < 8100 && s == null; p++) {
            try {
                s = new ServerSocket(p);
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
    }

    boolean isRunning() {
        return running;
    }

    private void handle(Socket c) {
        try {
            c.setSoTimeout(15000);
            c.setTcpNoDelay(true);
            BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "ISO-8859-1"));
            String line = r.readLine();
            if (line == null) return;
            String l, range = null;
            while ((l = r.readLine()) != null && l.length() > 0) {
                if (l.toLowerCase().startsWith("range:")) range = l.substring(6).trim();
            }
            hits++;
            String[] parts = line.split(" ");
            String method = parts.length > 0 ? parts[0] : "GET";
            String path = parts.length > 1 ? parts[1] : "/";
            OutputStream o = c.getOutputStream();
            if (path.startsWith("/BookApp.apk") && apk.exists()) {
                long total = apk.length(), from = 0, to = total - 1;
                boolean partial = false;
                if (range != null && range.startsWith("bytes=")) {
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
                        o.flush();
                        return;
                    }
                }
                if (!partial) { from = 0; to = total - 1; }
                long len = to - from + 1;
                String h = (partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n")
                        + "Content-Type: application/vnd.android.package-archive\r\n"
                        + "Content-Length: " + len + "\r\n"
                        + (partial ? "Content-Range: bytes " + from + "-" + to + "/" + total + "\r\n" : "")
                        + "Accept-Ranges: bytes\r\n"
                        + "Cache-Control: no-store\r\n"
                        + "Content-Disposition: attachment; filename=\"BookApp.apk\"\r\n"
                        + "Connection: close\r\n\r\n";
                o.write(h.getBytes("ISO-8859-1"));
                if (!method.equals("HEAD")) {
                    started++;
                    InputStream in = new FileInputStream(apk);
                    try {
                        long skipped = 0;
                        while (skipped < from) {
                            long k = in.skip(from - skipped);
                            if (k <= 0) break;
                            skipped += k;
                        }
                        byte[] buf = new byte[32768];
                        long left = len;
                        while (left > 0) {
                            int n = in.read(buf, 0, (int) Math.min(buf.length, left));
                            if (n <= 0) break;
                            o.write(buf, 0, n);
                            left -= n;
                            sent += n;
                        }
                        if (left > 0) throw new IOException("short read");
                    } finally {
                        in.close();
                    }
                    o.flush();
                    if (to == total - 1) done++;
                }
            } else if (!path.equals("/") && !path.startsWith("/?")) {
                String h = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                o.write(h.getBytes("ISO-8859-1"));
            } else {
                String body = "<!DOCTYPE html><html dir=\"rtl\" lang=\"fa\"><head><meta charset=\"utf-8\">"
                        + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                        + "<title>BookApp</title></head><body style=\"font-family:sans-serif;text-align:center;padding:40px 16px\">"
                        + "<h2>\u062f\u0627\u0646\u0644\u0648\u062f \u0628\u0631\u0646\u0627\u0645\u0647</h2>"
                        + "<p style=\"color:#666;direction:ltr\">Size: " + (apk.length() / 1024) + " KB</p>"
                        + "<p><a href=\"/BookApp.apk\" style=\"display:inline-block;background:#1f6f54;color:#fff;"
                        + "padding:16px 28px;border-radius:12px;text-decoration:none;font-size:20px\">"
                        + "\u062f\u0627\u0646\u0644\u0648\u062f BookApp.apk</a></p>"
                        + "<p style=\"color:#666\">\u0628\u0639\u062f \u0627\u0632 \u062f\u0627\u0646\u0644\u0648\u062f\u060c \u0641\u0627\u06cc\u0644 \u0631\u0627 \u0628\u0627\u0632 \u06a9\u0646 \u0648 \u0646\u0635\u0628 \u0631\u0627 \u0628\u0632\u0646.</p>"
                        + "</body></html>";
                byte[] b = body.getBytes("UTF-8");
                String h = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n"
                        + "Content-Length: " + b.length + "\r\nConnection: close\r\n\r\n";
                o.write(h.getBytes("ISO-8859-1"));
                if (!method.equals("HEAD")) o.write(b);
            }
            o.flush();
            try {
                c.shutdownOutput();
                c.setSoTimeout(1500);
                while (c.getInputStream().read() >= 0) { /* let the peer finish reading */ }
            } catch (IOException ignored) {
            }
        } catch (IOException e) {
            lastErr = String.valueOf(e.getMessage());
        } finally {
            try {
                c.close();
            } catch (IOException ignored) {
            }
        }
    }
}
