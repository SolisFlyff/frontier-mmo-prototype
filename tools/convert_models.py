"""Export 4Dev TMH meshes with TOB-bound TTX textures and TAC animation."""
import argparse
from io import BytesIO
from pathlib import Path
from dataclasses import dataclass
import zlib

import numpy as np
import pygltflib as gl
from PIL import Image
from trimesh import transformations as tf

from tachyon_glb import AXIS, GAME, OUTPUT, Catalog, Export, Reader

MIRROR = np.diag([1, 1, -1, 1])
IDENTITY_QUAT = np.array([1., 0., 0., 0.])


@dataclass(frozen=True)
class Material:
    texture: int | None
    color: int = 0xFFFFFFFF
    two_sided: bool = False
    second: int = 0
    operation: int = 0
    minimum_alpha: int = 0
    z_write: bool = True
    src_blend: int = 5
    dest_blend: int = 6

def object_parts(reader, *, action_map=False, cloth=None):
    def effects():
        reader.take(49 * reader.count())
        reader.take(20 * reader.count())

    reader.take(1)
    reader.take(8 * reader.count())
    effects()
    for _ in range(reader.count()):
        reader.take(5)
        reader.take(reader.count())
    actions = {}
    for _ in range(reader.count()):
        action, = reader.get("I")
        effects()
        for _ in range(reader.count()):
            variant, animation = reader.get("II")
            actions[action, variant] = animation
            effects()

    parts = []
    for _ in range(reader.count()):
        kind, = reader.get("I")
        chosen = False
        for variant in range(reader.count()):
            cloth_id, = reader.get("I")
            for choice in range(reader.count()):
                mesh_id, mesh = reader.get("II")
                materials = []
                for _ in range(reader.count()):
                    texture, second = reader.get("II")
                    reader.take(2)
                    _, color, _, operation, dest, src, _, _ = reader.get("7If")
                    alpha, _, z_write, two_sided = reader.get("BBBB")
                    reader.take(9)
                    materials.append(Material(texture, color, bool(two_sided), second,
                                              operation, alpha, bool(z_write), src, dest))
                selected = cloth.get(kind) if cloth else None
                if mesh and not chosen and (selected is None or selected == (cloth_id, mesh_id)):
                    parts.append((mesh, materials))
                    chosen = True
    if reader.pos != len(reader.data):
        raise ValueError(f"TOB has {len(reader.data) - reader.pos} trailing bytes")
    if action_map:
        return parts, actions
    return parts, list(dict.fromkeys(actions[key] for key in sorted(actions) if actions[key]))


def texture_image(catalog, key, visited=None):
    visited = set() if visited is None else visited
    if key in visited:
        raise ValueError(f"Circular texture link {key}")
    visited.add(key)
    record = catalog.read(key)
    raw_size, compressed = record.get("II")
    raw = zlib.decompress(record.take(compressed))
    if len(raw) != raw_size:
        raise ValueError(f"Invalid TTX size for {key}")
    reader = Reader(raw)
    frames = reader.get("I" * reader.count())
    reader.take(24 * reader.count() + 14)
    original, size = reader.get("II")
    if size:
        raw = bytes(reader.take(size))
        if original:
            raw = zlib.decompress(raw)
            if len(raw) != original:
                raise ValueError(f"Invalid image size in TTX {key}")
        with Image.open(BytesIO(raw)) as image:
            result = BytesIO()
            image.convert("RGBA").save(result, "PNG")
            return result.getvalue()
    for frame in frames:
        if frame != key and frame in catalog.entries:
            return texture_image(catalog, frame, visited)
    raise ValueError(f"TTX {key} has no image")


