"""Export public game charts from the local 4Story SQL Server database."""
import argparse
import base64
import datetime
from decimal import Decimal
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

import pyodbc


TABLES = {
    "monsters": "TMONSTERCHART",
    "monster_attributes": "TMONATTRCHART",
    "monster_items": "TMONITEMCHART",
    "skills": "TSKILLCHART",
    "skill_data": "TSKILLDATA",
    "items": "TITEMCHART",
    "spawns": "TMONSPAWNCHART",
    "spawn_positions": "TSPAWNPOSCHART",
    "spawn_paths": "TSPAWNPATHCHART",
    "map_monsters": "TMAPMONCHART",
}


def encode(value):
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, (bytes, bytearray)):
        return {"base64": base64.b64encode(value).decode("ascii")}
    raise TypeError(f"Unsupported SQL value {type(value).__name__}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server", default=r".\SQLEXPRESS")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "output/server_db_data.json")
    args = parser.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    connection = pyodbc.connect(
        f"DRIVER={{ODBC Driver 17 for SQL Server}};SERVER={args.server};"
        "DATABASE=TGame_gsp;Trusted_Connection=yes;ApplicationIntent=ReadOnly", timeout=5)
    counts = {}
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.out.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            cursor = connection.cursor()
            stream.write('{\n  "database": "TGame_gsp",\n  "tables": {')
            for index, (label, table) in enumerate(TABLES.items()):
                cursor.execute(f"SELECT * FROM dbo.[{table}]")
                columns = [column[0] for column in cursor.description]
                stream.write((",\n" if index else "\n") + f'    "{label}": {{"source":"{table}","rows":[')
                count = 0
                for row in cursor:
                    stream.write(("," if count else "") + "\n      ")
                    json.dump(dict(zip(columns, row)), stream, default=encode, ensure_ascii=False,
                              allow_nan=False, separators=(",", ":"))
                    count += 1
                stream.write(f'\n    ],"count":{count}' + "}")
                counts[label] = count
            stream.write("\n  }\n}\n")
            stream.close()
            temporary.replace(args.out)
        finally:
            connection.close()
            stream.close()
            temporary.unlink(missing_ok=True)
    print(json.dumps(counts))


if __name__ == "__main__":
    main()

