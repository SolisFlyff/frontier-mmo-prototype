"""Pack textured TMU prop models as GPU-instanced GLB scenes."""
import argparse
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pygltflib as gl
from trimesh import transformations as tf

from convert_models import MIRROR, export_model, object_parts
from convert_terrain_hq import unit_data
from tachyon_glb import Catalog, Export, GAME

FIELDS = {"POSITION", "NORMAL", "TANGENT", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"}


def attach(output, original, transforms, name):
    data = original.binary_blob()
    start = len(output.glb.accessors)
    view_start = len(output.glb.bufferViews)
    image_start = len(output.glb.images)
    texture_start = len(output.glb.textures)
    material_start = len(output.glb.materials)
    for view in original.bufferViews:
        offset = view.byteOffset or 0
        output.view(data[offset:offset + view.byteLength], view.target)
    for accessor in original.accessors:
        accessor.bufferView += view_start
        output.glb.accessors.append(accessor)
    for image in original.images:
        image.bufferView += view_start
        output.glb.images.append(image)
    for texture in original.textures:
        texture.source += image_start
        output.glb.textures.append(texture)
    for material in original.materials:
        if material.pbrMetallicRoughness.baseColorTexture:
            material.pbrMetallicRoughness.baseColorTexture.index += texture_start
        if "tachyonStage1Texture" in material.extras:
            material.extras["tachyonStage1Texture"] += texture_start
        output.glb.materials.append(material)
    scale = np.asarray([v[:3] for v in transforms])
    translation = np.asarray([v[3:6] for v in transforms]) * [1, 1, -1]
    rotations = [MIRROR @ tf.euler_matrix(*v[6:], axes="sxyz") @ MIRROR for v in transforms]
    rotation = np.roll(np.asarray([tf.quaternion_from_matrix(r, isprecise=True) for r in rotations]), -1, axis=1)
    instance_attrs = {
        "TRANSLATION": output.accessor(translation, "VEC3", target=34962),
        "ROTATION": output.accessor(rotation, "VEC4", target=34962),
        "SCALE": output.accessor(scale, "VEC3", target=34962),
    }
    for mesh in original.meshes:
        visible = []
        for primitive in mesh.primitives:
            if primitive.material is None:
                continue
            pbr = original.materials[primitive.material].pbrMetallicRoughness
            if pbr.baseColorTexture is None:
                continue
            primitive.material += material_start
            primitive.indices += start
            primitive.attributes = gl.Attributes(**{
                key: value + start for key, value in vars(primitive.attributes).items()
                if key in FIELDS and value is not None
            })
            visible.append(primitive)
        if visible:
            index = len(output.glb.meshes)
            output.glb.meshes.append(gl.Mesh(name=mesh.name, primitives=visible))
            output.node(gl.Node(name=name, mesh=index, extensions={
                "EXT_mesh_gpu_instancing": {"attributes": instance_attrs}
            }))


def props(game, out, village, unit=3, bounds=(3472, 3856, 364, 748)):
    left, right, bottom, top = bounds
    _, _, _, _, _, records = unit_data(game / f"Data/MAP/EM2000001_{unit}.tmu")
    groups = defaultdict(list)
    for _, key, values, clothes in records:
        within = left <= values[3] <= right and bottom <= values[5] <= top
        if within == village and all(np.isfinite(values)) and min(values[:3]) > 0:
            groups[key, tuple(sorted(clothes))].append(values)

    objects = Catalog(game, "TClientO.IDX")
    meshes = Catalog(game, "TClientM.IDX")
    textures = Catalog(game, "0_TClientS.IDX")
    animations = Catalog(game, "TClientA.IDX")
    output = Export()
    output.glb.extensionsUsed = ["EXT_mesh_gpu_instancing"]
    output.glb.extensionsRequired = ["EXT_mesh_gpu_instancing"]
    skipped = 0
    used = 0
    from contextlib import redirect_stdout
    from io import StringIO
    with TemporaryDirectory() as temporary:
        temp = Path(temporary)
        for (key, choices), transforms in groups.items():
            try:
                parts, _ = object_parts(objects.read(key), cloth={i: (c, m) for i, c, m in choices})
                parts = [(mid, material) for mid, material in parts if any(s.texture for s in material)
                         and not read_bone_count(meshes.read(mid))]
                if not parts:
                    skipped += len(transforms)
                    continue
                with redirect_stdout(StringIO()):
                    export_model(meshes, textures, animations, parts, [], "prop", temp)
                attach(output, gl.GLTF2.load(str(temp / "prop.glb")), transforms, str(key))
                used += len(transforms)
            except (KeyError, ValueError, OSError) as err:
                skipped += len(transforms)
                print(f"{key}: {err}", flush=True)
    output.glb.extras = {"exportedPlacements": used, "skippedPlacements": skipped}
    print(f"Exported {used} placements; skipped {skipped} untextured, unsupported or missing placements")
    output.save(out)


def read_bone_count(reader):
    return reader.get("II")[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=GAME)
    parser.add_argument("--village", action="store_true")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    props(args.game, args.out, args.village)


if __name__ == "__main__":
    main()
