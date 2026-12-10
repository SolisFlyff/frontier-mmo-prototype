"""Export representative starter icons from the original 4Story icon atlases."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import zlib

from PIL import Image
from tachyon_glb import Reader

# The UI frame table is in TClientCmd.tif. These are visually verified
# 32-pixel atlas cells for the item categories, independent of frame ordering.
CELLS = {
    "sword": (225, 0, 0), "axe": (225, 2, 4),
    "shield": (225, 9, 0), "crossbow": (225, 13, 1),
    "wand": (225, 3, 14), "dagger": (225, 2, 0),
    "bolt": (225, 13, 13), "helm-chain": (222, 9, 0),
    "chest-chain": (222, 11, 4), "legs-chain": (222, 13, 12),
    "gloves-chain": (222, 10, 3), "boots-chain": (222, 10, 4),
    "helm-cloth": (222, 7, 7), "chest-cloth": (222, 15, 3),
    "legs-cloth": (222, 6, 14), "gloves-cloth": (222, 8, 3),
    "boots-cloth": (222, 12, 2), "helm-leather": (222, 9, 2),
    "chest-leather": (222, 15, 7), "legs-leather": (222, 0, 12),
    "gloves-leather": (222, 10, 1), "boots-leather": (222, 12, 0),
    "reward": (226, 9, 7), "potion": (226, 11, 6),
    "necklace": (222, 5, 1), "ring": (222, 2, 0),
}
STARTER_TYPES = dict(zip(
    (501, 8402, 9601, 9602, 9603, 9604, 9605, *range(9606, 9621), 18148, 28746),
    ("axe", "bolt", "sword", "shield", "crossbow", "wand", "dagger",
     *(part+"-"+armor for armor in ("chain", "cloth", "leather")
       for part in ("helm", "chest", "legs", "gloves", "boots")),
     "reward", "cloak"),
))


def frames(game):
    visual = Reader((game / "Tcd/TItemVisual.tcd").read_bytes())
    icons = {}
    for _ in range(visual.get("H")[0]):
        visual_id, *record = visual.get("H8IH3B2If3I")
        icons[visual_id] = record[8]
    items = Reader((game / "Tcd/TItem.tcd").read_bytes())
    result = {}
    for _ in range(items.get("H")[0]):
        item, _, _, _ = items.get("HBBH")
        count, = items.get("B")
        if count == 255:
            count, = items.get("H")
            if count == 65535:
                count, = items.get("I")
        items.take(count + 50 + 2 + 13)
        visual_id, *_ = items.get("5H")
        items.take(28)
        if visual_id in icons:
            result[item] = icons[visual_id]
    return result


def extract(game, output):
    atlases = Reader((game / "Data/Img/Icon.TIS").read_bytes())
    images = {}
    while atlases.pos < len(atlases.data):
        size, packed = atlases.get("II")
        raw = zlib.decompress(atlases.take(packed))
        if len(raw) != size:
            raise ValueError("Unexpected atlas record size")
        data = Reader(raw)
        key, _, image_size = data.get("I4sI")
        images[key] = Image.open(BytesIO(data.take(image_size))).convert("RGBA")
    output.mkdir(parents=True, exist_ok=True)
    for name, (key, col, row) in CELLS.items():
        x, y = col * 32, row * 32
        icon = images[key].crop((x, y, x+32, y+32))
        icon.save(output / (name+".webp"), lossless=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, required=True)
    parser.add_argument("--public", type=Path, required=True)
    args = parser.parse_args()
    paths = args.public / "icons"
    extract(args.game, paths)
    frames_by_item = frames(args.game)
    starter = args.public / "quality/equipment/starter.json"
    data = json.loads(starter.read_text(encoding="utf-8"))
    for job in data:
        for item in job:
            key = STARTER_TYPES.get(item["id"], "generic")
            extension = "webp" if key in CELLS else "svg"
            item["iconUrl"] = f"public/icons/{key}.{extension}"
            item["iconFrame"] = frames_by_item.get(item["id"])
            item["iconSource"] = "4story-atlas-category" if key in CELLS else "frontier-fallback"
    starter.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    main()
