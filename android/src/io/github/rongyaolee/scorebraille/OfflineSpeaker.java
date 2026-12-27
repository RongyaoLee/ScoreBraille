package io.github.rongyaolee.scorebraille;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.widget.Toast;

import java.util.Set;

/** Select a locally installed voice matching the language of the reading controls. */
final class OfflineSpeaker {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Context context;
    private TextToSpeech engine;
    private boolean ready;
    private boolean english;
    private boolean voiceSelected;
    private String pending;
    private int generation;

    OfflineSpeaker(Context context) {
        this.context = context;
    }

    void speak(String text, boolean useEnglish) {
        stop();
        if (text == null || text.trim().isEmpty()) return;
        if (english != useEnglish) voiceSelected = false;
        english = useEnglish;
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
        if (status != TextToSpeech.SUCCESS) {
            if (pending != null) error();
            else close();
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

    private boolean selectVoice() {
        Set<Voice> voices = engine.getVoices();
        if (voices == null) return false;
        String language = english ? "en" : "zh";
        String region = english ? "US" : "CN";
        Voice chosen = null;
        for (Voice voice : voices) {
            String code = voice.getLocale().getLanguage();
            boolean matchesLanguage = language.equals(code) || (!english && "cmn".equals(code));
            if (!matchesLanguage) continue;
            if (voice.isNetworkConnectionRequired()
                    || (voice.getFeatures() != null && voice.getFeatures().contains(
                            TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
            chosen = voice;
            if (region.equals(voice.getLocale().getCountry())) break;
        }
        return chosen != null && engine.setVoice(chosen) == TextToSpeech.SUCCESS;
    }

    private void read() {
        if (!voiceSelected) voiceSelected = selectVoice();
        if (!voiceSelected) {
            error();
            return;
        }
        String text = pending;
        pending = null;
        int limit = TextToSpeech.getMaxSpeechInputLength();
        for (int start = 0; start < text.length();) {
            int end = Math.min(start + limit, text.length());
            if (end < text.length()) {
                int punctuation = text.lastIndexOf(english ? '.' : '。', end - 1);
                if (english && punctuation <= start) punctuation = text.lastIndexOf(' ', end - 1);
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
        Toast.makeText(context, english
                ? "Speech unavailable. Install or enable an offline English voice in Settings."
                : "无法朗读，请在系统设置中安装或启用中文离线语音包",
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
        voiceSelected = false;
    }
}
