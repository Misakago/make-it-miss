"""Development feedback for the next coding-agent edit. Never a holdout."""
import argparse
import atexit
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import time
os.environ.update(OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1", OMP_NUM_THREADS="1")
from bench import ROOT, TASKS, Camera, Experiment
from isolated import Worker


def start(path, digest):
    global cam, worker
    cam = Camera()
    worker = Worker(path, expected_sha256=digest)
    atexit.register(worker.close)
    atexit.register(cam.close)


def trial(spec):
    task, shifted, seed = spec
    game = Experiment(task, shifted, seed, cam)
    return game.run(worker)


def steps(tasks, start, count, split):
    for variant in ((False,True) if split=="both" else (split=="shifted",)):
        for task in tasks:
            for i in range(start,start+count):
                yield (task,variant,i)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("name")
    p.add_argument("tasks", nargs="*", default=list(TASKS))
    p.add_argument("--jobs",type=int,default=4)
    p.add_argument("--start",type=int,default=0)
    p.add_argument("--count",type=int,default=12)
    p.add_argument("--split",choices=["regular","shifted","both"],default="both")
    p.add_argument("--policy",type=Path,default=ROOT/"policy.py")
    args = p.parse_args()
    if (set(args.tasks)-set(TASKS) or args.start < 0 or args.start+args.count > 1000000 or
        not args.name.replace("-","").replace("_","").isalnum()):
        p.error("Specify valid task(s), run name and development seeds")
    dst = ROOT/"runs"/"dev"/args.name
    raw = args.policy.read_bytes()
    digest = sha256(raw).hexdigest()
    dst.mkdir(parents=True, exist_ok=False)
    frozen = dst/"policy.py"
    frozen.write_bytes(raw)
    specs = list(steps(args.tasks, args.start, args.count, args.split))
    print(f"{len(raw)} B | {digest} | {len(specs)} dev trials")
    totals = {}
    failures = []
    start_time = time.perf_counter()
    with (dst/"rows.jsonl").open("w",encoding="utf-8",newline="\n") as out:
        with ProcessPoolExecutor(args.jobs, initializer=start, initargs=(frozen,digest)) as pool:
            current = ""
            for idx,row in enumerate(pool.map(trial,specs),1):
                label = row["task"] + ("-shifted" if row["shifted"] else "-regular")
                if label!=current:
                    current = label
                    totals[current] = dict(passed=0,total=0,failures=[],max_penetration_mm=0.)
                info = totals[current]
                info["total"]+=1
                info["passed"]+=int(row["ok"])
                info["max_penetration_mm"] = max(info["max_penetration_mm"],row["penetration_mm"])
                if not row["ok"]:
                    failures.append(row)
                    info["failures"].append(row["seed"])
                    if len(info["failures"])<3:
                        print("failed",current,row["seed"],row["error"],row["score"],flush=True)
                out.write(json.dumps(row, separators=(",",":"))+"\n")
                if info["total"]==args.count or idx%100==0:
                    out.flush()
                    print(f'{idx}/{len(specs)} {current} {info["passed"]}/{info["total"]} peak {info["max_penetration_mm"]} mm, {time.perf_counter()-start_time:.1f}s',flush=True)
    feedback = dict(dev=True,sha256=digest,bytes=len(raw),cells=totals,examples=failures[:10])
    (dst/"feedback.json").write_text(json.dumps(feedback,indent=2),encoding="utf-8")
    print(f"{len(failures)} failures, see {dst}/feedback.json")


if __name__ == "__main__":
    main()
