"""Compose concept, previous runtime, refined master and refined runtime evidence."""
from argparse import ArgumentParser
from pathlib import Path

from PIL import Image, ImageDraw

from sheets import CATALOG, DARK, MUTED, label, place


def comparison(out, references):
    for key,title,reference_name,part_crop,turn_crops in CATALOG:
        refs=references/reference_name
        part=out/key
        canvas=Image.new('RGB',(1780,1680),DARK)
        draw=ImageDraw.Draw(canvas)
        label(draw,(28,20),title+' / DeØen high-fidelity experiment',42,True)
        cols=(28,464,901,1338)
        labels=('Approved module','Previous runtime pilot','Refined Blender master','Refined runtime GLB')
        for x,text in zip(cols,labels):
            label(draw,(x,84),text,25,True)
        place(canvas,refs/'03-modular-five-piece-breakdown.png',(cols[0],122,415,396),part_crop)
        place(canvas,part/'previous-hero.png',(cols[1],122,415,396),trim=False)
        place(canvas,part/'master-hero.png',(cols[2],122,415,396),trim=False)
        place(canvas,part/'refined-hero.png',(cols[3],122,415,396),trim=False)
        for y, view, crop in zip((529,781,1033),('front','left','rear'),turn_crops):
            label(draw,(cols[0],y),view.title(),24,True)
            place(canvas,refs/'02-front-left-side-back.png',(cols[0],y+34,415,212),crop)
            for x,name in zip(cols[1:],('previous','master','refined')):
                place(canvas,part/f'{name}-{view}.png',(x,y+34,415,212),trim=False)
        label(draw,(cols[0],1288),'Detail views',24,True)
        place(canvas,refs/'03-modular-five-piece-breakdown.png',(cols[0],1324,415,290),part_crop)
        for x,name in zip(cols[1:],('previous','master','refined')):
            place(canvas,part/f'{name}-detail.png',(x,1324,415,290),trim=False)
        label(draw,(28,1642),'Previous and refined runtime images share DeØen camera, stage lighting, scale and crop. Concept crops identify the target.',
              18,color=MUTED)
        canvas.save(out/f'{key}-high-fidelity-comparison.jpg',quality=93,optimize=True)


def supporting(out):
    source=out/'mixed'
    canvas=Image.new('RGB',(1540,1440),DARK)
    draw=ImageDraw.Draw(canvas)
    label(draw,(25,20),'DeØen high-fidelity pilots / Mixed fit',37,True)
    label(draw,(25,73),'Existing catalogue parts and attachments · Front, side and rear',20,color=MUTED)
    samples=[
        ('both-compact','still','Both pilots / Still'),
        ('both-compact','wave','Both pilots / Wave'),
        ('snake-street','walk','Snake Eyes / Walk'),
        ('snake-standard','smoke','Snake Eyes / Smoke'),
        ('zero-street-legs','sit','Zero Hour / Sit'),
        ('zero-standard-legs','dice','Zero Hour / Dice pose'),
    ]
    for i,(name,pose,title) in enumerate(samples):
        x=25+i%2*754
        y=112+i//2*432
        label(draw,(x,y),title,24,True)
        for j,angle in enumerate(('front','left','rear')):
            place(canvas,source/f'{name}-{pose}-{angle}.png',(x+j*245,y+41,237,365))
    canvas.save(out/'mixed-runtime-comparison.jpg',quality=92,optimize=True)

    canvas=Image.new('RGB',(1280,765),DARK)
    draw=ImageDraw.Draw(canvas)
    label(draw,(25,22),'Zero Hour / Geometry budget control',36,True)
    folder=out/'zero-hour'
    for x,label_text,name in [(25,'Experimental geometry','refined-detail.png'),
                              (639,'Sub-30,000-triangle control','geometry-control-detail.png')]:
        label(draw,(x,85),label_text,24,True)
        place(canvas,folder/name,(x,122,600,601),trim=False)
    label(draw,(25,729),'Same bake and stage. The control simplifies experimental topology; it retains the same texture maps.',18,color=MUTED)
    canvas.save(out/'zero-hour-geometry-control.jpg',quality=93,optimize=True)


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('out',type=Path)
    parser.add_argument('refs',type=Path)
    args=parser.parse_args()
    comparison(args.out,args.refs)
    supporting(args.out)
