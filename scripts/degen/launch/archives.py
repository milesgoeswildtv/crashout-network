"""Package local generation receipts, original Meshy files, and fitted candidates."""
from argparse import ArgumentParser
from hashlib import sha256
from html import escape
from pathlib import Path
import json
from zipfile import ZIP_STORED, ZipFile


def digest(path):
    value = sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1048576), b""):
            value.update(block)
    return value.hexdigest()


def pack(out, files):
    if out.exists():
        return
    partial = out.with_suffix(".partial")
    with ZipFile(partial, "w", ZIP_STORED, allowZip64=True) as archive:
        for source, name in files:
            archive.write(source, name)
    with ZipFile(partial) as archive:
        assert archive.testzip() is None, out
    partial.replace(out)


def main(root, delivery, portion):
    archives = delivery / "archives"
    archives.mkdir(parents=True, exist_ok=True)
    ledger = root / "ledger"
    jobs = json.loads((ledger / "plan.json").read_text())
    for wave in (1, 2, 3):
        pieces = [job for job in jobs if job["wave"] == wave]
        inputs = []
        if portion == "sources":
            inputs += [(root / "inputs" / f"pack-{p}.zip", f"reference-pack-{p}.zip") for p in (1, 2)]
            inputs += [(ledger / name, name) for name in ("plan.json", "credits.json")]
        for start in range(0, len(pieces), 4):
            files = []
            for job in pieces[start:start + 4]:
                id = job["id"]
                if portion == "sources":
                    source = root / "raw" / id
                    assert (source / "source.json").exists(), id
                    for asset in sorted(source.rglob("*")):
                        if asset.is_file() and not asset.name.endswith(".partial"):
                            files.append((asset, id + "/" + str(asset.relative_to(source))))
                    for event in ("intent", "result", "task"):
                        files.append((ledger / f"{id}.{event}.json", f"{id}/ledger/{event}.json"))
                else:
                    source = root / "runtime" / id
                    status = source / "status.json"
                    if not status.exists():
                        continue
                    for asset in sorted(source.rglob("*")):
                        if asset.is_file() and not asset.name.endswith(".partial") and asset.name != "working-source.glb" and "textures" not in asset.relative_to(source).parts:
                            files.append((asset, id + "/" + str(asset.relative_to(source))))
            if files:
                out = archives / f"wave-{wave}-{portion}-{start // 4 + 1:02}.zip"
                pack(out, files)
                print(out.name, out.stat().st_size, flush=True)
        if inputs:
            pack(archives / f"wave-{wave}-reference-receipts.zip", inputs if wave == 1 else inputs[2:])
    content = []
    for archive in sorted(archives.glob("*.zip")):
        content.append({"archive": archive.name, "bytes": archive.stat().st_size, "sha256": digest(archive)})
    (delivery / "archive-checksums.json").write_text(json.dumps(content, indent=2) + "\n")
    links = "".join(f'<li><a href="archives/{escape(asset["archive"])}">{escape(asset["archive"])}</a> '
                    f'({asset["bytes"] / 1048576:.1f} MiB)</li>' for asset in content)
    (delivery / "archives.html").write_text('<!doctype html><meta charset="utf-8"><title>DeØen launch archives</title>'
        '<h1>DeØen launch production archives</h1><p>Sources contain unmodified Meshy downloads and embedded maps. '
        'Runtime packages contain fitted candidates and test evidence available at packaging time. '
        'Production approval remains pending.</p><ul>' + links + '</ul><a href="archive-checksums.json">SHA-256 inventory</a>')


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("delivery", type=Path)
    parser.add_argument("portion", choices=("sources", "runtime"))
    args = parser.parse_args()
    main(args.root, args.delivery, args.portion)
