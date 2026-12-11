"""Bake browser combat clips and retarget Character TAC to the fairy's NPC rig."""
import argparse
from pathlib import Path

import numpy as np

import convert_models as native
from convert_models import Catalog, GAME, export_model, object_parts, read_clip, runtime_actions

# Target (fairy) and donor joint numbers include the glTF skin origin at index 0.
# The parent chain here is the anatomical chain for preserving limb length.
LANDMARKS = {
    1:(1,0), 65:(64,1), 66:(65,65), 67:(66,66), 29:(29,67), 3:(3,29), 4:(4,3),
    28:(28,67), 23:(23,28), 24:(24,23), 126:(126,24), 127:(127,126),
    64:(63,67), 59:(58,64), 60:(59,59), 124:(124,60), 123:(125,124),
    25:(25,1), 5:(5,25), 22:(22,5), 26:(26,22), 27:(27,26),
    57:(56,1), 41:(40,57), 58:(57,41), 62:(61,58), 63:(62,62),
}
# A distinct combat gesture from the shared Character.TAC data.
SKILL = 1000504


def retarget(target_clip):
    target_bind, target_tree = target_clip[2:4]
    target_centers = target_bind[:,3,:3]
    parents = {node+1: parent for parent, _, node in target_tree}

    def anchor(joint):
        visited = set()
        while joint and joint not in visited:
            if joint in LANDMARKS:
                return joint
            visited.add(joint)
            joint = parents.get(joint,0)
        return 1

    anchors = [anchor(i+1) for i in range(len(target_bind))]

    def bake(poses, donor_bind):
        relative = np.linalg.inv(donor_bind)[None,...] @ poses
        result = np.empty_like(poses)
        animated = {}
        for joint,(donor,parent) in LANDMARKS.items():
            base = target_centers[joint-1]
            rotation = relative[:,donor-1,:3,:3]
            if parent:
                parent_pos,parent_rotation = animated[parent]
                center = parent_pos + (base-target_centers[parent-1]) @ parent_rotation
            else:
                source = poses[:,donor-1,3,:3]-donor_bind[donor-1,3,:3]
                source[:,[0,2]]=0
                center=base+source
            animated[joint]=(center,rotation)
        for i,root in enumerate(anchors):
            center,rotation=animated[root]
            result[:,i]=target_bind[i]
            result[:,i,:3,:3]=target_bind[i,:3,:3] @ rotation
            result[:,i,3,:3]=center+(target_centers[i]-target_centers[root-1]) @ rotation
        return result

    return bake


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game",type=Path,default=GAME)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    meshes=Catalog(args.game,"TClientM.IDX")
    textures=Catalog(args.game,"0_TClientS.IDX")
    animations=Catalog(args.game,"TClientA.IDX")
    objects=Catalog(args.game,"TClientO.IDX")
    hero=runtime_actions(args.game,object_parts(objects.read(1087358),action_map=True)[1])
    fairy_idle=read_clip(animations,1087536)
    args.out.mkdir(parents=True,exist_ok=True)
    for character in (1087358,1087409,1087342):
        parts,chart=object_parts(objects.read(character),action_map=True)
        roles=dict((role,key) for key,role in runtime_actions(args.game,chart))
        actions=[(roles.get(role,key),role) for key,role in hero]+[(SKILL,"skill")]
        export_model(meshes,textures,animations,parts,actions,f"Character_{character}",args.out,
                     retarget=retarget(fairy_idle) if character==1087342 else None,
                     native_clips={1087536})

if __name__=="__main__":
    main()
