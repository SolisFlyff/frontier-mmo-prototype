"""Bake the native seated pose and TOB mount sockets for the two client rigs."""
import json, sys
from pathlib import Path
from convert_models import Catalog, RUNTIME_ACTIONS, object_parts, runtime_actions, read_clip, matrices, MIRROR, decompose, np
from convert_combat_actors import retarget

game = Path(sys.argv[1])
objects = Catalog(game, 'TClientO.IDX')
animations = Catalog(game, 'TClientA.IDX')
RUNTIME_ACTIONS.clear()
RUNTIME_ACTIONS['riding'] = 47  # TA_RIDING, NetCode.h
chart = object_parts(objects.read(1005220), action_map=True)[1]
key, = [k for k, role in runtime_actions(game, chart) if role == 'riding']
a,b,bind,tree,keys,rate,reverse = read_clip(animations,key)
pose = np.asarray(matrices(bind, tree, keys, a))
assert np.allclose(pose, matrices(bind,tree,keys,b),atol=.001)

def pack(ms):
    result = []
    for m in ms:
        p,q,s = decompose(MIRROR @ m.T @ MIRROR)
        result.append(np.r_[p,np.roll(q,-1),s].round(6).tolist())
    return result

sockets = {}
for name, obj in dict(horse=1087621,white=285965336,inferno=285965906,unicorn=285965852,flamingo=285965904).items():
    reader = objects.read(obj)
    reader.take(1)
    pivots = [reader.get('II') for _ in range(reader.count())]
    sockets[name] = next(index+1 for index,code in pivots if code==24188)
fairy = retarget(read_clip(animations,1087536))(pose[None],read_clip(animations,1000518)[2])[0]
fairy[:,3,:3] -= fairy[0,3,:3].copy()
result = dict(clip=key,sockets=sockets,human=pack(pose),fairy=pack(fairy))
Path('rider-pose.js').write_text('export default '+json.dumps(result,separators=(',',':'))+';\n',encoding='utf8')
print(key,sockets,pose[65,3,:3],fairy[66,3,:3])
