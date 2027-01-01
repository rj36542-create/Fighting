"""Pack the original CC0 Kenney Particle Pack art into 192px flipbooks.
Run against the pinned, downloaded upstream ZIP; no synthesized shapes."""
from pathlib import Path
from PIL import Image
import zipfile,io,json,math,hashlib,sys
src=Path(sys.argv[1]);out=Path('public/assets/vfx');out.mkdir(parents=True,exist_ok=True)
z=zipfile.ZipFile(src)
base='kenney-particle-pack-master/addons/kenney_particle_pack/'
license_text=z.read(base+'LICENSE.txt').decode()
assert 'Creative Commons Zero, CC0' in license_text
(out/'LICENSE.txt').write_text(license_text)
source='https://github.com/Calinou/kenney-particle-pack/archive/ab7086639ee73be31abd87feb21bf1402d4e8144.zip'
def stamp(frame,name,scale,opacity=1,angle=0):
    asset=Image.open(io.BytesIO(z.read(base+name+'.png'))).convert('RGBA')
    # Preserve the original shape and alpha. Fit a transformed instance into a cell.
    size=max(1,round(192*scale)); asset=asset.resize((size,size),Image.Resampling.LANCZOS)
    if angle:asset=asset.rotate(angle,Image.Resampling.BICUBIC,expand=False)
    if opacity<1:asset.putalpha(asset.getchannel('A').point(lambda x:round(x*opacity)))
    frame.alpha_composite(asset,((192-size)//2,(192-size)//2))
specs={'slash':(16,36,['slash_03','slash_04']),
       'clash':(8,32,['star_06','star_08','spark_02','dirt_01']),
       'shockwave':(12,30,['circle_03','smoke_09','dirt_02']),
       'explosion':(16,32,['fire_01','fire_02','smoke_07','dirt_03','star_06']),
       'smoke':(12,24,['smoke_07','smoke_08','smoke_10','dirt_02'])}
manifest=[]
for id,(count,fps,assets) in specs.items():
    cols=4;rows=math.ceil(count/cols);sheet=Image.new('RGBA',(192*cols,192*rows))
    for i in range(count):
        t=i/(count-1);frame=Image.new('RGBA',(192,192));fade=(1-t)**.7
        if id=='slash':
            stamp(frame,'slash_03',.88,fade,-65+130*t)
            stamp(frame,'slash_04',.88,fade*.23,-155+130*t)
        elif id=='clash':
            stamp(frame,'spark_02',.55+.38*t,fade*.85,35+70*t)
            stamp(frame,'star_06',.24+.55*t,fade,45*t)
            stamp(frame,'star_08',.46+.48*t,fade*.65,-30*t)
            stamp(frame,'dirt_01',.3+.63*t,fade*.65)
        elif id=='shockwave':
            stamp(frame,'smoke_09',.25+.72*t,fade*.9)
            stamp(frame,'circle_03',.24+.73*t,fade)
            stamp(frame,'dirt_02',.2+.76*t,fade*.65)
        elif id=='explosion':
            stamp(frame,'fire_01' if i<count//2 else 'fire_02',.28+.65*t,fade)
            stamp(frame,'smoke_07',.3+.69*t,fade*.83)
            stamp(frame,'dirt_03',.23+.74*t,fade*.66,60*t)
            stamp(frame,'star_06',.44+.4*t,fade**3)
        else:
            stamp(frame,'smoke_07' if i<4 else 'smoke_08' if i<8 else 'smoke_10',.34+.62*t,fade*.8)
            stamp(frame,'dirt_02',.22+.65*t,fade*.46)
        sheet.alpha_composite(frame,((i%cols)*192,(i//cols)*192))
    file=out/f'vfx_{id}.png';sheet.save(file,optimize=True)
    manifest.append(dict(id=id,src=file.name,frameW=192,frameH=192,frames=count,fps=fps,columns=cols,width=sheet.width,height=sheet.height,bytes=file.stat().st_size,license='CC0-1.0',source=source,sourceSprites=[base+x+'.png' for x in assets],sha256=hashlib.sha256(file.read_bytes()).hexdigest(),packing='Original CC0 PNGs, transformed and packed into flipbook; not an upstream-authored animation.'))
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
for m in manifest: print(m['id'],m['width'],m['height'],m['frames'],m['bytes'])
