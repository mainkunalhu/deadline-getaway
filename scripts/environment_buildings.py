"""City architecture sculpted with the supplied sprite-stacking VoxelVolume tools.

Source x/y are the footprint and source z points up. The facade faces +y. Each
model carries its wall dimensions so the renderer can fit the existing city lots.
"""
from pathlib import Path
import math
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "sprite-stacking/skills/sprite-stacking/scripts"))
from articulate import VoxelVolume, MAT_SATIN, MAT_CHROME, MAT_GLASS


def rgb(value):
    return tuple(bytes.fromhex(value))


INK = rgb("293342")
MORTAR = rgb("6e5155")
CREAM = rgb("d3c7a3")
PALE = rgb("eee0b8")
METAL = rgb("5e7881")
GLASS = rgb("42697a")
GLOW = rgb("f0c985")
ROOF = rgb("52636b")

FONT = {
    "A": ["01110", "11011", "11011", "11111", "11011", "11011", "11011"],
    "D": ["11110", "11011", "11011", "11011", "11011", "11011", "11110"],
    "E": ["11111", "11000", "11000", "11110", "11000", "11000", "11111"],
    "I": ["111", "010", "010", "010", "010", "010", "111"],
    "L": ["11000", "11000", "11000", "11000", "11000", "11000", "11111"],
    "M": ["11011", "11111", "11111", "10101", "11011", "11011", "11011"],
    "N": ["11011", "11111", "11111", "11011", "11011", "11011", "11011"],
    "O": ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
    "P": ["11110", "11011", "11011", "11110", "11000", "11000", "11000"],
    "R": ["11110", "11011", "11011", "11110", "11100", "11010", "11011"],
    "S": ["01111", "11000", "11000", "01110", "00011", "00011", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["11011", "11011", "11011", "11011", "11011", "11011", "01110"],
    "W": ["11011", "11011", "11011", "10101", "11111", "11111", "11011"],
    "Y": ["11011", "11011", "01110", "00100", "00100", "00100", "00100"],
}
FONT.update({
    "B": ["11110", "11011", "11011", "11110", "11011", "11011", "11110"],
    "C": ["01111", "11000", "11000", "11000", "11000", "11000", "01111"],
    "F": ["11111", "11000", "11000", "11110", "11000", "11000", "11000"],
    "G": ["01111", "11000", "11000", "11011", "11011", "11011", "01111"],
    "H": ["11011", "11011", "11011", "11111", "11011", "11011", "11011"],
    "K": ["11011", "11010", "11100", "11000", "11100", "11010", "11011"],
    "V": ["11011", "11011", "11011", "11011", "11011", "01110", "00100"],
})


def sign(v, text, x, y, z, color=GLOW):
    width = sum(len(FONT[c][0]) + 1 for c in text) - 1
    left = x - width // 2
    v.box(left - 3, left + width + 2, y - 1, y, z - 2, z + 8, INK)
    v.box(left - 3, left + width + 2, y, y, z - 2, z - 2, color, emissive=True)
    for letter in text:
        glyph = FONT[letter]
        for row, bits in enumerate(glyph):
            for column, bit in enumerate(bits):
                if bit == "1":
                    v.set(left + column, y + 1, z + 6 - row, color, emissive=True)
        left += len(glyph[0]) + 1


def shell(width, depth, wall_height, wall):
    v = VoxelVolume(width + 8, depth + 8, wall_height + 23)
    x0, x1, y0, y1 = 4, width + 3, 4, depth + 3
    v.box(x0, x1, y0, y1, 0, wall_height, wall)
    v.box(x0 + 3, x1 - 3, y0 + 3, y1 - 3, 3, wall_height - 2, fill=False)
    v.box(x0 - 1, x1 + 1, y0 - 1, y1 + 1, 0, 2, rgb("6b7778"))
    v.box(x0, x1, y0, y1, 3, 4, rgb("9b9e8b"))
    return v


def facade(v, side, a0, a1, z0, z1, color, depth=1, emissive=False):
    """Paint a face without duplicating all the window/cornice designs."""
    if side == "front":
        v.box(a0, a1, v.L - 4, v.L - 4 + depth, z0, z1, color, emissive=emissive)
    elif side == "back":
        v.box(a0, a1, 3 - depth, 3, z0, z1, color, emissive=emissive)
    elif side == "right":
        v.box(v.W - 4, v.W - 4 + depth, a0, a1, z0, z1, color, emissive=emissive)
    else:
        v.box(3 - depth, 3, a0, a1, z0, z1, color, emissive=emissive)


def window(v, side, a, z, width=8, height=9, lit=False, shutter=False):
    facade(v, side, a - 1, a + width, z - 1, z + height, CREAM)
    facade(v, side, a, a + width - 1, z, z + height - 1, INK, depth=2)
    facade(v, side, a + 1, a + width - 2, z + 1, z + height - 2,
           GLOW if lit else GLASS, depth=2, emissive=lit)
    facade(v, side, a + width // 2, a + width // 2, z, z + height - 1, rgb("8d9a91"), depth=2)
    facade(v, side, a, a + width - 1, z + height // 2, z + height // 2, rgb("869992"), depth=2)
    facade(v, side, a - 2, a + width + 1, z - 2, z - 1, PALE, depth=3)
    if shutter:
        for offset in [-4, width + 1]:
            facade(v, side, a + offset, a + offset + 2, z, z + height - 1, rgb("56756b"), depth=2)
            for stripe in range(z + 2, z + height, 3):
                facade(v, side, a + offset, a + offset + 2, stripe, stripe, rgb("314f52"), depth=3)


def brickwork(v, h, colors):
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for row, z in enumerate(range(6, h - 2, 4)):
            start = 5 - (row % 2) * 4
            for index, a in enumerate(range(start, length - 5, 9)):
                color = colors[(index * 3 + row * 7 + (side == "right")) % len(colors)]
                facade(v, side, max(5, a), min(length - 6, a + 7), z, z + 2, color, depth=0)


def cornice(v, h, trim=CREAM):
    for z, offset, color in [(h - 2, 0, trim), (h, 1, PALE), (h + 2, 2, trim)]:
        v.box(4 - offset, v.W - 5 + offset, 4 - offset, v.L - 5 + offset, z, z + 1, color)
    v.box(7, v.W - 8, 7, v.L - 8, h + 2, h + 3, ROOF)
    # Low parapets leave the roof well readable in the game's elevated view.
    for x in [4, v.W - 5]:
        v.box(x - 1, x + 1, 4, v.L - 5, h + 3, h + 5, trim)
    for y in [4, v.L - 5]:
        v.box(4, v.W - 5, y - 1, y + 1, h + 3, h + 5, trim)


def hvac(v, x, y, z):
    v.box(x, x + 12, y, y + 10, z, z + 5, rgb("8d9d9e"))
    v.box(x - 1, x + 13, y - 1, y + 11, z + 6, z + 6, rgb("a5b3ab"))
    for dx in range(2, 11, 3):
        v.box(x + dx, x + dx, y + 1, y + 9, z + 7, z + 7, INK)
    v.box(x + 13, x + 16, y + 3, y + 6, z, z + 2, METAL)


def roof_panels(v, h):
    for x, y, width, depth in [(11, 11, 19, 18), (v.W - 32, v.L - 30, 20, 15)]:
        v.box(x, x + width, y, y + depth, h + 4, h + 4, rgb("5e6e75"))
        v.box(x + 2, x + width - 2, y + 2, y + depth - 2, h + 5, h + 5, rgb("718087"))
    hvac(v, 13, v.L - 25, h + 4)
    v.box(34, 36, 17, 23, h + 4, h + 8, rgb("929e93"))
    v.cyl_z(35, 20, 3, h + 9, h + 10, METAL)


def ivy(v, x, y, z, count=5):
    for i in range(count):
        v.foliage_tuft(x + (i % 2) * 2, y, z - i * 4, 4, 2.5, 5,
                       rgb("567f65"), rgb("87a26d"), rgb("385d56"), seed=20 + i, jitter=0.1)


def apartment(variant=0):
    width, depth, h = (68, 60, 48) if variant == 0 else (62, 68, 53)
    wall = rgb("9b675d") if variant == 0 else rgb("7b8e82")
    v = shell(width, depth, h, MORTAR if variant == 0 else rgb("536e6b"))
    palette = [rgb(c) for c in (["a76d60", "ae7866", "996158", "b6816a"] if variant == 0 else ["788e7b", "829981", "6d8579", "8f9e83"])]
    brickwork(v, h, palette)
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for floor, z in enumerate([10, 25, 40] if h > 50 else [9, 23, 37]):
            for column, a in enumerate(range(10, length - 13, 15)):
                window(v, side, a, z, 7, 8, lit=(floor + column + variant) % 4 == 0,
                       shutter=variant == 1 and side in ["front", "right"])
        for z in [20, 34]:
            facade(v, side, 4, length - 5, z, z + 1, rgb("bcab8a"), depth=1)
    # Recessed stoop, transom, and stone entry surround.
    center = v.W // 2
    facade(v, "front", center - 5, center + 5, 5, 17, PALE, depth=2)
    facade(v, "front", center - 3, center + 3, 5, 15, rgb("36515b"), depth=3)
    facade(v, "front", center - 2, center + 2, 12, 14, GLOW, depth=3, emissive=True)
    v.box(center - 6, center + 6, v.L - 4, v.L - 1, 2, 3, rgb("949c8d"))
    cornice(v, h)
    roof_panels(v, h)
    # Cylindrical water tower with legs and a deliberately stepped cap.
    cx, cy = v.W - 20, 20
    for dx in [-5, 5]:
        for dy in [-5, 5]:
            v.box(cx + dx, cx + dx + 1, cy + dy, cy + dy + 1, h + 4, h + 12, INK)
    v.cyl_z(cx, cy, 9, h + 11, h + 18, rgb("9b7e65"))
    for z in [h + 11, h + 16]:
        v.cyl_z(cx, cy, 9.3, z, z + 1, METAL, r_in=8)
    for level in range(4):
        v.cyl_z(cx, cy, 10 - level * 2, h + 19 + level, h + 19 + level, rgb("66818a"))
    ivy(v, 5, v.L - 3, h - 2, 6)
    # Open metal balconies create a distinct facade silhouette at two stories.
    for z in [21, 35]:
        v.box(9, 24, v.L - 4, v.L - 1, z, z, METAL)
        v.box(9, 24, v.L - 1, v.L - 1, z + 4, z + 4, rgb("91a19a"))
        for x in range(9, 25, 3):
            v.box(x, x, v.L - 1, v.L - 1, z + 1, z + 4, METAL)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def brick():
    width, depth, h = 64, 56, 39
    v = shell(width, depth, h, rgb("725353"))
    brickwork(v, h, [rgb(c) for c in ["ac7663", "ad7e68", "b7886e", "996b60"]])
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for floor, z in enumerate([9, 25]):
            for column, a in enumerate(range(10, length - 13, 16)):
                window(v, side, a, z, 8, 9, lit=(floor + column) % 3 == 0, shutter=True)
    for y in range(1, v.L - 1):
        v.box(2, v.W - 3, y, y, h, h + 2, rgb("807c76"))
    # Shallow pitched tiled roof, with repeated horizontal courses and solid ridge.
    for x in range(2, v.W - 2):
        rise = min(x - 2, v.W - 3 - x) // 4
        color = rgb("5d7880") if x % 4 < 2 else rgb("6c8990")
        v.box(x, x, 2, v.L - 3, h + 2, h + 3 + rise, color)
    v.box(v.W // 2 - 1, v.W // 2 + 1, 1, v.L - 2, h + 11, h + 12, rgb("89a09f"))
    v.box(12, 18, 13, 20, h + 5, h + 16, rgb("b6937b"))
    v.box(11, 19, 12, 21, h + 17, h + 18, CREAM)
    facade(v, "front", 29, 38, 5, 16, rgb("b9b390"), depth=2)
    facade(v, "front", 31, 36, 5, 14, rgb("3f5d5d"), depth=3)
    ivy(v, v.W - 4, 7, 35, 6)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def workshop():
    width, depth, h = 80, 58, 31
    v = shell(width, depth, h, rgb("c3ad88"))
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        facade(v, side, 4, length - 5, 4, 9, rgb("9b735d"))
        for a in range(8, length - 7, 13):
            facade(v, side, a, a + 1, 10, h - 1, rgb("af9679"))
    for x in [13, 48]:
        facade(v, "front", x - 2, x + 23, 5, 24, CREAM, depth=1)
        facade(v, "front", x, x + 21, 5, 23, rgb("5a7378"), depth=2)
        for z in range(6, 23, 3):
            facade(v, "front", x, x + 21, z, z, rgb("8aa09e"), depth=3)
        for a in [x + 2, x + 9, x + 16]:
            facade(v, "front", a, a + 4, 17, 20, rgb("b1cdc0"), depth=3)
    for side in ["back", "right", "left"]:
        length = v.W if side == "back" else v.L
        for a in range(10, length - 15, 17):
            window(v, side, a, 15, 10, 8, lit=(a % 3 == 1))
    # A long clerestory with three raised glazed roof teeth.
    for y in range(1, v.L - 1):
        rise = min(y - 1, v.L - 2 - y) // 5
        v.box(2, v.W - 3, y, y, h, h + 2 + rise, rgb("7d7063"))
    for x in [13, 36, 59]:
        v.box(x, x + 14, 17, 47, h + 4, h + 10, rgb("a7ac9b"))
        v.box(x, x + 14, 46, 47, h + 7, h + 11, rgb("82a9ad"), emissive=True)
        for step in range(8):
            v.box(x - 1, x + 15, 15 + step * 4, 18 + step * 4, h + 4 + step, h + 6 + step, rgb("ab6f56"))
    sign(v, "AUTO", v.W // 2, v.L - 2, 26, rgb("e8b76d"))
    v.box(8, 11, 9, 12, h + 2, h + 15, rgb("9a9f8e"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def diner():
    width, depth, h = 88, 54, 29
    v = VoxelVolume(width + 8, depth + 8, h + 23)
    v.rrect_prism(4, v.W - 5, 4, v.L - 5, 0, h, 7, rgb("d3cbb0"))
    v.rrect_prism(7, v.W - 8, 7, v.L - 8, 4, h - 3, 5, fill=False)
    for z, color in [(3, rgb("6a9e94")), (8, rgb("75b0a0")), (24, rgb("ebd7ab"))]:
        v.rrect_prism(3, v.W - 4, 3, v.L - 4, z, z + 2, 7, color, wall=2)
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for i, a in enumerate(range(14, length - 17, 16)):
            window(v, side, a, 11, 12, 11, lit=i % 3 == 1)
        for a in range(11, length - 9, 8):
            facade(v, side, a, a + 3, 5, 6, rgb("e3d7b5"), depth=1)
    v.rrect_prism(1, v.W - 2, 1, v.L - 2, h, h + 3, 8, rgb("d18c79"))
    v.rrect_prism(2, v.W - 3, 2, v.L - 3, h + 2, h + 2, 8, rgb("ffd7a1"), wall=1, emissive=True)
    v.rrect_prism(8, v.W - 9, 8, v.L - 9, h + 4, h + 6, 6, rgb("83a49b"))
    # Ribbed art-deco roof cap and an elevated emissive sign on two supports.
    for x in range(11, v.W - 9, 7):
        v.box(x, x + 1, 10, v.L - 11, h + 6, h + 7, rgb("aac0ae"))
    for x in [v.W // 2 - 13, v.W // 2 + 13]:
        v.box(x, x + 1, v.L - 14, v.L - 13, h + 6, h + 13, METAL)
    sign(v, "DINER", v.W // 2, v.L - 12, h + 11, rgb("ffc891"))
    hvac(v, 15, 12, h + 7)
    # Broad glazed center door, capped by its own mint canopy.
    center = v.W // 2
    facade(v, "front", center - 4, center + 4, 4, 21, CREAM, depth=2)
    facade(v, "front", center - 2, center + 2, 5, 19, GLASS, depth=3)
    facade(v, "front", center + 2, center + 2, 11, 12, PALE, depth=3)
    v.box(center - 7, center + 7, v.L - 5, v.L - 1, 23, 24, rgb("4f968b"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def store(variant=0):
    width, depth, h = (64, 62, 33) if variant == 0 else (60, 62, 38)
    wall = rgb("c0ae8c") if variant == 0 else rgb("bb7e69")
    v = shell(width, depth, h, wall)
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        facade(v, side, 4, length - 5, 4, 7, rgb("6f8379"))
        for i, a in enumerate(range(10, length - 15, 15)):
            window(v, side, a, 10, 11, 12, lit=(i + variant) % 3 == 1)
        if variant:
            for a in range(11, length - 11, 17):
                window(v, side, a, 28, 7, 6, lit=False)
    cornice(v, h, rgb("b5b6a0"))
    roof_panels(v, h)
    # Slanted striped awnings on both street-facing sides.
    awning_colors = [rgb("6f9c87"), rgb("d5d2ad")] if variant == 0 else [rgb("bf826d"), rgb("e0c9a0")]
    for a in range(7, v.W - 7):
        color = awning_colors[(a // 5) % 2]
        for d in range(4):
            v.box(a, a, v.L - 4 + d, v.L - 4 + d, 24 - d, 25 - d, color)
    for a in range(7, v.L - 7):
        color = awning_colors[(a // 5) % 2]
        for d in range(4):
            v.box(v.W - 4 + d, v.W - 4 + d, a, a, 24 - d, 25 - d, color)
    sign(v, "NITE" if variant == 0 else "MOTEL", v.W // 2, v.L - 2, h - 7, rgb("d0e5a4") if variant == 0 else rgb("f4bf8b"))
    facade(v, "front", v.W // 2 - 3, v.W // 2 + 3, 5, 20, INK, depth=3)
    facade(v, "front", v.W // 2 - 2, v.W // 2 + 2, 10, 18, GLOW, depth=3, emissive=True)
    if variant == 1:
        # Rounded water tank and rooftop trellis give the second storefront a distinct skyline.
        v.cyl_z(20, 18, 8, h + 4, h + 13, rgb("6d9b91"))
        v.cyl_z(20, 18, 9, h + 14, h + 15, rgb("a0b3a1"))
        ivy(v, v.W - 2, 11, h, 7)
    else:
        v.box(15, 17, 14, 16, h + 5, h + 17, rgb("9a8a72"))
        v.box(12, 20, 12, 18, h + 17, h + 19, rgb("c1b394"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def shopfront(v, h, label, accent, upper=False):
    """Shared human-scale glazing; each shop has its own roof and facade sculpture."""
    for side, length in [("front", v.W), ("right", v.L)]:
        facade(v, side, 5, length - 6, 5, 7, accent)
        for index, a in enumerate(range(10, length - 13, 15)):
            window(v, side, a, 10, 10, 12, lit=index % 2 == 0)
        if upper:
            for a in range(10, length - 13, 16):
                window(v, side, a, h - 12, 7, 7, shutter=True)
    center = v.W // 2
    facade(v, "front", center - 4, center + 4, 5, 21, INK, depth=3)
    facade(v, "front", center - 2, center + 2, 7, 19, GLASS, depth=3)
    sign(v, label, center, v.L - 2, 27, accent)


def striped_awning(v, z, accent, wrap=False):
    for a in range(6, v.W - 6):
        tint = accent if (a // 5) % 2 == 0 else PALE
        for d in range(4):
            v.box(a, a, v.L - 4 + d, v.L - 4 + d, z - d, z + 1 - d, tint)
    if wrap:
        for a in range(6, v.L - 6):
            tint = accent if (a // 5) % 2 == 0 else PALE
            for d in range(4):
                v.box(v.W - 4 + d, v.W - 4 + d, a, a, z - d, z + 1 - d, tint)


def rowhouse():
    width, depth, h = 40, 60, 48
    v = shell(width, depth, h, rgb("998877"))
    brickwork(v, h, [rgb(c) for c in ["b89883", "ab8b78", "c3a48b"]])
    for side, length in [("front", v.W), ("right", v.L), ("left", v.L), ("back", v.W)]:
        for a in range(10, length - 12, 17):
            for z in [23, 38]:
                window(v, side, a, z, 7, 8, lit=(a + z) % 3 == 0, shutter=True)
    # Raised bay and two porch columns make the narrow townhouse read as a home.
    v.box(7, 21, v.L - 4, v.L - 1, 7, 19, rgb("b5b8a0"))
    v.box(9, 19, v.L - 1, v.L - 1, 10, 17, GLASS)
    v.box(13, 14, v.L - 1, v.L - 1, 10, 18, CREAM)
    v.box(6, 22, v.L - 5, v.L - 1, 20, 21, rgb("60877f"))
    facade(v, "front", 29, 37, 5, 18, rgb("3b625e"), depth=3)
    for step in range(3):
        v.box(27, 39, v.L - 3, v.L - 1, step, step, rgb("abb09a"))
    for x in range(2, v.W - 2):
        rise = min(x - 2, v.W - 3 - x) // 2
        v.box(x, x, 2, v.L - 3, h, h + rise, rgb("537879") if x % 4 else rgb("6a9290"))
    v.box(9, 14, 15, 21, h + 2, h + 17, rgb("ae7d66"))
    v.box(8, 15, 14, 22, h + 18, h + 19, PALE)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def corner_shop():
    width, depth, h = 64, 58, 42
    v = shell(width, depth, h, rgb("c5af86"))
    shopfront(v, h, "CORNER", rgb("a9d0a5"), upper=True)
    striped_awning(v, 24, rgb("518c7d"), wrap=True)
    cornice(v, h, rgb("a6b698"))
    # Rooftop pergola with planters creates a distinct open, stepped silhouette.
    for x in [12, 47]:
        for y in [12, 35]:
            v.box(x, x + 2, y, y + 2, h + 5, h + 15, rgb("9d8861"))
    for y in range(9, 40, 6):
        v.box(10, 51, y, y + 2, h + 16, h + 17, rgb("bdac79"))
    for x in [15, 42]:
        v.box(x - 5, x + 5, 37, 44, h + 5, h + 8, rgb("8a6a50"))
        v.foliage_tuft(x, 40, h + 11, 7, 6, 4, rgb("5c8b65"), rgb("a5b77a"), rgb("3a6156"), seed=x)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def laundromat():
    width, depth, h = 78, 52, 28
    v = shell(width, depth, h, rgb("a9b9ad"))
    shopfront(v, h, "LAUNDRY", rgb("9bd6d2"))
    # Three round washer portholes sit below the tall blue sign fascia.
    for x in [16, 35, 54]:
        v.box(x - 7, x + 7, v.L - 4, v.L - 2, 6, 20, rgb("d2d8bd"))
        v.cyl_y(x, 13, 5, v.L - 2, v.L - 1, INK)
        v.cyl_y(x, 13, 3.5, v.L - 1, v.L - 1, rgb("79b8c7"), emissive=True)
    v.box(2, v.W - 3, 2, v.L - 3, h, h + 2, rgb("457b87"))
    for x in [12, 36, 60]:
        # Stepped north-light roof monitors, with coherent broad glass panes.
        for d in range(10):
            v.box(x, x + 13, 12 + d, 12 + d, h + 3, h + 11 - d // 2, rgb("719999"))
        v.box(x + 1, x + 12, 12, 12, h + 5, h + 9, rgb("a3d6ce"), emissive=True)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def noodle_shop():
    width, depth, h = 58, 62, 43
    v = shell(width, depth, h, rgb("b87358"))
    shopfront(v, h, "NOODLE", rgb("ffd08a"), upper=True)
    # Deep timber entrance beams and red hanging lanterns.
    for x in [8, v.W - 9]:
        v.box(x, x + 2, v.L - 2, v.L - 1, 5, 26, rgb("644a3f"))
    for x in [13, 29, 46]:
        v.cyl_z(x, v.L - 2, 3, 19, 24, rgb("d46c52"), emissive=True)
        v.box(x - 1, x + 1, v.L - 3, v.L - 1, 25, 27, INK)
    # Twin overhanging green tiled caps and an asymmetric kitchen flue.
    for z, inset in [(h, 0), (h + 4, 3)]:
        v.box(1 + inset, v.W - 2 - inset, 1 + inset, v.L - 2 - inset, z, z + 2, rgb("43776f"))
        for x in range(3 + inset, v.W - 3 - inset, 5):
            v.box(x, x + 1, 2 + inset, v.L - 3 - inset, z + 3, z + 3, rgb("7ea389"))
    v.cyl_z(17, 16, 4, h + 6, h + 17, METAL)
    v.cyl_z(17, 16, 7, h + 18, h + 19, rgb("a4b3a1"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def pharmacy():
    width, depth, h = 66, 56, 35
    v = shell(width, depth, h, rgb("c6c7ab"))
    shopfront(v, h, "PHARM", rgb("a6e5b5"))
    for side, length in [("front", v.W), ("right", v.L), ("back", v.W), ("left", v.L)]:
        facade(v, side, 4, length - 5, 5, 7, rgb("498b75"))
        facade(v, side, 4, length - 5, h - 2, h, rgb("498b75"))
    cornice(v, h, rgb("cbd2b0"))
    hvac(v, 15, 15, h + 4)
    # Large two-sided cross beacon, raised on a low stepped roof tower.
    cx = v.W - 18
    v.box(cx - 7, cx + 7, 17, 31, h + 4, h + 8, rgb("62937c"))
    v.box(cx - 2, cx + 2, 23, 25, h + 8, h + 20, rgb("a0edb6"), emissive=True)
    v.box(cx - 7, cx + 7, 23, 25, h + 12, h + 16, rgb("a0edb6"), emissive=True)
    v.box(cx - 1, cx + 1, 18, 30, h + 12, h + 16, rgb("a0edb6"), emissive=True)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def arcade():
    width, depth, h = 72, 60, 39
    v = shell(width, depth, h, rgb("6d6884"))
    shopfront(v, h, "ARCADE", rgb("c4b3f1"))
    # Tall central marquee; the broad geometric arch distinguishes the street front.
    cx = v.W // 2
    v.box(cx - 17, cx + 17, v.L - 5, v.L - 2, 26, h + 11, rgb("4a526e"))
    sign(v, "ARCADE", cx, v.L - 1, h + 1, rgb("e4b7e7"))
    for x in [cx - 17, cx + 16]:
        v.box(x, x + 1, v.L - 1, v.L - 1, 6, h + 12, rgb("8edbd0"), emissive=True)
    v.box(cx - 17, cx + 17, v.L - 1, v.L - 1, h + 12, h + 13, rgb("8edbd0"), emissive=True)
    for x in [9, v.W - 15]:
        # Cabinet-shaped window silhouettes, with bright screen and low console.
        v.box(x, x + 7, v.L - 3, v.L - 1, 8, 21, INK)
        v.box(x + 1, x + 6, v.L - 1, v.L - 1, 15, 19, rgb("96c7e0"), emissive=True)
        v.box(x, x + 7, v.L - 2, v.L - 1, 12, 13, rgb("ba877f"))
    cornice(v, h, rgb("8496a3"))
    for x in range(10, v.W - 10, 10):
        v.box(x, x + 2, 10, v.L - 11, h + 5, h + 6, rgb("61798d"))
    hvac(v, 13, 16, h + 6)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def bakery():
    width, depth, h = 64, 56, 33
    v = shell(width, depth, h, rgb("d0b795"))
    shopfront(v, h, "BAKERY", rgb("f2cb91"))
    striped_awning(v, 24, rgb("b2735d"))
    # Gabled terracotta roof with a front dormer and a chunky oven chimney.
    for x in range(1, v.W - 1):
        rise = min(x - 1, v.W - 2 - x) // 3
        v.box(x, x, 1, v.L - 2, h, h + rise, rgb("9a6557") if x % 4 else rgb("c08a6c"))
    cx = v.W // 2
    v.box(cx - 9, cx + 9, v.L - 13, v.L - 5, h + 2, h + 11, rgb("c5b293"))
    v.box(cx - 4, cx + 4, v.L - 4, v.L - 3, h + 4, h + 9, rgb("f1c880"), emissive=True)
    v.box(cx - 11, cx + 11, v.L - 15, v.L - 3, h + 12, h + 13, rgb("9b695b"))
    v.box(12, 20, 12, 20, h + 3, h + 18, rgb("ad8268"))
    v.box(11, 21, 11, 21, h + 19, h + 20, PALE)
    # Bread loaves behind the display window are coherent warm blocks.
    for x in [12, 19, 49, 56]:
        facade(v, "front", x, x + 4, 12, 14, rgb("d9a767"), depth=3)
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def harbor_warehouse():
    width, depth, h = 88, 68, 42
    v = shell(width, depth, h, rgb("658e8e"))
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for a in range(6, length - 5, 6):
            facade(v, side, a, a + 1, 6, h - 2, rgb("8bafaa"))
        for a in range(12, length - 15, 18):
            window(v, side, a, 28, 11, 7, lit=a % 3 == 0)
    # Broad loading door, external gantry, and three genuine sawtooth roof bays.
    facade(v, "front", 18, 55, 4, 25, INK, depth=2)
    for z in range(5, 25, 4):
        facade(v, "front", 20, 53, z, z + 2, rgb("849b94"), depth=3)
    v.box(14, 59, v.L - 4, v.L - 1, 26, 28, rgb("b6aa80"))
    for x in [15, 57]:
        v.box(x, x + 2, v.L - 2, v.L - 1, 1, 27, rgb("495c64"))
    for y in [6, 28, 50]:
        for d in range(17):
            v.box(3, v.W - 4, y + d, y + d, h, h + 12 - d // 2, rgb("4d727e") if d % 4 else rgb("6b9196"))
        v.box(6, v.W - 7, y, y, h + 3, h + 10, rgb("a7c8b9"))
    sign(v, "HARBOR", v.W // 2, v.L - 1, h - 9, rgb("f0cc8e"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def lighthouse():
    width, depth, h = 40, 40, 88
    v = VoxelVolume(48, 48, 108)
    cx, cy = 23.5, 23.5
    v.cyl_z(cx, cy, 21, 0, 3, rgb("8a9e96"))
    for z in range(4, 77):
        radius = 15 - (z - 4) / 21
        tint = rgb("d4d0ad") if (z // 15) % 2 == 0 else rgb("b26d5a")
        v.cyl_z(cx, cy, radius, z, z, tint)
    # Tall narrow windows align on the two visible sides, with stone sills.
    for z in [22, 48, 67]:
        y = cy + 15 - (z - 4) / 21
        v.box(21, 25, y - 1, y, z, z + 8, INK)
        v.box(22, 24, y, y, z + 1, z + 7, GLOW, emissive=True)
        v.box(y - 1, y, 21, 25, z, z + 8, INK)
        v.box(y, y, 22, 24, z + 1, z + 7, GLOW, emissive=True)
    v.cyl_z(cx, cy, 17, 77, 79, rgb("6c8181"))
    v.cyl_z(cx, cy, 17, 84, 85, rgb("bcc4ab"), r_in=15)
    for angle in range(0, 360, 45):
        x = cx + math.cos(math.radians(angle)) * 16
        y = cy + math.sin(math.radians(angle)) * 16
        v.box(x - .5, x + .5, y - .5, y + .5, 79, 85, METAL)
    v.cyl_z(cx, cy, 10, 80, 90, rgb("a9c8bc"), material=MAT_GLASS)
    for angle in range(0, 360, 45):
        x = cx + math.cos(math.radians(angle)) * 10
        y = cy + math.sin(math.radians(angle)) * 10
        v.box(x - .5, x + .5, y - .5, y + .5, 80, 91, rgb("4e6d73"))
    v.cyl_z(cx, cy, 4, 81, 89, rgb("ffe9a2"), emissive=True)
    for z in range(91, 101):
        v.cyl_z(cx, cy, max(2, 14 - (z - 91) * 1.3), z, z, rgb("4f7480"))
    v.box(23, 24, 23, 24, 101, 106, rgb("a2b6ae"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h, light=[24, 24, 85])


def pier_shed():
    width, depth, h = 52, 44, 28
    v = shell(width, depth, h, rgb("728e7d"))
    for side, length in [("front", v.W), ("back", v.W), ("right", v.L), ("left", v.L)]:
        for z in range(6, h - 1, 4):
            facade(v, side, 4, length - 5, z, z, rgb("a2aa85"))
        window(v, side, 10, 10, 10, 10, lit=True, shutter=True)
    facade(v, "front", 32, 45, 4, 22, rgb("4e7270"), depth=2)
    v.box(31, 46, v.L - 4, v.L - 1, 23, 24, rgb("c1b18a"))
    for x in range(1, v.W - 1):
        rise = min(x - 1, v.W - 2 - x) // 3
        v.box(x, x, 1, v.L - 2, h, h + rise, rgb("66818a") if x % 4 else rgb("8ba09d"))
    sign(v, "FISH", v.W // 2, v.L - 1, h - 4, rgb("b1d8c4"))
    return dict(volume=v, footprint=[width, depth], wallHeight=h)


def buildings():
    return {
        "building_apartment": apartment(),
        "building_apartment_2": apartment(1),
        "building_brick": brick(),
        "building_workshop": workshop(),
        "building_diner": diner(),
        "building_store": store(),
        "building_store_2": store(1),
        "building_rowhouse": rowhouse(),
        "building_corner_shop": corner_shop(),
        "building_laundromat": laundromat(),
        "building_noodle": noodle_shop(),
        "building_pharmacy": pharmacy(),
        "building_arcade": arcade(),
        "building_bakery": bakery(),
        "building_harbor": harbor_warehouse(),
        "building_lighthouse": lighthouse(),
        "building_pier_shed": pier_shed(),
    }
