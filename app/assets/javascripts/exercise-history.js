const history = window.__exerciseHistory || [];
if (history.length === 0) {
  // Nothing to render
} else {
  function formatChartDate(isoDate) {
    const d = new Date(isoDate + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function formatDetailDate(isoDate) {
    const d = new Date(isoDate + "T00:00:00");
    const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
    const month = d.toLocaleDateString("en-US", { month: "short" });
    const day = d.getDate();
    return `${weekday} ${month} ${day}`;
  }

  const ctx = document.getElementById("history-chart");

  const accentColor = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-accent")
    .trim();

  const accent = accentColor || "#E8875B";
  const lineColor = "oklch(65% 0.02 35)";
  const defaultRadius = 5;
  let selectedIndex = -1;
  let currentMetric = "1rm";

  const metrics = {
    "1rm": {
      data: history.map((s) => s.best_1rm),
      unit: "kg",
      labelFn: (v) => v + " kg",
    },
    volume: {
      data: history.map((s) => s.volume),
      unit: "kg",
      labelFn: (v) => v + " kg",
    },
  };

  const pointRadii = metrics["1rm"].data.map(() => defaultRadius);
  const pointBgColors = metrics["1rm"].data.map(() => lineColor);

  // Plugin to draw tooltip box above selected point
  const selectedLabelPlugin = {
    id: "selectedLabel",
    afterDatasetsDraw(chart) {
      if (selectedIndex < 0) return;
      const meta = chart.getDatasetMeta(0);
      const point = meta.data[selectedIndex];
      if (!point) return;
      const ctx = chart.ctx;
      const value = metrics[currentMetric].labelFn(
        metrics[currentMetric].data[selectedIndex],
      );
      ctx.save();
      ctx.font = "600 12px system-ui, sans-serif";
      const textWidth = ctx.measureText(value).width;
      const padX = 8;
      const padY = 5;
      const boxW = textWidth + padX * 2;
      const boxH = 12 + padY * 2;
      const chartArea = chart.chartArea;
      let boxX = point.x - boxW / 2;
      if (boxX < chartArea.left) boxX = chartArea.left;
      if (boxX + boxW > chartArea.right) boxX = chartArea.right - boxW;
      let boxY = point.y - boxH - 10;
      if (boxY < chartArea.top) boxY = point.y + 10;
      if (boxY + boxH > chartArea.bottom) boxY = chartArea.bottom - boxH;
      ctx.fillStyle = "rgba(0,0,0,0.75)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 4);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(value, boxX + boxW / 2, boxY + boxH / 2);
      ctx.restore();
    },
  };

  const chart = new Chart(ctx, {
    type: "line",
    data: {
      labels: history.map((s) => s.date),
      datasets: [
        {
          label: "Est. 1RM (kg)",
          data: metrics["1rm"].data,
          borderColor: lineColor,
          backgroundColor: lineColor,
          pointRadius: pointRadii,
          pointBackgroundColor: pointBgColors,
          pointBorderColor: pointBgColors,
          pointBorderWidth: 0,
          pointHitRadius: 20,
          tension: 0.1,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      events: ["click"],
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            maxTicksLimit: 6,
            callback: function (value) {
              return formatChartDate(this.getLabelForValue(value));
            },
          },
        },
        y: {
          beginAtZero: false,
          title: {
            display: true,
            text: "kg",
          },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: { enabled: false },
      },
      onClick: (event) => {
        const points = chart.getElementsAtEventForMode(
          event,
          "nearest",
          { intersect: false },
          true,
        );
        if (points.length === 0) return;
        selectSession(points[0].index);
      },
    },
    plugins: [selectedLabelPlugin],
  });

  // Metric tab switching
  const tabs = document.querySelectorAll(".history-chart-tab");
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const metric = tab.dataset.metric;
      if (metric === currentMetric) return;
      currentMetric = metric;

      // Update tab styles
      tabs.forEach((t) => t.classList.remove("history-chart-tab--active"));
      tab.classList.add("history-chart-tab--active");

      // Update chart data
      chart.data.datasets[0].data = metrics[metric].data;
      chart.options.scales.y.title.text = metrics[metric].unit;

      // Re-apply point selection styling
      if (selectedIndex >= 0) {
        const ds = chart.data.datasets[0];
        for (let i = 0; i < history.length; i++) {
          const selected = i === selectedIndex;
          ds.pointRadius[i] = selected ? 7 : defaultRadius;
          ds.pointBackgroundColor[i] = selected ? accent : lineColor;
          ds.pointBorderColor[i] = selected ? accent : lineColor;
        }
      }

      chart.update();
    });
  });

  // Session list (most recent first)
  const listEl = document.getElementById("session-list");
  const itemsByIndex = {};

  for (let i = history.length - 1; i >= 0; i--) {
    const session = history[i];
    const item = document.createElement("button");
    item.className = "history-session";

    const setsHtml = session.parts
      .map((part) => {
        const sets = part.sets
          .filter((s) => !s.is_drop)
          .map((s) => formatWeight(s.weight_kg) + " × " + s.reps)
          .join("  ·  ");
        return part.label ? sets + " " + arrowHtml(part.effort_tag) : sets;
      })
      .join("  ·  ");

    let html =
      '<span class="history-session__date">' +
      formatDetailDate(session.date) +
      "</span>";
    html +=
      '<span class="history-session__sets">' + setsHtml + "</span>";

    // Heavy and back off each show their own arrow next to their sets
    if (!session.parts[0].label) html += arrowHtml(session.parts[0].effort_tag);

    item.innerHTML = html;
    item.addEventListener("click", () => selectSession(i));
    listEl.appendChild(item);
    itemsByIndex[i] = item;
  }

  // Detail panel
  function showDetail(session) {
    const detail = document.getElementById("session-detail");
    const dateEl = document.getElementById("detail-date");
    const partsEl = document.getElementById("detail-parts");

    dateEl.textContent = formatDetailDate(session.date);

    partsEl.innerHTML = session.parts.map(partHtml).join("");
    detail.hidden = false;
  }

  function partHtml(part) {
    let html = '<div class="history-detail__part">';

    if (part.label) {
      html += `<h4 class="history-detail__label">${escapeHtml(part.label)}</h4>`;
    }

    if (part.effort_tag === "increase") {
      html +=
        '<span class="history-detail__effort--increase">↑ Increase weight</span>';
    } else if (part.effort_tag === "decrease") {
      html +=
        '<span class="history-detail__effort--decrease">↓ Decrease weight</span>';
    }

    if (part.next_time_note) {
      html += `<p class="history-detail__note-text">${escapeHtml(part.next_time_note)}</p>`;
    }

    const formatSet = (s) =>
      formatWeight(s.weight_kg) + " kg × " + s.reps + " reps";
    const dropSets = part.sets.filter((s) => s.is_drop);

    html += '<div class="history-detail__sets">';
    html += part.sets
      .filter((s) => !s.is_drop)
      .map(formatSet)
      .join("<br>");
    if (dropSets.length > 0) {
      html +=
        '<br><span class="text-quiet">Drop: ' +
        dropSets.map(formatSet).join(", ") +
        "</span>";
    }
    return html + "</div></div>";
  }

  function arrowHtml(effortTag) {
    const arrow = { increase: "↑", decrease: "↓" }[effortTag];
    return arrow
      ? `<span class="history-session__tag history-session__tag--${effortTag}">${arrow}</span>`
      : "";
  }

  function selectSession(index) {
    // Update list highlight
    if (selectedIndex >= 0 && itemsByIndex[selectedIndex]) {
      itemsByIndex[selectedIndex].classList.remove("history-session--active");
    }
    itemsByIndex[index].classList.add("history-session--active");

    // Update chart point — selected is orange, others are line color
    const ds = chart.data.datasets[0];
    for (let i = 0; i < history.length; i++) {
      const selected = i === index;
      ds.pointRadius[i] = selected ? 7 : defaultRadius;
      ds.pointBackgroundColor[i] = selected ? accent : lineColor;
      ds.pointBorderColor[i] = selected ? accent : lineColor;
    }

    selectedIndex = index;
    chart.update("none");

    // Scroll selected item into view
    itemsByIndex[index].scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });

    // Show detail
    showDetail(history[index]);
  }

  // Size list to show 3 items
  if (history.length > 3) {
    const firstItem = listEl.querySelector(".history-session");
    if (firstItem) {
      const itemHeight = firstItem.offsetHeight;
      listEl.style.maxHeight = itemHeight * 3 + "px";
    }
  }

  // Select last session by default
  selectSession(history.length - 1);

  function formatWeight(w) {
    return w === Math.floor(w) ? String(Math.floor(w)) : String(w);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }
}
