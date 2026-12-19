package io.github.yonganoh.workoutlog;

import android.app.PictureInPictureParams;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

/**
 * 운동 중에 홈으로 가거나 다른 앱을 누르면 작은 창(화면 속 화면)으로 줄어든다.
 * 작은 창에서도 웹 화면이 멈추지 않게 해서 남은 휴식 시간이 계속 줄어든다.
 */
public class MainActivity extends BridgeActivity {
    static MainActivity current;
    /** 웹 화면이 운동 중이라고 알려 왔는지 */
    static volatile boolean pipWanted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RestAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        current = this;
        applyPipParams();
    }

    PictureInPictureParams pipParams() {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(new Rational(3, 2));
        // 안드로이드 12부터는 홈으로 가는 몸짓에서도 매끄럽게 작은 창이 된다
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(pipWanted).setSeamlessResizeEnabled(false);
        return b.build();
    }

    void applyPipParams() {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                setPictureInPictureParams(pipParams());
            } catch (Exception ignored) {
                // 작은 창을 지원하지 않는 기기
            }
        }
    }

    boolean enterPip() {
        if (Build.VERSION.SDK_INT < 26) return false;
        try {
            return enterPictureInPictureMode(pipParams());
        } catch (Exception e) {
            return false;
        }
    }

    // 안드로이드 11 이하: 사용자가 앱을 떠나려 할 때 직접 작은 창으로 들어간다
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (pipWanted && Build.VERSION.SDK_INT >= 26 && Build.VERSION.SDK_INT < 31) enterPip();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inPip, Configuration newConfig) {
        super.onPictureInPictureModeChanged(inPip, newConfig);
        if (bridge != null) bridge.triggerWindowJSEvent("pipchange", "{ \"pip\": " + inPip + " }");
    }

    // 작은 창일 때는 화면이 보이고 있으므로 웹 화면의 시계를 멈추지 않는다
    @Override
    public void onPause() {
        super.onPause();
        if (Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode() && bridge != null) {
            WebView web = bridge.getWebView();
            web.onResume();
            web.resumeTimers();
        }
    }

    @Override
    public void onDestroy() {
        if (current == this) current = null;
        super.onDestroy();
    }
}
