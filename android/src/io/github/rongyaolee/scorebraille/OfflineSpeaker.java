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
    interface Completion { void finished(boolean success); }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::error;
    private final Context context;
    private TextToSpeech engine;
    private boolean ready;
    private String language = "en";
    private boolean voiceSelected;
    private float speechRate = 1.0f;
    private String pending;
    private String lastUtterance;
    private Completion completion;
    private int generation;
    private int initialization;

    OfflineSpeaker(Context context) {
        this.context = context;
    }

    void setSpeechRate(double requested) {
        speechRate = Double.isNaN(requested) ? 1.0f : (float) Math.max(0.60, Math.min(1.60, requested));
    }

    void speak(String text, String lang) {
        speak(text, lang, null);
    }

    void speak(String text, String lang, Completion callback) {
        stop();
        completion = callback;
        if (text == null || text.trim().isEmpty()) {
            resolve(false);
            return;
        }
        if (!language.equals(lang)) voiceSelected = false;
        language = lang;
        pending = text;
        main.postDelayed(timeout, 30000L);
        try {
            if (ready) {
                read();
            } else if (engine == null) {
                // Some implementations call onInit synchronously before assignment.
                final int attempt = ++initialization;
                engine = new TextToSpeech(context, status -> main.post(() -> {
                    if (attempt != initialization) return;
                    try { init(status); }
                    catch (RuntimeException unavailable) { error(); }
                }));
            }
        } catch (RuntimeException unavailable) {
            error();
        }
    }

    private void init(int status) {
        if (engine == null) return;
        if (status != TextToSpeech.SUCCESS) {
            if (pending != null) error();
            else close();
            return;
        }
        int listener = engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) {
                main.post(() -> {
                    if (id != null && id.equals(lastUtterance)) resolve(true);
                });
            }
            @Override public void onError(String id) {
                main.post(() -> {
                    if (isCurrent(id)) error();
                });
            }
            @Override public void onStop(String id, boolean interrupted) {
                main.post(() -> {
                    if (isCurrent(id)) stop();
                });
            }
        });
        if (listener != TextToSpeech.SUCCESS) {
            error();
            return;
        }
        ready = true;
        if (pending != null) read();
    }

    private boolean isCurrent(String id) {
        return lastUtterance != null && id != null && id.startsWith(generation + "-");
    }

    private void resolve(boolean success) {
        main.removeCallbacks(timeout);
        lastUtterance = null;
        Completion callback = completion;
        completion = null;
        if (callback != null) callback.finished(success);
    }

    private boolean selectVoice() {
        Set<Voice> voices = engine.getVoices();
        if (voices == null) return false;
        String region = "en".equals(language) ? "US" : "zh".equals(language) ? "CN" :
                "ko".equals(language) ? "KR" : "ja".equals(language) ? "JP" : language.toUpperCase(java.util.Locale.ROOT);
        Voice chosen = null;
        for (Voice voice : voices) {
            if (voice == null || voice.getLocale() == null) continue;
            String code = voice.getLocale().getLanguage();
            boolean matchesLanguage = language.equals(code) || ("zh".equals(language) && "cmn".equals(code));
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
        main.removeCallbacks(timeout);
        // A broken engine must not leave the page waiting indefinitely for a callback.
        main.postDelayed(timeout, Math.max(90000L, 2000L * text.length()));
        int limit = TextToSpeech.getMaxSpeechInputLength();
        for (int start = 0; start < text.length();) {
            int end = Math.min(start + limit, text.length());
            if (end < text.length()) {
                int punctuation = Math.max(text.lastIndexOf('.', end - 1), text.lastIndexOf('。', end - 1));
                if (punctuation <= start) punctuation = text.lastIndexOf(' ', end - 1);
                if (punctuation > start) end = punctuation + 1;
                if (Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            lastUtterance = generation + "-" + start;
            engine.setSpeechRate(speechRate);
            if (engine.speak(text.substring(start, end), TextToSpeech.QUEUE_ADD,
                    null, lastUtterance) != TextToSpeech.SUCCESS) {
                error();
                return;
            }
            start = end;
        }
    }

    private void error() {
        close();
        String notice;
        switch(language) {
            case "zh": notice="无法朗读，请在系统设置中安装或启用中文离线语音包"; break;
            case "ru": notice="Установите или включите русский голос для работы без сети."; break;
            case "ko": notice="기기 설정에서 한국어 오프라인 음성을 설치하거나 켜세요."; break;
            case "ja": notice="設定で日本語のオフライン音声を有効にしてください。"; break;
            case "fr": notice="Installez ou activez une voix française hors ligne dans les réglages."; break;
            default: notice="Speech unavailable. Install or enable an offline English voice in Settings.";
        }
        Toast.makeText(context,notice,Toast.LENGTH_LONG).show();
    }

    void stop() {
        generation++;
        pending = null;
        resolve(false);
        if (ready) {
            try { engine.stop(); }
            catch (RuntimeException disconnected) { ready = false; shutdown(); }
        }
    }

    private void shutdown() {
        initialization++;
        if (engine != null) {
            try { engine.shutdown(); }
            catch (RuntimeException disconnected) { /* The service is already gone. */ }
        }
        engine = null;
        ready = false;
        voiceSelected = false;
    }

    void close() {
        stop();
        shutdown();
    }
}
