#!/usr/bin/env python3
"""clip.py - pictures to one moving picture for the README (needs Pillow with WebP).
   python3 bench/clip.py <folder with 0000.png ...> <to.webp> [pictures a second, 30] [quality, 78]"""
import os
import sys

from PIL import Image

folder, to = sys.argv[1], sys.argv[2]
fps, quality = float(sys.argv[3]) if len(sys.argv) > 3 else 30, int(sys.argv[4]) if len(sys.argv) > 4 else 78
names = sorted(n for n in os.listdir(folder) if n.endswith('.png'))
frames = [Image.open(os.path.join(folder, n)).convert('RGB') for n in names]
at = [round(i * 1000 / fps) for i in range(len(names) + 1)]                 # whole milliseconds that do not add up an error
frames[0].save(to, save_all=True, append_images=frames[1:], duration=[b - a for a, b in zip(at, at[1:])], loop=0, quality=quality, method=6, minimize_size=False, kmin=9, kmax=30)
print(to, len(names), 'pictures', round(os.path.getsize(to) / 1e6, 1), 'MB')
