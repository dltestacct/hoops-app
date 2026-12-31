# Equipment and swaps data

`src/data/equipment.json` says what equipment each of the 680 library exercises needs, and which exercises can replace it.

- `gear`: every kind of equipment, with a label and a kind (`grab` = carried to your spot, `station` = you go to it).
- `needs`: exercise id → equipment ids. An empty list means bodyweight.
- `swaps`: exercise id → up to 8 replacements, best first. The app takes the first whose equipment is all available.

How it's made (rerun after changing the rules):

```bash
python3 -I tools/equipment/headers.py <full catalog.json> tools/equipment/clip-headers.json   # optional: re-read the clip headers
python3 -I tools/equipment/classify.py <full catalog.json> tools/equipment/clip-headers.json /tmp/equipment.json
python3 -I tools/equipment/alternatives.py <full catalog.json> /tmp/equipment.json /tmp/alternatives.json
```

The full catalog is the library's `data/catalog.json` at the commit pinned in `src/demo.ts`.

- Equipment comes from each clip's header (the moving prop and the named machine pieces), then from rules on the exercise name.
- Swaps need the same main muscles (at least 60% share both ways), a similar movement, the same domain (strength, mobility, cardio) and different equipment. They rank by muscle overlap, same movement family, similar load and simpler setup, and each list keeps a free-weight option where one exists.
- 630 of 680 exercises have at least one swap. The rest are mostly tests, stretches and cardio with no close match.
