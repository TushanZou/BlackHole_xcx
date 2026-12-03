"""Generate the embedded UI font from the upstream Noto Sans SC variable TTF."""

import gzip
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "unity" / "Assets"
RESOURCES = ASSETS / "Resources"


def visible_text():
    glyphs = set(range(32, 127))
    glyphs.update(ord(char) for char in "·—：，。（）≤≥")
    for script in (ASSETS / "Scripts").glob("*.cs"):
        glyphs.update(ord(char) for char in script.read_text(encoding="utf-8-sig") if ord(char) > 127)
    catalog = json.loads((RESOURCES / "Generated" / "maps.json").read_text(encoding="utf-8"))
    for choice in catalog["maps"]:
        with gzip.open(RESOURCES / "Generated" / "Maps" / (choice["id"] + ".bytes"), "rt", encoding="utf-8") as source:
            data = json.load(source)
        strings = [choice["name"], choice["detail"]]
        strings.extend(item["label"] for item in data["milestones"])
        for item in data["interactions"]:
            strings.extend(item[key] for key in ("name", "hint", "notice"))
        for target in data["targets"]:
            route = target["route"]
            if route and route["journey"] and route["journey"].get("announcement"):
                strings.append(route["journey"]["announcement"])
        glyphs.update(ord(char) for text in strings for char in text if char.isprintable())
    return glyphs


def main():
    characters = visible_text()
    if sys.argv[1:] == ["--check"]:
        font = TTFont(RESOURCES / "BlackHoleUI.ttf")
    else:
        font = TTFont(sys.argv[1], recalcTimestamp=False)
        instantiateVariableFont(font, {"wght": 450}, inplace=True)
        names = {
            1: "BlackHole UI", 2: "Regular", 3: "BlackHole UI Regular", 4: "BlackHole UI",
            6: "BlackHoleUI-Regular", 16: "BlackHole UI", 17: "Regular",
        }
        for record in font["name"].names:
            if record.nameID in names:
                record.string = names[record.nameID].encode(record.getEncoding())
        pack = subset.Subsetter()
        pack.populate(unicodes=characters)
        pack.subset(font)
        font.save(RESOURCES / "BlackHoleUI.ttf")
    missing = characters - set(font.getBestCmap())
    if missing:
        raise SystemExit("Missing UI glyphs: " + "".join(map(chr, sorted(missing))))
    print(f"Verified {len(characters)} UI glyphs")


if __name__ == "__main__":
    main()
