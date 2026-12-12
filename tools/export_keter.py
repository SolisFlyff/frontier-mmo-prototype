"""Keter market and north gate, TNPC00000401, map unit 1 + 4 * 9."""
import sys
from pathlib import Path
from convert_props_hq import props
from convert_terrain_hq import terrain

if __name__ == '__main__':
    game = Path(sys.argv[1])
    folder = Path('public/keter')
    folder.mkdir(exist_ok=True)
    terrain(game, 37, (0, 16, 384), 3072, folder / 'terrain.glb')
    props(game, folder / 'palace.glb', True, 37, (1024, 1343.99999, 4352, 4576))
    if '--palace-only' in sys.argv:
        sys.exit(0)
    props(game, folder / 'town.glb', True, 37, (1344, 1792, 4128, 4576))
