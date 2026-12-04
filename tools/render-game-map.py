"""Render the opening scene with the game's orthographic camera and no HUD."""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo


SUN = np.array([.54, .75, -.38])
REFLECTION = np.array([.62, .77, .14])


def rgb(value):
    return value >> 16 & 255, value >> 8 & 255, value & 255


def smoothstep(start, end, value):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def camera_basis(offset):
    toward_eye = np.asarray(offset) / np.linalg.norm(offset)
    right = np.cross([0, 1, 0], toward_eye)
    right /= np.linalg.norm(right)
    down = np.cross(right, toward_eye)
    return np.column_stack((right, down, toward_eye))


def clip_to_map(points, limit):
    """Keep the terrain inside the playable square before projecting it."""
    for axis, sign in [(0, 1), (0, -1), (2, 1), (2, -1)]:
        if not len(points):
            break
        distances = limit - np.asarray(points)[:, axis] * sign
        if np.all(distances >= 0):
            continue
        clipped = []
        for i, end in enumerate(points):
            a, b = distances[i - 1], distances[i]
            if (a < 0) != (b < 0):
                start = points[i - 1]
                clipped.append(start + (end - start) * a / (a - b))
            if b >= 0:
                clipped.append(end)
        points = clipped
    return np.asarray(points)


def triangle_visibility(points, depth):
    a, b, c = points
    u, v = b - a, c - a
    area = u[0] * v[1] - u[1] * v[0]
    if abs(area) < 1e-6:
        return
    left, top = np.maximum(0, np.floor(points[:, :2].min(axis=0)).astype(int))
    right, bottom = np.minimum(depth.shape[::-1], np.ceil(points[:, :2].max(axis=0)).astype(int))
    if right <= left or bottom <= top:
        return
    for row in range(top, bottom, 128):
        end = min(row + 128, bottom)
        yy, xx = np.ogrid[row:end, left:right]
        x, y = xx + .5 - a[0], yy + .5 - a[1]
        w1 = (x * v[1] - y * v[0]) / area
        w2 = (u[0] * y - u[1] * x) / area
        w0 = 1 - w1 - w2
        distance = a[2] + w1 * u[2] + w2 * v[2]
        region = depth[row:end, left:right]
        mask = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6) & (distance > region)
        region[mask] = distance[mask]
        yield np.s_[row:end, left:right], mask, w0, w1, w2


def paint_ground(image, mesh, basis, offset, scale, limit):
    vertices = np.asarray(mesh["positions"]).reshape(-1, 3)
    faces = np.asarray(mesh["indices"]).reshape(-1, 3)
    normals = np.asarray(mesh["normals"]).reshape(-1, 3)
    colors = np.rint(255 * np.asarray(mesh["colors"]).reshape(-1, 4)[:, :3]).astype(np.uint8)
    pixels = np.array(image)
    depth = np.full(pixels.shape[:2], -np.inf, dtype=np.float32)
    for face in faces[normals[faces[:, 0]] @ basis[:, 2] > 1e-6]:
        points = clip_to_map(vertices[face], limit)
        if len(points) < 3:
            continue
        projected = points @ basis
        projected[:, :2] = projected[:, :2] * scale + offset
        for i in range(1, len(projected) - 1):
            for region, visible, *_ in triangle_visibility(projected[[0, i, i + 1]], depth):
                pixels[region][visible] = colors[face[0]]
    image.paste(Image.fromarray(pixels))
    return depth


def paint_shadows(image, shadows, basis, offset, scale):
    for corners, box_shape, opacity in shadows:
        points = np.asarray(corners).reshape(4, 3) @ basis[:, :2] * scale + offset
        left, top = np.floor(points.min(axis=0)).astype(int)
        right, bottom = np.ceil(points.max(axis=0)).astype(int)
        yy, xx = np.ogrid[top:bottom, left:right]
        origin = points.mean(axis=0)
        side = (points[3] - points[0]) * .5
        forward = (points[1] - points[0]) * .5
        uv = np.linalg.inv(np.column_stack((side, forward)))
        x = np.abs((xx + .5 - origin[0]) * uv[0, 0] + (yy + .5 - origin[1]) * uv[0, 1])
        y = np.abs((xx + .5 - origin[0]) * uv[1, 0] + (yy + .5 - origin[1]) * uv[1, 1])
        shape = np.maximum(x, y) + np.minimum(x, y) * .22 if box_shape else np.hypot(x, y)
        mask = np.rint(255 * opacity * (1 - smoothstep(.46, 1., shape))).astype(np.uint8)
        image.paste((36, 48, 59), (left, top, right, bottom), Image.fromarray(mask))


def paint_hole(image, data, basis, offset, scale):
    radius = data["hole"]["radius"]
    accent = data["hole"]["rim"] or np.asarray(rgb(data["accent"])) / 255
    x, z = data["start"]
    center = np.array([x, 0, z]) @ basis[:, :2] * scale + offset
    width = .025 + radius * .017
    view_scale = np.array([1, basis[1, 2]]) * scale
    half_span = (radius + width * 3.2) * view_scale
    left, top = np.floor(center - half_span).astype(int)
    right, bottom = np.ceil(center + half_span).astype(int)
    yy, xx = np.ogrid[top:bottom, left:right]
    edge = np.hypot((xx + .5 - center[0]) / view_scale[0],
                    (yy + .5 - center[1]) / view_scale[1]) - radius
    outer = 1 - smoothstep(width, width * 3.2, edge)
    rim = ((1 - smoothstep(0, width, edge)) * .67)[..., None]
    ground = np.asarray(image.crop((left, top, right, bottom)), dtype=np.float32)
    shaded = ground * (1 - outer[..., None] * .26)
    surface = shaded * (1 - rim) + np.asarray(accent) * 255 * rim
    surface[edge < 0] = rgb(0x142329)
    image.paste(Image.fromarray(np.rint(surface).astype(np.uint8)), (left, top))


