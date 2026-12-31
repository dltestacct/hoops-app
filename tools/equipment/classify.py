"""Tag every exercise in the library with the equipment it needs.

Sources, in order: the clip header (moving prop, named machine pieces), then rules on the exercise name
for gear the clip does not name. Output: one record per exercise.
"""
import json
import re
import sys

# Canonical gear: id -> (label, kind). kind "grab" = carried to your spot, "station" = you go to it.
GEAR = {
    "barbell": ("Barbell", "grab"), "ez-bar": ("EZ bar", "grab"), "trap-bar": ("Trap bar", "grab"),
    "dumbbells": ("Dumbbells", "grab"), "kettlebell": ("Kettlebell", "grab"), "medicine-ball": ("Medicine ball", "grab"),
    "plate": ("Weight plate", "grab"), "band": ("Resistance band", "grab"), "jump-rope": ("Jump rope", "grab"),
    "sliders": ("Sliders or towel", "grab"), "stability-ball": ("Stability ball", "grab"), "foam-roller": ("Foam roller", "grab"),
    "ab-wheel": ("Ab wheel", "grab"), "dowel": ("Dowel or broomstick", "grab"), "backpack": ("Weighted backpack", "grab"),
    "wrist-roller": ("Wrist roller", "grab"), "battle-ropes": ("Battle ropes", "station"),
    "bench": ("Bench", "station"), "box": ("Box or step", "station"), "pull-up-bar": ("Pull-up bar", "station"),
    "dip-bars": ("Dip bars or captain's chair", "station"), "suspension": ("Suspension straps", "station"), "cable": ("Cable machine", "station"),
    "smith": ("Smith machine", "station"), "lat-pulldown": ("Lat pulldown", "station"), "leg-press": ("Leg press", "station"),
    "hack-squat": ("Hack squat machine", "station"), "leg-extension": ("Leg extension machine", "station"),
    "leg-curl": ("Leg curl machine", "station"), "chest-press": ("Chest press machine", "station"),
    "shoulder-press": ("Shoulder press machine", "station"), "row-machine": ("Row machine", "station"),
    "preacher": ("Preacher bench", "station"), "arm-machine": ("Arm machine", "station"),
    "ab-machine": ("Ab crunch machine", "station"), "assist-machine": ("Assisted pull-up and dip machine", "station"), "back-extension": ("Back extension bench", "station"),
    "landmine": ("Landmine", "station"), "rack": ("Squat rack", "station"), "sled": ("Sled", "station"), "rower": ("Rowing machine", "station"),
    "treadmill": ("Treadmill", "station"), "bike": ("Bike", "station"), "elliptical": ("Elliptical", "station"),
    "stair-climber": ("Stair climber", "station"), "ski-erg": ("Ski erg", "station"), "climber": ("VersaClimber", "station"),
    "wall": ("Wall", "station"), "pool": ("Pool", "station"), "lower-body-machine": ("Lower-body machine", "station"),
    "anchor": ("Something to hook your feet under", "station"),
}

PROP = {
    "bar": "barbell", "bar-heavy": "barbell", "bar-light": "barbell", "bar-empty": "barbell", "cambered": "barbell",
    "ez": "ez-bar", "trapbar": "trap-bar", "dumbbell": "dumbbells", "dumbbell-small": "dumbbells",
    "goblet-dumbbell": "dumbbells", "cup-dumbbell": "dumbbells", "kettlebell": "kettlebell", "kettlebell-rack": "kettlebell",
    "goblet-kettlebell": "kettlebell", "swing-bell-R": "kettlebell", "medball": "medicine-ball", "plate-front": "plate",
    "pinch-plate": "plate", "backpack": "backpack",
}

