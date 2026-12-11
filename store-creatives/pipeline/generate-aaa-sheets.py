#!/opt/homebrew/bin/python3.11
"""
PHASE 5.1: Side-by-Side Before/After Visual Proof Contact Sheets (v0-rejected-slop vs v3-aaa-final)
& Real 1x Storefront Thumbnail Simulation Strips (64x64px Icon, 150px Mobile Search Card, 231x87px Steam Row).

Outputs into store-creatives/comparison-sheets/:
  1. aaa-proof-01-storefront-1x-thumbnails.png  (1x 64x64 icons, 231x87 Steam list row, 150px mobile search cards: v0 vs v3!)
  2. aaa-proof-02-icons-banners-capsules.png    (Icons, Feature Graphic, Apple 4320x1080, Steam 4 Capsules: v0 vs v3)
  3. aaa-proof-03-live-events-and-endcard.png   (Apple & Google Play Live Events + Video End-Card: v0 vs v3)
  4. aaa-proof-04-screenshots-hooks-and-ab.png  (Frames 01..03 + 3 Variant B opening test frames: v0 vs v3)
  5. aaa-proof-05-screenshots-depth-climax.png  (Frames 04..08 Boss, Arsenal, Heroes, Campaign, 2v2: v0 vs v3)
  6. aaa-proof-06-steam-raw-gameplay.png        (6 pure 1920x1080 Steam gameplay captures: v0 vs v3)
"""

import os
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SC = os.path.join(ROOT, "store-creatives")
V0 = os.path.join(SC, "iterations/v0-rejected-slop")
V3 = os.path.join(SC, "iterations/v3-aaa-final")
SHEETS = os.path.join(SC, "comparison-sheets")


def load_font(size: int, bold: bool = False):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for c in candidates:
        if os.path.exists(c):
            try:
                return ImageFont.truetype(c, size)
            except Exception:
                pass
    return ImageFont.load_default()


def rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return m


