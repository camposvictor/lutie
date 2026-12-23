# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14"]
# ///
"""Positions the bodies that have no assembled template, using the registered Stratocaster as reference.

uv run pipeline/register_bodies.py --parts "<c. Polybar Max Builds>" [--only body-xplorer,...]

Every body repeats the central region: neck channel, whammy window, sleeves and headstock foot.
Parts with `reference` in parts.json: 24 rotations; on each axis the translation comes from
correlating the flat-face positions of both parts; the one covering most of the shared region wins.
Parts with `touches` (the wings): bounds of the body's own plate plus 2 mm, then fitted by contact.
Parts with `copyOf` inherit another part's pose; `pose` follows holes and slots measured on the mesh.
Stratocaster entries in assembly.json are left unchanged.
"""

import argparse
import itertools
import json
import subprocess
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from common import sample_surface, read_stl, normals_and_areas
from register import surface_distance, apply_fit, axis_rotations
from scipy.spatial import cKDTree

HERE = Path(__file__).parent
STEP = 0.05
# Regions shared by every body, in assembled-guitar mm: (xmin, xmax, ymin, ymax).
REGIONS = {
    "channel": [(-21, 21, -110, 60)],
    "channel-and-whammy": [(-21, 21, -110, 60), (32, 71, -108, -46)],
    "whammy": [(32, 71, -108, -46)],
    "all": [(-1e3, 1e3, -1e3, 1e3)],
    "headstock-foot": [(-1e3, 1e3, 398, 404)],
}


def in_region(p, region):
    return np.any([(p[:, 0] > a) & (p[:, 0] < b) & (p[:, 1] > c) & (p[:, 1] < d) for a, b, c, d in REGIONS[region]], axis=0)


def face_profile(t, axis, sign, start, n):
    """Area of the flat faces perpendicular to an axis, by position. The square root keeps one face from dominating."""
    normals, area = normals_and_areas(t)
    k = normals[:, axis] * sign > 0.9995
    i = np.round((t[k, 0, axis] - start) / STEP).astype(int)
    ok = (i >= 0) & (i < n)
    return np.sqrt(np.bincount(i[ok], area[k][ok], minlength=n))


def candidate_offsets(ref, new, axis, count):
    """Best translations of `new` along one axis, by profile correlation."""
    n = 2**15
    a0, b0 = ref[..., axis].min() - 5, new[..., axis].min() - 5
    correlation = 0
    for sign in (1, -1):
        a, b = face_profile(ref, axis, sign, a0, n), face_profile(new, axis, sign, b0, n)
        correlation = correlation + np.fft.irfft(np.fft.rfft(a) * np.conj(np.fft.rfft(b)), n)
    offsets = []
    for _ in range(count):
        i = int(np.argmax(correlation))
        offsets.append((i if i < n / 2 else i - n) * STEP + a0 - b0)
        correlation[np.arange(i - 6, i + 7) % n] = -1
    return offsets


