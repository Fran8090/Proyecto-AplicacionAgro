import * as turf from "@turf/turf";

const HECTARE_IN_SQUARE_METERS = 10_000;
const GRID_CELL_SIZE_KM = 0.1;

export function normalizeCoordinates(coordinates) {
  return coordinates.map(([lat, lng]) => [Number(lat), Number(lng)]);
}

function toClosedLngLatRing(coordinates) {
  const ring = coordinates.map(([lat, lng]) => [lng, lat]);
  const [firstLng, firstLat] = ring[0];
  const [lastLng, lastLat] = ring[ring.length - 1];

  if (firstLng !== lastLng || firstLat !== lastLat) {
    ring.push([firstLng, firstLat]);
  }

  return ring;
}

export function polygonFromCoordinates(coordinates) {
  if (!coordinates || coordinates.length < 3) {
    return null;
  }

  return turf.polygon([toClosedLngLatRing(coordinates)]);
}

export function computeFieldMetrics(coordinates) {
  const polygon = polygonFromCoordinates(coordinates);

  if (!polygon) {
    return { areaSquareMeters: 0, hectares: 0 };
  }

  const areaSquareMeters = turf.area(polygon);

  return {
    areaSquareMeters,
    hectares: areaSquareMeters / HECTARE_IN_SQUARE_METERS,
  };
}

function sampleCells(cells, maxCells) {
  if (cells.length <= maxCells) {
    return cells;
  }

  const step = cells.length / maxCells;
  return Array.from({ length: maxCells }, (_, index) => cells[Math.floor(index * step)]).filter(Boolean);
}

function buildCellsForAngle(polygon, angle) {
  const pivot = turf.centroid(polygon);
  const rotatedPolygon = turf.transformRotate(polygon, -angle, { pivot });
  const bbox = turf.bbox(rotatedPolygon);
  const rawGrid = turf.squareGrid(bbox, GRID_CELL_SIZE_KM, {
    units: "kilometers",
    mask: rotatedPolygon,
  });

  const filtered = rawGrid.features.filter((feature) => {
    const center = turf.center(feature);
    return turf.booleanPointInPolygon(center, rotatedPolygon);
  });

  return filtered.map((feature) => turf.transformRotate(feature, angle, { pivot }));
}

function scoreCellsInsidePolygon(features, polygon) {
  return features.reduce((score, feature) => {
    const center = turf.center(feature);
    return turf.booleanPointInPolygon(center, polygon) ? score + turf.area(feature) : score;
  }, 0);
}

function findBestGridAngle(polygon) {
  let bestAngle = 0;
  let bestScore = -1;

  for (let angle = 0; angle < 180; angle += 10) {
    const candidateCells = buildCellsForAngle(polygon, angle);
    const candidateScore = scoreCellsInsidePolygon(candidateCells, polygon);

    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestAngle = angle;
    }
  }

  const fineStart = Math.max(0, bestAngle - 10);
  const fineEnd = Math.min(179, bestAngle + 10);

  for (let angle = fineStart; angle <= fineEnd; angle += 1) {
    const candidateCells = buildCellsForAngle(polygon, angle);
    const candidateScore = scoreCellsInsidePolygon(candidateCells, polygon);

    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestAngle = angle;
    }
  }

  return bestAngle;
}

export function buildGridCells(coordinates, maxCells = 24) {
  const polygon = polygonFromCoordinates(coordinates);
  if (!polygon) {
    return [];
  }

  const bestAngle = findBestGridAngle(polygon);
  const filtered = buildCellsForAngle(polygon, bestAngle).filter((feature) => {
    const center = turf.center(feature);
    return turf.booleanPointInPolygon(center, polygon);
  });

  return sampleCells(filtered, maxCells).map((feature, index) => {
    const center = turf.center(feature);
    const [lng, lat] = center.geometry.coordinates;
    const areaHectares = turf.area(feature) / HECTARE_IN_SQUARE_METERS;

    return {
      id: `${index}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      index,
      center: [lat, lng],
      areaHectares,
      angle: bestAngle,
      feature,
    };
  });
}

export function fitPolygonBounds(map, coordinates) {
  map.fitBounds(coordinates.map(([lat, lng]) => [lat, lng]), { padding: [24, 24] });
}

function resolveCellMetric(cell, variable, weatherView) {
  if (!cell) {
    return null;
  }

  if (weatherView === "current") {
    if (variable === "humidity") {
      return cell.currentHumidity;
    }

    if (variable === "rain") {
      return cell.currentRain;
    }

    return cell.currentTemperature;
  }

  if (variable === "humidity") {
    return cell.humidity;
  }

  if (variable === "rain") {
    return cell.rain;
  }

  return cell.temperature;
}

export function variableColor(variable, cell, weatherView = "blended") {
  if (!cell) {
    return "#cbd5c0";
  }

  const metric = resolveCellMetric(cell, variable, weatherView);

  if (variable === "humidity") {
    if (metric >= 70) return "#2f855a";
    if (metric >= 45) return "#d69e2e";
    return "#c53030";
  }

  if (variable === "rain") {
    if (metric >= 18) return "#2563eb";
    if (metric >= 6) return "#7c93f6";
    return "#f59e0b";
  }

  if (metric >= 30) return "#c53030";
  if (metric >= 20) return "#d69e2e";
  return "#2f855a";
}