def fit_contain(im: Image.Image, box_w: int, box_h: int, bg=(10, 18, 34)) -> Image.Image:
    rgba = im.convert("RGBA")
    scale = min(box_w / max(1, rgba.width), box_h / max(1, rgba.height))
    nw = max(1, int(round(rgba.width * scale)))
    nh = max(1, int(round(rgba.height * scale)))
    resized = rgba.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (box_w, box_h), (*bg, 255))
    out.paste(resized, ((box_w - nw) // 2, (box_h - nh) // 2), resized)
    return out.convert("RGB")


def render_pair_sheet(out_name: str, title: str, pairs: list[tuple[str, str, str, str]]):
    """Render clean 2-column v0-rejected-slop vs v3-aaa-final comparison contact sheet."""
    f_hdr = load_font(22, bold=True)
    f_col = load_font(15, bold=True)
    f_lbl = load_font(14, bold=True)
    f_note = load_font(12, bold=False)

    col_w = 820
    row_img_h = 370
    row_h = row_img_h + 62
    sheet_w = 40 + col_w * 2 + 36
    sheet_h = 96 + len(pairs) * row_h + 24

    canvas = Image.new("RGB", (sheet_w, sheet_h), (8, 14, 26))
    draw = ImageDraw.Draw(canvas)
    draw.text((28, 22), title, fill=(255, 232, 152), font=f_hdr)
    draw.text((28, 56), "LEFT: v0-rejected-slop (Quarantined Neon Pass)", fill=(244, 128, 118), font=f_col)
    draw.text((28 + col_w + 36, 56), "RIGHT: v3-aaa-final (Rebuilt Studio Master)", fill=(116, 238, 162), font=f_col)

    for idx, (label, v0_path, v3_path, fix_summary) in enumerate(pairs):
        y0 = 92 + idx * row_h
        draw.text((28, y0), f"{label}  —  {fix_summary}", fill=(224, 235, 252), font=f_lbl)

        im0 = fit_contain(Image.open(v0_path), col_w, row_img_h, bg=(15, 23, 38))
        im3 = fit_contain(Image.open(v3_path), col_w, row_img_h, bg=(12, 22, 40))

        x_left = 28
        x_right = 28 + col_w + 36
        canvas.paste(im0, (x_left, y0 + 26))
        canvas.paste(im3, (x_right, y0 + 26))
        draw.rectangle([x_left, y0 + 26, x_left + col_w, y0 + 26 + row_img_h], outline=(168, 72, 72), width=2)
        draw.rectangle([x_right, y0 + 26, x_right + col_w, y0 + 26 + row_img_h], outline=(72, 188, 118), width=2)

    os.makedirs(SHEETS, exist_ok=True)
    out_p = os.path.join(SHEETS, out_name)
    canvas.save(out_p, format="PNG", optimize=True)
    print(f"[aaa-sheet] {out_name} ({sheet_w}x{sheet_h})")


def render_1x_storefront_simulation_sheet():
    """
    Renders real 1x customer-facing storefront thumbnail simulations comparing v0 vs v3:
      - 64x64px Home-Screen Icons (iOS squircle, Google Play Adaptive circle, Steam 32x32)
      - 231x87px Steam Search List Row (actual 1x pixel simulation)
      - 150px-wide Mobile Search Result Cards (150x84px 1x native + 2x pixel inspection strip)
    """
    f_hdr = load_font(22, bold=True)
    f_sec = load_font(16, bold=True)
    f_sub = load_font(13, bold=True)
    f_sm = load_font(11, bold=False)

    canvas = Image.new("RGB", (1480, 1130), (10, 16, 28))
    draw = ImageDraw.Draw(canvas)
    draw.text((28, 20), "AAA ZERO-SLOP GATE — REAL 1x STOREFRONT THUMBNAIL SIMULATIONS (v0-rejected-slop vs v3-aaa-final)", fill=(255, 232, 152), font=f_hdr)
    draw.text((28, 50), "50-Millisecond Squint Test at Exact Storefront Pixel Dimensions: 64x64px Icons  |  231x87px Steam Search Row  |  150px Mobile Search Cards", fill=(168, 188, 216), font=f_sm)

    # --- Section 1: 64x64 & 32x32 Icons (v0 vs v3) ---
    draw.text((28, 86), "1. Home-Screen & Client Icons — 64x64px & 32x32px Native 1x (+ 2x Nearest Pixel Loupe)", fill=(235, 242, 255), font=f_sec)

    for row_i, (tag, base_dir, border_col) in enumerate([
        ("v0 REJECTED", V0, (196, 82, 82)),
        ("v3 AAA FINAL", SC, (72, 208, 126)),
    ]):
        bx = 28 + row_i * 365
        draw.rounded_rectangle([bx, 116, bx + 345, 282], radius=6, fill=(16, 24, 40), outline=border_col, width=2)
        draw.text((bx + 12, 124), tag, fill=border_col, font=f_sub)

        ic_ios = Image.open(os.path.join(base_dir, "icons/apple/app-icon-1024.png")).convert("RGB")
        fg = Image.open(os.path.join(base_dir, "icons/google-play/adaptive-foreground-432.png")).convert("RGBA")
        bg = Image.open(os.path.join(base_dir, "icons/google-play/adaptive-background-432.png")).convert("RGBA")
        gp_72 = Image.alpha_composite(bg, fg).convert("RGB").crop((72, 72, 360, 360))

        ios_64 = ic_ios.resize((64, 64), Image.Resampling.LANCZOS)
        gp_64 = gp_72.resize((64, 64), Image.Resampling.LANCZOS)
        st_32 = Image.open(os.path.join(base_dir, "icons/steam/icon-32.png")).convert("RGB")

        c_ios = Image.new("RGB", (64, 64), (16, 24, 40))
        c_ios.paste(ios_64, (0, 0), rounded_mask((64, 64), 14))
        canvas.paste(c_ios, (bx + 14, 156))
        draw.text((bx + 16, 226), "iOS 64x64", fill=(185, 200, 224), font=f_sm)

        c_gp = Image.new("RGB", (64, 64), (16, 24, 40))
        c_gp.paste(gp_64, (0, 0), rounded_mask((64, 64), 32))
        canvas.paste(c_gp, (bx + 96, 156))
        draw.text((bx + 96, 226), "Play 64x64", fill=(185, 200, 224), font=f_sm)

        canvas.paste(st_32, (bx + 184, 172))
        draw.text((bx + 170, 226), "Steam 32", fill=(185, 200, 224), font=f_sm)

        # 2x Loupe of 64x64 iOS icon
        canvas.paste(ios_64.resize((104, 104), Image.Resampling.NEAREST), (bx + 230, 150))
        draw.text((bx + 234, 258), "64px Loupe", fill=(185, 200, 224), font=f_sm)

    # --- Section 2: 231x87px Steam Search List Row (v0 vs v3) ---
    draw.text((780, 86), "2. Steam Search Result List Row — 231x87px Native 1x", fill=(235, 242, 255), font=f_sec)
    for idx, (tag, cap_p, outline_c) in enumerate([
        ("v0 REJECTED (84.8% raster logo, unreadable dark red 'BATTLE')", os.path.join(V0, "banners/steam/small-capsule-462x174.png"), (196, 82, 82)),
        ("v3 AAA FINAL (41.1% crisp SVG wordmark + bold crowned cannon)", os.path.join(SC, "banners/steam/small-capsule-462x174.png"), (72, 208, 126)),
    ]):
        ry = 116 + idx * 116
        draw.text((780, ry), tag, fill=outline_c, font=f_sm)
        draw.rounded_rectangle([780, ry + 16, 1448, ry + 111], radius=4, fill=(22, 32, 45), outline=outline_c, width=2)
        sm231 = Image.open(cap_p).convert("RGB").resize((231, 87), Image.Resampling.LANCZOS)
        canvas.paste(sm231, (785, ry + 20))
        draw.text((1032, ry + 28), "Fortress Battle", fill=(215, 228, 242), font=f_sec)
        draw.text((1032, ry + 54), "Turn-Based Artillery • Destructible Terrain • Co-Op", fill=(126, 148, 172), font=f_sm)
        draw.text((1032, ry + 78), "Free To Play", fill=(164, 208, 7), font=f_sub)

    # --- Section 3: 150px-Wide Mobile Search Result Cards (v0 vs v3 across all 8 Main Frames) ---
    draw.text((28, 344), "3. 150px-Wide Mobile Search Cards (150x84px Native 1x) — Top Row: v0 Rejected  |  Bottom Row: v3 AAA Final", fill=(235, 242, 255), font=f_sec)

    shots = [
        ("01.png", "01 Hook"),
        ("01-variant-b.png", "01-B Hook"),
        ("02.png", "02 Wind Aim"),
        ("02-variant-b.png", "02-B Elem"),
        ("03.png", "03 Crater"),
        ("04.png", "04 Boss"),
        ("05.png", "05 Arsenal"),
        ("07.png", "07 Campaign"),
        ("08.png", "08 2v2"),
    ]
    for col_i, (fname, lbl) in enumerate(shots):
        x0 = 28 + col_i * 160
        im_v0 = Image.open(os.path.join(V0, "screenshots/google-play", fname)).convert("RGB").resize((150, 84), Image.Resampling.LANCZOS)
        im_v3 = Image.open(os.path.join(SC, "screenshots/google-play", fname)).convert("RGB").resize((150, 84), Image.Resampling.LANCZOS)

        draw.rounded_rectangle([x0 - 2, 378, x0 + 152, 466], radius=6, fill=(24, 20, 28), outline=(182, 72, 72))
        canvas.paste(im_v0, (x0, 380))
        draw.text((x0 + 2, 470), f"v0 {lbl}", fill=(224, 138, 138), font=f_sm)

        draw.rounded_rectangle([x0 - 2, 496, x0 + 152, 584], radius=6, fill=(18, 30, 26), outline=(72, 208, 126))
        canvas.paste(im_v3, (x0, 498))
        draw.text((x0 + 2, 588), f"v3 {lbl}", fill=(126, 236, 164), font=f_sm)

    # --- Section 4: 2.2x Loupe Comparison of Critical Above-the-Fold 150px Search Cards (01 Hook, 02 Wind Aim, 03 Crater, 04 Boss) ---
    draw.text((28, 630), "4. Above-the-Fold 150px Search Card Pixel Loupe (v0 Top vs v3 Bottom — Proving 50ms Figure-Ground & Headline Legibility)", fill=(235, 242, 255), font=f_sec)
    featured = [("01.png", "Slot 1: Hook"), ("02.png", "Slot 2: Wind Aim"), ("03.png", "Slot 3: Crater"), ("04.png", "Slot 4: Boss Raid")]
    for idx, (fname, lbl) in enumerate(featured):
        lx = 28 + idx * 362
        s_v0 = Image.open(os.path.join(V0, "screenshots/google-play", fname)).convert("RGB").resize((150, 84), Image.Resampling.LANCZOS)
        s_v3 = Image.open(os.path.join(SC, "screenshots/google-play", fname)).convert("RGB").resize((150, 84), Image.Resampling.LANCZOS)
        draw.text((lx + 2, 662), f"v0 {lbl} (150px Loupe)", fill=(255, 150, 150), font=f_sub)
        canvas.paste(s_v0.resize((340, 190), Image.Resampling.NEAREST), (lx, 682))
        draw.rectangle([lx, 682, lx + 340, 872], outline=(186, 74, 74), width=2)
        draw.text((lx + 2, 888), f"v3 {lbl} (150px Loupe)", fill=(138, 250, 178), font=f_sub)
        canvas.paste(s_v3.resize((340, 190), Image.Resampling.NEAREST), (lx, 908))
        draw.rectangle([lx, 908, lx + 340, 1098], outline=(72, 208, 126), width=2)

    os.makedirs(SHEETS, exist_ok=True)
    out_p = os.path.join(SHEETS, "aaa-proof-01-storefront-1x-thumbnails.png")
    canvas.save(out_p, format="PNG", optimize=True)
    print(f"[aaa-sheet] aaa-proof-01-storefront-1x-thumbnails.png ({canvas.width}x{canvas.height})")


def main():
    # Clean old v1->NB3->v2 sheets from previous run so comparison-sheets/ holds strictly the clean v0 vs v3 AAA proof suite
    if os.path.exists(SHEETS):
        for fn in os.listdir(SHEETS):
            if fn.startswith("sheet-"):
                os.remove(os.path.join(SHEETS, fn))

    render_1x_storefront_simulation_sheet()

    render_pair_sheet(
        "aaa-proof-02-icons-banners-capsules.png",
        "Fortress Battle AAA Rebuild — Icons, Feature Graphic, Apple Header & Steam Capsules (v0 vs v3)",
        [
            ("App Icon (1024x1024)", f"{V0}/icons/apple/app-icon-1024.png", f"{SC}/icons/apple/app-icon-1024.png", "Purged raw Clash-clone face -> Layered faceted Royal Crowned Cannon on Obsidian Shield"),
            ("Google Play Adaptive FG (432x432)", f"{V0}/icons/google-play/adaptive-foreground-432.png", f"{SC}/icons/google-play/adaptive-foreground-432.png", "On-model defringed faceted cannon-crown cutout inside strict 66dp circle"),
            ("Google Play Feature Graphic (1024x500)", f"{V0}/banners/google-play/feature-graphic-1024x500.png", f"{SC}/banners/google-play/feature-graphic-1024x500.png", "Purged CSS pill badge & off-model knight -> Layered Ember + Ivory Kings + SVG Wordmark"),
            ("Apple Product Page Header (4320x1080)", f"{V0}/banners/apple/product-page-header-4320x1080.png", f"{SC}/banners/apple/product-page-header-4320x1080.png", "Purged 50% vertical crop & giant pill badge -> True 4:1 panoramic multi-layer duel"),
            ("Steam Header Capsule (920x430)", f"{V0}/banners/steam/header-capsule-920x430.png", f"{SC}/banners/steam/header-capsule-920x430.png", "Asymmetric foreground Ember King cutout left + crisp Vector SVG Wordmark right"),
            ("Steam Main Capsule (1232x706)", f"{V0}/banners/steam/main-capsule-1232x706.png", f"{SC}/banners/steam/main-capsule-1232x706.png", "Purged off-model steampunk tank robot -> Authentic Ember vs Ivory King 3-plane showdown"),
            ("Steam Vertical Library (600x900)", f"{V0}/banners/steam/vertical-library-capsule-600x900.png", f"{SC}/banners/steam/vertical-library-capsule-600x900.png", "Purged pill badge & tank -> Native 2:3 vertical citadel + sky SVG wordmark + unclipped hero"),
            ("Steam Small Capsule (462x174)", f"{V0}/banners/steam/small-capsule-462x174.png", f"{SC}/banners/steam/small-capsule-462x174.png", "Purged 84.8% raster logo mud -> 41.1% stacked SVG wordmark + bold crowned cannon"),
        ],
    )

    render_pair_sheet(
        "aaa-proof-03-live-events-and-endcard.png",
        "Fortress Battle AAA Rebuild — Apple & Google Play Live-Service Events & End-Card (v0 vs v3)",
        [
            ("Apple In-App Event Card (1920x1080)", f"{V0}/events/apple/in-app-event-card-1920x1080.png", f"{SC}/events/apple/in-app-event-card-1920x1080.png", "Purged neon cyan pill & fireworks -> Repo Santa King vs Frost Yeti + Cinzel editorial headline"),
            ("Apple Event Detail (1080x1920)", f"{V0}/events/apple/in-app-event-detail-1080x1920.png", f"{SC}/events/apple/in-app-event-detail-1080x1920.png", "Purged cyan pill & dwarf -> Top-safe SVG wordmark + repo Sovereign King + clean bottom 30%"),
            ("Google Play Promo 16:9 (1920x1080)", f"{V0}/events/google-play/promo-content-1920x1080.png", f"{SC}/events/google-play/promo-content-1920x1080.png", "Purged generic wizard/angel & green pill -> Layered Kings + molten shot + 24-bit RGB"),
            ("Google Play Promo 1:1 (1080x1080)", f"{V0}/events/google-play/promo-content-1080x1080.png", f"{SC}/events/google-play/promo-content-1080x1080.png", "Purged cyan AI crystal glow & pill -> Layered obsidian shield + Ember King + SVG wordmark"),
            ("Trailer End-Card Master (1920x1080)", f"{V0}/videos/keyframes/video-kf-05-endcard.png", f"{SC}/videos/keyframes/video-kf-05-endcard.png", "Purged neon green SaaS web button -> Multi-layer valley + hero cutouts + Vector SVG lockup"),
        ],
    )

    render_pair_sheet(
        "aaa-proof-04-screenshots-hooks-and-ab.png",
        "Fortress Battle AAA Rebuild — Editorial Screenshots Slots 1–3 & Variant B Experiments (v0 vs v3)",
        [
            ("Slot 01 Hook", f"{V0}/screenshots/google-play/01.png", f"{SC}/screenshots/google-play/01.png", "1.78x dual-hero framing, real carved crater, 0% whiteout, full-bleed Cinzel 'BLAST RIVAL CITADELS'"),
            ("Slot 01 Variant B", f"{V0}/screenshots/google-play/01-variant-b.png", f"{SC}/screenshots/google-play/01-variant-b.png", "Eliminated 'VARIANT B' pill badge & white orb -> 1.84x Trebuchet breach 'SHATTER ENEMY FORTS'"),
            ("Slot 02 Core Aim", f"{V0}/screenshots/google-play/02.png", f"{SC}/screenshots/google-play/02.png", "3D sculpted slate terrain (no white slabs!), 1.86x horizontal parabolic arc 'CURVE EVERY WIND SHOT'"),
            ("Slot 02 Variant B", f"{V0}/screenshots/google-play/02-variant-b.png", f"{SC}/screenshots/google-play/02-variant-b.png", "Eliminated 'VARIANT B' pill & white orbs -> 1.92x lightning+frost 'CHAIN LIGHTNING AND FROST'"),
            ("Slot 03 Destruction", f"{V0}/screenshots/google-play/03.png", f"{SC}/screenshots/google-play/03.png", "1.84x double-carved magma chasm + incoming cluster bombs 'CARVE THE BATTLEFIELD'"),
            ("Slot 03 Variant B", f"{V0}/screenshots/google-play/03-variant-b.png", f"{SC}/screenshots/google-play/03-variant-b.png", "Eliminated 'VARIANT B' pill & 0.88x ant-zoom -> 1.66x Boss shatter 'BREACH BOSS ARMOR'"),
        ],
    )

    render_pair_sheet(
        "aaa-proof-05-screenshots-depth-climax.png",
        "Fortress Battle AAA Rebuild — Editorial Screenshots Slots 4–8: Boss, Arsenal, Heroes, Campaign & 2v2 (v0 vs v3)",
        [
            ("Slot 04 Boss Raid", f"{V0}/screenshots/google-play/04.png", f"{SC}/screenshots/google-play/04.png", "1.62x Valkyrie + Dreadnought Phase 2 armor break 'TOPPLE IRONCLAD BOSSES'"),
            ("Slot 05 Arsenal", f"{V0}/screenshots/google-play/05.png", f"{SC}/screenshots/google-play/05.png", "High-DPI bold weapon card framing + unlocked inventory 'WIELD 17 SIEGE WEAPONS'"),
            ("Slot 06 Heroes", f"{V0}/screenshots/google-play/06.png", f"{SC}/screenshots/google-play/06.png", "High-DPI live firing Royal Stage + unlocked Valkyrie/Frost heroes 'COMMAND 15 ROYAL HEROES'"),
            ("Slot 07 Campaign", f"{V0}/screenshots/google-play/07.png", f"{SC}/screenshots/google-play/07.png", "Eliminated lifeless 0/20 state -> 14/20 cleared quests & 39/60 stars 'CONQUER 20 STORY REALMS'"),
            ("Slot 08 2v2 Climax", f"{V0}/screenshots/google-play/08.png", f"{SC}/screenshots/google-play/08.png", "Eliminated 0.85x white-block ants -> 1.58x sculpted valley 2v2 clash 'CLASH IN 2V2 SIEGES'"),
        ],
    )

    render_pair_sheet(
        "aaa-proof-06-steam-raw-gameplay.png",
        "Fortress Battle AAA Rebuild — Pure 1920x1080 Zero-Text Steam Gameplay Captures (v0 vs v3)",
        [
            (f"Steam 0{i}", f"{V0}/screenshots/steam/0{i}.png", f"{SC}/screenshots/steam/0{i}.png",
             "1.6x-1.9x heroic framing, 3D shaded slate terrain, carved craters, 0% whiteout, Turn 4-9 live HUD")
            for i in range(1, 7)
        ],
    )


if __name__ == "__main__":
    main()
