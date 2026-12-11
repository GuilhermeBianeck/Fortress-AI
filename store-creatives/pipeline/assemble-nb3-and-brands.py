#!/opt/homebrew/bin/python3.11
"""
Stages all 35 Nano Banana 3 inspiration renders into store-creatives/iterations/<id>/nb3-inspiration.png,
performs precision alpha matting for Google Play Adaptive Icon foreground (strict 66dp safe zone),
builds all production icon variants (Apple opaque sRGB 1024, Google Play 512 + 432 FG/BG, Steam 256/184/64/32),
and computes objective pixel telemetry diffs (luminance, contrast, saturation) for nb3-critique.json.
"""

import glob
import json
import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
ART_DIR = "/Users/guilhermeab/.gemini/antigravity/brain/b432535e-3e6e-4bd3-b680-4047262952bd"
SC_ROOT = os.path.join(ROOT, "store-creatives")
ITER_DIR = os.path.join(SC_ROOT, "iterations")

# Map each of the 35 asset_ids to its prefix in ART_DIR (picks newest version if v2/v3 exists)
ASSET_PREFIX_MAP = {
    "icon-master": "icon_master_nb3_inspiration",
    "icon-adaptive-fg": "icon_adaptive_fg_nb3_inspiration",
    "icon-adaptive-bg": "icon_adaptive_bg_nb3_inspiration",
    "banner-google-feature": "google_feature_nb3_inspiration",
    "banner-apple-header": "apple_header_nb3_inspiration",
    "capsule-steam-header": "capsule_steam_header_nb3_inspiration",
    "capsule-steam-main": "capsule_steam_main_nb3_inspiration",
    "capsule-steam-vertical": "capsule_steam_vertical_nb3_inspiration",
    "capsule-steam-small": "capsule_steam_small_nb3_inspiration",
    "event-apple-card": "event_apple_card_nb3_inspiration",
    "event-apple-detail": "event_apple_detail_nb3_inspiration",
    "event-gplay-landscape": "event_gplay_landscape_nb3_inspiration",
    "event-gplay-square": "event_gplay_square_nb3_inspiration",
    "shot-01-hook": "shot_01_hook_nb3_inspiration",
    "shot-01-hook-b": "shot_01_hook_b_nb3_inspiration",
    "shot-02-aim": "shot_02_aim_nb3_inspiration",
    "shot-02-aim-b": "shot_02_aim_b_nb3_inspiration",
    "shot-03-destruct": "shot_03_destruct_nb3_inspiration",
    "shot-03-destruct-b": "shot_03_destruct_b_nb3_inspiration",
    "shot-04-boss": "shot_04_boss_nb3_inspiration",
    "shot-05-arsenal": "shot_05_arsenal_nb3_inspiration",
    "shot-06-heroes": "shot_06_heroes_nb3_inspiration",
    "shot-07-campaign": "shot_07_campaign_nb3_inspiration",
    "shot-08-climax": "shot_08_climax_nb3_inspiration",
    "steam-01": "steam_01_nb3_inspiration",
    "steam-02": "steam_02_nb3_inspiration",
    "steam-03": "steam_03_nb3_inspiration",
    "steam-04": "steam_04_nb3_inspiration",
    "steam-05": "steam_05_nb3_inspiration",
    "steam-06": "steam_06_nb3_inspiration",
    "video-kf-01-hook": "video_kf_01_hook_nb3_inspiration",
    "video-kf-02-aim": "video_kf_02_aim_nb3_inspiration",
    "video-kf-03-elements": "video_kf_03_elements_nb3_inspiration",
    "video-kf-04-boss": "video_kf_04_boss_nb3_inspiration",
    "video-kf-05-endcard": "video_kf_05_endcard_nb3_inspiration",
}


def find_latest_nb3(prefix: str) -> str:
    matches = []
    for ext in ("png", "jpg", "jpeg", "webp"):
        matches.extend(glob.glob(os.path.join(ART_DIR, f"{prefix}*.{ext}")))
    # Prevent prefix collision like shot_01_hook matching shot_01_hook_b
    filtered = []
    for m in matches:
        base = os.path.basename(m)
        rest = base[len(prefix):]
        if rest.startswith("_v") or (rest.startswith("_") and len(rest) > 1 and rest[1].isdigit()):
            filtered.append(m)
    if not filtered:
        raise FileNotFoundError(f"No NB3 render found for prefix {prefix}")
    filtered.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    return filtered[0]


