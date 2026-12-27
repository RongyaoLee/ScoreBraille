package io.github.rongyaolee.scorebraille;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.widget.Toast;

import java.util.Set;

/** Lazily initialize Android speech and only use installed, offline Chinese voices. */
final class OfflineSpeaker {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Context context;
    private TextToSpeech engine;
    private boolean ready;
    private String pending;
    private int generation;

    OfflineSpeaker(Context context) {
        this.context = context;
    }

    void speak(String text) {
        stop();
        if (text == null || text.trim().isEmpty()) return;
        pending = text;
        if (ready) {
            read();
        } else if (engine == null) {
            // Some implementations call onInit synchronously before assignment.
            try {
                engine = new TextToSpeech(context, status -> main.post(() -> init(status)));
            } catch (RuntimeException unavailable) {
                error();
            }
        }
    }

    private void init(int status) {
        if (engine == null) return;
        Set<Voice> voices = status == TextToSpeech.SUCCESS ? engine.getVoices() : null;
        Voice chosen = null;
        if (voices != null) {
            for (Voice v : voices) {
                if (!"zh".equals(v.getLocale().getLanguage()) || v.isNetworkConnectionRequired()
                        || (v.getFeatures() != null && v.getFeatures().contains(
                                TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
                chosen = v;
                if ("CN".equals(v.getLocale().getCountry())) break;
            }
        }
        if (chosen == null || engine.setVoice(chosen) != TextToSpeech.SUCCESS) {
            error();
            return;
        }
        engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) {}
            @Override public void onError(String id) {
                main.post(() -> {
                    if (id != null && id.startsWith(generation + "-")) error();
                });
            }
        });
        ready = true;
        if (pending != null) read();
    }

    private void read() {
        String text = pending;
        pending = null;
        int limit = TextToSpeech.getMaxSpeechInputLength();
        for (int start = 0; start < text.length();) {
            int end = Math.min(start + limit, text.length());
            if (end < text.length()) {
                int punctuation = text.lastIndexOf('。', end - 1);
                if (punctuation > start) end = punctuation + 1;
                if (Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            if (engine.speak(text.substring(start, end), TextToSpeech.QUEUE_ADD,
                    null, generation + "-" + start) != TextToSpeech.SUCCESS) {
                error();
                return;
            }
            start = end;
        }
    }

    private void error() {
        close();
        Toast.makeText(context, "无法朗读，请在系统设置中安装或启用中文离线语音包",
                Toast.LENGTH_LONG).show();
    }

    void stop() {
        generation++;
        pending = null;
        if (ready) engine.stop();
    }

    void close() {
        stop();
        if (engine != null) engine.shutdown();
        engine = null;
        ready = false;
    }
}