PIECE = [
    ("gym-cable-column", "cable"), ("gym-smith-machine", "smith"), ("gym-lat-pulldown", "lat-pulldown"),
    ("gym-iso-front-pulldown", "lat-pulldown"), ("gym-leg-press", "leg-press"), ("gym-hack-squat", "hack-squat"),
    ("gym-pendulum-squat", "lower-body-machine"), ("gym-leg-extension", "leg-extension"), ("gym-seated-leg-curl", "leg-curl"),
    ("gym-lying-leg-curl", "leg-curl"), ("gym-iso-row", "row-machine"), ("gym-iso-high-row", "row-machine"),
    ("gym-iso-bench-press", "chest-press"), ("gym-iso-incline-press", "chest-press"), ("gym-iso-decline-press", "chest-press"),
    ("gym-shoulder-press", "shoulder-press"), ("gym-iso-shoulder-press", "shoulder-press"),
    ("gym-preacher-curl-bench", "preacher"), ("gym-biceps-curl", "arm-machine"), ("gym-triceps-extension", "arm-machine"),
    ("gym-ab-crunch", "ab-machine"), ("gym-ab-bench", "bench"), ("gym-rower", "rower"), ("gym-treadmill", "treadmill"),
    ("gym-air-bike", "bike"), ("gym-stair-climber", "stair-climber"), ("gym-military-bench", "bench"),
    ("gym-olympic", "bench"), ("gym-bench", "bench"),
]

# Name rules: (pattern, gear ids). Checked against the lower-case name.
RULES = [
    (r"\bbarbell\b", ["barbell"]), (r"\bez[- ]?bar\b|\bez\b", ["ez-bar"]), (r"trap[- ]?bar", ["trap-bar"]),
    (r"dumbbell", ["dumbbells"]), (r"kettlebell", ["kettlebell"]), (r"medicine ball|med ball|wall ball", ["medicine-ball"]),
    (r"\bplate\b(?! loaded)", ["plate"]), (r"\bbands?\b|banded", ["band"]), (r"jump rope|skipping", ["jump-rope"]),
    (r"slider|towel slide", ["sliders"]), (r"stability ball|swiss ball", ["stability-ball"]), (r"foam roll", ["foam-roller"]),
    (r"ab wheel", ["ab-wheel"]), (r"broomstick|dowel|pvc", ["dowel"]), (r"wrist roller", ["wrist-roller"]),
    (r"battle rope", ["battle-ropes"]), (r"suspension|\btrx\b", ["suspension"]), (r"\bcable\b", ["cable"]),
    (r"\bsmith\b", ["smith"]), (r"pulldown|pull-down", ["lat-pulldown"]), (r"leg press", ["leg-press"]),
    (r"hack squat", ["hack-squat"]), (r"leg extension", ["leg-extension"]), (r"belt squat", ["lower-body-machine"]),
    (r"landmine|meadows row|t[- ]bar row", ["landmine", "barbell"]), (r"\bsled\b", ["sled"]),
    (r"rowing|\brower\b", ["rower"]), (r"treadmill", ["treadmill"]),
    (r"cycling|spin bike|assault bike|air bike|steady state ride", ["bike"]), (r"elliptical|arc trainer", ["elliptical"]),
    (r"stair climb", ["stair-climber"]), (r"ski erg", ["ski-erg"]), (r"versaclimber", ["climber"]), (r"swim", ["pool"]),
    (r"back extension|hyperextension|roman chair|reverse hyper|\bghd\b", ["back-extension"]),
    (r"preacher", ["preacher"]), (r"\bwall\b|doorframe", ["wall"]),
    (r"pull[- ]?ups?\b|chin[- ]?ups?\b|hanging|dead hang|toes[- ]to[- ]bar|muscle[- ]up|\bhang\b(?! (power )?clean| snatch)", ["pull-up-bar"]),
    (r"inverted row(?!.*suspension)", ["pull-up-bar"]), (r"bench dip", ["bench"]),
    (r"(?<!bench )\bdips?\b|parallel bar|captain", ["dip-bars"]), (r"box jump|box squat|\bbox\b|step[- ]?ups?\b|step[- ]?down|deficit", ["box"]),
    (r"(incline|elevated|decline) push|feet elevated|heels elevated|bench|hip thrust|bulgarian", ["bench"]),
    (r"nordic", ["anchor"]), (r"copenhagen", ["bench"]), (r"pallof", ["cable"]),
]

