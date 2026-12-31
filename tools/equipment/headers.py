"""Fetch the JSON header of every male clip with HTTP range requests and save the equipment fields."""
import json, struct, sys, concurrent.futures, urllib.request
BASE = "https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/bb23e63eb1ffb52d192842584e12abadb783ffe4/data/clips/"
cat = json.load(open(sys.argv[1]))
def get(ex):
    req = urllib.request.Request(BASE + ex["id"] + "-male.bin", headers={"Range": "bytes=0-16383"})
    data = urllib.request.urlopen(req, timeout=60).read()
    assert data[:4] == b"TTF1"
    start = struct.unpack("<I", data[4:8])[0]
    if start > len(data):
        req = urllib.request.Request(BASE + ex["id"] + "-male.bin", headers={"Range": f"bytes=0-{start}"})
        data = urllib.request.urlopen(req, timeout=60).read()
    h = json.loads(data[8:start].decode().strip())
    return ex["id"], {k: h.get(k) for k in ("prop", "propJoints", "stationary", "pieces", "rigid", "parts", "water")}
out = {}
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    for i, (k, v) in enumerate(pool.map(get, cat)):
        out[k] = v
json.dump(out, open(sys.argv[2], "w"), indent=0)
print(len(out), "headers")