def align_to_reference(triangles, ref, region, bed_normal, side, rotation=None):
    centers = ref.mean(1)
    shared = ref[in_region(centers, region)]
    points, normals = sample_surface(ref, 60_000)
    k = in_region(points, region)
    points, normals = points[k], normals[k]
    # Half of the samples go on vertical walls: the large face matches at any position.
    wall = np.abs(normals[:, 2]) < 0.5
    points = np.concatenate([points[wall][:3000], points[~wall][:3000]])
    normals = np.concatenate([normals[wall][:3000], normals[~wall][:3000]])
    order = np.random.default_rng(5).permutation(len(points))
    points, normals = points[order], normals[order]
    area = normals_and_areas(triangles)[1].sum()
    q, nq = sample_surface(triangles, int(np.clip(area * 6, 100_000, 700_000)), 1)
    tree = cKDTree(q)
    height = np.ptp(ref[..., 2])
    candidates = []
    for r in axis_rotations():
        if not np.allclose(r[:, 2], bed_normal):  # same face on the print bed as the reference
            continue
        if rotation is not None and not np.allclose(r, rotation):
            continue
        new = triangles @ r.T
        if region != "headstock-foot" and abs(np.ptp(new[..., 2]) - height) > 0.6:
            continue
        for t in itertools.product(*(candidate_offsets(shared, new, e, 12) for e in range(3))):
            t = np.array(t)
            x0, x1 = new[..., 0].min() + t[0], new[..., 0].max() + t[0]
            if (side == "left" and x1 > 3) or (side == "right" and x0 < -3):
                continue
            d = tree.query((points[:500] - t) @ r, distance_upper_bound=2)[0]
            candidates.append(((d < 0.35).mean(), r, t))
    candidates.sort(key=lambda c: -c[0])
    finalists = []
    for _, r, t in candidates[:25]:
        for _ in range(8):  # point-to-plane refinement using only what already matches
            x = (points - t) @ r
            d, j = tree.query(x, distance_upper_bound=0.5)
            j = np.minimum(j, len(q) - 1)
            matched = (d < 0.5) & (((normals @ r) * nq[j]).sum(1) > 0.95)
            if matched.sum() < 50:
                break
            e, n = ((q[j[matched]] - x[matched]) * nq[j[matched]]).sum(1), nq[j[matched]]
            inliers = np.abs(e) < 0.15
            step = np.linalg.lstsq(n[inliers].T @ n[inliers] + 1e-3 * np.eye(3), n[inliers].T @ e[inliers], rcond=None)[0]
            t = t - r @ step
        d = surface_distance((points - t) @ r, tree, q, nq)
        finalists.append(((d < 0.05).mean(), r, t, d))
    finalists.sort(key=lambda c: -c[0])
    score, r, t, d = finalists[0]
    runner_up = next((c[0] for c in finalists if not np.allclose(c[1], r) or np.linalg.norm(c[2] - t) > 0.5), 0)
    return r, t, d, score, runner_up


def align_by_contact(triangles, plates, side):
    """Wing: the plate outline plus 2 mm, then the smallest gap that does not cut through."""
    p = np.concatenate(plates)
    target_min, target_max = p.min((0, 1)) - 2, p.max((0, 1)) + 2
    points, point_normals = sample_surface(p, 60_000)
    side_wall = np.abs(point_normals[:, 2]) < 0.1  # only the vertical flanges touch the wing
    points, point_normals = points[side_wall][:8000], point_normals[side_wall][:8000]
    q, nq = sample_surface(triangles, 300_000, 1)
    tree = cKDTree(q)
    finalists = []
    for r in axis_rotations():
        v = triangles.reshape(-1, 3) @ r.T
        a, b = v.min(0), v.max(0)
        if abs(b[2] - a[2] - 26) > 0.6 or r[2, 2] < 0.5:  # print bed side at the back, as on the Stratocaster
            continue
        # In x the wing ends at the sleeve, 18.5 mm from center; in y, edges aligned or centered.
        x0 = -18.5 - b[0] if side == "left" else 18.5 - a[0]
        for y0 in (target_min[1] - a[1], target_max[1] - b[1], (target_min[1] + target_max[1] - a[1] - b[1]) / 2):
            t = np.array([x0, y0, -34.03 - a[2]])
            for _ in range(15):
                x = (points - t) @ r
                d, j = tree.query(x, distance_upper_bound=1.2)
                j = np.minimum(j, len(q) - 1)
                # Plate flange against the inner wall of the wing: opposite, horizontal normals.
                touching = (d < 1.2) & (((point_normals @ r) * nq[j]).sum(1) < -0.95)
                if touching.sum() < 100:
                    break
                n = nq[j[touching]] @ r.T
                e = ((q[j[touching]] - x[touching]) * nq[j[touching]]).sum(1)
                e = e - np.median(e)
                step = np.linalg.lstsq(n[:, :2].T @ n[:, :2] + np.eye(2), n[:, :2].T @ e, rcond=None)[0]
                t = t - np.r_[step, 0]
            x = (points - t) @ r
            d, j = tree.query(x, distance_upper_bound=1.2)
            j = np.minimum(j, len(q) - 1)
            touching = (d < 1.2) & (((point_normals @ r) * nq[j]).sum(1) < -0.95)
            gap = -((q[j[touching]] - x[touching]) * nq[j[touching]]).sum(1) if touching.any() else np.ones(1)
            finalists.append((touching.mean(), r, t, gap))
    finalists.sort(key=lambda c: -c[0])
    score, r, t, d = finalists[0]
    return r, t, d, score, next((c[0] for c in finalists if not np.allclose(c[1], r)), 0)


