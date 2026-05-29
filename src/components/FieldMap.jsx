import { Fragment, useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { GeoJSON, MapContainer, Marker, Polygon, Popup, TileLayer, useMapEvents } from "react-leaflet";
import { fitPolygonBounds, variableColor } from "../utils/geo";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const DEFAULT_CENTER = [-34.6037, -58.3816];
const CROP_ICONS = {
  soy: "🌱",
  corn: "🌽",
  wheat: "🌾",
  sunflower: "🌻",
};

function createCellMarkerIcon(html, isSunMode) {
  return L.divIcon({
    className: isSunMode ? "sun-cell-marker-wrapper" : "crop-marker-wrapper",
    html: html,
    iconSize: isSunMode ? [84, 34] : [28, 28],
    iconAnchor: isSunMode ? [42, 17] : [14, 14],
  });
}

function DraftClickHandler({ enabled, onDraftCoordinatesChange, draftCoordinates }) {
  useMapEvents({
    click(event) {
      if (!enabled) {
        return;
      }

      const nextCoordinates = [...draftCoordinates, [event.latlng.lat, event.latlng.lng]];
      console.log("[MiCampo] Click en mapa para agregar punto", {
        lat: event.latlng.lat,
        lng: event.latlng.lng,
        nextTotalPoints: nextCoordinates.length,
      });
      onDraftCoordinatesChange(nextCoordinates);
    },
  });

  return null;
}

function MapViewport({ selectedField }) {
  const map = useMapEvents({});
  const lastFittedFieldIdRef = useRef(null);

  useEffect(() => {
    if (!selectedField?.coordinates || selectedField.coordinates.length < 3) {
      return;
    }

    if (lastFittedFieldIdRef.current === selectedField.id) {
      return;
    }

    fitPolygonBounds(map, selectedField.coordinates);
    lastFittedFieldIdRef.current = selectedField.id;
  }, [map, selectedField]);

  return null;
}

export function FieldMap({
  sunMode,
  draftCoordinates,
  draftName,
  draftMetrics,
  isDrawing,
  onDraftCoordinatesChange,
  onDraftNameChange,
  onRemoveDraftPoint,
  onStartDrawing,
  onCancelDrawing,
  onSaveDraft,
  selectedField,
  gridCells,
  weatherCells,
  selectedVariable,
  selectedWeatherView,
  cellAssignments,
  cellEconomicsMap,
  selectedCellIds,
  onToggleCellSelection,
}) {
  const weatherMap = new Map(weatherCells.map((cell) => [cell.id, cell]));
  const selectedCellSet = new Set(selectedCellIds);
  const activeVariableLabel =
    selectedVariable === "humidity" ? "Humedad" : selectedVariable === "rain" ? "Lluvia" : "Temperatura";
  const activeWeatherViewLabel = selectedWeatherView === "current" ? "Presente" : "Historico + presente";

  return (
    <div className="map-wrapper">
      <div className="map-topbar">
        <div className="map-toolbar">
          <div>
            <p className="section-tag">Mapa vivo</p>
            <h2>Vista operacional del lote</h2>
            <p>
              {isDrawing
                ? "Marca puntos para definir el poligono. Puedes eliminar un punto tocando su marcador."
                : "El mapa concentra el trabajo principal: selecciona celdas, asigna cultivo y valida el estado del lote."}
            </p>
          </div>

          <div className="map-actions">
            {!isDrawing ? (
              <button className="primary-button" type="button" onClick={onStartDrawing}>
                ✏️ Nuevo lote
              </button>
            ) : (
              <>
                <button className="ghost-button" type="button" onClick={onCancelDrawing}>
                  ❌ Cancelar
                </button>
                <button className="primary-button" type="button" onClick={onSaveDraft}>
                  💾 Guardar lote
                </button>
              </>
            )}
          </div>
        </div>

        <div className="map-insight-strip">
          <div className="map-insight-card">
            <span>Variable</span>
            <strong>{activeVariableLabel}</strong>
          </div>
          <div className="map-insight-card">
            <span>Vista</span>
            <strong>{activeWeatherViewLabel}</strong>
          </div>
          <div className="map-insight-card">
            <span>Celdas activas</span>
            <strong>{gridCells.length}</strong>
          </div>
          <div className="map-insight-card">
            <span>Seleccionadas</span>
            <strong>{selectedCellIds.length}</strong>
          </div>
        </div>

        {isDrawing ? (
          <div className="draft-panel">
            <label className="input-stack draft-name-field">
              <span className="field-label">Nombre del lote</span>
              <input
                className="text-input"
                type="text"
                placeholder="Ej: Lote Norte"
                value={draftName}
                onChange={(event) => onDraftNameChange(event.target.value)}
              />
            </label>

            <div className="draft-stats">
              <div className="stat-pill">
                <span>Puntos</span>
                <strong>{draftCoordinates.length}</strong>
              </div>
              <div className="stat-pill">
                <span>Superficie</span>
                <strong>{draftMetrics.hectares.toFixed(2)} ha</strong>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="map-canvas-shell">
        <MapContainer center={DEFAULT_CENTER} zoom={6} className="leaflet-map">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <DraftClickHandler
            enabled={isDrawing}
            draftCoordinates={draftCoordinates}
            onDraftCoordinatesChange={onDraftCoordinatesChange}
          />
          <MapViewport selectedField={selectedField} />

          {draftCoordinates.map((point, index) => (
            <Marker
              key={`draft-${point.join("-")}-${index}`}
              position={point}
              eventHandlers={{
                click() {
                  if (isDrawing) {
                    onRemoveDraftPoint(index);
                  }
                },
              }}
            >
              <Popup>Punto {index + 1} del borrador</Popup>
            </Marker>
          ))}

          {draftCoordinates.length >= 2 ? (
            <>
              {sunMode && (
                <Polygon positions={draftCoordinates} pathOptions={{ color: "#ffffff", weight: 10, fillOpacity: 0 }} />
              )}
              <Polygon
                positions={draftCoordinates}
                pathOptions={{
                  color: sunMode ? "#000000" : "#4b8b3b",
                  fillOpacity: sunMode ? 0.05 : 0.15,
                  weight: sunMode ? 5 : 3,
                  dashArray: "6 4",
                }}
              />
            </>
          ) : null}

          {selectedField ? (
            <>
              {sunMode && (
                <Polygon positions={selectedField.coordinates} pathOptions={{ color: "#ffffff", weight: 10, fillOpacity: 0 }} />
              )}
              <Polygon
                positions={selectedField.coordinates}
                pathOptions={{
                  color: sunMode ? "#000000" : "#d97706",
                  fillOpacity: sunMode ? 0.05 : 0.08,
                  weight: sunMode ? 5 : 3,
                }}
              />
            </>
          ) : null}

          {gridCells.map((cell) => {
            const weatherCell = weatherMap.get(cell.id);
            const assignment = cellAssignments?.[cell.id];
            const cellEconomics = cellEconomicsMap.get(cell.id);
            const fillColor = variableColor(selectedVariable, weatherCell, selectedWeatherView);
            const isSelected = selectedCellSet.has(cell.id);
            const cropEmoji = assignment?.cropKey ? CROP_ICONS[assignment.cropKey] ?? "📍" : null;

            // Lógica de datos de clima para Modo Solar
            const isCurrentView = selectedWeatherView === "current";
            const tempVal = weatherCell ? (isCurrentView ? weatherCell.currentTemperature : weatherCell.temperature) : null;
            const humVal = weatherCell ? (isCurrentView ? weatherCell.currentHumidity : weatherCell.humidity) : null;
            const rainVal = weatherCell ? (isCurrentView ? weatherCell.currentRain : weatherCell.rain) : null;

            let sunText = "";
            let isCritical = false;
            if (weatherCell) {
              if (selectedVariable === "humidity") {
                sunText = humVal != null ? `${Math.round(humVal)}%` : "";
                isCritical = humVal != null && humVal < 35;
              } else if (selectedVariable === "rain") {
                const mm = rainVal ?? 0;
                sunText = `${mm.toFixed(1)}m`;
                isCritical = mm < 2;
              } else {
                sunText = tempVal != null ? `${Math.round(tempVal)}°` : "";
                isCritical = tempVal != null && tempVal > 30;
              }
            }

            // Combinar emoji + lectura numérica de clima en Modo Solar
            let markerHtml = "";
            let hasMarker = false;

            if (sunMode) {
              const parts = [];
              if (cropEmoji) parts.push(cropEmoji);
              if (sunText) parts.push(sunText);
              if (isCritical) parts.push("⚠️");

              if (parts.length > 0) {
                hasMarker = true;
                markerHtml = `<div class="sun-cell-marker ${isSelected ? "selected" : ""}">${parts.join(" ")}</div>`;
              }
            } else if (cropEmoji) {
              hasMarker = true;
              markerHtml = `<div class="crop-marker ${isSelected ? "selected" : ""}">${cropEmoji}</div>`;
            }

            return (
              <Fragment key={cell.id}>
                <GeoJSON
                  data={cell.feature}
                  eventHandlers={{
                    click() {
                      console.log("[MiCampo] Toggle seleccion celda", {
                        cellId: cell.id,
                        cellIndex: cell.index,
                      });
                      onToggleCellSelection(cell.id);
                    },
                  }}
                  style={{
                    color: sunMode ? "#000000" : (isSelected ? "#111827" : assignment ? "#6d28d9" : "#254029"),
                    weight: sunMode ? (isSelected ? 5 : 2) : (isSelected ? 3 : 1),
                    fillColor,
                    fillOpacity: sunMode ? (weatherCell ? 0.7 : 0.2) : (weatherCell ? 0.55 : 0.18),
                    bubblingMouseEvents: false,
                  }}
                >
                  <Popup>
                    <div className="popup-stack">
                      <strong>Celda {cell.index + 1}</strong>
                      <span>Centro: {cell.center[0].toFixed(4)}, {cell.center[1].toFixed(4)}</span>
                      <span>Area aprox: {cell.areaHectares.toFixed(2)} ha</span>
                      <span>
                        Temp {selectedWeatherView === "current" ? "actual" : "integrada"}:{" "}
                        {(selectedWeatherView === "current" ? weatherCell?.currentTemperature : weatherCell?.temperature)?.toFixed(1) ?? "--"} C
                      </span>
                      <span>
                        Humedad {selectedWeatherView === "current" ? "actual" : "integrada"}:{" "}
                        {(selectedWeatherView === "current" ? weatherCell?.currentHumidity : weatherCell?.humidity)?.toFixed(0) ?? "--"}%
                      </span>
                      <span>
                        Lluvia {selectedWeatherView === "current" ? "actual" : "reciente"}:{" "}
                        {(selectedWeatherView === "current" ? weatherCell?.currentRain : weatherCell?.rain)?.toFixed(1) ?? 0} mm
                      </span>
                      <span>Cultivo: {cellEconomics?.cropLabel ?? "Sin asignar"}</span>
                      <span>Ingreso: {cellEconomics ? cellEconomics.revenue.toFixed(0) : "--"} USD</span>
                      <span>Costo: {cellEconomics ? cellEconomics.cost.toFixed(0) : "--"} USD</span>
                      <span>Rentabilidad: {cellEconomics ? cellEconomics.profitabilityPercent.toFixed(1) : "--"}%</span>
                    </div>
                  </Popup>
                </GeoJSON>

                {hasMarker ? (
                  <Marker
                    position={cell.center}
                    icon={createCellMarkerIcon(markerHtml, sunMode)}
                    eventHandlers={{
                      click() {
                        onToggleCellSelection(cell.id);
                      },
                    }}
                  >
                    <Popup>
                      <div className="popup-stack">
                        <strong>
                          {cropEmoji ? `${cropEmoji} ${cellEconomics?.cropLabel ?? "Cultivo"}` : "Celda " + (cell.index + 1)}
                        </strong>
                        <span>Celda {cell.index + 1}</span>
                        {weatherCell && (
                          <>
                            <span>Temperatura: {tempVal?.toFixed(1) ?? "--"} C</span>
                            <span>Humedad: {humVal?.toFixed(0) ?? "--"}%</span>
                            <span>Lluvia: {rainVal?.toFixed(1) ?? 0} mm</span>
                          </>
                        )}
                        <span>Ganancia: {cellEconomics ? cellEconomics.profit.toFixed(0) : "--"} USD</span>
                      </div>
                    </Popup>
                  </Marker>
                ) : null}
              </Fragment>
            );
          })}
        </MapContainer>

        {!selectedField && !isDrawing ? (
          <div className="map-empty-overlay">
            <p className="section-tag">🗺️ Primer paso</p>
            <h3>Crea o selecciona un lote para activar el analisis</h3>
            <p>El flujo parte desde el mapa. Dibuja un nuevo polígono o abre un lote guardado para ver celdas, clima y planes.</p>
          </div>
        ) : null}

        <div className="map-legend">
          <span className="legend-label">{activeVariableLabel}</span>
          <div className="legend-scale">
            <span className="legend-stop low" />
            <span className="legend-stop mid" />
            <span className="legend-stop high" />
          </div>
          <div className="legend-copy">
            <span>Suave</span>
            <span>Critico</span>
          </div>
        </div>
      </div>
    </div>
  );
}
