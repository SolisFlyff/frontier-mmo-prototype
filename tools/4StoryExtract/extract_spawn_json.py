#!/usr/bin/env python3
"""Export 4Dev TMon, TMAP, TNODE, and TNPC charts to JSON."""

import argparse
import json
import re
import struct
import sys
from pathlib import Path


class ParseError(Exception):
    pass


class Reader:
    def __init__(self, data, label):
        self.data = data
        self.pos = 0
        self.label = label

    def read(self, size):
        if size < 0 or self.pos + size > len(self.data):
            raise ParseError(
                f"{self.label}: 파일 끝에서 읽기 실패 "
                f"(offset=0x{self.pos:X}, size={size})"
            )
        value = self.data[self.pos:self.pos + size]
        self.pos += size
        return value

    def unpack(self, fmt):
        return struct.unpack(fmt, self.read(struct.calcsize(fmt)))

    def u8(self):
        return self.unpack("<B")[0]

    def u16(self):
        return self.unpack("<H")[0]

    def u32(self):
        return self.unpack("<I")[0]

    def f32(self):
        return self.unpack("<f")[0]

    def cstring(self):
        # MFC CArchive CString 길이 표기:
        # BYTE, 또는 FF + WORD, 또는 FF + FFFF/FFFE + DWORD
        first = self.u8()
        is_unicode = False

        if first != 0xFF:
            length = first
        else:
            marker = self.u16()
            if marker == 0xFFFE:
                is_unicode = True
                length = self.u32()
            elif marker == 0xFFFF:
                length = self.u32()
            else:
                length = marker

        if length > 1_000_000:
            raise ParseError(f"{self.label}: 비정상적인 문자열 길이 {length}")

        raw = self.read(length * (2 if is_unicode else 1))
        encoding = "utf-16le" if is_unicode else "cp949"
        return raw.decode(encoding, errors="replace").rstrip("\0")


def parse_tnpc(path, map_id, unit_id):
    r = Reader(path.read_bytes(), str(path))
    count = r.u16()
    if count > 20_000:
        raise ParseError(f"{path}: 비정상적인 TNPC 레코드 수 {count}")

    records = []
    for _ in range(count):
        npc_id = r.u32()
        template_id = r.u16()
        name = r.cstring()
        title = r.cstring()

        (
            npc_type, class_id, level, country_id, collision_type,
            can_selected, land, mode, draw_ghost, draw_mark,
            draw_name, house_mesh
        ) = r.unpack("<12B")

        house_id, menu_id, exec_id, quest_id = r.unpack("<4I")
        item_id = r.u16()
        max_hp = r.u32()

        (
            direction, x, y, z,
            size_x, size_y, size_z,
            scale_x, scale_y, scale_z
        ) = r.unpack("<10f")

        camp = r.u8()

        records.append({
            "id": npc_id,
            "template_id": template_id,
            "name": name,
            "title": title,
            "npc_type": npc_type,
            "class_id": class_id,
            "level": level,
            "country_id": country_id,
            "max_hp": max_hp,
            "position": {"x": x, "y": y, "z": z},
            "direction": direction,
            "size": {"x": size_x, "y": size_y, "z": size_z},
            "scale": {"x": scale_x, "y": scale_y, "z": scale_z},
            "camp": camp,
            "item_id": item_id,
            "house_id": house_id,
            "exec_id": exec_id,
            "quest_id": quest_id,
            "collision_type": collision_type,
            "can_be_selected": bool(can_selected),
            "land": bool(land),
            "mode": mode,
            "draw_ghost": bool(draw_ghost),
            "draw_mark": bool(draw_mark),
            "draw_name": bool(draw_name),
            "house_mesh": bool(house_mesh),
            "map_id": map_id,
            "unit_id": unit_id,
            "unit_x": unit_id & 0xFF,
            "unit_z": (unit_id >> 8) & 0xFF,
        })

    if len(r.data) - r.pos > 8:
        raise ParseError(f"{path}: 레코드 뒤에 예상하지 못한 데이터가 남음")
    return records


