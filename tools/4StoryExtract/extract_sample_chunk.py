#!/usr/bin/env python3
"""Cut selected 4Dev IDX resources and one map unit into a small sample ZIP."""

import argparse
import json
import struct
import sys
import zipfile
from pathlib import Path, PurePosixPath


class SampleError(Exception):
    pass


def read_exact(data, pos, size, label):
    if pos + size > len(data):
        raise SampleError(f"{label}: IDX가 잘렸어 (offset={pos}, size={size})")
    return data[pos:pos + size], pos + size


def parse_idx(path):
    data = path.read_bytes()
    if len(data) < 8:
        raise SampleError(f"{path}: IDX 헤더가 너무 짧아")

    file_count, entry_count = struct.unpack_from("<ii", data, 0)
    if not (0 <= file_count <= 100_000 and 0 <= entry_count <= 10_000_000):
        raise SampleError(f"{path}: 비정상적인 IDX 개수")

    pos = 8
    container_names = []
    for _ in range(file_count):
        raw_len, pos = read_exact(data, pos, 4, "파일명 길이")
        (length,) = struct.unpack("<i", raw_len)
        if not 0 <= length <= 4096:
            raise SampleError(f"{path}: 비정상적인 컨테이너 파일명 길이 {length}")
        raw, pos = read_exact(data, pos, length, "컨테이너 파일명")
        container_names.append(raw.decode("cp949", errors="replace").rstrip("\0"))

    entries = []
    for _ in range(entry_count):
        raw, pos = read_exact(data, pos, 12, "리소스 인덱스")
        resource_id, file_id, offset = struct.unpack("<III", raw)
        entries.append((resource_id, file_id, offset))

    if len(data) - pos > 16:
        raise SampleError(f"{path}: IDX 뒤에 예상하지 못한 데이터가 남아")

    return container_names, entries


def parse_id(text):
    value = int(text, 0)
    if not 0 <= value <= 0xFFFFFFFF:
        raise argparse.ArgumentTypeError("ID는 32비트 unsigned 범위여야 해")
    return value


def find_ci(folder, filename):
    direct = folder / filename
    if direct.is_file():
        return direct
    if not folder.is_dir():
        return None
    target = filename.casefold()
    for p in folder.iterdir():
        if p.is_file() and p.name.casefold() == target:
            return p
    return None


def locate_container(data_root, stored_name):
    relative = PurePosixPath(stored_name.replace("\\", "/"))
    if relative.is_absolute() or ".." in relative.parts:
        raise SampleError(f"IDX에 안전하지 않은 경로가 있어: {stored_name}")

    path = data_root.joinpath(*relative.parts)
    try:
        path.resolve().relative_to(data_root.resolve())
    except ValueError:
        raise SampleError(f"Data 폴더 바깥을 가리키는 경로야: {stored_name}")

    if not path.is_file():
        raise SampleError(f"IDX가 가리키는 데이터 파일이 없어: {path}")
    return path


def cut_resource(index_path, data_root, resource_id):
    container_names, entries = parse_idx(index_path)
    matches = [e for e in entries if e[0] == resource_id]
    if not matches:
        raise SampleError(f"{index_path.name}에서 ID 0x{resource_id:08X}를 못 찾았어")

    _, file_id, offset = matches[0]
    if file_id >= len(container_names):
        raise SampleError(f"{index_path.name}: 파일 번호 {file_id}가 범위를 벗어났어")

    source = locate_container(data_root, container_names[file_id])
    source_size = source.stat().st_size
    if offset >= source_size:
        raise SampleError(f"{index_path.name}: 오프셋이 컨테이너 크기를 넘어")

    later_offsets = [
        e[2] for e in entries
        if e[1] == file_id and e[2] > offset
    ]
    end = min(later_offsets) if later_offsets else source_size
    if end <= offset or end > source_size:
        raise SampleError(f"{index_path.name}: 리소스 경계를 계산할 수 없어")

    with source.open("rb") as f:
        f.seek(offset)
        payload = f.read(end - offset)

    info = {
        "id": resource_id,
        "id_hex": f"0x{resource_id:08X}",
        "index": index_path.name,
        "container": container_names[file_id],
        "offset": offset,
        "length": len(payload),
    }
    return payload, info


