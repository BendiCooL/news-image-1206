# The World in One Picture — 6 December 2026

[![News Image 6 December](https://make.fun/badge/news-image-20261206.svg)](https://make.fun/bounty/news-image-20261206)
[![Rank](https://make.fun/badge/news-image-20261206/BendiCooL/news-image-1206/rank.svg)](https://make.fun/bounty/news-image-20261206)
[![Reward](https://make.fun/badge/news-image-20261206/BendiCooL/news-image-1206/reward.svg)](https://make.fun/bounty/news-image-20261206)

Entry for the [make.fun News Image 6 December 2026 bounty](https://make.fun/bounty/news-image-20261206).

`main.ts` (Node 22, standard library only, no network, fully deterministic)
draws one 1000×1000 PNG that sums up the world news of Sunday 6 December 2026:
its own PNG encoder, its own 5×7 bitmap font, and its own drawing primitives.
Six main stories across regions and fields, plus six more in the footer.

Run it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This writes `out/entry.png` (under 1 MiB; two runs are byte-identical).

## The six stories

1. **Middle East** — Saudi-led coalition launches a decisive response after
   Houthi threats to Riyadh.
2. **Pakistan** — Gunmen storm Barrick's Reko Diq copper-gold mine; 8 dead,
   including one Australian and two South Africans.
3. **Ukraine war** — Britain's spy chief puts Russia's dead in Ukraine past
   600,000.
4. **United States** — Trump picks UN envoy Mike Waltz as White House press
   secretary from 1 January.
5. **Culture** — Henna recognised by UNESCO as Intangible Cultural Heritage;
   India's 17th listing.
6. **Indonesia** — Indonesia showcases a $194bn investment pipeline at the
   New Asia Forum in Bali.