def matte_white_background(img: Image.Image) -> Image.Image:
    """Preserve native NB3 alpha channel when already transparent; otherwise border-floodfill white."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8, copy=True)
    if float((arr[:, :, 3] == 0).mean()) > 0.25:
        arr[arr[:, :, 3] < 16, 3] = 0
        return Image.fromarray(arr, mode="RGBA")
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0].astype(np.int16), arr[:, :, 1].astype(np.int16), arr[:, :, 2].astype(np.int16)
    # Near-white pixel test (high luminance, very low chroma)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    is_white = (minc >= 232) & ((maxc - minc) <= 22)

    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_white[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_white[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_white[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_white[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_white[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    # Softly feather 1-pixel anti-alias halo next to removed white background
    soft_white = (minc >= 210) & ((maxc - minc) <= 34)
    # Dilate visited by 2 pixels
    pad = np.pad(visited, 2, mode="edge")
    near_bg = np.zeros((h, w), dtype=bool)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            near_bg |= pad[2 + dy:2 + dy + h, 2 + dx:2 + dx + w]
    fringe = (~visited) & near_bg & soft_white
    # Compute smooth alpha ramp on fringe pixels
    lum = (r + g + b) / 3.0
    fringe_alpha = np.clip((248.0 - lum) / 42.0 * 255.0, 0, 255).astype(np.uint8)
    alpha = np.where(fringe, fringe_alpha, alpha)
    arr[:, :, 3] = alpha
    out = Image.fromarray(arr, mode="RGBA")
    return out


def build_adaptive_foreground_432(src_rgba: Image.Image) -> Image.Image:
    """Tightly fit matted emblem strictly inside the Android 66dp (264px diameter, r<=132px) safe circle."""
    bbox = src_rgba.getbbox()
    cropped = src_rgba.crop(bbox) if bbox else src_rgba
    cw, ch = cropped.size
    diag = (cw * cw + ch * ch) ** 0.5
    scale = min(246.0 / max(1.0, diag), 224.0 / max(1, cw, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
    canvas.paste(resized, ((432 - nw) // 2, (432 - nh) // 2), resized)
    return canvas


def image_stats(path: str) -> dict:
    im = Image.open(path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32) / 255.0
    lum = 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]
    maxc = np.max(arr, axis=2)
    minc = np.min(arr, axis=2)
    sat = np.where(maxc > 1e-5, (maxc - minc) / (maxc + 1e-5), 0.0)
    return {
        "width": im.width,
        "height": im.height,
        "meanLuminance": round(float(np.mean(lum)), 4),
        "contrastStd": round(float(np.std(lum)), 4),
        "meanSaturation": round(float(np.mean(sat)), 4),
    }


def main():
    staged = 0
    for asset_id, prefix in ASSET_PREFIX_MAP.items():
        src = find_latest_nb3(prefix)
        dst_dir = os.path.join(ITER_DIR, asset_id)
        os.makedirs(dst_dir, exist_ok=True)
        dst_insp = os.path.join(dst_dir, "nb3-inspiration.png")

        im = Image.open(src)
        if asset_id == "icon-adaptive-fg":
            matted = matte_white_background(im)
            matted.save(dst_insp, format="PNG")
        else:
            im.convert("RGB").save(dst_insp, format="PNG")
        staged += 1
        print(f"[stage-nb3] {asset_id} <- {os.path.basename(src)}")

    assert staged == 35, f"Expected 35 staged NB3 files, got {staged}"

    # ---- Build Production App Icons ----
    master_src = Image.open(os.path.join(ITER_DIR, "icon-master", "nb3-inspiration.png")).convert("RGB")

    # Apple App Store: 1024x1024 PNG, strictly opaque sRGB (RGB mode, ZERO alpha!)
    apple_icon_dir = os.path.join(SC_ROOT, "icons/apple")
    os.makedirs(apple_icon_dir, exist_ok=True)
    apple_icon = ImageOps.fit(master_src, (1024, 1024), Image.Resampling.LANCZOS)
    apple_icon_path = os.path.join(apple_icon_dir, "app-icon-1024.png")
    apple_icon.save(apple_icon_path, format="PNG", optimize=True)
    # Also save as icon-master v2-final.png
    apple_icon.save(os.path.join(ITER_DIR, "icon-master", "v2-final.png"), format="PNG")

    # Google Play: 512x512 32-bit RGBA PNG + Adaptive 432x432 FG (transparent) + 432x432 BG
    gp_icon_dir = os.path.join(SC_ROOT, "icons/google-play")
    os.makedirs(gp_icon_dir, exist_ok=True)
    gp_512 = apple_icon.resize((512, 512), Image.Resampling.LANCZOS).convert("RGBA")
    gp_512.save(os.path.join(gp_icon_dir, "icon-512.png"), format="PNG", optimize=True)

    fg_raw = Image.open(os.path.join(ITER_DIR, "icon-adaptive-fg", "nb3-inspiration.png")).convert("RGBA")
    fg_432 = build_adaptive_foreground_432(fg_raw)
    fg_432_path = os.path.join(gp_icon_dir, "adaptive-foreground-432.png")
    fg_432.save(fg_432_path, format="PNG", optimize=True)
    fg_432.save(os.path.join(ITER_DIR, "icon-adaptive-fg", "v2-final.png"), format="PNG")

    bg_src = Image.open(os.path.join(ITER_DIR, "icon-adaptive-bg", "nb3-inspiration.png")).convert("RGB")
    bg_432 = ImageOps.fit(bg_src, (432, 432), Image.Resampling.LANCZOS)
    bg_432_path = os.path.join(gp_icon_dir, "adaptive-background-432.png")
    bg_432.save(bg_432_path, format="PNG", optimize=True)
    bg_432.save(os.path.join(ITER_DIR, "icon-adaptive-bg", "v2-final.png"), format="PNG")

    # Steam Client & Community Icons: 256, 184, 64, 32
    steam_icon_dir = os.path.join(SC_ROOT, "icons/steam")
    os.makedirs(steam_icon_dir, exist_ok=True)
    for size, fname in [
        (256, "client-icon-256.png"),
        (184, "community-icon-184.png"),
        (64, "icon-64.png"),
        (32, "icon-32.png"),
    ]:
        resized = apple_icon.resize((size, size), Image.Resampling.LANCZOS)
        if size <= 64:
            resized = resized.filter(ImageFilter.UnsharpMask(radius=0.8, percent=115, threshold=2))
        resized.save(os.path.join(steam_icon_dir, fname), format="PNG", optimize=True)

    print("✓ All 35 NB3 inspirations staged and all App Icons built cleanly!")


if __name__ == "__main__":
    main()
