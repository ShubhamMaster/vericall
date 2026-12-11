import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
fig, ax = plt.subplots(figsize=(4.92, 1.95), dpi=300)
ax.set_xlim(0, 100); ax.set_ylim(20.5, 60.5); ax.axis("off")
C = dict(a="#DCE9F5", b="#E3F1E1", c="#FFF1D0", d="#FBE0DD", e="#EDE4F5")
def box(x, y, w, h, title, sub, col):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.4,rounding_size=1.5", fc=col, ec="#234", lw=1.0))
    ax.text(x+w/2, y+h*0.64, title, ha="center", va="center", fontsize=9.6, fontweight="bold", color="#111")
    ax.text(x+w/2, y+h*0.27, sub, ha="center", va="center", fontsize=8.6, color="#222", linespacing=1.1)
def arrow(x1, y1, x2, y2):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=11, lw=1.3, color="#234"))
w, h = 28, 16
y1, y2 = 43, 22
xs = [2, 36, 70]
box(xs[0], y1, w, h, "1  Video call", "received, decoded\nvideo only", C["a"])
box(xs[1], y1, w, h, "2  Sampler", "4 frames per second", C["b"])
box(xs[2], y1, w, h, "3  Face crop", "YuNet face detector,\n224x224 crop", C["c"])
box(xs[2], y2, w, h, "4  Score", "MobileNetV3-L\nlogit per frame", C["d"])
box(xs[1], y2, w, h, "5  Alarm rule", "frame / 2-s mean /\nCUSUM", C["e"])
box(xs[0], y2, w, h, "6  Alert", "to the participant", "#FFD9C7")
arrow(xs[0]+w+0.8, y1+h/2, xs[1]-0.8, y1+h/2)
arrow(xs[1]+w+0.8, y1+h/2, xs[2]-0.8, y1+h/2)
arrow(xs[2]+w/2, y1-0.8, xs[2]+w/2, y2+h+0.8)
arrow(xs[2]-0.8, y2+h/2, xs[1]+w+0.8, y2+h/2)
arrow(xs[1]-0.8, y2+h/2, xs[0]+w+0.8, y2+h/2)
plt.subplots_adjust(0.01, 0.01, 0.99, 0.99)
fig.savefig("E:/Reaserch_Paper_work/VeriCall_Realtime_Deepfake_Detection/FINAL_PAPER/6_Project_Poster/assets/vericall_pipeline.png", facecolor="white")
