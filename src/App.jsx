import { useEffect, useMemo, useState } from "react";
import { AIPlansPanel } from "./components/AIPlansPanel";
import { CropEconomicsPanel } from "./components/CropEconomicsPanel";
import { FieldMap } from "./components/FieldMap";
import { WeatherSummary } from "./components/WeatherSummary";
import { computeFieldEconomics, DEFAULT_CROP_PROFILES } from "./services/economics";
import {
  buildFallbackPlans,
  buildPlanningPayload,
  computeCropPlanningMetrics,
  enrichPlanWithMetric,
  generateGeminiPlans,
} from "./services/plans";
import {
  GEMINI_KEY_STORAGE_KEY,
  WEATHER_KEY_STORAGE_KEY,
  loadCropProfiles,
  loadFields,
  saveCropProfiles,
  saveFields,
} from "./services/storage";
import { fetchWeatherForCells } from "./services/weather";
import { buildGridCells, computeFieldMetrics, normalizeCoordinates } from "./utils/geo";

const DEFAULT_VARIABLE = "temperature";
const MAX_WEATHER_CELLS = 24;
const DEFAULT_OPENWEATHER_API_KEY = import.meta.env.VITE_OPENWEATHER_API_KEY ?? "";
const DEFAULT_CROP_KEY = "soy";
const DEFAULT_GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY ?? "";

function formatMoney(value) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function getInitialFields() {
  return loadFields();
}

function getInitialCropProfiles() {
  return loadCropProfiles(DEFAULT_CROP_PROFILES);
}

