package io.github.yonganoh.workoutlog;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.core.app.NotificationCompat;

/** 휴식이 끝나는 시각에 휴대폰이 부른다. 알람 소리(이어폰이 있으면 이어폰으로)와 진동을 내고 "휴식 끝" 알림을 띄운다 */
public class RestAlarmReceiver extends BroadcastReceiver {
    private static ToneGenerator tone;
    private static AudioManager focusOwner;
    private static AudioFocusRequest focusReq;
    private static final AudioManager.OnAudioFocusChangeListener NO_OP = f -> {};

    static synchronized void stopSound() {
        if (tone != null) {
            tone.release();
            tone = null;
        }
        if (focusOwner != null) {
            if (Build.VERSION.SDK_INT >= 26 && focusReq != null) focusOwner.abandonAudioFocusRequest(focusReq);
            else focusOwner.abandonAudioFocus(NO_OP);
            focusOwner = null;
            focusReq = null;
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
        if (sound) beep(ctx);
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

    /** 이어폰(유선·블루투스·USB)이 꽂혀 있으면 true */
    static boolean headsetOn(AudioManager am) {
        if (am == null) return false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_USB_HEADSET) return true;
            if (Build.VERSION.SDK_INT >= 31 && t == AudioDeviceInfo.TYPE_BLE_HEADSET) return true;
        }
        return false;
    }

    /** 삐- 소리를 세 번, 두 묶음 낸다. 이어폰이 있으면 이어폰(미디어 음량)으로, 음악은 잠깐 작게 줄인다. 없으면 알람 음량으로 스피커에서 */
    private static synchronized void beep(Context ctx) {
        stopSound();
        AudioManager am = ctx.getSystemService(AudioManager.class);
        boolean ear = headsetOn(am);
        try {
            tone = new ToneGenerator(ear ? AudioManager.STREAM_MUSIC : AudioManager.STREAM_ALARM, 100);
        } catch (RuntimeException e) {
            return;
        }
        if (ear) {
            int gain = AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK;
            if (Build.VERSION.SDK_INT >= 26) {
                focusReq = new AudioFocusRequest.Builder(gain)
                    .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                    .setOnAudioFocusChangeListener(NO_OP).build();
                am.requestAudioFocus(focusReq);
            } else {
                am.requestAudioFocus(NO_OP, AudioManager.STREAM_MUSIC, gain);
            }
            focusOwner = am;
        }
        final ToneGenerator t = tone;
        Handler h = new Handler(Looper.getMainLooper());
        long[] at = { 0, 350, 700, 1500, 1850, 2200 };
        for (long delay : at) h.postDelayed(() -> { synchronized (RestAlarmReceiver.class) { if (tone == t) t.startTone(ToneGenerator.TONE_PROP_BEEP, 220); } }, delay);
        h.postDelayed(() -> { synchronized (RestAlarmReceiver.class) { if (tone == t) stopSound(); } }, 3000);
    }
}