def slide_sleeve_to_contact(triangles, r, t, neighbors):
    """Slides the upper sleeve along the neck until its flanges touch the wings and back plates."""
    points, point_normals = zip(*(sample_surface(v, 80_000) for v in neighbors))
    points, point_normals = np.concatenate(points), np.concatenate(point_normals)
    k = np.abs(points[:, 0]) < 34
    points, point_normals = points[k], point_normals[k]
    q, nq = sample_surface(triangles, 200_000, 1)
    q, nq = q @ r.T + t, nq @ r.T
    tree = cKDTree(q)

    def count_contacts(dy):
        x = points - [0, dy, 0]
        d, j = tree.query(x, distance_upper_bound=0.35)
        k = d < 0.35
        return int(((point_normals[k] * nq[j[k]]).sum(1) < -0.95).sum())

    coarse = np.arange(-90, 60, 0.2)
    contacts = np.array([count_contacts(dy) for dy in coarse])
    best = coarse[contacts.argmax()]
    fine = np.arange(best - 0.3, best + 0.31, 0.05)
    dy = fine[int(np.argmax([count_contacts(v) for v in fine]))]
    best_elsewhere = contacts[np.abs(coarse - dy) > 1].max()
    return t + [0, dy, 0], contacts.max(), best_elsewhere


def align_front(front, back, y_anchor):
    """Y translation that lines the front plate up with the outline of the back one, which is the anchor."""
    f = np.stack([front.min((0, 1)), front.max((0, 1))])
    a = np.stack([back.min((0, 1)), back.max((0, 1))])
    y = {"min": a[0] - f[0], "max": a[1] - f[1], "center": (a.sum(0) - f.sum(0)) / 2}[y_anchor][1]
    return y


