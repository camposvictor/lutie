# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["numpy>=2", "scipy>=1.14", "trimesh>=4.5", "embreex>=2.17.7.post6"]
# ///
"""Checks a body's assembly and updates validation.json: deviation from template, fit and collisions.

Stratocaster and base parts have a template. For the other bodies, `matchFraction` is the fraction of the
surface equal to the reference part (neck channel, whammy window), and `gap` is the distance from
the part to its nearest neighbor on the guitar: close to zero means they touch.

uv run pipeline/validate.py --parts "<c. Polybar Max Builds>" --template "<Polybar Max (Example).stl>" --body marceline
"""

import argparse
import fcntl
import itertools
import json
from pathlib import Path

import numpy as np
from common import assemble, load_recipe, read_template, sample_surface
from trim import whammy_sets
from scipy.spatial import cKDTree
from trimesh import Trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

HERE = Path(__file__).parent
SAMPLES = 12_000
BODIES = ("stratocaster", "xplorer", "les-paul", "warlock", "marceline")


def surface_distance(x, tree, q, nq, near_limit=0.6):
    """Close to the surface, uses the distance to the plane, which sample spacing does not affect."""
    d, j = tree.query(x)
    return np.where(d < near_limit, np.abs(((x - q[j]) * nq[j]).sum(1)), d)


def boxes_touch(a, b, margin):
    """Do the bounds of the two parts touch, within the given margin in mm?"""
    apart = (a.min((0, 1)) > b.max((0, 1)) + margin) | (b.min((0, 1)) > a.max((0, 1)) + margin)
    return not apart.any()


