"""Render the game's ground mesh and initial object positions as a full-map PNG."""

import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo

WORLD_SCALE = 16
VIEW_SIN = .38
VIEW_COS = math.sqrt(1 - VIEW_SIN ** 2)
SUN = np.array([.54, .75, -.38])
INK = (227, 235, 231)
MUTED = (156, 172, 171)
PANEL = (26, 39, 45)
PAPER = (19, 28, 33)


def color(value):
    return ((value >> 16) & 255, (value >> 8) & 255, value & 255)


def load_font(size, bold=False):
    override = os.environ.get("BLACKHOLE_MAP_FONT")
    fonts = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    candidates = [
        override,
        fonts / ("msyhbd.ttc" if bold else "msyh.ttc"),
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    ]
    for path in candidates:
        if path and Path(path).is_file():
            return ImageFont.truetype(str(path), size)
    raise RuntimeError("Install a CJK font or point BLACKHOLE_MAP_FONT to one.")


def project(x, y, z):
    return x, z * VIEW_COS - y * VIEW_SIN


def triangles(mesh, yaw=0, ground=False):
    vertices = np.asarray(mesh["positions"]).reshape(-1, 3)
    normals = np.asarray(mesh["normals"]).reshape(-1, 3)
    faces = np.asarray(mesh["indices"]).reshape(-1, 3)
    cosine, sine = math.cos(yaw), math.sin(yaw)
    rotation = np.array([[cosine, 0, sine], [0, 1, 0], [-sine, 0, cosine]])
    vertices = vertices @ rotation.T
    directions = normals[faces[:, 0]] @ rotation.T
    rgb = np.asarray(mesh["colors"]).reshape(-1, 4)[faces[:, 0], :3]
    depth = vertices[faces].mean(axis=1) @ np.array([0, VIEW_COS, VIEW_SIN])
    if ground:
        depth = vertices[faces, 1].mean(axis=1)
    else:
        daylight = np.maximum(0, directions @ SUN)
        rgb *= np.array([.70, .75, .82]) + daylight[:, None] * np.array([.40, .35, .27])
    colors = (np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8).tolist()
    projected = np.column_stack((vertices[:, 0], vertices[:, 2] * VIEW_COS - vertices[:, 1] * VIEW_SIN))
    front = directions @ np.array([0, VIEW_COS, VIEW_SIN])
    prepared = []
    for index in np.argsort(depth, kind="stable"):
        if front[index] > 1e-6:
            prepared.append((projected[faces[index]].reshape(-1).tolist(), tuple(colors[index])))
    return prepared


def paint(draw, faces, ox, oy, scale):
    for (ax, ay, bx, by, cx, cy), fill in faces:
        draw.polygon((ox+ax*scale, oy+ay*scale, ox+bx*scale, oy+by*scale,
                      ox+cx*scale, oy+cy*scale), fill=fill)