def parse_tnode(path):
    r = Reader(path.read_bytes(), str(path))
    count = r.u16()
    if count > 50_000:
        raise ParseError(f"{path}: 비정상적인 TNODE 레코드 수 {count}")

    nodes = []
    for _ in range(count):
        map_id, node_id = r.u32(), r.u32()
        x, y, z = r.unpack("<3f")
        nodes.append({
            "map_id": map_id,
            "node_id": node_id,
            "position": {"x": x, "y": y, "z": z},
        })

    if r.pos != len(r.data):
        raise ParseError(f"{path}: TNODE 끝에 예상하지 못한 데이터가 남음")
    return nodes


def parse_tmap(path):
    r = Reader(path.read_bytes(), str(path))
    count = r.u16()
    if count > 10_000:
        raise ParseError(f"{path}: 비정상적인 TMAP 레코드 수 {count}")

    maps = []
    for _ in range(count):
        chart_map_id = r.u32()
        map_id = r.u32()
        sx, sy, sz = r.unpack("<3f")
        px, py, pz = r.unpack("<3f")
        rx, ry, rz = r.unpack("<3f")
        dungeon, npc_call = r.unpack("<2B")

        maps.append({
            "chart_map_id": chart_map_id,
            "map_id": map_id,
            "scale": {"x": sx, "y": sy, "z": sz},
            "position": {"x": px, "y": py, "z": pz},
            "rotation": {"x": rx, "y": ry, "z": rz},
            "is_dungeon": bool(dungeon),
            "npc_call": bool(npc_call),
        })

    if r.pos != len(r.data):
        raise ParseError(f"{path}: TMAP 끝에 예상하지 못한 데이터가 남음")
    return maps


def parse_tmon_with_slot_count(path, equipment_slots):
    """Parse one TMon.tcd using CTChart::InitTMONTEMP field order."""
    r = Reader(path.read_bytes(), str(path))
    count = r.u16()
    if count > 20_000:
        raise ParseError(f"{path}: 비정상적인 TMon 레코드 수 {count}")

    monsters = []
    for _ in range(count):
        mon_id = r.u16()
        kind = r.u16()
        title = r.cstring()
        name = r.cstring()
        lb, lost, ab = r.unpack("<3f")
        object_id = r.u32()

        equipment_ids = [r.u16() for _ in range(equipment_slots)]
        skills = [r.u16() for _ in range(4)]

        flags = list(r.read(8))
        menu_id = r.u32()
        size, sx, sy, sz = r.unpack("<4f")

        r.u8()             # unused BYTE
        r.u16()            # unknown WORD
        r.u32()            # unused DWORD
        r.u16()            # unknown WORD
        r.u16()            # unknown WORD
        spawn_sfx = r.u16()
        r.u8()             # unused BYTE
        despawn_sfx = r.u16()
        spawn_sound = r.u32()
        face_icon = r.u16()
        can_detect_hidden = r.u8()
        sliding_when_die = r.u8()
        draw_name_when_die = r.u8()
        r.u32()            # unused DWORD
        r.u16()            # unknown WORD
        pet_size = r.f32()

        monsters.append({
            "monster_id": mon_id,
            "name": name,
            "title": title,
            "kind": kind,
            "object_id": object_id,
            "equipment_ids": equipment_ids,
            "skill_ids": skills,
            "source_fields": {
                "m_fLB": lb,
                "m_fLOST": lost,
                "m_fAB": ab,
            },
            "size": size,
            "scale": {"x": sx, "y": sy, "z": sz},
            "can_be_selected": bool(flags[1]),
            "can_fly": bool(flags[2]),
            "can_attack": bool(flags[3]),
            "can_tame": bool(flags[5]),
            "menu_id": menu_id,
            "spawn_sfx": spawn_sfx,
            "despawn_sfx": despawn_sfx,
            "spawn_sound": spawn_sound,
            "face_icon": face_icon,
            "can_detect_hidden_player": bool(can_detect_hidden),
            "sliding_when_die": bool(sliding_when_die),
            "draw_name_when_die": bool(draw_name_when_die),
            "pet_size": pet_size,
        })

    if r.pos != len(r.data):
        raise ParseError(
            f"{path}: 장비 슬롯 수 {equipment_slots}로 파싱했지만 "
            f"{len(r.data) - r.pos}바이트가 남음"
        )
    return monsters


