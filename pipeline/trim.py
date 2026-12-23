# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["numpy>=2", "scipy>=1.14", "trimesh>=4.5", "embreex>=2.17.7.post6"]
# ///
"""Assembles the parts and drops the triangles that are never visible from outside. Run by generate.ts.

Rays are cast outwards from each triangle; if none escapes in any combination the part can appear
in, the triangle is interior. Writes one .f32 per part (x, y, z of each corner, in mm).
"""

import argparse
from pathlib import Path

import numpy as np
from common import assemble, load_recipe, normals_and_areas
from scipy.spatial import cKDTree
from trimesh import Trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

RAYS = 320
RAYS_PER_ROUND = 16


def scenes(model_sets):
    """Combinations each model set is seen in. The base is tested without a body so it fits any of them."""
    base = model_sets["base"]
    base_without_flat_cap = {k: v for k, v in base.items() if k != "flat-cap"}
    for name in model_sets:
        if name == "base":
            yield name, [[base], [base_without_flat_cap]]
        elif name.startswith("headstock-"):
            yield name, [[base_without_flat_cap, model_sets[name]]]
        elif name.endswith("-hollow"):  # no plates or whammy: the inside is visible
            yield name, [[base, model_sets[name]]]
        elif name.endswith("-mini"):  # the cavaquinho never has a whammy
            yield name, [[base, model_sets[name]]]
        elif name.startswith("body-"):
            yield name, [[base, model_sets[name], model_sets[w]] for w in whammy_sets(model_sets, name.removeprefix("body-"))]
        else:
            body = name.split("whammy", 1)[1].lstrip("-") or "stratocaster"
            yield name, [[base, model_sets[f"body-{body}"], model_sets[name]]]


def whammy_sets(model_sets, body):
    """The body's own whammy sets where they exist, otherwise the shared ones. The cavaquinho has none."""
    if body.endswith("-mini"):
        return []
    return [f"{w}-{body}" if f"{w}-{body}" in model_sets else w for w in ("whammy", "no-whammy")]


def visible_triangles(t, intersector, rng):
    normals, area = normals_and_areas(t)
    seen = np.zeros(len(t), bool)
    rays_per_triangle = np.clip(np.ceil(area / 1.5), 1, 400).astype(int)
    for _ in range(RAYS // RAYS_PER_ROUND):
        pending = np.flatnonzero(~seen & (area > 1e-9))
        if not len(pending):
            break
        i = np.repeat(pending, rays_per_triangle[pending] * RAYS_PER_ROUND)
        u, v = rng.random((2, len(i)))
        outside = u + v > 1
        u[outside], v[outside] = 1 - u[outside], 1 - v[outside]
        p = t[i, 0] + u[:, None] * (t[i, 1] - t[i, 0]) + v[:, None] * (t[i, 2] - t[i, 0]) + 0.02 * normals[i]
        d = rng.normal(size=(len(i), 3))
        d /= np.linalg.norm(d, axis=1)[:, None]
        d *= np.sign((d * normals[i]).sum(1))[:, None]
        escaped = ~intersector.intersects_any(p, d)
        seen[i[escaped]] = True
    # Tiny triangles are rarely hit by the sampling, so they follow their neighbors.
    tiny = np.flatnonzero(~seen & (area < 0.05))
    if len(tiny) and seen.any():
        tree = cKDTree(t[seen].reshape(-1, 3))
        d, _ = tree.query(t[tiny].reshape(-1, 3))
        seen[tiny[(d.reshape(-1, 3) < 1e-3).sum(1) >= 2]] = True
    return seen


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--parts", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--no-trim", action="store_true", help="keep every triangle; useful for checking the trimming")
    parser.add_argument("--sets", default="", help="only these model sets, comma-separated")
    parser.add_argument("--layer", type=Path, help="folder with a layer over the public models: trims only its sets")
    args = parser.parse_args()
    config, assembly, own = load_recipe(args.layer)
    only = [c for c in args.sets.split(",") if c] or own
    model_sets = assemble(args.parts, config, assembly)
    args.out.mkdir(parents=True, exist_ok=True)
    # Up close, the trimmed edge shows on moving or translucent parts, so those stay whole.
    untrimmed = {p["name"] for part_list in config["modelSets"].values() for p in part_list if p.get("untrimmed")}
    rng = np.random.default_rng(7)
    if args.no_trim:
        for set_parts in (v for c, v in model_sets.items() if c in only):
            for k, t in set_parts.items():
                t.astype("<f4").tofile(args.out / f"{k}.f32")
        return
    for name, combinations in scenes(model_sets):
        if name not in only:
            continue
        visible = {k: np.zeros(len(t), bool) for k, t in model_sets[name].items()}
        for combination in combinations:
            scene = np.concatenate([t for parts in combination for t in parts.values()])
            faces = np.arange(len(scene) * 3).reshape(-1, 3)
            intersector = RayMeshIntersector(Trimesh(scene.reshape(-1, 3), faces, process=False))
            present = {k for parts in combination for k in parts}
            for k, t in model_sets[name].items():
                if k in untrimmed:
                    visible[k][:] = True
                elif k in present:
                    visible[k] |= visible_triangles(t, intersector, rng)
        for k, t in model_sets[name].items():
            t[visible[k]].astype("<f4").tofile(args.out / f"{k}.f32")
            print(f"{name:24s} {k:24s} {len(t):6d} -> {visible[k].sum():6d}")


if __name__ == "__main__":
    main()
