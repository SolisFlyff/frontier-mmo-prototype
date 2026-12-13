"""Export indexed TMA BSP geometry and streamed TMU terrain to glTF 2.0."""
import argparse
from collections import defaultdict
from pathlib import Path
import re

import numpy as np

from tachyon_glb import AXIS, GAME, OUTPUT, Catalog, Export, Reader


def bsp(reader, name, export):
    # Legacy BSPs store one UV pair instead of two, including light polygons.
    stride = 8 if name.upper() in ('BSPC_16', 'BSPD_15') else 10
    reader.take(108 * reader.count())  # DWORD ID + 104-byte D3DLIGHT9
    slots, _, _, expected, _ = reader.get("IIBII")
    polygons = defaultdict(list)
    triangles = 0
    pending = 1
    while pending:
        _, front, back = reader.get("IBB")
        pending += bool(front) + bool(back) - 1
        reader.take(16)
        for _ in range(reader.count()):
            points = reader.array(reader.count(), stride)
            reader.take(16)
            slot, = reader.get("i")
            if len(points) >= 3:
                triangles += len(points) - 2
                if 0 <= slot < slots:
                    polygons[slot].append(points)
        for _ in range(reader.count()):
            _, present = reader.get("IB")
            if present:
                reader.take(29)
                points, front_pvs, back_pvs = reader.get("III")
                reader.take(12 * points + 4 * (front_pvs + back_pvs))
        for _ in range(reader.count()):
            reader.take(8)
            for _ in range(reader.count()):
                reader.take(20)
                reader.take(4 * stride * reader.count())
    if triangles * 3 != expected:
        raise ValueError(f"BSP triangle count disagrees with header: {triangles * 3} != {expected}")
    primitives = []
    for faces in polygons.values():
        start = 0
        indices = []
        for face in faces:
            indices.extend((start, start + j + 1, start + j) for j in range(1, len(face) - 1))
            start += len(face)
        vertices = np.concatenate(faces)
        attrs = export.attributes(vertices[:, 3:6] * AXIS, vertices[:, :3] * AXIS, vertices[:, 6:8])
        primitives.append(export.primitive(attrs, np.asarray(indices)))
    if not primitives:
        raise ValueError("No renderable BSP polygons")
    export.mesh(name, primitives)


def outdoor_header(reader):
    width, depth, length, spacing = reader.get("IIII")
    reader.take(37)  # remaining grid values, light, shader switch and specular values
    details, = reader.get("H")
    reader.take(details * 8)
    enabled = reader.take(width * depth)
    if min(width, depth, length, spacing) < 1:
        raise ValueError("Invalid outdoor map dimensions")
    return width, depth, length, spacing, enabled


def terrain(path, header, export):
    match = re.fullmatch(r"EM(\d+)_(\d+)\.tmu", path.name, re.IGNORECASE)
    if not match:
        raise ValueError(f"Invalid unit name: {path.name}")
    _, unit = map(int, match.groups())
    width, depth, length, spacing, enabled = header
    if unit >= width * depth or not enabled[unit]:
        raise ValueError(f"Unit {unit} is outside the enabled map grid")
    reader = Reader(path.read_bytes())
    side = length + 1
    count = reader.count()
    if count != side * side:
        raise ValueError(f"{path.name}: expected {side * side} heights, got {count}")
    heights = reader.array(count).reshape(side, side)
    for item_size in (1, 2, 1):  # region IDs, shadow texels, detail IDs
        count = reader.count()
        if count != length * length:
            raise ValueError(f"{path.name}: unexpected tile count {count}")
        reader.take(count * item_size)
    z, x = np.indices((side, side), dtype=np.float32)
    dz, dx = np.gradient(heights, spacing)
    normals = np.stack((-dx, np.ones_like(dx), dz), axis=-1).reshape(-1, 3)
    world_x = (x + (unit % width) * length) * spacing
    world_z = -(z + (unit // width) * length) * spacing
    positions = np.stack((world_x, heights, world_z), axis=-1).reshape(-1, 3)
    uv = np.stack((x, z), axis=-1).reshape(-1, 2) / length
    corner = np.arange(side * side).reshape(side, side)[:-1, :-1].ravel()
    faces = np.stack((corner, corner + 1, corner + side + 1,
                      corner, corner + side + 1, corner + side), axis=1).reshape(-1, 3)
    export.mesh(path.stem, [export.primitive(export.attributes(positions, normals, uv), faces)])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=GAME)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    parser.add_argument("--map-id", type=lambda value: int(value, 0), action="append")
    parser.add_argument("--unit", type=Path, action="append", help="Export individual EM*.tmu files")
    parser.add_argument("--tma", type=Path, action="append", help="Export the first BSP record of a TMA file")
    args = parser.parse_args()
    catalog = Catalog(args.game, "TClientP.IDX")
    if not args.map_id and not args.unit and not args.tma:
        args.tma = [args.game / "Data/MAP/BSPD3.TMA"]
        args.unit = sorted((args.game / "Data/MAP").glob("EM2000001_*.tmu"))[:1]
    for key in args.map_id or []:
        resource = catalog.read(key)
        kind, = resource.get("B")
        export = Export()
        name = f"{Path(catalog.name(key)).stem}_{key}"
        if kind == 1:
            bsp(resource, name, export)
        elif kind == 0:
            header = outdoor_header(resource)
            for unit in sorted((args.game / "Data/MAP").glob(f"EM{key}_*.tmu")):
                terrain(unit, header, export)
        else:
            raise ValueError(f"Unsupported map type {kind}")
        export.save(args.out / (name + ".glb"))
    for path in args.tma or []:
        resource = Reader(path.read_bytes())
        if resource.get("B") != (1,):
            raise ValueError(f"{path.name}: use --map-id for indexed outdoor TMA records")
        export = Export()
        bsp(resource, path.stem, export)
        export.save(args.out / (path.stem + ".glb"))
    for unit in args.unit or []:
        match = re.fullmatch(r"EM(\d+)_(\d+)\.tmu", unit.name, re.IGNORECASE)
        if not match:
            parser.error(f"Invalid unit name: {unit.name}")
        resource = catalog.read(int(match[1]))
        if resource.get("B") != (0,):
            raise ValueError(f"{unit.name}: map is not outdoor")
        export = Export()
        terrain(unit, outdoor_header(resource), export)
        export.save(args.out / (unit.stem + ".glb"))


if __name__ == "__main__":
    main()