def raster_model(mesh, yaw, basis, scale):
    """Cache a model's color and relative depth at the export scale."""
    cos, sin = np.cos(yaw), np.sin(yaw)
    rotation = np.array([[cos, 0, sin], [0, 1, 0], [-sin, 0, cos]])
    world = np.asarray(mesh["positions"]).reshape(-1, 3) @ rotation.T
    projected = world @ basis
    projected[:, :2] *= scale
    origin = np.floor(projected[:, :2].min(axis=0)).astype(int)
    projected[:, :2] -= origin
    width, height = np.ceil(projected[:, :2].max(axis=0)).astype(int) + 1
    depth = np.full((height, width), -np.inf, dtype=np.float32)
    image = np.zeros((height, width, 3), dtype=np.uint8)
    faces = np.asarray(mesh["indices"]).reshape(-1, 3)
    normal = np.asarray(mesh["normals"]).reshape(-1, 3)[faces[:, 0]] @ rotation.T
    color = np.asarray(mesh["colors"]).reshape(-1, 4)[faces[:, 0], :3]
    uv = np.asarray(mesh["uvs"]).reshape(-1, 2)
    light = np.maximum(0, normal @ SUN)
    lit = color * ([.70, .75, .82] + light[:, None] * [.40, .35, .27])
    reflect = smoothstep(.38, .92, normal @ REFLECTION)
    sky = [.46, .67, .80] + reflect[:, None] * [.22, .15, .11]
    for index in np.flatnonzero(normal @ basis[:, 2] > 1e-6):
        face = faces[index]
        for region, mask, w0, w1, w2 in triangle_visibility(projected[face], depth):
            shade = lit[index]
            surface, _ = uv[face[0]]
            if surface > 1.5:
                t = w0 * uv[face[0], 1] + w1 * uv[face[1], 1] + w2 * uv[face[2], 1]
                t = t[mask, None]
                if surface > 2.5:
                    tint = .14 + .46 * smoothstep(.05, .98, t)
                    shade = shade * [.80, .93, 1.06] * (1 - tint) + sky[index] * tint
                else:
                    sheen = (.06 + .20 * reflect[index]) * (.38 + .62 * t)
                    shade = shade * (1 - sheen) + np.array([1., .96, .86]) * sheen
            image[region][mask] = np.rint(np.clip(shade, 0, 1) * 255).astype(np.uint8)
    return origin, depth, Image.fromarray(image)


def render(data, output):
    camera = data["camera"]
    basis = camera_basis(camera["offset"])
    scale = camera["viewport"][1] / (2 * camera["halfHeight"])
    limit = data["limit"]
    corners = np.asarray([[x, 0, z] for x in (-limit, limit) for z in (-limit, limit)])
    projected = corners @ basis[:, :2] * scale
    lower, upper = projected.min(axis=0), projected.max(axis=0)
    models = {}
    placements = []
    for key, x, z, yaw, y in data["objects"]:
        tag = key, round(yaw, 7)
        if tag not in models:
            models[tag] = raster_model(data["meshes"][key], yaw, basis, scale)
        origin, depth, sprite = models[tag]
        position = np.array([x, y, z]) @ basis
        corner = np.rint(position[:2] * scale).astype(int) + origin
        lower = np.minimum(lower, corner)
        upper = np.maximum(upper, corner + sprite.size)
        placements.append((corner, position[2], depth, sprite))

    offset = 48 - np.floor(lower).astype(int)
    width, height = np.ceil(upper).astype(int) + offset + 48
    image = Image.new("RGB", (width, height), rgb(data["sky"]))
    scene_depth = paint_ground(image, data["terrain"], basis, offset, scale, limit)
    paint_shadows(image, data["shadows"], basis, offset, scale)
    paint_hole(image, data, basis, offset, scale)
    for corner, distance, model_depth, sprite in placements:
        left, top = corner + offset
        right, bottom = left + sprite.width, top + sprite.height
        region = scene_depth[top:bottom, left:right]
        depth = model_depth + distance
        visible = depth > region
        if np.any(visible):
            region[visible] = depth[visible]
            mask = Image.fromarray(visible.astype(np.uint8) * 255)
            image.paste(sprite, (left, top), mask)

    metadata = PngInfo()
    metadata.add_itxt("Title", data["name"])
    metadata.add_text("MapID", data["id"])
    metadata.add_text("View", "Game camera, initial orthographic zoom")
    metadata.add_text("DesignViewport", "x".join(map(str, camera["viewport"])))
    metadata.add_text("PixelsPerMeter", f"{scale:.8f}")
    metadata.add_text("CameraOffset", ",".join(map(str, camera["offset"])))
    metadata.add_text("TargetCount", str(data["targetCount"]))
    metadata.add_text("PlayableBounds", f"[-{limit}, {limit}] x [-{limit}, {limit}] m")
    image.save(output, compress_level=3, pnginfo=metadata)


if __name__ == "__main__":
    for entry in json.load(sys.stdin.buffer):
        render(entry, Path(sys.argv[1]) / (entry["id"] + "-game.png"))
        print(f'{entry["id"]}-game: {entry["targetCount"]} targets', flush=True)
