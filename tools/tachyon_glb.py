"""Shared Tachyon binary reader and GLB exporter."""
from importlib import import_module
from pathlib import Path
import struct
from tempfile import NamedTemporaryFile

import numpy as np
import pygltflib as gl

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "4Dev-main/Game"
OUTPUT = ROOT / "output/4story_glb"
AXIS = np.array([1, 1, -1], dtype=np.float32)


class Reader:
    def __init__(self, data):
        self.data = memoryview(data)
        self.pos = 0

    def take(self, size):
        end = self.pos + size
        if size < 0 or end > len(self.data):
            raise ValueError(f"Invalid read at {self.pos:#x}: {size} bytes")
        result = self.data[self.pos:end]
        self.pos = end
        return result

    def get(self, fmt):
        layout = struct.Struct("<" + fmt)
        return layout.unpack(self.take(layout.size))

    def count(self):
        count, = self.get("I")
        if count > len(self.data) - self.pos:
            raise ValueError(f"Invalid count {count} at {self.pos:#x}")
        return count

    def array(self, count, width=1, dtype="<f4"):
        dtype = np.dtype(dtype)
        values = np.frombuffer(self.take(count * width * dtype.itemsize), dtype=dtype)
        return values.reshape(count, width) if width > 1 else values


class Catalog:
    def __init__(self, game, index):
        extractor = import_module("4StoryExtract.extract_sample_chunk")
        self.game = game
        self.locate = extractor.locate_container
        self.names, records = extractor.parse_idx(game / "Index" / index)
        self.entries = {}
        self.ends = {}
        offsets = {}
        for key, file_id, offset in records:
            self.entries.setdefault(key, (file_id, offset))
            offsets.setdefault(file_id, set()).add(offset)
        for file_id, positions in offsets.items():
            positions = sorted(positions)
            self.ends[file_id] = dict(zip(positions, positions[1:]))

    def name(self, key):
        return self.names[self.entries[key][0]].replace(chr(92), "/").split("/")[-1]

    def read(self, key):
        file_id, offset = self.entries[key]
        path = self.locate(self.game / "Data", self.names[file_id])
        size = path.stat().st_size
        end = self.ends[file_id].get(offset, size)
        if not 0 <= offset < end <= size:
            raise ValueError(f"Invalid resource {key:#x} in {path}")
        with path.open("rb") as stream:
            stream.seek(offset)
            return Reader(stream.read(end - offset))


class Export:
    def __init__(self):
        self.glb = gl.GLTF2(scene=0, scenes=[gl.Scene(nodes=[])])
        self.data = bytearray()

    def view(self, data, target=None):
        self.data.extend(bytes(-len(self.data) % 4))
        view = gl.BufferView(buffer=0, byteOffset=len(self.data), byteLength=len(data), target=target)
        self.data.extend(data)
        self.glb.bufferViews.append(view)
        return len(self.glb.bufferViews) - 1

    def accessor(self, data, kind, dtype="<f4", target=None, bounds=False):
        data = np.asarray(data, dtype=dtype)
        if not len(data) or not np.isfinite(data).all():
            raise ValueError(f"Invalid {kind} accessor")
        entry = gl.Accessor(bufferView=self.view(data.tobytes(), target),
                            componentType={"<f4": 5126, "<u2": 5123, "<u4": 5125}[dtype],
                            count=len(data), type=kind)
        if bounds:
            entry.min = np.atleast_1d(data.min(axis=0)).tolist()
            entry.max = np.atleast_1d(data.max(axis=0)).tolist()
        self.glb.accessors.append(entry)
        return len(self.glb.accessors) - 1

    def attributes(self, positions, normals=None, uv=None):
        attrs = gl.Attributes(POSITION=self.accessor(positions, "VEC3", target=34962, bounds=True))
        if normals is not None:
            normals = normals.copy()
            normals[np.linalg.norm(normals, axis=1) == 0] = [0, 1, 0]
            normals /= np.linalg.norm(normals, axis=1)[:, None]
            attrs.NORMAL = self.accessor(normals, "VEC3", target=34962)
        if uv is not None:
            attrs.TEXCOORD_0 = self.accessor(uv, "VEC2", target=34962)
        return attrs

    def primitive(self, attrs, faces, material=None):
        if faces.size == 0 or faces.min() < 0 or faces.max() >= self.glb.accessors[attrs.POSITION].count:
            raise ValueError("Invalid triangle indices")
        dtype = "<u2" if faces.max() < 65535 else "<u4"
        indices = self.accessor(faces.ravel(), "SCALAR", dtype, target=34963)
        return gl.Primitive(attributes=attrs, indices=indices, material=material)

    def node(self, node, root=True):
        index = len(self.glb.nodes)
        self.glb.nodes.append(node)
        if root:
            self.glb.scenes[0].nodes.append(index)
        return index

    def mesh(self, name, primitives, skin=None):
        index = len(self.glb.meshes)
        self.glb.meshes.append(gl.Mesh(name=name, primitives=primitives))
        return self.node(gl.Node(name=name, mesh=index, skin=skin))

    def save(self, path):
        if not self.glb.meshes:
            raise ValueError("No geometry to export")
        self.glb.buffers = [gl.Buffer(byteLength=len(self.data))]
        self.glb.set_binary_blob(bytes(self.data))
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as stream:
            temporary = Path(stream.name)
        try:
            self.glb.save_binary(str(temporary))
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        print(f"{path} ({path.stat().st_size:,} bytes)")

