"""Export original TOB equipment variants and the server starter inventory."""
import argparse
import json
import struct
from pathlib import Path

import numpy as np
from convert_models import Catalog, GAME, Reader, export_model, object_parts, read_mesh

# Model codes denote art variants. The starter inventory retains its own item IDs.
VARIANTS = {
    "sword": (1087512, 20665, 25842, 21136, 285966315),
    "axe": (1087538, 20665, 25843, 21136, 285966295),
    "cane": (1087482, 20665, 25796, 21138, 285966412),
    "dagger-left": (1087572, 21882, 21893, 21136, 1088781),
    "dagger-right": (1087573, 21882, 21893, 21136, 1088782),
    "bow": (1087409, None, None, None, 1087953),
}


class RigidMeshes:
    def __init__(self, catalog, key, vertices, groups):
        self.catalog = catalog
        self.key = key
        self.vertices = vertices
        self.groups = groups

    def name(self, key):
        return self.catalog.name(key)

    def read(self, key):
        assert key == self.key
        slots = dict(self.groups)
        data = bytearray(struct.pack("<IIBI16xI", max(slots) + 1, 0, 0, 1, len(self.vertices)))
        data.extend(self.vertices.astype("<f4").tobytes())
        for slot in range(max(slots) + 1):
            faces = slots.get(slot)
            data.extend(struct.pack("<I", int(faces is not None)))
            if faces is not None:
                data.extend(struct.pack("<IH", faces.size, 0))
                data.extend(faces[:, ::-1].astype("<u2").tobytes())
        return Reader(bytes(data))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=GAME)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--server")
    parser.add_argument("--database", default="TGame_gsp")
    args = parser.parse_args()
    meshes = Catalog(args.game, "TClientM.IDX")
    textures = Catalog(args.game, "0_TClientS.IDX")
    objects = Catalog(args.game, "TClientO.IDX")
    for name, (obj, kind, cloth, variant, mesh) in VARIANTS.items():
        parts, _ = object_parts(objects.read(obj), cloth={kind: (cloth, variant)} if kind else None)
        materials, = [materials for key, materials in parts if key == mesh]
        source = meshes
        vertices, inverse, groups = read_mesh(meshes.read(mesh))
        if len(inverse):
            # This NPC weapon is weighted entirely to the right-hand socket.
            joints = vertices[:, 6].copy().view("<u4") & 255
            if not np.all(joints == 124) or not np.allclose(vertices[:, 3], 1):
                raise ValueError("NPC weapon is not rigidly weighted to bone 124")
            matrix = inverse[123]
            positions = vertices[:, :3] @ matrix[:3, :3] + matrix[3, :3]
            normals = vertices[:, 7:10] @ np.linalg.inv(matrix[:3, :3]).T
            normals /= np.linalg.norm(normals, axis=1, keepdims=True)
            static = np.column_stack((positions, normals, vertices[:, 10:12], vertices[:, 10:12]))
            source = RigidMeshes(meshes, mesh, static, groups)
        export_model(source, textures, None, [(mesh, materials)], [], name, args.out)

    if args.server:
        export_inventory(args)


def export_inventory(args):
    import pyodbc
    with pyodbc.connect("DRIVER={ODBC Driver 17 for SQL Server};"
                        f"SERVER={args.server};DATABASE={args.database};Trusted_Connection=yes;") as connection:
        rows = connection.cursor().execute("""
            SELECT s.bClass, s.bInven, s.bSlot, s.bCount, i.wItemID, i.szName,
                   i.bLevel, i.dwDuraMax, a.wMinAP, a.wMaxAP, a.wDP,
                   a.wMinMAP, a.wMaxMAP, a.wMDP, a.bBlockProb
            FROM TSTARTITEMCHART s JOIN TITEMCHART i ON i.wItemID=s.wItemID
            LEFT JOIN TITEMATTRCHART a ON a.wID=i.wAttrID
            WHERE s.bCountry=4 ORDER BY s.bClass, s.bInven, s.bSlot
        """)
        keys = ("job", "bag", "slot", "count", "id", "name", "level", "durability",
                "minAttack", "maxAttack", "defense", "minMagic", "maxMagic",
                "magicDefense", "block")
        data = [[] for _ in range(6)]
        for row in rows:
            data[row[0]].append(dict(zip(keys[1:], row[1:])))
    (args.out / "starter.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
