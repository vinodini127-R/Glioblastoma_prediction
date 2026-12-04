"""PDF prediction report (ReportLab)."""
from datetime import timezone
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, KeepTogether)
from reportlab.graphics.shapes import Drawing, Circle, Rect, String

PRIMARY = colors.HexColor("#2876B8")
TEAL = colors.HexColor("#20A69B")
LAV = colors.HexColor("#8C7BD1")
TEXT = colors.HexColor("#233B53")
MUTED = colors.HexColor("#718096")
LIGHT = colors.HexColor("#E8F2FC")
WARN = colors.HexColor("#E5A33B")

ss = getSampleStyleSheet()
H1 = ParagraphStyle("H1", parent=ss["Title"], fontName="Helvetica-Bold", fontSize=20, textColor=TEXT, alignment=0, spaceAfter=2)
H2 = ParagraphStyle("H2", parent=ss["Heading2"], fontName="Helvetica-Bold", fontSize=13, textColor=PRIMARY, spaceBefore=10, spaceAfter=6)
BODY = ParagraphStyle("B", parent=ss["BodyText"], fontName="Helvetica", fontSize=9.5, leading=13.5, textColor=TEXT)
SMALL = ParagraphStyle("S", parent=BODY, fontSize=8, leading=11, textColor=MUTED)
BIG = ParagraphStyle("BIG", parent=BODY, fontName="Helvetica-Bold", fontSize=16, leading=20, textColor=TEXT)


def logo():
    d = Drawing(26, 26)
    d.add(Circle(13, 13, 12, fillColor=PRIMARY, strokeColor=None))
    d.add(Circle(13, 13, 6.5, fillColor=colors.white, strokeColor=None))
    d.add(Circle(13, 13, 3.2, fillColor=TEAL, strokeColor=None))
    return d


CELL = ParagraphStyle("C", parent=BODY, fontSize=9, leading=12)


def table(rows, widths, header=True):
    rows = [[Paragraph(str(c), CELL) if isinstance(c, str) and j > 0 and (i > 0 or not header) else c
             for j, c in enumerate(r)] for i, r in enumerate(rows)]
    t = Table(rows, colWidths=widths)
    st = [("FONT", (0, 0), (-1, -1), "Helvetica", 9), ("TEXTCOLOR", (0, 0), (-1, -1), TEXT),
          ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D5E3F1")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
          ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    if header:
        st += [("BACKGROUND", (0, 0), (-1, 0), LIGHT), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 9)]
    else:
        st += [("BACKGROUND", (0, 0), (0, -1), LIGHT), ("FONT", (0, 0), (0, -1), "Helvetica-Bold", 9)]
    t.setStyle(TableStyle(st))
    return t


def img(path: Path, w):
    if not path.exists():
        return Paragraph("(image not available)", SMALL)
    from PIL import Image as PI
    W, H = PI.open(path).size
    return Image(str(path), width=w, height=w * H / W)


def overlay(base: Path, top: Path, out: Path, alpha=0.45):
    from PIL import Image as PI
    a = PI.open(base).convert("RGBA")
    b = PI.open(top).convert("RGBA").resize(a.size)
    if b.getextrema()[3][0] == 255:          # opaque heatmap: blend
        PI.blend(a, b, alpha).save(out)
    else:
        a.alpha_composite(b)
        a.save(out)
    return out


def gauge(risk, lo, hi, thr):
    d = Drawing(170 * mm, 14 * mm)
    W = 170 * mm
    d.add(Rect(0, 6 * mm, W / 2, 3 * mm, fillColor=colors.HexColor("#E3F5F0"), strokeColor=None))
    d.add(Rect(W / 2, 6 * mm, W / 2, 3 * mm, fillColor=colors.HexColor("#FCE9E3"), strokeColor=None))
    f = lambda v: max(0, min(1, (v - lo) / (hi - lo + 1e-9))) * W
    d.add(Rect(f(thr) - 0.5, 4 * mm, 1, 7 * mm, fillColor=MUTED, strokeColor=None))
    d.add(Circle(f(risk), 7.5 * mm, 2.6 * mm, fillColor=PRIMARY, strokeColor=colors.white))
    d.add(String(0, 0, f"lower risk ({lo:+.2f})", fontSize=7, fillColor=MUTED))
    d.add(String(W - 70, 0, f"higher risk ({hi:+.2f})", fontSize=7, fillColor=MUTED))
    d.add(String(f(thr) - 20, 12 * mm, "cohort median", fontSize=7, fillColor=MUTED))
    return d


