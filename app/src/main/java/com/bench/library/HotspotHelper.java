package com.bench.library;

import android.annotation.TargetApi;
import android.content.Context;
import android.net.wifi.SoftApConfiguration;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/** Creates a private local Wi-Fi network (Android 8+) so the other phone can join it by scanning a QR code. */
@TargetApi(Build.VERSION_CODES.O)
class HotspotHelper {
    interface Result {
        void ok(String ssid, String pass);

        void fail(String why);
    }

    private WifiManager.LocalOnlyHotspotReservation res;

    void start(Context ctx, final Result cb) {
        WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        try {
            wm.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override
                public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
                    res = r;
                    String ssid = null, pass = null;
                    try {
                        if (Build.VERSION.SDK_INT >= 30) {
                            SoftApConfiguration c = r.getSoftApConfiguration();
                            ssid = c.getSsid();
                            pass = c.getPassphrase();
                        } else {
                            WifiConfiguration c = r.getWifiConfiguration();
                            if (c != null) {
                                ssid = c.SSID;
                                pass = c.preSharedKey;
                            }
                        }
                    } catch (Throwable ignored) {
                    }
                    if (ssid == null) {
                        stop();
                        cb.fail("config");
                        return;
                    }
                    cb.ok(strip(ssid), pass == null ? "" : strip(pass));
                }

                @Override
                public void onFailed(int reason) {
                    cb.fail("failed:" + reason);
                }
            }, new Handler(Looper.getMainLooper()));
        } catch (SecurityException e) {
            cb.fail("perm");
        } catch (Throwable e) {
            cb.fail("error");
        }
    }

    void stop() {
        if (res != null) {
            try {
                res.close();
            } catch (Throwable ignored) {
            }
            res = null;
        }
    }

    private static String strip(String s) {
        if (s.length() > 1 && s.startsWith("\"") && s.endsWith("\"")) return s.substring(1, s.length() - 1);
        return s;
    }
}
