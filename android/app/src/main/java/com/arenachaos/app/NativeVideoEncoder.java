package com.arenachaos.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;

/** Serial, bounded native H.264/AAC fallback for WebViews without a working
 * MediaRecorder. Each app frame is accepted only after it has been encoded. */
final class NativeVideoEncoder {
    private final File output, video, audio;
    private final int width, height, fps;
    private final int[] pixels;
    private TrackWriter writer;
    private int nextFrame = 0;

    NativeVideoEncoder(File output, int width, int height, int fps) throws Exception {
        if (width != 540 || height != 960 || fps != 30) throw new IOException("Unsupported native recording dimensions");
        this.output=output; this.width=width; this.height=height; this.fps=fps;
        video=new File(output.getPath()+".video.mp4"); audio=new File(output.getPath()+".audio.m4a");
        pixels=new int[width*height];
        MediaFormat format=MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,width,height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
        format.setInteger(MediaFormat.KEY_BIT_RATE,3_200_000);
        format.setInteger(MediaFormat.KEY_FRAME_RATE,fps);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,2);
        writer=new TrackWriter(MediaFormat.MIMETYPE_VIDEO_AVC,format,video);
    }

    void frame(byte[] jpeg,int frame) throws Exception {
        if(frame!=nextFrame)throw new IOException("Missing native frame: expected "+nextFrame+", got "+frame);
        Bitmap bitmap=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
        if(bitmap==null)throw new IOException("Could not decode native video frame");
        try{
            if(bitmap.getWidth()!=width||bitmap.getHeight()!=height)throw new IOException("Wrong frame dimensions");
            bitmap.getPixels(pixels,0,width,0,0,width,height);
        }finally{bitmap.recycle();}
        int input=writer.input();
        Image image=writer.codec.getInputImage(input);
        if(image==null)throw new IOException("Android AVC encoder did not expose writable YUV planes");
        Image.Plane[] planes=image.getPlanes();
        if(planes.length<3)throw new IOException("Android AVC encoder returned invalid YUV planes");
        ByteBuffer y=planes[0].getBuffer(),u=planes[1].getBuffer(),v=planes[2].getBuffer();
        int ys=planes[0].getRowStride(),yp=planes[0].getPixelStride();
        int us=planes[1].getRowStride(),up=planes[1].getPixelStride(),vs=planes[2].getRowStride(),vp=planes[2].getPixelStride();
        for(int row=0;row<height;row++)for(int col=0;col<width;col++){
            int rgb=pixels[row*width+col],r=(rgb>>16)&255,g=(rgb>>8)&255,b=rgb&255;
            y.put(row*ys+col*yp,clamp(((66*r+129*g+25*b+128)>>8)+16));
            if((row&1)==0&&(col&1)==0){
                // Chroma averaged across a 2x2 block rather than taking one
                // pixel, keeping thin white frontline edges clean.
                int p1=pixels[row*width+col+1],p2=pixels[(row+1)*width+col],p3=pixels[(row+1)*width+col+1];
                r=(r+((p1>>16)&255)+((p2>>16)&255)+((p3>>16)&255))/4;
                g=(g+((p1>>8)&255)+((p2>>8)&255)+((p3>>8)&255))/4;
                b=(b+(p1&255)+(p2&255)+(p3&255))/4;
                u.put((row/2)*us+(col/2)*up,clamp(((-38*r-74*g+112*b+128)>>8)+128));
                v.put((row/2)*vs+(col/2)*vp,clamp(((112*r-94*g-18*b+128)>>8)+128));
            }
        }
        writer.codec.queueInputBuffer(input,0,width*height*3/2,frame*1_000_000L/fps,0);
        nextFrame++;writer.drain(false);
    }
    private static byte clamp(int n){return (byte)Math.max(0,Math.min(255,n));}

    void finish(File wav) throws Exception {
        if(nextFrame==0)throw new IOException("No native video frames");
        writer.end(nextFrame*1_000_000L/fps);writer.close();writer=null;
        MediaFormat af=MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC,48000,2);
        af.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        af.setInteger(MediaFormat.KEY_BIT_RATE,128000);
        af.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE,16384);
        try(TrackWriter aw=new TrackWriter(MediaFormat.MIMETYPE_AUDIO_AAC,af,audio);
            FileInputStream in=new FileInputStream(wav)){
            byte[] header=new byte[44];int received=0;
            while(received<header.length){int read=in.read(header,received,header.length-received);if(read<0)throw new IOException("WAV header missing");received+=read;}
            if(header[0]!='R'||header[1]!='I'||header[2]!='F'||header[3]!='F')throw new IOException("Invalid WAV audio");
            long samples=0;byte[] bytes=new byte[16384];
            for(;;){
                int input=aw.input();
                ByteBuffer buffer=aw.codec.getInputBuffer(input);if(buffer==null)throw new IOException("AAC input unavailable");
                buffer.clear();int limit=Math.min(bytes.length,buffer.remaining())&~3;
                int n=0;while(n<limit){int read=in.read(bytes,n,limit-n);if(read<0)break;n+=read;}
                if(n==0){aw.codec.queueInputBuffer(input,0,0,samples*1_000_000L/48000,MediaCodec.BUFFER_FLAG_END_OF_STREAM);aw.drain(true);break;}
                buffer.put(bytes,0,n);aw.codec.queueInputBuffer(input,0,n,samples*1_000_000L/48000,0);samples+=n/4;aw.drain(false);
            }
        }
        mux(video,audio,output);
        video.delete();audio.delete();
    }

    void abort(){if(writer!=null){try{writer.close();}catch(Exception ignored){}writer=null;}video.delete();audio.delete();output.delete();}

    private static void mux(File video,File audio,File output)throws Exception{
        MediaExtractor ve=new MediaExtractor(),ae=new MediaExtractor();
        MediaMuxer mux=null;boolean started=false;
        try{
            ve.setDataSource(video.getAbsolutePath());ae.setDataSource(audio.getAbsolutePath());
            ve.selectTrack(0);ae.selectTrack(0);
            mux=new MediaMuxer(output.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int vt=mux.addTrack(ve.getTrackFormat(0)),at=mux.addTrack(ae.getTrackFormat(0));mux.start();started=true;
            ByteBuffer data=ByteBuffer.allocateDirect(2*1024*1024);MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            while(ve.getSampleTime()>=0||ae.getSampleTime()>=0){
                boolean useVideo=ae.getSampleTime()<0||(ve.getSampleTime()>=0&&ve.getSampleTime()<=ae.getSampleTime());
                MediaExtractor ex=useVideo?ve:ae;data.clear();int n=ex.readSampleData(data,0);
                if(n<0)break;
                info.set(0,n,ex.getSampleTime(),ex.getSampleFlags()&MediaCodec.BUFFER_FLAG_KEY_FRAME);
                mux.writeSampleData(useVideo?vt:at,data,info);ex.advance();
            }
        }finally{
            ve.release();ae.release();
            if(mux!=null){try{if(started)mux.stop();}finally{mux.release();}}
        }
    }

    private static final class TrackWriter implements AutoCloseable {
        final MediaCodec codec;
        final MediaMuxer mux;
        final MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        int track=-1;boolean started=false,closed=false;
        TrackWriter(String mime,MediaFormat format,File file)throws Exception{
            codec=MediaCodec.createEncoderByType(mime);
            MediaMuxer created=null;
            try{
                codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
                codec.start();
                created=new MediaMuxer(file.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            }catch(Exception e){codec.release();if(created!=null)created.release();throw e;}
            mux=created;
        }
        int input()throws Exception{
            long deadline=System.nanoTime()+5_000_000_000L;
            do{drain(false);int i=codec.dequeueInputBuffer(10000);if(i>=0)return i;}while(System.nanoTime()<deadline);
            throw new IOException("Native video encoder input timed out");
        }
        void end(long pts)throws Exception{codec.queueInputBuffer(input(),0,0,pts,MediaCodec.BUFFER_FLAG_END_OF_STREAM);drain(true);}
        void drain(boolean eos)throws Exception{
            long deadline=System.nanoTime()+10_000_000_000L;
            for(;;){
                int i=codec.dequeueOutputBuffer(info,eos?10000:0);
                if(i==MediaCodec.INFO_TRY_AGAIN_LATER){if(!eos)return;if(System.nanoTime()>deadline)throw new IOException("Native encoder finalization timed out");continue;}
                if(i==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){if(started)throw new IOException("Encoder format changed twice");track=mux.addTrack(codec.getOutputFormat());mux.start();started=true;continue;}
                if(i<0)continue;
                boolean last=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                ByteBuffer buffer=codec.getOutputBuffer(i);
                if(buffer!=null&&info.size>0&&(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                    if(!started)throw new IOException("Encoder produced data before format");
                    buffer.position(info.offset);buffer.limit(info.offset+info.size);mux.writeSampleData(track,buffer,info);
                }
                codec.releaseOutputBuffer(i,false);if(last)return;
            }
        }
        @Override public void close()throws Exception{
            if(closed)return;closed=true;
            try{codec.stop();}finally{codec.release();try{if(started)mux.stop();}finally{mux.release();}}
        }
    }
}
