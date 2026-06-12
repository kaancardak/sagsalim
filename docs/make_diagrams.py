"""Sağ Salim — rapor ve sunum için profesyonel diyagramlar üretir."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch, Rectangle
from matplotlib.lines import Line2D
import os

INK = "#14242b"; MUTED = "#5d7079"; PRIMARY = "#15808d"; PRIMARY_D = "#0f6470"
SAFE = "#1f9d6b"; WARN = "#d99411"; DANGER = "#d6453f"; ANOM = "#7a6cd6"
LINE = "#dde5e8"; SURF = "#ffffff"; BG = "#f6f9fa"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
})
OUT = os.path.join(os.path.dirname(__file__), "assets")
os.makedirs(OUT, exist_ok=True)


def box(ax, x, y, w, h, text, fc=SURF, ec=PRIMARY, tc=INK, fs=11, bold=False, lw=1.6, rad=0.06):
    p = FancyBboxPatch((x, y), w, h, boxstyle=f"round,pad=0.02,rounding_size={rad}",
                       linewidth=lw, edgecolor=ec, facecolor=fc, mutation_aspect=1)
    ax.add_patch(p)
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center",
            fontsize=fs, color=tc, fontweight="bold" if bold else "normal", wrap=True)


def arrow(ax, x1, y1, x2, y2, color=MUTED, style="-|>", lw=1.6, ls="-", rad=0.0):
    a = FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=16,
                        linewidth=lw, color=color, linestyle=ls,
                        connectionstyle=f"arc3,rad={rad}")
    ax.add_patch(a)


# ============================================================= 1) MİMARİ
def architecture():
    fig, ax = plt.subplots(figsize=(10, 6.2), dpi=150)
    ax.set_xlim(0, 100); ax.set_ylim(0, 64); ax.axis("off")
    fig.patch.set_facecolor("white")

    # Telefon
    box(ax, 3, 40, 24, 16, "MOBİL İSTEMCİ\n(Telefon · Web)\n\nDeviceMotion +\nGeolocation API",
        fc="#eafafc", ec=PRIMARY, bold=False, fs=10)
    ax.text(15, 57.2, "İzlenen kişi", ha="center", fontsize=9, color=MUTED, style="italic")

    # Panel
    box(ax, 73, 40, 24, 16, "WEB PANELİ\n(Bilgisayar)\n\nCanlı grafik · harita\nalarm akışı",
        fc="#eafafc", ec=PRIMARY, bold=False, fs=10)
    ax.text(85, 57.2, "Bakıcı / Aile", ha="center", fontsize=9, color=MUTED, style="italic")

    # Sunucu kutusu (büyük)
    big = FancyBboxPatch((20, 6), 60, 26, boxstyle="round,pad=0.02,rounding_size=0.8",
                         linewidth=2, edgecolor=PRIMARY_D, facecolor=BG)
    ax.add_patch(big)
    ax.text(50, 29.2, "NODE.JS SUNUCU", ha="center", fontsize=12, color=PRIMARY_D, fontweight="bold")

    box(ax, 23, 18, 24, 8, "Express\nREST API", fc=SURF, ec=PRIMARY, fs=9.5)
    box(ax, 53, 18, 24, 8, "JWT Kimlik\n(admin / user)", fc=SURF, ec=PRIMARY, fs=9.5)
    box(ax, 23, 8, 16, 8, "Analiz Motoru\n(3 dedektör)", fc="#fff6e9", ec=WARN, fs=8.8, bold=True)
    box(ax, 41, 8, 18, 8, "Socket.io\n(gerçek zamanlı)", fc=SURF, ec=PRIMARY, fs=8.8)
    box(ax, 61, 8, 16, 8, "SQLite\n(veritabanı)", fc=SURF, ec=PRIMARY, fs=8.8)

    # Oklar
    arrow(ax, 27, 44, 47, 26, color=PRIMARY, lw=2)
    ax.text(33, 38, "HTTPS · POST\n/sensors/readings", ha="center", fontsize=8.5, color=PRIMARY)
    arrow(ax, 53, 26, 73, 44, color=SAFE, lw=2)
    ax.text(67, 38, "WebSocket\ncanlı veri+alarm", ha="center", fontsize=8.5, color=SAFE)

    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "architecture.png"), bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ============================================================= 2) VERİ MODELİ (ER)
def er():
    fig, ax = plt.subplots(figsize=(10, 6.4), dpi=150)
    ax.set_xlim(0, 100); ax.set_ylim(0, 66); ax.axis("off")
    fig.patch.set_facecolor("white")

    def table(x, y, title, fields, w=26):
        h = 4.2 + len(fields) * 3.1
        box(ax, x, y + h - 4.2, w, 4.2, title, fc=PRIMARY, ec=PRIMARY_D, tc="white", bold=True, fs=11, rad=0.04)
        body = Rectangle((x, y), w, h - 4.2, linewidth=1.4, edgecolor=PRIMARY, facecolor=SURF)
        ax.add_patch(body)
        for i, (name, typ) in enumerate(fields):
            yy = y + h - 4.2 - 3.1 * (i + 1) + 1.5
            ax.text(x + 1.2, yy, name, ha="left", va="center", fontsize=8.6, color=INK,
                    fontweight="bold" if ("PK" in typ or "FK" in typ) else "normal")
            ax.text(x + w - 1.2, yy, typ, ha="right", va="center", fontsize=7.8, color=MUTED)
            ax.plot([x, x + w], [y + h - 4.2 - 3.1 * (i + 1)] * 2, color=LINE, lw=0.6)
        return (x, y, w, h)

    users = table(4, 38, "users", [("id", "PK"), ("name", "TEXT"), ("email", "UNIQUE"),
                                    ("password_hash", "TEXT"), ("role", "admin|user")])
    devices = table(38, 36, "devices", [("id", "PK"), ("user_id", "FK→users"), ("name", "TEXT"),
                                        ("platform", "TEXT"), ("device_token", "UNIQUE"), ("last_seen", "DATETIME")])
    readings = table(72, 40, "sensor_readings", [("id", "PK"), ("device_id", "FK→devices"),
                                                 ("ts", "INTEGER"), ("acc_x/y/z", "REAL"),
                                                 ("svm", "REAL"), ("lat/lng", "REAL")])
    alarms = table(38, 4, "alarms", [("id", "PK"), ("device_id", "FK→devices"), ("type", "FALL|INACT|ANOM"),
                                     ("severity", "low|med|high"), ("message", "TEXT"),
                                     ("value", "REAL"), ("ts", "INTEGER"), ("acknowledged", "0|1")])

    arrow(ax, 30, 46, 38, 46, color=MUTED, style="-|>", lw=1.5)
    ax.text(34, 47.4, "1 — N", ha="center", fontsize=8.5, color=MUTED)
    arrow(ax, 64, 47, 72, 47, color=MUTED, style="-|>", lw=1.5)
    ax.text(68, 48.4, "1 — N", ha="center", fontsize=8.5, color=MUTED)
    arrow(ax, 51, 36, 51, 33.2, color=MUTED, style="-|>", lw=1.5)
    ax.text(53.0, 34.4, "1 — N", ha="left", fontsize=8.5, color=MUTED)

    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "er.png"), bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ============================================================= 3) DÜŞME DURUM MAKİNESİ
def state_machine():
    fig, ax = plt.subplots(figsize=(10, 4.4), dpi=150)
    ax.set_xlim(0, 100); ax.set_ylim(0, 20.5); ax.axis("off")
    fig.patch.set_facecolor("white")

    box(ax, 2, 11, 17, 8, "NORMAL\nizleme", fc=SURF, ec=SAFE, tc=INK, bold=True, fs=10)
    box(ax, 27, 11, 17, 8, "SERBEST\nDÜŞÜŞ\nSVM < 0.45g", fc="#fff6e9", ec=WARN, fs=9)
    box(ax, 52, 11, 17, 8, "ÇARPMA\nSVM > 2.2g\n(<1.2 sn içinde)", fc="#fde9e8", ec=DANGER, fs=9)
    box(ax, 78, 11, 19, 8, "ÇARPMA SONRASI\nHAREKETSİZLİK\n→ DÜŞME ALARMI", fc=DANGER, ec="#a32a25", tc="white", bold=True, fs=8.6)

    arrow(ax, 19, 15, 27, 15, color=MUTED, lw=1.8)
    arrow(ax, 44, 15, 52, 15, color=MUTED, lw=1.8)
    arrow(ax, 69, 15, 78, 15, color=MUTED, lw=1.8)
    arrow(ax, 35.5, 11, 10.5, 11, color=MUTED, lw=1.2, ls=":", rad=-0.4)
    ax.text(23, 5.2, "süre aşımı → sıfırla", ha="center", fontsize=8, color=MUTED, style="italic")
    arrow(ax, 87.5, 11, 10.5, 9.5, color=SAFE, lw=1.2, ls=":", rad=-0.25)
    ax.text(50, 1.6, "alarm sonrası normale dön", ha="center", fontsize=8, color=SAFE, style="italic")

    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "state_machine.png"), bbox_inches="tight", facecolor="white")
    plt.close(fig)


# ============================================================= 4) SVM ÖRNEK SİNYAL
def svm_signal():
    import numpy as np
    fig, ax = plt.subplots(figsize=(10, 3.6), dpi=150)
    np.random.seed(7)
    t = np.arange(0, 12, 0.05)
    svm = 9.81 + np.random.randn(len(t)) * 0.6
    fi = (t > 5.0) & (t < 5.25); svm[fi] = 2.0 + np.random.randn(fi.sum()) * 0.3   # serbest düşüş
    im = (t >= 5.25) & (t < 5.45); svm[im] = 28 + np.random.randn(im.sum()) * 2     # çarpma
    st = (t >= 5.6) & (t < 9.5); svm[st] = 9.81 + np.random.randn(st.sum()) * 0.15  # hareketsizlik
    ax.plot(t, svm, color=PRIMARY, lw=1.6)
    ax.axhline(0.45 * 9.81, color=WARN, lw=1, ls="--")
    ax.axhline(2.2 * 9.81, color=DANGER, lw=1, ls="--")
    ax.text(0.1, 0.45 * 9.81 + 0.8, "serbest düşüş eşiği (0.45g)", fontsize=8, color=WARN)
    ax.text(0.1, 2.2 * 9.81 + 0.8, "çarpma eşiği (2.2g)", fontsize=8, color=DANGER)
    ax.annotate("DÜŞME", xy=(5.35, 28), xytext=(7, 25),
                arrowprops=dict(arrowstyle="->", color=DANGER), fontsize=10, color=DANGER, fontweight="bold")
    ax.annotate("hareketsizlik", xy=(7.5, 9.81), xytext=(8.4, 16),
                arrowprops=dict(arrowstyle="->", color=MUTED), fontsize=9, color=MUTED)
    ax.set_xlabel("zaman (sn)", fontsize=9, color=MUTED)
    ax.set_ylabel("SVM (m/s²)", fontsize=9, color=MUTED)
    ax.set_ylim(0, 33)
    ax.spines[["top", "right"]].set_visible(False)
    ax.tick_params(colors=MUTED, labelsize=8)
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "svm_signal.png"), bbox_inches="tight", facecolor="white")
    plt.close(fig)


architecture(); er(); state_machine(); svm_signal()
print("Diyagramlar üretildi:", os.listdir(OUT))
