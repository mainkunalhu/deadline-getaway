"""Street furniture and organic canopies sculpted with the sprite-stacking toolkit.

The volumes use source Z up and source +Y as the front. They are exported by the
main asset builder as horizontal slices and matching depth-tested meshes.
"""
from pathlib import Path
import math
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sprite-stacking/skills/sprite-stacking/scripts'))
from articulate import VoxelVolume, MAT_SATIN, MAT_CHROME, MAT_GLASS


def color(hex_color):
    return tuple(bytes.fromhex(hex_color))


INK = color('24333a')
IRON = color('384d52')
IRON_HI = color('789096')
STONE = color('91a7a4')
STONE_LIGHT = color('b6c4b3')
WOOD = color('a77750')
WOOD_LIGHT = color('c59b65')
SOIL = color('443d35')


def planter_base(volume, cx, cy, radius):
    volume.cyl_z(cx, cy, radius, 0, 2, color('536b70'))
    volume.cyl_z(cx, cy, radius, 3, 5, STONE)
    volume.cyl_z(cx, cy, radius - 1, 6, 7, STONE_LIGHT)
    volume.cyl_z(cx, cy, radius - 3, 7, 7, SOIL)
    for angle in (0.3, 1.8, 3.3, 4.8):
        x = cx + math.cos(angle) * (radius - 4)
        y = cy + math.sin(angle) * (radius - 4)
        volume.box(x - 1, x + 1, y - 1, y + 1, 8, 9, color('71865c'))


def tree(kind):
    volume = VoxelVolume(44, 44, 64)
    planter_base(volume, 21.5, 21.5, 10)
    bark = color('79634d')
    bark_light = color('aa8860')
    volume.tube((21, 22, 7), (20, 21, 31), 2.2, bark)
    volume.tube((20, 21, 22), (12, 18, 39), 1.5, bark)
    volume.tube((20, 21, 25), (30, 23, 42), 1.5, bark)
    volume.tube((20, 21, 29), (19, 29, 44), 1.2, bark)
    volume.box(18, 19, 19, 21, 10, 27, bark_light)
    for dx, dy in ((-6, 1), (5, 3), (0, -6)):
        volume.tube((21, 22, 11), (21 + dx, 22 + dy, 8), 1.2, bark)
    if kind == 'maple':
        ramps = [color('bf9358'), color('ddbc73'), color('927246')]
        clumps = [(12, 18, 37, 10, 11, 9), (29, 22, 40, 11, 12, 11),
                  (20, 29, 44, 13, 10, 10), (20, 16, 49, 13, 11, 11),
                  (11, 27, 45, 8, 9, 9), (28, 12, 44, 9, 8, 8),
                  (21, 21, 55, 8, 8, 7)]
    elif kind == 'cypress':
        ramps = [color('527e6c'), color('88a77a'), color('34584f')]
        clumps = [(21, 22, 29, 11, 12, 9), (19, 20, 38, 12, 11, 11),
                  (23, 22, 45, 10, 10, 10), (20, 20, 53, 8, 8, 9),
                  (21, 21, 59, 5, 5, 5)]
    else:
        ramps = [color('5b896c'), color('9eb887'), color('385e55')]
        clumps = [(12, 16, 36, 10, 10, 9), (30, 19, 39, 10, 13, 11),
                  (19, 30, 40, 13, 10, 10), (16, 16, 49, 12, 12, 10),
                  (28, 28, 49, 11, 11, 10), (23, 17, 55, 10, 9, 8),
                  (8, 26, 44, 7, 9, 7)]
    for i, (x, y, z, rx, ry, rz) in enumerate(clumps):
        volume.foliage_tuft(x, y, z, rx, ry, rz, ramps[0], ramps[1], ramps[2],
                            seed=182 + i * 17, jitter=0.045)
    return volume