def read_mesh(reader):
    groups, bones, _, levels = reader.get("IIBI")
    reader.take(16)
    inverse = reader.array(bones, 16).reshape(bones, 4, 4).copy()
    if not np.allclose(inverse[:, :, 3], [0, 0, 0, 1]):
        raise ValueError("TMH contains a non-affine inverse bind matrix")
    inverse[:, :, 3] = [0, 0, 0, 1]
    vertices = reader.array(reader.count(), 12 if bones else 10)
    primitives = []
    for slot in range(groups):
        for level in range(levels):
            chunks = []
            for _ in range(reader.count()):
                count, _ = reader.get("IH")
                indices = reader.array(count, dtype="<u2")
                if level == 0 and count:
                    chunks.append(indices)
            if chunks:
                primitives.append((slot, np.concatenate(chunks).reshape(-1, 3)[:, ::-1]))
    reader.take(4 * max(0, levels - 1))
    if reader.pos != len(reader.data):
        raise ValueError("Unexpected bytes after TMH record")
    return vertices, inverse, primitives


def tracks(reader):
    result = []
    for width in (3, 4, 3):
        rows = reader.array(reader.count(), width + 1)
        ticks = rows[:, 0].copy().view("<i4")
        values = rows[:, 1:].astype(float)
        if width == 3 and not result and len(values):
            # InitPositionKey converts absolute source positions to offsets from key 0.
            values -= values[0].copy()
        if width == 4 and len(values):
            values = np.roll(values, 1, axis=1)  # xyzw -> wxyz
            values /= np.linalg.norm(values, axis=1)[:, None]
            for i in range(1, len(values)):
                values[i] = tf.quaternion_multiply(values[i], values[i - 1])
        result.append((ticks, values))
    return result


def read_clip(catalog, key):
    reader = catalog.read(key)
    links = [reader.get("IB") for _ in range(reader.count())]
    reader.take(44 * reader.count())
    rate, _, _, size = reader.get("fIBI")
    if not size:
        for linked, reverse in links:
            if linked and linked != key and linked in catalog.entries:
                clip = read_clip_record(catalog.read(linked))
                if clip:
                    return (*clip, rate, bool(reverse))
        return None
    clip = read_skeleton(Reader(reader.take(size)))
    return (*clip, rate, False) if clip else None


def read_clip_record(reader):
    reader.take(5 * reader.count())
    reader.take(44 * reader.count())
    _, _, _, size = reader.get("fIBI")
    return read_skeleton(Reader(reader.take(size))) if size else None


def read_skeleton(reader):
    version, count, start, end = reader.get("IIII")
    if version not in (300, 301) or not count or end <= start:
        return None
    bind = reader.array(count, 16).reshape(-1, 4, 4)
    for _ in range(count):
        reader.take(reader.count() * (48 if version == 300 else 56))
    tree = [reader.get("BBB") for _ in range(count)]
    return start, end, bind, tree, [tracks(reader) for _ in range(count)]


def interpolate(track, tick, default, quaternion=False):
    times, values = track
    if not len(times):
        return default
    if not quaternion:
        return np.array([np.interp(tick, times, axis) for axis in values.T])
    upper = int(np.searchsorted(times, tick, side="right"))
    if upper == 0:
        value = values[0]
    elif upper == len(times):
        value = values[-1]
    else:
        fraction = (tick - times[upper - 1]) / (times[upper] - times[upper - 1])
        value = tf.quaternion_slerp(values[upper - 1], values[upper], fraction)
    return tf.quaternion_multiply(value, tf.quaternion_conjugate(values[0]))


def matrices(bind, tree, keys, tick):
    result = {0: (np.eye(4), IDENTITY_QUAT)}
    for (rotation_parent, position_parent, bone), (pos, rot, scale) in zip(tree, keys):
        parent, parent_quat = result[rotation_parent]
        rotation = tf.quaternion_multiply(parent_quat, interpolate(rot, tick, IDENTITY_QUAT, True))
        position = interpolate(pos, tick, np.zeros(3)) @ parent[:3, :3]
        center = bind[bone, 3, :3]
        move = np.r_[center, 1] @ result[position_parent][0]
        linear = np.diag(interpolate(scale, tick, np.ones(3))) @ tf.quaternion_matrix(rotation)[:3, :3].T
        local = np.eye(4)
        local[:3, :3] = linear
        local[3, :3] = move[:3] + position - center @ linear
        result[bone + 1] = local, rotation
    return [matrix @ result[index + 1][0] for index, matrix in enumerate(bind)]


