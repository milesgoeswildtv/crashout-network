"""Build review plates from the supplied artwork, Blender renders and runtime captures."""
from argparse import ArgumentParser
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

DARK = '#181518'
INK = '#eee2d3'
MUTED = '#c5af9e'
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans'
CATALOG = [
    ('snake-eyes','Snake Eyes','02-Loaded-Dice',(62,50,485,465),
     [(152,82,473,359),(632,79,936,357),(1069,79,1390,355)]),
    ('zero-hour','Zero Hour','03-House-Always-Wins',(1015,74,1458,505),
     [(136,209,487,582),(593,211,922,593),(1068,215,1418,583)]),
]


def label(draw, position, text, size, bold=False, color=INK):
    font = ImageFont.truetype(FONT+('-Bold' if bold else '')+'.ttf',size)
    draw.text(position,text,font=font,fill=color)


def place(canvas, src, frame, crop=None, trim=True):
    image = Image.open(src).convert('RGBA')
    if crop:
        image = image.crop(crop)
    elif trim:
        bounds = image.getchannel('A').getbbox()
        if bounds:
            image = image.crop(bounds)
    x,y,w,h = frame
    image = ImageOps.contain(image,(w,h),Image.Resampling.LANCZOS)
    canvas.paste(image,(x+(w-image.width)//2,y+(h-image.height)//2),image)


def comparisons(out,refs):
    for key,title,ref_folder,part_crop,turns in CATALOG:
        folder = refs/ref_folder
        part = out/key
        canvas = Image.new('RGB',(1450,1490),DARK)
        draw = ImageDraw.Draw(canvas)
        label(draw,(30,18),title+' / DeØen V5 pilot',40,True)
        for col,(name,file,crop) in enumerate([
            ('Approved module',folder/'03-modular-five-piece-breakdown.png',part_crop),
            ('Editable Blender master',part/'master-hero.png',None),
            ('Packed GLB in DeØen',part/'runtime-hero.png',None),
        ]):
            x = 30+col*470
            label(draw,(x,84),name,24,True)
            place(canvas,file,(x,127,450,405),crop)
        for i,view in enumerate(('front','left','rear')):
            x=30+i*470
            label(draw,(x,565),view.title(),24,True)
            label(draw,(x,611),'Approved',17)
            label(draw,(x+160,611),'Master',17)
            label(draw,(x+324,611),'Runtime',17)
            place(canvas,folder/'02-front-left-side-back.png',(x,645,140,284),turns[i])
            place(canvas,part/f'master-{view}.png',(x+148,645,158,284))
            place(canvas,part/f'runtime-{view}.png',(x+309,645,148,284))
        label(draw,(30,965),'Master close-up',25,True)
        place(canvas,part/'master-detail.png',(30,1005,660,428))
        second = part/'master-rear-detail.png'
        if second.exists():
            label(draw,(730,965),'Master rear housing close-up',25,True)
            place(canvas,second,(730,1005,675,428))
        else:
            label(draw,(730,965),'Approved expression and material',25,True)
            place(canvas,folder/'01-approved-hero.png',(730,1005,675,428),(170,0,804,626))
        label(draw,(30,1448),'Reference crops and render framing are normalized for inspection.',17,color=MUTED)
        canvas.save(out/f'{key}-comparison.jpg',quality=93,optimize=True)


def outfits(out):
    evidence = out/'runtime-evidence'
    canvas = Image.new('RGB',(1560,1595),DARK)
    draw = ImageDraw.Draw(canvas)
    label(draw,(30,22),'DeØen V5 pilots / Runtime fitting',37,True)
    label(draw,(30,79),'Each group shows front, left and rear views of an existing rig pose.',21,color=MUTED)
    rows = [
        ('both-compact','still','Both pilots · compact / Still'),
        ('both-compact','wave','Both pilots · compact / Wave'),
        ('snake-street','walk','Snake Eyes · street / Walk'),
        ('snake-standard','smoke','Snake Eyes · standard / Smoke'),
        ('zero-street-legs','sit','Zero Hour · street legs / Sit'),
        ('zero-standard-legs','dice','Zero Hour · standard legs / Dice'),
    ]
    for i,(key,pose,title) in enumerate(rows):
        x = 22+(i%2)*772
        y = 128+(i//2)*481
        label(draw,(x+10,y),title,27,True)
        for j,view in enumerate(('front','left','rear')):
            place(canvas,evidence/f'{key}-{pose}-{view}.png',(x+10+j*250,y+48,241,407))
    canvas.save(out/'runtime-mixed-review.jpg',quality=92,optimize=True)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('out',type=Path)
    parser.add_argument('refs',type=Path)
    args = parser.parse_args()
    comparisons(args.out,args.refs)
    outfits(args.out)
