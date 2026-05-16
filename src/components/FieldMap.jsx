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

function createCropIcon(emoji, isSelected) {
  return L.divIcon({
    className: "crop-marker-wrapper",
    html: `<div class="crop-marker ${isSelected ? "selected" : ""}">${emoji}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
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

  return (
    <div className="map-wrapper">
      <div className="map-toolbar">
        <div>
          <h2>Mapa del campo</h2>
          <p>
            {isDrawing
              ? "Haz clic para crear el lote. Puedes borrar un punto tocando su marcador."
              : "Selecciona celdas para asignar cultivo o inicia un nuevo lote desde aqui."}
          </p>
        </div>

        <div className="map-actions">
          {!isDrawing ? (
            <button className="primary-button" type="button" onClick={onStartDrawing}>
              Nuevo lote
            </button>
          ) : (
            <>
              <button className="ghost-button" type="button" onClick={onCancelDrawing}>
                Cancelar
              </button>
              <button className="primary-button" type="button" onClick={onSaveDraft}>
                Guardar lote
              </button>
            </>
          )}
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
          <Polygon positions={draftCoordinates} pathOptions={{ color: "#4b8b3b", fillOpacity: 0.15, dashArray: "6 4" }} />
        ) : null}

        {selectedField ? (
          <Polygon positions={selectedField.coordinates} pathOptions={{ color: "#d97706", fillOpacity: 0.08, weight: 3 }} />
        ) : null}

        {gridCells.map((cell) => {
          const weatherCell = weatherMap.get(cell.id);
          const assignment = cellAssignments?.[cell.id];
          const cellEconomics = cellEconomicsMap.get(cell.id);
          const fillColor = variableColor(selectedVariable, weatherCell, selectedWeatherView);
          const isSelected = selectedCellSet.has(cell.id);
          const cropEmoji = assignment?.cropKey ? CROP_ICONS[assignment.cropKey] ?? "📍" : null;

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
                  color: isSelected ? "#111827" : assignment ? "#6d28d9" : "#254029",
                  weight: isSelected ? 3 : 1,
                  fillColor,
                  fillOpacity: weatherCell ? 0.55 : 0.18,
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
                    <span>Temp actual: {weatherCell?.currentTemperature?.toFixed(1) ?? "--"} C</span>
                    <span>Cultivo: {cellEconomics?.cropLabel ?? "Sin asignar"}</span>
                    <span>Ingreso: {cellEconomics ? cellEconomics.revenue.toFixed(0) : "--"} USD</span>
                    <span>Costo: {cellEconomics ? cellEconomics.cost.toFixed(0) : "--"} USD</span>
                    <span>Rentabilidad: {cellEconomics ? cellEconomics.profitabilityPercent.toFixed(1) : "--"}%</span>
                  </div>
                </Popup>
              </GeoJSON>

              {cropEmoji ? (
                <Marker
                  position={cell.center}
                  icon={createCropIcon(cropEmoji, isSelected)}
                  eventHandlers={{
                    click() {
                      onToggleCellSelection(cell.id);
                    },
                  }}
                >
                  <Popup>
                    <div className="popup-stack">
                      <strong>
                        {cropEmoji} {cellEconomics?.cropLabel ?? "Cultivo"}
                      </strong>
                      <span>Celda {cell.index + 1}</span>
                      <span>Ganancia: {cellEconomics ? cellEconomics.profit.toFixed(0) : "--"} USD</span>
                    </div>
                  </Popup>
                </Marker>
              ) : null}
            </Fragment>
          );
        })}
      </MapContainer>
    </div>
  );
}
