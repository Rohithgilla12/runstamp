"""Build assets/splash-icon.png from the app icon: the stamp cut out of its
black backdrop, so it sits on the paper (or dark) splash colour.

    python3 scripts/make-splash.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "icon.png"
OUT = ROOT / "assets" / "splash-icon.png"
# Shown at 200pt, so 3x needs 600px; 768 leaves headroom.
SIZE = 768
PAD = 48


def cut_stamp(icon: Image.Image) -> Image.Image:
    rgb = np.asarray(icon.convert("RGB")).astype(np.int16)
    dark = rgb.max(axis=2) < 110
    labels, _ = ndimage.label(dark)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    backdrop = np.isin(labels, border[border > 0])
    alpha = Image.fromarray(np.where(backdrop, 0, 255).astype(np.uint8))
    # Feather the perforations by a pixel so they don't stair-step when scaled.
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.8))
    stamp = icon.convert("RGBA")
    stamp.putalpha(alpha)
    return stamp.crop(stamp.getbbox())


def main() -> None:
    stamp = cut_stamp(Image.open(SRC)).resize((SIZE - 2 * PAD,) * 2, Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(stamp, (PAD, PAD))
    pal = canvas.quantize(256, method=Image.Quantize.FASTOCTREE)
    # Quantising can leave the empty margin at alpha 1, which tints a faint box.
    rgba = pal.getpalette("RGBA")
    rgba[pal.getpixel((0, 0)) * 4 + 3] = 0
    pal.putpalette(rgba, "RGBA")
    pal.save(OUT, optimize=True)


if __name__ == "__main__":
    main()
