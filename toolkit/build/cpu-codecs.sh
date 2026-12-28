#!/usr/bin/env bash
# Working directory contains the verified upstream source trees and MSYS GNU Make.
set -euo pipefail
export LC_ALL=C
export PATH="$(pwd)/usr/bin:/c/mingw64/bin:/usr/bin:$PATH"
export TMPDIR="../work"
mkdir -p work
case "$1" in
  x264)
    cd x264-31e19f92f00c7003fa115047ce50978bc98c3a0d
    ./configure --host=x86_64-w64-mingw32 --enable-static --disable-cli --disable-opencl --disable-avs --disable-lavf --disable-ffms --disable-gpac --disable-lsmash --bit-depth=8 --chroma-format=420 --prefix=../local
    make -j6
    make install-lib-static
  ;;
  zlib)
    cd zlib-1.4
    make -j6 -f win32/Makefile.gcc libz.a
    mkdir -p ../local/lib ../local/include
    cp libz.a ../local/lib/
    cp zlib.h zconf.h ../local/include/
  ;;
  ffmpeg)
    cd FFmpeg-n9.1
    export PKG_CONFIG_PATH='../local/lib/pkgconfig'
    ./configure --target-os=mingw32 --arch=x86_64 --cc=gcc --pkg-config=pkgconf --pkg-config-flags=--static \
     --prefix=../local --extra-cflags=-I../local/include --extra-ldflags=-L../local/lib \
     --enable-static --disable-shared --disable-autodetect --disable-network --disable-doc --disable-debug \
     --disable-everything --disable-hwaccels --disable-devices --disable-ffplay --disable-mediafoundation --disable-cuda-llvm \
     --disable-nvenc --disable-nvdec --disable-ffnvcodec --disable-amf --disable-vulkan --disable-dxva2 --disable-d3d11va --disable-d3d12va \
     --enable-gpl --enable-libx264 --enable-zlib --enable-protocol=file,pipe \
     --enable-encoder=libx264,aac,png,pcm_s16le,rawvideo,mjpeg --enable-decoder=pcm_s16le,pcm_f32le,aac,h264,png,mjpeg,rawvideo \
     --enable-parser=h264,png,aac,mjpeg --enable-demuxer=mov,image2,image2pipe,wav,rawvideo,pcm_s16le,pcm_f32le,aac,concat \
     --enable-muxer=mp4,mov,image2,image2pipe,wav,rawvideo,pcm_s16le,null,framemd5,hash \
     --enable-filter=scale,format,trim,atrim,split,asplit,amix,volume,fps,select,setpts,asetpts,crop,showinfo,aresample,anull,aformat,concat,pad,tile,transpose,colorspace,buffer,buffersink,abuffer,abuffersink
    make -j6 ffmpeg.exe ffprobe.exe
    ./ffmpeg.exe -hide_banner -buildconf
    ./ffprobe.exe -version
  ;;
  *) exit 2;;
esac
