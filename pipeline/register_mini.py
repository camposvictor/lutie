# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14"]
# ///
"""Positions the cavaquinho bodies: the official Polybar Mini frames and plates.

uv run pipeline/register_mini.py --parts "<c. Polybar Max Builds>" --template "<Polybar Mini (Example).stl>"

The template is an assembled Mini with the Nomad (XPlorer) body, so that frame is fitted to it. The
others have the same lower sleeve, which fixes them; each plate then follows its own frame. The rest
of assembly.json is left unchanged. Both kits share the same controls, so the origin is the same:
the center of the strum bar.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from common import read_stl, read_template, sample_surface
from register import axis_rotations
from scipy.spatial import cKDTree

HERE = Path(__file__).parent
REFERENCE = "xplorer"
TEMPLATE_BODY, TEMPLATE_STRUM_BAR = 0, 21
# Assembled heights, the same as on the full-size bodies: the plates cover the frame on both sides.
FRAME_BACK, BACK_PLATE_BACK, FRONT_PLATE_FRONT = -34.03, -37.03, -5.03
FAR = 3.0


def walls(t, n):
    """Samples of the vertical walls only: the large flat faces match at any position."""
    p, normals = sample_surface(t, n)
    return p[np.abs(normals[:, 2]) < 0.2]


def pick(p, n):
    return p[np.random.default_rng(3).permutation(len(p))[:n]]


def misfit(tree, points):
    """Trimmed mean distance; anything beyond FAR counts the same, which also keeps the search fast."""
    d = np.minimum(tree.query(points, distance_upper_bound=FAR)[0], FAR)
    return float(np.sort(d)[: int(len(d) * 0.8)].mean())


def search(cost, xs, ys):
    """Minimum of cost(x, y): the grid, then ever finer steps around its best point."""
    best = min((cost(x, y), x, y) for x in xs for y in ys)
    for step in (0.5, 0.15, 0.05, 0.015):
        _, x0, y0 = best
        best = min((cost(x0 + i * step, y0 + j * step), x0 + i * step, y0 + j * step) for i in range(-3, 4) for j in range(-3, 4))
    return best


def upright_rotations(is_front):
    """The turns about Z with the print bed at the back. The front plates come either way up."""
    return [r for r in axis_rotations() if r[2, 2] == 1 or (is_front and r[2, 2] == -1)]


def fit_front(name, raw, rim, corner, left, place):
    """Half of the front: its outer wall follows the back plate. The halves are shorter: y looks further."""
    tree, trials = cKDTree(rim[:, :2]), []
    for r in upright_rotations(True):
        v = raw @ r.T
        lo, hi = v.min((0, 1)), v.max((0, 1))
        p = walls(v, 20_000)[:, :2]
        middle = (lo[0] + hi[0]) / 2
        p = pick(p[p[:, 0] < middle] if left else p[p[:, 0] > middle], 300)
        x, y = corner(lo, hi)
        trials.append((search(lambda a, b, p=p: misfit(tree, p + [a, b]), x + np.arange(-1, 1.1), y + np.arange(-25, 25.1)), r, FRONT_PLATE_FRONT - hi[2]))
    place(name, raw, trials)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", required=True, type=Path)
    parser.add_argument("--template", required=True, type=Path)
    args = parser.parse_args()
    config = json.loads((HERE / "parts.json").read_text())
    path = HERE / "assembly.json"
    assembly = json.loads(path.read_text())
    template, labels = read_template(args.template)
    bar = template[labels == TEMPLATE_STRUM_BAR].reshape(-1, 3)
    body = template[labels == TEMPLATE_BODY] - (bar.min(0) + bar.max(0)) / 2

    def place(name, raw, trials):
        """Keeps the rotation with the smallest misfit. Each trial: ((misfit, x, y), rotation, z)."""
        trials.sort(key=lambda c: c[0][0])
        (score, x, y), r, z = trials[0]
        t = np.array([x, y, z])
        assembly["parts"][name] = {
            "rotation": (r + 0).tolist(),
            "translation": np.round(t, 4).tolist(),
            "meanDeviation": round(score, 3),
        }
        if name.endswith("-frame"):  # the hollow body is the same frame alone
            assembly["parts"][name.replace("-mini-", "-mini-hollow-")] = assembly["parts"][name]
        placed = raw @ r.T + t
        print(f"{name:32s} misfit {score:5.3f}, other rotation {trials[1][0][0]:5.3f}  {placed.min((0, 1)).round(2)} {placed.max((0, 1)).round(2)}", flush=True)
        return placed

    def fit_inside(name, raw, target, z, is_front, anchors, reach):
        """Slides the part's walls over the target's, starting from the bounds given by `anchors`."""
        tree, trials = cKDTree(target), []
        for r in upright_rotations(is_front):
            v = raw @ r.T
            lo, hi = v.min((0, 1)), v.max((0, 1))
            p = pick(walls(v, 20_000), 300)
            x, y = anchors(lo, hi)
            around = np.arange(-reach, reach + 0.1, 1.0)
            trials.append((search(lambda a, b, p=p: misfit(tree, p + [a, b, z(lo, hi)]), x + around, y + around), r, z(lo, hi)))
        return place(name, raw, trials)

    def fit_sleeve(name, raw, sleeve):
        """The other way around: every point of the reference sleeve has to exist on this frame."""
        trials = []
        for r in upright_rotations(False):
            v = raw @ r.T
            lo, hi = v.min((0, 1)), v.max((0, 1))
            z = FRAME_BACK - lo[2]
            tree = cKDTree(walls(v, 60_000) + [0, 0, z])
            s = pick(sleeve, 200)
            # The neck runs near the middle of every body, and the foot is just below the controls.
            xs = np.arange(-30, 30.1, 2) - (lo[0] + hi[0]) / 2
            ys = np.arange(-150, -88, 2) - lo[1]
            trials.append((search(lambda a, b, s=s, tree=tree: misfit(tree, s - [a, b, 0]), xs, ys), r, z))
        return place(name, raw, trials)

    names = [k.removeprefix("body-").removesuffix("-mini") for k in config["modelSets"] if k.endswith("-mini")]
    sleeve = None
    for name in sorted(names, key=lambda n: n != REFERENCE):
        parts = {p["name"].removeprefix(f"{name}-mini-"): p for p in config["modelSets"][f"body-{name}-mini"] if "stl" in p}
        raw = {k: read_stl(args.parts / p["kit"] / p["stl"]) for k, p in parts.items()}

        def over(outer):
            """Centers the bounds on the outer part's."""
            c = (outer.min((0, 1)) + outer.max((0, 1))) / 2
            return lambda lo, hi: (c - (lo + hi) / 2)[:2]

        if sleeve is None:
            frame = fit_inside(parts["frame"]["name"], raw["frame"], walls(body, 80_000), lambda lo, hi: FRAME_BACK - lo[2], False, over(body), 1)
            p = walls(frame, 80_000)
            sleeve = p[(np.abs(p[:, 0]) < 22) & (p[:, 1] < -5) & (p[:, 1] > -92)]
        else:
            frame = fit_sleeve(parts["frame"]["name"], raw["frame"], sleeve)
        rim = walls(frame, 80_000)
        # The back plate sits 2 mm inside the frame all around, so the centers coincide.
        tree, trials, center = cKDTree(rim[:, :2]), [], over(frame)
        for r in upright_rotations(False):
            v = raw["back"] @ r.T
            lo, hi = v.min((0, 1)), v.max((0, 1))
            x, y = center(lo, hi)
            trials.append(((misfit(tree, pick(walls(v, 20_000), 2000)[:, :2] + [x, y]), x, y), r, BACK_PLATE_BACK - lo[2]))
        back = place(parts["back"]["name"], raw["back"], trials)
        rim = np.concatenate([rim, walls(back, 80_000)])
        for side in ("left", "right"):
            left = side == "left"

            def corner(lo, hi, left=left, back=back):
                x = back[..., 0].min() - lo[0] if left else back[..., 0].max() - hi[0]
                return x, (back[..., 1].min() + back[..., 1].max() - lo[1] - hi[1]) / 2

            fit_front(parts[f"front-{side}"]["name"], raw[f"front-{side}"], rim, corner, left, place)
    path.write_text(json.dumps(assembly, indent=2) + "\n")
    subprocess.run(["pnpm", "exec", "oxfmt", str(path)], cwd=HERE.parent, check=False, capture_output=True)


if __name__ == "__main__":
    main()
