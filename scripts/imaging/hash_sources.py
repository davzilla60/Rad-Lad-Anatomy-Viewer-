"""Phase 2 source inventory (run locally; see provenance/sources/README.md): hashes archives (MD5 + SHA-256) and every extracted file (SHA-256).

Reads only. Writes results to OUT (outside the repository).
Usage: python -I hash_sources.py <segmenters_root> <out_dir> [--skip-archives] [--only TREE ...]
"""
import csv, hashlib, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor

ROOT, OUT = sys.argv[1], sys.argv[2]
SKIP_ARCHIVES = "--skip-archives" in sys.argv
ONLY = sys.argv[sys.argv.index("--only") + 1:] if "--only" in sys.argv else None
WORKERS = 16  # small files on USB drives are latency-bound; parallel reads help
os.makedirs(OUT, exist_ok=True)
BUF = 8 * 1024 * 1024

ARCHIVES = [
    "Patient 3/Models-of-human-anatomy-master.zip",
    "Patient 2/TotalsegmentatorMRI_dataset_v300.zip",
    "Patient 1/Totalsegmentator_dataset_v201.zip",
]
TREES = [
    "Patient 3/Models-of-human-anatomy-master",
    "Patient 2/TotalsegmentatorMRI_dataset_v300",
    "Patient 1/Totalsegmentator_dataset_v201",
    "Patient 1/DICOM",
]
if ONLY:
    TREES = [t for t in TREES if t in ONLY]


def digest(path, md5=False):
    s, m = hashlib.sha256(), hashlib.md5() if md5 else None
    with open(path, "rb") as f:
        while chunk := f.read(BUF):
            s.update(chunk)
            if m:
                m.update(chunk)
    return s.hexdigest(), (m.hexdigest() if m else None)


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


archives = []
for rel in ([] if SKIP_ARCHIVES else ARCHIVES):
    p = os.path.join(ROOT, rel)
    log(f"archive {rel}")
    sha, md5 = digest(p, md5=True)
    archives.append({"path": rel, "bytes": os.path.getsize(p), "sha256": sha, "md5": md5})
    with open(os.path.join(OUT, "archives.json"), "w") as f:
        json.dump(archives, f, indent=2)

for rel in TREES:
    base = os.path.join(ROOT, rel)
    name = rel.replace("/", "__").replace(" ", "_")
    out = os.path.join(OUT, f"files__{name}.csv")
    log(f"tree {rel}")
    paths = []
    for dp, dns, fns in os.walk(base):
        dns.sort()
        paths += [os.path.join(dp, fn) for fn in sorted(fns)]
    log(f"  {len(paths)} files to hash")

    def row(fp):
        return [os.path.relpath(fp, ROOT).replace("\\", "/"), os.path.getsize(fp), digest(fp)[0]]

    n = 0
    with open(out, "w", newline="") as f, ThreadPoolExecutor(WORKERS) as pool:
        w = csv.writer(f)
        w.writerow(["path", "bytes", "sha256"])
        for r in pool.map(row, paths):
            w.writerow(r)
            n += 1
            if n % 5000 == 0:
                log(f"  {n} files")
                f.flush()
    log(f"  done {n} files -> {out}")
log("ALL DONE")