def streetlamp():
    v = VoxelVolume(22, 18, 62)
    v.rrect_prism(6, 15, 5, 14, 0, 3, 2, color('65797c'))
    v.rrect_prism(8, 13, 7, 12, 4, 10, 1, IRON)
    v.box(9, 12, 8, 11, 11, 49, IRON)
    v.box(9, 9, 8, 10, 12, 48, IRON_HI)
    v.box(8, 13, 7, 12, 17, 19, color('a6976d'))
    v.tube((10, 9, 48), (10, 9, 55), 1.2, IRON)
    v.tube((10, 9, 55), (17, 9, 55), 1.2, IRON)
    v.tube((10, 9, 48), (17, 9, 54), 0.65, IRON)
    v.rrect_prism(14, 21, 4, 14, 51, 54, 2, IRON)
    v.rrect_prism(15, 20, 5, 13, 50, 51, 1, color('ffdda4'), emissive=True)
    v.box(15, 20, 6, 12, 55, 55, IRON_HI)
    return v


def bench():
    v = VoxelVolume(44, 20, 25)
    for x in (7, 34):
        v.box(x, x + 2, 4, 16, 1, 3, IRON)
        v.box(x, x + 2, 5, 7, 3, 10, IRON)
        v.box(x, x + 2, 14, 16, 3, 22, IRON)
        v.box(x - 1, x + 3, 3, 17, 10, 11, IRON_HI)
    for y in (4, 8, 12):
        v.box(2, 41, y, y + 2, 12, 13, WOOD)
        v.box(2, 41, y, y, 14, 14, WOOD_LIGHT)
    for z in (16, 20):
        v.box(2, 41, 15, 17, z, z + 2, WOOD)
        v.box(2, 41, 15, 15, z + 2, z + 2, WOOD_LIGHT)
    for x in (3, 39):
        for z in (16, 20):
            v.box(x, x + 1, 18, 18, z + 1, z + 1, color('ebcd95'))
    return v


def fountain():
    v = VoxelVolume(56, 56, 34)
    v.cyl_z(27.5, 27.5, 26, 0, 2, color('526c73'))
    v.cyl_z(27.5, 27.5, 24, 3, 5, STONE)
    v.cyl_z(27.5, 27.5, 24, 6, 8, STONE_LIGHT, r_in=20)
    v.cyl_z(27.5, 27.5, 19.5, 6, 6, color('3c7c83'), material=MAT_GLASS)
    v.cyl_z(27.5, 27.5, 16, 7, 7, color('5fa4a3'), r_in=15)
    v.cyl_z(27.5, 27.5, 9, 7, 9, color('6f9192'))
    v.cyl_z(27.5, 27.5, 4, 10, 19, STONE)
    v.cyl_z(27.5, 27.5, 11, 20, 21, color('65888b'))
    v.cyl_z(27.5, 27.5, 11, 22, 23, STONE_LIGHT, r_in=9)
    v.cyl_z(27.5, 27.5, 8.5, 22, 22, color('75b5b1'), material=MAT_GLASS)
    v.cyl_z(27.5, 27.5, 2, 23, 29, STONE)
    v.cyl_z(27.5, 27.5, 3, 30, 31, color('bbe0cd'))
    # Four coherent streams join the two basins.
    for x, y in ((19, 27), (36, 27), (27, 19), (27, 36)):
        v.box(x, x + 1, y, y + 1, 9, 20, color('87c5c3'), material=MAT_GLASS)
    for angle in range(0, 360, 45):
        a = math.radians(angle)
        x, y = 27.5 + math.cos(a) * 23, 27.5 + math.sin(a) * 23
        v.box(x, x + 1, y, y + 1, 7, 8, color('829d97'))
    return v


def dumpster():
    v = VoxelVolume(30, 24, 24)
    for x in (5, 24):
        for y in (4, 18):
            v.cyl_x(y, 2, 2, x - 1, x + 1, INK)
    v.rrect_prism(2, 27, 3, 20, 4, 17, 2, color('48766c'))
    for x in (7, 15, 23):
        v.box(x, x + 1, 2, 2, 5, 16, color('6d9480'))
        v.box(x, x + 1, 21, 21, 5, 16, color('315750'))
    v.rrect_prism(0, 29, 1, 22, 18, 20, 2, color('324f51'), material=MAT_SATIN)
    for x in (6, 14, 22):
        v.box(x, x + 1, 3, 20, 21, 21, color('68857a'))
    v.box(11, 18, 21, 22, 10, 14, color('c0b58b'))
    v.box(13, 16, 22, 22, 11, 13, color('547264'))
    v.box(3, 6, 0, 1, 16, 18, IRON_HI)
    v.box(23, 26, 0, 1, 16, 18, IRON_HI)
    return v


