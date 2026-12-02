# Product Requirements Document (PRD): Old-Age Medieval Heroes, Historic Weapons, Cosmetics & Asset Production

- **Product:** Fortress AI — Royal Artillery War (`www.fortressbattle.com` / `api.fortressbattle.com`)
- **Document Version:** 1.0
- **Status:** Proposed — Ready for Art, Engineering & Balance Review
- **Last Updated:** 2026-12-02
- **Target Release:** Expansion 2.0 — *"Age of Chivalry & Siege"*
- **Authoring Context:** Grounded directly in the live Fortress AI repository (`config/weapons.json`, `config/items.json`, `config/store.json`, `config/battlepass.json`, `src/animation/rig.ts`, `src/sprites/livingKings.ts`, `src/vfx/`, `src/audio/`, and `docs/PRD-platform-compliance-and-trust.md`).

---

## 1. Executive Vision & Design Pillars

Fortress AI's visual craft has matured into a painted **Supercell / Royal Medieval** world (sunlit stone castle courtyards, Midnight Royal Navy & 3D Forged Metallic Gold plaques, Ember & Ivory Kings, overflowing gold treasure chests). However, several legacy weapons (`tesla_coil`, `gravity_well`, `freeze_ray`, `air_strike`) and cosmetic skins (`skin_cyber_vanguard`, `wskin_neon_pulse`, `exp_cyber_nova`) still carry mismatched sci-fi themes, and players can only embody two classic King archetypes.

This PRD specifies a complete **Old-Age Medieval Content Expansion** introducing:
1. **12 Playable Old-Age Medieval Heroes** — bowmen, court magicians, shieldmaidens, valkyries, highland warriors, musketeers, cutthroat rogues, siege engineers, alchemists, and royal sovereigns.
2. **15 Authentic Historical & Medieval-Fantasy Weapons** — Longbows, Flaming Composite Bows, Arbalests, Shepherd's War Slings (*Funda*), Throwing Knives, Spinning Claymores, Francisca Axes, Flintlock Muskets (*Mosquete*), Blunderbusses (*Bacamarte*), Torsion Catapults (*Catapulta*), Counterweight Trebuchets (*Trabuco*), Greek Fire Amphorae, and Arcane Staves.
3. **6 Reskinned Old-Age Tactical Satchel Items** (replacing modern concepts like "Paper Plane" and "Field Medkit").
4. **65+ Ranked Cosmetics across 8 Categories** with complete rarity tiers, Gold/Gem pricing, Season 2 Battle Pass tracks, and zero pay-to-win guarantees.
5. **End-to-End Art, Skeletal Rig (`living-heroes-v7`), Weapon-Specific Animation State Machines, 5-Stage VFX, and WebAudio Specifications.**

### Non-Negotiable Product Invariants
- **Strict Zero Pay-to-Win (Zero-P2W):** Every combat weapon and tactical satchel item is **100% earnable for free via Gold or Career Progression**, and **no paid Gem item or Hero skin may ever grant +HP, +Damage, +AP, +Wind Immunity, or smaller hitboxes**. Every Hero shares the exact same deterministic physics collider (`UNIT_RADIUS`) and core combat stats.
- **Pure Deterministic Physics (`src/core/`):** All new weapon trajectories, bounces, siege launches, and multi-projectile volleys run identically at fixed `60 Hz` with seeded Mulberry32 PRNG across browser, headless `sim:balance`, and authoritative WebSocket PvP server.
- **Visual Cohesion:** Every new sprite, projectile, hero part, and icon must strictly adhere to Fortress AI's painted Supercell-Royal style (warm sunlight rim highlights, crisp dark ink outlines, saturated medieval heraldry, zero photorealistic stock or flat geometric shapes).

---

## 2. Ranking System & Economy Architecture

### 2.1 Dual-Track Ranking Model (Combat Tier vs. Cosmetic Rarity)
To prevent pay-to-win confusion while preserving exciting progression, Fortress AI enforces **two separate ranking ladders**:

#### A. Combat Arsenal Unlock Ranks (Gameplay Weapons — Earned Free via Play & Gold)
| Arsenal Rank | Badge Color | Target Unlock Time | Gold Price | Who Uses It |
|---|---|---|---|---|
| **Rank I — Militia Starter** | Warm Bronze (`#C99E4D`) | Unlocked immediately (0 matches) | **Free (0 Gold)** | Core accessible weapons teaching lob, flat-shot, and trick-shot fundamentals. |
| **Rank II — Squire Armory** | Steel Sapphire (`#49B4FF`) | ~3–6 matches (`~1,000 Gold`) | **900 – 1,300 Gold** | Specialized combo & elemental setup tools (oil, fire fan, knives, axes). |
| **Rank III — Knight Vanguard** | Royal Amethyst (`#C06EFF`) | ~8–14 matches (`~1,800 Gold`) | **1,600 – 2,000 Gold** | High-skill tactical weapons (Arbalest, Blunderbuss, Claymore, Frost Staff). |
| **Rank IV — Grandmaster Siege** | Forged Gold (`#FFCF56`) | ~15–24 matches (`~2,600 Gold`) | **2,400 – 2,800 Gold** | Iconic high-complexity siege & arcane masterpieces (Trebuchet, Storm Scepter, Meteor Scroll). |

> **Balance Rule:** Rank IV weapons are **NOT strictly stronger** than Rank I weapons; they are higher **skill ceiling / higher specialization** (higher turn delay or AP cost in exchange for terrain excavation, multi-hit utility, or elemental synergy). Every weapon across Ranks I–IV must achieve a **42%–58% win rate** across 600+ headless AI simulations (`npm run sim:balance`).

#### B. Cosmetic Rarity Tiers (Purely Visual — Zero Combat Stats)
Aligned with Fortress AI's live economy (`110–350 Gold/match`, Quest rewards `200–800 Gold`, Gem bundles: `300 Gems / $2.99`, `850 Gems / $6.99`, `2,150 Gems / $14.99`, `5,000 Gems / $29.99`):

