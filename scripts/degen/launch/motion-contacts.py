"""Record local triangle overlaps for each rendered motion sample."""
from pathlib import Path
import sys
import json

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "factory"))
from surface import motion_contacts

root = Path(sys.argv[-1])
report = {}
for file in sorted((root / "evidence").glob("*-short-motion-transforms.json")):
    item = file.name.removesuffix("-short-motion-transforms.json")
    raw = root / "runtime" / item / (item + "-raw.glb")
    inputs = json.loads(file.read_text())
    findings = []
    for clip in inputs:
        try:
            contacts = motion_contacts(raw, clip["samples"])
            findings.append({"pose": clip["pose"], "samples": len(clip["samples"]), "contacts": contacts})
        except (AssertionError, KeyError, RuntimeError) as error:
            findings.append({"pose": clip["pose"], "error": str(error), "samples": len(clip["samples"])})
    report[item] = findings
(root / "evidence" / "mechanical-clearance.json").write_text(json.dumps({
    "method":"Triangle overlaps on sampled local body motion. Boundary contact is reported for review.",
    "results": report}, indent=2) + "\n")
print(json.dumps({item: sum(len(clip.get("contacts",[])) for clip in findings) for item,findings in report.items()}))
