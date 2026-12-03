import glob,os,sys,time
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
root=sys.argv[1]
logp=sys.argv[2]
files=[f for f in sorted(glob.glob(os.path.join(root,'*.png'))) if os.path.getsize(f)>1.5*1048576]
log=open(logp,'a')
tot0=tot1=0
for f in files:
    out=f[:-4]+'.webp'
    if os.path.exists(out) and os.path.getsize(out)>0: continue
    t=time.time()
    try:
        im=Image.open(f);im.load()
        w,h=im.size;cap=2880
        if max(w,h)>cap:
            s=cap/max(w,h);im=im.resize((round(w*s),round(h*s)),Image.LANCZOS)
        if im.mode not in('RGB','RGBA'):im=im.convert('RGBA' if ('A' in im.mode or im.mode=='P') else 'RGB')
        im.save(out,'WEBP',quality=90,method=4)
        a=os.path.getsize(f);b=os.path.getsize(out);tot0+=a;tot1+=b
        log.write('%s %dx%d -> %dx%d %.1fMB -> %.2fMB %.1fs\n'%(os.path.basename(f),w,h,im.size[0],im.size[1],a/1048576,b/1048576,time.time()-t))
    except Exception as e:
        log.write('FAIL %s %s\n'%(f,e))
    log.flush()
log.write('DONE %d files %.0fMB -> %.0fMB\n'%(len(files),tot0/1048576,tot1/1048576));log.close()
