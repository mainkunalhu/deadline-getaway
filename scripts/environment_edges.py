"""Dense residential backdrops with clean brick facades and varied roofs."""
from environment_buildings import VoxelVolume, rgb, INK, CREAM, PALE, GLASS, GLOW, hvac

IRON = rgb("354b50")
RUST = rgb("956954")


def residence(variant):
    width, depth = 54, 46
    h = [70, 63, 76][variant]
    # Reserve a small forward margin for the entrance canopy and stoop.
    v = VoxelVolume(width + 8, depth + 24, h + 20)
    front = depth + 3
    walls = [rgb("986957"), rgb("b1967b"), rgb("748a80")]
    v.box(4, width + 3, 4, front, 0, h, walls[variant])
    v.box(7, width, 7, front - 3, 3, h - 2, fill=False)
    v.box(3, width + 4, 3, front + 1, 0, 4, rgb("777f79"))
    # Broad courses keep the brick clustered at the gameplay pixel scale.
    brick_colors = [rgb(c) for c in ["a57460", "b3846b", "986957"]] if variant == 0 else [walls[variant], rgb("a4937c") if variant == 1 else rgb("87978a")]
    for side in ["front", "back", "left", "right"]:
        length = width if side in ["front", "back"] else depth
        for row, z in enumerate(range(7, h - 3, 5)):
            for a in range(5 - (row % 2) * 4, length, 10):
                lo, hi = max(5, a), min(length + 2, a + 8)
                tint = brick_colors[(row + a // 10) % len(brick_colors)]
                if side == 'front': v.box(lo, hi, front, front, z, z + 3, tint)
                elif side == 'back': v.box(lo, hi, 3, 3, z, z + 3, tint)
                elif side == 'left': v.box(3, 3, lo, hi, z, z + 3, tint)
                else: v.box(width + 4, width + 4, lo, hi, z, z + 3, tint)
    # Windows are inset into frames on all four actual wall faces.
    for floor, z in enumerate([10, 31, 52]):
        for column, x in enumerate([10, 27, 44]):
            for y in [3, front + 1]:
                v.box(x - 1, x + 8, y, y + 1, z - 1, z + 11, CREAM)
                v.box(x, x + 7, y + 1, y + 2, z, z + 9, INK)
                lit = (floor + column + variant) % 3 == 0
                v.box(x + 1, x + 6, y + 2, y + 2, z + 1, z + 8, GLOW if lit else GLASS, emissive=lit)
                v.box(x + 3, x + 3, y + 2, y + 2, z, z + 9, rgb("9da896"))
                v.box(x - 2, x + 9, y + 1, y + 3, z - 2, z - 1, PALE)
        for x in [3, width + 4]:
            for column, y in enumerate([11, 30]):
                v.box(x, x + 1, y - 1, y + 9, z - 1, z + 11, CREAM)
                v.box(x + 1, x + 2, y, y + 8, z, z + 9, GLASS)
                if (floor + column + variant) % 3 == 1:
                    v.box(x + 2, x + 2, y + 1, y + 7, z + 1, z + 8, GLOW, emissive=True)
    # Stone door surround, front stoop, iron handrails and a small porch canopy.
    v.box(23, 37, front + 1, front + 3, 5, 21, PALE)
    v.box(26, 34, front + 3, front + 4, 5, 19, rgb("36545a"))
    v.box(27, 33, front + 4, front + 4, 15, 18, GLOW, emissive=True)
    for step in range(4):
        v.box(23, 37, front + 3, front + 11 - step * 2, step, step + 1, rgb("92998b"))
    for x in [22, 38]:
        v.tube((x, front + 3, 10), (x, front + 12, 6), .65, IRON)
    v.box(21, 39, front + 1, front + 7, 22, 23, rgb("576f6c"))
    # Roof silhouettes vary: heavy cornice, mansard, and utility housing.
    v.box(2, width + 5, 2, front + 2, h, h + 2, CREAM)
    v.box(5, width + 2, 5, front - 1, h + 3, h + 3, rgb("4d6268"))
    for x in [3, width + 4]: v.box(x, x + 1, 3, front + 1, h + 3, h + 6, rgb("9b9d89"))
    for y in [3, front + 1]: v.box(3, width + 4, y, y + 1, h + 3, h + 6, rgb("9b9d89"))
    if variant == 1:
        for x in range(5, width + 2):
            rise = min(x - 5, width + 1 - x) // 3
            v.box(x, x, 5, front - 1, h + 3, h + 4 + rise, rgb("5f777d") if x % 4 else rgb("7d9391"))
    else:
        hvac(v, 12, 13, h + 4)
        v.box(35, 48, 9, 25, h + 4, h + (14 if variant == 2 else 9), walls[variant])
        v.box(33, 50, 8, 27, h + (15 if variant == 2 else 10), h + (16 if variant == 2 else 11), rgb("536a72"))
    v.box(9, 14, 32, 38, h + 3, h + 14, RUST)
    v.box(8, 15, 31, 39, h + 15, h + 16, PALE)
    # Retain the existing origin and lot scale when exporting the simpler facade.
    expanded = VoxelVolume(v.W, v.L + 16, v.H)
    for channel in ["occ", "rgb", "emi", "mat"]:
        getattr(expanded, channel)[:, 16:16 + v.L] = getattr(v, channel)
    return dict(volume=expanded, footprint=[width, depth + 32], wallHeight=h)


def buildings():
    return {f"building_{name}": residence(i) for i, name in enumerate(["tenement", "brownstone", "walkup"])}
