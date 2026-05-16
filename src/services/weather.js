const CURRENT_WEATHER_API_URL = "https://api.openweathermap.org/data/2.5/weather";
const HISTORICAL_WEATHER_API_URL = "https://archive-api.open-meteo.com/v1/archive";
const HISTORICAL_LOOKBACK_DAYS = 3;
const REQUEST_DELAY_MS = 250;

function extractRain(payload) {
  if (payload?.rain?.["1h"] != null) {
    return payload.rain["1h"];
  }

  if (payload?.rain?.["3h"] != null) {
    return payload.rain["3h"];
  }

  if (typeof payload?.rain === "number") {
    return payload.rain;
  }

  return 0;
}

function averageOf(items, getter) {
  const values = items.map(getter).filter((value) => Number.isFinite(value));

  if (values.length === 0) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sumOf(items, getter) {
  return items.map(getter).filter((value) => Number.isFinite(value)).reduce((sum, value) => sum + value, 0);
}

function weightedAverage(values, weights) {
  let totalWeight = 0;
  let weightedSum = 0;

  values.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      return;
    }

    const weight = weights[index] ?? 0;
    totalWeight += weight;
    weightedSum += value * weight;
  });

  if (totalWeight === 0) {
    return null;
  }

  return weightedSum / totalWeight;
}

async function fetchCurrentWeather(lat, lon, apiKey) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    appid: apiKey,
    units: "metric",
  });

  const response = await fetch(`${CURRENT_WEATHER_API_URL}?${params.toString()}`);

  if (!response.ok) {
    const errorText = response.status === 401 ? "API key invalida o sin permisos." : `Error OpenWeather (${response.status}).`;
    throw new Error(errorText);
  }

  return response.json();
}

function formatDateOffset(daysAgo) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