def render(data, output):
    limit, accent = data["limit"], color(data["accent"])
    frame_pad, left, top = 82, 56, 240
    items = data["kinds"]
    columns = 3 if len(items) > 48 else 2 if len(items) > 14 else 1
    compact = columns > 1
    sidebar = 765 + max(0, columns - 2) * 335
    map_width = math.ceil(limit*2*WORLD_SCALE) + frame_pad*2
    map_height = math.ceil(limit*2*WORLD_SCALE*VIEW_COS) + frame_pad*2
    map_end = left + map_width
    legend_left = map_end + 42
    width, height = legend_left + sidebar + 56, top + map_height + 66
    image = Image.new("RGB", (width, height), PAPER)
    draw = ImageDraw.Draw(image)
    title = load_font(76, True)
    heading = load_font(42, True)
    normal = load_font(35)
    small = load_font(27)
    tiny = load_font(24)

    draw.rounded_rectangle((left, 57, left+8, 176), 4, fill=accent)
    draw.text((left+38, 49), data["name"], font=title, fill=INK)
    draw.text((left+42, 151), data["detail"], font=normal, fill=MUTED)
    draw.text((width-56, 74), f'{limit*2} × {limit*2} 米', font=heading, anchor="ra", fill=accent)
    draw.text((width-56, 136), f'{data["targetCount"]:,} 个可吞目标', font=normal, anchor="ra", fill=INK)

    # Paint into a separate viewport to clip the verge while preserving the whole playable area.
    field = Image.new("RGB", (map_width, map_height), color(data["accent"]))
    field_draw = ImageDraw.Draw(field)
    ox, oy = map_width/2, map_height/2
    paint(field_draw, triangles(data["terrain"], ground=True), ox, oy, WORLD_SCALE)
    outline = (ox-limit*WORLD_SCALE, oy-limit*WORLD_SCALE*VIEW_COS,
               ox+limit*WORLD_SCALE, oy+limit*WORLD_SCALE*VIEW_COS)
    field_draw.rectangle(outline, outline=(239, 246, 232), width=2)

    prepared = {}
    for key, x, z, yaw, y in sorted(data["objects"], key=lambda entry: entry[2]):
        yaw = round(yaw, 7)
        cache_key = key, yaw
        if cache_key not in prepared:
            prepared[cache_key] = triangles(data["meshes"][key], yaw)
        sx, sy = project(x, y, z)
        paint(field_draw, prepared[cache_key], ox+sx*WORLD_SCALE, oy+sy*WORLD_SCALE, WORLD_SCALE)

    district_font = load_font(32, True) if data.get("districts") else None
    for district in data.get("districts", []):
        sx, sy = project(district["x"], 0, district["z"])
        cx, cy = ox+sx*WORLD_SCALE, oy+sy*WORLD_SCALE
        text_width = field_draw.textlength(district["name"], font=district_font)
        left_edge = cx - text_width/2 - 22
        fill = color(district["accent"])
        if district.get("mechanism"):
            field_draw.ellipse((cx-9,cy-9,cx+9,cy+9), fill=fill, outline=PANEL, width=3)
            field_draw.line((cx,cy+7,cx,cy+19), fill=fill, width=3)
            cy += 40
        field_draw.rounded_rectangle((left_edge, cy-26, cx+text_width/2+22, cy+26),
                                     radius=13, fill=PANEL, outline=fill, width=2)
        field_draw.text((cx, cy), district["name"], font=district_font,
                        fill=fill if district.get("mechanism") else INK, anchor="mm")

    sx, sy = project(data["start"][0], 0, data["start"][1])
    sx, sy = ox+sx*WORLD_SCALE, oy+sy*WORLD_SCALE
    for radius, fill, line in [(15, (20, 30, 34), 6), (14, (250, 246, 222), 3)]:
        field_draw.ellipse((sx-radius, sy-radius, sx+radius, sy+radius), outline=fill, width=line)
    image.paste(field, (left, top))
    draw.rectangle((left, top, map_end, top+map_height), outline=(72, 92, 97), width=2)

    draw.rounded_rectangle((legend_left, top, legend_left+sidebar, top+map_height),
                           26, fill=PANEL)
    pad = legend_left + 48
    draw.text((pad, top+40), "吞噬目标", font=heading, fill=INK)
    draw.text((pad, top+104), "按所需洞口直径从小到大排列", font=small, fill=MUTED)
    draw.line((pad, top+170, legend_left+sidebar-48, top+170), fill=(65, 85, 89), width=2)

    rows = math.ceil(len(items)/columns)
    step = min(112, (map_height-443)//rows) if compact else 181
    column_stride = (sidebar-96)/columns
    for index, item in enumerate(items):
        x = pad + (index//rows)*column_stride
        y = top + 200 + (index % rows)*step
        faces = triangles(data["meshes"][item["key"]], .22)
        points = np.asarray([f[0] for f in faces]).reshape(-1, 2)
        lo, hi = points.min(axis=0), points.max(axis=0)
        scale = (58 if compact else 102) / max(hi-lo)
        cx, cy = x + (37 if compact else 68), y + (40 if compact else 72)
        paint(draw, faces, cx-(lo[0]+hi[0])*scale/2, cy-(lo[1]+hi[1])*scale/2, scale)
        label_x = x + (86 if compact else 155)
        draw.text((label_x, y+8), item["label"], font=small if compact else normal, fill=INK)
        draw.text((label_x, y+47 if compact else y+65),
                  f'{item["diameter"]:g} m   ·   {item["count"]} 件', font=tiny if compact else small, fill=MUTED)
        draw.line((x, y+step-12, x+column_stride-19, y+step-12), fill=(48, 66, 71), width=2)

    footer = top+map_height-243
    draw.ellipse((pad, footer+5, pad+25, footer+30), outline=(250, 246, 222), width=3)
    draw.text((pad+46, footer), "黑洞开局位置", font=small, fill=INK)
    bar_y = footer+91
    bar_length = 25*WORLD_SCALE
    draw.line((pad, bar_y, pad+bar_length, bar_y), fill=accent, width=4)
    for tick in (pad, pad+bar_length):
        draw.line((tick, bar_y-8, tick, bar_y+8), fill=accent, width=4)
    draw.text((pad, bar_y+18), "0", font=tiny, fill=MUTED)
    draw.text((pad+bar_length, bar_y+18), "25 m", font=tiny, fill=MUTED, anchor="ra")
    draw.text((pad, footer+161), "开局俯视图 · 移动物件显示起始位置", font=tiny, fill=MUTED)
    metadata = PngInfo()
    metadata.add_itxt("Title", data["name"])
    metadata.add_text("MapID", data["id"])
    metadata.add_text("TargetCount", str(data["targetCount"]))
    metadata.add_itxt("Interactions", " / ".join(d["name"] for d in data["districts"] if d.get("mechanism")))
    metadata.add_text("PlayableBounds", f"[-{limit}, {limit}] × [-{limit}, {limit}] m")
    image.save(output, compress_level=5, pnginfo=metadata)


if __name__ == "__main__":
    for entry in json.load(sys.stdin.buffer):
        render(entry, Path(sys.argv[1]) / (entry["id"] + ".png"))
        print(f'{entry["id"]}: {entry["targetCount"]} targets', flush=True)
