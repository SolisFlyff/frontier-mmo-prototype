"""Decode TMU terrain and its original tile textures for the browser."""
import argparse
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
import pygltflib as gl

from convert_models import texture_image
from tachyon_glb import Catalog, Export, GAME, Reader


def unit_data(path):
    reader = Reader(path.read_bytes())
    heights = reader.array(reader.count())
    side = int(np.sqrt(len(heights)))
    if side * side != len(heights):
        raise ValueError("TMU height grid is not square")
    reader.take(reader.count())
    reader.take(reader.count() * 2)
    detail = reader.array(reader.count(), dtype="u1").reshape(side - 1, side - 1)
    props = []
    for _ in range(reader.count()):
        instance, key, *transform = reader.get("II9f")
        reader.take(20)
        choices = [reader.get("III") for _ in range(reader.count())]
        for _ in range(reader.count()):
            reader.take(5)
            reader.take(reader.count())
        props.append((instance, key, transform, choices))
    reader.take(reader.count() * 33)
    reader.take(reader.count() * 20)
    geo, tile = (bytes(reader.take(reader.count())) for _ in range(2))
    for _ in range(reader.count()):
        reader.take(reader.count())
    palette = reader.array(reader.count() // 2, dtype="<u2")
    return heights.reshape(side, side), detail, geo, tile, palette, props


def open_rgb(raw):
    with Image.open(BytesIO(raw)) as image:
        return np.asarray(image.convert("RGB"), dtype=np.float32) / 255


def sample(image, u, v, wrap=False):
    h, w = image.shape[:2]
    x, y = u * w - 0.5, v * h - 0.5
    ix, iy = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    dx, dy = (x - ix)[..., None], (y - iy)[..., None]
    if wrap:
        x0, x1, y0, y1 = ix % w, (ix + 1) % w, iy % h, (iy + 1) % h
    else:
        x0, x1 = ix.clip(0, w - 1), (ix + 1).clip(0, w - 1)
        y0, y1 = iy.clip(0, h - 1), (iy + 1).clip(0, h - 1)
    a = image[y0, x0] * (1 - dx) + image[y0, x1] * dx
    b = image[y1, x0] * (1 - dx) + image[y1, x1] * dx
    return a * (1 - dy) + b * dy


def create_atlas(game, data, crop, resolution):
    _, detail, geo, tile, palette, _ = data
    origin_x, origin_z, size = crop
    width = detail.shape[0]
    map_record = Catalog(game, "TClientP.IDX").read(2000001)
    map_record.take(54)
    definitions = [map_record.get("fI") for _ in range(map_record.get("H")[0])]
    textures = Catalog(game, "0_TClientS.IDX")
    indices = palette[np.minimum(detail, len(palette) - 1)] & 0x7fff
    indices[detail == 255] = 65535
    available = {}
    missed = set()
    baked = np.empty((resolution, resolution, 3), dtype=np.uint8)
    centers = (np.arange(resolution, dtype=np.float32) + .5) / resolution * size
    all_x = origin_x + centers
    geo_pixels, tile_pixels = open_rgb(geo), open_rgb(tile)
    for offset in range(0, resolution, 96):
        z, x = np.meshgrid(origin_z + centers[offset:offset + 96], all_x, indexing="ij")
        u, v = x / width, z / width
        base = sample(tile_pixels, u, v)
        tint = sample(geo_pixels, u, v)
        cx, cz = x - .5, z - .5
        ix, iz = np.floor(cx).astype(np.int32), np.floor(cz).astype(np.int32)
        wx, wz = cx - ix, cz - iz
        layers = []
        for dx, dz, weight in ((0, 0, (1 - wx) * (1 - wz)), (1, 0, wx * (1 - wz)),
                               (0, 1, (1 - wx) * wz), (1, 1, wx * wz)):
            layers.append((indices[(iz + dz).clip(0, width - 1), (ix + dx).clip(0, width - 1)], weight))
        result = base.copy()
        for detail_id in np.unique(np.stack([layer for layer, _ in layers])):
            if detail_id >= len(definitions) or detail_id in missed:
                continue
            if detail_id not in available:
                repeat, texture_id = definitions[detail_id]
                try:
                    available[detail_id] = repeat, open_rgb(texture_image(textures, texture_id))
                except (OSError, KeyError, ValueError) as error:
                    print(f"Detail {texture_id}: {error}", flush=True)
                    missed.add(detail_id)
                    continue
            repeat, image = available[detail_id]
            weight = sum(np.where(layer == detail_id, contribution, 0) for layer, contribution in layers)
            mask = weight > 0
            # The original detail stage wraps; the geo map supplies its baked tint.
            art = sample(image, u[mask] * repeat, v[mask] * repeat, wrap=True)
            diffuse = np.clip(art * tint[mask] * 1.5, 0, 1)
            result[mask] += (diffuse - base[mask]) * weight[mask, None] * .78
        baked[offset:offset + len(x)] = (result.clip(0, 1) * 255 + .5).astype(np.uint8)
    out = BytesIO()
    Image.fromarray(baked).save(out, "PNG", compress_level=6)
    print(f"Baked {len(available)} original detail textures, {len(missed)} unavailable", flush=True)
    return out.getvalue()


def terrain(game, unit, crop, size, out):
    data = unit_data(game / f"Data/MAP/EM2000001_{unit}.tmu")
    full = data[0].shape[0] - 1
    x0, z0, count = crop
    heights = data[0][z0:z0 + count + 1, x0:x0 + count + 1]
    if heights.shape != (count + 1, count + 1):
        raise ValueError("Terrain crop lies outside the unit")
    z, x = np.indices(heights.shape, dtype=np.float32)
    pos = np.stack((((unit % 9) * full + x + x0) * 2, heights,
                    -((unit // 9) * full + z + z0) * 2), axis=-1).reshape(-1, 3)
    dz, dx = np.gradient(heights, 2)
    normal = np.stack((-dx, np.ones_like(dx), dz), axis=-1).reshape(-1, 3)
    uv = np.stack((x / count, z / count), axis=-1).reshape(-1, 2)
    edge = count + 1
    i = np.arange(edge * edge).reshape(edge, edge)[:-1, :-1].ravel()
    # Same split as CTachyonEXTMAP::GetHeight: tile corners (1, 0) and (0, 1).
    faces = np.stack((i, i + 1, i + edge, i + 1, i + edge + 1, i + edge), axis=1).reshape(-1, 3)
    export = Export()
    atlas = create_atlas(game, data, crop, size)
    export.glb.images.append(gl.Image(bufferView=export.view(atlas), mimeType="image/png"))
    export.glb.textures.append(gl.Texture(source=0))
    export.glb.materials.append(gl.Material(pbrMetallicRoughness=gl.PbrMetallicRoughness(
        baseColorTexture=gl.TextureInfo(index=0), metallicFactor=0, roughnessFactor=0.96)))
    export.mesh(out.stem, [export.primitive(export.attributes(pos, normal, uv), faces, 0)])
    export.glb.extras = {"tile": unit, "grid": edge, "diagonal": "sum"}
    export.save(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=GAME)
    parser.add_argument("--unit", type=int, default=3)
    parser.add_argument("--crop", nargs=3, type=int, default=(0, 0, 512))
    parser.add_argument("--texture-size", type=int, default=2048)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    terrain(args.game, args.unit, args.crop, args.texture_size, args.out)


if __name__ == "__main__":
    main()
