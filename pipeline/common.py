"""Reads STL files and the assembled template; shared by the pipeline scripts."""

import json
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = Path(__file__).parent
STL_DTYPE = np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])


def load_recipe(layer=None):
    """parts.json and assembly.json, and the names of the layer's own model sets.

    A layer is a folder with the same two files, holding only what replaces or adds to the public
    models: it wins whenever both have the same model set or part.
    """
    read = lambda path: json.loads(path.read_text())
    config, assembly = read(HERE / "parts.json"), read(HERE / "assembly.json")
    if layer is None:
        return config, assembly, list(config["modelSets"])
    own = read(layer / "parts.json")["modelSets"]
    config["modelSets"] |= own
    assembly["parts"] |= read(layer / "assembly.json")["parts"]
    return config, assembly, list(own)


def read_stl(path):
    """Binary STL -> (n, 3, 3) triangles in mm, as float64."""
    data = open(path, "rb").read()
    n = int.from_bytes(data[80:84], "little")
    if len(data) != 84 + 50 * n:
        raise ValueError(f"STL is not binary or is truncated: {path}")
    return np.frombuffer(data, dtype=STL_DTYPE, offset=84)["v"].astype(np.float64)


def normals_and_areas(t):
    """Unit normals and areas of the triangles."""
    c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    d = np.linalg.norm(c, axis=1)
    return c / np.maximum(d, 1e-12)[:, None], d / 2


def read_template(path):
    """Template triangles in the contract axes (X=x, Y=z, Z=-y) and the connected component of each.

    The axis swap is a -90 degree rotation about X (determinant +1), so nothing is mirrored.
    """
    t = read_stl(path)
    t = np.stack([t[..., 0], t[..., 2], -t[..., 1]], -1)
    _, inv = np.unique(np.round(t.reshape(-1, 3) / 1e-3).astype(np.int64), axis=0, return_inverse=True)
    f = inv.reshape(-1, 3)
    edges = (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])
    graph = coo_matrix((np.ones(2 * len(f)), edges), shape=(inv.max() + 1,) * 2)
    _, labels = connected_components(graph, directed=False)
    return t, labels[f[:, 0]]


def sample_surface(t, n, seed=0):
    """n points sampled uniformly by area, with the normal at each one."""
    rng = np.random.default_rng(seed)
    normals, area = normals_and_areas(t)
    i = rng.choice(len(t), n, p=area / area.sum())
    u, v = rng.random((2, n))
    outside = u + v > 1
    u[outside], v[outside] = 1 - u[outside], 1 - v[outside]
    p = t[i, 0] + u[:, None] * (t[i, 1] - t[i, 0]) + v[:, None] * (t[i, 2] - t[i, 0])
    return p, normals[i]


def lower_part(t, model_set, part, config):
    """Shifts a model's body and whammy down in Y, as set by `lower` in parts.json.

    `fixed` gives, per part, the region that stays put: max |x|, min y and max y. The walls between it
    and the rest run along Y, so only their length changes.
    """
    role, _, body = model_set.removesuffix("-hollow").partition("-")
    if role == "no":
        body = body.removeprefix("whammy-")
    rule = config.get("lower", {}).get(body)
    if role not in ("body", "whammy", "no") or not rule:
        return t
    t = t.copy()
    x, y = np.abs(t[..., 0]), t[..., 1]
    lowered = np.ones(y.shape, bool)
    fixed = rule["fixed"].get(part.get("copyOf", part["name"]))
    if fixed:
        lowered = (x > fixed[0]) | (y < fixed[1]) | (y > fixed[2])
    t[..., 1] = y - rule["mm"] * lowered
    return t


def lowest_at(t, x):
    """Lowest y where the outline of the triangles crosses the given x."""
    a, b = t.reshape(-1, 3), np.roll(t, -1, axis=1).reshape(-1, 3)
    crosses = (np.minimum(a[:, 0], b[:, 0]) <= x) & (np.maximum(a[:, 0], b[:, 0]) >= x) & (a[:, 0] != b[:, 0])
    a, b = a[crosses], b[crosses]
    return float((a[:, 1] + (x - a[:, 0]) / (b[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])).min())


def bridge(parts, rule):
    """Joins the two halves of a front below the bottom cap, following the edge of the frame."""
    left, right = (parts[n] for n in rule["halves"])
    frame = parts[rule["frame"]]
    # Only the front of the halves, with their chamfer: what is behind it does not show.
    front, chamfer = left[..., 2].max(), 1.25
    back = front - 3
    faces = [t[(t[..., 2] > front - 0.05).all(1)] for t in (left, right)]
    below = [f[(f[..., 1] < rule["yMax"]).any(1)] for f in faces]
    x0, x1 = below[0][..., 0].max(), below[1][..., 0].min()
    insets = [lowest_at(t, x) - lowest_at(frame, x) for t, x in zip(faces, (x0 - 0.05, x1 + 0.05), strict=True)]
    xs = np.linspace(x0, x1, 39)
    ys = [lowest_at(frame, x) + np.interp(x, (x0, x1), insets) for x in xs]
    top, quads = rule["yMax"], []
    for i in range(len(xs) - 1):
        (xa, ya), (xb, yb) = (xs[i], ys[i]), (xs[i + 1], ys[i + 1])
        quads.append([(xa, ya, front), (xb, yb, front), (xb, top, front), (xa, top, front)])
        la, lb, middle = ya - chamfer, yb - chamfer, front - chamfer
        quads.append([(xa, la, middle), (xb, lb, middle), (xb, yb, front), (xa, ya, front)])
        quads.append([(xa, la, back), (xb, lb, back), (xb, lb, middle), (xa, la, middle)])
        quads.append([(xa, top, front), (xb, top, front), (xb, top, back), (xa, top, back)])
    return np.array([[q[i] for i in t] for q in quads for t in ((0, 1, 2), (0, 2, 3))])


def assemble(parts_dir, config, assembly):
    """Every part in its assembled position: {model set: {name: triangles}}."""
    assembled = {}
    for model_set, part_list in config["modelSets"].items():
        assembled[model_set] = {}
        for p in (p for p in part_list if "stl" in p):
            pose = assembly["parts"][p["name"]]
            t = read_stl(parts_dir / p.get("kit", config["kit"]) / p["stl"])
            t = t @ np.array(pose["rotation"]).T + np.array(pose["translation"])
            assembled[model_set][p["name"]] = lower_part(t, model_set, p, config)
        for p in (p for p in part_list if "bridge" in p):
            assembled[model_set][p["name"]] = bridge(assembled[model_set], p["bridge"])
    return assembled