def build_report(pred, run: Path, out_pdf: Path, cv_text: str = "-", app_name="GliomaLens"):
    r = pred.results
    gc = r.get("gradcam", {})
    doc = SimpleDocTemplate(str(out_pdf), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=16 * mm, bottomMargin=16 * mm, title=f"{app_name} report {pred.patient_id}")
    W = A4[0] - 36 * mm
    el = []
    head = Table([[logo(), Paragraph(f"<b>{app_name}</b><br/><font size=8 color='#718096'>AI-based glioblastoma survival prediction · research prototype</font>", BODY)]],
                 colWidths=[12 * mm, W - 12 * mm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    el += [head, Spacer(1, 6), Paragraph("Survival Prediction Report", H1)]
    if pred.is_demo:
        el.append(Paragraph("<font color='#E5A33B'><b>COHORT EXAMPLE:</b> this patient was part of the training data, so the prediction is in-sample (optimistic).</font>", BODY))
    created = pred.created_at.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    el += [Paragraph("Patient and run", H2),
           table([["Patient ID", pred.patient_id], ["Age at diagnosis", f"{pred.age:.0f} years"], ["Sex", pred.sex.title()],
                  ["Prediction date", created], ["Model version", pred.model_version], ["Prediction ID", pred.id]],
                 [45 * mm, W - 45 * mm], header=False)]

    notes = r.get("notes", {})
    el += [Paragraph("Input summary", H2),
           table([["MRI sequences", ", ".join(notes.get("mri_inputs", [])) or "-"],
                  ["Tumour segmentation", notes.get("segmentation", "-")],
                  ["Tumour volumes (ml)", ", ".join(f"{k} {v}" for k, v in notes.get("volumes_ml", {}).items()) or "-"],
                  ["Histopathology", f"1 slide, {notes.get('n_patches', '-')} tissue patches (256 px at 0.5 µm/px)"]],
                 [45 * mm, W - 45 * mm], header=False)]

    cat = r["survival_category"].title()
    el += [Paragraph("Prediction results", H2),
           table([["Survival category", "Risk score", "Estimated survival time"],
                  [Paragraph(f"<b>{cat} survival</b><br/><font size=8 color='#718096'>P(survive &gt; {r['cutoff_months']:.0f} months) = {r['p_long']:.2f}</font>", BODY),
                   Paragraph(f"<b>{r['risk_score']:+.2f}</b><br/><font size=8 color='#718096'>{r['risk_group']} risk · percentile {r['risk_percentile']:.0f}</font>", BODY),
                   Paragraph(f"<b>{r['median_months']:.1f} months</b>{' or more' if r.get('median_capped') else ''}<br/><font size=8 color='#718096'>predicted median ({r['median_days']:.0f} days)</font>", BODY)]],
                 [W / 3] * 3),
           Spacer(1, 6), gauge(r["risk_score"], *r["risk_range"], r["risk_threshold"]),
           Paragraph("The risk score is the model's log relative hazard: higher values mean a higher predicted risk of death "
                     "(shorter survival) compared with the training cohort.", SMALL),
           Spacer(1, 4), Paragraph(r.get("explanation", ""), BODY)]
    if pred.observed:
        el.append(Paragraph(f"<b>Observed (actual) survival, not a prediction:</b> {pred.observed.get('time_days', 0):.0f} days "
                            f"({'death observed' if pred.observed.get('event') else 'censored / alive at last follow-up'}).", BODY))
    if r.get("warnings"):
        el.append(Paragraph("<font color='#E5A33B'><b>Warnings:</b></font> " + " ".join(r["warnings"]), BODY))

    top = r["contributions"][:8]
    el += [Paragraph("Main factors behind the prediction", H2),
           table([["Feature", "Modality", "Contribution"]] + [[c["feature"], c["modality"], f"{c['value']:+.3f}"] for c in top],
                 [80 * mm, 55 * mm, W - 135 * mm])]

    el += [Paragraph("Model information", H2),
           table([["Feature extractors", "PyRadiomics (MRI tumour sub-regions), Phikon ViT-B pathology foundation model (histology)"],
                  ["Fusion", "Early (feature-level) fusion of 38 inputs: 10 radiomics, 18 tumour location/volume, 8 tissue-cluster fractions, age, sex"],
                  ["Prediction algorithm", "Cox proportional hazards with ridge penalty (alpha = 10)"],
                  ["Training data", "56 TCGA-GBM patients with matched MRI and histopathology"],
                  ["Cross-validated C-index", cv_text]],
                 [45 * mm, W - 45 * mm], header=False)]

    zs = gc.get("slices", [])
    if zs:
        z = zs[len(zs) // 2]
        mods = [m for m in ("flair", "t1gd", "t1", "t2") if (run / f"mri_{m}_z{z:03d}.png").exists()]
        cells = [[img(run / f"mri_{m}_z{z:03d}.png", W / 4 - 4) for m in mods]]
        el.append(KeepTogether([Paragraph(f"MRI preview (axial slice {z})", H2),
                                table([[m.upper() for m in mods]] + cells, [W / len(mods)] * len(mods))]))
        base = run / f"mri_{mods[0]}_z{z:03d}.png"
        row, lab = [img(base, W / 3 - 6)], [mods[0].upper()]
        if gc.get("mri_available") and (run / f"cam_z{z:03d}.png").exists():
            row += [img(run / f"cam_z{z:03d}.png", W / 3 - 6), img(overlay(base, run / f"cam_z{z:03d}.png", run / f"rep_camov_{z:03d}.png"), W / 3 - 6)]
            lab += ["Grad-CAM heatmap", "Overlay"]
        else:
            row += [img(overlay(base, run / f"region_z{z:03d}.png", run / f"rep_reg_{z:03d}.png"), W / 3 - 6)]
            lab += ["Radiomics region map"]
        el.append(KeepTogether([Paragraph("MRI Grad-CAM", H2), table([lab, row], [W / len(row)] * len(row)),
                                Paragraph(gc.get("mri_message") or "Grad-CAM (gradient × activation) of the SegResNet deep-MRI risk model; only the tumour "
                                          f"region feeds the model, so influence lies inside it. Share of influence raising risk: {gc.get('raising_share', 0):.0%}.", SMALL)]))

    hp = [i for i in gc.get("top_raising", [])[:3] + gc.get("top_lowering", [])[:3] if (run / f"hcam_{i:03d}.png").exists()]
    if hp:
        sc = {p["index"]: p["score"] for p in gc.get("patches", [])}
        rows = [[f"patch {i} ({sc.get(i, 0):+.3f})" for i in hp],
                [img(run / f"patch_{i:03d}.jpg", W / len(hp) - 6) for i in hp],
                [img(overlay(run / f"patch_{i:03d}.jpg", run / f"hcam_{i:03d}.png", run / f"rep_hov_{i:03d}.png"), W / len(hp) - 6) for i in hp]]
        el.append(KeepTogether([Paragraph("Histopathology Grad-CAM (top risk-raising and risk-lowering patches)", H2),
                                table(rows, [W / len(hp)] * len(hp))]))
    if (run / "slide_overlay.jpg").exists():
        el.append(KeepTogether([Paragraph("Histopathology preview (tissue mask and sampled patches)", H2), img(run / "slide_overlay.jpg", W * 0.6)]))

    el += [Paragraph("About Grad-CAM", H2),
           Paragraph("Grad-CAM (Gradient-weighted Class Activation Mapping) highlights the image regions whose learned features "
                     "most influenced the model's risk output. Colours use the jet scale: red = higher relative activation, "
                     "yellow/green = intermediate, blue = lower. A heatmap shows where the network looked, not proof of a biological cause.", BODY),
           Paragraph("Research limitations", H2),
           Paragraph("Trained and evaluated on only 56 patients from one public dataset (TCGA-GBM) with cross-validation and no "
                     "external test set; the cross-validated C-index is modest (about 0.6). Predictions can be unreliable for scans "
                     "or slides that differ from the training data (scanner, protocol, staining). Molecular markers (IDH, MGMT) and "
                     "treatment are not included.", BODY),
           Paragraph("Disclaimer", H2),
           Paragraph("<b>For research use only.</b> This software is not a medical device, has not been clinically validated, and must "
                     "not be used for diagnosis, prognosis or treatment decisions.", BODY)]

    def footer(c, d):
        c.saveState()
        c.setFont("Helvetica", 7.5)
        c.setFillColor(MUTED)
        c.drawString(18 * mm, 9 * mm, f"{app_name} · {pred.patient_id} · research use only")
        c.drawRightString(A4[0] - 18 * mm, 9 * mm, f"Page {d.page}")
        c.setStrokeColor(colors.HexColor("#D5E3F1"))
        c.line(18 * mm, 12 * mm, A4[0] - 18 * mm, 12 * mm)
        c.restoreState()

    doc.build(el, onFirstPage=footer, onLaterPages=footer)
    return out_pdf
