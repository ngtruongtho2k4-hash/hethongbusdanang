(() => {
  "use strict";

  // Dữ liệu 5 xe buýt đang vận hành trên 5 tuyến DanaBus Đà Nẵng
  const BUS_FLEET = [
    {
      id: "bus-05",
      routeId: "05",
      plate: "43B-028.45",
      colorName: "Vàng - Xanh DanaBus",
      colorCss: "linear-gradient(135deg, #facc15 50%, #0284c7 50%)",
      vehicleType: "Thaco Meadow 40 chỗ",
      driverName: "Nguyễn Văn Hùng",
      driverCode: "TX-DN104",
      driverPhoto: "assets/drivers/driver-1.jpg",
      baseSpeedKmh: 36,
      initialFraction: 0.28,
      direction: 1,
    },
    {
      id: "bus-07",
      routeId: "07",
      plate: "43B-034.18",
      colorName: "Xanh Dương - Trắng",
      colorCss: "linear-gradient(135deg, #0ea5e9 55%, #f8fafc 55%)",
      vehicleType: "Samco City 45 chỗ",
      driverName: "Trần Minh Tuấn",
      driverCode: "TX-DN219",
      driverPhoto: "assets/drivers/driver-2.jpg",
      baseSpeedKmh: 38,
      initialFraction: 0.42,
      direction: 1,
    },
    {
      id: "bus-08",
      routeId: "08",
      plate: "43B-041.92",
      colorName: "Tím - Trắng DanaBus",
      colorCss: "linear-gradient(135deg, #8b5cf6 55%, #f1f5f9 55%)",
      vehicleType: "Thaco City B40",
      driverName: "Lê Thị Kim Anh",
      driverCode: "TX-DN158",
      driverPhoto: "assets/drivers/driver-3.jpg",
      baseSpeedKmh: 34,
      initialFraction: 0.56,
      direction: -1,
    },
    {
      id: "bus-11",
      routeId: "11",
      plate: "43F-006.73",
      colorName: "Đỏ - Vàng Cam",
      colorCss: "linear-gradient(135deg, #ef4444 55%, #fbbf24 55%)",
      vehicleType: "Hyundai County 29 chỗ",
      driverName: "Phạm Quốc Dũng",
      driverCode: "TX-DN087",
      driverPhoto: "assets/drivers/driver-4.jpg",
      baseSpeedKmh: 40,
      initialFraction: 0.19,
      direction: 1,
    },
    {
      id: "bus-12",
      routeId: "12",
      plate: "43E-012.09",
      colorName: "Xanh Ngọc (Xe Điện)",
      colorCss: "linear-gradient(135deg, #10b981 60%, #e0f2fe 60%)",
      vehicleType: "VinBus Điện 60 chỗ",
      driverName: "Võ Hoàng Nam",
      driverCode: "TX-EV302",
      driverPhoto: "assets/drivers/driver-5.jpg",
      baseSpeedKmh: 35,
      initialFraction: 0.65,
      direction: -1,
    },
  ];

  // Tile layers cho bản đồ thực tế TP. Đà Nẵng
  const TILE_LAYERS = {
    google: L.tileLayer("https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=vi", {
      subdomains: ["0", "1", "2", "3"],
      maxZoom: 20,
      attribution: "&copy; Google Maps · Dữ liệu tuyến DanaBus",
    }),
    sat: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "&copy; Esri World Imagery",
      }
    ),
    dark: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 16,
        attribution: "&copy; Esri Dark Gray",
      }
    ),
  };

  // State
  const routes = window.DANANG_ROUTES || [];
  const routeMap = new Map(routes.map((r) => [r.id, r]));
  let selectedBusId = BUS_FLEET[0].id;
  let activeRouteFilter = "all";
  let followSelectedBus = true;
  let simRunning = true;
  let simMultiplier = 2;
  let currentTileKey = "google";

  // Khởi tạo bản đồ tại trung tâm Đà Nẵng
  const map = L.map("map", {
    center: [16.0544, 108.2022],
    zoom: 13,
    zoomControl: true,
  });
  TILE_LAYERS.google.addTo(map);

  // Haversine distance (meters)
  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Bearing in degrees (0..360)
  function calcBearing(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const toDeg = (rad) => (rad * 180) / Math.PI;
    const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
    const x =
      Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
      Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function bearingToVietnamese(deg) {
    const dirs = ["Bắc", "Đông Bắc", "Đông", "Đông Nam", "Nam", "Tây Nam", "Tây", "Tây Bắc"];
    return dirs[Math.round(deg / 45) % 8];
  }

  // Tiền xử lý quãng đường tích lũy và vị trí từng trạm trên polyline
  function prepareRouteGeometry(route) {
    const cumDist = [0];
    for (let i = 1; i < route.path.length; i++) {
      const [lat1, lng1] = route.path[i - 1];
      const [lat2, lng2] = route.path[i];
      cumDist.push(cumDist[i - 1] + haversineMeters(lat1, lng1, lat2, lng2));
    }
    const totalLength = cumDist[cumDist.length - 1] || 1;

    // Gán từng trạm dừng với chỉ số điểm gần nhất theo thứ tự dọc tuyến
    let searchStart = 0;
    const stopsWithDist = route.stops.map((stop) => {
      let bestIdx = searchStart;
      let bestDist = Infinity;
      for (let i = searchStart; i < route.path.length; i++) {
        const d = haversineMeters(stop.lat, stop.lng, route.path[i][0], route.path[i][1]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      searchStart = bestIdx;
      return {
        ...stop,
        pathIndex: bestIdx,
        distAlong: cumDist[bestIdx],
      };
    });

    route._cumDist = cumDist;
    route._totalLength = totalLength;
    route._stops = stopsWithDist;
  }

  routes.forEach(prepareRouteGeometry);

  // Layer groups cho tuyến, trạm, và xe buýt
  const routeLayers = new Map();
  const stopLayers = new Map();
  const busMarkers = new Map();

  function renderRoutesAndStops() {
    routes.forEach((route) => {
      const polyline = L.polyline(route.path, {
        color: route.color,
        weight: 5,
        opacity: 0.78,
        lineJoin: "round",
      }).addTo(map);

      polyline.bindPopup(
        `<strong>${route.name}</strong><br/>Chiều dài tuyến: ${(route._totalLength / 1000).toFixed(1)} km · ${route._stops.length} trạm`
      );
      routeLayers.set(route.id, polyline);

      const stopGroup = L.layerGroup().addTo(map);
      route._stops.forEach((stop, idx) => {
        const icon = L.divIcon({
          className: "",
          html: `<div class="stop-dot" style="border-color:${route.color}"></div>`,
          iconSize: [10, 10],
          iconAnchor: [5, 5],
        });
        const m = L.marker([stop.lat, stop.lng], { icon }).addTo(stopGroup);
        m.bindPopup(
          `<div style="font-size:12px">
            <div style="color:${route.color};font-weight:700">Tuyến ${route.id} · Trạm ${idx + 1}/${route._stops.length}</div>
            <div style="font-weight:700;margin:2px 0">${stop.name}</div>
            <div style="color:#94a3b8">${stop.street}</div>
          </div>`
        );
      });
      stopLayers.set(route.id, stopGroup);
    });
  }

  // Trạng thái mô phỏng cho mỗi xe
  const busStates = BUS_FLEET.map((bus) => {
    const route = routeMap.get(bus.routeId);
    const distAlong = route ? bus.initialFraction * route._totalLength : 0;
    return {
      ...bus,
      route,
      distAlong,
      speedKmh: bus.baseSpeedKmh,
      headingDeg: 0,
      lat: route ? route.path[0][0] : 16.0544,
      lng: route ? route.path[0][1] : 108.2022,
      dwellSeconds: 0,
      lastStopIdxDwelt: -1,
      nearestStop: null,
      prevStop: null,
      nextStop: null,
      distToNextStop: 0,
      segmentProgress: 0,
      etaSeconds: 0,
    };
  });

  function interpolateAlongRoute(route, dist) {
    const clamped = Math.max(0, Math.min(route._totalLength, dist));
    const cum = route._cumDist;
    // Binary search
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= clamped) lo = mid;
      else hi = mid;
    }
    const segLen = cum[hi] - cum[lo] || 1;
    const t = (clamped - cum[lo]) / segLen;
    const [lat1, lng1] = route.path[lo];
    const [lat2, lng2] = route.path[hi];
    return {
      lat: lat1 + (lat2 - lat1) * t,
      lng: lng1 + (lng2 - lng1) * t,
      segStartLat: lat1,
      segStartLng: lng1,
      segEndLat: lat2,
      segEndLng: lng2,
    };
  }

  function updateBusTelemetry(state, dtSeconds, elapsedClockSec) {
    const route = state.route;
    if (!route) return;

    // Nếu xe đang dừng đón/trả khách tại trạm
    if (state.dwellSeconds > 0) {
      state.dwellSeconds = Math.max(0, state.dwellSeconds - dtSeconds);
      state.speedKmh = 0;
    } else {
      // Dao động tốc độ tự nhiên theo giao thông đô thị Đà Nẵng
      const wave = Math.sin(elapsedClockSec * 0.45 + state.initialFraction * 20) * 6;
      const targetSpeed = Math.max(18, Math.min(48, state.baseSpeedKmh + wave));
      state.speedKmh += (targetSpeed - state.speedKmh) * Math.min(1, dtSeconds * 2.2);

      const metersMoved = (state.speedKmh / 3.6) * dtSeconds;
      state.distAlong += state.direction * metersMoved;

      // Đảo chiều khi đến đầu/cuối bến
      if (state.distAlong >= route._totalLength) {
        state.distAlong = route._totalLength;
        state.direction = -1;
        state.dwellSeconds = 4;
        state.lastStopIdxDwelt = route._stops.length - 1;
      } else if (state.distAlong <= 0) {
        state.distAlong = 0;
        state.direction = 1;
        state.dwellSeconds = 4;
        state.lastStopIdxDwelt = 0;
      }

      // Kiểm tra vừa đi qua trạm dừng -> mô phỏng dừng đón khách 3.5s
      route._stops.forEach((stop, idx) => {
        if (
          idx !== state.lastStopIdxDwelt &&
          Math.abs(state.distAlong - stop.distAlong) < Math.max(25, metersMoved * 1.3)
        ) {
          state.dwellSeconds = 3.5;
          state.speedKmh = 0;
          state.lastStopIdxDwelt = idx;
        }
      });
    }

    // Nội suy tọa độ & góc hướng
    const pos = interpolateAlongRoute(route, state.distAlong);
    state.lat = pos.lat;
    state.lng = pos.lng;
    const rawBearing = calcBearing(pos.segStartLat, pos.segStartLng, pos.segEndLat, pos.segEndLng);
    state.headingDeg = state.direction === 1 ? rawBearing : (rawBearing + 180) % 360;

    computeStopsAndEta(state);
  }

  // Chiếu tọa độ GPS thực từ ESP32 lên tuyến đường gần nhất để tính khoảng cách & ETA
  function projectLatLngOntoRoute(route, lat, lng) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < route.path.length; i++) {
      const d = haversineMeters(lat, lng, route.path[i][0], route.path[i][1]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return route._cumDist[bestIdx] || 0;
  }

  function computeStopsAndEta(state) {
    const route = state.route;
    if (!route) return;

    // Xác định trạm trước, trạm tiếp theo, và trạm gần nhất
    const stops = route._stops;
    let prevStop = stops[0];
    let nextStop = stops[stops.length - 1];
    let nextStopIndex = stops.length - 1;

    if (state.direction === 1) {
      for (let i = 0; i < stops.length; i++) {
        if (stops[i].distAlong > state.distAlong + 8) {
          nextStop = stops[i];
          nextStopIndex = i;
          prevStop = stops[Math.max(0, i - 1)];
          break;
        }
      }
    } else {
      for (let i = stops.length - 1; i >= 0; i--) {
        if (stops[i].distAlong < state.distAlong - 8) {
          nextStop = stops[i];
          nextStopIndex = i;
          prevStop = stops[Math.min(stops.length - 1, i + 1)];
          break;
        }
      }
    }

    // Tìm trạm gần vị trí hiện tại nhất để hiển thị khu vực
    let nearest = stops[0];
    let nearestDist = Infinity;
    stops.forEach((s) => {
      const d = Math.abs(s.distAlong - state.distAlong);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = s;
      }
    });

    const distToNext = Math.max(0, Math.abs(nextStop.distAlong - state.distAlong));
    const segTotal = Math.max(1, Math.abs(nextStop.distAlong - prevStop.distAlong));
    const segProgress = Math.max(0, Math.min(100, ((segTotal - distToNext) / segTotal) * 100));

    // Tốc độ ước tính cho ETA (khi đang dừng ở trạm, dùng tốc độ vận hành trung bình của xe)
    const effectiveSpeedMs = (state.speedKmh > 12 ? state.speedKmh : state.baseSpeedKmh) / 3.6;
    const etaSec = state.dwellSeconds > 0 && distToNext < 25 ? 0 : Math.round(distToNext / effectiveSpeedMs);

    state.prevStop = prevStop;
    state.nextStop = nextStop;
    state.nextStopIndex = nextStopIndex;
    state.nearestStop = nearest;
    state.nearestDist = nearestDist;
    state.distToNextStop = distToNext;
    state.segmentProgress = segProgress;
    state.etaSeconds = etaSec;
  }

  function createBusMarkers() {
    busStates.forEach((state) => {
      const icon = buildBusIcon(state);
      const marker = L.marker([state.lat, state.lng], {
        icon,
        zIndexOffset: state.id === selectedBusId ? 1000 : 100,
      }).addTo(map);

      marker.on("click", () => {
        selectBus(state.id, true);
      });

      busMarkers.set(state.id, marker);
    });
  }

  function buildBusIcon(state) {
    const isSelected = state.id === selectedBusId;
    return L.divIcon({
      className: "",
      html: `<div class="bus-marker-wrap">
        <div class="bus-marker-pill ${isSelected ? "selected" : ""}" style="background:${state.route.color}">
          <span>🚌</span>
          <span>${state.routeId}</span>
        </div>
      </div>`,
      iconSize: [58, 28],
      iconAnchor: [29, 14],
    });
  }

  function formatDurationVi(seconds) {
    if (seconds <= 3) return "Đang vào trạm";
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m === 0) return `${s} giây`;
    return `${String(m).padStart(2, "0")} phút ${String(s).padStart(2, "0")} giây`;
  }

  function formatDistance(meters) {
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  }

  // Build UI Controls
  function initControls() {
    const filterContainer = document.getElementById("routeFilters");
    const legendContainer = document.getElementById("legendItems");
    const busTabsContainer = document.getElementById("busTabs");

    routes.forEach((route) => {
      // Top filter chip
      const btn = document.createElement("button");
      btn.className = "filter-chip";
      btn.dataset.route = route.id;
      btn.innerHTML = `<span class="chip-dot" style="background:${route.color}"></span>Tuyến ${route.id}`;
      btn.addEventListener("click", () => applyRouteFilter(route.id));
      filterContainer.appendChild(btn);

      // Legend item
      const leg = document.createElement("div");
      leg.className = "legend-item";
      leg.innerHTML = `<span class="legend-line" style="background:${route.color}"></span><span><strong>Tuyến ${route.id}:</strong> ${route.shortName}</span>`;
      leg.addEventListener("click", () => {
        const bus = busStates.find((b) => b.routeId === route.id);
        if (bus) selectBus(bus.id, true);
      });
      legendContainer.appendChild(leg);
    });

    filterContainer.querySelector('[data-route="all"]').addEventListener("click", () => applyRouteFilter("all"));

    // Bus tabs
    busStates.forEach((bus) => {
      const tab = document.createElement("button");
      tab.className = "bus-tab" + (bus.id === selectedBusId ? " active" : "");
      tab.dataset.busId = bus.id;
      tab.innerHTML = `
        <span class="bus-tab-num" style="color:${bus.route.color}">T${bus.routeId}</span>
        <span class="bus-tab-plate">${bus.plate.slice(0, 7)}</span>
      `;
      tab.addEventListener("click", () => selectBus(bus.id, true));
      busTabsContainer.appendChild(tab);
    });

    // Map style buttons
    document.querySelectorAll(".map-style-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const style = btn.dataset.style;
        if (style === currentTileKey) return;
        map.removeLayer(TILE_LAYERS[currentTileKey]);
        TILE_LAYERS[style].addTo(map);
        currentTileKey = style;
        document.querySelectorAll(".map-style-btn").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    // Follow bus toggle
    const followBtn = document.getElementById("btnFollowBus");
    followBtn.addEventListener("click", () => {
      followSelectedBus = !followSelectedBus;
      followBtn.classList.toggle("active", followSelectedBus);
      followBtn.textContent = followSelectedBus ? "🎯 Đang bám theo xe" : "📍 Tự do xem bản đồ";
      if (followSelectedBus) {
        const selected = busStates.find((b) => b.id === selectedBusId);
        if (selected) map.panTo([selected.lat, selected.lng], { animate: true });
      }
    });

    // Stop following if user manually drags map
    map.on("dragstart", () => {
      if (followSelectedBus) {
        followSelectedBus = false;
        followBtn.classList.remove("active");
        followBtn.textContent = "📍 Tự do xem bản đồ";
      }
    });

    // Sim play/pause & speed
    const toggleSimBtn = document.getElementById("btnToggleSim");
    toggleSimBtn.addEventListener("click", () => {
      simRunning = !simRunning;
      toggleSimBtn.textContent = simRunning ? "⏸ Tạm dừng" : "▶ Tiếp tục";
    });

    document.getElementById("simSpeed").addEventListener("change", (e) => {
      simMultiplier = Number(e.target.value) || 1;
    });
  }

  function applyRouteFilter(routeId) {
    activeRouteFilter = routeId;
    document.querySelectorAll(".filter-chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.route === routeId);
    });

    routes.forEach((route) => {
      const visible = routeId === "all" || route.id === routeId;
      const poly = routeLayers.get(route.id);
      const stops = stopLayers.get(route.id);
      if (visible) {
        if (!map.hasLayer(poly)) poly.addTo(map);
        if (!map.hasLayer(stops)) stops.addTo(map);
        poly.setStyle({ opacity: routeId === "all" ? 0.78 : 0.95, weight: routeId === "all" ? 5 : 6 });
      } else {
        if (map.hasLayer(poly)) map.removeLayer(poly);
        if (map.hasLayer(stops)) map.removeLayer(stops);
      }
    });

    busStates.forEach((bus) => {
      const visible = routeId === "all" || bus.routeId === routeId;
      const marker = busMarkers.get(bus.id);
      if (visible) {
        if (!map.hasLayer(marker)) marker.addTo(map);
      } else {
        if (map.hasLayer(marker)) map.removeLayer(marker);
      }
    });

    if (routeId !== "all") {
      const targetBus = busStates.find((b) => b.routeId === routeId);
      if (targetBus) selectBus(targetBus.id, true);
    }
  }

  function selectBus(busId, centerMap = false) {
    selectedBusId = busId;
    document.querySelectorAll(".bus-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.busId === busId);
    });

    busStates.forEach((state) => {
      const marker = busMarkers.get(state.id);
      if (marker) {
        marker.setIcon(buildBusIcon(state));
        marker.setZIndexOffset(state.id === selectedBusId ? 1000 : 100);
      }
    });

    const selected = busStates.find((b) => b.id === selectedBusId);
    if (selected && centerMap) {
      map.panTo([selected.lat, selected.lng], { animate: true });
    }
    renderSelectedDashboard();
  }

  function renderSelectedDashboard() {
    const bus = busStates.find((b) => b.id === selectedBusId);
    if (!bus || !bus.route) return;

    // Ô 1: Vị trí & Tốc độ
    const roundedSpeed = Math.round(bus.speedKmh);
    const isStopped = bus.dwellSeconds > 0 || roundedSpeed === 0;
    const statusBadge = document.getElementById("busStatusBadge");
    if (bus.isLiveMqtt) {
      statusBadge.textContent = isStopped ? "ESP32 · Đang dừng" : "ESP32 LIVE";
    } else {
      statusBadge.textContent = isStopped ? "Đang dừng đón khách" : "Đang di chuyển";
    }
    statusBadge.className = "status-pill " + (isStopped ? "stopped" : "moving");

    document.getElementById("speedValue").textContent = roundedSpeed;
    const maxArc = 144.5;
    const ratio = Math.min(1, roundedSpeed / 60);
    const arcEl = document.getElementById("speedArcFill");
    arcEl.style.strokeDashoffset = (maxArc * (1 - ratio)).toFixed(1);
    arcEl.style.stroke = roundedSpeed > 45 ? "#f59e0b" : roundedSpeed === 0 ? "#94a3b8" : "#38bdf8";

    const locText = bus.customAddress
      ? bus.customAddress
      : bus.nearestStop
        ? (bus.nearestDist < 90 ? `Tại trạm ${bus.nearestStop.name}` : `Gần ${bus.nearestStop.street}`)
        : "TP. Đà Nẵng";
    document.getElementById("currentAddress").textContent = locText;
    document.getElementById("gpsCoords").textContent = `${bus.lat.toFixed(6)}, ${bus.lng.toFixed(6)}`;
    document.getElementById("headingValue").textContent = `${bearingToVietnamese(bus.headingDeg)} · ${Math.round(bus.headingDeg)}°`;
    document.getElementById("tripDirection").textContent = bus.direction === 1 ? "Lượt đi" : "Lượt về";

    // Ô 2: Thông tin xe & Tài xế
    document.getElementById("routeNameSub").textContent = bus.route.name;
    const routePill = document.getElementById("routeBadgeLarge");
    routePill.textContent = `Tuyến ${bus.routeId}`;
    routePill.style.background = bus.route.color;

    const photoEl = document.getElementById("driverPhoto");
    if (photoEl.getAttribute("src") !== bus.driverPhoto) {
      photoEl.setAttribute("src", bus.driverPhoto);
      photoEl.setAttribute("alt", `Ảnh tài xế ${bus.driverName}`);
    }
    document.getElementById("licensePlate").textContent = bus.plate;
    document.getElementById("vehicleColorSwatch").style.background = bus.colorCss;
    document.getElementById("vehicleColorName").textContent = bus.colorName;
    document.getElementById("driverName").textContent = bus.driverName;
    document.getElementById("driverCode").textContent = `Mã TX: ${bus.driverCode}`;
    document.getElementById("vehicleType").textContent = bus.vehicleType;

    // Ô 3: Thời gian dự kiến đến trạm dừng tiếp theo
    const stops = bus.route._stops;
    const stopOrder = bus.direction === 1 ? bus.nextStopIndex + 1 : stops.length - bus.nextStopIndex;
    document.getElementById("stopProgressLabel").textContent = `Trạm ${stopOrder} / ${stops.length}`;
    document.getElementById("nextStopName").textContent = bus.nextStop ? bus.nextStop.name : "--";
    document.getElementById("nextStopStreet").textContent = bus.nextStop ? bus.nextStop.street : "--";
    document.getElementById("etaCountdown").textContent = formatDurationVi(bus.etaSeconds);
    document.getElementById("etaDistance").textContent = `Cách ${formatDistance(bus.distToNextStop)}`;
    document.getElementById("prevStopLabel").textContent = `Từ: ${bus.prevStop ? bus.prevStop.name : "--"}`;
    document.getElementById("segmentPercentLabel").textContent = `${Math.round(bus.segmentProgress)}%`;
    document.getElementById("segmentProgressBar").style.width = `${bus.segmentProgress.toFixed(1)}%`;

    // Danh sách 3 trạm sắp tới
    const upcomingEl = document.getElementById("upcomingStopsList");
    upcomingEl.innerHTML = "";
    const effectiveSpeedMs = bus.baseSpeedKmh / 3.6;
    for (let step = 1; step <= 3; step++) {
      const idx = bus.nextStopIndex + bus.direction * step;
      if (idx < 0 || idx >= stops.length) break;
      const st = stops[idx];
      const dMeters = Math.abs(st.distAlong - bus.distAlong);
      const sec = Math.round(dMeters / effectiveSpeedMs) + step * 4;
      const li = document.createElement("li");
      li.innerHTML = `<span>${st.name}</span><span>~${Math.max(1, Math.round(sec / 60))} phút (${formatDistance(dMeters)})</span>`;
      upcomingEl.appendChild(li);
    }
    if (!upcomingEl.children.length) {
      const li = document.createElement("li");
      li.innerHTML = `<span>Bến cuối hành trình</span><span>Sắp kết thúc lượt</span>`;
      upcomingEl.appendChild(li);
    }
  }

  // Đồng hồ Đà Nẵng
  function updateClock() {
    const now = new Date();
    document.getElementById("liveClock").textContent = now.toLocaleTimeString("vi-VN", {
      hour12: false,
    });
  }

  // ============================================================================
  // KẾT NỐI TRỰC TIẾP ESP32 QUA MQTT WEBSOCKET (EMQX / HiveMQ / Mosquitto / MQTTX)
  // ============================================================================
  let mqttClient = null;
  const mqttLogs = [];

  function appendMqttLog(text) {
    const time = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    mqttLogs.unshift(`[${time}] ${text}`);
    if (mqttLogs.length > 8) mqttLogs.pop();

    const list = document.getElementById("mqttLogList");
    if (!list) return;
    list.innerHTML = "";
    mqttLogs.forEach((entry) => {
      const li = document.createElement("li");
      li.textContent = entry;
      list.appendChild(li);
    });
  }

  function setMqttUiState(stateKey, label) {
    const triggerBtn = document.getElementById("btnOpenMqtt");
    const btnText = document.getElementById("mqttBtnText");
    const statusText = document.getElementById("mqttConnStatus");
    const btnConnect = document.getElementById("btnMqttConnect");
    const btnDisconnect = document.getElementById("btnMqttDisconnect");
    const btnTest = document.getElementById("btnMqttTest");

    statusText.textContent = label;
    statusText.className = "mqtt-status-text" + (stateKey === "ok" ? " ok" : stateKey === "err" ? " err" : "");

    const isConnected = stateKey === "ok";
    triggerBtn.classList.toggle("connected", isConnected);
    btnText.textContent = isConnected ? "ESP32 / MQTT · Online" : "ESP32 / MQTT";
    btnConnect.disabled = isConnected || stateKey === "connecting";
    btnDisconnect.disabled = !isConnected && stateKey !== "connecting";
    btnTest.disabled = !isConnected;
  }

  function handleIncomingMqttPayload(topic, rawMessage) {
    let data;
    try {
      data = JSON.parse(rawMessage);
    } catch {
      appendMqttLog(`Bỏ qua gói tin không phải JSON từ ${topic}: ${rawMessage.slice(0, 80)}`);
      return;
    }

    const lat = Number(data.lat ?? data.latitude);
    const lng = Number(data.lng ?? data.lon ?? data.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      appendMqttLog(`Thiếu lat/lng hợp lệ từ ${topic}`);
      return;
    }

    // Tìm xe buýt theo busId, routeId hoặc mặc định xe đầu tiên (bus-05)
    let target =
      (data.busId && busStates.find((b) => b.id === String(data.busId))) ||
      (data.routeId && busStates.find((b) => b.routeId === String(data.routeId))) ||
      busStates[0];

    if (!target) return;

    const prevLat = target.lat;
    const prevLng = target.lng;
    target.isLiveMqtt = true;
    target.lastMqttAt = Date.now();
    target.lat = lat;
    target.lng = lng;
    target.dwellSeconds = 0;

    if (Number.isFinite(Number(data.speed))) {
      target.speedKmh = Math.max(0, Number(data.speed));
    }
    if (Number.isFinite(Number(data.heading))) {
      target.headingDeg = ((Number(data.heading) % 360) + 360) % 360;
    } else if (haversineMeters(prevLat, prevLng, lat, lng) > 2) {
      target.headingDeg = calcBearing(prevLat, prevLng, lat, lng);
    }

    if (data.direction === 1 || data.direction === -1) {
      target.direction = data.direction;
    }
    if (data.plate) target.plate = String(data.plate);
    if (data.color) target.colorName = String(data.color);
    if (data.driverName) target.driverName = String(data.driverName);
    target.customAddress = data.address ? String(data.address) : null;

    if (target.route) {
      target.distAlong = projectLatLngOntoRoute(target.route, lat, lng);
      computeStopsAndEta(target);
    }

    const marker = busMarkers.get(target.id);
    if (marker) {
      marker.setLatLng([target.lat, target.lng]);
    }

    // Gắn nhãn LIVE ESP32 trên tab chọn xe
    const tab = document.querySelector(`.bus-tab[data-bus-id="${target.id}"]`);
    if (tab && !tab.querySelector(".bus-tab-live")) {
      const liveEl = document.createElement("span");
      liveEl.className = "bus-tab-live";
      liveEl.textContent = "● ESP32";
      tab.appendChild(liveEl);
    }

    appendMqttLog(`${topic} → ${target.id} (${lat.toFixed(5)}, ${lng.toFixed(5)}, ${Math.round(target.speedKmh)} km/h)`);

    // Tự động chuyển sang xe vừa gửi dữ liệu nếu đang theo dõi hoặc cập nhật ngay
    if (target.id === selectedBusId) {
      if (followSelectedBus) map.panTo([target.lat, target.lng], { animate: true });
      renderSelectedDashboard();
    } else {
      selectBus(target.id, followSelectedBus);
    }
  }

  function connectMqttBroker() {
    if (typeof window.mqtt === "undefined") {
      setMqttUiState("err", "Không tải được thư viện MQTT.js");
      return;
    }
    const url = document.getElementById("mqttBrokerUrl").value.trim();
    const subTopic = document.getElementById("mqttTopic").value.trim() || "danabus/telemetry/#";
    const username = document.getElementById("mqttUsername").value.trim();
    const password = document.getElementById("mqttPassword").value;

    if (!url) {
      setMqttUiState("err", "Vui lòng nhập WebSocket URL");
      return;
    }

    if (mqttClient) {
      mqttClient.end(true);
      mqttClient = null;
    }

    setMqttUiState("connecting", `Đang kết nối tới ${url}...`);
    const opts = {
      clientId: "danabus-web-" + Math.random().toString(16).slice(2, 8),
      clean: true,
      reconnectPeriod: 4000,
      connectTimeout: 10000,
    };
    if (username) opts.username = username;
    if (password) opts.password = password;

    mqttClient = window.mqtt.connect(url, opts);

    mqttClient.on("connect", () => {
      setMqttUiState("ok", `Đã kết nối (${url})`);
      mqttClient.subscribe(subTopic, (err) => {
        if (err) {
          appendMqttLog(`Lỗi subscribe ${subTopic}: ${err.message}`);
        } else {
          appendMqttLog(`Đã lắng nghe topic: ${subTopic}`);
        }
      });
    });

    mqttClient.on("message", (topic, payload) => {
      handleIncomingMqttPayload(topic, payload.toString());
    });

    mqttClient.on("error", (err) => {
      setMqttUiState("err", `Lỗi kết nối: ${err.message || "Không xác định"}`);
    });

    mqttClient.on("close", () => {
      if (mqttClient) {
        setMqttUiState("idle", "Đã ngắt kết nối");
      }
    });
  }

  function disconnectMqttBroker() {
    if (mqttClient) {
      const client = mqttClient;
      mqttClient = null;
      client.end(true);
    }
    setMqttUiState("idle", "Đã ngắt kết nối");
  }

  function publishTestMqttPacket() {
    if (!mqttClient || !mqttClient.connected) return;
    const pubTopic = document.getElementById("mqttPubTopic").value.trim() || "danabus/telemetry/bus-05";
    const testPayload = {
      busId: "bus-05",
      routeId: "05",
      lat: 16.06105,
      lng: 108.22385,
      speed: 38.5,
      heading: 92,
      plate: "43B-028.45",
      color: "Vàng - Xanh DanaBus",
      driverName: "Nguyễn Văn Hùng",
      address: "Cầu Rồng (Bờ Tây), Hải Châu, Đà Nẵng",
    };
    mqttClient.publish(pubTopic, JSON.stringify(testPayload));
  }

  function initMqttModal() {
    const modal = document.getElementById("mqttModal");
    document.getElementById("btnOpenMqtt").addEventListener("click", () => modal.classList.remove("hidden"));
    document.getElementById("btnCloseMqtt").addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.classList.add("hidden");
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("mqttBrokerUrl").value = btn.dataset.url;
      });
    });

    document.getElementById("btnMqttConnect").addEventListener("click", connectMqttBroker);
    document.getElementById("btnMqttDisconnect").addEventListener("click", disconnectMqttBroker);
    document.getElementById("btnMqttTest").addEventListener("click", publishTestMqttPacket);
  }

  // Khởi chạy
  renderRoutesAndStops();
  busStates.forEach((s) => updateBusTelemetry(s, 0, 0));
  createBusMarkers();
  initControls();
  initMqttModal();
  selectBus(selectedBusId, true);
  updateClock();
  setInterval(updateClock, 1000);

  // Vòng lặp cập nhật vị trí GPS mượt (5 Hz)
  let lastFrame = performance.now();
  let uiTick = 0;
  function tick(now) {
    const realDt = Math.min(0.25, (now - lastFrame) / 1000);
    lastFrame = now;

    if (simRunning) {
      const simDt = realDt * simMultiplier;
      const elapsedSec = now / 1000;
      busStates.forEach((state) => {
        // Giữ nguyên tọa độ thật nếu xe đang nhận dữ liệu trực tiếp từ ESP32 MQTT
        if (state.isLiveMqtt) return;
        updateBusTelemetry(state, simDt, elapsedSec);
        const marker = busMarkers.get(state.id);
        if (marker) {
          marker.setLatLng([state.lat, state.lng]);
        }
      });

      if (followSelectedBus) {
        const selected = busStates.find((b) => b.id === selectedBusId);
        if (selected) {
          map.panTo([selected.lat, selected.lng], { animate: false });
        }
      }

      uiTick += realDt;
      if (uiTick >= 0.2) {
        uiTick = 0;
        renderSelectedDashboard();
      }
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