| Cosmetic Rarity | Card Rim & Glow | Gold Price Band | Gem Price Band (USD Equiv.) | Production Polish Level |
|---|---|---|---|---|
| **Common** | Antique Bronze (`#C99E4D`) | `0 – 500 Gold` | N/A (Free / Gold) | Clean painted silhouette, standard idle/fire animations, default SFX. |
| **Rare** | Electric Sapphire (`#49B4FF`) | `600 – 1,400 Gold` | `120 – 250 Gems` (`~$1.20–$2.50`) | Distinct costume geometry, tinted projectile/trail particles, custom icon. |
| **Epic** | Luminous Amethyst (`#C06EFF`) | `1,500 – 2,600 Gold` | `280 – 480 Gems` (`~$2.50–$4.20`) | Custom 6-part Living Hero rig OR custom forged weapon model, custom VFX & vocal barks. |
| **Legendary** | Radiant Sunburst Gold (`#FFCF56`) | `3,500 – 5,000 Gold` *(selected)* | `550 – 750 Gems` (`~$4.50–$6.50`) | Bespoke spring-physics headgear/cape, animated aura particles, custom victory emote & audio foley. |
| **Mythic** | Prismatic Imperial Crown (`#FFE888` + `#FF69B4` shimmer) | Battle Pass Tier 20 / Prestige Milestone | `900 – 1,200 Gems` (`~$7.50–$9.50`) | Full reactive transformations (e.g., glowing runes at 100% Rage/POW), unique kill-banner + custom sound pack. |

---

## 3. Old-Age Medieval Playable Heroes Roster (12 Characters)

Every Hero uses the upgraded **Living Hero Rig v7** (layered painted PNG parts with smooth walk interpolation, blinking eyes, spring physics on capes/hats/braids, and full weapon hand-grip compatibility across all 15 weapons). All heroes have **identical hitboxes and combat stats** (`+0 Combat Stats`).