async function fetchHistoricalRange(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    start_date: formatDateOffset(HISTORICAL_LOOKBACK_DAYS),
    end_date: formatDateOffset(1),
    daily: [
      "temperature_2m_mean",
      "relative_humidity_2m_mean",
      "precipitation_sum",
      "apparent_temperature_mean",
      "wind_speed_10m_mean",
      "pressure_msl_mean",
      "cloud_cover_mean",
    ].join(","),
    timezone: "auto",
    wind_speed_unit: "ms",
  });

  const response = await fetch(`${HISTORICAL_WEATHER_API_URL}?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`Error Open-Meteo historico (${response.status}).`);
  }

  return response.json();
}

function normalizeHistoricalSeries(payload) {
  const daily = payload?.daily;
  const times = daily?.time ?? [];

  return times.map((_, index) => ({
    temperature: daily?.temperature_2m_mean?.[index] ?? null,
    humidity: daily?.relative_humidity_2m_mean?.[index] ?? null,
    rain: daily?.precipitation_sum?.[index] ?? null,
    feelsLike: daily?.apparent_temperature_mean?.[index] ?? null,
    windSpeed: daily?.wind_speed_10m_mean?.[index] ?? null,
    pressure: daily?.pressure_msl_mean?.[index] ?? null,
    cloudiness: daily?.cloud_cover_mean?.[index] ?? null,
  }));
}

function summarizeHistoricalPayload(payload) {
  const source = normalizeHistoricalSeries(payload);

  return {
    temperature: averageOf(source, (entry) => entry?.temperature),
    humidity: averageOf(source, (entry) => entry?.humidity),
    rain: sumOf(source, (entry) => entry?.rain),
    feelsLike: averageOf(source, (entry) => entry?.feelsLike),
    windSpeed: averageOf(source, (entry) => entry?.windSpeed),
    pressure: averageOf(source, (entry) => entry?.pressure),
    cloudiness: averageOf(source, (entry) => entry?.cloudiness),
  };
}

function buildCellWeather(cell, currentPayload, historicalSummary) {
  const currentTemperature = currentPayload?.main?.temp ?? null;
  const currentHumidity = currentPayload?.main?.humidity ?? null;
  const currentRain = extractRain(currentPayload);
  const blendedTemperature = weightedAverage([currentTemperature, historicalSummary?.temperature], [0.6, 0.4]);
  const blendedHumidity = weightedAverage([currentHumidity, historicalSummary?.humidity], [0.6, 0.4]);
  const recentRainMm = currentRain + (historicalSummary?.rain ?? 0);
  const blendedFeelsLike = weightedAverage([currentPayload?.main?.feels_like ?? null, historicalSummary?.feelsLike], [0.6, 0.4]);
  const blendedWindSpeed = weightedAverage([currentPayload?.wind?.speed ?? null, historicalSummary?.windSpeed], [0.6, 0.4]);
  const blendedPressure = weightedAverage([currentPayload?.main?.pressure ?? null, historicalSummary?.pressure], [0.6, 0.4]);
  const blendedCloudiness = weightedAverage([currentPayload?.clouds?.all ?? null, historicalSummary?.cloudiness], [0.6, 0.4]);

  return {
    id: cell.id,
    temperature: blendedTemperature ?? currentTemperature,
    humidity: blendedHumidity ?? currentHumidity,
    rain: recentRainMm,
    currentTemperature,
    currentHumidity,
    currentRain,
    feelsLike: blendedFeelsLike,
    pressure: blendedPressure,
    windSpeed: blendedWindSpeed,
    cloudiness: blendedCloudiness,
    recentRainMm,
    historyAvailable: Boolean(historicalSummary),
  };
}

function buildAverages(cells) {
  if (cells.length === 0) {
    return null;
  }

  return {
    temperature: averageOf(cells, (cell) => cell.temperature),
    humidity: averageOf(cells, (cell) => cell.humidity),
    rain: averageOf(cells, (cell) => cell.rain),
    currentTemperature: averageOf(cells, (cell) => cell.currentTemperature),
    currentHumidity: averageOf(cells, (cell) => cell.currentHumidity),
    currentRain: averageOf(cells, (cell) => cell.currentRain),
    recentRainMm: averageOf(cells, (cell) => cell.recentRainMm),
    feelsLike: averageOf(cells, (cell) => cell.feelsLike),
    pressure: averageOf(cells, (cell) => cell.pressure),
    windSpeed: averageOf(cells, (cell) => cell.windSpeed),
    cloudiness: averageOf(cells, (cell) => cell.cloudiness),
  };
}

export async function fetchWeatherForCells(cells, apiKey, options = {}) {
  if (!apiKey) {
    throw new Error("Falta la API key de OpenWeather.");
  }

  const { onProgress, delayMs = REQUEST_DELAY_MS } = options;
  let historicalNotice = "";
  const responses = [];

  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    const [lat, lon] = cell.center;
    const currentPayload = await fetchCurrentWeather(lat, lon, apiKey);

    const historicalPayload = await fetchHistoricalRange(lat, lon).catch((error) => {
      if (!historicalNotice) {
        historicalNotice = error.message || "No fue posible cargar historico con Open-Meteo.";
      }
      return null;
    });

    const historicalSummary = historicalPayload ? summarizeHistoricalPayload(historicalPayload) : null;
    const nextCellWeather = buildCellWeather(cell, currentPayload, historicalSummary);
    responses.push(nextCellWeather);

    if (typeof onProgress === "function") {
      const validPartial = responses.filter((item) => item.temperature != null && item.humidity != null);
      onProgress({
        cells: [...responses],
        averages: buildAverages(validPartial),
        notice: historicalNotice,
        completed: responses.length,
        total: cells.length,
      });
    }

    if (index < cells.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  const valid = responses.filter((item) => item.temperature != null && item.humidity != null);

  return {
    cells: responses,
    averages: buildAverages(valid),
    notice: historicalNotice,
  };
}
