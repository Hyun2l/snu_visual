"""서울 vs 지방 4개 도시 막차 그래프 2장 (발표·문서용).

matplotlib 이 필요해서 tools/ 에 둡니다 (PR #63 plot_compare_cities.py 와 같은 자리·같은 색 규칙).
실행: 저장소 루트에서
  python3 pipeline/compare_cities.py      # 서울 지표 (PR #63)
  python3 pipeline/compare_regional.py    # 지방 지표
  python3 tools/plot_regional.py
  python3 pipeline/analyze_night_access.py   # 서울 사각지대·승차량·접근성
출력: docs/images/regional/retention_regional.png, midnight_regional.png, access_seoul.png, demand_no_nbus.png
"""
import json
import os

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEOUL = os.path.join(ROOT, 'data', 'out', 'compare', 'city_metrics.json')
REG = os.path.join(ROOT, 'data', 'out', 'regional', 'city_metrics_regional.json')
NIGHT = os.path.join(ROOT, 'data', 'out', 'night', 'seoul_night_access.json')
BAD = '#FF7A66'   # DESIGN.md 강조색 (놓침·끊김): 사각지대에만
OUT = os.path.join(ROOT, 'docs', 'images', 'regional')

# 색: makcha-web/DESIGN.md 무채색 토큰 + 원형 지도(compare.js)의 도시 대표색 (국내 = 파랑 계열)
INK, LINE, LINE2, FG4, FG3, FG2, FG = '#111214', '#323338', '#45464C', '#83827C', '#9A9993', '#C2C1BB', '#F3F1E7'
COLOR = {'seoul': '#4DA3FF', 'busan': '#8CC8FF', 'daegu': '#5C7CFA', 'gwangju': '#B4C6FF', 'daejeon': '#3A63C9'}
ORDER = ['seoul', 'busan', 'daejeon', 'daegu', 'gwangju']
T0, T1 = 22 * 60, 26 * 60   # 22:00 ~ 02:00 (지방은 01:00 전에 모두 끊김)

plt.rcParams.update({
    'font.family': ['Noto Sans CJK KR', 'DejaVu Sans'], 'font.size': 12,
    'figure.facecolor': INK, 'axes.facecolor': INK, 'savefig.facecolor': INK,
    'axes.edgecolor': LINE2, 'axes.labelcolor': FG3, 'text.color': FG2,
    'xtick.color': FG3, 'ytick.color': FG3, 'grid.color': LINE, 'grid.linewidth': 0.6,
    'axes.spines.top': False, 'axes.spines.right': False,
})


def load():
    s = json.load(open(SEOUL, encoding='utf-8'))['cities']['seoul']
    r = json.load(open(REG, encoding='utf-8'))['cities']
    return {'seoul': s, **r}


