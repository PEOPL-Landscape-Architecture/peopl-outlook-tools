# PEOPL Email Templates - draws the extension icons (olive, black and greyscale only: PEOPL UI theme "Icons" rule,
# G:\AI\PEOPL-UI-THEME\README.md). Same envelope as before, redrawn in the theme's olive (v1.8).
# Run: python tools\make-icons.py   -> extension\icons\icon-16/32/48/128.png and test\icon-preview.png
# (assets\ holds the Office add-in's icons and is not touched.)
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OLIVE, OLIVE_DOWN, WHITE, GREY = (0x55, 0x6B, 0x2F, 255), (0x4A, 0x5E, 0x28, 255), (255, 255, 255, 255), (0xD8, 0xD8, 0xD8, 255)
S = 512


def draw():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((16, 16, S - 16, S - 16), radius=96, fill=OLIVE, outline=OLIVE_DOWN, width=10)
    # envelope: white body, grey inner fold lines, olive flap (thick, so it reads at 16 px)
    d.rounded_rectangle((92, 140, 420, 372), radius=22, fill=WHITE)
    d.line((104, 362, 224, 262), fill=GREY, width=18)
    d.line((408, 362, 288, 262), fill=GREY, width=18)
    d.line((112, 162, 256, 276), fill=OLIVE, width=34, joint='curve')
    d.line((256, 276, 400, 162), fill=OLIVE, width=34, joint='curve')
    return im


def main():
    big = draw()
    out = ROOT / 'extension' / 'icons'
    out.mkdir(parents=True, exist_ok=True)
    for n in (16, 32, 48, 128):
        big.resize((n, n), Image.LANCZOS).save(out / f'icon-{n}.png')
    # preview on both theme backgrounds (dark bg #1C1E1A, light bg #F6F7F3)
    prev = Image.new('RGBA', (2 * 300, 300), (0, 0, 0, 255))
    for i, bg in enumerate(((0x1C, 0x1E, 0x1A, 255), (0xF6, 0xF7, 0xF3, 255))):
        tile = Image.new('RGBA', (300, 300), bg)
        x = 20
        for n in (128, 48, 32, 16):
            ic = Image.open(out / f'icon-{n}.png')
            tile.alpha_composite(ic, (x, 150 - n // 2)); x += n + 20
        prev.paste(tile, (i * 300, 0))
    (ROOT / 'test').mkdir(exist_ok=True)
    prev.save(ROOT / 'test' / 'icon-preview.png')


if __name__ == '__main__':
    main()