def decompose(matrix):
    """Extract signed TRS, projecting imported shear to a glTF rotation."""
    linear = matrix[:3, :3]
    left, _, right = np.linalg.svd(linear)
    rotation = left @ right
    if np.linalg.det(rotation) < 0:
        left[:, -1] *= -1
        rotation = left @ right
    scale = np.diag(rotation.T @ linear)
    affine = np.eye(4)
    affine[:3, :3] = rotation
    quat = tf.quaternion_from_matrix(affine, isprecise=True)
    return matrix[:3, 3], quat / np.linalg.norm(quat), scale


def animate(export, bindings, clip, name, retarget=None):
    start, end, bind, tree, keys, rate, reverse = clip
    joints = [nodes for nodes in bindings if len(nodes) == len(bind)]
    if not joints:
        return
    # Bake the engine's separate position/rotation parents to independent glTF joints.
    seconds = (end - start) * rate / 4800 if np.isfinite(rate) and rate > 0 else (end - start) / 4800
    ticks = np.linspace(start, end, max(2, int(np.ceil(seconds * 30)) + 1))
    poses = np.asarray([matrices(bind, tree, keys, tick) for tick in (ticks[::-1] if reverse else ticks)])
    if retarget is not None:
        poses = retarget(poses, bind)
    clock = export.accessor(np.linspace(0, seconds, len(poses)), "SCALAR", bounds=True)
    animation = gl.Animation(name=name, channels=[], samplers=[])
    for nodes in joints:
        for i, node in enumerate(nodes):
            transforms = MIRROR @ poses[:, i].transpose(0, 2, 1) @ MIRROR
            translations, quats, scales = map(np.asarray, zip(*(decompose(frame) for frame in transforms)))
            for j in range(1, len(quats)):
                if np.dot(quats[j - 1], quats[j]) < 0:
                    quats[j] *= -1
            for path, values, kind in (
                ("translation", translations, "VEC3"),
                ("rotation", np.roll(quats, -1, axis=1), "VEC4"),
                ("scale", scales, "VEC3"),
            ):
                sampler = len(animation.samplers)
                output = export.accessor(values, kind)
                animation.samplers.append(gl.AnimationSampler(input=clock, output=output, interpolation="LINEAR"))
                animation.channels.append(gl.AnimationChannel(sampler=sampler, target=gl.AnimationChannelTarget(node=node, path=path)))
    export.glb.animations.append(animation)