def make_single_entry_idx(container_name, resource_id):
    # CTachyonRes::LoadString 형식: int 길이 + 파일명 바이트
    name = container_name.replace("\\", "/").encode("ascii")
    return (
        struct.pack("<ii", 1, 1)
        + struct.pack("<i", len(name))
        + name
        + struct.pack("<III", resource_id, 0, 0)
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--game", required=True, type=Path, help="클라이언트 Game 폴더")
    ap.add_argument("--out", type=Path, default=Path("sample_4dev.zip"))
    ap.add_argument("--group", default="TClient")
    ap.add_argument("--texture-detail", type=int, choices=(0, 1, 2), default=0)
    ap.add_argument("--mesh-id", type=parse_id)
    ap.add_argument("--animation-id", type=parse_id)
    ap.add_argument("--texture-id", type=parse_id)
    ap.add_argument("--object-id", type=parse_id)
    ap.add_argument("--map-resource-id", type=parse_id)
    ap.add_argument("--map-id", type=parse_id, default=0)
    ap.add_argument("--unit-id", type=parse_id, default=0)
    ap.add_argument("--neighbors", action="store_true", help="선택한 TMU 주변 3x3 유닛도 포함")
    args = ap.parse_args()

    index_root = args.game / "Index"
    data_root = args.game / "Data"
    tcd_root = args.game / "Tcd"
    if not index_root.is_dir() or not data_root.is_dir():
        ap.error("--game 경로 아래에 Index/와 Data/가 있어야 해")
    if args.unit_id > 0xFFFF:
        ap.error("--unit-id는 16비트 범위여야 해")

    choices = [
        ("mesh", args.mesh_id, f"{args.group}M.IDX"),
        ("animation", args.animation_id, f"{args.group}A.IDX"),
        ("texture", args.texture_id, f"{args.texture_detail}_{args.group}S.IDX"),
        ("object", args.object_id, f"{args.group}O.IDX"),
        ("map", args.map_resource_id, f"{args.group}P.IDX"),
    ]

    output_files = {}
    manifest = {
        "format": "4dev-resource-sample-v1",
        "resources": [],
        "map_units": [],
        "warning": (
            "ID를 생략하면 각 IDX의 첫 리소스를 사용하므로 서로 같은 캐릭터/몬스터에 "
            "속한다고 보장되지 않아. 연결된 ID를 알고 있다면 실행 인자로 지정해줘."
        ),
    }

    for kind, selected_id, index_name in choices:
        index_path = find_ci(index_root, index_name)
        if index_path is None:
            if selected_id is not None:
                raise SampleError(f"필요한 인덱스가 없어: {index_root / index_name}")
            continue

        _, entries = parse_idx(index_path)
        if not entries:
            continue
        resource_id = selected_id if selected_id is not None else entries[0][0]

        payload, info = cut_resource(index_path, data_root, resource_id)
        sample_container = f"Sample/{kind}_{resource_id:08X}.bin"
        output_files[f"Data/{sample_container}"] = payload
        output_files[f"Index/{index_name}"] = make_single_entry_idx(
            sample_container, resource_id
        )
        info["kind"] = kind
        info["sample_path"] = f"Data/{sample_container}"
        manifest["resources"].append(info)

    map_id = args.map_id
    unit_id = args.unit_id
    unit_x = unit_id & 0xFF
    unit_z = (unit_id >> 8) & 0xFF

    if args.neighbors:
        coords = [
            (x, z)
            for z in range(max(0, unit_z - 1), min(255, unit_z + 1) + 1)
            for x in range(max(0, unit_x - 1), min(255, unit_x + 1) + 1)
        ]
    else:
        coords = [(unit_x, unit_z)]

    for x, z in coords:
        current_unit = x | (z << 8)
        filename = f"EM{map_id}_{current_unit}.tmu"
        source = find_ci(data_root / "MAP", filename)
        if source is None:
            if current_unit == unit_id:
                raise SampleError(f"맵 지형 파일이 없어: {data_root / 'MAP' / filename}")
            continue
        output_files[f"Data/MAP/{source.name}"] = source.read_bytes()
        manifest["map_units"].append({
            "map_id": map_id,
            "unit_id": current_unit,
            "unit_x": x,
            "unit_z": z,
            "length": source.stat().st_size,
        })

    packed_npc = ((map_id & 0xFFFF) << 16) | unit_id
    expected_npc = f"TNPC{packed_npc:08X}.tcd"
    for filename in ("TMAP.tcd", "TNODE.tcd", "TMon.tcd", expected_npc):
        source = find_ci(tcd_root, filename)
        if source:
            output_files[f"Tcd/{source.name}"] = source.read_bytes()

    manifest["map_id"] = map_id
    manifest["unit_id"] = unit_id
    manifest["unit_x"] = unit_x
    manifest["unit_z"] = unit_z
    output_files["manifest.json"] = json.dumps(
        manifest, ensure_ascii=False, indent=2
    ).encode("utf-8")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in sorted(output_files.items()):
            archive.writestr(name, content)

    print(f"샘플 저장 완료: {args.out}")
    print(f"포함 파일 수: {len(output_files)}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, SampleError, struct.error) as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(2)