def crate():
    v = VoxelVolume(24, 24, 24)
    v.box(2, 21, 2, 21, 1, 21, color('805d43'))
    for z in (3, 8, 13, 18):
        v.box(2, 21, 1, 1, z, z + 3, WOOD)
        v.box(2, 21, 22, 22, z, z + 3, WOOD_LIGHT)
        v.box(1, 1, 2, 21, z, z + 3, color('926b47'))
        v.box(22, 22, 2, 21, z, z + 3, WOOD)
    for y in (3, 8, 13, 18):
        v.box(1, 22, y, y + 3, 22, 22, WOOD_LIGHT)
    for x in (2, 20):
        v.box(x, x + 1, 0, 23, 1, 23, color('b18b5c'))
    for x in range(3, 20):
        v.box(x, x + 1, 23, 23, x, x + 2, color('72533e'))
    return v


def fuel_pump():
    v = VoxelVolume(26, 22, 39)
    v.rrect_prism(2, 23, 2, 19, 0, 3, 3, STONE)
    v.rrect_prism(5, 20, 5, 16, 4, 20, 2, color('ac5749'), material=MAT_SATIN)
    v.rrect_prism(3, 22, 4, 17, 21, 34, 2, color('d2c5a3'), material=MAT_SATIN)
    v.box(6, 19, 17, 18, 25, 32, color('263e44'))
    v.box(8, 17, 18, 18, 28, 30, color('a9dac4'), emissive=True)
    for x in (8, 12, 16):
        v.box(x, x + 1, 18, 18, 26, 26, color('698d7f'))
    v.box(6, 19, 5, 16, 35, 36, color('c76e51'))
    v.box(10, 15, 18, 18, 10, 16, color('ecd9ad'))
    v.tube((22, 10, 28), (24, 10, 22), .7, INK)
    v.tube((24, 10, 22), (24, 14, 9), .7, INK)
    v.tube((24, 14, 9), (20, 18, 12), .7, INK)
    v.tube((20, 18, 12), (21, 18, 22), .7, INK)
    v.box(21, 23, 17, 19, 22, 27, IRON_HI, material=MAT_CHROME)
    return v


def gas_canopy():
    v = VoxelVolume(90, 48, 30)
    for x in (12, 77):
        for y in (11, 36):
            v.rrect_prism(x - 3, x + 3, y - 3, y + 3, 0, 2, 1, STONE)
            v.box(x - 1, x + 1, y - 1, y + 1, 3, 22, color('b9b8a5'))
            v.box(x - 2, x + 2, y - 2, y + 2, 3, 6, color('ad6451'))
    v.rrect_prism(1, 88, 1, 46, 22, 25, 4, color('b65e49'))
    v.rrect_prism(3, 86, 3, 44, 26, 28, 3, color('d3c4a3'))
    v.box(8, 81, 7, 40, 29, 29, color('8b998e'))
    for y in (13, 23, 33):
        v.box(8, 81, y, y + 1, 29, 29, color('aab4a1'))
    for x in (24, 62):
        v.box(x, x + 6, 12, 35, 21, 21, color('fff0b9'), emissive=True)
    v.box(6, 83, 46, 46, 24, 24, color('f0ce81'))
    return v


def container():
    v = VoxelVolume(30, 52, 29)
    v.rrect_prism(1, 28, 1, 50, 1, 26, 1, color('4d7978'))
    for y in range(4, 48, 5):
        v.box(0, 1, y, y + 2, 3, 24, color('6f9690'))
        v.box(28, 29, y, y + 2, 3, 24, color('6f9690'))
    for y in (1, 49):
        v.box(0, 29, y, y + 1, 0, 2, color('344e55'))
        v.box(0, 29, y, y + 1, 25, 28, color('6d9290'))
    v.box(14, 15, 51, 51, 3, 24, INK)
    for x in (5, 23):
        v.box(x, x + 1, 51, 51, 4, 24, IRON_HI)
        v.box(x - 1, x + 2, 51, 51, 10, 12, color('adad90'))
    for x in (6, 13, 20):
        v.box(x, x + 2, 3, 48, 27, 27, color('75948c'))
    return v


