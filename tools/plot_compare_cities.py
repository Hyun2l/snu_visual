"""data/out/compare/city_metrics.json 으로 발표·문서용 그래프 3장을 만든다.

matplotlib 이 필요해서 pipeline/ (표준 라이브러리만) 이 아니라 tools/ 에 둔다. 데이터 계산은 pipeline/compare_cities.py.
실행: 저장소 루트에서  python3 pipeline/compare_cities.py && python3 tools/plot_compare_cities.py
출력: docs/images/compare/retention.png, concentration.png, weekend_shift.png
"""
import json
import os

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # tools/ 한 단계 위 = 저장소 루트
SRC = os.path.join(ROOT, 'data', 'out', 'compare', 'city_metrics.json')
OUT = os.path.join(ROOT, 'docs', 'images', 'compare')

# 디자인: makcha-web/DESIGN.md 를 따른다.
# - 색은 무채색 토큰만. 도시를 색으로 나누지 않고, 서울만 밝고 굵게(--fg), 해외 도시는 흐린 회색(--fg-3).
# - 빨강(--bad)은 "놓침·위급" 뜻이라 그래프에는 쓰지 않는다.
# - 글꼴은 Zalando Sans Expanded(영문·숫자) + Pretendard (makcha-web/fonts). 글자 크기는 DESIGN.md 단계(11·12·14·16) 안에서 고른다.
INK, BG1, LINE, LINE2, FG4, FG3, FG2, FG = '#111214', '#18191C', '#323338', '#45464C', '#83827C', '#9A9993', '#C2C1BB', '#F3F1E7'
COLOR = {cid: (FG if cid == 'seoul' else FG3) for cid in ('seoul', 'tokyo', 'singapore', 'london', 'paris', 'nyc')}
NAME = {'seoul': 'Seoul', 'tokyo': 'Tokyo (Toei)', 'singapore': 'Singapore', 'london': 'London', 'paris': 'Paris', 'nyc': 'New York'}
DAYS = [('weekday', 'Weekday'), ('saturday', 'Saturday'), ('sunday', 'Sunday / holiday')]
T0, T1 = 21 * 60, 29 * 60

FONT_DIR = os.path.join(ROOT, 'makcha-web', 'fonts')
# 화면과 같은 순서: 영문·숫자는 Zalando Sans Expanded, 없는 글자(한글)는 Pretendard 로 넘어간다.
# Zalando 는 Google Fonts 원본 가변 글꼴 그대로라 matplotlib 은 기본 굵기(400)로 그린다.
for _f in ('ZalandoSansExpanded[wght].ttf', 'Pretendard-Regular.otf', 'Pretendard-Medium.otf', 'Pretendard-SemiBold.otf'):
    font_manager.fontManager.addfont(os.path.join(FONT_DIR, _f))

plt.rcParams.update({
    'font.family': ['Zalando Sans Expanded', 'Pretendard'], 'font.size': 12, 'xtick.labelsize': 11, 'ytick.labelsize': 11,
    'figure.facecolor': INK, 'axes.facecolor': INK, 'savefig.facecolor': INK,
    'axes.edgecolor': LINE2, 'axes.labelcolor': FG3, 'text.color': FG2,
    'xtick.color': FG3, 'ytick.color': FG3, 'grid.color': LINE, 'grid.linewidth': 0.6,
    'axes.spines.top': False, 'axes.spines.right': False,
})


