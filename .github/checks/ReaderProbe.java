package org.scorebraille.probe;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Context;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityManager;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.regex.Pattern;

/** Separate instrumentation process so ScoreBraille runs with no test bridge. */
public final class ReaderProbe extends Instrumentation {
    private UiAutomation ui;
    private String mode;
    private final StringBuilder report = new StringBuilder();
    private static final String NEXT = "^(Next note|下一音)";
    private static final String SECOND = "Note 2 of|本小节第\\s*2\\s*音";

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        mode = args.getString("mode");
        start();
    }

    private static String label(AccessibilityNodeInfo n) {
        return (String.valueOf(n.getText() == null ? "" : n.getText()) + " " +
                (n.getContentDescription() == null ? "" : n.getContentDescription())).trim();
    }

    private AccessibilityNodeInfo find(AccessibilityNodeInfo n, Pattern pattern, StringBuilder trace) {
        if (n == null) return null;
        String text = label(n);
        if (text.length() > 0 && trace.length() < 1500) trace.append(text).append(" | ");
        if (pattern.matcher(text).find() && n.isEnabled()) return n;
        for (int i = 0; i < n.getChildCount(); i++) {
            AccessibilityNodeInfo result = find(n.getChild(i), pattern, trace);
            if (result != null) return result;
        }
        return null;
    }

    private AccessibilityNodeInfo await(String regex) {
        Pattern p = Pattern.compile(regex, Pattern.CASE_INSENSITIVE);
        StringBuilder trace = new StringBuilder();
        for (int i = 0; i < 45; i++) {
            SystemClock.sleep(350);
            trace.setLength(0);
            AccessibilityNodeInfo root = ui.getRootInActiveWindow();
            if (root == null) continue;
            trace.append(root.getPackageName()).append(": ");
            if (!"io.github.rongyaolee.scorebraille".contentEquals(String.valueOf(root.getPackageName()))) continue;
            AccessibilityNodeInfo n = find(root, p, trace);
            if (n != null) {
                report.append(label(n)).append("\n");
                return n;
            }
        }
        throw new AssertionError(regex + " missing. " + trace);
    }

    private void click(String regex) {
        AccessibilityNodeInfo n = await(regex);
        while (n != null && !n.isClickable()) n = n.getParent();
        if (n == null || !n.performAction(AccessibilityNodeInfo.ACTION_CLICK))
            throw new AssertionError("No accessible click for " + regex);
    }

    private void tap(float x, float y) {
        long down = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            MotionEvent event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0);
            event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            if (!ui.injectInputEvent(event, true)) throw new AssertionError("Touch injection failed");
            event.recycle();
            SystemClock.sleep(55);
        }
    }

    private void doubleTapNext() {
        AccessibilityManager am = (AccessibilityManager)getContext().getSystemService(Context.ACCESSIBILITY_SERVICE);
        boolean active = false;
        for (AccessibilityServiceInfo s : am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            report.append(s.getId()).append("\n");
            if (s.getId().endsWith(".TalkBackService")) active = true;
        }
        if (!active || !am.isTouchExplorationEnabled()) throw new AssertionError("TalkBack touch exploration inactive");
        AccessibilityNodeInfo button = await(NEXT);
        button.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
        SystemClock.sleep(650);
        Rect rect = new Rect();
        await(NEXT).getBoundsInScreen(rect);
        if (rect.isEmpty()) throw new AssertionError("Next note has no touch bounds");
        tap(rect.centerX(), rect.centerY());
        SystemClock.sleep(1300);
        AccessibilityNodeInfo focus = ui.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
        if (focus == null || !Pattern.compile(NEXT, Pattern.CASE_INSENSITIVE).matcher(label(focus)).find())
            throw new AssertionError("Touch exploration focused " + (focus == null ? "nothing" : label(focus)));
        report.append("TalkBack explored ").append(label(focus)).append("\n");
        // Activate away from the target. Only the screen reader should route this to Next note.
        tap(80, 200);
        tap(80, 200);
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            ui = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            if (!"talkback".equals(mode)) click("^(Start note by note|直接逐音读谱)");
            await("Bar 1\\b|第\\s*1\\s*小节");
            await("Note 1 of|本小节第\\s*1\\s*音");
            if ("talkback".equals(mode)) doubleTapNext();
            else click(NEXT);
            await(SECOND);
            click("^(Previous note|上一音)");
            await("Note 1 of|本小节第\\s*1\\s*音");
            click("^(Next bar|下一小节)");
            await("Bar 2\\b|第\\s*2\\s*小节");
            result.putString("result", report + "READER_PASS_" + mode);
            finish(-1, result);
        } catch (Throwable t) {
            result.putString("error", report + t.toString());
            finish(0, result);
        }
    }
}
