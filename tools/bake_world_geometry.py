"""Stage separately indexed, disabled and inferred geometry. Never activate inferred maps."""
from convert_maps import Catalog, Export, Reader, terrain, bsp, outdoor_header
from pathlib import Path
import json,struct,sys

game,out=map(Path,sys.argv[1:])
out.mkdir(exist_ok=True,parents=True)
cat=Catalog(game,'TClientP.IDX')
report=[]
folder=game/'Data/MAP'

def validate(path):
    with path.open('rb') as stream:
        magic,version,length,size,chunk=struct.unpack('<4s4I',stream.read(20))
        if magic!=b'glTF' or version!=2 or length!=path.stat().st_size or chunk!=0x4e4f534a:
            raise ValueError('GLB header')
        doc=json.loads(stream.read(size))
        if not doc.get('meshes'): raise ValueError('empty geometry')
    return length

for p in sorted(folder.glob('EM*_*.tmu'))+sorted(folder.glob('BSP*.TMA')):
    try:
        mode='indexed'
        if p.suffix.lower()=='.tmu':
            key,unit=map(int,p.stem[2:].split('_'))
            if key in cat.entries:
                r=cat.read(key)
                if r.get('B')!=(0,):raise ValueError('expected terrain')
                width,depth,length,spacing,mask=outdoor_header(r)
                if unit>=len(mask):raise ValueError('outside bounds')
                if not mask[unit]:
                    mode='disabled'
                    mask=bytearray(mask)
                    mask[unit]=1
                header=width,depth,length,spacing,mask
            elif unit==0:
                mode='inferred'
                header=1,1,512,2,bytes([1])
            else:raise ValueError('no header')
        else:mode='bsp-first'
        dest=(out if mode=='indexed' else out/mode)/(p.stem+'.glb')
        if not dest.exists():
            e=Export()
            if mode=='bsp-first':
                r=Reader(p.read_bytes())
                if r.get('B')!=(1,):raise ValueError('expected BSP')
                bsp(r,p.stem,e)
            else:terrain(p,header,e)
            dest.parent.mkdir(exist_ok=True)
            e.save(dest)
        report.append([p.name,mode,validate(dest)])
    except Exception as err:
        report.append([p.name,'error',str(err)])
(out/'geometry-index.json').write_text(json.dumps(report,indent=1),encoding='utf8')
if any(row[1]=='error' for row in report):sys.exit(1)
