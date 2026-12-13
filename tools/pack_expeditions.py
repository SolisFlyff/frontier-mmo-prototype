"""Pack verified single-unit dungeons from a private chart export."""
from pathlib import Path
import sys,json,base64,struct
import numpy as np

game,charts=map(Path,sys.argv[1:])
def rows(name):return json.loads((charts/(name+'.json')).read_text(encoding='utf-8-sig'))
keys={i:k for i,_,k in struct.iter_unpack('<HHI38x',(game/'Tcd/TMAP.tcd').read_bytes()[2:])}
verified={n.lower() for n,t,_ in rows('geometry/geometry-index') if t=='indexed'}
mon={a['wID']:a for a in rows('MONSTER')}
links={a['wSpawnID']:a['wMonID'] for a in rows('MAPMON') if a['bProb']}
spawns=rows('MONSPAWN')
result=[]
for zone in rows('instances'):
    mid=zone['wMapID']
    name=f'EM{keys.get(mid)}_0.tmu'
    if name.lower() not in verified:continue
    h=np.fromfile(game/'Data/MAP'/name,dtype='<f4',offset=4,count=513**2).reshape(513,513)[::4,::4]
    if not np.isfinite(h).all():continue
    mobs=[]
    for s in spawns:
        if s['wMapID']!=mid or s['bEvent']:continue
        m=mon.get(links.get(s['wID']))
        if not m or not m['bCanAttack']:continue
        x,z=round(s['fPosX'],2),round(s['fPosZ'],2)
        if 0<x<1024 and 0<z<1024:mobs.append([s['wID'],x,-z,m['szName2'] or m['szName'],m['bLevel'],m['wExp']])
    x,z=zone['fPosX'],zone['fPosZ']
    if not mobs or not (0<x<1024 and 0<z<1024):continue
    mobs.sort(key=lambda m:(m[1]-x)**2+(m[2]+z)**2)
    print(mid,len(mobs),round(x),round(z),mobs[0][:3],h.min(),h.max())
    result.append(dict(mid=mid,x=x,z=-z,mobs=mobs[:160],height=base64.b64encode(np.round(h*8).clip(-32768,32767).astype('<i2')).decode()))
assert result
for u in range(72):
    name=f'EM2000001_{u}.tmu'
    if u==3 or name.lower() not in verified:continue
    h=np.fromfile(game/'Data/MAP'/name,dtype='<f4',offset=4,count=513**2).reshape(513,513)[::4,::4]
    assert np.isfinite(h).all()
    mobs=[]
    for s in spawns:
        if s['wMapID'] or s['bEvent']:continue
        m=mon.get(links.get(s['wID']))
        if not m or not m['bCanAttack']:continue
        x,z=round(s['fPosX']-1024*(u%9),2),round(s['fPosZ']-1024*(u//9),2)
        if 0<x<1024 and 0<z<1024:mobs.append([s['wID'],x,-z,m['szName2'] or m['szName'],m['bLevel'],m['wExp']])
    result.append(dict(unit=u,x=512,z=-512,mobs=mobs[::max(1,(len(mobs)+199)//200)],height=base64.b64encode(np.round(h*8).clip(-32768,32767).astype('<i2')).decode()))
Path('public/expeditions-v2.json').write_text(json.dumps(result,separators=(',',':')),encoding='utf8')
