package io.github.luishpaz96.gymtracker;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;

import java.io.File;

/**
 * Gym Tracker para Android: abre la app web (https://luishpaz96.github.io/Gym_tracker/) a pantalla completa.
 * Seguridad: solo navega dentro de la app y de Supabase (HTTPS); cualquier otro enlace se abre en el navegador.
 * La cámara se pide solo cuando la app la usa (escáner) y solo se concede a la propia app.
 */
public class MainActivity extends Activity {
    private static final String HOME = "https://luishpaz96.github.io/Gym_tracker/";
    private static final String APP_HOST = "luishpaz96.github.io";
    private static final String APP_PATH = "/Gym_tracker";
    private static final int REQ_FILE = 1;
    private static final int REQ_CAMERA_FOR_PAGE = 2;
    private static final int REQ_CAMERA_FOR_PHOTO = 3;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private WebChromeClient.FileChooserParams pendingChooser;
    private File captureFile; // archivo donde la cámara guarda la foto o el video
    private PermissionRequest pendingPermission;
    private Uri photoUri;

    /** Páginas que se quedan dentro de la app: la app misma y el inicio de sesión de Supabase. */
    static boolean isInternal(Uri u) {
        if (u == null || !"https".equals(u.getScheme()) || u.getHost() == null) return false;
        String host = u.getHost().toLowerCase();
        String path = u.getPath() == null ? "" : u.getPath();
        if (host.equals(APP_HOST)) return path.startsWith(APP_PATH);
        return host.endsWith(".supabase.co");
    }

    /** Origen de la propia app (para conceder la cámara): https://luishpaz96.github.io */
    static boolean isAppOrigin(Uri u) {
        return u != null && "https".equals(u.getScheme()) && APP_HOST.equalsIgnoreCase(u.getHost());
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0F1115"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage e IndexedDB (modo sin conexión)
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);           // la página no puede leer archivos del teléfono
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUserAgentString(s.getUserAgentString() + " GymTrackerAndroid/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (isInternal(u)) return false;
                openExternal(u);
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            // Cámara en vivo (código de barras): solo para la propia app y con permiso del sistema.
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean wantsVideo = false;
                    for (String r : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsVideo = true;
                    if (!wantsVideo || !isAppOrigin(request.getOrigin())) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        pendingPermission = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_FOR_PAGE);
                    }
                });
            }

            // <input type="file">: con "capture" abre la cámara (foto del platillo); si no, la galería.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                if (params.isCaptureEnabled() && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    pendingChooser = params;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_FOR_PHOTO);
                    return true;
                }
                return launchChooser(params);
            }
        });

        Uri start = getIntent() != null ? getIntent().getData() : null;
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(isInternal(start) ? start.toString() : HOME);
    }

    private boolean launchChooser(WebChromeClient.FileChooserParams params) {
        try {
            if (params.isCaptureEnabled()) {
                // Video (evaluar técnica) o foto (platillo), según lo que pida la página en "accept".
                boolean video = wantsVideo(params);
                File dir = new File(getCacheDir(), "photos");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("sin carpeta");
                File f = File.createTempFile(video ? "video_" : "foto_", video ? ".mp4" : ".jpg", dir);
                captureFile = f;
                photoUri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
                Intent cam = new Intent(video ? MediaStore.ACTION_VIDEO_CAPTURE : MediaStore.ACTION_IMAGE_CAPTURE);
                if (video) { cam.putExtra(MediaStore.EXTRA_DURATION_LIMIT, 60); cam.putExtra(MediaStore.EXTRA_VIDEO_QUALITY, 1); }
                cam.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
                cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(cam, REQ_FILE);
            } else {
                photoUri = null;
                startActivityForResult(params.createIntent(), REQ_FILE);
            }
            return true;
        } catch (Exception e) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = null;
            photoUri = null;
            return false;
        }
    }

    private static boolean wantsVideo(WebChromeClient.FileChooserParams params) {
        String[] types = params.getAcceptTypes();
        if (types == null) return false;
        for (String t : types) if (t != null && t.toLowerCase().startsWith("video")) return true;
        return false;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE || fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK) {
            // Algunas apps de cámara ignoran EXTRA_OUTPUT en video y devuelven su propio archivo.
            if (photoUri != null && captureFile != null && captureFile.length() == 0 && data != null && data.getData() != null) result = new Uri[]{data.getData()};
            else if (photoUri != null) result = new Uri[]{photoUri};
            else if (data != null && data.getClipData() != null) { // varios videos de la galería
                int n = data.getClipData().getItemCount();
                result = new Uri[n];
                for (int i = 0; i < n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
            }
            else result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
        photoUri = null;
        captureFile = null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQ_CAMERA_FOR_PAGE && pendingPermission != null) {
            if (granted) pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingPermission.deny();
            pendingPermission = null;
        } else if (requestCode == REQ_CAMERA_FOR_PHOTO && pendingChooser != null) {
            WebChromeClient.FileChooserParams p = pendingChooser;
            pendingChooser = null;
            if (granted) launchChooser(p);
            else if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        }
    }

    private void openExternal(Uri u) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (ActivityNotFoundException ignored) { /* nada que abra ese enlace */ }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri u = intent != null ? intent.getData() : null;
        if (isInternal(u)) web.loadUrl(u.toString());
    }

    @Override
    public void onBackPressed() {
        // El botón de regresar cierra ventanas y vuelve de pantalla dentro de la app.
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onPause() { super.onPause(); if (web != null) web.onPause(); CookieManager.getInstance().flush(); }

    @Override
    protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