def retention(c):
    fig, ax = plt.subplots(figsize=(10, 5))
    for cid in reversed(ORDER):
        d = c[cid]['days']['weekday']
        xs = [p[0] for p in d['curve'] if T0 <= p[0] <= T1]
        ys = [p[1] * 100 for p in d['curve'] if T0 <= p[0] <= T1]
        ax.plot(xs, ys, color=COLOR[cid], lw=3.2 if cid == 'seoul' else 1.8, zorder=3 if cid == 'seoul' else 2)
        ht = d['half_time_min']
        ax.plot([ht], [50], 'o', ms=6, color=COLOR[cid], mec=INK, mew=1.2, zorder=4)
        if cid == 'seoul':   # 서울은 점 옆에, 지방은 겹치지 않게 왼쪽 아래에 한 줄씩
            ax.annotate('서울 %s' % d['half_time'], (ht, 50), xytext=(8, 8), textcoords='offset points',
                        color=COLOR[cid], fontsize=12, fontweight='bold')
        else:
            row = ORDER.index(cid)   # 1~4
            ax.text(T0 + 8, 44 - row * 8, '%s  절반 끊김 %s' % (c[cid]['ko'], d['half_time']), color=COLOR[cid],
                    fontsize=11, fontweight='bold')
    ax.axhline(50, color=FG4, lw=0.8, ls=(0, (3, 3)))
    ax.axvline(24 * 60, color=LINE2, lw=0.8)
    ticks = list(range(T0, T1 + 1, 30))
    ax.set_xticks(ticks)
    ax.set_xticklabels(['%02d:%02d' % (t // 60 % 24, t % 60) for t in ticks])
    ax.set_xlim(T0, T1)
    ax.set_ylim(0, 102)
    ax.set_ylabel('아직 막차가 남은 역 비율 (%)')
    ax.grid(axis='y')
    ax.set_title('평일 막차 유지율 — 서울 vs 지방 4개 도시', color=FG, fontsize=15, loc='left', pad=12)
    fig.text(0.01, 0.01, '단위 = 노선·방향·역 · 점 = 절반이 끊기는 시각 · KRIC·서울 열린데이터광장 예정 시간표', color=FG4, fontsize=9)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(os.path.join(OUT, 'retention_regional.png'), dpi=160)
    plt.close(fig)


def midnight(c):
    fig, ax = plt.subplots(figsize=(10, 4.2))
    vals = [c[k]['days']['weekday']['share_at']['00:00'] * 100 for k in ORDER]
    names = [c[k]['ko'] for k in ORDER]
    bars = ax.barh(names[::-1], vals[::-1], color=[COLOR[k] for k in ORDER][::-1], height=0.6)
    for b, v in zip(bars, vals[::-1]):
        ax.text(b.get_width() + 1.5, b.get_y() + b.get_height() / 2, '%d%%' % round(v), va='center', color=FG, fontsize=13, fontweight='bold')
    ax.set_xlim(0, 112)
    ax.set_xticks([0, 25, 50, 75, 100])
    ax.set_xticklabels(['0%', '25%', '50%', '75%', '100%'])
    ax.tick_params(axis='y', labelsize=13, colors=FG2)
    ax.grid(axis='x')
    ax.set_title('자정(00:00)에 아직 막차가 남은 역 비율 · 평일', color=FG, fontsize=15, loc='left', pad=12)
    fig.text(0.01, 0.01, '단위 = 노선·방향·역 · KRIC·서울 열린데이터광장 예정 시간표', color=FG4, fontsize=9)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(os.path.join(OUT, 'midnight_regional.png'), dpi=160)
    plt.close(fig)


def access(n):
    """가장 가까운 N버스 정류장까지 거리: 역 수 비율 vs 자정대 승객 비율."""
    a = n['access']
    fig, ax = plt.subplots(figsize=(10, 4.6))
    xs = range(len(a))
    w = 0.38
    st = [x['station_share'] * 100 for x in a]
    rd = [x['rider_share'] * 100 for x in a]
    col = [FG3 if i == 0 else BAD for i in xs]   # 300m 넘는 구간 = 사각지대 (빨강)
    b1 = ax.bar([i - w / 2 for i in xs], st, w, color=[FG4 if i == 0 else '#8A4A42' for i in xs], label='역 수 비율')
    b2 = ax.bar([i + w / 2 for i in xs], rd, w, color=col, label='자정대 승객 비율')
    for bars, vals, raw in ((b1, st, [x['stations'] for x in a]), (b2, rd, [x['midnight_riders'] for x in a])):
        for b, v, r in zip(bars, vals, raw):
            ax.text(b.get_x() + b.get_width() / 2, v + 1.5, '%d%%\n(%s)' % (round(v), format(r, ',')), ha='center', va='bottom', color=FG2, fontsize=10)
    ax.set_xticks(list(xs))
    ax.set_xticklabels([x['bin'] for x in a], fontsize=12)
    ax.set_ylim(0, 112)
    ax.set_ylabel('%')
    ax.grid(axis='y')
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(color=FG4, label='역 수 비율 (어두운 막대)'), Patch(color=FG3, label='자정대 승객 비율 (밝은 막대)'),
                       Patch(color=BAD, label='빨강 = 300m 넘음 (사각지대)')], frameon=False, loc='upper right', labelcolor=FG2)
    ax.set_title('역에서 가장 가까운 N버스 정류장까지 거리 · 서울 249역', color=FG, fontsize=15, loc='left', pad=12)
    fig.text(0.01, 0.01, '괄호 = 역 수 / 하루 평균 자정대(00시) 승객 · 직선거리 · 서울 열린데이터광장 2026년 11월 · 서울시 버스노선(OA-1095)', color=FG4, fontsize=9)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(os.path.join(OUT, 'access_seoul.png'), dpi=160)
    plt.close(fig)


def demand(n):
    """자정 넘어 타는 사람이 많은데 500m 안에 N버스가 없는 역 TOP 10."""
    t = n['top_demand_no_nbus_500m'][::-1]
    fig, ax = plt.subplots(figsize=(10, 5.2))
    bars = ax.barh([r['station'] for r in t], [r['on_0'] for r in t], color=BAD, height=0.6)
    for b, r in zip(bars, t):
        ax.text(b.get_width() + 1.5, b.get_y() + b.get_height() / 2, '%d명 · N버스 %sm · 막차 %s' % (round(r['on_0']), format(r['nearest_m'], ','), r['last']),
                va='center', color=FG2, fontsize=10.5)
    ax.set_xlim(0, max(r['on_0'] for r in t) * 1.9)
    ax.tick_params(axis='y', labelsize=12, colors=FG)
    ax.set_xlabel('자정대(00시) 하루 평균 승차 (명)')
    ax.grid(axis='x')
    ax.set_title('수요는 있는데 걸어서 500m 안에 N버스가 없는 역 TOP 10', color=FG, fontsize=15, loc='left', pad=12)
    fig.text(0.01, 0.01, 'N버스 = 가장 가까운 N버스 정류장까지 직선거리 · 평일 막차 · 서울 열린데이터광장 2026년 11월', color=FG4, fontsize=9)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(os.path.join(OUT, 'demand_no_nbus.png'), dpi=160)
    plt.close(fig)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    c = load()
    retention(c)
    midnight(c)
    n = json.load(open(NIGHT, encoding='utf-8'))
    access(n)
    demand(n)
    print('→', os.path.relpath(OUT, ROOT))
