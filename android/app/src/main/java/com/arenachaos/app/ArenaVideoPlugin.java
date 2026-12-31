package com.arenachaos.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.util.Base64;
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

    private NativeVideoEncoder encoder;
    private File cacheFile(String path) throws IOException {
        File root=new File(getContext().getCacheDir(),"arena-videos").getCanonicalFile();
        if(!root.exists()&&!root.mkdirs())throw new IOException("Could not create video cache directory");
        File file=new File(getContext().getCacheDir(),path).getCanonicalFile();
        if(!root.equals(file.getParentFile()))throw new IOException("Invalid video cache path");
        return file;
    }
    private void validate(File file, double expectedSeconds) throws Exception {
        if(!file.isFile()||file.length()<1024)throw new IOException("Recorded cache file missing or empty");
        MediaExtractor ex=new MediaExtractor();
        try{
            ex.setDataSource(file.getAbsolutePath());boolean video=false,audio=false;
            for(int i=0;i<ex.getTrackCount();i++){
                String mime=ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
                if(mime!=null&&mime.startsWith("video/")){
                    ex.selectTrack(i);ex.seekTo(0,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);long first=ex.getSampleTime(),last=first;int frames=0;
                    while(ex.getSampleTime()>=0){last=ex.getSampleTime();frames++;if(!ex.advance())break;}
                    ex.unselectTrack(i);
                    if(frames<2)throw new IOException("Recorded video contains only "+frames+" frame(s)");
                    if(expectedSeconds>0&&(frames<Math.max(2,expectedSeconds*15)||last-first<(expectedSeconds-.7)*900000L||last-first>expectedSeconds*1250000L))
                        throw new IOException("Encoder produced incomplete video: "+frames+" frames for "+expectedSeconds+" seconds");
                    video=true;
                }
                if(mime!=null&&mime.startsWith("audio/")){ex.selectTrack(i);ex.seekTo(0,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);audio=ex.getSampleTime()>=0;ex.unselectTrack(i);}
            }
            if(!video||!audio)throw new IOException("Recorded media has no playable video or audio track");
        }finally{ex.release();}
    }
    @PluginMethod public void validateVideo(PluginCall call){
        worker.execute(()->{try{File file=cacheFile(call.getString("path",""));validate(file,call.getDouble("expectedSeconds",0.0));JSObject result=new JSObject();result.put("bytes",file.length());call.resolve(result);}catch(Exception e){call.reject("Video validation failed: "+e.getMessage(),e);}});
    }
    @PluginMethod public void beginEncoding(PluginCall call){
        worker.execute(()->{try{
            if(encoder!=null)encoder.abort();
            File file=cacheFile(call.getString("path",""));
            if(!file.getName().endsWith(".mp4"))throw new IOException("Native encoder requires MP4");
            encoder=new NativeVideoEncoder(file,call.getInt("width",0),call.getInt("height",0),call.getInt("fps",0));call.resolve();
        }catch(Exception e){encoder=null;call.reject("Native AVC startup failed: "+e.getMessage(),e);}});
    }
    @PluginMethod public void appendFrame(PluginCall call){
        worker.execute(()->{try{if(encoder==null)throw new IOException("No native recording session");encoder.frame(Base64.decode(call.getString("jpeg",""),Base64.DEFAULT),call.getInt("frame",-1));call.resolve();}catch(Exception e){call.reject("Native AVC frame failed: "+e.getMessage(),e);}});
    }
    @PluginMethod public void finishEncoding(PluginCall call){
        worker.execute(()->{try{if(encoder==null)throw new IOException("No native recording session");encoder.finish(cacheFile(call.getString("audioPath","")));encoder=null;call.resolve();}catch(Exception e){call.reject("Native MP4 mux failed: "+e.getMessage(),e);}});
    }
    @PluginMethod public void abortEncoding(PluginCall call){
        worker.execute(()->{if(encoder!=null){encoder.abort();encoder=null;}call.resolve();});
    }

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
                validate(source,0);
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
                try(android.content.res.AssetFileDescriptor fd=resolver.openAssetFileDescriptor(uri,"r")){
                    if(fd==null||(fd.getLength()>=0&&fd.getLength()!=source.length()))throw new IOException("Gallery copy did not match the cached video");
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