def export_model(meshes, textures, animations, parts, actions, name, output, *, retarget=None, native_clips=()):
    export = Export()
    material_ids = {}
    texture_ids = {}
    bindings = []

    def texture(key):
        if not key:
            return None, (255, 255), False
        if key not in texture_ids:
            png = texture_image(textures, key)
            with Image.open(BytesIO(png)) as image:
                alpha = image.getchannel("A")
                extremes = alpha.getextrema()
                histogram = alpha.histogram()
                binary = sum(histogram[1:255]) <= max(2, image.width * image.height * 0.005)
            source = len(export.glb.images)
            export.glb.images.append(gl.Image(bufferView=export.view(png), mimeType="image/png", name=str(key)))
            texture_ids[key] = (len(export.glb.textures), extremes, binary)
            export.glb.textures.append(gl.Texture(source=source))
        return texture_ids[key]

    def material(spec, skinned):
        identity = spec, skinned
        if identity not in material_ids:
            key, alpha, binary = texture(spec.texture)
            info = gl.TextureInfo(index=key) if key is not None else None
            rgba = [(spec.color >> shift & 255) / 255 for shift in (16, 8, 0, 24)] if spec.color else [1.] * 4
            if rgba[3] == 0:
                rgba[3] = 1.
            mode, cutoff = "OPAQUE", None
            if rgba[3] < 1 or (alpha[0] < 255 and (not spec.z_write or spec.src_blend != 5 or spec.dest_blend != 6)):
                mode = "BLEND"
            elif alpha[0] < 255:
                mode = "MASK"
                cutoff = spec.minimum_alpha / 255 if spec.minimum_alpha else (0.5 if binary else 0.32)
            extra = {"tachyonOperation": spec.operation}
            if spec.second:
                try:
                    second, _, _ = texture(spec.second)
                    # D3D stage 1 may be detail, emissive, or another operator; retain its source
                    # rather than interpreting it as a metallic or reflection map.
                    extra["tachyonStage1Texture"] = second
                    extra["tachyonStage1TexCoord"] = 0 if skinned else 1
                except (KeyError, ValueError, OSError):
                    extra["tachyonStage1Resource"] = spec.second
            pbr = gl.PbrMetallicRoughness(baseColorFactor=rgba, baseColorTexture=info, metallicFactor=0, roughnessFactor=.86)
            material_ids[identity] = len(export.glb.materials)
            export.glb.materials.append(gl.Material(pbrMetallicRoughness=pbr, doubleSided=spec.two_sided,
                                                     alphaMode=mode, alphaCutoff=cutoff, extras=extra))
        return material_ids[identity]

    for key, materials in parts:
        vertices, inverse, groups = read_mesh(meshes.read(key))
        if not groups:
            continue
        normal_offset = 7 if len(inverse) else 3
        attrs = export.attributes(vertices[:, :3] * AXIS, vertices[:, normal_offset:normal_offset + 3] * AXIS,
                                  vertices[:, normal_offset + 3:normal_offset + 5])
        skin = None
        if not len(inverse) and any(spec.second for spec in materials):
            attrs.TEXCOORD_1 = export.accessor(vertices[:, 8:10], "VEC2", target=34962)
        if len(inverse):
            packed = vertices[:, 6].copy().view("<u4")
            joints = (packed[:, None] >> np.array([0, 8, 16, 24], dtype=np.uint32)) & 255
            weights = np.column_stack((vertices[:, 3:6], 1 - vertices[:, 3:6].sum(axis=1))).clip(0, 1)
            if np.any((weights > 1e-6) & (joints > len(inverse))):
                raise ValueError(f"TMH {key} references an out-of-range bone")
            joints[weights <= 1e-6] = 0
            attrs.JOINTS_0 = export.accessor(joints, "VEC4", "<u2", target=34962)
            attrs.WEIGHTS_0 = export.accessor(weights / weights.sum(axis=1)[:, None], "VEC4", target=34962)
            nodes = [export.node(gl.Node(name=f"bone_{i + 1}", matrix=(MIRROR @ matrix @ MIRROR).ravel().tolist()), root=False)
                     for i, matrix in enumerate(np.linalg.inv(inverse))]
            origin = export.node(gl.Node(name="skin_origin", children=nodes))
            inverse_bind = MIRROR @ np.concatenate((np.eye(4)[None], inverse)) @ MIRROR
            skin = len(export.glb.skins)
            export.glb.skins.append(gl.Skin(joints=[origin] + nodes, skeleton=origin,
                                            inverseBindMatrices=export.accessor(inverse_bind.reshape(-1, 16), "MAT4")))
            bindings.append(nodes)
        export.mesh(f"{meshes.name(key)}_{key}", [
            export.primitive(attrs, faces, material(materials[slot], bool(len(inverse))) if slot < len(materials) else None)
            for slot, faces in groups
        ], skin)

    for action in actions:
        key, state = action if isinstance(action, tuple) else (action, None)
        clip = read_clip(animations, key)
        if clip is not None:
            clip_name = f"{animations.name(key)}_{key}"
            animate(export, bindings, clip, f"{state}/{clip_name}" if state else clip_name,
                    retarget=None if key in native_clips else retarget)
    animated = {channel.target.node for anim in export.glb.animations for channel in anim.channels}
    for index in animated:
        node = export.glb.nodes[index]
        matrix = np.array(node.matrix).reshape(4, 4).T
        translation, rotation, scale = decompose(matrix)
        node.translation = translation.tolist()
        node.rotation = np.roll(rotation, -1).tolist()
        node.scale = scale.tolist()
        node.matrix = None
    export.save(output / f"{name}.glb")
    print(f"{len(export.glb.meshes)} meshes, {len(export.glb.images)} images, {len(export.glb.animations)} clips")


