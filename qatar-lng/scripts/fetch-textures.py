#!/usr/bin/env python3
"""
Fetch the photographed surfaces and skies the physical view uses, and pack
them for the web. Everything comes from Poly Haven (polyhaven.com) and is
CC0. The packed files are committed, so this only needs running again to
change the selection. Needs numpy and Pillow.

  python3 scripts/fetch-textures.py

Surfaces become two 1024 px JPEGs each:
  <name>_a.jpg  base colour
  <name>_n.jpg  tangent-space normal x, y in red and green, roughness in blue
Skies become one strip each, from the zenith to a little below the horizon,
turned so that the sun sits on the bearing the scene's sun uses.
"""
import io
import json
import math
import os
import urllib.request

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'textures')
CACHE = os.environ.get('TEXTURE_CACHE', '/tmp/polyhaven-cache')
SIZE = 1024

SURFACES = {
    'dune': 'aerial_beach_01',
    'fill': 'gravelly_sand',
    'concrete': 'concrete_floor_worn_001',
    'asphalt': 'asphalt_02',
    'paint': 'rusty_metal_sheet',
    'sheet': 'corrugated_iron',
}

# Sky, the column (0 to 1) its sun or brightest glow sits in, and the column it should move to.
# Three.js maps a direction to u = atan2(z, x) / 2pi + 0.5; the scene's sun bears (-150, 110).
SUN_U = math.atan2(110, -150) / (2 * math.pi) + 0.5
SKIES = {
    'day': ('kloofendal_48d_partly_cloudy_puresky', 214.3 / 360, SUN_U),
    'golden': ('kloppenheim_06_puresky', 217.9 / 360, SUN_U),
    'night': ('qwantani_night_puresky', 0.6, 0.1),
}
SKY_WIDTH = 4096
# The strip runs from the zenith down to this many degrees below the horizon.
SKY_BELOW = 8.4


def get(url, name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        print('  fetching', name)
        request = urllib.request.Request(url, headers={'User-Agent': 'texture-fetch'})
        with urllib.request.urlopen(request, timeout=300) as response, open(path, 'wb') as f:
            while True:
                chunk = response.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)
    return path


def files(asset):
    return json.load(open(get(f'https://api.polyhaven.com/files/{asset}', f'{asset}.json')))


def surface(name, asset):
    info = files(asset)

    def load(kind):
        url = info[kind]['1k']['jpg']['url']
        return Image.open(get(url, f'{asset}_{kind}.jpg')).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)

    albedo = load('Diffuse')
    normal = np.asarray(load('nor_gl'))
    rough = np.asarray(load('Rough').convert('L'))
    packed = np.dstack([normal[..., 0], normal[..., 1], rough])
    albedo.save(os.path.join(OUT, f'{name}_a.jpg'), quality=86, optimize=True)
    Image.fromarray(packed).save(os.path.join(OUT, f'{name}_n.jpg'), quality=90, subsampling=0, optimize=True)
    # Mean colour in linear light: the shaders divide by it so that a texture varies a paint colour without replacing it.
    lin = (np.asarray(albedo).astype(np.float32) / 255) ** 2.2
    mean = lin.reshape(-1, 3).mean(0)
    print(f"  {name:9s} {asset:26s} mean linear albedo [{mean[0]:.3f}, {mean[1]:.3f}, {mean[2]:.3f}]  mean roughness {rough.mean() / 255:.2f}")


def sky(name, asset, at, to):
    info = files(asset)
    image = Image.open(get(info['tonemapped']['url'], f'{asset}_tonemapped.jpg')).convert('RGB')
    image = image.resize((SKY_WIDTH, SKY_WIDTH // 2), Image.LANCZOS)
    pixels = np.roll(np.asarray(image), int(round((to - at) * SKY_WIDTH)), axis=1)
    rows = int(round(SKY_WIDTH // 2 * (90 + SKY_BELOW) / 180))
    strip = Image.fromarray(pixels[:rows])
    strip.save(os.path.join(OUT, f'sky_{name}.jpg'), quality=88, optimize=True)
    lin = (pixels[: SKY_WIDTH // 4].astype(np.float32) / 255) ** 2.2
    horizon = (pixels[SKY_WIDTH // 4 - 40 : SKY_WIDTH // 4 - 8].astype(np.float32) / 255) ** 2.2
    print(f"  sky {name:7s} {asset:40s} {strip.size}  mean {np.round(lin.reshape(-1, 3).mean(0), 3)}  horizon {np.round(horizon.reshape(-1, 3).mean(0), 3)}")


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    print('surfaces')
    for name, asset in SURFACES.items():
        surface(name, asset)
    print('skies')
    for name, (asset, at, to) in SKIES.items():
        sky(name, asset, at, to)