# Specific machines the name implies when the clip has no named piece.
MACHINE_RULES = [
    (r"leg curl", "leg-curl"), (r"calf raise", "lower-body-machine"), (r"hip thrust|glute kickback|hip abduct|adduct",
     "lower-body-machine"), (r"chest press|pec|fly", "chest-press"), (r"shoulder press|lateral raise", "shoulder-press"),
    (r"row|pull", "row-machine"), (r"curl|tricep", "arm-machine"), (r"crunch|ab|torso rotation", "ab-machine"),
    (r"squat|leg|lunge|deadlift|extension|back", "lower-body-machine"),
]

# Rules that a more specific gear makes redundant.
NOT_WITH = {"bench": ["ab-machine", "preacher", "back-extension"], "box": ["sled"]}


def tag(ex, header):
    name = ex["name"].lower()
    gear = []
    def add(g):
        if g not in gear:
            gear.append(g)
    if header.get("prop") in PROP:
        add(PROP[header["prop"]])
    for piece in header.get("pieces") or []:
        for prefix, g in PIECE:
            if piece[0].startswith(prefix):
                add(g)
                break
    for pattern, gs in RULES:
        if re.search(pattern, name):
            # Bodyweight and band versions of hip thrusts and bridges do not need a bench.
            if gs == ["bench"] and ("glute bridge" in name or "machine" in name or "lever" in name):
                continue
            for g in gs:
                add(g)
    if re.search(r"\bmachine\b|\blever\b|plate loaded", name) and not any(GEAR[g][1] == "station" and g not in ("bench", "box", "wall") for g in gear):
        for pattern, g in MACHINE_RULES:
            if re.search(pattern, name):
                add(g)
                break
    # Running and hiking outdoors, sprints, bounds: no gear.
    if re.search(r"bodyweight", name):
        gear = [g for g in gear if g in ("box", "bench", "wall", "pull-up-bar", "dip-bars", "anchor")]
    # Clips use a cable column as a stand-in frame for some machines.
    if re.search(r"machine (assisted|dips)", name) or "assisted pull" in name and "machine" in name:
        gear = ["assist-machine"]
    if "cable" in gear and "cable" not in name and re.search(r"\bmachine\b|\blever\b", name) and not any(GEAR[g][1] == "station" and g not in ("cable", "bench", "box", "wall") for g in gear):
        gear.remove("cable")
        for pattern, g in MACHINE_RULES:
            if re.search(pattern, name):
                gear.append(g)
                break
    if "cable" in gear and "cable" not in name and any(GEAR[g][1] == "station" and g not in ("cable", "bench", "box", "wall") for g in gear):
        gear.remove("cable")
    if "suspension" in gear and "pull-up-bar" in gear:
        gear.remove("pull-up-bar")
    if "landmine" in gear and re.search(r"machine|plate loaded", name):
        gear = ["row-machine"]
    if "barbell" in gear and "smith" not in gear and re.search(r"squat|overhead press|military|push press|good morning|lunge|shrug|calf raise", name) and not re.search(r"seated|landmine|zercher|sissy", name):
        gear.append("rack")
    for g, drop in NOT_WITH.items():
        if g in gear and any(d in gear for d in drop):
            gear.remove(g)
    return gear


def main():
    catalog = json.load(open(sys.argv[1]))
    headers = json.load(open(sys.argv[2]))
    out = []
    for ex in catalog:
        gear = tag(ex, headers[ex["id"]])
        out.append({"id": ex["id"], "name": ex["name"], "gear": gear})
    json.dump({"gear": {k: {"label": v[0], "kind": v[1]} for k, v in GEAR.items()}, "exercises": out},
              open(sys.argv[3], "w"), indent=1)


if __name__ == "__main__":
    main()
