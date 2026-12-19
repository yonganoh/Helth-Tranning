package io.github.yonganoh.workoutlog;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 휴식 알람. 끝나는 시각을 휴대폰 알람(AlarmManager.setAlarmClock)에 맡겨서
 * 화면이 꺼져 있거나 앱이 작은 창·뒤에 있어도 정확히 울린다.
 * 휴식 중에는 알림 줄에 남은 시간이 초 단위로 줄어드는 알림을 띄운다.
 */
@CapacitorPlugin(name = "RestAlarm", permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") })
public class RestAlarmPlugin extends Plugin {
    static final String CH_RUNNING = "rest_running";
    static final String CH_END = "rest_end";
    static final int ID_RUNNING = 1;
    static final int ID_END = 2;

    static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel running = new NotificationChannel(CH_RUNNING, "휴식 중 (남은 시간)", NotificationManager.IMPORTANCE_LOW);
        running.setShowBadge(false);
        nm.createNotificationChannel(running);
        NotificationChannel end = new NotificationChannel(CH_END, "휴식 끝 알람", NotificationManager.IMPORTANCE_HIGH);
        // 소리와 진동은 알람 쪽에서 직접 낸다 (무음 모드에서도 알람 소리로 들리게)
        end.setSound(null, null);
        end.enableVibration(false);
        nm.createNotificationChannel(end);
    }

    static PendingIntent openApp(Context ctx) {
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static PendingIntent fireIntent(Context ctx, boolean sound, boolean vibrate) {
        Intent i = new Intent(ctx, RestAlarmReceiver.class).putExtra("sound", sound).putExtra("vibrate", vibrate);
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    boolean notificationsAllowed() {
        return Build.VERSION.SDK_INT < 33
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    /** endAt(ms)에 울린다. 이미 예약된 것은 바꾼다 */
    @PluginMethod
    public void schedule(PluginCall call) {
        Long endAt = call.getLong("endAt");
        if (endAt == null) {
            call.reject("endAt 없음");
            return;
        }
        boolean sound = Boolean.TRUE.equals(call.getBoolean("sound", true));
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        Context ctx = getContext();
        ensureChannels(ctx);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent fire = fireIntent(ctx, sound, vibrate);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setAlarmClock(new AlarmManager.AlarmClockInfo(endAt, openApp(ctx)), fire);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, fire);

        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.cancel(ID_END);
        if (notificationsAllowed()) {
            NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, CH_RUNNING)
                .setSmallIcon(R.drawable.ic_stat_rest)
                .setContentTitle("휴식 중")
                .setContentText("끝나면 알람이 울립니다")
                .setWhen(endAt)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
                .setContentIntent(openApp(ctx));
            nm.notify(ID_RUNNING, n.build());
        }
        JSObject ret = new JSObject();
        ret.put("exact", exact);
        ret.put("notifications", notificationsAllowed());
        call.resolve(ret);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        am.cancel(fireIntent(ctx, true, true));
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.cancel(ID_RUNNING);
        nm.cancel(ID_END);
        RestAlarmReceiver.stopSound();
        call.resolve();
    }

    /** 운동 중이면 앱을 떠날 때 작은 창이 된다 */
    @PluginMethod
    public void setPip(PluginCall call) {
        MainActivity.pipWanted = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (MainActivity.current != null) MainActivity.current.applyPipParams();
            call.resolve();
        });
    }

    /** 앱이 스스로 띄우는 화면(공유·파일 고르기) 동안 작은 창으로 줄이지 않는다 */
    @PluginMethod
    public void holdPip(PluginCall call) {
        MainActivity.hold(call.getLong("ms", 120000L));
        call.resolve();
    }

    /** 휴대폰 설정의 이 앱 정보 화면 (작은 창 허용 켜는 곳) */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity.hold(600000L);
        getContext().startActivity(i);
        call.resolve();
    }

    private boolean pipAllowed() {
        if (Build.VERSION.SDK_INT < 26) return false;
        android.app.AppOpsManager ops = getContext().getSystemService(android.app.AppOpsManager.class);
        if (ops == null) return true;
        int uid = android.os.Process.myUid();
        String pkg = getContext().getPackageName();
        int mode = Build.VERSION.SDK_INT >= 29
            ? ops.unsafeCheckOpNoThrow(android.app.AppOpsManager.OPSTR_PICTURE_IN_PICTURE, uid, pkg)
            : ops.checkOpNoThrow(android.app.AppOpsManager.OPSTR_PICTURE_IN_PICTURE, uid, pkg);
        return mode == android.app.AppOpsManager.MODE_ALLOWED || mode == android.app.AppOpsManager.MODE_DEFAULT;
    }

    /** 지금 바로 작은 창으로 */
    @PluginMethod
    public void enterPip(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("ok", MainActivity.current != null && MainActivity.current.enterPip());
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        JSObject ret = new JSObject();
        ret.put("notifications", notificationsAllowed());
        ret.put("exact", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
        ret.put("pip", Build.VERSION.SDK_INT >= 26 && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE));
        ret.put("pipAllowed", pipAllowed());
        call.resolve(ret);
    }

    /** 알림 권한을 묻는다 (안드로이드 13부터) */
    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (notificationsAllowed()) {
            JSObject ret = new JSObject();
            ret.put("notifications", true);
            call.resolve(ret);
            return;
        }
        MainActivity.hold(60000L);
        requestPermissionForAlias("notifications", call, "afterAsk");
    }

    @PermissionCallback
    private void afterAsk(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("notifications", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }
}
