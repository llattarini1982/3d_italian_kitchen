"""Draws the "The Sound of Love" wall sign for the 3D Kitchen: lit letters, and the glow and shadow behind them.

Usage: python scripts/make-sign.py   (Windows, for the Edwardian Script font; needs Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

APP = Path(__file__).resolve().parent.parent
OUT = APP / "assets" / "images" / "kitchen"
W, H = 1024, 768
script = ImageFont.truetype("C:/Windows/Fonts/ITCEDSCR.TTF", 262)
serif = ImageFont.truetype(str(next((APP / "node_modules/@expo-google-fonts/libre-baskerville").rglob("*Regular_Italic.ttf"))), 74)

letters = Image.new("L", (W, H), 0)
draw = ImageDraw.Draw(letters)
draw.text((W / 2 - 14, 245), "The Sound", font=script, fill=255, anchor="ms", stroke_width=4)
draw.text((W / 2 + 50, 465), "of Love", font=script, fill=255, anchor="ms", stroke_width=4)
draw.text((W / 2, 660), "Cooking with Luca", font=serif, fill=255, anchor="ms", stroke_width=1)

face = Image.new("RGBA", (W, H), (255, 246, 226, 0))
face.putalpha(letters)
face.save(OUT / "sign-letters.png", optimize=True)

# Shadow first (down and right, away from the window light), then the warm halo over it.
shadow = Image.new("RGBA", (W, H), (30, 12, 4, 0))
shadow.putalpha(Image.eval(letters.transform((W, H), Image.AFFINE, (1, 0, -10, 0, 1, -13)).filter(ImageFilter.GaussianBlur(7)), lambda v: int(v * 0.8)))
glow = Image.new("RGBA", (W, H), (255, 190, 105, 0))
wide = letters.filter(ImageFilter.GaussianBlur(34))
tight = letters.filter(ImageFilter.GaussianBlur(9))
glow.putalpha(Image.merge("L", [Image.eval(Image.blend(wide, tight, 0.35), lambda v: min(150, int(v * 1.5)))]))
Image.alpha_composite(shadow, glow).save(OUT / "sign-glow.png", optimize=True)
