from math import cos, pi, sin
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1] / 'public' / 'assets'
ROOT.mkdir(parents=True, exist_ok=True)
SIZE = 400
BLACK, EDGE, WHITE = '#282334', '#65566e', '#e9e1d7'


def new_image():
    image = Image.new('RGBA', (SIZE, SIZE))
    return image, ImageDraw.Draw(image)


def line(draw, points, fill, width):
    draw.line(points, fill=fill, width=width, joint='curve')
    r = width / 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x-r, y-r, x+r, y+r), fill=fill)


def shaded(draw, box, radius, start, end):
    left, top, right, bottom = map(int, box)
    colors = [tuple(bytes.fromhex(value.lstrip('#'))) for value in (start, end)]
    draw.rounded_rectangle(box, radius, fill=start)
    for y in range(top + radius, bottom - radius + 1):
        ratio = (y-top) / (bottom-top)
        fill = tuple(round(a+(b-a)*ratio) for a,b in zip(*colors))
        draw.line((left, y, right, y), fill=fill)
    draw.rounded_rectangle(box, radius, outline='#716173', width=2)


def ground_shadow(image, opacity=85, blur=8):
    alpha = image.getchannel('A').point(lambda value: value * opacity // 255)
    offset = Image.new('L', image.size)
    offset.paste(alpha, (8, 12))
    result = Image.new('RGBA', image.size, (54, 29, 47, 0))
    result.putalpha(offset.filter(ImageFilter.GaussianBlur(blur)))
    result.alpha_composite(image)
    return result


def tripod():
    image, draw = new_image()
    for end in [(99, 332), (303, 332), (215, 356)]:
        line(draw, [(200, 219), end], BLACK, 14)
        line(draw, [(204, 221), (end[0]+3, end[1]-3)], EDGE, 3)
        draw.rounded_rectangle((end[0]-12, end[1]-4, end[0]+11, end[1]+6), 4, fill='#1b1721')
    shaded(draw, (179, 155, 221, 231), 10, '#796984', '#2b2636')
    line(draw, [(200, 156), (200, 215)], '#8d7e91', 4)
    phone, p = new_image()
    shaded(p, (61, 68, 336, 188), 23, '#514758', '#181723')
    p.rounded_rectangle((70, 77, 327, 179), 18, fill='#807685')
    p.rounded_rectangle((76, 80, 320, 176), 16, fill='#272433')
    p.rounded_rectangle((85, 86, 311, 171), 12, fill='#7d676e')
    p.polygon([(90, 163), (155, 111), (199, 144), (258, 104), (307, 151), (307, 163)], fill='#c99d86')
    p.ellipse((252, 95, 275, 117), fill='#e9bf9f')
    p.rounded_rectangle((164, 83, 234, 91), 4, fill='#171420')
    p.ellipse((296, 136, 310, 150), outline='#f6e8df', width=2)
    image.alpha_composite(phone.rotate(-7, resample=Image.Resampling.BICUBIC))
    return image


def lavalier():
    image, draw = new_image()
    cable = [(187 + 111*cos(i*pi/90), 224 + 77*sin(i*pi/90)) for i in range(151)]
    line(draw, cable + [(261, 199), (265, 150), (293, 120)], BLACK, 7)
    line(draw, [(x, y-2) for x,y in cable], '#65566b', 2)
    shaded(draw, (109, 145, 213, 237), 16, '#6d596e', '#232031')
    draw.rounded_rectangle((119, 156, 201, 202), 9, fill='#332b43', outline='#91758b', width=2)
    draw.ellipse((130, 168, 139, 177), fill='#adca8a')
    draw.line((148, 174, 183, 174), fill='#aa93aa', width=3)
    draw.rounded_rectangle((268, 78, 312, 141), 18, fill=BLACK, outline=EDGE, width=3)
    for y in range(90, 121, 5):
        draw.line((277, y, 303, y), fill='#786881', width=1)
    draw.rounded_rectangle((74, 200, 100, 223), 4, fill='#8a7b86', outline=BLACK, width=2)
    return image.rotate(15, resample=Image.Resampling.BICUBIC)


def lamp():
    image, draw = new_image()
    draw.ellipse((115, 278, 289, 322), fill='#30263b', outline='#735f76', width=2)
    shaded(draw, (184, 184, 215, 301), 11, '#756378', '#291e32')
    shaded(draw, (82, 94, 319, 202), 20, '#514158', '#241e2e')
    draw.rounded_rectangle((96, 105, 304, 188), 14, fill='#ead5ae', outline='#fff0c8', width=4)
    for y in range(114, 183, 5):
        for x in range(107, 297, 6):
            draw.ellipse((x, y, x+2, y+1), fill=('#fff5d5' if (x+y)%3 else '#cbb68b'))
    draw.ellipse((189, 282, 209, 293), fill='#9a7898')
    return image.rotate(-12, resample=Image.Resampling.BICUBIC)


def earbuds():
    image, draw = new_image()
    cable = [(183 + 86*cos(i*pi/100), 235 + 65*sin(i*pi/100)) for i in range(211)]
    line(draw, [(130, 104), (135, 174), (166, 197)] + cable + [(288, 259), (320, 225)], '#80596a', 8)
    line(draw, [(226, 106), (226, 166), (189, 198)], '#80596a', 8)
    line(draw, [(x-1, y-2) for x,y in cable], '#ead2d4', 3)
    for x,y in [(96, 68), (201, 66)]:
        shaded(draw, (x, y, x+51, y+71), 19, '#ece1d9', '#a992a1')
        draw.ellipse((x+10, y+12, x+34, y+31), fill='#74616e')
        draw.ellipse((x+16, y+17, x+29, y+25), fill='#32293b')
    line(draw, [(320, 225), (332, 214)], '#baa395', 10)
    return image.rotate(-10, resample=Image.Resampling.BICUBIC)


def microphone():
    image, draw = new_image()
    draw.ellipse((103, 284, 292, 327), fill='#30263b', outline='#735f76', width=2)
    shaded(draw, (183, 212, 216, 302), 10, '#78647a', '#2b2435')
    shaded(draw, (140, 62, 260, 231), 39, '#5d4c62', '#2e2639')
    draw.rounded_rectangle((151, 72, 249, 167), 34, fill='#342b43', outline='#826c88', width=2)
    for y in range(83, 157, 5):
        for x in range(160, 243, 6):
            if (x-200)**2 + (y-120)**2 < 43**2:
                draw.ellipse((x, y, x+2, y+2), fill=('#9c82a0' if (x+y)%3 else '#1f182c'))
    draw.ellipse((196, 184, 207, 195), fill='#b7d48e')
    return image.rotate(14, resample=Image.Resampling.BICUBIC)


def headphones():
    image, draw = new_image()
    draw.arc((80, 57, 321, 314), 180, 360, fill=BLACK, width=31)
    draw.arc((85, 62, 315, 311), 189, 351, fill='#836c87', width=4)
    draw.arc((105, 74, 296, 289), 202, 337, fill='#322735', width=17)
    for x in (80, 247):
        shaded(draw, (x, 182, x+76, 305), 34, '#6e5c76', '#322a42')
        draw.rounded_rectangle((x+13, 192, x+67, 285), 22, outline='#ac869d', width=3)
        draw.rounded_rectangle((x+19, 201, x+59, 276), 18, fill='#352b43')
    return image.rotate(-13, resample=Image.Resampling.BICUBIC)


def fabric():
    image, draw = new_image()
    colors = ['#735879', '#a07f9e', '#d2a4b2', '#f3cec9']
    for z, color in enumerate(colors):
        y = z*17
        draw.polygon(((85, 157-y), (270, 114-y), (325, 195-y), (135, 250-y)), fill=color)
        draw.polygon(((135, 250-y), (325, 195-y), (322, 211-y), (135, 269-y)), fill='#806081')
        draw.polygon(((85, 157-y), (135, 250-y), (135, 269-y), (82, 177-y)), fill='#a07d91')
        for j in range(22):
            line(draw, [(93+j*8, 157-y-j*1.7), (134+j*8, 244-y-j*2.35)], '#c99daa', 1)
    return image.rotate(9, resample=Image.Resampling.BICUBIC)


objects = {
    'stand': tripod(), 'lav': lavalier(), 'light': lamp(), 'earbuds': earbuds(),
    'mic': microphone(), 'headphones': headphones(), 'cloth': fabric(),
}
for key, obj in objects.items():
    ground_shadow(obj).save(ROOT / (key + '.webp'), 'WEBP', quality=89)


def hero(filename, palette, composition):
    image = Image.new('RGB', (1100, 660))
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            distance = min(1, ((x-575)**2 / 900**2 + (y-240)**2 / 680**2))
            noise = ((x*13+y*71) % 17 - 8) * .32
            pixels[x, y] = tuple(round(a+(b-a)*distance+noise) for a,b in zip(*palette))
    image = image.convert('RGBA')
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((92, 82, 1006, 580), 36, outline=(255, 255, 255, 84), width=2)
    for name, pos, size, angle in composition:
        obj = objects[name].resize((size,size), Image.Resampling.LANCZOS)
        obj = obj.rotate(angle, resample=Image.Resampling.BICUBIC)
        image.alpha_composite(ground_shadow(obj, opacity=90, blur=14), pos)
    image.convert('RGB').save(ROOT / (filename + '.webp'), 'WEBP', quality=90)


hero('phone-shelf', ((249, 220, 197), (184, 127, 147)), [
    ('stand', (380, 17), 525, 10), ('light', (100, 111), 365, 6),
    ('lav', (700, 321), 246, 5), ('earbuds', (237, 369), 250, -3),
])
hero('podcast-shelf', ((222, 221, 236), (138, 130, 179)), [
    ('cloth', (105, 252), 370, -4), ('mic', (300, 13), 525, 6),
    ('headphones', (669, 133), 360, 12),
])
