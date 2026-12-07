"""Export the city's sculpted sprite stacks and their depth-tested voxel meshes.

The source volumes come from the supplied sprite-stacking toolkit. Mesh export
merges adjacent exposed faces with matching color and emission into rectangles.
The preview uses those same faces and an orthographic software depth buffer.
"""
from pathlib import Path
import importlib.util
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "sprite-stacking/skills/sprite-stacking/scripts"))
from articulate import export_part

OUTPUT = ROOT / "public/assets"


def load_models(module_name, factory_name):
    source = Path(__file__).with_name(f"{module_name}.py")
    if not source.exists():
        raise SystemExit(f"Missing source sculpture module: {source}")
    spec = importlib.util.spec_from_file_location(module_name, source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return getattr(module, factory_name)()


def greedy_mesh(volume):
    """Return world-axis geometry and source-axis quads for the contact sheet."""
    occupied = volume.occ.transpose(2, 1, 0)
    colors = volume.rgb.transpose(2, 1, 0, 3).astype(np.uint32)
    emission = volume.emi.transpose(2, 1, 0).astype(np.uint32)
    packed = (colors[..., 0] << 16) | (colors[..., 1] << 8) | colors[..., 2] | (emission << 24)
    packed = packed + 1
    positions, normals, vertex_colors, emissive, indices = [], [], [], [], []
    preview_faces = []
    dimensions = (volume.W, volume.L, volume.H)
    for axis in range(3):
        u_axis, v_axis = (axis + 1) % 3, (axis + 2) % 3
        for sign in (-1, 1):
            source_normal = [0, 0, 0]
            source_normal[axis] = sign
            normal = [source_normal[0], source_normal[2], source_normal[1]]
            for layer in range(dimensions[axis]):
                selector = [slice(None)] * 3
                selector[axis] = layer
                solid = occupied[tuple(selector)]
                exposed = solid.copy()
                if 0 <= layer + sign < dimensions[axis]:
                    selector[axis] = layer + sign
                    exposed &= ~occupied[tuple(selector)]
                if not exposed.any():
                    continue
                selector[axis] = layer
                plane_values = packed[tuple(selector)]
                # Array slicing retains the two original axes in ascending order.
                remaining_axes = [a for a in range(3) if a != axis]
                order = (remaining_axes.index(v_axis), remaining_axes.index(u_axis))
                mask = np.where(exposed, plane_values, 0).transpose(order).copy()
                rows, columns = mask.shape
                for row in range(rows):
                    column = 0
                    while column < columns:
                        value = int(mask[row, column])
                        if not value:
                            column += 1
                            continue
                        width = 1
                        while column + width < columns and mask[row, column + width] == value:
                            width += 1
                        height = 1
                        while row + height < rows and np.all(mask[row + height, column:column + width] == value):
                            height += 1
                        mask[row:row + height, column:column + width] = 0
                        origin = [0, 0, 0]
                        origin[axis] = layer + (sign > 0)
                        origin[u_axis] = column
                        origin[v_axis] = row
                        corners = []
                        for du, dv in ((0, 0), (width, 0), (width, height), (0, height)):
                            point = origin.copy()
                            point[u_axis] += du
                            point[v_axis] += dv
                            corners.append(point)
                        raw_color = value - 1
                        color = ((raw_color >> 16) & 255, (raw_color >> 8) & 255, raw_color & 255)
                        glow = (raw_color >> 24) & 1
                        base = len(positions) // 3
                        for x, y, z in corners:
                            positions.extend((x - volume.W / 2, z, y - volume.L / 2))
                            normals.extend(normal)
                            vertex_colors.extend(color)
                            emissive.append(glow)
                        winding = (0, 2, 1, 0, 3, 2) if sign > 0 else (0, 1, 2, 0, 2, 3)
                        indices.extend(base + offset for offset in winding)
                        preview_faces.append((corners, source_normal, color, glow))
                        column += width
    return {
        "positions": positions, "normals": normals, "colors": vertex_colors,
        "emissive": emissive, "indices": indices,
    }, preview_faces


def render_preview(volume, faces, angle, width=240, height=216):
    """Rasterize actual face triangles at native pixel scale with opaque depth."""
    ca, sa = math.cos(angle), math.sin(angle)
    projected = []
    for corners, normal, color, glow in faces:
        depth_normal = normal[0] * sa + normal[1] * ca
        if depth_normal * 0.82 + normal[2] * 0.57 <= 0:
            continue
        points = np.array(corners, dtype=float)
        xx = points[:, 0] - volume.W / 2
        yy = points[:, 1] - volume.L / 2
        zz = points[:, 2]
        horizontal = xx * ca - yy * sa
        horizontal_depth = xx * sa + yy * ca
        screen_y = horizontal_depth * 0.57 - zz * 0.82
        depth = horizontal_depth * 0.82 + zz * 0.57
        # Broad coherent facet lighting, with the source's emissive channel intact.
        light = 0.76 + max(0, normal[0] * -0.35 + normal[1] * 0.2 + normal[2] * 0.7) * 0.4
        if glow:
            light = 1.18
        shade = np.clip(np.array(color) * light, 0, 255).astype(np.uint8)
        projected.append((np.column_stack((horizontal, screen_y, depth)), shade))
    points = np.concatenate([face[0] for face in projected])
    low, high = points[:, :2].min(axis=0), points[:, :2].max(axis=0)
    extent = np.maximum(high - low, 1)
    scale = min(1.6, (width - 24) / extent[0], (height - 24) / extent[1])
    offset = np.array((width / 2, height / 2)) - (low + high) * scale / 2
    pixels = np.zeros((height, width, 4), dtype=np.uint8)
    zbuffer = np.full((height, width), -np.inf)
    for points, shade in projected:
        points[:, :2] = points[:, :2] * scale + offset
        for triangle in ((0, 1, 2), (0, 2, 3)):
            a, b, c = points[list(triangle)]
            x0 = max(0, int(np.floor(min(a[0], b[0], c[0]))))
            y0 = max(0, int(np.floor(min(a[1], b[1], c[1]))))
            x1 = min(width - 1, int(np.ceil(max(a[0], b[0], c[0]))))
            y1 = min(height - 1, int(np.ceil(max(a[1], b[1], c[1]))))
            determinant = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(determinant) < 1e-9:
                continue
            xx, yy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            wa = ((b[1] - c[1]) * (xx - c[0]) + (c[0] - b[0]) * (yy - c[1])) / determinant
            wb = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / determinant
            wc = 1 - wa - wb
            depth = wa * a[2] + wb * b[2] + wc * c[2]
            target_depth = zbuffer[y0:y1 + 1, x0:x1 + 1]
            inside = (wa >= -1e-7) & (wb >= -1e-7) & (wc >= -1e-7) & (depth > target_depth)
            target_depth[inside] = depth[inside]
            target = pixels[y0:y1 + 1, x0:x1 + 1]
            target[inside, :3] = shade
            target[inside, 3] = 255
    return Image.fromarray(pixels)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    sources = {**load_models("environment_buildings", "buildings"), **load_models("environment_edges", "buildings"), **load_models("environment_props", "props")}
    manifest = {}
    tile_width, tile_height = 500, 242
    sheet = Image.new("RGB", (tile_width * 3, tile_height * math.ceil(len(sources) / 3)), "#17212b")
    draw = ImageDraw.Draw(sheet)
    for index, (name, source) in enumerate(sources.items()):
        volume = source["volume"]
        geometry, faces = greedy_mesh(volume)
        stack = export_part(volume, OUTPUT / "stacks", name, export_normals=False)
        manifest[name] = {
            **geometry,
            **{key: value for key, value in source.items() if key != "volume"},
            "dimensions": [volume.W, volume.L, volume.H],
            "stack": stack,
        }
        column, row = index % 3, index // 3
        left, top = column * tile_width, row * tile_height
        draw.text((left + 12, top + 8), name, fill="#d8e6cf")
        for view, angle in enumerate((math.pi / 4, math.pi * 3 / 4)):
            image = render_preview(volume, faces, angle)
            sheet.paste(image, (left + 8 + view * 244, top + 23), image)
        print(f'{name}: {int(volume.occ.sum())} voxels, {len(geometry["indices"]) // 3} triangles', flush=True)
    (OUTPUT / "environment.json").write_text(json.dumps(manifest, separators=(",", ":")))
    sheet.save(OUTPUT / "environment-check.png")
    # Keep a compact, reviewable contact sheet of the expansion alongside the
    # complete asset catalog. These are exact same-face previews, not mockups.
    expansion = [name for name in sources if name in {
        "building_rowhouse", "building_corner_shop", "building_laundromat",
        "building_noodle", "building_pharmacy", "building_arcade", "building_bakery",
        "building_harbor", "building_lighthouse", "building_pier_shed",
        "boat_fishing", "buoy", "umbrella", "hydrant", "newsbox", "bollard", "fishing_net",
    }]
    overview = Image.new("RGB", (tile_width * 3, tile_height * math.ceil(len(expansion) / 3)), "#17212b")
    names = list(sources)
    for index, name in enumerate(expansion):
        source_index = names.index(name)
        left, top = (source_index % 3) * tile_width, (source_index // 3) * tile_height
        overview.paste(sheet.crop((left, top, left + tile_width, top + tile_height)),
                       ((index % 3) * tile_width, (index // 3) * tile_height))
    overview.save(OUTPUT / "coastal-expansion-check.png")
    edge_names = ["building_tenement", "building_brownstone", "building_walkup"]
    edge_sheet = Image.new("RGB", (tile_width * 3, tile_height), "#17212b")
    for index, name in enumerate(edge_names):
        source_index = names.index(name)
        left, top = (source_index % 3) * tile_width, (source_index // 3) * tile_height
        edge_sheet.paste(sheet.crop((left, top, left + tile_width, top + tile_height)), (index * tile_width, 0))
    edge_sheet.save(OUTPUT / "residential-edge-check.png")
    print(f"Wrote {len(manifest)} environment models and their sprite stacks", flush=True)


if __name__ == "__main__":
    main()
