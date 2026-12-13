"""Bake TOB/TMH/TTX companions and their own TAC clips. No source data is modified."""
import hashlib,sys
from pathlib import Path
from convert_models import Catalog,object_parts,runtime_actions,export_model

game,cache,dest=map(Path,sys.argv[1:])
mesh,texture,anim,obj=[Catalog(game,n+'.IDX') for n in ('TClientM','0_TClientS','TClientA','TClientO')]
locate=mesh.locate
if cache.is_file():
    if hashlib.sha256(cache.read_bytes()).hexdigest()!='9e0de4a987bdfb6fa3590fd5a9ecbc64c9f337a854b81aa3641a25f262f2fe13':
        raise ValueError('Character.TMH does not match supplied LFS pointer')
    mesh.locate=lambda root,name: cache if name.lower().endswith('character.tmh') else locate(root,name)
dest.mkdir(parents=True,exist_ok=True)
for name,key in [('horse',1087621),('fox',285965832),('unicorn',285965852),('white',285965336),('inferno',285965906),('flamingo',285965904)]:
    print(name,key,flush=True)
    parts,actions=object_parts(obj.read(key),action_map=True)
    clips=[x for x in runtime_actions(game,actions) if x[1] in ('idle','walk','run')]
    assert len(clips)==3
    export_model(mesh,texture,anim,parts,clips,name,dest)

# Ice Wings, TSFX 1015 -> 285971141 -> glow and body in CharSFX.TOB
for name,key in [('ice',285965558),('aura',285965560)]:
    parts,actions=object_parts(obj.read(key),action_map=True)
    export_model(mesh,texture,anim,parts,[(actions[20657,20662],'idle')],name,dest)
