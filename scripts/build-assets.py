"""Sculpt game art with the supplied sprite-stacking toolkit. No downloaded models.

Exports the toolkit's real slice strips as well as face meshes from the same volume,
allowing the game to light and depth-test all art in one Three.js scene.
"""
from pathlib import Path
import json
import sys
import math
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "sprite-stacking/skills/sprite-stacking/scripts"))
from articulate import VoxelVolume, export_part, MAT_MATTE, MAT_SATIN, MAT_CHROME, MAT_GLASS

OUT = ROOT / "public/assets"
OUT.mkdir(parents=True, exist_ok=True)

def rgb(h):
    return tuple(bytes.fromhex(h.lstrip('#')))

INK = rgb('202632')
STEEL = rgb('59677a')
GLASS = rgb('375a70')
RIM = rgb('aebcc7')

def car(kind='hero'):
    v = VoxelVolume(26, 46, 22)
    police = kind != 'hero'
    van = kind == 'van'
    paint = rgb('d6d9df') if police else rgb('53c9b1')
    trim = rgb('273344') if police else rgb('319d94')
    roof = rgb('293449') if police else rgb('6cdebe')
    v.rrect_prism(3, 22, 3, 43, 3, 6, 3, INK)
    v.rrect_prism(2, 23, 2, 43, 6, 10, 3, paint, material=MAT_SATIN)
    v.box(2, 23, 7, 35, 5, 6, trim)
    v.rrect_prism(4, 21, 12, 32 if not van else 37, 10, 15 if not van else 19, 2, GLASS, material=MAT_GLASS)
    # Sloping windshield: large, coherent glass clusters.
    for z in range(11, 16 if not van else 20):
        inset = (z - 10) // 2
        v.box(4+inset, 21-inset, 11+inset, 33-inset if not van else 37-inset, z, z, GLASS, material=MAT_GLASS)
    v.rrect_prism(6, 19, 17, 28 if not van else 34, 15 if not van else 19, 16 if not van else 20, 1, roof, material=MAT_SATIN)
    # Door pillars, mirrors, lower beltline.
    for x in [3, 21]:
        v.box(x, x+1, 21, 23, 10, 15, paint)
        v.box(x, x+1, 12, 14, 10, 11, paint)
    v.box(0, 3, 28, 30, 10, 11, trim)
    v.box(22, 25, 28, 30, 10, 11, trim)
    # Nose points +Y in the source; backend maps it to +Z.
    v.box(5, 20, 40, 43, 9, 10, paint)
    v.box(4, 21, 44, 44, 5, 6, RIM, material=MAT_CHROME)
    v.box(8, 17, 43, 44, 7, 8, INK)
    v.box(4, 8, 43, 44, 8, 9, rgb('fff0b1'), emissive=True)
    v.box(17, 21, 43, 44, 8, 9, rgb('fff0b1'), emissive=True)
    v.box(4, 8, 1, 2, 8, 9, rgb('e96660'), emissive=True)
    v.box(17, 21, 1, 2, 8, 9, rgb('e96660'), emissive=True)
    v.box(4, 21, 1, 2, 5, 6, STEEL)
    for y in [10, 35]:
        for x0, x1 in [(0, 3), (22, 25)]:
            v.cyl_x(y, 4, 4, x0, x1, INK)
            v.cyl_x(y, 4, 2, x0, x1, RIM, material=MAT_CHROME)
            v.cyl_x(y, 4, 1, x0, x1, STEEL)
    if police:
        # Black hood/trunk, door police stripe, and light-bar mount.
        v.box(5, 20, 34 if not van else 39, 40, 10, 10, roof)
        v.box(5, 20, 4, 10, 10, 10, roof)
        for x in [2, 23]:
            v.box(x, x, 15, 28, 8, 9, roof)
            v.box(x, x, 19, 24, 10, 11, rgb('d9b878'))
        h = 17 if not van else 21
        v.box(5, 20, 21, 24, h, h, STEEL)
        # Red and blue are animated separately at runtime.
        v.box(5, 10, 21, 24, h+1, h+1, rgb('ff637e'), emissive=True)
        v.box(15, 20, 21, 24, h+1, h+1, rgb('639fff'), emissive=True)
    else:
        # Twin hood stripes, visible intake, broad rear spoiler.
        v.box(9, 10, 33, 41, 10, 10, INK)
        v.box(15, 16, 33, 41, 10, 10, INK)
        v.box(9, 16, 35, 38, 11, 12, STEEL)
        v.box(10, 15, 38, 38, 12, 12, INK)
        v.box(5, 6, 6, 8, 11, 13, INK)
        v.box(19, 20, 6, 8, 11, 13, INK)
        v.box(2, 23, 4, 8, 14, 14, trim)
        v.box(7, 18, 18, 25, 17, 17, INK)
    return v