def shown_together(a, b, model_sets):
    """Do the two parts, given as (model set, name), appear on the same guitar?"""
    set_a, set_b = sorted((a[0], b[0]), key=lambda c: (c != "base", not c.startswith("body-"), c))
    if set_a == set_b:
        return True
    if set_a == "base":
        return not (set_b.startswith("headstock-") and "flat-cap" in (a[1], b[1]))
    return set_a.startswith("body-") and not set_a.endswith("-hollow") and set_b in whammy_sets(model_sets, set_a.removeprefix("body-"))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", required=True, type=Path)
    parser.add_argument("--template", required=True, type=Path)
    parser.add_argument("--trimmed", type=Path, help="folder with the .f32 files: also measures the visible surface alone")
    parser.add_argument("--body", required=True, help="stratocaster also validates the base; the others only their own parts")
    parser.add_argument("--layer", type=Path, help="folder with a layer over the public models: validates only its sets")
    args = parser.parse_args()
    config, assembly, own = load_recipe(args.layer)
    model_sets = assemble(args.parts, config, assembly)
    # Only the requested guitar; the base is always included, as a neighbor.
    owner = {c: next((i for i in (args.body, *BODIES) if c.removesuffix("-hollow").removesuffix("-mini").endswith(i)), "stratocaster") for c in model_sets}
    targets = [c for c in model_sets if c in own and owner[c] == args.body]
    references = {p["reference"] for c in targets for p in config["modelSets"][c] if "reference" in p}
    reference_parts = {k: t for d in model_sets.values() for k, t in d.items() if k in references}
    model_sets = {c: d for c, d in model_sets.items() if c in targets or c == "base"}
    has_template = any("templateComponent" in p for c in targets for p in config["modelSets"][c])
    if has_template:
        template, labels = read_template(args.template)
        template = template - np.array(assembly["templateOrigin"])

    report = {"deviations": {}, "collisions": []}
    for part_list in (config["modelSets"][c] for c in targets):
        for p in part_list:
            if "templateComponent" not in p:
                continue
            q, nq = sample_surface(template[labels == p["templateComponent"]], 400_000, 1)
            tree = cKDTree(q)
            t = next(c[p["name"]] for c in model_sets.values() if p["name"] in c)
            row = {}
            surfaces = {"part": t}
            if args.trimmed:
                surfaces["visible"] = np.fromfile(args.trimmed / f"{p['name']}.f32", "<f4").reshape(-1, 3, 3).astype(float)
            for label, triangles in surfaces.items():
                d = surface_distance(sample_surface(triangles, SAMPLES)[0], tree, q, nq)
                row[label] = {"mean": round(float(d.mean()), 3), "p95": round(float(np.quantile(d, 0.95)), 3)}
            report["deviations"][p["name"]] = row
            print(f"{p['name']:24s}", "  ".join(f"{k}: mean {v['mean']:.3f} p95 {v['p95']:.3f}" for k, v in row.items()))

    parts = {(c, k): t for c, d in model_sets.items() for k, t in d.items()}
    # Base parts are checked against each other only with the Stratocaster; otherwise they are just neighbors.
    own_parts = {k: t for k, t in parts.items() if k[0] in targets}
    parts = {k: t for k, t in parts.items() if k in own_parts or any(boxes_touch(t, n, 2) for n in own_parts.values())}
    intersectors, samples = {}, {}
    for key, t in parts.items():
        faces = np.arange(len(t) * 3).reshape(-1, 3)
        intersectors[key] = RayMeshIntersector(Trimesh(t.reshape(-1, 3), faces, process=False))
        s = sample_surface(t, SAMPLES, 3)[0]
        q, nq = sample_surface(t, 250_000, 4)
        samples[key] = (s, cKDTree(q), q, nq)

    report["fits"] = {}
    for (c, name), (s, *_) in samples.items():
        p = next(p for p in config["modelSets"][c] if p["name"] == name)
        if "templateComponent" in p:
            continue
        a, row = (c, name), {}
        neighbors = [b for b in parts if b != a and shown_together(a, b, model_sets) and boxes_touch(parts[a], parts[b], 2)]
        # 25th closest point, so as not to depend on a single one. 99: nothing within 5 mm.
        gaps = [float(np.sort(samples[b][1].query(s, distance_upper_bound=5)[0])[24]) for b in neighbors]
        row["gap"] = round(min([99.0, *gaps]), 3)
        if "reference" in p:
            q, nq = sample_surface(reference_parts[p["reference"]], 250_000, 4)
            row["matchFraction"] = round(float((surface_distance(s, cKDTree(q), q, nq) < 0.1).mean()), 2)
        report["fits"][name] = row
        print(f"{name:28s}", row)
    print("\ncollisions deeper than 0.15 mm")
    for a, b in itertools.combinations(parts, 2):
        if not shown_together(a, b, model_sets) or (a[0] == b[0] == "base" and args.body != "stratocaster"):
            continue
        if not boxes_touch(parts[a], parts[b], 0):
            continue
        depth, count = 0.0, 0
        for x, y in ((a, b), (b, a)):
            s = samples[x][0]
            inside = np.ones(len(s), bool)
            for d in ((0.577, 0.211, 0.789), (-0.31, 0.9, -0.3), (0.12, -0.44, 0.89)):
                k = np.flatnonzero(inside)
                if not len(k):
                    break
                _, i, _ = intersectors[y].intersects_location(s[k], np.tile(np.array(d) / np.linalg.norm(d), (len(k), 1)))
                inside[k] = np.bincount(i, minlength=len(k)) % 2 == 1
            if inside.any():
                depths = surface_distance(s[inside], *samples[y][1:], near_limit=1.2)
                depth = max(depth, float(np.quantile(depths, 0.99)))
                count += int((depths > 0.15).sum())
        if depth > 0.15 and count > 5:
            report["collisions"].append({"a": a[1], "b": b[1], "depth": round(depth, 2), "samples": count})
            print(f"{a[1]:24s} {b[1]:24s} {depth:5.2f} mm  {count} of {2 * SAMPLES} samples")
    # Merges with what the other bodies already wrote. Parallel runs take turns on the lock.
    report_path = (args.layer or HERE) / "validation.json"
    names = {p["name"] for c in targets for p in config["modelSets"][c]}
    with open(HERE / "validate.py") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        previous = json.loads(report_path.read_text()) if report_path.exists() else {}
        for key in ("deviations", "fits"):
            others = {k: v for k, v in previous.get(key, {}).items() if k not in names}
            report[key] = dict(sorted({**others, **report[key]}.items()))
        report["collisions"] += [c for c in previous.get("collisions", []) if not names & {c["a"], c["b"]}]
        report["collisions"].sort(key=lambda c: (c["a"], c["b"]))
        report_path.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
