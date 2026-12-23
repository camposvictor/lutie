# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14"]
# ///
"""Finds the assembled pose of each part from the template and writes assembly.json.

uv run pipeline/register.py --parts "<c. Polybar Max Builds>" --template "<Polybar Max (Example).stl>"

For each part: 24 axis-aligned rotations x 27 bounding-box alignments (min, center, max per axis),
scored by trimmed mean distance to the component surface, then point-to-plane ICP on the best ones.
Only proper rotations are tried, so no part is ever mirrored.
"""

import argparse
import itertools
import json
import subprocess
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from common import sample_surface, read_template, read_stl
from scipy.spatial import cKDTree

HERE = Path(__file__).parent


def axis_rotations():
    for perm in itertools.permutations(range(3)):
        for signs in itertools.product((1, -1), repeat=3):
            m = np.zeros((3, 3))
            m[range(3), perm] = signs
            if np.linalg.det(m) > 0:
                yield m


def trimmed_mean(d, fraction=0.8):
    k = int(d.shape[-1] * fraction)
    return np.partition(d, k, axis=-1)[..., :k].mean(-1)


def fit_icp(p, r, t, tree, q, nq, allow_rotation, steps=40):
    """Trimmed point-to-plane ICP. Translation only, unless `allow_rotation` is set."""
    for i in range(steps):
        x = p @ r.T + t
        d, j = tree.query(x)
        inliers = d <= np.quantile(d, 0.7) + 1e-6
        n, e = nq[j[inliers]], ((q[j[inliers]] - x[inliers]) * nq[j[inliers]]).sum(1)
        if allow_rotation:
            a = np.c_[np.cross(x[inliers] - t, n), n]
            s = np.linalg.lstsq(a.T @ a + 1e-3 * np.eye(6), a.T @ e, rcond=None)[0]
            w = s[:3]
            k = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
            u, _, v = np.linalg.svd((np.eye(3) + k) @ r)
            r, dt = u @ v, s[3:]
        else:
            dt = np.linalg.lstsq(n.T @ n + 1e-3 * np.eye(3), n.T @ e, rcond=None)[0]
        t = t + dt
        if i > 5 and np.linalg.norm(dt) < 1e-5:
            break
    return r, t


def surface_distance(x, tree, q, nq):
    """Distance to the surface; close to it, uses the plane to remove noise from sample spacing."""
    d, j = tree.query(x)
    return np.where(d < 0.6, np.abs(((x - q[j]) * nq[j]).sum(1)), d)


def register_part(part, triangles, component):
    a, _ = sample_surface(triangles, 6000)
    area = np.linalg.norm(np.cross(component[:, 1] - component[:, 0], component[:, 2] - component[:, 0]), axis=1).sum() / 2
    q, nq = sample_surface(component, int(np.clip(area * 8, 60_000, 600_000)), 1)
    tree = cKDTree(q)
    target_anchors = np.stack([component.min((0, 1)), component.max((0, 1))])
    target_anchors = np.stack([target_anchors[0], target_anchors.mean(0), target_anchors[1]])
    coarse_points = a[:250]
    candidates = []
    for r in axis_rotations():
        v = triangles.reshape(-1, 3) @ r.T
        part_anchors = np.stack([v.min(0), (v.min(0) + v.max(0)) / 2, v.max(0)])
        for e in itertools.product(range(3), repeat=3):
            t = np.array([target_anchors[e[k], k] - part_anchors[e[k], k] for k in range(3)])
            candidates.append((r, t))
    x = np.stack([coarse_points @ r.T + t for r, t in candidates])
    d = tree.query(x.reshape(-1, 3))[0].reshape(len(candidates), -1)
    order = np.argsort(trimmed_mean(d))[:40]
    refined = []
    for i in order:
        r, t = fit_icp(a[:1200], *candidates[i], tree, q, nq, False, 25)
        refined.append((trimmed_mean(tree.query(a[:1200] @ r.T + t)[0]), r, t))
    refined.sort(key=lambda z: z[0])
    # Nearly symmetric rotations tie on the quick score, so the full fit decides.
    distinct = []
    for _, r, t in refined:
        if len(distinct) < 6 and not any(np.allclose(r, z[0]) for z in distinct):
            distinct.append((r, t))
    finalists = []
    for r, t in distinct:
        r2, t2 = fit_icp(a, r, t, tree, q, nq, part.get("allowRotation", False))
        d = surface_distance(a @ r2.T + t2, tree, q, nq)
        finalists.append((np.minimum(d, 2).mean(), r2, t2, d))
    finalists.sort(key=lambda z: z[0])
    score, r, t, d = finalists[0]
    return r, t, d, score, finalists[1][0] if len(finalists) > 1 else None