def turret():
    v = VoxelVolume(15, 25, 8)
    v.cyl_z(7, 8, 5, 0, 1, STEEL, material=MAT_SATIN)
    v.rrect_prism(3, 11, 4, 13, 2, 5, 2, INK)
    v.box(4, 10, 5, 12, 6, 6, STEEL)
    v.box(6, 8, 12, 23, 3, 4, INK)
    v.box(5, 9, 20, 23, 3, 5, STEEL)
    v.box(6, 8, 24, 24, 3, 5, INK)
    v.box(10, 13, 6, 10, 3, 4, rgb('d8b764'))
    return v

def sports_car(police=False):
    """Low wedge coupe: narrower cabin, swept nose, splitter and rear wing."""
    v = VoxelVolume(26, 48, 19)
    paint = rgb('dde1e9') if police else rgb('ac9bdc')
    trim = rgb('273344') if police else rgb('655481')
    v.rrect_prism(3, 22, 3, 43, 3, 7, 3, INK)
    v.rrect_prism(2, 23, 4, 41, 7, 9, 3, paint, material=MAT_SATIN)
    for h in range(3):
        v.box(4+h, 21-h, 40, 46-h, 6+h, 6+h, paint)
    v.box(2, 23, 43, 46, 4, 5, trim)
    v.rrect_prism(5, 20, 12, 29, 10, 13, 3, GLASS, material=MAT_GLASS)
    v.rrect_prism(7, 18, 15, 24, 14, 14, 2, trim)
    for x in [3, 21]:
        v.box(x, x+1, 17, 20, 9, 12, paint)
    for y in [10, 35]:
        for x0, x1 in [(0, 3), (22, 25)]:
            v.cyl_x(y, 4, 4, x0, x1, INK)
            v.cyl_x(y, 4, 2, x0, x1, RIM, material=MAT_CHROME)
    v.box(5, 8, 43, 45, 8, 8, rgb('d8f0f3'), emissive=True)
    v.box(17, 20, 43, 45, 8, 8, rgb('d8f0f3'), emissive=True)
    v.box(4, 21, 2, 3, 8, 8, rgb('e96660'), emissive=True)
    v.box(5, 6, 4, 6, 10, 13, INK)
    v.box(19, 20, 4, 6, 10, 13, INK)
    v.box(1, 24, 3, 7, 14, 14, trim)
    if police:
        v.box(5, 20, 32, 40, 9, 9, trim)
        v.box(5, 10, 18, 21, 15, 16, rgb('ff637e'), emissive=True)
        v.box(15, 20, 18, 21, 15, 16, rgb('639fff'), emissive=True)
        for x in [2, 23]:
            v.box(x, x, 19, 29, 8, 10, rgb('d9b878'))
    return v

