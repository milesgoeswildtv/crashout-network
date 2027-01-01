"""Record local triangle overlaps for each rendered motion sample."""
from pathlib import Path
import sys
import json

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "factory"))
from surface import motion_contacts

root = Path(sys.argv[-1])
report = {}
evidence = root / "evidence"
suffix = "-sweep-motion-transforms.json" if any(evidence.glob("*-sweep-motion-transforms.json")) else "-short-motion-transforms.json"
for file in sorted(evidence.glob("*" + suffix)):
    item = file.name.removesuffix(suffix)
    raw = root / "runtime" / item / (item + "-raw.glb")
    inputs = json.loads(file.read_text())
    findings = []
    for clip in inputs:
        try:
            contacts = motion_contacts(raw, clip["samples"], classify=True)
            findings.append({"pose": clip["pose"], "samples": len(clip["samples"]), "contacts": contacts})
        except (AssertionError, KeyError, RuntimeError) as error:
            findings.append({"pose": clip["pose"], "error": str(error), "samples": len(clip["samples"])})
    report[item] = findings
(root / "evidence" / "mechanical-clearance.json").write_text(json.dumps({
    "method": "Triangle overlaps in the mechanism's local frame. Crossing pairs straddle both triangle planes by "
              "more than 0.25 mm. Edge contacts remain in the record for review. Sampling cannot detect containment.",
    "results": report}, indent=2) + "\n")
print(json.dumps({item: sum(len(clip.get("contacts",[])) for clip in findings) for item,findings in report.items()}))
