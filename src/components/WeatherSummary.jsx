const VARIABLE_OPTIONS = [
  { value: "temperature", label: "Temperatura" },
  { value: "humidity", label: "Humedad" },
  { value: "rain", label: "Lluvia reciente" },
];

function formatValue(value, suffix, digits = 1) {
  if (value == null) {
    return "--";
  }

  return `${value.toFixed(digits)} ${suffix}`;
}

function resolveCondition(averages) {
  if (!averages) {
    return "Sin datos";
  }

  if (averages.temperature >= 18 && averages.temperature <= 28 && averages.humidity >= 45 && averages.humidity <= 75) {
    return "Condiciones favorables";
  }

  if (averages.temperature > 32 || averages.humidity < 30 || averages.recentRainMm < 3) {
    return "Estres potencial";
  }

  return "Condicion intermedia";
}

export function WeatherSummary({
  selectedField,
  weatherState,
  selectedVariable,
  selectedWeatherView,
  onVariableChange,
  onWeatherViewChange,
  onRefresh,
}) {
  const isCurrentView = selectedWeatherView === "current";
  const primaryTemperature = isCurrentView ? weatherState.averages?.currentTemperature : weatherState.averages?.temperature;
  const primaryHumidity = isCurrentView ? weatherState.averages?.currentHumidity : weatherState.averages?.humidity;
  const primaryRain = isCurrentView ? weatherState.averages?.currentRain : weatherState.averages?.recentRainMm;

  return (
    <section className="panel panel-priority">
      <div className="panel-header">
        <div>
          <p className="section-tag">Analisis</p>
          <h2>Resumen climatico</h2>
        </div>
      </div>

      {!selectedField ? (
        <div className="empty-state">
          <p>Selecciona un campo para ver la grilla y los datos climaticos.</p>
        </div>
      ) : (
        <>
          <div className="selector-row">
            <select className="select-input" value={selectedVariable} onChange={(event) => onVariableChange(event.target.value)}>
              {VARIABLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select className="select-input" value={selectedWeatherView} onChange={(event) => onWeatherViewChange(event.target.value)}>
              <option value="current">Presente</option>
              <option value="blended">Historico + presente</option>
            </select>
          </div>

          <div className="selector-row">
            <button className="primary-button secondary" type="button" onClick={onRefresh} disabled={weatherState.loading}>
              {weatherState.loading ? "Cargando..." : "Refrescar"}
            </button>
          </div>

          <div className="summary-grid">
            <div className="summary-card">
              <span>{isCurrentView ? "Temperatura actual" : "Temperatura integrada"}</span>
              <strong>{formatValue(primaryTemperature, "C")}</strong>
            </div>
            <div className="summary-card">
              <span>{isCurrentView ? "Humedad actual" : "Humedad integrada"}</span>
              <strong>{formatValue(primaryHumidity, "%", 0)}</strong>
            </div>
            <div className="summary-card">
              <span>{isCurrentView ? "Lluvia actual" : "Lluvia reciente"}</span>
              <strong>{formatValue(primaryRain, "mm")}</strong>
            </div>
            <div className="summary-card">
              <span>Condicion general</span>
              <strong>
                {resolveCondition({
                  ...weatherState.averages,
                  temperature: primaryTemperature,
                  humidity: primaryHumidity,
                  recentRainMm: primaryRain,
                })}
              </strong>
            </div>
          </div>

          <details className="accordion-panel" open>
            <summary>
              Mas metricas del clima
              <span>Presente + historico cercano</span>
            </summary>
            <div className="cell-list">
              <div className="summary-grid">
                <div className="summary-card">
                  <span>Temperatura actual promedio</span>
                  <strong>{formatValue(weatherState.averages?.currentTemperature, "C")}</strong>
                </div>
                <div className="summary-card">
                  <span>Humedad actual promedio</span>
                  <strong>{formatValue(weatherState.averages?.currentHumidity, "%", 0)}</strong>
                </div>
                <div className="summary-card">
                  <span>Lluvia actual promedio</span>
                  <strong>{formatValue(weatherState.averages?.currentRain, "mm")}</strong>
                </div>
                <div className="summary-card">
                  <span>Sensacion termica</span>
                  <strong>{formatValue(weatherState.averages?.feelsLike, "C")}</strong>
                </div>
                <div className="summary-card">
                  <span>Viento promedio</span>
                  <strong>{formatValue(weatherState.averages?.windSpeed, "m/s")}</strong>
                </div>
                <div className="summary-card">
                  <span>Presion promedio</span>
                  <strong>{formatValue(weatherState.averages?.pressure, "hPa", 0)}</strong>
                </div>
                <div className="summary-card">
                  <span>Nubosidad promedio</span>
                  <strong>{formatValue(weatherState.averages?.cloudiness, "%", 0)}</strong>
                </div>
              </div>
            </div>
          </details>

          <div className="status-box">
            <span>Superficie: {selectedField.hectares.toFixed(2)} ha</span>
            <span>Celdas analizadas: {weatherState.cells.length}</span>
            <span>
              Progreso:{" "}
              {weatherState.progress ? `${weatherState.progress.completed}/${weatherState.progress.total}` : "Completo"}
            </span>
            <span>Actualizacion: {weatherState.lastUpdated ? new Date(weatherState.lastUpdated).toLocaleString() : "--"}</span>
          </div>

          {weatherState.notice ? <p className="helper-text">{weatherState.notice}</p> : null}
          {weatherState.error ? <p className="error-text">{weatherState.error}</p> : null}
        </>
      )}
    </section>
  );
}
