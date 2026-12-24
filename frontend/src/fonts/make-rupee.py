"""Draws the ₹ sign as dots, for the font Doto, which has no ₹. The result is rupee-dots.woff2.

uv run --with fonttools --with brotli python src/fonts/make-rupee.py
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

DOTS = ["#####", "...#.", "#####", "...#.", "###..", "..#..", "...#."]
STEP, DOT, GAP = 100, 90, 5  # the grid of Doto: a dot of 90 in every 100 units
NAME = "Rupee Dots"

pen = TTGlyphPen(None)
for row, line in enumerate(DOTS):
    for column, mark in enumerate(line):
        if mark == "#":
            x, y = column * STEP + GAP, (len(DOTS) - 1 - row) * STEP + GAP
            pen.moveTo((x, y))
            for corner in [(x, y + DOT), (x + DOT, y + DOT), (x + DOT, y)]:
                pen.lineTo(corner)
            pen.closePath()

font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder([".notdef", "rupee"])
font.setupCharacterMap({0x20B9: "rupee"})
font.setupGlyf({".notdef": TTGlyphPen(None).glyph(), "rupee": pen.glyph()})
font.setupHorizontalMetrics({".notdef": (600, 0), "rupee": (600, GAP)})
font.setupHorizontalHeader(ascent=950, descent=-250)
font.setupNameTable({"familyName": NAME, "styleName": "Regular"})
font.setupOS2(sTypoAscender=950, sTypoDescender=-250, usWinAscent=950, usWinDescent=250)
font.setupPost()
font.font.flavor = "woff2"
font.save(Path(__file__).with_name("rupee-dots.woff2"))
