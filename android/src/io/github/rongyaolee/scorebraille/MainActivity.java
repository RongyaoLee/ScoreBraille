package io.github.rongyaolee.scorebraille;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** A single trusted local page. No network, camera or shared storage permissions. */
public final class MainActivity extends Activity {
    private static final String ROOT = "https://appassets.androidplatform.net/";
    private static final String HOME = ROOT + "index.html";
    private static final int OPEN = 10, SAVE = 11, CAMERA = 12;
    private static final int PHOTO_ACCESS = Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private static final int MAX_TEXT = 16 * 1024 * 1024;
    private ValueCallback<Uri[]> filePicker;
    private Uri photoUri;
    private boolean cameraOpen;
    private String pendingText;
    private WebView web;
    private OfflineSpeaker speaker;
    private String readingLanguage = Locale.getDefault().getLanguage();

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        speaker = new OfflineSpeaker(getApplicationContext());
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web);
        // Apps targeting 35 draw under system bars on Android 15 and later.
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        web.setWebViewClient(new LocalClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                                              FileChooserParams params) {
                if (filePicker != null) {
                    result.onReceiveValue(null);
                    return true;
                }
                filePicker = result;
                if (params.isCaptureEnabled()) {
                    for (String type : params.getAcceptTypes()) {
                        if (type != null && type.startsWith("image/")) {
                            takePhoto();
                            return true;
                        }
                    }
                }
                // Some providers report MusicXML/MXL as text/plain or generic binary.
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(intent, OPEN);
                } catch (RuntimeException unavailable) {
                    filePicker = null;
                    result.onReceiveValue(null);
                    toast("无法打开系统文件选择器", "The system file picker is unavailable.");
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        // Touch exploration is a local launch preference. Do not enumerate services
        // or enable a second speech engine alongside a screen reader.
        android.view.accessibility.AccessibilityManager accessibility =
                (android.view.accessibility.AccessibilityManager) getSystemService(ACCESSIBILITY_SERVICE);
        boolean explore = accessibility != null && accessibility.isTouchExplorationEnabled();
        // Acquire native input focus before the first TalkBack activation.
        // Otherwise the WebView can briefly take focus from the note button.
        if (explore) {
            web.setFocusableInTouchMode(true);
            web.requestFocus();
        }
        web.loadUrl(explore ? HOME + "?reader=notes" : HOME);
    }

    private void takePhoto() {
        discardPhoto();
        try {
            photoUri = PhotoProvider.begin();
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                    .addFlags(PHOTO_ACCESS);
            camera.setClipData(ClipData.newRawUri("ScoreBraille", photoUri));
            cameraOpen = true;
            startActivityForResult(camera, CAMERA);
        } catch (IOException | RuntimeException unavailable) {
            discardPhoto();
            completePicker(null);
            toast("无法使用系统相机，请拍照后从文件导入。",
                    "Camera unavailable. Take a photo separately and import the file.");
        }
    }

    private void completePicker(Uri uri) {
        ValueCallback<Uri[]> callback = filePicker;
        filePicker = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
    }

    private void revokeCameraAccess() {
        if (!cameraOpen || photoUri == null) return;
        cameraOpen = false;
        try {
            revokeUriPermission(photoUri, PHOTO_ACCESS);
        } catch (SecurityException alreadyRevoked) {
            // Some camera activities have already relinquished the grant on return.
        }
    }

    private void discardPhoto() {
        if (photoUri == null) return;
        revokeCameraAccess();
        PhotoProvider.release(photoUri);
        photoUri = null;
    }

    private void cameraResult(int result) {
        // Never use, open or delete a URI returned in another app's result Intent.
        revokeCameraAccess();
        if (result != RESULT_OK || photoUri == null || !PhotoProvider.finish(photoUri)) {
            discardPhoto();
            completePicker(null);
            if (result != RESULT_CANCELED) {
                toast("相机未返回可用的 JPEG 照片，请重拍或从文件导入。",
                        "No usable JPEG was returned. Retake the photo or import a file.");
            }
            return;
        }
        final Uri delivered = photoUri;
        completePicker(delivered);
        // Cleanup even if the page fails before acknowledging it has read the image.
        web.postDelayed(() -> {
            if (delivered.equals(photoUri)) discardPhoto();
        }, 180000L);
    }

    private static String mimeType(String file) {
        String ext = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "musicxml": return "application/vnd.recordare.musicxml+xml";
            case "wasm": return "application/wasm";
            default:
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return mime == null ? "application/octet-stream" : mime;
        }
    }

    private final class LocalClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri uri = req.getUrl();
            String path = uri.getPath();
            if ("GET".equals(req.getMethod()) && uri.toString().startsWith(ROOT)
                    && path != null && path.startsWith("/") && !path.contains("..")
                    && !path.contains("\\") && !path.contains("//")
                    && (!req.isForMainFrame() || "/index.html".equals(path))) {
                String file = path.substring(1);
                try {
                    InputStream stream = getAssets().open(file);
                    Map<String, String> headers = new HashMap<>();
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Cache-Control", "no-store");
                    headers.put("Content-Security-Policy",
                            "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                            + "img-src 'self' data: blob:; font-src 'self' data:; manifest-src 'self'; "
                            + "connect-src 'self' blob: data:; frame-src 'none'; object-src 'none'; "
                            + "base-uri 'none'; form-action 'none'");
                    String mime = mimeType(file);
                    return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                            200, "OK", headers, stream);
                } catch (IOException missing) {
                    // Never fall back to loading an asset from the network.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return !req.isForMainFrame() || blockNavigation(req.getUrl().toString());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return blockNavigation(url);
        }

        private boolean blockNavigation(String url) {
            if (HOME.equals(url) || (HOME + "?reader=notes").equals(url) || url.startsWith(HOME + "#")) return false;
            if (url.startsWith("https://github.com/") && url.length() < 1024) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(localized("请在浏览器中打开此链接", "Open this link in a browser"))
                        .setMessage(url)
                        .setPositiveButton(localized("复制链接", "Copy link"), (dialog, which) -> copy(url))
                        .setNegativeButton(localized("取消", "Cancel"), null).show();
            }
            return true;
        }
    }

    private String localized(String zh, String en) {
        if ("zh".equals(readingLanguage)) return zh;
        int index = java.util.Arrays.asList("ru","ko","ja","fr").indexOf(readingLanguage);
        if (index < 0) return en;
        switch (zh) {
            case "无法打开系统文件选择器": return new String[]{"Не удаётся открыть выбор файла.", "파일 선택기를 열 수 없습니다.", "ファイル選択画面を開けません。", "Impossible d’ouvrir le sélecteur de fichiers."}[index];
            case "无法使用系统相机，请拍照后从文件导入。": return new String[]{"Камера недоступна. Сделайте снимок и откройте файл.", "카메라를 쓸 수 없습니다. 따로 찍은 사진을 가져오세요.", "カメラを使えません。撮影後にファイルを開いてください。", "Appareil photo indisponible. Importez une photo enregistrée."}[index];
            case "相机未返回可用的 JPEG 照片，请重拍或从文件导入。": return new String[]{"Не удалось прочитать JPEG. Повторите снимок или откройте файл.", "JPEG 사진을 받을 수 없습니다. 다시 찍거나 파일을 여세요.", "JPEG 写真を取得できません。撮り直すかファイルを開いてください。", "Photo JPEG illisible. Reprenez la photo ou ouvrez un fichier."}[index];
            case "请在浏览器中打开此链接": return new String[]{"Откройте ссылку в браузере", "브라우저에서 링크를 여세요", "ブラウザで開いてください", "Ouvrez le lien dans votre navigateur"}[index];
            case "复制链接": return new String[]{"Скопировать ссылку", "링크 복사", "リンクをコピー", "Copier le lien"}[index];
            case "取消": return new String[]{"Отмена", "취소", "キャンセル", "Annuler"}[index];
            case "内容较长，请改用导出文件": return new String[]{"Слишком длинный текст. Сохраните в файл.", "내용이 깁니다. 파일로 내보내세요.", "長すぎます。ファイルに保存してください。", "Texte trop long. Exportez un fichier."}[index];
            case "已复制": return new String[]{"Скопировано", "복사했습니다", "コピーしました", "Copié"}[index];
            case "无法复制，请尝试导出文件": return new String[]{"Не удалось скопировать. Сохраните в файл.", "복사하지 못했습니다. 파일로 내보내세요.", "コピーできません。ファイルに保存してください。", "Échec de la copie. Exportez un fichier."}[index];
            case "导出失败，内容为空或过长": return new String[]{"Нечего сохранять или файл слишком большой.", "내용이 비어 있거나 너무 깁니다.", "空の内容や長すぎる内容は保存できません。", "Contenu vide ou trop long."}[index];
            case "无法打开系统保存窗口": return new String[]{"Не удалось открыть окно сохранения.", "저장 창을 열 수 없습니다.", "保存画面を開けません。", "Impossible d’ouvrir la boîte de dialogue de sauvegarde."}[index];
            case "未保存，请重新导出": return new String[]{"Файл не сохранён. Повторите экспорт.", "저장되지 않았습니다. 다시 내보내세요.", "保存されていません。もう一度書き出してください。", "Fichier non enregistré. Réessayez."}[index];
            case "保存失败，请选择其他位置": return new String[]{"Не удалось сохранить. Выберите другую папку.", "다른 위치에 저장해 보세요.", "保存できません。別の保存先を選択してください。", "Échec de la sauvegarde. Choisissez un autre emplacement."}[index];
            case "文件已保存": return new String[]{"Файл сохранён", "파일을 저장했습니다", "ファイルを保存しました", "Fichier enregistré"}[index];
            default: return en;
        }
    }

    private void useLanguage(String lang) {
        if (lang == null || lang.isEmpty()) return;
        String next = Locale.forLanguageTag(lang).getLanguage();
        if (!java.util.Arrays.asList("zh","en","ru","ko","ja","fr").contains(next)) next="en";
        if (!next.equals(readingLanguage)) {
            speaker.stop();
            readingLanguage = next;
        }
        setTitle(localized("谱点 · ScoreBraille", "ScoreBraille"));
    }

    private void toast(String zh, String en) {
        Toast.makeText(getApplicationContext(), localized(zh, en), Toast.LENGTH_SHORT).show();
    }

    private void copy(String text) {
        // Leave room for the Binder envelope on older Android versions.
        if (text == null || text.length() > 350000) {
            toast("内容较长，请改用导出文件", "Too much text to copy. Export a file instead.");
            return;
        }
        try {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("ScoreBraille", text));
            if (Build.VERSION.SDK_INT < 33) toast("已复制", "Copied");
        } catch (RuntimeException unavailable) {
            toast("无法复制，请尝试导出文件", "Could not copy. Try exporting a file.");
        }
    }

    public final class Bridge {
        @JavascriptInterface
        public void releasePhoto(String displayName) {
            runOnUiThread(() -> {
                if (!cameraOpen && photoUri != null && photoUri.getLastPathSegment().equals(displayName)) {
                    discardPhoto();
                }
            });
        }

        @JavascriptInterface
        public void setLanguage(String lang) {
            runOnUiThread(() -> useLanguage(lang));
        }

        @JavascriptInterface
        public void setSpeechRate(double rate) {
            runOnUiThread(() -> speaker.setSpeechRate(rate));
        }

        @JavascriptInterface
        public void speak(String text, String lang) {
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                useLanguage(lang);
                speaker.speak(text, readingLanguage);
            });
        }

        @JavascriptInterface
        public void speakSegment(String text, String lang, int requestId) {
            if (requestId <= 0) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                useLanguage(lang);
                speaker.speak(text, readingLanguage, success -> {
                    if (isFinishing() || isDestroyed()) return;
                    // The only dynamic script tokens are Java int and boolean primitives.
                    web.evaluateJavascript("if(typeof window.onSpeechEnd==='function'){"
                            + "window.onSpeechEnd(" + requestId + "," + success + ");}", null);
                });
            });
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(speaker::stop);
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> copy(text));
        }

        @JavascriptInterface
        public void saveFile(String name, String text) {
            runOnUiThread(() -> {
                if (pendingText != null || isFinishing() || isDestroyed()) return;
                if (text == null || text.length() > MAX_TEXT) {
                    toast("导出失败，内容为空或过长", "Cannot export empty or oversized text.");
                    return;
                }
                String title = (name == null || name.trim().isEmpty()) ? "ScoreBraille.txt"
                        : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
                pendingText = text;
                // A neutral type avoids providers appending .txt to .brf or .musicxml.
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, title);
                try {
                    startActivityForResult(save, SAVE);
                } catch (RuntimeException unavailable) {
                    pendingText = null;
                    toast("无法打开系统保存窗口", "The system save dialog is unavailable.");
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == CAMERA) {
            cameraResult(result);
            return;
        }
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        boolean valid = uri != null && "content".equals(uri.getScheme());
        if (request == OPEN && filePicker != null) {
            completePicker(valid ? uri : null);
        } else if (request == SAVE) {
            String text = pendingText;
            pendingText = null;
            if (result == RESULT_CANCELED) return;
            if (text == null || !valid) {
                toast("未保存，请重新导出", "File not saved. Please export again.");
                return;
            }
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException("No document stream");
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | RuntimeException error) {
                    runOnUiThread(() -> toast("保存失败，请选择其他位置",
                            "Could not save. Please choose another location."));
                    return;
                }
                runOnUiThread(() -> toast("文件已保存", "File saved"));
            }, "ScoreBraille-Export").start();
        }
    }

    @Override
    protected void onStop() {
        speaker.stop();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        speaker.close();
        discardPhoto();
        completePicker(null);
        web.removeJavascriptInterface("AndroidBridge");
        if (web.getParent() instanceof FrameLayout) ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
