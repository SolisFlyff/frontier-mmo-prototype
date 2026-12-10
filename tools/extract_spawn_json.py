# extract_spawn_json.py
# 사용:
#   py extract_spawn_json.py "C:\...\Game\Tcd" "C:\...\output\spawns.json"

import json
import sys
from pathlib import Path
import struct


class Reader:
    def __init__(self, data):
        self.data = data
        self.pos = 0

    def read(self, fmt):
        size = struct.calcsize("<" + fmt)
        end = self.pos + size
        if end > len(self.data):
            raise ValueError(f"파일 끝 초과: offset={self.pos}, need={size}")
        value = struct.unpack_from("<" + fmt, self.data, self.pos)
        self.pos = end
        return value[0] if len(value) == 1 else value

    def cstring(self):
        # MFC CArchive CString 길이 prefix
        length = self.read("B")
        if length == 0xFF:
            length = self.read("H")
            if length == 0xFFFF:
                length = self.read("I")

        if length > 1_000_000:
            raise ValueError(f"비정상 CString 길이: {length}")

        end = self.pos + length
        if end > len(self.data):
            raise ValueError("CString 데이터가 파일 끝을 초과함")

        raw = self.data[self.pos:end]
        self.pos = end

        # 4Story 클라이언트 CString은 로컬 ANSI 문자열로 우선 해석
        for encoding in ("mbcs", "cp949", "cp1252"):
            try:
                return raw.decode(encoding).rstrip("\0")
            except (UnicodeDecodeError, LookupError):
                pass
        return raw.decode("latin-1").rstrip("\0")


def parse_tnpc(path):
    data = path.read_bytes()
    r = Reader(data)
    count = r.read("H")

    records = []
    for index in range(count):
        start = r.pos

        raw_id = r.read("I")
        template_id = r.read("H")
        name = r.cstring()
        title = r.cstring()

        (
            npc_type,
            class_id,
            level,
            country_id,
            collision_type,
            can_selected,
            land,
            mode,
            draw_ghost,
            draw_mark,
            draw_name,
            house_mesh,
        ) = r.read("12B")

        house_id = r.read("I")
        menu_id = r.read("I")
        exec_id = r.read("I")
        quest_id = r.read("I")
        item_id = r.read("H")
        max_hp = r.read("I")

        # DIR, position XYZ, size XYZ, scale XYZ
        floats = r.read("10f")
        direction = floats[0]
        x, y, z = floats[1:4]
        size_x, size_y, size_z = floats[4:7]
        scale_x, scale_y, scale_z = floats[7:10]

        camp = r.read("B")

        # MAKELONG(unitID, mapID): 하위 WORD가 unitID, 상위 WORD가 mapID
        unit_id = raw_id & 0xFFFF
        map_id = (raw_id >> 16) & 0xFFFF

        records.append({
            "source": path.name,
            "record_index": index,
            "raw_id": raw_id,
            "map_id": map_id,
            "unit_id": unit_id,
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
            "flags": {
                "can_selected": can_selected,
                "land": land,
                "mode": mode,
                "draw_ghost": draw_ghost,
                "draw_mark": draw_mark,
                "draw_name": draw_name,
            },
            "house_id": house_id,
            "menu_id": menu_id,
            "exec_id": exec_id,
            "quest_id": quest_id,
            "item_id": item_id,
            "house_mesh": house_mesh,
        })

        if r.pos <= start:
            raise ValueError(f"레코드 파싱이 진행되지 않음: {path}, record={index}")

    return records


def main():
    if len(sys.argv) < 2:
        print('사용법: py extract_spawn_json.py "Game\\Tcd" ["output\\spawns.json"]')
        raise SystemExit(2)

    tcd_dir = Path(sys.argv[1])
    output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("output/spawns.json")

    if not tcd_dir.is_dir():
        raise SystemExit(f"Tcd 폴더를 찾을 수 없음: {tcd_dir}")

    files = sorted(tcd_dir.glob("TNPC*.tcd"))
    files += sorted(tcd_dir.glob("TNPC*.TCD"))
    files = sorted(set(files))

    if not files:
        raise SystemExit(f"TNPC*.tcd 파일이 없음: {tcd_dir}")

    all_records = []
    errors = []

    for path in files:
        try:
            all_records.extend(parse_tnpc(path))
        except Exception as exc:
            errors.append({"file": str(path), "error": str(exc)})

    output_path.parent.mkdir(parents=True, exist_ok=True)
    result = {
        "format": "4Dev TNPC chart extraction",
        "record_count": len(all_records),
        "records": all_records,
        "parse_errors": errors,
        "notes": [
            "좌표와 max_hp는 TNPC 레코드에서 읽음",
            "공격력은 확인한 TNPC/TMon 파서 필드에 없어 출력하지 않음",
        ],
    }
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"저장 완료: {output_path} ({len(all_records)}개 레코드)")
    if errors:
        print(f"파싱 실패 파일: {len(errors)}개 — JSON의 parse_errors 항목 확인")


if __name__ == "__main__":
    main()