def planter():
    v = VoxelVolume(28, 28, 27)
    planter_base(v, 13.5, 13.5, 11)
    for i, (x, y, z, rx, ry, rz) in enumerate(((9, 9, 15, 7, 7, 7), (19, 13, 16, 6, 8, 7), (12, 19, 18, 8, 6, 7), (13, 12, 22, 6, 6, 5))):
        v.foliage_tuft(x, y, z, rx, ry, rz, color('688969'), color('a5b881'), color('3e6451'), seed=325 + i, jitter=.04)
    return v


def fishing_boat():
    """A tapered timber workboat, bow at +Y, with wheelhouse and rigging."""
    v = VoxelVolume(36, 82, 50)
    # Hull sections narrow at both ends and step outward toward the gunwale.
    for y in range(3, 79):
        taper = min(1, (y - 1) / 17, (82 - y) / 24)
        for z in range(2, 14):
            half = max(1, (10 + z * .38) * taper)
            tint = color('7b4e43') if z < 7 else color('417f83')
            v.box(17.5 - half, 17.5 + half, y, y, z, z, tint)
        half = max(1, 15 * taper)
        v.box(17.5 - half, 17.5 + half, y, y, 13, 14, color('d7c79d'))
        if half > 3:
            v.box(18.5 - half, 16.5 + half, y, y, 14, 15, color('947951'))
    # Open stern deck and a small ivory wheelhouse occupy different silhouettes.
    v.rrect_prism(9, 26, 40, 61, 15, 29, 2, color('c2ccad'))
    v.box(11, 24, 61, 62, 21, 27, color('3e6e7d'), material=MAT_GLASS)
    v.box(26, 27, 44, 58, 21, 27, color('3e6e7d'), material=MAT_GLASS)
    v.box(8, 27, 39, 63, 30, 32, color('6b9993'))
    v.box(16, 19, 46, 50, 33, 40, color('7e5949'))
    v.box(15, 20, 45, 51, 41, 42, color('b39a6d'))
    # Working mast and boom: all fine parts at least two voxels thick.
    v.box(16, 18, 29, 31, 15, 47, WOOD)
    v.box(7, 28, 29, 31, 40, 42, color('d1b87f'))
    v.tube((17, 30, 45), (4, 17, 15), 1, color('8f9a8c'))
    v.tube((17, 30, 45), (31, 17, 15), 1, color('8f9a8c'))
    v.box(18, 25, 29, 30, 45, 47, color('d1a068'))
    for x in [2, 31]:
        for y in [18, 37, 60]:
            v.cyl_x(y, 11, 4, x, x + 2, INK)
    # Stowed nets and cargo on the stern, with two coherent rope coils.
    v.box(9, 25, 7, 18, 15, 18, color('7a967e'))
    for y in [9, 14, 18]:
        v.box(10, 24, y, y + 1, 19, 19, color('b8bd93'))
    v.cyl_z(11, 24, 4, 15, 17, color('b5a475'), r_in=2)
    v.cyl_z(25, 24, 4, 15, 17, color('b5a475'), r_in=2)
    return v


def buoy():
    v = VoxelVolume(22, 22, 38)
    v.cyl_z(10.5, 10.5, 9, 2, 5, color('496675'))
    v.cyl_z(10.5, 10.5, 8, 6, 11, color('ca7e57'))
    for z in range(12, 21):
        v.cyl_z(10.5, 10.5, 8 - (z - 12) / 2, z, z, color('d4a16f'))
    v.box(9, 12, 9, 12, 20, 31, color('b36d50'))
    v.box(8, 13, 8, 13, 31, 33, color('ffdfa1'), emissive=True)
    v.box(7, 14, 7, 14, 34, 35, color('496675'))
    return v


