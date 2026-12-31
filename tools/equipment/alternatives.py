"""For every exercise, rank the others that could replace it: same main muscles, same kind of movement,
different equipment. The app takes the first one whose equipment is all available."""
import json, math, re, sys

PATTERNS = ["squat", "lunge", "split squat", "step", "deadlift", "romanian|rdl|stiff", "good morning|hinge", "hip thrust|bridge|pull through|kickback",
            "leg curl|nordic|hamstring curl", "leg extension", "calf", "tibialis", "bench press|chest press|push[- ]?up|floor press",
            "fly|crossover|pec", "overhead press|shoulder press|military|pike|arnold|landmine press|incline (bench |chest )?press", "lateral raise", "front raise", "rear delt|reverse fly|face pull|y raise|t fly|w fly",
            "row", "pull[- ]?up|chin[- ]?up|pulldown|pull-down", "pullover", "curl(?!.*(leg|wrist|hamstring|jefferson))", "tricep|skullcrusher|pushdown|dip|kickback|extension(?!.*(leg|back|hip))",
            "shrug", "wrist", "crunch|sit-up|v-up|leg raise|knee raise|toes", "plank|rollout|body saw|dead bug|hollow", "twist|rotation|woodchop|pallof|anti",
            "carry|walk(?!.*lunge)", "jump|hop|bound", "clean|snatch|jerk", "swing", "back extension|hyperextension|superman", "abduct|clamshell|monster|band walk|fire hydrant",
            "adduct|copenhagen"]
DOMAIN = {"q_mobility": "mobility", "r_cardio": "cardio"}
TIER = {"barbell": 3, "trap-bar": 3, "smith": 3, "leg-press": 3, "hack-squat": 3, "lower-body-machine": 3, "rack": 3, "landmine": 3,
        "dumbbells": 2, "kettlebell": 2, "cable": 2, "ez-bar": 2, "plate": 2, "sled": 2, "row-machine": 2, "chest-press": 2,
        "shoulder-press": 2, "lat-pulldown": 2, "leg-curl": 2, "leg-extension": 2, "arm-machine": 2, "ab-machine": 2, "preacher": 2,
        "pull-up-bar": 2, "dip-bars": 2, "anchor": 2, "assist-machine": 2, "back-extension": 1,
        "band": 1, "suspension": 1, "medicine-ball": 1, "backpack": 1, "sliders": 1, "stability-ball": 1}
def tier(gear):
    return max([TIER.get(g, 0) for g in gear] or [0])

def main():
    cat = json.load(open(sys.argv[1]))
    eq = {e["id"]: e["gear"] for e in json.load(open(sys.argv[2]))["exercises"]}
    muscles = sorted({m["name"] for e in cat for m in e["muscles"]})
    def vec(e):
        v = [0.0] * len(muscles)
        for m in e["muscles"]:
            v[muscles.index(m["name"])] = m["share"]
        n = math.sqrt(sum(x * x for x in v)) or 1
        return [x / n for x in v]
    def pats(name):
        name = name.lower()
        return {i for i, p in enumerate(PATTERNS) if re.search(p, name)}
    info = {e["id"]: (vec(e), e["muscles"][0]["name"], e["set"], pats(e["name"]), DOMAIN.get(e["set"], "strength"),
                      bool(re.search(r"single|one[- ]arm|one[- ]leg|alternating|\bsl\b", e["name"].lower()))) for e in cat}
    out = {}
    for a in cat:
        va, prim, st, pa, dom, uni = info[a["id"]]
        ranked = []
        for b in cat:
            if b["id"] == a["id"]:
                continue
            vb, primb, stb, pb, domb, unib = info[b["id"]]
            if domb != dom or set(eq[b["id"]]) == set(eq[a["id"]]):
                continue
            if "test" in b["name"].lower():
                continue
            sa = {m["name"]: m["share"] for m in a["muscles"]}
            sb = {m["name"]: m["share"] for m in b["muscles"]}
            if sa.get(primb, 0) < 0.6 or sb.get(prim, 0) < 0.6:
                continue
            cos = sum(x * y for x, y in zip(va, vb))
            if pa and not (pa & pb):
                continue
            score = cos + (0.15 if stb == st else 0) + (0.1 if pa & pb else 0) + (0.05 if uni == unib else 0)
            score -= 0.03 * len(eq[b["id"]])  # simpler setups first
            score -= 0.07 * abs(tier(eq[b["id"]]) - tier(eq[a["id"]]))  # keep the load similar
            ranked.append((round(score, 3), b["id"]))
        ranked.sort(reverse=True)
        good = [(s, i) for s, i in ranked if s >= 0.75]
        light = lambda i: all(g in ("dumbbells", "kettlebell", "band", "bench", "box", "sliders", "wall", "plate", "backpack") for g in eq[i])
        pick = good[:6]
        pick += [x for x in good[6:] if light(x[1]) and not any(light(p[1]) for p in pick[-2:])][:2]
        pick += [x for x in good[6:] if x not in pick][: max(0, 8 - len(pick))]
        out[a["id"]] = [{"id": i, "score": s} for s, i in pick[:8]]
    json.dump(out, open(sys.argv[3], "w"), indent=0)
    have = sum(1 for v in out.values() if v)
    print(f"{have} of {len(out)} exercises have at least one alternative")

main()
