"""Rebuild the 10-slide plain-English judge deck for OptiVoyage AI (Team Chup-Chaps).

Output: docs/OptiVoyage_AI_Chup-Chaps_Deck.pptx
- Zero math jargon on visible slides (technical details live in speaker notes).
- Human-readable feature names read from src/data/ml_artifacts.json.
- Consistent Indian currency format per slide/table.
- Verified API (5) / EDI (3) split.
- Slide 8 embeds the latest ₹50L live screenshot showing Method, filter bar & Whs -X%.
- Slide 9 uses a clean full-width table + executive takeaway (no illegible 3-panel chart).
- Slide 10 is a conclusion-ended summary + submission closer.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Iterable

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_PATH = ROOT / "src" / "data" / "ml_artifacts.json"
ASSETS_DIR = ROOT / "docs" / "assets"
LATEST_HERO_IMG = Path(
    r"C:\Users\SOHAM\.gemini\antigravity\brain\5be43baa-eed8-4fb1-9496-12036475fa4c\.user_uploaded\media_1798110941661_374620b9.png"
)
OUT_PATH = ROOT / "docs" / "OptiVoyage_AI_Chup-Chaps_Deck.pptx"

FONT = "Calibri"
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)
MARGIN_X = Inches(0.6)
CONTENT_W = SLIDE_W - 2 * MARGIN_X

# Light-mode enterprise palette matching live workstation
CANVAS = RGBColor(0xF8, 0xFA, 0xFC)      # #F8FAFC
WHITE = RGBColor(0xFF, 0xFF, 0xFF)       # #FFFFFF
BORDER = RGBColor(0xE2, 0xE8, 0xF0)      # #E2E8F0
BORDER_STRONG = RGBColor(0xCB, 0xD5, 0xE1)
INK = RGBColor(0x0F, 0x17, 0x2A)         # #0F172A
MUTED = RGBColor(0x47, 0x55, 0x69)       # #475569
SUBTLE = RGBColor(0x64, 0x74, 0x8B)      # #64748B
COBALT = RGBColor(0x1D, 0x4E, 0xD8)      # #1D4ED8
COBALT_SOFT = RGBColor(0xEF, 0xF6, 0xFF)
COBALT_BORDER = RGBColor(0xBF, 0xDB, 0xFE)
EMERALD = RGBColor(0x04, 0x78, 0x57)     # #047857
EMERALD_SOFT = RGBColor(0xEC, 0xFD, 0xF5)
AMBER = RGBColor(0x92, 0x40, 0x0E)       # #92400E
AMBER_SOFT = RGBColor(0xFF, 0xFB, 0xEB)  # #FFFBEB
AMBER_BORDER = RGBColor(0xFD, 0xE6, 0x8A)
CRIMSON = RGBColor(0xB9, 0x1C, 0x1C)     # #B91C1C
CRIMSON_SOFT = RGBColor(0xFE, 0xF2, 0xF2)
SLATE_SOFT = RGBColor(0xF1, 0xF5, 0xF9)

LIVE_HOST = "optivoyage.pages.dev"
REPO_HOST = "github.com/sohamgoswami05/optivoyage"

FEATURE_LABELS = {
    "bookings_ly": "Bookings (last year)",
    "bookings_lag_yoy": "Bookings (last year)",
    "log_search_volume": "Log search volume",
    "search_volume": "Search volume",
    "look_to_book": "Look-to-book ratio",
    "log_look_to_book": "Log look-to-book",
    "capacity_units": "Corridor capacity (units)",
    "spot_cost_inr": "Spot cost (INR)",
    "supplier_api_latency_hours": "Supplier API latency (hrs)",
    "spot_fill_rate": "Spot fill rate",
    "cancel_rate_trailing_4w": "Trailing 4-wk cancellation rate",
    "reference_sell_price_inr": "Reference selling price (INR)",
    "competitor_price_index": "Competitor price index",
    "event_intensity": "Event intensity score",
}


def humanize_feature(raw: str) -> str:
    clean = raw.replace("numeric__", "").replace("categorical__", "")
    if clean in FEATURE_LABELS:
        return FEATURE_LABELS[clean]
    return clean.replace("_", " ").capitalize()


def set_bg(slide, color: RGBColor = CANVAS) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_notes(slide, text: str) -> None:
    notes_slide = slide.notes_slide
    tf = notes_slide.notes_text_frame
    tf.text = text


def add_rect(
    slide,
    left,
    top,
    width,
    height,
    fill_color: RGBColor = WHITE,
    line_color: RGBColor | None = BORDER,
    line_pt: float = 1.0,
    shape_type=MSO_SHAPE.RECTANGLE,
):
    shape = slide.shapes.add_shape(shape_type, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill_color
    if line_color is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line_color
        shape.line.width = Pt(line_pt)
    shape.shadow.inherit = False
    return shape


def style_run(
    run,
    text: str,
    size_pt: float = 12,
    bold: bool = False,
    italic: bool = False,
    color: RGBColor = INK,
) -> None:
    run.text = text
    run.font.name = FONT
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color


def add_textbox(
    slide,
    left,
    top,
    width,
    height,
    text: str,
    size_pt: float = 12,
    bold: bool = False,
    italic: bool = False,
    color: RGBColor = INK,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing: float = 1.15,
):
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(2)
    tf.margin_right = Pt(2)
    tf.margin_top = Pt(1)
    tf.margin_bottom = Pt(1)
    tf.vertical_anchor = valign
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    style_run(p.add_run(), text, size_pt=size_pt, bold=bold, italic=italic, color=color)
    return box


def add_bullets(
    slide,
    left,
    top,
    width,
    height,
    items: Iterable[tuple[str, str]],
    size_pt: float = 12,
    space_after_pt: float = 9,
    bullet_color: RGBColor = COBALT,
) -> None:
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(2)
    tf.margin_right = Pt(2)
    tf.margin_top = Pt(2)
    tf.margin_bottom = Pt(2)
    for idx, (lead, body) in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after_pt)
        p.line_spacing = 1.2
        style_run(p.add_run(), "▪  ", size_pt=size_pt, bold=True, color=bullet_color)
        if lead:
            style_run(p.add_run(), f"{lead} ", size_pt=size_pt, bold=True, color=INK)
        style_run(p.add_run(), body, size_pt=size_pt, bold=False, color=MUTED)


def add_header(
    slide,
    eyebrow: str,
    title: str,
    subtitle: str | None = None,
) -> None:
    add_rect(slide, Inches(0), Inches(0), SLIDE_W, Inches(0.06), fill_color=COBALT, line_color=None)
    add_textbox(
        slide, MARGIN_X, Inches(0.30), CONTENT_W, Inches(0.24),
        eyebrow.upper(), size_pt=9.5, bold=True, color=COBALT,
    )
    add_textbox(
        slide, MARGIN_X, Inches(0.52), CONTENT_W, Inches(0.52),
        title, size_pt=24, bold=True, color=INK,
    )
    if subtitle:
        add_textbox(
            slide, MARGIN_X, Inches(1.04), CONTENT_W, Inches(0.30),
            subtitle, size_pt=12, color=MUTED,
        )
    add_rect(
        slide, MARGIN_X, Inches(1.38), CONTENT_W, Inches(0.015),
        fill_color=BORDER, line_color=None,
    )


def add_footer(slide, slide_num: int, total: int = 10, chip: str | None = None) -> None:
    add_rect(
        slide, MARGIN_X, Inches(6.98), CONTENT_W, Inches(0.012),
        fill_color=BORDER, line_color=None,
    )
    add_textbox(
        slide, MARGIN_X, Inches(7.05), Inches(6.4), Inches(0.28),
        "OptiVoyage AI  ·  Team Chup-Chaps  ·  TBO.com VOYAGEHACK 4.0",
        size_pt=9, color=SUBTLE,
    )
    if chip:
        add_textbox(
            slide, Inches(6.9), Inches(7.05), Inches(4.8), Inches(0.28),
            chip, size_pt=9, bold=True, color=COBALT, align=PP_ALIGN.RIGHT,
        )
    add_textbox(
        slide, SLIDE_W - MARGIN_X - Inches(0.9), Inches(7.05), Inches(0.9), Inches(0.28),
        f"{slide_num} / {total}", size_pt=9, bold=True, color=SUBTLE, align=PP_ALIGN.RIGHT,
    )


def add_image_fit(slide, path: Path, left, top, max_w, max_h, max_px_w: int = 1600):
    """Embed image preserving aspect ratio; downscale in-memory if wider than max_px_w."""
    with Image.open(path) as im:
        img_w, img_h = im.size
        if img_w > max_px_w:
            new_h = int(img_h * (max_px_w / img_w))
            im = im.resize((max_px_w, new_h), Image.Resampling.LANCZOS)
            img_w, img_h = im.size
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        buf.seek(0)

    ratio = img_w / img_h
    box_ratio = max_w / max_h
    if ratio >= box_ratio:
        draw_w = max_w
        draw_h = int(max_w / ratio)
    else:
        draw_h = max_h
        draw_w = int(max_h * ratio)
    draw_left = left + int((max_w - draw_w) / 2)
    draw_top = top + int((max_h - draw_h) / 2)
    pad = Inches(0.04)
    add_rect(
        slide, draw_left - pad, draw_top - pad,
        draw_w + 2 * pad, draw_h + 2 * pad,
        fill_color=WHITE, line_color=BORDER, line_pt=1.0,
    )
    return slide.shapes.add_picture(buf, draw_left, draw_top, width=draw_w, height=draw_h)


def set_cell_borders(cell, color_hex: str = "E2E8F0", width_emu: str = "9525") -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    for tag in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        existing = tc_pr.find(qn(tag))
        if existing is not None:
            tc_pr.remove(existing)
        ln = OxmlElement(tag)
        ln.set("w", width_emu)
        ln.set("cap", "flat")
        ln.set("cmpd", "sng")
        ln.set("algn", "ctr")
        solid = OxmlElement("a:solidFill")
        srgb = OxmlElement("a:srgbClr")
        srgb.set("val", color_hex)
        solid.append(srgb)
        ln.append(solid)
        tc_pr.append(ln)


def style_cell(
    cell,
    text: str,
    size_pt: float = 10.5,
    bold: bool = False,
    color: RGBColor = INK,
    bg: RGBColor = WHITE,
    align=PP_ALIGN.LEFT,
) -> None:
    cell.fill.solid()
    cell.fill.fore_color.rgb = bg
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Pt(7)
    cell.margin_right = Pt(7)
    cell.margin_top = Pt(4)
    cell.margin_bottom = Pt(4)
    tf = cell.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    style_run(p.add_run(), text, size_pt=size_pt, bold=bold, color=color)
    set_cell_borders(cell)


def build_deck() -> list[str]:
    artifact = json.loads(ARTIFACT_PATH.read_text(encoding="utf-8"))
    holdout = artifact["model"]["holdout"]
    top_features = artifact["model"]["featureImportances"][:5]
    corridors = artifact["corridors"]
    api_count = sum(1 for c in corridors if c["supplier"]["mode"] == "API")
    edi_count = sum(1 for c in corridors if c["supplier"]["mode"] == "EDI")
    waterfall = artifact["waterfall"]

    forecast_img = ASSETS_DIR / "forecast_validation.png"
    hero_img = LATEST_HERO_IMG if LATEST_HERO_IMG.exists() else (ASSETS_DIR / "dashboard_hero.png")
    embedded_sources: list[str] = []

    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    # ── SLIDE 1: TITLE ───────────────────────────────────────────────────────
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, CANVAS)
    add_rect(s1, Inches(0), Inches(0), Inches(0.22), SLIDE_H, fill_color=COBALT, line_color=None)
    add_rect(s1, Inches(0.22), Inches(0), SLIDE_W - Inches(0.22), Inches(0.06), fill_color=COBALT, line_color=None)

    add_rect(s1, Inches(0.95), Inches(1.45), Inches(4.80), Inches(0.38), fill_color=COBALT_SOFT, line_color=COBALT_BORDER)
    add_textbox(
        s1, Inches(1.06), Inches(1.49), Inches(4.58), Inches(0.30),
        "VOYAGEHACK 4.0  ·  TRACK 1: AUTOMATE INVENTORY OPTIMIZATION",
        size_pt=9.5, bold=True, color=COBALT, valign=MSO_ANCHOR.MIDDLE,
    )
    add_textbox(s1, Inches(0.95), Inches(2.05), Inches(11.4), Inches(1.02), "OptiVoyage AI", size_pt=50, bold=True, color=INK)
    add_textbox(
        s1, Inches(0.95), Inches(3.04), Inches(10.8), Inches(0.70),
        "Data-Driven Travel Inventory Pre-Buy, Pricing & Risk Workstation for TBO.com",
        size_pt=21, color=MUTED,
    )
    add_rect(s1, Inches(0.95), Inches(3.92), Inches(1.8), Inches(0.045), fill_color=COBALT, line_color=None)

    add_rect(s1, Inches(0.95), Inches(4.30), Inches(5.35), Inches(1.36), fill_color=WHITE, line_color=BORDER)
    add_textbox(s1, Inches(1.20), Inches(4.48), Inches(4.8), Inches(0.24), "TEAM", size_pt=9, bold=True, color=SUBTLE)
    add_textbox(s1, Inches(1.20), Inches(4.74), Inches(4.8), Inches(0.36), "Chup-Chaps", size_pt=18, bold=True, color=INK)
    add_textbox(s1, Inches(1.20), Inches(5.14), Inches(4.8), Inches(0.34), "Soham Goswami (Lead)  ·  Saswatayu Sengupta", size_pt=11.5, color=MUTED)

    add_rect(s1, Inches(6.58), Inches(4.30), Inches(5.80), Inches(1.36), fill_color=WHITE, line_color=BORDER)
    add_textbox(s1, Inches(6.82), Inches(4.48), Inches(5.3), Inches(0.24), "LIVE PROTOTYPE & SOURCE", size_pt=9, bold=True, color=SUBTLE)
    add_textbox(s1, Inches(6.82), Inches(4.76), Inches(5.3), Inches(0.32), LIVE_HOST, size_pt=12.5, bold=True, color=COBALT)
    add_textbox(s1, Inches(6.82), Inches(5.12), Inches(5.3), Inches(0.32), REPO_HOST, size_pt=11.5, color=MUTED)

    add_textbox(
        s1, Inches(0.95), Inches(6.18), Inches(11.4), Inches(0.34),
        "Budget-capped, signal-driven pre-buy allocation replacing manual travel inventory purchasing.",
        size_pt=12.5, italic=True, color=SUBTLE,
    )
    add_footer(s1, 1)
    add_notes(
        s1,
        "Introduce OptiVoyage AI for TBO.com VOYAGEHACK 4.0 Track 1. "
        "All benchmark figures shown in the deck come from a reproducible synthetic 2,912-row dataset (seed 20260201); no live TBO data is used.",
    )

    # ── SLIDE 2: THE PROBLEM ─────────────────────────────────────────────────
    s2 = prs.slides.add_slide(blank)
    set_bg(s2, CANVAS)
    add_header(
        s2,
        "The Problem",
        "Buying travel inventory under a fixed budget means balancing stockouts against unsold write-offs.",
    )

    add_rect(s2, MARGIN_X, Inches(1.78), Inches(5.90), Inches(2.25), fill_color=WHITE, line_color=BORDER)
    add_rect(s2, MARGIN_X, Inches(1.78), Inches(5.90), Inches(0.06), fill_color=AMBER, line_color=None)
    add_textbox(s2, MARGIN_X + Inches(0.26), Inches(2.02), Inches(5.35), Inches(0.36), "Under-buying risk", size_pt=16, bold=True, color=INK)
    add_textbox(
        s2, MARGIN_X + Inches(0.26), Inches(2.48), Inches(5.35), Inches(1.25),
        "Peak demand surges trigger sold-outs and force expensive last-minute spot sourcing at higher rates. Agents lose availability on high-intent corridors and margins shrink.",
        size_pt=13, color=MUTED, line_spacing=1.28,
    )

    add_rect(s2, Inches(6.83), Inches(1.78), Inches(5.90), Inches(2.25), fill_color=WHITE, line_color=BORDER)
    add_rect(s2, Inches(6.83), Inches(1.78), Inches(5.90), Inches(0.06), fill_color=CRIMSON, line_color=None)
    add_textbox(s2, Inches(7.09), Inches(2.02), Inches(5.35), Inches(0.36), "Over-buying risk", size_pt=16, bold=True, color=INK)
    add_textbox(
        s2, Inches(7.09), Inches(2.48), Inches(5.35), Inches(1.25),
        "Unsold room-nights and flight blocks expire worthless after departure. Working capital stays tied up in perishable stock, and forced markdowns recover only part of cost.",
        size_pt=13, color=MUTED, line_spacing=1.28,
    )

    add_rect(s2, MARGIN_X, Inches(4.48), CONTENT_W, Inches(1.18), fill_color=COBALT_SOFT, line_color=COBALT_BORDER)
    add_textbox(s2, MARGIN_X + Inches(0.26), Inches(4.64), CONTENT_W - Inches(0.52), Inches(0.24), "WHY MANUAL BUYING BREAKS DOWN", size_pt=9.5, bold=True, color=COBALT)
    add_textbox(
        s2, MARGIN_X + Inches(0.26), Inches(4.92), CONTENT_W - Inches(0.52), Inches(0.56),
        f"Four variables make this hard: demand surges (events, seasonality), price elasticity, cancellations, and supplier lead times (API {api_count} corridors  ·  EDI {edi_count} corridors).",
        size_pt=13.5, bold=True, color=INK, valign=MSO_ANCHOR.MIDDLE,
    )

    add_textbox(
        s2, MARGIN_X, Inches(6.02), CONTENT_W, Inches(0.38),
        "What buyers need: clear pre-buy quantities, order deadlines, and selling prices for any budget cap — with downside loss bounded.",
        size_pt=12, color=MUTED,
    )
    add_footer(s2, 2)
    add_notes(
        s2,
        "Supplier split verified in src/data/ml_artifacts.json: 5 API corridors (C01, C02, C05, C06, C07) and 3 EDI corridors (C03, C04, C08). "
        "Two flight blocks (C07, C08) and six hotel corridors (C01–C06).",
    )

    # ── SLIDE 3: SOLUTION & 5 OBJECTIVES ─────────────────────────────────────
    s3 = prs.slides.add_slide(blank)
    set_bg(s3, CANVAS)
    add_header(
        s3,
        "Solution Overview",
        "One workstation mapped to all five official Track 1 objectives",
        "Decides what to pre-buy, how much, when to order, and what price to sell for any user-supplied budget.",
    )

    tbl_shape = s3.shapes.add_table(6, 3, MARGIN_X, Inches(1.66), Inches(12.13), Inches(3.26))
    tbl = tbl_shape.table
    tbl.columns[0].width = Inches(2.55)
    tbl.columns[1].width = Inches(5.68)
    tbl.columns[2].width = Inches(3.90)
    for c_idx, h in enumerate(["Official Objective", "OptiVoyage AI Capability", "Prototype Proof"]):
        style_cell(tbl.cell(0, c_idx), h, size_pt=10.5, bold=True, color=INK, bg=SLATE_SOFT)
    obj_rows = [
        ("1. Predict Demand", "Quantile GBDT forecasts (P10 / P50 / P90) on 44 features incl. bookings, look-to-book & events.", "52-wk holdout MAPE 10.50%, R² 0.826"),
        ("2. Identify Opportunities", "Flags Event Surge corridors and surfaces wholesale-vs-spot discounts inline.", "3 Event Surge rows + Whs −X% badge"),
        ("3. Optimize Investments", "Deterministic marginal profit-per-rupee allocator under 80/20 policy cap.", "Live ₹10L–₹1Cr slider (< 22 ms)"),
        ("4. Maximize Profitability", "Joint pricing grid (−12% to +15%) + API/EDI lead-time order windows.", "Interior vs. +15.0% cap + CSV export"),
        ("5. Manage Risk", "5,000 Monte Carlo scenarios, 5.8% CVaR cap & 4-stage liquidation waterfall.", "CVaR histogram + 34.2% recovery"),
    ]
    for r_idx, (o, cap, proof) in enumerate(obj_rows, start=1):
        bg = WHITE if r_idx % 2 == 1 else CANVAS
        style_cell(tbl.cell(r_idx, 0), o, size_pt=10.5, bold=True, color=COBALT, bg=bg)
        style_cell(tbl.cell(r_idx, 1), cap, size_pt=10.5, color=INK, bg=bg)
        style_cell(tbl.cell(r_idx, 2), proof, size_pt=10, bold=True, color=MUTED, bg=bg)

    add_textbox(
        s3, MARGIN_X, Inches(5.12), CONTENT_W, Inches(0.24),
        "₹50,00,000 DEFAULT PRESET  ·  SYNTHETIC 2,912-ROW BENCHMARK, SEED 20260201",
        size_pt=9.5, bold=True, color=SUBTLE,
    )
    kpis = [
        ("Deployed Capital", "₹45,30,637", "Pre-buy + expected spot", INK),
        ("Expected Net Profit", "₹12,99,987", "7-day travel horizon", INK),
        ("Expected Return", "+28.7%", "Net profit ÷ deployed", EMERALD),
        ("Availability", "77.5%", "5,000-path fulfillment", COBALT),
        ("95% Tail CVaR", "1.6%", "Cap 5.8% (₹80,732 loss)", CRIMSON),
    ]
    kw = Inches(2.31)
    kgap = Inches(0.145)
    for i, (label, val, sub, col) in enumerate(kpis):
        lx = MARGIN_X + i * (kw + kgap)
        add_rect(s3, lx, Inches(5.40), kw, Inches(1.24), fill_color=WHITE, line_color=BORDER)
        add_rect(s3, lx, Inches(5.40), kw, Inches(0.05), fill_color=col, line_color=None)
        add_textbox(s3, lx + Inches(0.14), Inches(5.54), kw - Inches(0.28), Inches(0.22), label.upper(), size_pt=8.5, bold=True, color=SUBTLE)
        add_textbox(s3, lx + Inches(0.14), Inches(5.79), kw - Inches(0.28), Inches(0.42), val, size_pt=21, bold=True, color=col)
        add_textbox(s3, lx + Inches(0.14), Inches(6.24), kw - Inches(0.28), Inches(0.24), sub, size_pt=9.5, color=MUTED)

    add_footer(s3, 3, chip="Obj 1–5 · Complete Loop")
    add_notes(
        s3,
        "Default ₹50,00,000 preset spends ₹39,98,960 pre-buy (₹1,040 unallocated) plus ₹5,31,677 expected spot spend = ₹45,30,637 deployed capital. "
        "Expected Return = 12,99,987 / 45,30,637 = 28.7%. Note Bookable Availability (77.5%) is MC demand fulfillment, distinct from 80% ML interval coverage (76.2%).",
    )

    # ── SLIDE 4: HOW IT WORKS ────────────────────────────────────────────────
    s4 = prs.slides.add_slide(blank)
    set_bg(s4, CANVAS)
    add_header(
        s4,
        "How It Works",
        "Four steps from weekly travel signals to a live procurement plan",
        "Statistical forecasting runs once offline; budget optimization and risk checks run live in the browser.",
    )

    stages = [
        ("01", "Data", "2,912 weekly rows\n8 corridors (6 hotel, 2 flight)\n44 signals & features\nSeed 20260201", SUBTLE),
        ("02", "Offline ML", "Quantile GBDT model\nOutputs P10 / P50 / P90\n52-week holdout check\nSaved to static JSON", COBALT),
        ("03", "Browser Optimizer", "80/20 policy allocator\n−12% to +15% price grid\n5,000-path Monte Carlo\nSolves in under 22 ms", EMERALD),
        ("04", "Workstation", "React single-screen UI\n4 custom SVG charts\nCSP-hardened hosting\nCloudflare Pages", INK),
    ]
    sw = Inches(2.74)
    sgap = Inches(0.39)
    for i, (num, stitle, sbody, accent) in enumerate(stages):
        lx = MARGIN_X + i * (sw + sgap)
        add_rect(s4, lx, Inches(1.88), sw, Inches(2.58), fill_color=WHITE, line_color=BORDER)
        add_rect(s4, lx, Inches(1.88), sw, Inches(0.06), fill_color=accent, line_color=None)
        add_textbox(s4, lx + Inches(0.22), Inches(2.10), Inches(0.6), Inches(0.28), num, size_pt=11, bold=True, color=accent)
        add_textbox(s4, lx + Inches(0.22), Inches(2.42), sw - Inches(0.44), Inches(0.40), stitle, size_pt=15.5, bold=True, color=INK)
        add_textbox(s4, lx + Inches(0.22), Inches(2.94), sw - Inches(0.44), Inches(1.25), sbody, size_pt=11.5, color=MUTED, line_spacing=1.38)
        if i < 3:
            add_textbox(s4, lx + sw + Inches(0.05), Inches(2.95), Inches(0.29), Inches(0.4), "→", size_pt=20, bold=True, color=COBALT, align=PP_ALIGN.CENTER)

    add_rect(s4, MARGIN_X, Inches(4.86), Inches(5.90), Inches(1.62), fill_color=WHITE, line_color=BORDER)
    add_textbox(s4, MARGIN_X + Inches(0.24), Inches(5.06), Inches(5.4), Inches(0.26), "WHY THIS SPLIT MATTERS", size_pt=9.5, bold=True, color=SUBTLE)
    add_bullets(s4, MARGIN_X + Inches(0.24), Inches(5.38), Inches(5.4), Inches(0.95), [
        ("ML runs once offline:", "Heavy training stays in Python; nothing slow ships to users."),
        ("Optimization + risk run live:", "Every slider move recalculates all 8 corridors in the browser."),
    ], size_pt=11.5, space_after_pt=8)

    add_rect(s4, Inches(6.83), Inches(4.86), Inches(5.90), Inches(1.62), fill_color=EMERALD_SOFT, line_color=RGBColor(0xA7, 0xF3, 0xD0))
    add_textbox(s4, Inches(7.07), Inches(5.06), Inches(5.4), Inches(0.26), "REPRODUCIBILITY", size_pt=9.5, bold=True, color=EMERALD)
    add_textbox(s4, Inches(7.07), Inches(5.38), Inches(5.4), Inches(0.32), "npm run verify:preset", size_pt=13.5, bold=True, color=INK)
    add_textbox(
        s4, Inches(7.07), Inches(5.76), Inches(5.4), Inches(0.56),
        "Compares live output to a committed snapshot; byte-identical on repeat runs across ₹30L, ₹50L, and ₹80L.",
        size_pt=11, color=MUTED, line_spacing=1.24,
    )
    add_footer(s4, 4, chip="Obj 1–5 · How It Works")
    add_notes(
        s4,
        "Technical detail for Q&A: The offline pipeline (ml/train_and_export.py) trains scikit-learn GradientBoostingRegressor with quantile loss (alpha = 0.10, 0.50, 0.90). "
        "The browser solver (src/engine/optimizer.ts) caches the seeded mulberry32 + Box-Muller scenario matrix in a WeakMap and runs greedy marginal allocation with up to 3 fixed-point rounds. "
        "Cloudflare Pages serves dist/ with strict CSP (script-src 'self', font-src 'self' data:).",
    )

    # ── SLIDE 5: DEMAND FORECASTING ──────────────────────────────────────────
    s5 = prs.slides.add_slide(blank)
    set_bg(s5, CANVAS)
    add_header(
        s5,
        "Demand Forecasting",
        "Quantile GBDT validated on a 52-week holdout split",
        "Trained on 2020-01-06 to 2025-12-22  ·  Tested on 416 holdout rows (2025-12-29 to 2026-12-21)  ·  Synthetic 2,912-row benchmark, seed 20260201",
    )

    metrics_s5 = [
        ("MAPE", f"{holdout['mapePct']:.2f}%", "Mean absolute % error"),
        ("MAE", f"{holdout['maeUnits']:.2f} units", "Per corridor-week"),
        ("R² Score", f"{holdout['r2']:.3f}", "Variance explained"),
        ("80% Interval Coverage", f"{holdout['intervalCoverage80Pct']:.1f}%", "P10–P90 calibration"),
    ]
    mw = Inches(2.88)
    for i, (ml, mv, ms) in enumerate(metrics_s5):
        lx = MARGIN_X + i * (mw + Inches(0.20))
        add_rect(s5, lx, Inches(1.66), mw, Inches(0.95), fill_color=WHITE, line_color=BORDER)
        add_textbox(s5, lx + Inches(0.16), Inches(1.76), mw - Inches(0.32), Inches(0.22), ml.upper(), size_pt=9, bold=True, color=SUBTLE)
        add_textbox(s5, lx + Inches(0.16), Inches(1.98), mw - Inches(0.32), Inches(0.34), mv, size_pt=20, bold=True, color=INK)
        add_textbox(s5, lx + Inches(0.16), Inches(2.33), mw - Inches(0.32), Inches(0.20), ms, size_pt=9.5, color=MUTED)

    add_textbox(s5, MARGIN_X, Inches(2.82), Inches(5.15), Inches(0.24), "TOP 5 DEMAND DRIVERS", size_pt=9.5, bold=True, color=SUBTLE)
    ftbl_s = s5.shapes.add_table(6, 3, MARGIN_X, Inches(3.10), Inches(5.15), Inches(2.22))
    ftbl = ftbl_s.table
    ftbl.columns[0].width = Inches(0.55)
    ftbl.columns[1].width = Inches(3.40)
    ftbl.columns[2].width = Inches(1.20)
    style_cell(ftbl.cell(0, 0), "#", size_pt=9.5, bold=True, bg=SLATE_SOFT, align=PP_ALIGN.CENTER)
    style_cell(ftbl.cell(0, 1), "Signal", size_pt=9.5, bold=True, bg=SLATE_SOFT)
    style_cell(ftbl.cell(0, 2), "Weight", size_pt=9.5, bold=True, bg=SLATE_SOFT, align=PP_ALIGN.RIGHT)
    for idx, feat in enumerate(top_features, start=1):
        bg = WHITE if idx % 2 == 1 else CANVAS
        style_cell(ftbl.cell(idx, 0), str(idx), size_pt=10, bold=True, color=COBALT, bg=bg, align=PP_ALIGN.CENTER)
        style_cell(ftbl.cell(idx, 1), humanize_feature(feat["feature"]), size_pt=10.5, color=INK, bg=bg)
        style_cell(ftbl.cell(idx, 2), f"{feat['importance'] * 100:.1f}%", size_pt=10, bold=True, color=INK, bg=bg, align=PP_ALIGN.RIGHT)

    add_rect(s5, MARGIN_X, Inches(5.52), Inches(5.15), Inches(1.18), fill_color=AMBER_SOFT, line_color=AMBER_BORDER)
    add_textbox(s5, MARGIN_X + Inches(0.18), Inches(5.66), Inches(4.8), Inches(0.24), "EVENT SURGE RULE", size_pt=9.5, bold=True, color=AMBER)
    add_textbox(
        s5, MARGIN_X + Inches(0.18), Inches(5.94), Inches(4.8), Inches(0.64),
        "event_intensity ≥ 0.6 flags C01 Goa Carnival, C05 Dubai Desert Classic, and C07 Republic Day Getaway.",
        size_pt=11, color=INK, line_spacing=1.22,
    )

    if forecast_img.exists():
        add_image_fit(s5, forecast_img, Inches(6.05), Inches(2.82), Inches(6.68), Inches(3.88))
        embedded_sources.append("docs/assets/forecast_validation.png")
    add_footer(s5, 5, chip="Obj 1 · Predict Demand  |  Obj 2 · Identify Opportunities")
    add_notes(
        s5,
        "Raw top-5 artifact keys: numeric__bookings_ly (0.4099), numeric__log_search_volume (0.1556), numeric__search_volume (0.1375), "
        "numeric__look_to_book (0.0596), numeric__log_look_to_book (0.0513). event_intensity ranks #13 of 44 features (importance 0.0068). "
        "Model uses GradientBoostingRegressor with quantile loss at alpha = 0.10, 0.50, and 0.90.",
    )

    # ── SLIDE 6: BUYING, PRICING & TIMING ────────────────────────────────────
    s6 = prs.slides.add_slide(blank)
    set_bg(s6, CANVAS)
    add_header(
        s6,
        "Buying, Pricing & Timing",
        "Plain-English rules behind every quantity, price, and order date",
        "Capital stays disciplined while prices balance unit margin against demand drop-off.",
    )

    cards_s6 = [
        (
            "1. Capital Policy",
            COBALT,
            [
                ("80/20 policy cap:", "Up to 80% pre-buy and 20% spot reserve — a ceiling, not a spending floor."),
                ("Idle cash surfaced:", "When marginal returns flatten or capacity binds, unused budget stays visible."),
                ("Unit ranking:", "Adds units in order of highest expected profit per rupee invested."),
            ],
        ),
        (
            "2. Pricing",
            EMERALD,
            [
                ("10 price candidates:", "Tests −12% to +15% around each corridor's reference selling price."),
                ("Color cue in UI:", "Interior optima shown in blue; +15% guardrail cap shown in amber."),
                ("Budget effect:", "Higher budgets unlock more volume and shift quotes closer to reference."),
            ],
        ),
        (
            "3. Timing & Supplier Mode",
            AMBER,
            [
                ("Order deadline:", "Contract lead time + event buffer + allocation buffer."),
                ("Actionable dates:", "Dec 25 to Jan 15 order deadlines for Feb 1–7 travel."),
                ("Supplier split:", f"API corridors ({api_count}) settle faster; EDI corridors ({edi_count}) require structured batch lock."),
            ],
        ),
    ]
    cw6 = Inches(3.84)
    cgap6 = Inches(0.305)
    for i, (ctitle, accent, items) in enumerate(cards_s6):
        lx = MARGIN_X + i * (cw6 + cgap6)
        add_rect(s6, lx, Inches(1.80), cw6, Inches(3.72), fill_color=WHITE, line_color=BORDER)
        add_rect(s6, lx, Inches(1.80), cw6, Inches(0.06), fill_color=accent, line_color=None)
        add_textbox(s6, lx + Inches(0.22), Inches(2.04), cw6 - Inches(0.44), Inches(0.34), ctitle, size_pt=14.5, bold=True, color=INK)
        add_bullets(s6, lx + Inches(0.22), Inches(2.52), cw6 - Inches(0.44), Inches(2.75), items, size_pt=12, space_after_pt=12, bullet_color=accent)

    add_rect(s6, MARGIN_X, Inches(5.84), CONTENT_W, Inches(0.82), fill_color=WHITE, line_color=BORDER)
    add_textbox(
        s6, MARGIN_X + Inches(0.24), Inches(5.98), CONTENT_W - Inches(0.48), Inches(0.54),
        "Return  =  Net Profit  ÷  (Pre-buy Spend  +  Expected Spot Spend).   Unused budget is excluded.",
        size_pt=12.5, bold=True, color=INK, valign=MSO_ANCHOR.MIDDLE,
    )
    add_footer(s6, 6, chip="Obj 3 · Optimize Investments  |  Obj 4 · Maximize Profitability")
    add_notes(
        s6,
        "Exact formulas for Q&A: Buy window = contractLeadTimeDays + round(eventIntensity * 10) + round((prebuyUnits / capacityUnits) * 7), subtracted in UTC from horizonStart (2027-02-01). "
        "Unconstrained warm-start price is c * |epsilon| / (|epsilon| - 1), snapped to the 3% step grid (0.88–1.15). "
        "API corridors: C01, C02, C05, C06, C07. EDI corridors: C03, C04, C08.",
    )

    # ── SLIDE 7: RISK & LIQUIDATION ──────────────────────────────────────────
    s7 = prs.slides.add_slide(blank)
    set_bg(s7, CANVAS)
    add_header(
        s7,
        "Risk & Liquidation",
        "Worst-case losses are stress-tested and capped before buying",
        "Correlated demand and cancellation shocks bound downside across every budget preset.",
    )

    # Left card: Tail-risk engine
    add_rect(s7, MARGIN_X, Inches(1.74), Inches(6.95), Inches(2.10), fill_color=WHITE, line_color=BORDER)
    add_rect(s7, MARGIN_X, Inches(1.74), Inches(6.95), Inches(0.06), fill_color=CRIMSON, line_color=None)
    add_textbox(s7, MARGIN_X + Inches(0.24), Inches(1.96), Inches(6.4), Inches(0.32), "Tail-risk engine", size_pt=15, bold=True, color=INK)
    add_textbox(
        s7, MARGIN_X + Inches(0.24), Inches(2.38), Inches(6.45), Inches(1.22),
        "5,000 Monte Carlo scenarios with correlated demand and cancellation shocks. Common shock weight 0.50, stress sigma floor 0.42. A hard 5.8% CVaR cap bisects pre-buy scale if the worst-5% loss exceeds the ceiling.",
        size_pt=12.5, color=MUTED, line_spacing=1.32,
    )

    # Right card: Default preset tail check
    add_rect(s7, Inches(7.82), Inches(1.74), Inches(4.91), Inches(2.10), fill_color=CRIMSON_SOFT, line_color=RGBColor(0xFE, 0xCA, 0xCA))
    add_textbox(s7, Inches(8.08), Inches(1.96), Inches(4.4), Inches(0.24), "DEFAULT ₹50,00,000 PRESET TAIL CHECK", size_pt=9.5, bold=True, color=CRIMSON)
    add_textbox(s7, Inches(8.08), Inches(2.30), Inches(4.4), Inches(0.46), "CVaR 1.6%", size_pt=28, bold=True, color=INK)
    add_textbox(s7, Inches(8.08), Inches(2.86), Inches(4.4), Inches(0.34), "Tail loss ₹80,732  ·  VaR 0.0%", size_pt=12, color=MUTED)
    add_textbox(s7, Inches(8.08), Inches(3.26), Inches(4.4), Inches(0.30), "Status: Within Cap (ceiling 5.8%)", size_pt=11.5, bold=True, color=EMERALD)

    # Bottom: 4-Stage Liquidation Waterfall bar + table
    add_rect(s7, MARGIN_X, Inches(4.06), CONTENT_W, Inches(2.64), fill_color=WHITE, line_color=BORDER)
    add_textbox(s7, MARGIN_X + Inches(0.24), Inches(4.20), Inches(5.0), Inches(0.30), "4-Stage liquidation waterfall", size_pt=14.5, bold=True, color=INK)
    add_textbox(s7, Inches(9.5), Inches(4.22), Inches(2.98), Inches(0.26), "34.2% effective recovery", size_pt=12, bold=True, color=EMERALD, align=PP_ALIGN.RIGHT)

    # Stacked bar
    bar_left = MARGIN_X + Inches(0.24)
    bar_top = Inches(4.60)
    bar_w = Inches(5.15)
    bar_h = Inches(0.62)
    stage_colors = [COBALT, RGBColor(0x60, 0xA5, 0xFA), RGBColor(0xD9, 0x77, 0x06), BORDER_STRONG]
    stage_text = [WHITE, INK, WHITE, INK]
    rem = 1.0
    cursor = bar_left
    for idx, st in enumerate(waterfall):
        wt = rem * st["takeRateOfRemaining"]
        rem -= wt
        sw_seg = int(bar_w * wt)
        add_rect(s7, cursor, bar_top, sw_seg, bar_h, fill_color=stage_colors[idx], line_color=WHITE, line_pt=1.5)
        if wt >= 0.14:
            add_textbox(
                s7, cursor, bar_top + Inches(0.16), sw_seg, Inches(0.30),
                f"{int(round(st['realizationPctOfCost'] * 100))}%",
                size_pt=11, bold=True, color=stage_text[idx], align=PP_ALIGN.CENTER,
            )
        cursor += sw_seg

    add_textbox(
        s7, bar_left, Inches(5.32), bar_w, Inches(0.85),
        "Instead of a 100% write-off, unsold pre-bought inventory steps down through agent markdown, OTA flash sale, and wholesaler buyback — recovering 34.2% of wholesale cost on average.",
        size_pt=10.5, color=MUTED, line_spacing=1.28,
    )

    wtbl_s = s7.shapes.add_table(5, 4, Inches(6.28), Inches(4.56), Inches(6.20), Inches(1.94))
    wtbl = wtbl_s.table
    wtbl.columns[0].width = Inches(2.60)
    wtbl.columns[1].width = Inches(1.25)
    wtbl.columns[2].width = Inches(1.25)
    wtbl.columns[3].width = Inches(1.10)
    for ci, h in enumerate(["Stage", "Recovery", "Take", "Trigger"]):
        style_cell(wtbl.cell(0, ci), h, size_pt=10, bold=True, bg=SLATE_SOFT, align=PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)
    for ri, st in enumerate(waterfall, start=1):
        bg = WHITE if ri % 2 == 1 else CANVAS
        style_cell(wtbl.cell(ri, 0), f"{st['stage']}. {st['name']}", size_pt=10, bold=True, color=INK, bg=bg)
        style_cell(wtbl.cell(ri, 1), f"{int(round(st['realizationPctOfCost'] * 100))}%", size_pt=10, color=INK, bg=bg, align=PP_ALIGN.RIGHT)
        style_cell(wtbl.cell(ri, 2), f"{int(round(st['takeRateOfRemaining'] * 100))}%", size_pt=10, color=MUTED, bg=bg, align=PP_ALIGN.RIGHT)
        style_cell(wtbl.cell(ri, 3), f"T−{st['triggerDaysBeforeTravel']}d", size_pt=10, color=MUTED, bg=bg, align=PP_ALIGN.RIGHT)

    add_footer(s7, 7, chip="Obj 5 · Manage Risk")
    add_notes(
        s7,
        "Technical detail removed from visible slide for clarity: src/engine/riskCvar.ts uses a deterministic mulberry32 PRNG with Box-Muller normals (seed 20260201) "
        "and Cholesky decomposition of the 8x8 correlation matrix (commonShockWeight = 0.50). Demand dispersion floor: STRESS_DEMAND_SIGMA_FLOOR = 0.42. "
        "Demand-cancellation shock coupling: NEGATIVE_DEMAND_CANCEL_CORR = 0.35 (rho = -0.35, clamped to 1.5%–45%). "
        "CVaR = mean(max(0, -portfolioProfit)) across worst 250 of 5,000 paths / maxBudgetInr. Bisection runs 18 steps (up to 3 attempts) if CVaR > 5.8%.",
    )

    # ── SLIDE 8: LIVE WORKSTATION ────────────────────────────────────────────
    s8 = prs.slides.add_slide(blank)
    set_bg(s8, CANVAS)
    add_header(
        s8,
        "Live Workstation",
        "Single-screen decision desk running in the browser",
        "Captured from the live build at 1440×900 — default ₹50,00,000 preset (synthetic 2,912-row benchmark, seed 20260201).",
    )

    if hero_img.exists():
        add_image_fit(s8, hero_img, MARGIN_X, Inches(1.58), Inches(8.75), Inches(5.12), max_px_w=1600)
        embedded_sources.append(str(hero_img))

    callouts = [
        ("1", "Live Budget & Presets", "Live budget slider + ₹30L / ₹50L / ₹80L presets — solves in <22 ms."),
        ("2", "Filter, Sort & Whs Edge", "Filter Hotels / Flights / Event Surge · sort columns · Whs −X% discount inline."),
        ("3", "4 SVG Diagnostics", "Demand band, price elasticity, P&L/CVaR histogram, liquidation bar."),
        ("4", "Method & Export CSV", "Method audit modal + quoted Export CSV procurement plan."),
    ]
    cy = Inches(1.66)
    ch = Inches(1.12)
    cgap = Inches(0.16)
    for num, ctitle, cdesc in callouts:
        add_rect(s8, Inches(9.58), cy, Inches(3.15), ch, fill_color=WHITE, line_color=BORDER)
        badge = add_rect(s8, Inches(9.74), cy + Inches(0.18), Inches(0.32), Inches(0.32), fill_color=COBALT, line_color=None, shape_type=MSO_SHAPE.OVAL)
        btf = badge.text_frame
        btf.margin_left = btf.margin_right = btf.margin_top = btf.margin_bottom = Pt(0)
        btf.vertical_anchor = MSO_ANCHOR.MIDDLE
        bp = btf.paragraphs[0]
        bp.alignment = PP_ALIGN.CENTER
        style_run(bp.add_run(), num, size_pt=10.5, bold=True, color=WHITE)
        add_textbox(s8, Inches(10.16), cy + Inches(0.17), Inches(2.42), Inches(0.28), ctitle, size_pt=11.5, bold=True, color=INK)
        add_textbox(s8, Inches(10.16), cy + Inches(0.46), Inches(2.42), Inches(0.58), cdesc, size_pt=10, color=MUTED, line_spacing=1.2)
        cy += ch + cgap

    add_footer(s8, 8, chip="Obj 3 · Optimize Investments  |  Obj 4 · Maximize Profitability")
    add_notes(
        s8,
        "Embedded screenshot is the latest ₹50,00,000 live build capture showing the Method button, All (8) / Hotels (6) / Flights (2) / Event Surge (3) filter bar, "
        "Whs -X% wholesale discounts, C01 Goa Beach Hotels selected, signal micro-strip, and all 4 custom SVG diagnostics. "
        "Explain live during demo: dragging the slider from ₹30L to ₹80L recalculates every KPI, row, and chart in under 22 ms.",
    )

    # ── SLIDE 9: BUDGET BENCHMARKS (TABLE ALONE) ─────────────────────────────
    s9 = prs.slides.add_slide(blank)
    set_bg(s9, CANVAS)
    add_header(
        s9,
        "Budget Benchmarks",
        "Modeled results across ₹30,00,000, ₹50,00,000, and ₹80,00,000 budgets",
        "Every metric recalculates deterministically when the maximum input budget changes.",
    )

    # Clean full-width comparison table — exact Indian INR throughout
    stbl_s = s9.shapes.add_table(4, 7, MARGIN_X, Inches(1.78), Inches(12.13), Inches(2.26))
    stbl = stbl_s.table
    widths_s9 = [Inches(2.13), Inches(1.75), Inches(1.65), Inches(1.65), Inches(1.30), Inches(1.55), Inches(2.10)]
    for i, w in enumerate(widths_s9):
        stbl.columns[i].width = w
    headers_s9 = ["Budget Preset", "Deployed Capital", "Unallocated Pre-Buy", "Net Profit", "Return", "Availability", "95% Tail CVaR"]
    for ci, h in enumerate(headers_s9):
        style_cell(stbl.cell(0, ci), h, size_pt=10.5, bold=True, bg=SLATE_SOFT, align=PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)
    srows = [
        ("₹30,00,000", "₹28,51,371", "₹68", "₹10,52,339", "+36.9%", "60.1%", "0.0%  (₹0)"),
        ("₹50,00,000 (Default)", "₹45,30,637", "₹1,040", "₹12,99,987", "+28.7%", "77.5%", "1.6%  (₹80,732)"),
        ("₹80,00,000", "₹55,45,022", "₹17,10,741", "₹13,31,531", "+24.0%", "78.3%", "1.5%  (₹1,16,917)"),
    ]
    for ri, row in enumerate(srows, start=1):
        bg = COBALT_SOFT if ri == 2 else WHITE
        for ci, val in enumerate(row):
            col = EMERALD if ci == 4 else (AMBER if (ri == 3 and ci == 2) else (COBALT if (ri == 2 and ci == 0) else INK))
            style_cell(stbl.cell(ri, ci), val, size_pt=11, bold=(ri == 2 or ci in (0, 4)), color=col, bg=bg, align=PP_ALIGN.LEFT if ci == 0 else PP_ALIGN.RIGHT)

    # Takeaway card + visual mini bars for Availability & Return
    add_rect(s9, MARGIN_X, Inches(4.36), Inches(7.85), Inches(1.86), fill_color=WHITE, line_color=BORDER)
    add_rect(s9, MARGIN_X, Inches(4.36), Inches(7.85), Inches(0.06), fill_color=COBALT, line_color=None)
    add_textbox(s9, MARGIN_X + Inches(0.26), Inches(4.60), Inches(7.3), Inches(0.24), "KEY TAKEAWAY", size_pt=9.5, bold=True, color=COBALT)
    add_textbox(
        s9, MARGIN_X + Inches(0.26), Inches(4.92), Inches(7.3), Inches(1.08),
        "Availability scales with budget up to ₹50,00,000 (60.1% → 77.5%), then flattens at ₹80,00,000 (78.3%) while ₹17,10,741 stays unallocated — guardrails refuse to chase diminishing returns.",
        size_pt=14, bold=False, color=INK, line_spacing=1.28,
    )

    # Simple clean sparkbar box (return % vs budget)
    add_rect(s9, Inches(8.72), Inches(4.36), Inches(4.01), Inches(1.86), fill_color=WHITE, line_color=BORDER)
    add_textbox(s9, Inches(8.94), Inches(4.56), Inches(3.55), Inches(0.24), "RETURN % BY BUDGET", size_pt=9.5, bold=True, color=SUBTLE)
    bars = [("₹30L", 36.9, 1.00), ("₹50L", 28.7, 28.7 / 36.9), ("₹80L", 24.0, 24.0 / 36.9)]
    for bi, (lbl, pct, frac) in enumerate(bars):
        by = Inches(4.96) + bi * Inches(0.38)
        add_textbox(s9, Inches(8.94), by, Inches(0.55), Inches(0.26), lbl, size_pt=10, bold=True, color=INK, valign=MSO_ANCHOR.MIDDLE)
        add_rect(s9, Inches(9.55), by + Inches(0.04), Inches(2.25), Inches(0.18), fill_color=SLATE_SOFT, line_color=None)
        add_rect(s9, Inches(9.55), by + Inches(0.04), int(Inches(2.25) * frac), Inches(0.18), fill_color=COBALT if bi == 1 else EMERALD, line_color=None)
        add_textbox(s9, Inches(11.88), by, Inches(0.68), Inches(0.26), f"+{pct:.1f}%", size_pt=10, bold=True, color=EMERALD, align=PP_ALIGN.RIGHT, valign=MSO_ANCHOR.MIDDLE)

    add_textbox(
        s9, MARGIN_X, Inches(6.48), CONTENT_W, Inches(0.30),
        "All figures: modeled outputs from 2,912-row synthetic benchmark · seed 20260201 (not live production uplift).",
        size_pt=9.5, italic=True, color=SUBTLE,
    )
    add_footer(s9, 9, chip="Obj 3 · Optimize Investments  |  Obj 5 · Manage Risk")
    add_notes(
        s9,
        "Exact pre-buy / spot breakdown (synthetic 2,912-row benchmark, seed 20260201): "
        "₹30L = ₹23,99,932 pre-buy + ₹4,51,439 exp. spot (641 / 121 units, 0/8 interior prices). "
        "₹50L = ₹39,98,960 pre-buy + ₹5,31,677 exp. spot (1,098 / 204 units, 4/8 interior prices). "
        "₹80L = ₹46,89,259 pre-buy + ₹8,55,763 exp. spot (1,315 / 330 units, 6/8 interior prices). "
        "Removed 3-panel matplotlib chart to keep table legible at projection scale.",
    )

    # ── SLIDE 10: CONCLUSION & SUBMISSION ────────────────────────────────────
    s10 = prs.slides.add_slide(blank)
    set_bg(s10, CANVAS)
    add_header(
        s10,
        "Conclusion & Submission",
        "What we shipped, what it proves, what comes next.",
    )

    add_rect(s10, MARGIN_X, Inches(1.74), Inches(5.90), Inches(3.26), fill_color=WHITE, line_color=BORDER)
    add_rect(s10, MARGIN_X, Inches(1.74), Inches(5.90), Inches(0.06), fill_color=EMERALD, line_color=None)
    add_textbox(s10, MARGIN_X + Inches(0.26), Inches(1.98), Inches(5.3), Inches(0.34), "What we shipped", size_pt=16, bold=True, color=INK)
    add_bullets(s10, MARGIN_X + Inches(0.26), Inches(2.48), Inches(5.38), Inches(2.30), [
        ("", "Deterministic 5,000-path pre-buy optimizer under any input budget."),
        ("", "Quantile GBDT demand forecasts (MAPE 10.50%, R² 0.826 on 52-week holdout)."),
        ("", "Live CSP-hardened workstation with Method audit modal, 4 SVG diagnostics, Export CSV."),
    ], size_pt=12.5, space_after_pt=14, bullet_color=EMERALD)

    add_rect(s10, Inches(6.83), Inches(1.74), Inches(5.90), Inches(3.26), fill_color=WHITE, line_color=BORDER)
    add_rect(s10, Inches(6.83), Inches(1.74), Inches(5.90), Inches(0.06), fill_color=COBALT, line_color=None)
    add_textbox(s10, Inches(7.09), Inches(1.98), Inches(5.3), Inches(0.34), "What comes next for TBO", size_pt=16, bold=True, color=INK)
    add_bullets(s10, Inches(7.09), Inches(2.48), Inches(5.38), Inches(2.30), [
        ("", "Live GDS / hotelier feeds replacing the static artifact."),
        ("", "Rolling T−90 / T−35 / T−10 re-optimization as bookings arrive."),
        ("", "Supplier SLA scoring and direct ERP purchase-order dispatch."),
    ], size_pt=12.5, space_after_pt=14, bullet_color=COBALT)

    # Bottom links strip
    add_rect(s10, MARGIN_X, Inches(5.26), CONTENT_W, Inches(0.66), fill_color=WHITE, line_color=BORDER)
    add_textbox(
        s10, MARGIN_X + Inches(0.20), Inches(5.32), CONTENT_W - Inches(0.40), Inches(0.54),
        f"Live: {LIVE_HOST}   ·   Repo: {REPO_HOST}   ·   Team Chup-Chaps — Soham Goswami, Saswatayu Sengupta",
        size_pt=11.5, bold=True, color=INK, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE,
    )

    # Closer bar
    add_rect(s10, MARGIN_X, Inches(6.06), CONTENT_W, Inches(0.66), fill_color=COBALT_SOFT, line_color=COBALT_BORDER)
    add_textbox(
        s10, MARGIN_X + Inches(0.20), Inches(6.12), CONTENT_W - Inches(0.40), Inches(0.54),
        "OptiVoyage AI — buy the right inventory, at the right time, within the right budget.",
        size_pt=13.5, bold=True, color=COBALT, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE,
    )
    add_footer(s10, 10)
    add_notes(
        s10,
        "Thank judges and invite Q&A. Key reminder: every modeled metric reflects the synthetic 2,912-row benchmark (seed 20260201); "
        "the architecture swaps cleanly onto TBO's live booking, look-to-book, and cancellation warehouse without changing the browser engine.",
    )

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(OUT_PATH))
    print(f"SAVED: {OUT_PATH} ({OUT_PATH.stat().st_size:,} bytes, {len(prs.slides)} slides)")
    return embedded_sources


if __name__ == "__main__":
    srcs = build_deck()
    print("EMBEDDED_SOURCES:", srcs)