def apply_fit(fit, triangles, r, t):
    """Applies the correction declared in parts.json for parts redesigned since the template was made."""
    if not fit:
        return r, t
    if fit.get("rotateZ"):
        c, s = np.cos(np.radians(fit["rotateZ"])), np.sin(np.radians(fit["rotateZ"]))
        r = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ r
    v = triangles.reshape(-1, 3) @ r.T
    center = (v.min(0) + v.max(0)) / 2
    t = np.array(t)
    if "center" in fit:
        t[:2] = np.array(fit["center"]) - center[:2]
    if "centerX" in fit:
        t[0] = fit["centerX"] - center[0]
    if "yMax" in fit:
        t[1] = fit["yMax"] - v[:, 1].max()
    if "zMin" in fit:
        t[2] = fit["zMin"] - v[:, 2].min()
    return r, t


def run_task(args):
    part, path, component = args
    return part["name"], register_part(part, read_stl(path), component)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", required=True, type=Path)
    parser.add_argument("--template", required=True, type=Path)
    parser.add_argument("--config", type=Path, default=HERE / "parts.json")
    parser.add_argument("--out", type=Path, default=HERE / "assembly.json")
    args = parser.parse_args()
    config = json.loads(args.config.read_text())
    template, labels = read_template(args.template)
    parts = [p for part_list in config["modelSets"].values() for p in part_list if "templateComponent" in p]
    batch = [(p, args.parts / p.get("kit", config["kit"]) / p["stl"], template[labels == p["templateComponent"]]) for p in parts]
    with ProcessPoolExecutor() as pool:
        registered = dict(pool.map(run_task, batch))

    # Contract origin: center of the strum bar in X and Y, with Z on its axis.
    strum_bar = template[labels == next(p for p in parts if p["name"] == "strum-bar")["templateComponent"]].reshape(-1, 3)
    origin = (strum_bar.min(0) + strum_bar.max(0)) / 2
    triangles_by_name = {p["name"]: read_stl(c) for p, c, _ in batch}
    # Parts of the other bodies (register_bodies.py) are left as they are.
    previous = json.loads(args.out.read_text()) if args.out.exists() else {"parts": {}}
    output = {**previous, "templateOrigin": origin.round(4).tolist()}
    for p in parts:
        r, t, d, score, runner_up = registered[p["name"]]
        r, t = apply_fit(p.get("fit"), triangles_by_name[p["name"]], r, t - origin)
        output["parts"][p["name"]] = {
            "rotation": np.round(r, 6).tolist(),
            "translation": np.round(t, 4).tolist(),
            "meanDeviation": round(float(d.mean()), 3),
            "deviationP50": round(float(np.median(d)), 3),
            "deviationP95": round(float(np.quantile(d, 0.95)), 3),
        }
        print(f"{p['name']:24s} mean {d.mean():6.3f}  p50 {np.median(d):6.3f}  p95 {np.quantile(d, .95):6.3f}"
              f"  score {score:.3f} / other rotation {runner_up if runner_up is None else round(runner_up, 3)}")
    args.out.write_text(json.dumps(output, indent=2) + "\n")
    # Keeps `pnpm format` passing.
    subprocess.run(["pnpm", "exec", "oxfmt", str(args.out)], cwd=HERE.parent, check=False, capture_output=True)


if __name__ == "__main__":
    main()