function App() {
  const [fields, setFields] = useState(getInitialFields);
  const [selectedFieldId, setSelectedFieldId] = useState(() => getInitialFields()[0]?.id ?? null);
  const [draftName, setDraftName] = useState("");
  const [draftCoordinates, setDraftCoordinates] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSavingField, setIsSavingField] = useState(false);
  const [selectedVariable, setSelectedVariable] = useState(DEFAULT_VARIABLE);
  const [selectedWeatherView, setSelectedWeatherView] = useState("blended");
  const [selectedCropKey, setSelectedCropKey] = useState(DEFAULT_CROP_KEY);
  const [selectedCellIds, setSelectedCellIds] = useState([]);
  const [activeSideTab, setActiveSideTab] = useState("climate");
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isFieldMenuOpen, setIsFieldMenuOpen] = useState(false);
  const [cropProfiles, setCropProfiles] = useState(getInitialCropProfiles);
  const [weatherApiKey, setWeatherApiKey] = useState(
    () => window.localStorage.getItem(WEATHER_KEY_STORAGE_KEY) ?? DEFAULT_OPENWEATHER_API_KEY,
  );
  const [geminiApiKey, setGeminiApiKey] = useState(
    () => window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY) ?? DEFAULT_GEMINI_API_KEY,
  );
  const [planInputs, setPlanInputs] = useState({
    soilQuality: "medio",
    riskTolerance: "medio",
    hasIrrigation: false,
    comments: "",
  });
  const [plansState, setPlansState] = useState({
    loading: false,
    error: "",
    notice: "",
    plans: [],
  });
  const [weatherState, setWeatherState] = useState({
    cells: [],
    averages: null,
    loading: false,
    error: "",
    notice: "",
    progress: null,
    lastUpdated: null,
  });

  useEffect(() => {
    console.log("[MiCampo] Persistiendo campos en localStorage", {
      totalFields: fields.length,
      fieldNames: fields.map((field) => field.name),
    });
    saveFields(fields);
  }, [fields]);

  useEffect(() => {
    saveCropProfiles(cropProfiles);
  }, [cropProfiles]);

  useEffect(() => {
    window.localStorage.setItem(WEATHER_KEY_STORAGE_KEY, weatherApiKey);
  }, [weatherApiKey]);

  useEffect(() => {
    window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    setSelectedCellIds([]);
    setPlansState({
      loading: false,
      error: "",
      notice: "",
      plans: [],
    });
  }, [selectedFieldId]);

  const selectedField = useMemo(
    () => fields.find((field) => field.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const selectedFieldGrid = useMemo(() => {
    if (!selectedField) {
      return [];
    }

    return buildGridCells(selectedField.coordinates, MAX_WEATHER_CELLS);
  }, [selectedField]);

  const selectedFieldAssignments = selectedField?.cellAssignments ?? {};

  const fieldEconomics = useMemo(
    () => computeFieldEconomics(selectedFieldGrid, selectedFieldAssignments, cropProfiles),
    [cropProfiles, selectedFieldAssignments, selectedFieldGrid],
  );

  const cellEconomicsMap = useMemo(
    () => new Map(fieldEconomics.perCell.map((entry) => [entry.cell.id, entry.economics])),
    [fieldEconomics.perCell],
  );

  const cropPlanningMetrics = useMemo(() => {
    if (!selectedField || !weatherState.averages) {
      return [];
    }

    return computeCropPlanningMetrics(cropProfiles, selectedField.hectares, weatherState.averages, planInputs);
  }, [cropProfiles, planInputs, selectedField, weatherState.averages]);

  useEffect(() => {
    if (!selectedField || !weatherApiKey) {
      setWeatherState((current) => ({
        ...current,
        cells: [],
        averages: null,
        loading: false,
        error: weatherApiKey ? "" : "Ingresa tu API key de OpenWeather para cargar clima por celda.",
        notice: "",
        progress: null,
      }));
      return;
    }

    let cancelled = false;

    async function loadWeather() {
      setWeatherState((current) => ({
        ...current,
        cells: [],
        averages: null,
        loading: true,
        error: "",
        notice: "",
        progress: { completed: 0, total: selectedFieldGrid.length },
      }));

      try {
        const data = await fetchWeatherForCells(selectedFieldGrid, weatherApiKey, {
          onProgress(partialData) {
            if (cancelled) {
              return;
            }

            setWeatherState((current) => ({
              ...current,
              cells: partialData.cells,
              averages: partialData.averages,
              notice: partialData.notice ?? "",
              progress: {
                completed: partialData.completed,
                total: partialData.total,
              },
            }));
          },
        });

        if (cancelled) {
          return;
        }

        setWeatherState({
          cells: data.cells,
          averages: data.averages,
          loading: false,
          error: "",
          notice: data.notice ?? "",
          progress: null,
          lastUpdated: new Date().toISOString(),
        });
      } catch (error) {
        if (cancelled) {
          return;
        }

        setWeatherState({
          cells: [],
          averages: null,
          loading: false,
          error: error.message || "No se pudieron cargar los datos climaticos.",
          notice: "",
          progress: null,
          lastUpdated: null,
        });
      }
    }

    loadWeather();

    return () => {
      cancelled = true;
    };
  }, [selectedField, selectedFieldGrid, weatherApiKey]);

  function handleMapPointsChange(coordinates) {
    console.log("[MiCampo] Actualizacion de borrador", {
      totalPoints: coordinates.length,
      coordinates,
    });
    setDraftCoordinates(coordinates);
  }

  function handleSaveField() {
    const normalized = normalizeCoordinates(draftCoordinates);
    console.log("[MiCampo] Intento de guardar campo", {
      name: draftName,
      trimmedName: draftName.trim(),
      totalPoints: normalized.length,
      coordinates: normalized,
    });

    if (!draftName.trim() || normalized.length < 3) {
      console.warn("[MiCampo] Guardado cancelado por validacion", {
        hasName: Boolean(draftName.trim()),
        totalPoints: normalized.length,
        requiresAtLeast: 3,
      });
      return;
    }

    setIsSavingField(true);

    const metrics = computeFieldMetrics(normalized);
    const newField = {
      id: crypto.randomUUID(),
      name: draftName.trim(),
      coordinates: normalized,
      hectares: metrics.hectares,
      cellAssignments: {},
      createdAt: new Date().toISOString(),
    };

    console.log("[MiCampo] Campo listo para guardar", {
      field: newField,
      areaSquareMeters: metrics.areaSquareMeters,
    });

    setFields((current) => [newField, ...current]);
    setSelectedFieldId(newField.id);
    setDraftName("");
    setDraftCoordinates([]);
    setIsDrawing(false);
    setIsSavingField(false);

    console.log("[MiCampo] Campo guardado correctamente", {
      savedFieldId: newField.id,
      savedFieldName: newField.name,
    });
  }

  function handleDeleteField(fieldId) {
    console.log("[MiCampo] Eliminando campo", { fieldId });
    setFields((current) => {
      const filtered = current.filter((field) => field.id !== fieldId);
      if (selectedFieldId === fieldId) {
        setSelectedFieldId(filtered[0]?.id ?? null);
      }
      return filtered;
    });
    setIsFieldMenuOpen(false);
  }

  function handleSelectField(fieldId) {
    console.log("[MiCampo] Seleccionando campo", { fieldId });
    setSelectedFieldId(fieldId);
    setIsFieldMenuOpen(false);
  }

  async function handleRefreshWeather() {
    if (!selectedField || !weatherApiKey) {
      return;
    }

    setWeatherState((current) => ({
      ...current,
      cells: [],
      averages: null,
      loading: true,
      error: "",
      notice: "",
      progress: { completed: 0, total: selectedFieldGrid.length },
    }));

    try {
      const data = await fetchWeatherForCells(selectedFieldGrid, weatherApiKey, {
        onProgress(partialData) {
          setWeatherState((current) => ({
            ...current,
            cells: partialData.cells,
            averages: partialData.averages,
            notice: partialData.notice ?? "",
            progress: {
              completed: partialData.completed,
              total: partialData.total,
            },
          }));
        },
      });
      setWeatherState({
        cells: data.cells,
        averages: data.averages,
        loading: false,
        error: "",
        notice: data.notice ?? "",
        progress: null,
        lastUpdated: new Date().toISOString(),
      });
    } catch (error) {
      setWeatherState((current) => ({
        ...current,
        loading: false,
        error: error.message || "No se pudo refrescar el clima.",
        progress: null,
      }));
    }
  }

  function updateSelectedFieldAssignments(updater) {
    if (!selectedFieldId) {
      return;
    }

    setFields((current) =>
      current.map((field) => {
        if (field.id !== selectedFieldId) {
          return field;
        }

        const nextAssignments = updater(field.cellAssignments ?? {});
        return {
          ...field,
          cellAssignments: nextAssignments,
        };
      }),
    );
  }

  function handleToggleCellSelection(cellId) {
    setSelectedCellIds((current) =>
      current.includes(cellId) ? current.filter((value) => value !== cellId) : [...current, cellId],
    );
  }

  function handleProfileChange(cropKey, fieldName, rawValue) {
    const nextValue = Number(rawValue);
    setCropProfiles((current) => ({
      ...current,
      [cropKey]: {
        ...current[cropKey],
        [fieldName]: Number.isFinite(nextValue) ? nextValue : 0,
      },
    }));
  }

  function handleApplyCropToSelected() {
    if (selectedCellIds.length === 0) {
      return;
    }

    updateSelectedFieldAssignments((current) => {
      const next = { ...current };
      selectedCellIds.forEach((cellId) => {
        next[cellId] = { cropKey: selectedCropKey };
      });
      return next;
    });
  }

  function handleApplyCropToAll() {
    updateSelectedFieldAssignments((current) => {
      const next = { ...current };
      selectedFieldGrid.forEach((cell) => {
        next[cell.id] = { cropKey: selectedCropKey };
      });
      return next;
    });
  }

  function handleClearSelectedAssignments() {
    if (selectedCellIds.length === 0) {
      return;
    }

    updateSelectedFieldAssignments((current) => {
      const next = { ...current };
      selectedCellIds.forEach((cellId) => {
        delete next[cellId];
      });
      return next;
    });
  }

  function handleStartDrawing() {
    setIsDrawing(true);
    setDraftName("");
    setDraftCoordinates([]);
  }

  function handleCancelDrawing() {
    setIsDrawing(false);
    setDraftName("");
    setDraftCoordinates([]);
  }

  function handleRemoveDraftPoint(index) {
    setDraftCoordinates((current) => current.filter((_, pointIndex) => pointIndex !== index));
  }

  function handlePlanInputChange(fieldName, value) {
    setPlanInputs((current) => ({
      ...current,
      [fieldName]: value,
    }));
  }

  async function handleGeneratePlans() {
    if (!selectedField || !weatherState.averages) {
      return;
    }

    const payload = buildPlanningPayload(selectedField, weatherState.averages, planInputs, cropPlanningMetrics);
    const fallbackPlans = buildFallbackPlans(cropPlanningMetrics, planInputs);

    setPlansState({
      loading: true,
      error: "",
      notice: "",
      plans: [],
    });

    if (!geminiApiKey) {
      setPlansState({
        loading: false,
        error: "",
        notice: "No hay API key de Gemini. Se muestran planes de respaldo calculados localmente.",
        plans: fallbackPlans,
      });
      return;
    }

    try {
      const aiPlans = await generateGeminiPlans(geminiApiKey, payload);
      const enriched = aiPlans.map((plan) => enrichPlanWithMetric(plan, cropPlanningMetrics));
      setPlansState({
        loading: false,
        error: "",
        notice: "Planes generados con Gemini usando metricas calculadas localmente.",
        plans: enriched,
      });
    } catch (error) {
      setPlansState({
        loading: false,
        error: error.message || "No se pudieron generar planes con Gemini.",
        notice: "Se muestran planes de respaldo calculados localmente.",
        plans: fallbackPlans,
      });
    }
  }

  const draftMetrics = useMemo(() => computeFieldMetrics(draftCoordinates), [draftCoordinates]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <p className="eyebrow">MiCampo</p>
          <h1>Mapa primero, decisiones rapido</h1>
          <p className="lede">
            Dibuja lotes, asigna cultivos por hectarea y revisa clima y rentabilidad sin perder de vista el mapa.
          </p>
        </div>

        <div className="metric-ribbon">
          <article className="hero-metric">
            <span>Campos</span>
            <strong>{fields.length}</strong>
          </article>
          <article className="hero-metric hero-metric-menu">
            <span>Campo activo</span>
            <button className="metric-trigger" type="button" onClick={() => setIsFieldMenuOpen((current) => !current)}>
              {selectedField?.name ?? "Sin seleccionar"}
            </button>
            {isFieldMenuOpen ? (
              <div className="floating-menu">
                {fields.length === 0 ? (
                  <div className="floating-menu-empty">No hay lotes guardados.</div>
                ) : (
                  fields.map((field) => (
                    <div key={field.id} className="floating-menu-row">
                      <button className="floating-menu-select" type="button" onClick={() => handleSelectField(field.id)}>
                        <strong>{field.name}</strong>
                        <span>{field.hectares.toFixed(2)} ha</span>
                      </button>
                      <button className="floating-menu-delete" type="button" onClick={() => handleDeleteField(field.id)}>
                        Eliminar
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </article>
          <article className="hero-metric">
            <span>Rentabilidad total</span>
            <strong>{selectedField ? `${fieldEconomics.totals.profitabilityPercent.toFixed(1)} %` : "--"}</strong>
          </article>
          <article className="hero-metric">
            <span>Ganancia estimada</span>
            <strong>{selectedField ? formatMoney(fieldEconomics.totals.profit) : "--"}</strong>
          </article>
        </div>

        <div className="settings-corner">
          <button className="gear-button" type="button" onClick={() => setIsConfigOpen((current) => !current)}>
            ⚙
          </button>
          {isConfigOpen ? (
            <div className="settings-panel">
              <p className="section-tag">Ajustes</p>
              <label className="input-stack">
                <span className="field-label">API key OpenWeather</span>
                <input
                  id="api-key"
                  className="text-input"
                  type="password"
                  placeholder="Pega tu API key"
                  value={weatherApiKey}
                  onChange={(event) => setWeatherApiKey(event.target.value)}
                />
              </label>
              <label className="input-stack">
                <span className="field-label">API key Gemini</span>
                <input
                  className="text-input"
                  type="password"
                  placeholder="Pega tu API key de Gemini"
                  value={geminiApiKey}
                  onChange={(event) => setGeminiApiKey(event.target.value)}
                />
              </label>
              <p className="helper-text">Se guarda localmente y solo se usa para consultar el clima.</p>
            </div>
          ) : null}
        </div>
      </header>

      <div className="workspace-grid">
        <main className="workspace-main">
          <FieldMap
            draftCoordinates={draftCoordinates}
            draftName={draftName}
            draftMetrics={draftMetrics}
            isDrawing={isDrawing}
            onDraftCoordinatesChange={handleMapPointsChange}
            onDraftNameChange={setDraftName}
            onRemoveDraftPoint={handleRemoveDraftPoint}
            onStartDrawing={handleStartDrawing}
            onCancelDrawing={handleCancelDrawing}
            onSaveDraft={handleSaveField}
            selectedField={selectedField}
            gridCells={selectedFieldGrid}
            weatherCells={weatherState.cells}
            selectedVariable={selectedVariable}
            selectedWeatherView={selectedWeatherView}
            cellAssignments={selectedFieldAssignments}
            cellEconomicsMap={cellEconomicsMap}
            selectedCellIds={selectedCellIds}
            onToggleCellSelection={handleToggleCellSelection}
          />
        </main>

        <aside className="side-panel">
          <div className="tab-switcher">
            <button
              className={`tab-button ${activeSideTab === "climate" ? "active" : ""}`}
              type="button"
              onClick={() => setActiveSideTab("climate")}
            >
              Clima
            </button>
            <button
              className={`tab-button ${activeSideTab === "economics" ? "active" : ""}`}
              type="button"
              onClick={() => setActiveSideTab("economics")}
            >
              Economico
            </button>
            <button
              className={`tab-button ${activeSideTab === "plans" ? "active" : ""}`}
              type="button"
              onClick={() => setActiveSideTab("plans")}
            >
              Planes
            </button>
          </div>

          {activeSideTab === "climate" ? (
            <WeatherSummary
              selectedField={selectedField}
              weatherState={weatherState}
              selectedVariable={selectedVariable}
              selectedWeatherView={selectedWeatherView}
              onVariableChange={setSelectedVariable}
              onWeatherViewChange={setSelectedWeatherView}
              onRefresh={handleRefreshWeather}
            />
          ) : null}

          {activeSideTab === "economics" ? (
            <CropEconomicsPanel
              selectedField={selectedField}
              selectedCellIds={selectedCellIds}
              cropProfiles={cropProfiles}
              selectedCropKey={selectedCropKey}
              onSelectedCropKeyChange={setSelectedCropKey}
              onProfileChange={handleProfileChange}
              onApplyToSelected={handleApplyCropToSelected}
              onApplyToAll={handleApplyCropToAll}
              onClearSelectedAssignments={handleClearSelectedAssignments}
              fieldEconomics={fieldEconomics}
            />
          ) : null}

          {activeSideTab === "plans" ? (
            <AIPlansPanel
              selectedField={selectedField}
              userInputs={planInputs}
              onUserInputsChange={handlePlanInputChange}
              onGeneratePlans={handleGeneratePlans}
              plansState={plansState}
            />
          ) : null}
        </aside>
      </div>
    </div>
  );
}

export default App;
