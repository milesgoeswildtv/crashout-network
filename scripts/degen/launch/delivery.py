"""Create the itemized review and collect rendered evidence in the shared downloads directory."""
from argparse import ArgumentParser
import csv
from html import escape
import json
from pathlib import Path
from shutil import copyfile
from statistics import median
from PIL import Image, ImageDraw, ImageFont, ImageOps

DISPLAY = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
TEXT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'


def get(path, fallback=None):
    return json.loads(path.read_text()) if path.exists() else fallback


def copy(path, destination):
    if path.is_file():
        destination.parent.mkdir(parents=True, exist_ok=True)
        copyfile(path, destination)
        return True
    return False


def montage(delivery, sets):
    view = delivery / 'renders'
    colors = '#1f1920', '#eee5df'
    board = Image.new('RGB', (1440, 1510), colors[0])
    ink = ImageDraw.Draw(board)
    ink.text((36, 30), 'DeØen / Launch set renders', fill=colors[1], font=ImageFont.truetype(DISPLAY, 42))
    for n, collection in enumerate(sets):
        x, y = 22 + 475 * (n % 3), 111 + 460 * (n // 3)
        art = view / (collection['id'] + '-hero.webp')
        ink.rectangle((x, y, x+452, y+411), fill='#2b2329')
        if art.exists():
            with Image.open(art) as image:
                placed = ImageOps.contain(image.convert('RGBA'), (426, 402))
                board.paste(placed, (x + (453-placed.width)//2, y + (412-placed.height)//2), placed)
        ink.text((x + 12, y + 420), collection['name'], fill=colors[1], font=ImageFont.truetype(DISPLAY, 24))
    board.save(delivery / 'nine-launch-sets.jpg', quality=93)


def comparisons(root, delivery, sets, jobs):
    for collection in sets:
        out = Image.new('RGB', (1440, 1080), '#181519')
        draw = ImageDraw.Draw(out)
        draw.text((30, 20), collection['name'], fill='#f0e6df', font=ImageFont.truetype(DISPLAY, 38))
        draw.text((30, 67), 'Approved isolated input / Native runtime candidate', fill='#d8bcab',
                  font=ImageFont.truetype(TEXT, 19))
        for i, item in enumerate(collection['pieces']):
            job = jobs[item['id']]
            files = [Path(job['views'][0]['file']), root / 'runtime' / item['id'] / (item['id'] + '.webp')]
            x = 25 + 282 * i
            draw.text((x, 108), item['name'], fill='#f0e6df', font=ImageFont.truetype(DISPLAY, 19))
            for n, path in enumerate(files):
                y = 153 + n * 345
                draw.rectangle((x, y, x+265, y+295), fill='#2a252c')
                if path.exists():
                    with Image.open(path) as image:
                        image = ImageOps.contain(image.convert('RGBA'), (249, 270))
                        out.paste(image, (x+(266-image.width)//2, y+(296-image.height)//2), image)
                draw.text((x+7, y+302), 'Approved input' if n == 0 else 'Runtime candidate', fill='#dec8b9',
                          font=ImageFont.truetype(TEXT, 14))
        draw.text((29, 916), 'Review pending. Joint-envelope results and item status are recorded separately.',
                  fill='#dec8b9', font=ImageFont.truetype(TEXT, 22))
        folder = delivery / 'comparisons'
        folder.mkdir(exist_ok=True)
        out.crop((0, 0, 1440, 960)).save(folder / (collection['id'] + '.jpg'), quality=91)


def main(root, output, reference):
    output.mkdir(parents=True, exist_ok=True)
    evidence = root / 'evidence'
    plan = get(root / 'ledger' / 'plan.json')
    jobs = {j['id']: j for j in plan}
    sets = get(reference)
    desktop = get(evidence / 'launch-desktop.json', {})
    neutral = desktop.get('neutral') or {}
    rows = []
    for job in plan:
        id = job['id']
        runtime = root / 'runtime' / id
        status = get(runtime / 'status.json', {})
        manifest = get(root / 'raw' / id / 'source.json', {})
        raw = manifest.get('source', {})
        metrics = status.get('metrics', {}) if status.get('textureTransfer') else {}
        picture = output / 'pieces' / (id + '.webp')
        if metrics:
            copy(runtime / (id + '.webp'), picture)
        rows.append({
            'id': id, 'name': job['name'], 'wave': job['wave'], 'slot': job['slot'], 'collection': job['collection'],
            'task_id': manifest.get('submission', {}).get('task_id'),
            'Meshy': manifest.get('task', {}).get('status', 'pending'), 'charged_credits': job['cost'],
            'original_bytes': raw.get('bytes'), 'runtime_bytes': metrics.get('bytes'),
            'runtime_triangles': metrics.get('triangles'), 'runtime_primitives': metrics.get('primitives'),
            'runtime_textures': [texture['size'] for texture in metrics.get('textures', ())],
            'motion_configured': status.get('fit', {}).get('motionConfigured'), 'fit_status': status.get('stage', 'pending'),
            'outfits_with_findings': neutral.get('perItem', {}).get(id) if neutral else None,
            'approval': 'pending', 'notes': status.get('error', ''),
        })
    (output / 'itemized-production.json').write_text(json.dumps(rows, indent=2) + '\n')
    with (output / 'itemized-production.csv').open('w', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    for mask in ('*.webp', '*.mp4', '*.json'):
        for file in evidence.glob(mask):
            copy(file, output / 'renders' / file.name)
    copy(root / 'exchange' / 'offer-index.json', output / 'exchange-offers.json')
    copy(root / 'ledger' / 'credits.json', output / 'meshy-credit-ledger.json')
    montage(output, sets)
    comparisons(root, output, sets, jobs)

    performance = {}
    for variant in ('legacy-desktop', 'legacy-mobile', 'launch-desktop', 'launch-mobile'):
        report = get(evidence / ('benchmark-' + variant + '.json'), get(evidence / (variant + '.json'), {}))
        frames = [value for sample in report.get('performance') or [] for value in sample['drawMilliseconds']]
        performance[variant] = dict(raw=bool(report), measuredParts=report.get('loaded', 0), renderFrames=len(frames),
             medianDrawMs=round(median(frames), 3) if frames else None,
             medianDecodeMs=round(median(load['ms'] for load in report.get('load', [])), 2) if report.get('load') else None,
             drawCalls=[sample['render']['calls'] for sample in report.get('performance') or []],
             triangles=[sample['render']['triangles'] for sample in report.get('performance') or []],
             textureObjects=[sample['render']['textures'] for sample in report.get('performance') or []],
             driver=report.get('driver'))
    first_three = {}
    for key in ('legacy-desktop','legacy-mobile','launch-desktop','launch-mobile'):
        source = get(evidence / ('benchmark-' + key + '.json'), {})
        frames = [time for sample in (source.get('performance') or [])[:3] for time in sample['drawMilliseconds']]
        loads = [record['ms'] for record in (source.get('load') or [])[:15]]
        if frames and loads:
            first_three[key] = {'medianSynchronizedFrameMs':round(median(frames),2), 'medianLoadAndDecodeMs':round(median(loads),2)}
    performance['likeForLikeOpeningFifteen'] = first_three
    sizes = {row['id']: row for row in rows if row['runtime_bytes']}
    performance['launchSets'] = {}
    for collection in sets:
        group = [sizes.get(piece['id']) for piece in collection['pieces']]
        if any(not row for row in group):
            continue
        performance['launchSets'][collection['id']] = {
            'GLBBytes': sum(row['runtime_bytes'] for row in group),
            'triangles': sum(row['runtime_triangles'] for row in group),
            'primitives': sum(row['runtime_primitives'] for row in group),
            'estimatedRGBA8TextureBytesWithMips': int(sum(w*h*4*4/3 for row in group for w,h in row['runtime_textures'])),
        }
    (output / 'performance-summary.json').write_text(json.dumps(performance, indent=2) + '\n')
    launch_cards = ''
    for collection in sets:
        id, name = collection['id'], escape(collection['name'])
        launch_cards += f'<section><h2>{name}</h2><a href="comparisons/{id}.jpg">Five-piece comparison sheet</a> · '
        launch_cards += ' · '.join(f'<a href="renders/{id}-{view}.webp">{view}</a>'
            for view in ('hero','front','left','rear','mixed') if (output / 'renders' / (id + '-' + view + '.webp')).exists())
        launch_cards += f'<img src="renders/{id}-hero.webp" alt="{name} runtime set render" loading="lazy"></section>'
    videos = ' · '.join(f'<a href="renders/{escape(file.name)}">{escape(file.stem.removesuffix("-motion").removeprefix("drop-head-").removeprefix("drop-torso-").replace("-", " ").title())}</a>'
        for file in sorted((output / 'renders').glob('*.mp4')))
    (output / 'review.html').write_text(
        '<!doctype html><meta charset="utf-8"><title>DeØen launch review</title>'
        '<style>body{background:#1f1920;color:#eee5df;font:16px system-ui;margin:2rem}a{color:#e5b6a7}main{display:grid;'
        'grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:1rem}img{display:block;width:100%;max-width:400px}section{'
        'border:1px solid #99847a;padding:1rem}</style><h1>DeØen launch review</h1>'
        '<p>Images below are generated-model runtime renders. Some candidates have unresolved fit or motion findings.</p>'
        '<p><a href="archives.html">Download archives</a> · <a href="itemized-production.csv">Production ledger</a>'
        ' · <a href="renders/launch-desktop.json">Compatibility</a> · <a href="checkout-verification.json">Checkout test</a>'
        ' · <a href="performance-summary.json">Performance</a></p>'
        + ('<h2>Mechanism footage</h2><p>' + videos + '</p>' if videos else '')
        + '<main>' + launch_cards + '</main>')
    print(json.dumps({'models': sum(bool(row['runtime_bytes']) for row in rows), 'rendered_outfits': len(list((output / 'renders').glob('*-hero.webp'))),
                      'neutral': {'tested': neutral.get('tested'), 'failed': neutral.get('failures')}, 'credits': sum(row['charged_credits'] for row in rows)}))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('production', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--catalogue', type=Path, default=Path('src/degen/launch/reference.json'))
    args = parser.parse_args()
    main(args.production, args.output, args.catalogue)
