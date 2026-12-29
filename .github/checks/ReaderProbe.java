package org.scorebraille.probe;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Context;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.regex.Pattern;

/** Separate instrumentation process so ScoreBraille runs with no test bridge. */
public final class ReaderProbe extends Instrumentation {
    private UiAutomation ui;
    private String mode;
    private final StringBuilder report = new StringBuilder();
    private final StringBuffer live = new StringBuffer();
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

    private void requestTouch(int x, int y, int count) {
        Bundle b = new Bundle();
        b.putString("touch", x + " " + y + " " + count);
        sendStatus(1, b);
    }

    private void doubleTapNext() {
        AccessibilityManager am = (AccessibilityManager)getContext().getSystemService(Context.ACCESSIBILITY_SERVICE);
        boolean active = false;
        for (AccessibilityServiceInfo s : am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            report.append(s.getId()).append("\n");
            if (s.getId().endsWith(".TalkBackService")) active = true;
        }
        if (!active || !am.isTouchExplorationEnabled()) throw new AssertionError("TalkBack touch exploration inactive");
        String pos = focusAt("Initial reader focus");
        for (int i = 0; i < 5 && !pos.matches("(?i)^(Read score|直接读谱).*"); i++) {
            requestTouch(260, 1000, 3);
            SystemClock.sleep(1350);
            pos = focusAt("Swipe right to shortcut");
        }
        if (!pos.matches("(?i)^(Read score|直接读谱).*")) throw new AssertionError("No read score shortcut");
        requestTouch(80,200,2);
        SystemClock.sleep(2850);
        String first = focusAt("Activated Read score");
        if (!first.matches("(?i).*(Note 1 of|第\\s*1\\s*音).*")) throw new AssertionError("Shortcut did not reach the first note");
        requestTouch(260, 1000, 3);
        SystemClock.sleep(1700);
        if (!isNext(focusAt("One right swipe"))) throw new AssertionError("Expected Next note after one swipe");
        await("Bar 1.*Note 1 of|第\\s*1\\s*小节.*第\\s*1\\s*音");
        activateFocusedNext(true);
    }

    private boolean isNext(String label) {
        return Pattern.compile(NEXT, Pattern.CASE_INSENSITIVE).matcher(label).find();
    }

    private String focusAt(String when) {
        AccessibilityNodeInfo focus = ui.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
        report.append(SystemClock.uptimeMillis()+" "+when+" "+(focus == null ? "nothing" : focus.getClassName()+" "+label(focus))+"\n");
        return focus == null ? "" : label(focus);
    }
    private void activateFocusedNext(boolean first) {
        String label = focusAt(first ? "Before first" : "Before second");
        if (first && !Pattern.compile(NEXT, Pattern.CASE_INSENSITIVE).matcher(label).find())
            throw new AssertionError("Touch exploration did not reach Next note");
        // Activate away from the target. Only the screen reader should route this to Next note.
        requestTouch(80, 200, 2);
        SystemClock.sleep(1000);
        focusAt(first ? "After first" : "After second");
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            ui = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            ui.setOnAccessibilityEventListener(e -> {
                if (!"io.github.rongyaolee.scorebraille".equals(String.valueOf(e.getPackageName()))) return;
                if (e.getEventType() == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED ||
                        e.getEventType() == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUS_CLEARED ||
                        e.getEventType() == AccessibilityEvent.TYPE_VIEW_FOCUSED ||
                        e.getEventType() == AccessibilityEvent.TYPE_VIEW_CLICKED ||
                        e.getEventType() == AccessibilityEvent.TYPE_ANNOUNCEMENT ||
                        e.getEventType() == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
                    if (live.length() < 6000 && (e.getEventType() != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED ||
                            !e.getText().isEmpty())) {
                        AccessibilityNodeInfo source = e.getSource();
                        live.append(e.getEventTime()+" "+AccessibilityEvent.eventTypeToString(e.getEventType()) + " " +
                                e.getClassName()+" "+e.getText()+" "+(source==null?"":label(source))+"\n");
                    }
                }
            });
            if (!"talkback".equals(mode)) click("^(Practice from this note|从当前音练习|Start note by note|直接逐音读谱)");
            await("Bar 1\\b|第\\s*1\\s*小节");
            await("Note 1 of|本小节第\\s*1\\s*音");
            // Allow TalkBack's initial window announcement and WebView's page-load
            // focus to settle before starting touch exploration.
            SystemClock.sleep(6500);
            if ("talkback".equals(mode)) doubleTapNext();
            else click(NEXT);
            await(SECOND);
            if ("talkback".equals(mode)) {
                // Double-tap again without touching the button to refocus it.
                SystemClock.sleep(2200);
                activateFocusedNext(false);
                await("Note 3 of|本小节第\\s*3\\s*音");
                SystemClock.sleep(2200);
                requestTouch(260, 1000, 3);
                SystemClock.sleep(1800);
                String previous = focusAt("Swipe right to Previous note");
                if (!previous.matches("(?i)^(Previous note|上一音).*"))
                    throw new AssertionError("Right swipe did not reach Previous note");
                await("Bar 1.*Note 3 of|第\\s*1\\s*小节.*第\\s*3\\s*音");
                requestTouch(260,1000,3);
                SystemClock.sleep(1800);
                if (!focusAt("Swipe to repeat").startsWith("当前位置")) throw new AssertionError("Where am I missing");
                requestTouch(80,200,2);
                SystemClock.sleep(3400);
                for (String label: new String[]{"上一音","下一音"}) {
                    requestTouch(780,1000,4);
                    SystemClock.sleep(1750);
                    if(!focusAt("Reverse swipe").startsWith(label)) throw new AssertionError("Could not reach "+label);
                }
                activateFocusedNext(true);
                await("第\\s*1\\s*小节.*第\\s*4\\s*音");
                SystemClock.sleep(2000);
                activateFocusedNext(true);
                await("第\\s*2\\s*小节.*第\\s*1\\s*音");
                SystemClock.sleep(2500);
                requestTouch(260,1000,3);
                SystemClock.sleep(1800);
                if (!focusAt("Go back across the bar line").startsWith("上一音")) throw new AssertionError("No previous note");
                requestTouch(80,200,2);
                await("第\\s*1\\s*小节.*第\\s*4\\s*音");
                SystemClock.sleep(2500);
            }
            result.putString("result", report.toString() + live + "READER_PASS_" + mode);
            finish(-1, result);
        } catch (Throwable t) {
            result.putString("error", report.toString() + live + t.toString());
            finish(0, result);
        }
    }
}
