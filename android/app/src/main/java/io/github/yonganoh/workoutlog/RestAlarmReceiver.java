package io.github.yonganoh.workoutlog;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.core.app.NotificationCompat;

/** 휴식이 끝나는 시각에 휴대폰이 부른다. 알람 소리(알람 음량)와 진동을 내고 "휴식 끝" 알림을 띄운다 */
public class RestAlarmReceiver extends BroadcastReceiver {
    private static ToneGenerator tone;

    static synchronized void stopSound() {
        if (tone != null) {
            tone.release();
            tone = null;
        }
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        boolean sound = intent.getBooleanExtra("sound", true);
        boolean vibrate = intent.getBooleanExtra("vibrate", true);
        RestAlarmPlugin.ensureChannels(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.cancel(RestAlarmPlugin.ID_RUNNING);
        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, RestAlarmPlugin.CH_END)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setContentTitle("휴식 끝")
            .setContentText("다음 세트를 시작하세요")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setSilent(true)
            .setContentIntent(RestAlarmPlugin.openApp(ctx));
        try {
            nm.notify(RestAlarmPlugin.ID_END, n.build());
        } catch (SecurityException ignored) {
            // 알림 권한이 없어도 소리와 진동은 낸다
        }
        if (vibrate) vibrate(ctx);
        if (sound) beep();
    }

    private static void vibrate(Context ctx) {
        long[] pattern = { 0, 400, 200, 400, 200, 400 };
        Vibrator v;
        if (Build.VERSION.SDK_INT >= 31) v = ctx.getSystemService(VibratorManager.class).getDefaultVibrator();
        else v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, -1), attrs);
        else v.vibrate(pattern, -1, attrs);
    }

    /** 알람 음량으로 삐- 소리를 세 번, 두 묶음 낸다 */
    private static synchronized void beep() {
        stopSound();
        try {
            tone = new ToneGenerator(AudioManager.STREAM_ALARM, 100);
        } catch (RuntimeException e) {
            return;
        }
        final ToneGenerator t = tone;
        Handler h = new Handler(Looper.getMainLooper());
        long[] at = { 0, 350, 700, 1500, 1850, 2200 };
        for (long delay : at) h.postDelayed(() -> { synchronized (RestAlarmReceiver.class) { if (tone == t) t.startTone(ToneGenerator.TONE_PROP_BEEP, 220); } }, delay);
        h.postDelayed(() -> { synchronized (RestAlarmReceiver.class) { if (tone == t) stopSound(); } }, 3000);
    }
}
