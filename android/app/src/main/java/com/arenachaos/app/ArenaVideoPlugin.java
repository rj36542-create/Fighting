package com.arenachaos.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

@CapacitorPlugin(name = "ArenaVideo")
public class ArenaVideoPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void saveToGallery(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Save to Gallery requires Android 10 or later. Use Share Video instead.");
            return;
        }
        final String path = call.getString("path", "");
        final String mime = call.getString("mimeType", "");
        worker.execute(() -> {
            Uri uri = null;
            ContentResolver resolver = getContext().getContentResolver();
            try {
                File root = new File(getContext().getCacheDir(), "arena-videos").getCanonicalFile();
                File source = new File(getContext().getCacheDir(), path).getCanonicalFile();
                if (!source.getParentFile().equals(root) || !source.isFile() || source.length() == 0)
                    throw new IOException("Recorded cache file is missing or invalid");
                if (!(mime.equals("video/mp4") && source.getName().endsWith(".mp4")) &&
                    !(mime.equals("video/webm") && source.getName().endsWith(".webm")))
                    throw new IOException("Unsupported video format");
                ContentValues values = new ContentValues();
                values.put(MediaStore.Video.Media.DISPLAY_NAME, source.getName());
                values.put(MediaStore.Video.Media.MIME_TYPE, mime);
                values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/ArenaChaos");
                values.put(MediaStore.Video.Media.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("MediaStore could not create the Gallery entry");
                try (FileInputStream in = new FileInputStream(source);
                     OutputStream out = resolver.openOutputStream(uri, "w")) {
                    if (out == null) throw new IOException("MediaStore could not open the video");
                    byte[] buffer = new byte[65536];
                    int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                    out.flush();
                }
                ContentValues complete = new ContentValues();
                complete.put(MediaStore.Video.Media.IS_PENDING, 0);
                if (resolver.update(uri, complete, null, null) == 0)
                    throw new IOException("MediaStore could not publish the video");
                JSObject result = new JSObject();
                result.put("uri", uri.toString());
                result.put("path", "Movies/ArenaChaos/" + source.getName());
                call.resolve(result);
            } catch (Exception e) {
                if (uri != null) {
                    try { resolver.delete(uri, null, null); } catch (Exception ignored) {}
                }
                call.reject("Gallery save failed: " + e.getMessage(), e);
            }
        });
    }
}