def armored_vehicle(kind):
    """Four distinct hulls, not scaled copies: pickup, SUV, carrier and siege rig."""
    boss, truck, pickup = kind == 'boss', kind == 'transport', kind == 'bastion'
    w, l, h = (40, 68, 40) if boss else (32, 58, 32) if truck else (30, 50, 29) if pickup else (30, 46, 28)
    v = VoxelVolume(w, l, h)
    paint = rgb('bc985f') if pickup else rgb('465566') if boss else rgb('526575') if truck else rgb('d0d7dc')
    dark = rgb('263341')
    v.rrect_prism(3, w-4, 2, l-3, 4, 9, 3, INK)
    v.rrect_prism(2, w-3, 3, l-4, 9, 15 if boss or truck else 13, 2, paint, material=MAT_SATIN)
    cabin_start = l//2 if pickup else 8
    cabin_end = l-12
    roof = 23 if pickup else h-7
    v.rrect_prism(4, w-5, cabin_start, cabin_end, 14, roof, 2, paint)
    v.box(6, w-7, cabin_end, cabin_end, 16, roof-2, GLASS, material=MAT_GLASS)
    for x in [3, w-4]:
        v.box(x, x+1, cabin_end-11, cabin_end-3, 16, roof-2, GLASS, material=MAT_GLASS)
        v.box(x, x+1, 12, cabin_end-14, 12, 14, dark)
        # Distinct armor plates and golden unit insignia.
        for y in range(13, cabin_end-12, 9):
            v.box(x, x+1, y, y+5, 15, roof-2, dark)
        v.box(x, x+1, cabin_end-9, cabin_end-6, 14, 16, rgb('d9b878'))
    if pickup:
        v.box(5, w-6, 5, cabin_start-2, 14, 15, dark)
        v.box(3, 5, 5, cabin_start, 14, 18, paint)
        v.box(w-6, w-4, 5, cabin_start, 14, 18, paint)
        v.box(5, w-6, 5, 6, 14, 18, paint)
        v.box(5, w-6, cabin_start+2, cabin_start+4, roof+1, roof+1, STEEL)
    else:
        v.box(6, w-7, cabin_start+3, cabin_end-3, roof+1, roof+1, dark)
        v.box(5, 11, cabin_end-9, cabin_end-6, roof+2, roof+3, rgb('ff637e'), emissive=True)
        v.box(w-12, w-6, cabin_end-9, cabin_end-6, roof+2, roof+3, rgb('639fff'), emissive=True)
    axles = [10, 22, l-12] if boss or truck or pickup else [10, l-11]
    for y in axles:
        for x0, x1 in [(0, 4), (w-5, w-1)]:
            v.cyl_x(y, 6, 6, x0, x1, INK)
            v.cyl_x(y, 6, 3, x0, x1, STEEL, material=MAT_SATIN)
    # Tall grille, push bumper and square working lamps.
    v.box(7, w-8, l-5, l-3, 11, 14, INK)
    for x in range(8, w-7, 4):
        v.box(x, x+1, l-3, l-3, 11, 14, STEEL)
    v.box(2, w-3, l-2, l-1, 6, 9, STEEL)
    for x in [4, w-9]:
        v.box(x, x+4, l-4, l-3, 14, 15, rgb('fff0b1'), emissive=True)
        v.box(x, x+4, 2, 3, 12, 13, rgb('e96660'), emissive=True)
    if boss:
        # Elevated cannon, six exposed wheels, broad ram and roof cooling fins.
        v.cyl_z(w//2, 25, 8, roof+2, roof+5, STEEL)
        v.box(15, 24, 20, 32, roof+5, roof+8, dark)
        v.box(18, 21, 30, 53, roof+5, roof+7, INK)
        v.box(16, 23, 48, 54, roof+4, roof+8, STEEL)
        for y in [10, 14, 18]:
            v.box(8, w-9, y, y+1, roof+2, roof+2, STEEL)
        v.box(0, w-1, l-4, l-1, 10, 13, dark)
        for x in range(2, w-3, 6):
            v.box(x, x+2, l-1, l-1, 10, 13, rgb('d4a65d'))
    elif truck:
        v.box(8, w-9, 9, 16, roof+2, roof+3, STEEL)
        v.box(w-8, w-7, 9, 10, roof+2, h-1, INK)
    return v

def supply(kind):
    v = VoxelVolume(14, 14, 17)
    if kind == 'fuel':
        col = rgb('eab55d')
        v.rrect_prism(2, 11, 3, 11, 1, 12, 1, col, material=MAT_SATIN)
        v.box(4, 9, 5, 10, 13, 15, col)
        v.box(5, 8, 6, 9, 13, 14, INK, fill=False)
        v.box(2, 4, 3, 5, 13, 14, STEEL)
        v.box(4, 9, 2, 2, 5, 8, rgb('fff1a0'))
        for d in range(7):
            v.box(3+d, 3+d, 2, 2, 3+d, 4+d, rgb('af7a45'))
    elif kind == 'ammo':
        v.rrect_prism(1, 12, 2, 11, 1, 10, 1, rgb('496b86'))
        v.box(0, 13, 1, 12, 10, 12, rgb('91b4d2'), material=MAT_SATIN)
        for x in [3, 6, 9]:
            v.box(x, x+1, 1, 1, 4, 8, rgb('f0d99a'))
        v.box(5, 8, 5, 8, 13, 14, STEEL)
    else:
        v.rrect_prism(1, 12, 2, 11, 1, 11, 2, rgb('e1e3d8'))
        v.box(5, 8, 1, 1, 3, 9, rgb('66c89c'))
        v.box(3, 10, 1, 1, 5, 7, rgb('66c89c'))
        v.box(5, 8, 5, 8, 12, 14, INK)
        v.box(6, 7, 6, 7, 12, 13, INK, fill=False)
    return v

# Face corner winding, in source x, y, z (source z is up).
FACES = [
    ((1,0,0), [(1,0,0),(1,1,0),(1,1,1),(1,0,1)]),
    ((-1,0,0),[(0,1,0),(0,0,0),(0,0,1),(0,1,1)]),
    ((0,1,0), [(1,1,0),(0,1,0),(0,1,1),(1,1,1)]),
    ((0,-1,0),[(0,0,0),(1,0,0),(1,0,1),(0,0,1)]),
    ((0,0,1), [(0,0,1),(1,0,1),(1,1,1),(0,1,1)]),
    ((0,0,-1),[(0,1,0),(1,1,0),(1,0,0),(0,0,0)]),
]

def mesh(v):
    # Merge coplanar runs by (color, emission), preserving the source's crisp voxel silhouette.
    positions, normals, colors, emissive, indices = [], [], [], [], []
    for normal, corners in FACES:
        dx, dy, dz = normal
        for z in range(v.H):
            for y in range(v.L):
                x = 0
                while x < v.W:
                    if not v.occ[z,y,x]:
                        x += 1
                        continue
                    nx,ny,nz = x+dx,y+dy,z+dz
                    hidden = 0 <= nx < v.W and 0 <= ny < v.L and 0 <= nz < v.H and v.occ[nz,ny,nx]
                    if hidden:
                        x += 1
                        continue
                    run = 1
                    color = v.rgb[z,y,x]
                    em = bool(v.emi[z,y,x])
                    if dx == 0:
                        while x+run < v.W and v.occ[z,y,x+run] and np.array_equal(v.rgb[z,y,x+run], color) and bool(v.emi[z,y,x+run]) == em:
                            xx = x+run
                            nx,ny,nz = xx+dx,y+dy,z+dz
                            if 0 <= nx < v.W and 0 <= ny < v.L and 0 <= nz < v.H and v.occ[nz,ny,nx]:
                                break
                            run += 1
                    base = len(positions)//3
                    for cx,cy,cz in corners:
                        # Swap source Y/Z into Three's +Y-up; reverse winding below.
                        positions.extend([round((x+cx*run-v.W/2)*0.12,4), round((z+cz)*0.12,4), round((y+cy-v.L/2)*0.12,4)])
                        normals.extend([dx,dz,dy])
                        colors.extend([int(c) for c in color])
                        emissive.append(1 if em else 0)
                    indices.extend([base,base+2,base+1,base,base+3,base+2])
                    x += run
    return dict(positions=positions, normals=normals, colors=colors, emissive=emissive, indices=indices)

def preview(v, angle, scale=3):
    # Render the actual volume, front-facing visible voxels first, as a source QA sheet.
    out = Image.new('RGBA', (160,150), (0,0,0,0))
    items = []
    ca,sa = math.cos(angle),math.sin(angle)
    for z,y,x in zip(*np.nonzero(v.occ)):
        xx, yy = x-(v.W-1)/2, y-(v.L-1)/2
        rx,ry = xx*ca-yy*sa, xx*sa+yy*ca
        items.append((ry+z*0.03, rx,ry,z,tuple(v.rgb[z,y,x])))
    draw = ImageDraw.Draw(out)
    for _,rx,ry,z,col in sorted(items):
        scale = min(2, 180/(v.W+v.L))
        sx,sy = round(80+rx*scale),round(100+ry*scale*0.65-z*scale*0.8)
        draw.rectangle((sx,sy,sx+2,sy+2),fill=col+(255,))
    return out

models = {name: car(name) for name in ['hero','police','van']}
models['wraith'] = sports_car()
models['interceptor'] = sports_car(police=True)
models.update({name: armored_vehicle(name) for name in ['bastion', 'riot', 'transport', 'boss']})
models['turret'] = turret()
models.update({name:supply(name) for name in ['fuel','ammo','repair']})
manifest = {}
sheet = Image.new('RGB', (160*8,150*len(models)), '#17212b')
for row,(name,v) in enumerate(models.items()):
    meta = export_part(v, OUT/'stacks', name, export_normals=False)
    manifest[name] = {**mesh(v), 'stack':meta}
    if name in ['hero', 'wraith', 'bastion']:
        (OUT/'garage').mkdir(exist_ok=True)
        preview(v, math.pi/4).save(OUT/'garage'/f'{name}.png')
    for a in range(8):
        im = preview(v,a*math.pi/4)
        sheet.paste(im,(a*160,row*150),im)
    print(f'{name}: {v.occ.sum()} voxels, {len(manifest[name]["indices"])//3} triangles')
(OUT/'models.json').write_text(json.dumps(manifest,separators=(',',':')))
sheet.save(OUT/'asset-check.png')
print(f'Wrote {len(models)} models and sprite stacks to {OUT}')