| # | Hero ID | Display Name & Title | Archetype / Gender | Rarity | Unlock / Price | Visual Silhouette & Signature Spring Physics | Unique Voice Barks & Personality |
|---|---|---|---|---|---|---|---|
| 1 | `hero_ember_king` | **King Aldric** *(Ember Sovereign)* | Royal King (Male) | **Common** | **Free (Starter)** | Classic brown-bearded King in ruby-studded gold crown, royal cobalt tunic, flowing crimson velvet cape (`capeSpring`). | Warm jovial laugh, *"For the Ember Crown!"*, triumphant fist-pump. |
| 2 | `hero_ivory_king` | **King Oswin** *(Ivory Citadel)* | Elder Royal King (Male) | **Rare** | **1,200 Gold** (or BP Free T10) | White-bearded sovereign, sapphire diamond crown, fur-trimmed ivory cloak (`capeSpring`), teal-gold regalia. | Noble baritone, *"Steady aim, steady throne!"*, dignified bow. |
| 3 | `hero_yeoman_archer` | **Robin of Oakhaven** *(Forest Bowman)* | Yeoman Longbowman (Male) | **Rare** | **1,100 Gold** / **220 Gems** | Emerald-green hooded tunic, stitched leather quiver overflowing with feathered arrows on back, jaunty pheasant-feathered cap (`hatSpring`). | Crisp confident whistle, *"Read the wind!"*, arrow-twirl victory. |
| 4 | `hero_shieldmaiden` | **Astrid Ironvow** *(Northern Shieldmaiden)* | Woman Warrior (Female) | **Rare** | **1,300 Gold** / **240 Gems** | Fierce Nordic warrior woman with twin golden-clasped warrior braids (`hairSpring`), steel-and-gold scale pauldrons, crimson war-cloak, round painted oak shield slung across back. | Fierce battle cry, *"Hold the line!"*, shield-bash taunt. |
| 5 | `hero_court_magician` | **Merlin Starweaver** *(Royal Archmage)* | Old-Age Magician (Male) | **Epic** | **2,200 Gold** / **420 Gems** | Tall pointed midnight-navy wizard hat stitched with golden moons (`hatSpring`), flowing silver beard, royal indigo starry mantle (`capeSpring`), levitating rune mote near shoulder. | Wise chuckle & arcane chime, *"By star and stone!"*, hat-tip spell flourish. |
| 6 | `hero_pyro_sorceress` | **Ignis Emberveil** *(Scarlet Pyromancer)* | Woman Battle Mage (Female) | **Epic** | **450 Gems** | Flame-embroidered crimson & obsidian hooded silk robes, golden solar circlet crown, hovering ember sparks orbiting cloak hem (`capeSpring`). | Fiery wit, *"Let the bastion burn!"*, snapping flame sparks on victory. |
| 7 | `hero_valkyrie_captain` | **Freya Suncrest** *(Valkyrie War-Captain)* | Woman Paladin Warrior (Female) | **Legendary** | **650 Gems** (or Season 2 BP Premium T20) | Winged forged-gold helm (`wingSpring`), gleaming pearl-and-sapphire ceremonial plate skirt, radiant golden-trimmed royal cape, glowing sun-crest brooch. | Inspiring soprano rallying cry, *"Glory from the skies!"*, golden halo flash on POW ready. |
| 8 | `hero_highland_maiden` | **Brienne Claymore** *(Highland Champion)* | Woman Heavy Warrior (Female) | **Epic** | **2,000 Gold** / **390 Gems** | Auburn warrior ponytail (`hairSpring`), emerald-and-gold plaid tartan war-shawl (`capeSpring`), riveted iron gauntlets, battle-scarred cheek & proud grin. | Boisterous laugh, *"Timber and steel!"*, weapon salute. |
| 9 | `hero_shadow_rogue` | **Vesper Nightblade** *(Citadel Cutthroat)* | Assassin / Knife-Master (Female) | **Epic** | **2,400 Gold** / **450 Gems** | Deep twilight cowl hood, crimson face scarf trailing dynamically in wind (`scarfSpring`), crossed leather chest bandolier packed with gleaming silver throwing knives. | Whispered smirk, *"Never saw the arc..."*, dagger juggle idle. |
| 10 | `hero_musketeer` | **Captain Beaumont** *(King's Musketeer)* | Cavalier Musketeer (Male) | **Rare** | **1,400 Gold** / **250 Gems** | Wide-brimmed cavalier hat with tall billowing white ostrich plume (`hatSpring`), curled mustache, royal sapphire tabard with gold fleur crest, brass gunpowder flasks on belt. | Swashbuckling flourish, *"Powder dry, honor high!"*, hat sweep. |
| 11 | `hero_siege_engineer` | **Garrick Stonewright** *(Master Artificer)* | Dwarf-Stocky Siege Engineer (Male) | **Rare** | **1,200 Gold** / **220 Gems** | Brass magnifying goggles pushed onto leather cap, thick braided ginger beard, charred blacksmith apron, rolled catapult blueprints & wooden mallet on belt. | Gruff glee, *"Mind the crater!"*, wrench toss. |
| 12 | `hero_sovereign_queen` | **Queen Aurelia** *(Empress of the Bastion)* | Royal Queen Sovereign (Female) | **Mythic** | **950 Gems** (or Career Prestige + Season Crown) | Towering diamond-and-gold imperial diadem, flowing sapphire-velvet ermine mantle (`capeSpring`), shimmering golden stardust trail when walking, radiant golden aura at 100% Rage/POW. | Majestic command, *"Kneel before precision!"*, imperial scepter flourish & fanfare. |

---

## 4. Old-Age Medieval Weapons Arsenal (15 Weapons)

All 15 weapons conform to `WeaponConfig` in `src/shared/types.ts` (extending `WeaponId` and `config/weapons.json`). Every weapon has a distinct ballistic feel, angle envelope, wind sensitivity, terrain excavation profile, and turn-delay risk/reward.

### 4.1 Complete Weapon Matrix & Balance Specs

| # | Weapon ID | Medieval Name (EN / PT-BR) | Category | Rank & Unlock Price | Elem. | DMG | Blast / Carve | Proj. | Speed / Wind / Grav | Angle Range | Delay / AP | Signature Ballistic Mechanic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `catapult` | **Siege Onager Catapult** *(Catapulta)* | Siege Engine | **Rank I — Free** | `fire` | 220 | 70 / 48 | 1 | `1.00 / 1.00 / 1.00` | `15°–82°` | `102 / 40` | Balanced high-arc blazing pitch boulder; applies `burning` and carves generous craters. Replaces legacy `mortar` theme. |
| 2 | `longbow` | **English War Longbow** *(Arco Longo)* | Bow & Crossbow | **Rank I — Free** | `physical` | 245 | 46 / 24 | 1 | `1.14 / 1.18 / 0.88` | `10°–84°` | `84 / 35` | Fast, sleek feathered war arrow; high single-target sniper damage, rewards wind mastery, low delay for tempo play. |
| 3 | `war_sling` | **Shepherd's War Sling** *(Funda)* | Sling & Thrown | **Rank I — Free** | `physical` | 215 | 54 / 34 | 1 | `1.04 / 0.86 / 0.96` | `18°–86°` | `78 / 30` | Ultra-nimble braided leather sling hurling a lead/stone bullet; **1 stone ricochet bounce (`bounces: 1`)** + fastest turn recovery in game! |
| 4 | `fire_arrows` | **Flaming Arrow Volley** *(Arco Composto Incendiário)* | Bow & Crossbow | **Rank II — 900 Gold** | `fire` | 96×3 | 48 / 26 | 3 (`3.8°`) | `1.06 / 1.10 / 0.94` | `14°–82°` | `96 / 40` | 3 blazing arrows fanning across terrain; applies `burning` and triggers devastating **`OIL+FIRE`** explosions! |
| 5 | `throwing_knives` | **Assassin's Stiletto Fan** *(Facas de Arremesso)* | Sling & Thrown | **Rank II — 1,100 Gold** | `physical` | 92×3 | 38 / 22 | 3 (`3.2°`) | `1.10 / 0.95 / 0.92` | `8°–78°` | `86 / 35` | Rapid 3-dagger steel volley with minimal spread; shreds low-HP foes & thin bridges with quick turn cadence. |
| 6 | `greek_fire_pot` | **Alchemist Pitch Jar** *(Ânfora de Óleo / Fogo Grego)* | Siege / Alchemy | **Rank II — 1,100 Gold** | `oil` | 230 | 82 / 40 | 1 | `0.98 / 1.00 / 1.02` | `15°–82°` | `88 / 35` | Ceramic amphora shattering on impact to coat terrain & rivals in `OIL` (`paintsMaterial: 4`) for combo ignitions. |
| 7 | `francisca_axe` | **Francisca Battle Axe** *(Machadinha de Arremesso)* | Sling & Thrown | **Rank II — 1,200 Gold** | `physical` | 258 | 62 / 46 | 1 | `1.02 / 0.80 / 1.04` | `12°–78°` | `94 / 35` | Heavy spinning medieval throwing axe that **bounces once (`bounces: 1`)** and hacks jagged chunks out of cover ledges. |
| 8 | `flintlock_musket` | **Royal Flintlock Musket** *(Mosquete / Arcabuz)* | Black Powder | **Rank II — 1,300 Gold** | `physical` | 262 | 50 / 30 | 1 | `1.18 / 0.68 / 0.82` | `6°–70°` | `98 / 40` | Flat, blistering lead-ball sniper trajectory with low wind drift, thunderous muzzle smoke, and piercing impact. |
| 9 | `heavy_arbalest` | **Siege Windlass Arbalest** *(Besta Pesada)* | Bow & Crossbow | **Rank III — 1,600 Gold** | `physical` | 235 | 58 / 48 | 1 | `1.08 / 0.75 / 1.02` | `10°–76°` | `106 / 45` | Heavy steel siege bolt that **burrows 6 ticks (`burrowTicks: 6`)** and **`piercesStone: true`** to collapse enemy fortresses from beneath! |
| 10 | `frost_grimoire` | **Glacial Grimoire Staff** *(Cajado de Gelo)* | Arcane Magic | **Rank III — 1,700 Gold** | `ice` | 215 | 70 / 34 | 1 | `1.02 / 0.92 / 0.96` | `12°–78°` | `96 / 40` | Wizard staff launching a crystal ice comet; paints `ICE` (`paintsMaterial: 5`) and inflicts **`frozen`** (`+turnDelay`, reduced walk traction). |
| 11 | `throwing_claymore` | **Runic War Claymore** *(Espada Montante Arremessável)* | Sling & Thrown | **Rank III — 1,800 Gold** | `physical` | 272 | 66 / 44 | 1 | `1.05 / 1.15 / 0.90` | `20°–85°` | `90 / 35` | Giant whirling greatsword with **curved return hook (`boomerangAccel: 230`)** to cleave enemies tucked behind cliffs or towers! |
| 12 | `blunderbuss` | **Dragoon Blunderbuss** *(Bacamarte)* | Black Powder | **Rank III — 1,900 Gold** | `fire` | 78×4 | 50 / 38 | 4 (`5.2°`) | `0.98 / 1.02 / 1.00` | `10°–76°` | `102 / 40` | Flared brass shotgun-musket blasting a fiery 4-pellet cone; devastates mid-range perches and knocks rivals into pits! |
| 13 | `storm_scepter` | **Tempest Wizard Scepter** *(Cetro das Tempestades)* | Arcane Magic | **Rank IV — 2,400 Gold** | `lightning` | 240 | 74 / 38 | 1 | `1.05 / 0.82 / 0.95` | `12°–80°` | `97 / 40` | Conjures a crackling lightning sphere that applies `shocked` and **super-chains across Water hazards (`WATER+LIGHTNING`)**. |
| 14 | `meteor_scroll` | **Astral Meteor Scroll** *(Pergaminho de Meteoros)* | Arcane Magic | **Rank IV — 2,600 Gold** | `fire` | 96×3 | 52 / 32 | 1 → 3 rain | `1.00 / 0.95 / 1.00` | `18°–80°` | `115 / 50` | Summons a glowing arcane rune target calling down a **3-meteor celestial barrage (`airStrikeMissiles: 3`)** from the sky! |
| 15 | `trebuchet` | **Grand Counterweight Trebuchet** *(Trabuco)* | Siege Engine | **Rank IV — 2,800 Gold** | `gravity` | 238 | 78 / 62 | 1 (splits optional via POW) | `0.95 / 0.88 / 1.10` | `22°–85°` | `118 / 45` | Colossal timber counterweight sling hurling a massive banded fortress boulder; **`piercesStone: true`**, biggest crater carve in game (`62px`), seismic shockwave launches nearby enemies off islands! |

> **Legacy Compatibility Plan:** Existing 12 weapon IDs in `config/weapons.json` can either (a) be preserved as aliases mapped to their Medieval counterparts during migration (`mortar → catapult`, `boomerang → throwing_claymore`, `bunker_buster → heavy_arbalest`, `freeze_ray → frost_grimoire`, `tesla_coil → storm_scepter`, `oil_canister → greek_fire_pot`, `air_strike → meteor_scroll`, `gravity_mortar → trebuchet`, `scatter_cannon → fire_arrows`, `ricochet_disc → war_sling`) while adding the 5 brand-new unique weapons (`longbow`, `throwing_knives`, `francisca_axe`, `flintlock_musket`, `blunderbuss`) to reach 15 pure medieval weapons with zero broken replays!

### 4.2 Signature Rage / "POW" Ultimates by Weapon Class
When a Hero reaches `100% Rage` and arms **POW**:
- **Bows & Crossbows:** *Rain of a Thousand Arrows* — fires +2 bonus piercing arrows with golden trails and `+35%` damage.
- **Slings & Thrown Blades:** *Whirlwind Steel Tempest* — oversized gleaming projectile with `+45%` blast radius & double knockback.
- **Muskets & Blunderbuss:** *Imperial Broadside Salvo* — blazing dragon-breath gunpowder discharge with massive shockwave & `burning` aura.
- **Catapult & Trebuchet:** *Fortress-Breaker Boulder* — molten banded boulder that splits on impact into 3 flaming stone fragments (`+50%` excavation).
- **Arcane Staves & Scrolls:** *Archmage Cataclysm* — colossal glowing rune sigil detonation with amplified elemental terrain painting!

---

## 5. Old-Age Tactical Satchel Items (Re-Themed & Authentic)

Keep exact deterministic `ItemId` mechanics from `config/items.json` while upgrading names, lore, icons, and SFX to match the medieval era:

| Item ID | Old-Age Medieval Name | AP / Delay | Uses | Gameplay Effect | New Art & SFX Spec |
|---|---|---|---|---|---|
| `paper_plane` | **Da Vinci Parchment Glider** *(Asa de Pergaminho)* | `30 / +35` | 2 | Next shot launches a wooden-and-canvas medieval glider that teleports your Hero to the landing spot. | Cream parchment wings tied with timber struts; fluttering wind-cloth audio. |
| `shield` | **Templar Kite Shield** *(Escudo Templário)* | `35 / +25` | 2 | Grants `220` temporary Shield HP with a glowing golden ward crest around the Hero. | Painted royal sapphire & gold kite shield; metallic clang + chime. |
| `heal` | **Monastery Alchemist Elixir** *(Elixir Real)* | `40 / +30` | 2 | Restores `260 HP` and cleanses `burning` & `oiled` statuses. | Ruby-emerald glass potion vial with cork stopper; sparkling glass-pop & choir swell. |
| `wind_reversal` | **Horn of the Gale** *(Trompa dos Ventos)* | `25 / +15` | 2 | Reverses wind direction to foil rival setups or curve your own arrows/boulders. | Curved ivory-and-brass war horn; deep heroic horn blast + rushing wind. |
| `digging_charge` | **Sapper's Powder Keg** *(Barril de Pólvora)* | `35 / +25` | 2 | Doubles crater excavation radius on your next shot for deadly pitfall drops! | Banded oak gunpowder barrel with sizzling lit fuse; sparking hiss SFX. |
| `power_boost` | **Dragonfire Pitch Oil** *(Óleo de Dragão)* | `40 / +35` | 2 | Coats weapon in roaring alchemy flames for `+50%` damage on the next shot. | Glowing amber-gold oil flask; roaring flame ignition SFX. |

---

## 6. Complete Cosmetics Catalog, Categories & Pricing

All cosmetics strictly obey **`+0 Combat Stats`**. Players can preview every item live at 60 FPS with `Test Fire` inside `RigPreviewCanvas` (`StoreView` & `WardrobeView`).

### 6.1 Category 1 — Character Heroes & Alternate Skins (`character_skin`)
- Includes all **12 Heroes** from Section 3 (Common Starter `0 Gold`, Rare `1,100–1,400 Gold / 220–250 Gems`, Epic `2,000–2,400 Gold / 390–450 Gems`, Legendary `650 Gems`, Mythic `950 Gems`), PLUS **4 Prestige Alternate Variants**:
  1. `skin_dark_knight_aldric` — **Obsidian Warlord King** (*Legendary — 650 Gems*): Scorched volcanic iron armor & blazing ruby crown.
  2. `skin_winter_astrid` — **Frostfang Shieldmaiden** (*Epic — 420 Gems*): White wolf-pelt mantle & glacial steel scales.
  3. `skin_celestial_merlin` — **Astral Grand Archmage** (*Legendary — 700 Gems*): White-gold starry wizard vestments & floating golden astrolabe ring.
  4. `skin_royal_guard_robin` — **King's Huntsman Archer** (*Rare — 1,350 Gold*): Sapphire-and-gold royal tournament livery with gilded bow quiver.

### 6.2 Category 2 — Medieval Weapon Finishes & Forged Skins (`weapon_skin`)
Applies unified forged materials, engravings, and glow shaders across all 15 equipped weapons:

| Item ID | Name | Rarity | Price | Visual Material Craft |
|---|---|---|---|---|
| `wskin_ironwood` | **Sturdy Oak & Forged Iron** | Common | **0 Gold (Starter)** | Warm seasoned oak stocks, hand-hammered iron bands & fittings. |
| `wskin_damascus` | **Damascus Folded Steel** | Rare | **900 Gold** | Rippled silver-charcoal Damascus steel blades/barrels with leather wrap. |
| `wskin_glacial_rune` | **Permafrost Runeforge** | Rare | **1,100 Gold** / **200 Gems** | Frosted silver ironwork etched with glowing ice-blue Nordic runes. |
| `wskin_gilded_royal` | **Royal Tournament Gold** | Epic | **1,800 Gold** / **340 Gems** | Burnished 24k gold inlay, sapphire gemstones, and crimson velvet wraps. |
| `wskin_arcane_amethyst` | **Archmage Runewood** | Epic | **360 Gems** | Dark enchanted ebony wood pulsing with floating violet arcane glyphs. |
| `wskin_dragonbone` | **Dragonbone & Embercore** | Legendary | **550 Gems** | Carved pale dragonbone limbs bound in molten volcanic iron venting sparks. |
| `wskin_imperial_crown` | **Sovereign Reliccraft** | Mythic | **900 Gems** *(or BP T20)* | Radiant gold-and-diamond filigree with living shimmer pulse on charge. |

### 6.3 Category 3 — Projectile Trails (`trail`)
| Item ID | Name | Rarity | Price | Visual Particle Spec |
|---|---|---|---|---|
| `trail_feathered_wind` | **Classic Wind Ribbon** | Common | **0 Gold** | Clean parchment-white aerodynamic arc ribbon. |
| `trail_torch_embers` | **Bastion Torch Embers** | Rare | **650 Gold** | Crackling orange fireplace sparks & soft charcoal wisps. |
| `trail_frost_petals` | **Winter Snowfall Drift** | Rare | **750 Gold** | Drifting crystalline snowflakes & glacial cyan shimmer. |
| `trail_arcane_runes` | **Archmage Rune Stream** | Epic | **260 Gems** | Spinning glowing golden & violet magical glyphs trailing behind projectiles. |
| `trail_valkyrie_feathers` | **Golden Valkyrie Plumes** | Epic | **290 Gems** | Shedding luminous golden-white feathers & sunlit sparkles. |
| `trail_dragonfire_comet` | **Dragonbreath Comet** | Legendary | **420 Gems** | Roaring molten crimson-gold flame ribbon with curling black smoke rings. |
| `trail_starlight_crown` | **Celestial Tapestry** | Mythic | **580 Gems** | Prismatic sapphire, emerald, and gold comet dust with star-glint twinkles. |

### 6.4 Category 4 — Impact & Detonation VFX (`explosion`)
| Item ID | Name | Rarity | Price | 5-Stage Explosion Spec |
|---|---|---|---|---|
| `exp_blackpowder` | **Black-Powder Detonation** | Common | **0 Gold** | Classic fiery blast flash, flying soil clods, and billowing gunpowder smoke. |
| `exp_frost_crown` | **Glacial Shatter Bloom** | Rare | **800 Gold** | Expanding icy crystal ring, frozen shards, and misty frost cloud. |
| `exp_emerald_alchemy` | **Alchemist Wildfire Burst** | Rare | **950 Gold** / **190 Gems** | Bright emerald Greek-fire flash with bubbling green arcane sparks. |
| `exp_arcane_sigil` | **Runic Circle Implosion** | Epic | **320 Gems** | Glowing geometric medieval wizard circle painted briefly in mid-air before bursting! |
| `exp_valkyrie_smite` | **Suncrest Pillar of Light** | Legendary | **480 Gems** | Vertical golden heaven-beam flash with floating golden feathers & shockwave ring. |
| `exp_dragon_supernova` | **Imperial Dragon Roar** | Mythic | **680 Gems** | Fiery silhouetted dragon-crest shockwave, sunburst gold confetti, and booming roar SFX. |

### 6.5 Category 5 — Heraldic Battle Emotes (`emote`)
| Item ID | Name | Rarity | Price | Comic Medieval Sticker Art |
|---|---|---|---|---|
| `emote_gg` | **Royal Salute** | Common | **0 Gold** | Smiling King tipping his golden crown with a *"GG!"* scroll. |
| `emote_bullseye` | **Robin's Bullseye** | Rare | **350 Gold** | Arrow splitting another arrow dead-center in a wooden archery target. |
| `emote_boom` | **Powder Keg BOOM!** | Rare | **400 Gold** | Exploding oak gunpowder barrel with comic medieval *"KABOOM!"* burst. |
| `emote_tavern_toast` | **Victory Tankard** | Rare | **450 Gold** | Two foaming wooden tavern mugs clinking in golden sparkles. |
| `emote_wizard_sweat` | **Sweating Archmage** | Epic | **160 Gems** | Merlin peeking nervously from under his drooping star hat after a near miss. |
| `emote_jester_taunt` | **Cheeky Court Jester** | Epic | **180 Gems** | Grinning royal jester shaking golden bells cheekily. |
| `emote_royal_crown` | **Imperial 65° Crown** | Legendary | **240 Gems** | Animated shining gold crown bursting with ruby & sapphire glints! |

### 6.6 Category 6 — Knockout Kill Banners (`kill_banner`)
Displayed prominently above the HUD when eliminating a rival:
- `banner_iron_crest` — **Iron Bastion Crest** (*Common — 0 Gold*)
- `banner_crossed_arrows` — **Sherwood Marksman Banner** (*Rare — 700 Gold*)
- `banner_crimson_siege` — **Crimson Siegebreaker** (*Epic — 1,100 Gold / 220 Gems*)
- `banner_archmage_sigil` — **Starweaver Arcane Scroll** (*Epic — 240 Gems*)
- `banner_valkyrie_wings` — **Gilded Valkyrie Wings** (*Legendary — 380 Gems*)
- `banner_imperial_dragon` — **Sovereign Gold Dragon** (*Mythic — 520 Gems*)

### 6.7 Category 7 — Courtyard & Main Menu Scenery Themes (`courtyard_theme` — New!)
Replaces the painted courtyard backdrop behind the Main Menu & Store screens:
- `scene_sunlit_courtyard` — **Sunlit Royal Courtyard** (*Common — 0 Gold — Current default*)
- `scene_winter_bastion` — **Frostpeak Winter Citadel** (*Epic — 400 Gems*): Snow-dusted castle battlements, icy blue torches, gently drifting snow particles.
- `scene_wizard_observatory` — **Starweaver Twilight Spire** (*Legendary — 600 Gems*): Deep indigo starry sky, glowing astronomical brass rings, floating lanterns.
- `scene_ember_citadel` — **Obsidian Ember Stronghold** (*Legendary — 600 Gems*): Dusk crimson sky, blazing forge braziers, drifting golden embers.

### 6.8 Category 8 — Companion Mascots & Post-Match Relics (`companion_relic` — New!)
Purely cosmetic mini-companions perched beside the Hero during Idle/Victory (zero collision, fade out during projectile flight so they never clutter aiming!):
- `pet_war_falcon` — **Royal Gyrfalcon** (*Epic — 380 Gems*): Flaps down onto the Hero's shoulder during victory & idle!
- `pet_arcane_owl` — **Starweaver Horned Owl** (*Epic — 400 Gems*): Tiny spectacled owl perched on a floating miniature grimoire.
- `pet_siege_hound` — **Armored Bastion Hound** (*Legendary — 520 Gems*): Cheerful mini bulldog wearing a tiny forged-gold knight helm barking on victory!
- `pet_baby_dragon` — **Ember Hatchling** (*Mythic — 780 Gems*): Tiny playful crimson-gold dragon puffing harmless smoke rings on victory!

---

## 7. Season 2 Battle Pass: *"Age of Chivalry & Siege"*

- **Price:** `600 Gems` (consistent with Season 1; refunds **450 Gems** across the Premium Track + **275 Gems** on the Free Track so dedicated players can earn future passes ethically!).
- **20 Tiers (XP curve `100 → 7,300 XP`):**
  - **Free Track Highlights:** `2,600 Gold`, `275 Gems`, `emote_bullseye` (T4), `exp_emerald_alchemy` (T5), `hero_yeoman_archer` (T10), `wskin_glacial_rune` (T15), `banner_crimson_siege` (T20).
  - **Premium Track Highlights:** `trail_arcane_runes` (T1), `emote_wizard_sweat` (T4), `wskin_gilded_royal` (T5), `trail_valkyrie_feathers` (T8), `hero_court_magician` (T10), `scene_winter_bastion` (T12), `exp_valkyrie_smite` (T14), `wskin_dragonbone` (T15), `pet_war_falcon` (T17), `trail_dragonfire_comet` (T18), `exp_dragon_supernova` (T19), **`hero_valkyrie_captain` (Freya Suncrest — Legendary)** (T20).

---

## 8. Art Direction, Asset Pipeline & File Specifications

### 8.1 Unified Supercell-Royal Art Style Bible
Every generated or hand-mastered asset MUST pass these visual standards:
1. **Silhouette First:** Readable at `48×48px` on mobile battlefields (`390×844` portrait) — chunky heroic proportions (`1:2.4` head-to-body ratio matching our Ember & Ivory Kings), exaggerated weapon silhouettes (wide bow limbs, chunky musket barrels, oversized wooden catapult frames).
2. **Painterly Lighting & Shading:** Top-left warm sunlit key light (`#FFF6D4`), cool royal-blue ambient bounce shadows (`#1B3A6B`), soft ambient occlusion creases, bold `2.5–3.5px` warm dark-ink outer contours (`#1D1412`), NEVER thin scratchy lines or flat unshaded vectors.
3. **Color Harmony:** Anchor every asset in Fortress AI's palette — Royal Sapphire (`#1668D6`), Forged Gold (`#F2BA40`), Crimson Velvet (`#C9281E`), Emerald Gem (`#07B852`), Warm Oak (`#8B5424`), Hammered Steel (`#7C90AB`).
4. **Clean Alpha & Formats:**
   - Character rig parts & weapon sprites: **Lossless/90-quality transparent WebP or PNG** (`alpha premultiplied clean`, zero white halo fringe, verified by `tests/assets.test.ts` alpha & pixel-variance checks).
   - Scenery backdrops (`1600×900`): **WebP q88** (`< 220 KB`).
   - Store/HUD icons (`256×256` master → `128×128` runtime): **WebP q90** (`< 20 KB` each).

### 8.2 Living Hero Rig v7 — Modular Part Breakdown
Upgrade `asset-workbench/living-kings-v6/` → `asset-workbench/living-heroes-v7/` so adding any new Hero only requires **8 standardized transparent PNG layers** (preserving `unitHeight: 320` and exact anchor/pivot metadata in `manifest.json`):

| Part Key | Canvas Size | Anchor / Pivot Purpose | Spring / Motion Binding |
|---|---|---|---|
| `{hero}_legs` | `180×120` | Feet contact point (`y = bottom`), dual stride shear/bob during walk | Driven by `walkCycleRad` & terrain `visualSlopeRad` |
| `{hero}_torso` | `200×180` | Pelvis root (`x=center, y=bottom`) | Driven by `torsoLeanSpring` + `squashSpring` breathing |
| `{hero}_cape` | `220×200` | Shoulder clasp (`top-center`) | 3-segment `capeSpring` responding to wind + walk velocity |
| `{hero}_head_open` | `180×170` | Neck pivot (`bottom-center`) | Tracks slight aim pitch (`±14°`) + `hitFlashSec` |
| `{hero}_head_closed` | `180×170` | Identical neck pivot | Swapped every `2.4–4.2s` for `110ms` natural blink |
| `{hero}_headgear` *(optional)* | `190×160` | Crown / Wizard Hat / Plume / Braids (`crown-pivot`) | Driven by `hatSpring` / `hairSpring` (bounces on landing & recoil!) |
| `{hero}_back_arm` | `110×110` | Rear shoulder pivot | Stabilizes bowstring / musket stock / staff |
| `{hero}_front_arm` | `110×110` | Front shoulder pivot + hand grip socket (`gripX, gripY`) | Rotates dynamically to `aimAngleDeg` + `recoilSpring` kickback |

### 8.3 Weapon & Projectile Sprite Specifications
Each of the 15 weapons requires **4 dedicated assets** registered in `assets/manifest.json`:
1. **`weapon_{id}.webp` (`160×96` transparent):** Held weapon or deployable miniature siege-engine chassis (with explicit `muzzleOffset`, `gripPivot`, and optional `movingPartPivot` for catapult arm / bowstring / trebuchet counterweight!).
2. **`weapon_{id}_arm.webp` *(for Catapult, Trebuchet, Bow)*:** Separate articulated limb/arm sprite so the renderer animates draw tension cleanly at 60 FPS!
3. **`proj_{id}.webp` (`64×64` transparent):** High-contrast projectile sprite (feathered arrow, flaming arrow, banded boulder, whirling stiletto, spinning claymore, lead musket ball, glowing crystal orb, pitch amphora).
4. **`card_{id}.webp` (`160×160` transparent):** Store/Armory display icon with warm forged-gold rim lighting.

---

## 9. Animation State Machine & Per-Weapon Choreography

Extend `src/animation/rig.ts` (`RigAnimState`) with weapon-archetype choreography (`WeaponAnimFamily = 'bow' | 'sling' | 'thrown' | 'musket' | 'siege_engine' | 'arcane_staff'`) driven directly by live `chargingPower` (`0..100`) and `aimAngleDeg`:

| Weapon Family | Idle Stance | Aim & Charge (`0% → 100% Power`) | Fire / Release Frame (`t = 0..0.32s`) | Flight & Impact Feel |
|---|---|---|---|---|
| **Bow & Crossbow** (`longbow`, `fire_arrows`, `heavy_arbalest`) | Bow held diagonally across chest; subtle arrow-quiver sway. | Front arm locks forward; back arm pulls bowstring smoothly backward (`drawOffset = power * 18px`); bow limbs curve subtly; arrow tip glints / ignites at `>75%`. | String snaps forward (`2-frame` smear), bow recoils slightly, arrow launches with crisp velocity stretch; feathered wind whistle. | Arrow rotates tangentially along velocity vector (`atan2(vy, vx)`); sticks briefly (`0.18s`) on stone/soil impact before burst. |
| **War Sling (*Funda*)** (`war_sling`) | Braided sling hangs loosely from wrist, gentle pendulum swing. | Overhead spinning arm circle accelerates linearly from `2.5 rev/s` at 10% power to `9.5 rev/s` at 100% power; translucent motion-blur ring around pouch! | Arm whips straight toward `aimAngleDeg`; pouch opens with crisp leather snap; stone bullet rockets out! | High-speed stone leaves spiraling wind streak; crisp metallic *crack* + spark burst on stone ricochet bounce! |
| **Thrown Blades & Axes** (`throwing_knives`, `throwing_claymore`, `francisca_axe`) | Hero balances blade/dagger lightly, occasional playful knife-flip idle. | Hero leans torso back (`torsoLeanSpring = -0.32 * power`), raising throwing arm behind shoulder as anticipation coil! | Explosive forward lunge (`torsoLeanSpring = +0.28`), dramatic arc swipe smear (`3 frames`), wrist follow-through. | Rapid continuous spin (`rot += 16..24 rad/s`); boomerang claymore emits glowing wind-vortex rings when reversing hook direction! |
| **Black-Powder Firearms** (`flintlock_musket`, `blunderbuss`) | Rested casually over shoulder or cradled two-handed. | Two-handed braced kneel/lean, iron sight raised; glowing orange slow-match ember intensifies near lock pan as power charges. | Bright flint-spark flash → blinding muzzle fire cone → sharp heavy shoulder kick (`recoilSpring = 15px`) → lingering 1.4s drifting white gunpowder smoke cloud! | Blistering near-flat streak; blunderbuss spawns 4 fiery pellet cones with sizzling hot-lead trails. |
| **Siege Engines** (`catapult`, `trebuchet`) | Miniature wheeled oak siege engine sits anchored beside Hero on terrain slope! Hero stands beside release lever. | Hero cranks timber winch wheel; **Catapult arm pulls down** into torsion rope OR **Trebuchet counterweight rises high** as power fills `0% → 100%`! Tense wood-creak SFX ramps pitch! | Hero pulls release lanyard → counterweight slams down / torsion arm whips to `85°` vertical stop-beam with sharp dust cloud & tiny camera micro-shake! | Colossal banded boulder tumbles slowly with heavy dust wake; Trebuchet impact triggers 5-stage seismic explosion + `80ms` hit-stop + deep crater! |
| **Arcane Staves & Scrolls** (`frost_grimoire`, `storm_scepter`, `meteor_scroll`) | Staff held upright; floating crystal/gem hovers gently above staff crown. | Staff tilts toward target; glowing elemental orb expands (`radius 5px → 16px`), rotating arcane rune ring illuminates beneath Hero's boots, cloak billows upward! | Staff thrusts forward; concentric magic shockwave ring pulses from tip; sparks cascade along cape! | Orbiting elemental motes in flight; impact paints Ice/chains Lightning/summons descending celestial meteors with dramatic sky beams! |

### Universal Hero Reactions (Across All 12 Heroes)
- **Walk Cycle:** Smooth sub-pixel interpolation (`visualX`, `visualY`), rhythmic knee bob + foot dust puffs, cape & braids trailing dynamically behind movement vector.
- **Hurt / Hit:** `120ms` white hit-flash, shocked expression, hat/crown pops slightly via `hatSpring`, recoil knockback squash.
- **Low HP (`< 30%`):** Sweat drop particle, heavier panting squash cycle, worried expression.
- **Victory & Defeat:** Distinct celebration jump/flourish (archer arrow-twirl, wizard levitation spark, shieldmaiden shield-salute, queen scepter gleam) vs. comic slumped defeat pose with tilted hat/crown!

---

## 10. Adaptive WebAudio & Foley Specification

Extend `config/audio.json` and `src/audio/soundBank.ts` with procedural + mastered medieval audio layers (strictly respecting the 16-voice cap and 5-bus mixer):

| Audio Family | Charge Loop (Optional Pitch Ramp) | Release / Fire Sound | Impact Sound |
|---|---|---|---|
| **Bows & Crossbows** | Taut wood-bow creak (`180 → 310 Hz`) | Crisp bowstring *twang* + feathered *whoosh* | Hollow wood *thud* / flaming *fwoosh* / stone *clink* |
| **War Sling (*Funda*)** | Rhythmic rhythmic *whir-whir-whir* accelerating with power | Sharp leather whip *crack!* | Heavy stone *smack* + ricochet *zing!* |
| **Knives / Swords / Axes** | Quick steel unsheathe *shing!* | Sharp blade air-slice *fzzzt!* | Metallic *clang* / heavy wood-cleave *thwack!* |
| **Muskets & Blunderbuss** | Mechanical flintlock hammer *click-clack* | Deep explosive black-powder *BOOM-CRACK* + metallic echo | Loud shrapnel scatter & sizzling blast |
| **Catapult & Trebuchet** | Heavy ratchet winch *clack-clack-clack* + timber groan | Massive rope-snap + heavy beam *THWUMP!* | Earth-shattering masonry *CRUNCH* + rumble bass |
| **Arcane Magic** | Rising harmonic crystalline chord shimmer | Ethereal spell *whoosh* + elemental crackle | Shattering ice chime / thunderclap / meteor boom |
| **Hero Vocal Barks** | — | Distinct short 0.4–0.9s non-verbal & heroic exclamation samples per archetype (Male Knight, Female Warrior, Elder Wizard, Agile Archer, Rogue) | Cheer / groan matched to Hero voice pack |

---

## 11. Technical Implementation Roadmap & Architecture Hooks

### Phase 1 — Schema, Core Ballistics & Balance Validation (Week 1)
1. **Shared Types (`src/shared/types.ts`):** Expand `WeaponId` to 15 medieval weapons, add `HeroId`, `WeaponAnimFamily`, `courtyard_theme`, and `companion_relic` cosmetic categories to `CosmeticCategory` & `CosmeticLoadout`.
2. **Core Configs (`config/weapons.json`, `config/items.json`):** Add all 15 weapons with exact deterministic parameters; migrate legacy weapon IDs via backward-compatible alias table for replay safety.
3. **AI Solver (`src/ai/`):** Teach the 3 AI archetypes (`sniper`, `demolitionist`, `tactician`) to leverage new archetypes cleanly:
   - *Sniper* favors `longbow`, `flintlock_musket`, `heavy_arbalest`.
   - *Demolitionist* favors `trebuchet`, `catapult`, `blunderbuss`, `francisca_axe`.
   - *Tactician* favors `war_sling` (ricochets!), `greek_fire_pot` + `fire_arrows`, `frost_grimoire`, `throwing_claymore`.
4. **Headless Balance Gate:** Run `npm run sim:balance` (600+ AI-vs-AI matches across all 5 maps) and enforce **42%–58% win rate** across all 15 weapons before art integration!

### Phase 2 — Hero Roster & Weapon Asset Production (Weeks 2–3)
1. **Asset Pipeline (`asset-workbench/living-heroes-v7/`):** Generate and normalize all 12 Heroes (8 transparent layers each + `manifest.json` pivots), 15 weapons + animated parts, 15 projectiles, 6 old-age satchel icons, 7 emotes, 4 courtyard backdrops, and 4 mini companions.
2. **Automated Visual QA (`tests/assets.test.ts`):** Extend existing non-blank alpha/pixel-variance integrity test to verify every new manifest asset loads with valid dimensions and zero corrupt transparency.

### Phase 3 — Rig Choreography, VFX & WebAudio Foley (Week 4)
1. **Animation Engine (`src/animation/rig.ts`):** Implement the 6 `WeaponAnimFamily` charge/release state machines (bow bend, sling whirl, musket smoke kick, catapult/trebuchet articulated arm beside Hero, spinning thrown blades, wizard rune circle).
2. **VFX & Audio (`src/vfx/`, `src/audio/`):** Add 6 new projectile trails, 6 detonation VFX sets, companion idle/victory sprites, and medieval weapon foley + voice barks.

### Phase 4 — Store, Armory Progression, Wardrobe & Season 2 Battle Pass (Week 5)
1. **Armory Rank Progression (`src/ui/LoadoutView.tsx`, `src/economy/`):** Add Rank I–IV weapon unlock tree using earned Gold (Zero Gems allowed on combat weapons — enforced by `tests/stress-and-z2w.test.ts`!).
2. **Store & Wardrobe (`src/ui/StoreView.tsx`, `src/ui/WardrobeView.tsx`):** Add Hero Roster picker (with live 60 FPS `Test Fire` preview for every Hero × Weapon × Trail × Explosion combo!), Courtyard Theme selector, and Companion Relic slot.
3. **Season 2 Pass (`config/battlepass.json`):** Launch *"Season 2: Age of Chivalry & Siege"* with full Free & Premium tracks.
4. **Compliance & Server Sync (`server/platformDb.ts`, `server/platformRoutes.ts`):** Persist unlocked weapons & new cosmetic categories in SQLite/PostgreSQL; keep COPPA `<13` checkout lock, EU 14-day withdrawal waiver, and GDPR DSAR Export covering all new inventory records.

---

## 12. Quality & Acceptance Criteria (Definition of Done)

- [ ] **Zero-P2W Invariant Test (`tests/stress-and-z2w.test.ts`):** Automated assertion verifies 100% of weapons are purchasable/unlockable strictly with earned Gold (zero Gem-only weapons) and 100% of Heroes/Skins/Companions/Scenes grant `+0` HP, `+0` Damage, `+0` AP, and identical collision radius.
- [ ] **Deterministic Parity (`tests/physics.test.ts`, `tests/netcode.test.ts`):** All 15 weapons produce byte-identical `stateHash` across client & server in 1v1 and 2v2 WebSocket matches.
- [ ] **Headless Balance Gate (`npm run sim:balance`):** All 15 weapons stay within `42%–58%` win rate over 600+ matches; average match length `6–14` turns; pitfall KO rate `12%–28%`.
- [ ] **60 FPS Performance Budget:** Mobile (`390×844` portrait & `844×390` landscape) maintains `>= 55 FPS` during catapult/trebuchet firing, 4-pellet blunderbuss bursts, and 5-stage explosions with `< 80 MB` decoded texture memory.
- [ ] **Visual & Accessibility QA:** Playwright desktop + mobile screenshot audit confirms zero overlapping HUD controls, clean readability of all 12 Heroes and 15 weapons on sunlit valley maps, and color-blind distinguishable trails/teams.
