"""Pre-register the executable and one future public random draw.

The registration can be verified without a network. Add --online to compare
the archived pulse with the public drand HTTP API. We rely on the public
service over HTTPS and do not implement signature verification here.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen

from freeze import HERE, N, TASKS, check, derive, digest, encode, protocol, save

GENESIS, PERIOD = 1595431050, 30
CHAIN = "8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce"
PLAN = HERE/"registration.json"


def pulse_time(k):
    return GENESIS + (k-1)*PERIOD


def declaration(k, runtime=None):
    from stress import COUNT, plan
    main = protocol(N,runtime)
    stress = plan(list(TASKS),COUNT,runtime)
    return dict(
        schema="five-public-draw-v1", chain=CHAIN, round=k,
        scheduled_utc=datetime.fromtimestamp(pulse_time(k),timezone.utc).isoformat(),
        url=f"https://api.drand.sh/{CHAIN}/public/{k}",
        rule="Use the randomness field of this round verbatim. Do not change round or drop any index.",
        primary=main, paired=stress,
        primary_sha256=digest(encode(main)), paired_sha256=digest(encode(stress)))


def read_declaration(running=False):
    raw = PLAN.read_bytes()
    p = json.loads(raw)
    runtime = None if running else p["primary"]["runtime"]
    check(raw==encode(declaration(p["round"],runtime)), "Registration or frozen files changed")
    return p


def seal(k):
    check(not PLAN.exists(), "A registration already exists")
    check(pulse_time(k) > time.time()+60, "Choose a future round with time to publish")
    data = declaration(k)
    save(PLAN,encode(data))
    print(f"Registered {k} for {data['scheduled_utc']}")
    print("Registration SHA-256",digest(encode(data)))
    print("Policy",data["primary"]["policy_bytes"],"bytes",data["primary"]["files"]["policy.py"])


def fetch(plan):
    with urlopen(Request(plan["url"], headers={"Accept":"application/json"}),timeout=30) as r:
        p = json.load(r)
    check(p["round"]==plan["round"], "Incorrect beacon round")
    check(re.fullmatch('[0-9a-f]{64}',p["randomness"]), "Invalid randomness")
    return p


def issue(out):
    reg = read_declaration(running=True)
    check(pulse_time(reg["round"]) <= time.time(), "Round not due yet")
    pulse = fetch(reg)
    root = pulse["randomness"]
    draw = dict(root=root,source="drand",round=pulse["round"],
                protocol_sha256=reg["primary_sha256"],
                seeds_sha256=digest(encode(derive(root,N))))
    out.mkdir(parents=True,exist_ok=False)
    save(out/"protocol.json",encode(reg["primary"]))
    save(out/"beacon.json",encode(pulse))
    save(out/"seed.json",encode(draw))
    print("Drand",pulse["round"],"schedule SHA-256",draw["seeds_sha256"])


def verify_draw(out,draw,online=False):
    reg = read_declaration()
    p = json.loads((out/"beacon.json").read_bytes())
    check(draw["source"]=="drand" and draw["round"]==p["round"]==reg["round"]
          and draw["root"]==p["randomness"] and draw["protocol_sha256"]==reg["primary_sha256"],
          "Public draw does not match the registration")
    if online:
        check(fetch(reg)["randomness"] == draw["root"], "Public randomness mismatch")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("seal","issue","verify"))
    parser.add_argument("--round",type=int)
    parser.add_argument("--out",type=Path,default=HERE/"runs"/"primary")
    parser.add_argument("--online",action="store_true")
    a = parser.parse_args()
    if a.action=="seal":
        if not a.round:
            parser.error("Specify the public round number")
        seal(a.round)
    elif a.action=="issue":
        issue(a.out)
    else:
        from freeze import load
        _,draw,_ = load(a.out)
        verify_draw(a.out,draw,online=a.online)
        print("Verified drand",draw["round"],"online" if a.online else "against local registration")
