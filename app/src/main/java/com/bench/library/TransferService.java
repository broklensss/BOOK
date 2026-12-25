package com.bench.library;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps the app process (and so the transfer server) alive while the person is in another app or the screen is off. */
public class TransferService extends Service {
    private PowerManager.WakeLock wake;

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification.Builder nb;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel("transfer", "نقل الملفات", NotificationManager.IMPORTANCE_LOW);
                ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
                nb = new Notification.Builder(this, "transfer");
            } else {
                nb = new Notification.Builder(this);
            }
            Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int pf = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
            nb.setSmallIcon(android.R.drawable.stat_sys_upload)
                    .setContentTitle("نقل الملفات يعمل")
                    .setContentText("اضغط للعودة إلى المكتبة وإيقافه")
                    .setContentIntent(PendingIntent.getActivity(this, 0, open, pf))
                    .setOngoing(true);
            startForeground(41, nb.build());
            if (wake == null) {
                wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "library:transfer");
                wake.setReferenceCounted(false);
            }
            wake.acquire(2 * 60 * 60 * 1000L);
        } catch (Throwable e) {
            stopSelf();   // the transfer still works while the app is on screen
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(Intent root) {
        stopSelf();
    }
}
