#!/opt/homebrew/bin/python3.11
"""
PHASE 3: Layer-Separated NB3 Alpha Matting & AAA App Icon / Layer Staging Pipeline
1. Extracts clean, color-defringed transparent RGBA cutouts from isolated #FFFFFF NB3 foreground renders
   (eliminating white JPEG halo fringes via border floodfill + morphological distance feather + RGB unmixing).
2. Stages all 8 isolated text-free NB3 layers into store-creatives/iterations/nb3-layers/.
3. Assembles multi-layer production App Icons across Apple (1024x1024 opaque 24-bit sRGB),
   Google Play (512x512 + 432x432 Adaptive FG/BG inside strict 66dp safe circle), and Steam (256/184/64/32).
"""

import glob
import os
from collections import deque
import numpy as np
from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
ART_DIR = "/Users/guilhermeab/.gemini/antigravity/brain/b432535e-3e6e-4bd3-b680-4047262952bd"
SC_ROOT = os.path.join(ROOT, "store-creatives")
LAYERS_DIR = os.path.join(SC_ROOT, "iterations", "nb3-layers")
V3_DIR = os.path.join(SC_ROOT, "iterations", "v3-aaa-final")


def find_latest_artifact(prefix: str) -> str:
    matches = []
    for ext in ("png", "jpg", "jpeg", "webp"):
        matches.extend(glob.glob(os.path.join(ART_DIR, f"{prefix}*.{ext}")))
    if not matches:
        raise FileNotFoundError(f"Missing NB3 v3 artifact for prefix: {prefix}")
    matches.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    return matches[0]