def clock(m):
    return '%02d:00' % (m // 60 % 24)


def xaxis(ax):
    ticks = list(range(T0, T1 + 1, 60))
    ax.set_xticks(ticks)
    ax.set_xticklabels([clock(t) for t in ticks])
    ax.set_xlim(T0, T1)


def retention(d):
    # 줄 = 해외 도시 하나, 칸 = 요일. 칸마다 서울(밝고 굵게)과 그 도시(회색) 두 선만 그려서 색 없이도 구분된다.
    others = [cid for cid in d['order'] if cid != 'seoul']
    fig, axes = plt.subplots(len(others), 3, figsize=(15, 11), sharex=True, sharey=True)
    for r, cid in enumerate(others):
        for k, (day, label) in enumerate(DAYS):
            ax = axes[r][k]
            for who, lw, z in ((cid, 1.8, 2), ('seoul', 2.8, 3)):
                c = d['cities'][who]['days'][day]
                ax.plot([p[0] for p in c['curve']], [p[1] * 100 for p in c['curve']], color=COLOR[who], lw=lw, zorder=z)
                ht = c['half_time_min']
                if ht is not None:
                    ax.plot([ht], [50], 'o', ms=5, color=COLOR[who], mec=INK, mew=1.2, zorder=4)
            ax.axhline(50, color=FG4, lw=0.8, ls=(0, (3, 3)))
            ax.grid(axis='y')
            ax.set_ylim(0, 102)
            ax.set_yticks([0, 50, 100])
            if r == 0:
                ax.set_title(label, color=FG, fontsize=14, loc='left', pad=8)
            if k == 0:
                ax.set_ylabel(NAME[cid], color=FG3, fontsize=12)
        xaxis(axes[r][0])
    for ax in axes[-1]:
        ax.set_xticks(list(range(T0, T1 + 1, 120)))
        ax.set_xticklabels([clock(t) for t in range(T0, T1 + 1, 120)])
    fig.suptitle('Share of subway platforms (station × line × direction) with a train still to come, %',
                 color=FG, fontsize=16, x=0.01, y=0.995, ha='left')
    fig.text(0.01, 0.955, 'bright line = Seoul, grey line = the city on the left', color=FG3, fontsize=12, ha='left')
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    fig.savefig(os.path.join(OUT, 'retention.png'), dpi=150)
    plt.close(fig)


def concentration(d):
    # 막차 시각 분포 (평일, 15분 구간, 각 도시 단위 수 대비 %). 24시간 운행 단위는 오른쪽 끝 막대로 따로 표시.
    order = d['order']
    fig, axes = plt.subplots(len(order), 1, figsize=(10, 9), sharex=True, sharey=True)  # 같은 세로 눈금
    for ax, cid in zip(axes, order):
        c = d['cities'][cid]['days']['weekday']
        curve = c['curve']
        n = c['units']
        # 유지율 곡선의 차이 = 그 5분 동안 끊긴 단위 비율 → 15분씩 묶음
        drops = [(curve[i][0], curve[i][1] - curve[i + 1][1]) for i in range(len(curve) - 1)]
        bins = {}
        for t, v in drops:
            b = (t // 15) * 15
            bins[b] = bins.get(b, 0) + v
        xs = sorted(bins)
        ax.bar([x + 7.5 for x in xs], [bins[x] * 100 for x in xs], width=13, color=COLOR[cid])
        ax.text(T1 - 5, 1.0, NAME[cid], color=COLOR[cid], fontsize=12, va='top', ha='right',
                transform=ax.get_xaxis_transform())
        if c['all_night_share'] > 0:
            note = '%d%% run all night' % round(c['all_night_share'] * 100)
        else:
            note = '%d%% within %s' % (round(c['peak_slot_share'] * 100), c['peak_slot'])
        ax.text(T1 - 5, 0.62, note, color=FG2 if cid == 'seoul' else FG3, ha='right', va='top', fontsize=11,
                transform=ax.get_xaxis_transform())
        ax.set_yticks([])
        ax.spines['left'].set_visible(False)
        del n
    xaxis(axes[-1])
    fig.suptitle('When weekday last trains leave (share of platforms per 15 min)', color=FG, fontsize=16, x=0.01,
                 ha='left')
    fig.tight_layout(rect=(0, 0, 1, 0.96))
    fig.savefig(os.path.join(OUT, 'concentration.png'), dpi=150)
    plt.close(fig)


def weekend_shift(d):
    # 막차 절반이 끊기는 시각: 평일 → 토요일 → 일요일
    order = d['order']
    fig, ax = plt.subplots(figsize=(10, 4.6))
    marks = {'weekday': ('o', 'Weekday'), 'saturday': ('s', 'Saturday'), 'sunday': ('D', 'Sunday / holiday')}
    dy = {'weekday': 0.22, 'saturday': 0, 'sunday': -0.22}  # 같은 시각이면 겹치지 않게 위아래로 조금씩
    for i, cid in enumerate(order):
        y = len(order) - 1 - i
        days = d['cities'][cid]['days']
        vals = {day: days[day]['half_time_min'] for day in marks}
        fin = [v for v in vals.values() if v is not None]
        if not fin:
            ax.text(22 * 60 + 35, y, 'never below 50%% (%d%% of platforms run all night)'
                    % round(days['weekday']['all_night_share'] * 100), color=FG3, va='center', fontsize=11)
        pts = [(vals[day], y + dy[day]) for day in marks if vals[day] is not None]
        if len(pts) > 1:
            ax.plot([p[0] for p in pts], [p[1] for p in pts], color=COLOR[cid], lw=1.5, alpha=0.5)
        for day, (mk, _) in marks.items():
            v = vals[day]
            if v is None:
                continue
            face = COLOR[cid] if day == 'weekday' else INK
            ax.plot([v], [y + dy[day]], mk, ms=8, color=COLOR[cid], mfc=face, mew=1.8, zorder=3)
        ax.text(T0 + 2, y, NAME[cid], color=COLOR[cid], va='center', fontsize=12, fontweight='bold')
    for day, (mk, lab) in marks.items():
        ax.plot([], [], mk, color=FG2, mfc=FG2 if day == 'weekday' else INK, mew=1.8, ms=8, ls='', label=lab)
    ax.legend(loc='lower center', ncol=3, frameon=False, bbox_to_anchor=(0.5, -0.32))
    ax.set_yticks([])
    ax.spines['left'].set_visible(False)
    ax.set_ylim(-0.6, len(order) - 0.4)
    ax.grid(axis='x')
    ticks = list(range(22 * 60 + 30, 27 * 60 + 1, 30))
    ax.set_xticks(ticks)
    ax.set_xticklabels(['%02d:%02d' % (t // 60 % 24, t % 60) for t in ticks])
    ax.set_xlim(T0 + 0, 27 * 60)
    ax.set_title('Time when half of platforms have seen their last train', color=FG, fontsize=16, loc='left', pad=10)
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, 'weekend_shift.png'), dpi=150)
    plt.close(fig)


def main():
    os.makedirs(OUT, exist_ok=True)
    with open(SRC, encoding='utf-8') as f:
        d = json.load(f)
    retention(d)
    concentration(d)
    weekend_shift(d)
    print('saved', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()