def umbrella():
    v = VoxelVolume(50, 50, 42)
    v.cyl_z(24.5, 24.5, 10, 0, 2, color('b9af8e'))
    v.box(24, 25, 24, 25, 3, 36, color('927958'))
    # Eight broad panel sectors, stepped in height, form a real beach parasol.
    for y in range(2, 48):
        for x in range(2, 48):
            radius = math.hypot(x - 24.5, y - 24.5)
            if radius > 23:
                continue
            sector = int((math.atan2(y - 24.5, x - 24.5) + math.pi) / (math.pi / 4))
            tint = color('d18c6f') if sector % 2 else color('e3d4a8')
            z = 37 - int(radius * .29)
            v.set(x, y, z, tint)
            v.set(x, y, z - 1, tint)
    v.box(23, 26, 23, 26, 38, 40, color('c6b68f'))
    return v


def hydrant():
    v = VoxelVolume(22, 20, 28)
    v.cyl_z(10.5, 9.5, 6, 0, 2, color('718580'))
    v.cyl_z(10.5, 9.5, 4, 3, 20, color('c08a59'))
    v.cyl_z(10.5, 9.5, 6, 18, 21, color('e1b16d'))
    v.cyl_z(10.5, 9.5, 4, 22, 24, color('d7a367'))
    v.box(9, 12, 8, 11, 25, 26, color('8f7154'))
    v.cyl_x(9.5, 12, 3.5, 2, 18, color('b97c50'))
    v.cyl_x(9.5, 12, 4.5, 1, 3, color('ddb176'))
    v.cyl_x(9.5, 12, 4.5, 17, 19, color('ddb176'))
    return v


def newsbox():
    v = VoxelVolume(24, 24, 35)
    v.box(5, 18, 4, 19, 0, 3, color('536d72'))
    v.box(6, 17, 5, 18, 4, 13, color('a6604e'))
    v.rrect_prism(2, 21, 2, 21, 14, 31, 2, color('bb7159'))
    v.box(5, 18, 21, 22, 18, 28, INK)
    v.box(7, 16, 22, 22, 20, 26, color('d9d5b6'))
    for z in [21, 23, 25]:
        v.box(8, 15, 22, 22, z, z, color('7b9693'))
    v.box(4, 19, 21, 22, 15, 16, color('debc81'))
    v.box(1, 22, 1, 22, 32, 33, color('db9b70'))
    return v


def bollard():
    v = VoxelVolume(20, 20, 23)
    v.cyl_z(9.5, 9.5, 8, 0, 2, color('738884'))
    v.cyl_z(9.5, 9.5, 4, 3, 19, color('425e63'))
    v.cyl_z(9.5, 9.5, 6, 17, 20, color('8f9f91'))
    v.cyl_z(9.5, 9.5, 3, 21, 22, color('a8b59f'))
    return v


def fishing_net():
    v = VoxelVolume(40, 26, 30)
    for x in [3, 35]:
        v.box(x, x + 2, 11, 13, 0, 27, WOOD)
    v.box(3, 37, 10, 14, 25, 27, WOOD_LIGHT)
    for x in range(7, 36, 5):
        v.tube((x, 12, 25), (x + 2, 18, 4), .7, color('9ca484'))
    for z in range(5, 25, 5):
        v.tube((5, 12 + (25-z)*.28, z), (35, 12 + (25-z)*.28, z), .7, color('aeb58e'))
    v.cyl_z(12, 20, 6, 0, 3, color('baa77a'), r_in=3)
    v.cyl_z(24, 20, 5, 0, 4, color('baa77a'), r_in=2)
    return v


def props():
    return {
        'tree_oak': {'volume': tree('oak')},
        'tree_maple': {'volume': tree('maple')},
        'tree_cypress': {'volume': tree('cypress')},
        'streetlamp': {'volume': streetlamp(), 'light': [18, 9, 50]},
        'bench': {'volume': bench()},
        'fountain': {'volume': fountain()},
        'dumpster': {'volume': dumpster()},
        'crate': {'volume': crate()},
        'fuel_pump': {'volume': fuel_pump()},
        'gas_canopy': {'volume': gas_canopy()},
        'container': {'volume': container()},
        'planter': {'volume': planter()},
        'boat_fishing': {'volume': fishing_boat()},
        'buoy': {'volume': buoy()},
        'umbrella': {'volume': umbrella()},
        'hydrant': {'volume': hydrant()},
        'newsbox': {'volume': newsbox()},
        'bollard': {'volume': bollard()},
        'fishing_net': {'volume': fishing_net()},
    }
