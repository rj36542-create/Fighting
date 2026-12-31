"""Normalize the 14 provided PNGs; tight object ROIs prevent background bars/shadows
from becoming foreground. Run: python scripts/prepare_weapon_assets.py RAW_DIR."""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Normalized loose subject boxes, determined from the supplied artwork.
ROIS = {
 'boomerang':(.015,.12,.992,.82), 'bow':(.23,0,.79,.999),
 'bow_arrow':(.29,.07,.75,.95), 'clone':(.045,.025,.965,.96),
 'dagger':(.27,.008,.76,.999), 'hammer':(.13,.20,.87,.84),
 'laser':(.23,.005,.79,.99),'magnet':(.135,.06,.88,.90),
 'poison':(.09,.025,.94,.95),'shield':(.19,.12,.80,.86),
 'sword':(.25,.015,.75,.985),'vampire':(.09,.02,.92,.99),
 'vampire_bat':(.035,.20,.965,.78),'wildcard':(.085,.085,.93,.93),
}
raw=Path(sys.argv[1]); target=Path('public/assets/weapons'); target.mkdir(parents=True,exist_ok=True)
for name,box in ROIS.items():
    im=Image.open(raw/(name+'.png')).convert('RGB')
    im.thumbnail((680,680),Image.Resampling.LANCZOS)
    rgb=np.array(im)
    h,w=rgb.shape[:2]
    x1,y1,x2,y2=(round(box[0]*w),round(box[1]*h),round(box[2]*w),round(box[3]*h))
    # Border model learned from outside ROI; color separation plus GrabCut retains ink.
    lab=cv2.cvtColor(rgb,cv2.COLOR_RGB2LAB).astype(np.float32)
    mask=np.full((h,w),cv2.GC_BGD,np.uint8)
    mask[y1:y2,x1:x2]=cv2.GC_PR_FGD
    # Fit a robust background color mixture from border bands minus black letterbox.
    outside=mask==cv2.GC_BGD
    sample=lab[outside][::max(1,int(outside.sum()/9000))]
    if name=='hammer': sample=sample[sample[:,0]>30]
    cv2.setRNGSeed(32)
    _,_,centers=cv2.kmeans(sample,6,None,(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,50,.1),3,cv2.KMEANS_PP_CENTERS)
    dist=np.sqrt(((lab[:,:,None,:]-centers[None,None,:,:])**2).sum(axis=3).min(axis=2))
    inside=~outside
    mask[inside & (dist<8)]=cv2.GC_PR_BGD
    mask[inside & (dist>45)]=cv2.GC_FGD
    # Outer boundary background except for the actual art touching a cropped image.
    mask[:,0]=mask[:,-1]=cv2.GC_BGD
    bg=np.zeros((1,65),np.float64);fg=bg.copy()
    cv2.grabCut(rgb,mask,None,bg,fg,5,cv2.GC_INIT_WITH_MASK)
    alpha=np.uint8((mask==cv2.GC_FGD)|(mask==cv2.GC_PR_FGD))*255
    # Keep large subject components, remove isolated texture speckles.
    n,labels,stats,_=cv2.connectedComponentsWithStats(alpha,8)
    keep=np.flatnonzero(stats[:,cv2.CC_STAT_AREA]>max(20,w*h*.00012));keep=keep[keep!=0]
    alpha=np.where(np.isin(labels,keep),255,0).astype(np.uint8)
    # Clone's orange backdrop shows through the transparent energy ring; remove
    # warm backdrop pixels without removing cyan energy or black/silver ink.
    rr,gg,bb=rgb.astype(np.int16).transpose(2,0,1)
    if name=='clone':
        warm=(rr-gg>15)&(gg-bb>8)&(rr-bb>40)
        alpha[warm]=0
    if name=='vampire_bat':
        warm=(rr-gg>10)&(gg-bb>3)&(rr-bb>20)&(gg>28)
        alpha[warm]=0
    if name=='shield':
        # Remove the artificial ground shadow beneath the supplied shield.
        yy=np.indices(alpha.shape)[0]
        alpha[(yy>h*.79)&(rgb.max(axis=2)<55)]=0
    # Preserve ink outlines; anti-alias at normalization.
    alpha=cv2.morphologyEx(alpha,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
    rgba=Image.fromarray(np.dstack((rgb,alpha)))
    bbox=rgba.getbbox()
    if not bbox: raise RuntimeError(name+' has no foreground')
    rgba=rgba.crop(bbox); rgba.thumbnail((216,216),Image.Resampling.LANCZOS)
    out=Image.new('RGBA',(256,256));out.alpha_composite(rgba,((256-rgba.width)//2,(256-rgba.height)//2))
    out.save(target/(name+'.png'),optimize=True)
# Sheet is an inspectable visual QA artifact, including summoned sprites.
sheet=Image.new('RGB',(1024,1120),'#151c28'); d=ImageDraw.Draw(sheet)
for i,name in enumerate(ROIS):
    x=(i%4)*256; y=(i//4)*280
    sprite=Image.open(target/(name+'.png'))
    sheet.paste(sprite,(x,y),sprite)
    d.text((x+12,y+256),name.upper(),fill='#ffffff')
Path('exports').mkdir(exist_ok=True)
sheet.save('exports/asset_sheet_preview.png')
