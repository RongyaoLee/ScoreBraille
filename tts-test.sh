#!/usr/bin/env bash
set -euo pipefail
# Synthetic speech sink, for this disposable AVD only. No network or storage.
p="$ANDROID_HOME/platforms/android-35/android.jar"
b="$ANDROID_HOME/build-tools/35.0.0"
mkdir -p tts/classes
cd tts
cat > AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.example.speechtest">
<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
<queries><intent><action android:name="android.intent.action.TTS_SERVICE"/></intent></queries>
<application android:label="Test voice">
<activity android:name=".Prime" android:exported="true"/>
<service android:name=".Sink" android:exported="true" android:directBootAware="true" android:label="Test voice">
<intent-filter><action android:name="android.intent.action.TTS_SERVICE"/><category android:name="android.intent.category.DEFAULT"/></intent-filter>
</service></application></manifest>
XML
cat > Prime.java <<'JAVA'
package org.example.speechtest;
import android.speech.tts.TextToSpeech;
public class Prime extends android.app.Activity {
    private TextToSpeech voice;
    public void onCreate(android.os.Bundle state) {
        super.onCreate(state);
        voice = new TextToSpeech(this, status -> {
            android.util.Log.i("ReaderUtterance","Probe init=" + status);
            if (status == TextToSpeech.SUCCESS) {
                voice.setLanguage(java.util.Locale.US);
                voice.speak("CI voice ready", TextToSpeech.QUEUE_FLUSH, null, "init");
            }
        }, getPackageName());
    }
    public void onDestroy() {
        if (voice != null) voice.shutdown();
        super.onDestroy();
    }
}
JAVA
cat > Sink.java <<'JAVA'
package org.example.speechtest;
import android.speech.tts.*;
import android.media.AudioFormat;
public class Sink extends TextToSpeechService {
    public void onCreate() {
        super.onCreate();
        android.util.Log.i("ReaderUtterance", "Sink started");
    }
    protected int onIsLanguageAvailable(String l, String c, String v){
        if (!"eng".equals(l) && !"en".equals(l)) return TextToSpeech.LANG_NOT_SUPPORTED;
        if (c == null || c.isEmpty()) return TextToSpeech.LANG_AVAILABLE;
        if (!"USA".equals(c) && !"US".equals(c)) return TextToSpeech.LANG_AVAILABLE;
        return TextToSpeech.LANG_COUNTRY_AVAILABLE;
    }
    public java.util.List<Voice> onGetVoices() {
        return java.util.Collections.singletonList(new Voice("en-US", java.util.Locale.US,
            Voice.QUALITY_NORMAL, Voice.LATENCY_NORMAL, false, java.util.Collections.emptySet()));
    }
    protected String[] onGetLanguage(){return new String[]{"eng","USA",""};}
    protected int onLoadLanguage(String l,String c,String v){return onIsLanguageAvailable(l,c,v);}
    protected void onStop(){}
    protected void onSynthesizeText(SynthesisRequest r,SynthesisCallback cb){
        android.util.Log.i("ReaderUtterance",r.getCharSequenceText().toString());
        cb.start(16000,AudioFormat.ENCODING_PCM_16BIT,1);
        cb.audioAvailable(new byte[2400],0,2400);
        cb.done();
    }
}
JAVA
"$b/aapt2" link -I "$p" --manifest AndroidManifest.xml -o blank.apk
javac --release 8 -cp "$p" -d classes Sink.java Prime.java
"$b/d8" --lib "$p" --min-api 26 classes/org/example/speechtest/*.class
zip -q blank.apk classes.dex
"$b/zipalign" -f 4 blank.apk aligned.apk
"$b/apksigner" sign --ks ../.build/android/debug.p12 --ks-key-alias androiddebugkey --ks-pass pass:android --out sink.apk aligned.apk