RUNTIME_ACTIONS = {"idle": 0, "walk": 3, "run": 4, "attack": 54, "hit": 56, "die": 6}


def runtime_actions(game, action_map):
    reader = Reader((game / "Tcd/TAction.tcd").read_bytes())
    count, = reader.get("H")
    chart = [reader.get("IIBI") for _ in range(count)]
    choices = {}
    for (act, variant), animation in sorted(action_map.items()):
        if animation:
            choices.setdefault(act, animation)
    named = []
    for state, logical in RUNTIME_ACTIONS.items():
        actions = sorted((packed & 255, act) for packed, act, _, _ in chart if packed >> 8 == logical)
        clip = next((choices[act] for _, act in actions if act in choices), None)
        if clip:
            named.append((clip, state))
    return named


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=GAME)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    parser.add_argument("--object-id", type=lambda value: int(value, 0), action="append")
    parser.add_argument("--mesh-id", type=lambda value: int(value, 0))
    parser.add_argument("--animation-id", type=lambda value: int(value, 0), action="append",
                        help="Override TOB clips with TAC resource IDs")
    parser.add_argument("--texture-id", type=lambda value: int(value, 0),
                        help="TTX resource ID for standalone mesh export")
    parser.add_argument("--runtime-clips", action="store_true", help="Use TAction.tcd roles for browser state clips")
    parser.add_argument("--compatible-actions-from", type=lambda value: int(value, 0),
                        help="Fill missing roles from a TOB sharing the same idle/walk/run resources")
    parser.add_argument("--texture-detail", type=int, choices=(0, 1, 2), default=0)
    args = parser.parse_args()
    meshes = Catalog(args.game, "TClientM.IDX")
    textures = Catalog(args.game, f"{args.texture_detail}_TClientS.IDX")
    animations = Catalog(args.game, "TClientA.IDX")
    if args.mesh_id is not None:
        groups = read_mesh(meshes.read(args.mesh_id))[2]
        materials = [Material(args.texture_id)] * (max(slot for slot, _ in groups) + 1) if args.texture_id else []
        export_model(meshes, textures, animations, [(args.mesh_id, materials)], args.animation_id or [],
                     f"mesh_{args.mesh_id}", args.out)
    else:
        objects = Catalog(args.game, "TClientO.IDX")
        for key in args.object_id or [1008518]:
            parts, actions = object_parts(objects.read(key), action_map=args.runtime_clips)
            if args.runtime_clips:
                actions = runtime_actions(args.game, actions)
                if args.compatible_actions_from is not None:
                    _, fallback = object_parts(objects.read(args.compatible_actions_from), action_map=True)
                    roles = {state: clip for clip, state in actions}
                    donor = {state: clip for clip, state in runtime_actions(args.game, fallback)}
                    if not all(roles.get(state) is not None and roles[state] == donor.get(state)
                               for state in ("idle", "walk", "run")):
                        parser.error("TOB action sets do not share identical idle, walk and run resources")
                    actions.extend((clip, state) for state, clip in donor.items() if state not in roles)
                print("Action roles:", ", ".join(f"{state}={clip}" for clip, state in actions))
            export_model(meshes, textures, animations, parts, args.animation_id or actions,
                         f"{Path(objects.name(key)).stem}_{key}", args.out)


if __name__ == "__main__":
    main()
