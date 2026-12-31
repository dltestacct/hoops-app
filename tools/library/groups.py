"""Sorts the 680-exercise library into the builder's groups and rates each one easy (1), medium (2) or hard (3).

Usage: python3 tools/library/groups.py <full catalog.json> <src/data/equipment.json> <out: src/data/library.json>

Lifts are rated by load and skill: the heaviest equipment sets the start (bodyweight easy, dumbbells medium, barbell hard),
then names that mean more skill go up (pistol, Nordic, snatch, single-leg barbell) and names that mean less go down
(assisted, kneeling, machine isolation). Jumps and runs are rated by impact: pogos and skips easy, depth and single-leg
bounds hard. Re-run it after the catalog or the equipment tags change.
"""
import json, re, sys

GROUPS = {
    "legs": ("Legs", "Squats, lunges, leg press, calves"),
    "posterior": ("Glutes & hamstrings", "Hinges, bridges, curls"),
    "back": ("Back", "Rows, pull-ups, pulldowns"),
    "chest": ("Chest", "Presses, push-ups, flyes"),
    "shoulders": ("Shoulders", "Presses, raises"),
    "arms": ("Arms", "Curls, extensions, grip"),
    "core": ("Core", "Anti-rotation, carries, abs"),
    "jumps": ("Jumps & speed", "Bounds, hops, sprints, med ball"),
    "mobility": ("Warmup & mobility", "Stretches, activation, drills"),
    "conditioning": ("Conditioning", "Bike, rower, runs, sleds"),
}
BY_MUSCLE = {
    "Quads": "legs", "Adductors": "legs", "Abductors": "legs", "Calves": "legs", "Tibialis": "legs",
    "Glutes": "posterior", "Hamstrings": "posterior", "Lower Back": "posterior",
    "Lats": "back", "Upper Back": "back", "Traps": "back", "Rear Delts": "back",
    "Chest": "chest", "Front Delts": "shoulders", "Side Delts": "shoulders",
    "Biceps": "arms", "Triceps": "arms", "Forearms": "arms",
    "Core": "core", "Obliques": "core", "Hip Flexors": "core", "Neck": "core",
}
TIER = {"barbell": 3, "trap-bar": 3, "smith": 2, "rack": 3, "landmine": 2,
        "dumbbells": 2, "kettlebell": 2, "cable": 2, "ez-bar": 2, "plate": 2, "sled": 2, "medicine-ball": 2,
        "pull-up-bar": 2, "dip-bars": 2, "suspension": 2, "ab-wheel": 2,
        "leg-press": 2, "hack-squat": 2, "lower-body-machine": 2, "row-machine": 2, "chest-press": 2, "shoulder-press": 2,
        "lat-pulldown": 2, "back-extension": 1, "assist-machine": 1, "leg-curl": 1, "leg-extension": 1, "arm-machine": 1,
        "ab-machine": 1, "preacher": 1, "band": 1, "sliders": 1, "stability-ball": 1}

JUMP = re.compile(r"jump|\bhop|bound|plyo|depth|skater|pogo|tuck|hurdle|sprint|agility|shuffle|carioca|skip(?!ping rope)|ladder|med(icine)? ball (slam|throw|toss|chest pass)|slam|clap push", re.I)
HARD_SKILL = re.compile(r"pistol|nordic|snatch|clean|jerk|muscle.?up|handstand|dragon flag|\bl-?sit\b|toes.?to.?bar|archer|one.?arm (push|pull|chin)|single.?arm push|planche|front lever|zercher|overhead squat|deficit (deadlift|barbell)|single.?leg (barbell|squat)|weighted (pull|chin|dip)|ring dip|sissy", re.I)
EASY_SKILL = re.compile(r"assisted|kneeling push|incline push|wall push|knee push|band(ed)? (pull.?apart|walk|face|row|curl|press)|seated calf|glute bridge(?! march)|dead bug|bird.?dog|clamshell|wall sit|isometric|hold\b|plank(?! (up|walk|jack))|crunch|bodyweight (squat|box squat|reverse lunge|step)|step.?up \(low\)|dumbbell step.?up \(low\)", re.I)
HARD_IMPACT = re.compile(r"depth|single.?leg (bound|hop|broad|box)|hurdle|drop|reactive|continuous|tuck jump|bounds?\b(?!.*(skip))|lunge sprint|sprint", re.I)
EASY_IMPACT = re.compile(r"pogo|jumping jack|skip|snap.?down|seated box|box step|low|ladder|shuffle|carioca|jump rope|med(icine)? ball (chest pass|toss)|landing|stick", re.I)
HARD_COND = re.compile(r"sprint|assault|sled|battle|burpee|interval|hill|versaclimber|butterfly|ski erg", re.I)
EASY_COND = re.compile(r"walk|cooldown|warmup|steady|elliptical|arc trainer|hiking|recovery|cycling \(spin|backstroke|breaststroke|kick drill|shadow", re.I)

def main(cat_path, eq_path, out_path):
    cat = json.load(open(cat_path))
    eq = json.load(open(eq_path))
    group, level = {}, {}
    for e in cat:
        name, s = e["name"], e["set"]
        main_muscle = e["muscles"][0]["name"] if isinstance(e["muscles"][0], dict) else e["muscles"][0][0]
        gear = eq["needs"].get(e["id"], [])
        if s in ("q_mobility", "p_straps"):
            g = "mobility"
        elif s == "r_cardio" and not re.search(r"bound|\bhop|lunge sprint|high knees", name, re.I):
            g = "conditioning"
        elif s == "n_power" or JUMP.search(name):
            g = "jumps"
        else:
            g = BY_MUSCLE.get(main_muscle, "core")
        group[e["id"]] = g

        if g == "jumps":
            lv = 3 if HARD_IMPACT.search(name) or HARD_SKILL.search(name) else 1 if EASY_IMPACT.search(name) else 2
        elif g == "conditioning":
            lv = 3 if HARD_COND.search(name) else 1 if EASY_COND.search(name) else 2
        elif g == "mobility":
            lv = 2 if re.search(r"loaded|weighted|kettlebell|dumbbell|deep|jefferson|pistol|cossack", name, re.I) else 1
        else:
            base = max([TIER.get(x, 0) for x in gear] or [0])
            lv = {0: 1, 1: 1, 2: 2, 3: 3}[base]
            # Bodyweight moves that need real strength.
            if base == 0 and re.search(r"pull.?up|chin.?up|dip|inverted row|nordic|pistol|push.?up(?!.*(incline|knee|wall))|bulgarian|split squat|single.?leg|skater squat|step.?down|cossack|lateral lunge", name, re.I):
                lv = 2
            if HARD_SKILL.search(name):
                lv = 3
            elif EASY_SKILL.search(name):
                lv = max(1, lv - 1)
        level[e["id"]] = lv
    out = {"groups": {k: {"label": v[0], "blurb": v[1]} for k, v in GROUPS.items()}, "group": group, "level": level}
    json.dump(out, open(out_path, "w"), separators=(",", ":"))
    return cat, group, level

if __name__ == "__main__":
    main(*sys.argv[1:4])
