import glob,os,time
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
HI={'OP_02_tv.png','OP_13_pig.png','OP_05b_rowhouse.png'}
files=[]
for d in ('opening','seoyeon','russo','emma','common'):
    files+=sorted(glob.glob(f'media/{d}/*.png'))
log=open('media_webp.log','w')
done=skip=0
for f in files:
    if os.path.getsize(f)<=1.5*1048576: skip+=1; continue
    out=f[:-4]+'.webp'
    try:
        im=Image.open(f);im.load();w,h=im.size;cap=2880
        if max(w,h)>cap:
            s=cap/max(w,h);im=im.resize((round(w*s),round(h*s)),Image.LANCZOS)
        if im.mode not in('RGB','RGBA'):im=im.convert('RGBA' if ('A' in im.mode or im.mode=='P') else 'RGB')
        im.save(out,'WEBP',quality=98 if os.path.basename(f) in HI else 90,method=4)
        done+=1;log.write('%s %dx%d %.1f->%.2fMB\n'%(f,w,h,os.path.getsize(f)/1048576,os.path.getsize(out)/1048576))
    except Exception as e: log.write('FAIL %s %s\n'%(f,e))
    log.flush()
log.write('DONE %d converted, %d small skipped\n'%(done,skip));log.close()