def extract_clean_defringed_cutout(path: str, white_thresh: int = 236, chroma_thresh: int = 26) -> Image.Image:
    """
    Border-connected white-matte floodfill with anti-aliased fringe unmixing (color decontamination)
    so zero white halo pixels appear when composited over dark midnight-navy backgrounds!
    """
    im = Image.open(path).convert("RGBA")
    arr = np.array(im, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    chroma = maxc - minc
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b

    is_bg = (minc >= white_thresh) & (chroma <= chroma_thresh)
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        if is_bg[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Also clear enclosed pure studio-white background pockets (arm-to-hip gap, between legs, wheel spokes!)
    # Pure studio matte pockets have minc >= 244 and chroma <= 10 (whereas painted white beard/fur has shading & warmth).
    pure_matte_pocket = (~visited) & (minc >= 244) & (chroma <= 10)
    # Only treat enclosed pockets in the lower 68% of the sprite (below head/eyes/beard) so eye sclera stay 100% opaque!
    eye_safe_row = int(h * 0.34)
    pure_matte_pocket[:eye_safe_row, :] = False
    # Flood-expand any pure matte seed in lower 68% into adjacent studio-white pixels (minc >= 238, chroma <= 16)
    pocket_allowed = (~visited) & (minc >= 238) & (chroma <= 16)
    pocket_allowed[:eye_safe_row, :] = False
    pq = deque(zip(*np.where(pure_matte_pocket)))
    for py, px in pq:
        visited[py, px] = True
    while pq:
        cy, cx = pq.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and pocket_allowed[ny, nx]:
                visited[ny, nx] = True
                pq.append((ny, nx))

    # Dilate background mask by 3px to find anti-aliased edge fringe pixels
    pad = np.pad(visited, 3, mode="edge")
    near_bg = np.zeros((h, w), dtype=bool)
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            if dx * dx + dy * dy <= 9:
                near_bg |= pad[3 + dy:3 + dy + h, 3 + dx:3 + dx + w]

    alpha = np.where(visited, 0.0, 255.0)
    fringe = (~visited) & near_bg & (lum > 180.0) & (chroma < 52.0)

    # Smooth alpha ramp on pale low-chroma fringe pixels
    ramp = np.clip((246.0 - lum) / 58.0, 0.0, 1.0)
    chroma_boost = np.clip(chroma / 44.0, 0.0, 1.0)
    fringe_alpha = np.maximum(ramp, chroma_boost) * 255.0
    alpha = np.where(fringe, np.minimum(alpha, fringe_alpha), alpha)

    # Color decontamination (unmix white matte C_obs = a * C_fg + (1 - a) * 255) on semi-transparent edge pixels!
    semi = (alpha > 4.0) & (alpha < 250.0) & near_bg
    a01 = np.clip(alpha / 255.0, 0.08, 1.0)
    for ch in range(3):
        unmixed = (arr[:, :, ch] - (1.0 - a01) * 255.0) / a01
        arr[:, :, ch] = np.where(semi, np.clip(unmixed, 0.0, 255.0), arr[:, :, ch])

    arr[:, :, 3] = np.clip(alpha, 0.0, 255.0)
    out = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    # 0.6px alpha feather for butter-smooth silhouette anti-aliasing
    a_ch = out.getchannel("A").filter(ImageFilter.GaussianBlur(radius=0.45))
    # Ensure pure 0 alpha in outer background
    a_np = np.array(a_ch, dtype=np.uint8)
    a_np[visited] = 0
    a_np[a_np < 12] = 0
    out.putalpha(Image.fromarray(a_np, mode="L"))
    bbox = out.getbbox()
    return out.crop(bbox) if bbox else out


def build_layered_app_icons(bg_plate: Image.Image, cannon_crown_cutout: Image.Image):
    """
    Compose multi-layer App Icon master (1024x1024) from:
      Layer 1: Grounded dark obsidian-navy iron shield plate (bg_plate)
      Layer 2: Warm golden-amber directional backlight radial key glow (#F0B840 / #FF7A2F)
      Layer 3: Grounded drop shadow for 3D depth separation
      Layer 4: Crisp faceted Royal Crowned Siege Cannon cutout occupying 82% hero silhouette
    """
    base = ImageOps.fit(bg_plate.convert("RGB"), (1024, 1024), Image.Resampling.LANCZOS)
    # Darken outer border slightly & boost rich midnight-navy tone so gold/crimson crown & sparks pop at 32x32/64x64!
    base_np = np.asarray(base, dtype=np.float32)
    yy, xx = np.mgrid[0:1024, 0:1024].astype(np.float32)
    cx, cy = 512.0, 520.0
    dist = np.sqrt(((xx - cx) / 512.0) ** 2 + ((yy - cy) / 512.0) ** 2)

    # Rich midnight royal navy tint + recessed vignette
    navy_tint = np.array([12.0, 28.0, 58.0], dtype=np.float32)
    shaded = base_np * 0.62 + navy_tint * 0.55
    vig = np.clip(1.06 - 0.42 * (dist ** 1.7), 0.48, 1.05)[:, :, None]
    shaded *= vig

    # Warm golden-amber directional key backlight behind the crowned cannon (enhances 50ms squint contrast!)
    glow_d = np.sqrt(((xx - 540.0) / 360.0) ** 2 + ((yy - 470.0) / 340.0) ** 2)
    glow = np.exp(-(glow_d ** 2) * 1.45)
    shaded[:, :, 0] += glow * 135.0
    shaded[:, :, 1] += glow * 86.0
    shaded[:, :, 2] += glow * 22.0

    canvas = Image.fromarray(np.clip(shaded, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    # Scale hero cutout cleanly to 836px max dimension (bold 81.6% hero fill, safe from iOS corner radii!)
    cw, ch = cannon_crown_cutout.size
    scale = min(842.0 / cw, 842.0 / ch)
    nw, nh = int(round(cw * scale)), int(round(ch * scale))
    hero = cannon_crown_cutout.resize((nw, nh), Image.Resampling.LANCZOS)
    # Slight local contrast punch on facets
    hero_rgb = ImageEnhance.Contrast(hero.convert("RGB")).enhance(1.08)
    hero_rgb = ImageEnhance.Color(hero_rgb).enhance(1.06)
    hero = Image.merge("RGBA", (*hero_rgb.split(), hero.getchannel("A")))

    hx = (1024 - nw) // 2 + 10
    hy = (1024 - nh) // 2 + 6

    # Grounded directional drop shadow layer
    shadow_alpha = hero.getchannel("A").filter(ImageFilter.GaussianBlur(radius=18))
    shadow_alpha = shadow_alpha.point(lambda p: int(p * 0.78))
    shadow_layer = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    shadow_solid = Image.new("RGBA", (nw, nh), (3, 8, 18, 255))
    shadow_solid.putalpha(shadow_alpha)
    shadow_layer.paste(shadow_solid, (hx + 8, hy + 18), shadow_solid)
    canvas = Image.alpha_composite(canvas, shadow_layer)

    # Paste crisp hero cutout layer
    hero_layer = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    hero_layer.paste(hero, (hx, hy), hero)
    canvas = Image.alpha_composite(canvas, hero_layer)

    # 1. Apple App Store: 1024x1024 strictly opaque 24-bit sRGB (RGB mode, ZERO alpha!)
    apple_rgb = canvas.convert("RGB")
    os.makedirs(os.path.join(SC_ROOT, "icons/apple"), exist_ok=True)
    apple_path = os.path.join(SC_ROOT, "icons/apple/app-icon-1024.png")
    apple_rgb.save(apple_path, format="PNG", optimize=True)
    apple_rgb.save(os.path.join(V3_DIR, "icon-master.png"), format="PNG", optimize=True)

    # 2. Google Play: 512x512 32-bit PNG + Adaptive 432x432 FG (transparent RGBA inside 66dp r<=126px) + 432x432 BG
    gp_dir = os.path.join(SC_ROOT, "icons/google-play")
    os.makedirs(gp_dir, exist_ok=True)
    gp_512 = apple_rgb.resize((512, 512), Image.Resampling.LANCZOS).convert("RGBA")
    gp_512.save(os.path.join(gp_dir, "icon-512.png"), format="PNG", optimize=True)

    # Adaptive FG: fit hero diagonal strictly <= 244px so every non-zero pixel has radius <= 122.5px (<= 132px 66dp circle!)
    diag = (cw * cw + ch * ch) ** 0.5
    fg_scale = min(238.0 / max(1.0, diag), 218.0 / max(1, cw, ch))
    fw, fh = max(1, int(round(cw * fg_scale))), max(1, int(round(ch * fg_scale)))
    fg_hero = hero.resize((fw, fh), Image.Resampling.LANCZOS)
    fg_432 = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
    fg_432.paste(fg_hero, ((432 - fw) // 2, (432 - fh) // 2), fg_hero)
    fg_432.save(os.path.join(gp_dir, "adaptive-foreground-432.png"), format="PNG", optimize=True)
    fg_432.save(os.path.join(V3_DIR, "icon-adaptive-fg.png"), format="PNG", optimize=True)

    # Adaptive BG: center-cropped clean obsidian-navy + golden glow (crops outer stone frame so any Android mask is clean!)
    bg_center = Image.fromarray(np.clip(shaded, 0, 255).astype(np.uint8), mode="RGB").crop((148, 148, 876, 876))
    bg_432 = bg_center.resize((432, 432), Image.Resampling.LANCZOS)
    bg_432.save(os.path.join(gp_dir, "adaptive-background-432.png"), format="PNG", optimize=True)
    bg_432.save(os.path.join(V3_DIR, "icon-adaptive-bg.png"), format="PNG", optimize=True)

    # 3. Steam Client & Community Icons (256, 184, 64, 32 — strictly opaque RGB with crisp micro-unsharp mask <=64px)
    steam_dir = os.path.join(SC_ROOT, "icons/steam")
    os.makedirs(steam_dir, exist_ok=True)
    for sz, fname in [
        (256, "client-icon-256.png"),
        (184, "community-icon-184.png"),
        (64, "icon-64.png"),
        (32, "icon-32.png"),
    ]:
        ic = apple_rgb.resize((sz, sz), Image.Resampling.LANCZOS)
        if sz <= 64:
            ic = ic.filter(ImageFilter.UnsharpMask(radius=0.75, percent=125, threshold=2))
        ic.save(os.path.join(steam_dir, fname), format="PNG", optimize=True)


def main():
    os.makedirs(LAYERS_DIR, exist_ok=True)
    os.makedirs(V3_DIR, exist_ok=True)

    # 1. Extract & defringe the 4 isolated foreground hero/VFX cutouts
    cutout_specs = [
        ("cutout-icon-cannon-crown.png", "nb3_v3_icon_cannon_crown_cutout"),
        ("cutout-hero-ember-king.png", "nb3_v3_hero_ember_king_cutout"),
        ("cutout-rival-ivory-king.png", "nb3_v3_rival_ivory_king_cutout"),
        ("cutout-vfx-molten-cannonball.png", "nb3_v3_vfx_molten_cannonball_cutout"),
    ]
    cutouts = {}
    for out_name, prefix in cutout_specs:
        src = find_latest_artifact(prefix)
        rgba = extract_clean_defringed_cutout(src)
        out_p = os.path.join(LAYERS_DIR, out_name)
        rgba.save(out_p, format="PNG", optimize=True)
        cutouts[out_name] = rgba
        print(f"[layer-cutout] {out_name} ({rgba.width}x{rgba.height} RGBA) <- {os.path.basename(src)}")

    # 2. Stage the 4 text-free hand-painted background plates
    bg_specs = [
        ("bg-royal-valley-wide.png", "nb3_v3_bg_royal_valley_wide"),
        ("bg-citadel-vertical.png", "nb3_v3_bg_citadel_vertical"),
        ("bg-winter-siege-plate.png", "nb3_v3_bg_winter_siege_plate"),
        ("bg-icon-obsidian-shield.png", "nb3_v3_bg_icon_obsidian_shield"),
    ]
    bgs = {}
    for out_name, prefix in bg_specs:
        src = find_latest_artifact(prefix)
        rgb = Image.open(src).convert("RGB")
        out_p = os.path.join(LAYERS_DIR, out_name)
        rgb.save(out_p, format="PNG", optimize=True)
        bgs[out_name] = rgb
        print(f"[layer-bg]     {out_name} ({rgb.width}x{rgb.height} RGB) <- {os.path.basename(src)}")

    # 3. Assemble multi-layer App Icons across Apple, Google Play & Steam
    build_layered_app_icons(bgs["bg-icon-obsidian-shield.png"], cutouts["cutout-icon-cannon-crown.png"])
    print("✓ Multi-layer App Icons (Apple 1024 opaque RGB, Google Play 512 + 432 Adaptive FG/BG, Steam 256/184/64/32) built!")


if __name__ == "__main__":
    main()