def parse_tmon(path, slots_arg):
    # ES_COUNT는 공유된 TChartType.h에 직접 정의되어 있지 않아,
    # 레코드가 파일 끝과 정확히 맞는 슬롯 수를 찾아 사용한다.
    candidates = [slots_arg] if slots_arg is not None else range(0, 65)
    errors = []
    for slots in candidates:
        try:
            return parse_tmon_with_slot_count(path, slots), slots
        except (ParseError, struct.error) as exc:
            errors.append(str(exc))
    raise ParseError(
        f"{path}: TMon 파싱에 맞는 ES_COUNT를 찾지 못함. "
        f"--equipment-slots 값으로 지정해 봐. 마지막 오류: {errors[-1]}"
    )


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


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tcd", required=True, type=Path, help="클라이언트 Tcd 폴더")
    ap.add_argument("--out", type=Path, default=Path("4dev-spawns.json"))
    ap.add_argument("--map-id", type=lambda x: int(x, 0), help="맵 ID 필터 (예: 10 또는 0xA)")
    ap.add_argument("--equipment-slots", type=int, help="TMon의 ES_COUNT를 직접 지정")
    args = ap.parse_args()

    if not args.tcd.is_dir():
        ap.error(f"Tcd 폴더가 없어: {args.tcd}")

    tmon_path = find_ci(args.tcd, "TMon.tcd")
    tmap_path = find_ci(args.tcd, "TMAP.tcd")
    tnode_path = find_ci(args.tcd, "TNODE.tcd")

    monsters, slots = ([], None)
    if tmon_path:
        monsters, slots = parse_tmon(tmon_path, args.equipment_slots)

    maps = parse_tmap(tmap_path) if tmap_path else []
    nodes = parse_tnode(tnode_path) if tnode_path else []

    npc_paths = sorted(
        p for p in args.tcd.iterdir()
        if p.is_file() and re.fullmatch(r"TNPC[0-9A-Fa-f]{8}\.tcd", p.name, re.I)
    )
    if not npc_paths:
        ap.error(f"TNPCxxxxxxxx.tcd 파일을 찾지 못했어: {args.tcd}")

    spawn_charts = []
    for path in npc_paths:
        packed = int(path.stem[4:], 16)
        # TClientMAP.cpp: MAKELONG(wUnitID, m_wMapID)
        map_id = (packed >> 16) & 0xFFFF
        unit_id = packed & 0xFFFF

        if args.map_id is not None and map_id != args.map_id:
            continue

        spawns = parse_tnpc(path, map_id, unit_id)
        spawn_charts.append({
            "map_id": map_id,
            "unit_id": unit_id,
            "unit_x": unit_id & 0xFF,
            "unit_z": (unit_id >> 8) & 0xFF,
            "source": path.name,
            "spawns": spawns,
        })

    found_map_ids = {c["map_id"] for c in spawn_charts}
    result = {
        "format": "4dev-spawn-json-v1",
        "equipment_slots_detected": slots,
        "maps": [
            m for m in maps
            if not found_map_ids
            or m["map_id"] in found_map_ids
            or m["chart_map_id"] in found_map_ids
        ],
        "nodes": [n for n in nodes if not found_map_ids or n["map_id"] in found_map_ids],
        "monsters": monsters,
        "spawn_charts": spawn_charts,
        "notes": [
            "TNPC records provide max_hp and world position X/Y/Z.",
            "TMon.tcd provides template/object/skill fields, but no direct attack-power field.",
            "Server combat attributes such as attack power require the matching server attribute chart/DB.",
            "TNPC chart units are those with spawn files; they are not a complete terrain-unit list.",
        ],
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"저장 완료: {args.out} / 스폰 차트 {len(spawn_charts)}개")
    print(f"몬스터 템플릿 {len(monsters)}개 / TMon 장비 슬롯 수 {slots}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ParseError, struct.error) as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(2)