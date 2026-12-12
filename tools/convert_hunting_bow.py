"""Export native item 703 (Hunting bow) in the playable left-hand socket space."""
import argparse
import hashlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from convert_equipment import RigidMeshes
from convert_models import Catalog, export_model, object_parts, read_mesh


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--game', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--mesh-pack', type=Path, help='Hydrated Character.TMH if the source is a Git LFS pointer')
    parser.add_argument('--icon', type=Path, help='Write a bag icon projected from the native bow')
    args = parser.parse_args()
    meshes = Catalog(args.game, 'TClientM.IDX')
    textures = Catalog(args.game, '0_TClientS.IDX')
    objects = Catalog(args.game, 'TClientO.IDX')
    mesh = 1088420
    if args.mesh_pack:
        original = meshes.locate(args.game / 'Data', meshes.names[meshes.entries[mesh][0]])
        if original.stat().st_size < 256:
            pointer = dict(line.split(' ', 1) for line in original.read_text().splitlines())
            with args.mesh_pack.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            if pointer.get('oid') != 'sha256:' + digest or int(pointer['size']) != args.mesh_pack.stat().st_size:
                raise ValueError('Mesh pack differs from the client Git LFS pointer')
        meshes.locate = lambda directory, name: args.mesh_pack
    # TItem 701/703 -> visuals 8000/8004 -> TOB cloth and variant.
    for name, cloth, variant, mesh, texture in (
            ('small-bow', 21924, 22425, 1088419, 1088256),
            ('hunting-bow', 21938, 22431, 1088420, 1088257)):
        parts, _ = object_parts(objects.read(1005220), cloth={21890: (cloth, variant)})
        materials, = [materials for key, materials in parts if key == mesh]
        if [material.texture for material in materials] != [texture]:
            raise ValueError('Unexpected Hunting bow material')
        vertices, inverse, groups = read_mesh(meshes.read(mesh))
        joints = vertices[:, 6].copy().view('<u4') & 255
        if set(joints) != {126, 130} or not np.allclose(vertices[:, 3], 1):
            raise ValueError('Unexpected bow hand/string weights')
        # Keep the string vertices in their resting pose. Runtime attaches the mesh to bone 126.
        hand = inverse[125]
        positions = vertices[:, :3] @ hand[:3, :3] + hand[3, :3]
        normals = vertices[:, 7:10] @ np.linalg.inv(hand[:3, :3]).T
        normals /= np.linalg.norm(normals, axis=1, keepdims=True).clip(min=1e-9)
        static = np.column_stack((positions, normals, vertices[:, 10:12], vertices[:, 10:12]))
        source = RigidMeshes(meshes, mesh, static, groups)
        args.out.mkdir(parents=True, exist_ok=True)
        export_model(source, textures, None, [(mesh, materials)], [], name, args.out)
        if args.icon and name == 'hunting-bow':
            # Use the hand-local outline as the inventory thumbnail.
            xy = positions[:, :2] @ np.array([[.70, -.71], [-.71, -.70]])
            xy -= (xy.max(0) + xy.min(0)) / 2
            xy = xy * (220 / np.ptp(xy, axis=0).max()) + 128
            image = Image.new('RGBA', (256, 256))
            draw = ImageDraw.Draw(image)
            for _, faces in groups:
                for triangle in sorted(faces, key=lambda tri: positions[tri, 2].mean()):
                    points = [tuple(point) for point in xy[triangle]]
                    draw.polygon(points, fill='#bd945b', outline='#e1bd81')
            args.icon.parent.mkdir(parents=True, exist_ok=True)
            image.resize((64, 64), Image.Resampling.LANCZOS).save(args.icon, lossless=True)


if __name__ == '__main__':
    main()