def run_task(args):
    name, align, align_args = args
    return name, align(*align_args)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", required=True, type=Path)
    parser.add_argument("--only", default="", help="model sets to redo, comma-separated")
    args = parser.parse_args()
    config = json.loads((HERE / "parts.json").read_text())
    assembly_path = HERE / "assembly.json"
    assembly = json.loads(assembly_path.read_text())
    # register.py only handles parts with a template; without those there is no reference.
    part_configs = {p["name"]: p for part_list in config["modelSets"].values() for p in part_list}

    def raw_triangles(name):
        p = part_configs[name]
        return read_stl(args.parts / p.get("kit", config["kit"]) / p["stl"])

    def assembled_triangles(name):
        pose = assembly["parts"][name]
        return raw_triangles(name) @ np.array(pose["rotation"]).T + np.array(pose["translation"])

    only = [s for s in args.only.split(",") if s]
    targets = [p for c, part_list in config["modelSets"].items() for p in part_list if not only or c in only]

    def run_batch(batch):
        with ProcessPoolExecutor() as pool:
            for name, (r, t, d, score, runner_up) in pool.map(run_task, batch):
                r, t = apply_fit(part_configs[name].get("fit"), raw_triangles(name), r, t)
                assembly["parts"][name] = {
                    "rotation": np.round(r, 6).tolist(),
                    "translation": np.round(t, 4).tolist(),
                    "matchScore": round(float(score), 3),
                    "deviationP50": round(float(np.median(np.abs(d))), 3),
                }
                print(f"{name:28s} match {score:5.2f}  runner-up {runner_up:5.2f}  p50 {np.median(np.abs(d)):6.3f}")

    def shift_part(name, d):
        assembly["parts"][name]["translation"] = np.round(np.array(assembly["parts"][name]["translation"]) + d, 4).tolist()

    def snap_to_center_joint(name):
        """Center joint: each plate stops 0.39 mm from the axis, as on the Stratocaster."""
        t = assembled_triangles(name)
        shift_part(name, [-0.39 - t[..., 0].max() if name.endswith("left") else 0.39 - t[..., 0].min(), 0, 0])

    def reference_task(p, region, rotation=None):
        r = np.array(assembly["parts"][p["reference"]]["rotation"])
        return (p["name"], align_to_reference, (raw_triangles(p["name"]), assembled_triangles(p["reference"]), region, r[:, 2], p["name"].rsplit("-", 1)[1], rotation))

    run_batch([reference_task(p, p["region"]) for p in targets if "region" in p])
    # The whammy window moves between bodies, so it is measured from the window itself.
    right_fronts = [p for p in targets if p["name"].endswith("-front-right") and "reference" in p]
    previous_poses = {p["name"]: dict(assembly["parts"][p["name"]]) for p in right_fronts}
    run_batch([reference_task(p, "whammy", np.array(previous_poses[p["name"]]["rotation"])) for p in right_fronts])
    windows = {n: np.array(assembly["parts"][n]["translation"]) for n in previous_poses}
    assembly["parts"].update(previous_poses)
    for p in targets:
        if "alignY" in p:
            snap_to_center_joint(p["name"])
            shift_part(p["name"], [0, align_front(assembled_triangles(p["name"]), assembled_triangles(p["name"].replace("-front-", "-back-")), p["alignY"]), 0])
    run_batch([(p["name"], align_by_contact, (raw_triangles(p["name"]), [assembled_triangles(n) for n in p["touches"]], p["side"])) for p in targets if "touches" in p])
    for p in targets:
        if not p.get("slideUntil"):
            continue
        pose = assembly["parts"][p["name"]]
        t, best, best_elsewhere = slide_sleeve_to_contact(raw_triangles(p["name"]), np.array(pose["rotation"]), np.array(pose["translation"]), [assembled_triangles(n) for n in p["slideUntil"]])
        pose["translation"] = np.round(t, 4).tolist()
        print(f"{p['name']:28s} contact {best}, best alternative {best_elsewhere}")
    for name, t in windows.items():
        d = np.array(assembly["parts"][name]["translation"]) - t
        body = name.removesuffix("-front-right")
        print(f"{body}: whammy window offset by {d.round(2)} mm from the Stratocaster")
        assembly.setdefault("whammyWindows", {})[body] = np.round(d, 3).tolist()
        # The mechanism is the same; it just follows the window.
        for p in config["modelSets"].get(f"whammy-{body}", []) + config["modelSets"].get(f"no-whammy-{body}", []):
            pose = dict(assembly["parts"][p["reference"]])
            pose["translation"] = np.round(np.array(pose["translation"]) + [d[0], d[1], 0], 4).tolist()
            assembly["parts"][p["name"]] = pose
    for p in targets:
        if "copyOf" in p:
            assembly["parts"][p["name"]] = dict(assembly["parts"][p["copyOf"]])
        if "pose" in p:  # `center` is where the center of the STL bounds goes
            r = np.array(p["pose"]["rotation"], float)
            u, _, vt = np.linalg.svd(r)
            r = u @ vt
            assert np.linalg.det(r) > 0, f"{p['name']} would be mirrored"
            v = raw_triangles(p["name"]).reshape(-1, 3)
            t = np.array(p["pose"]["center"]) - r @ (v.min(0) + v.max(0)) / 2
            assembly["parts"][p["name"]] = {"rotation": np.round(r, 6).tolist(), "translation": np.round(t, 4).tolist()}
    assembly_path.write_text(json.dumps(assembly, indent=2) + "\n")
    subprocess.run(["pnpm", "exec", "oxfmt", str(assembly_path)], cwd=HERE.parent, check=False, capture_output=True)


if __name__ == "__main__":
    main()
