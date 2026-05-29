import { useEffect, useMemo, useState } from "react";
import { AIPlansPanel } from "./components/AIPlansPanel";
import { CropEconomicsPanel } from "./components/CropEconomicsPanel";
import { FieldMap } from "./components/FieldMap";
import { WeatherSummary } from "./components/WeatherSummary";
import bannerImage from "./assets/banner-micampo.png";
import splashBannerImage from "./assets/banner-micampo-logo.png";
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
const SPLASH_EXIT_DURATION_MS = 900;

function formatMoney(value) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function formatShortDate(value) {
  if (!value) {
    return "--";
  }

  return new Date(value).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitialFields() {
  return loadFields();
}

function getInitialCropProfiles() {
  return loadCropProfiles(DEFAULT_CROP_PROFILES);
}

function App() {
  const [fields, setFields] = useState(getInitialFields);
  const [sunMode, setSunMode] = useState(() => window.localStorage.getItem("sunMode") === "true");
  const [selectedFieldId, setSelectedFieldId] = useState(() => getInitialFields()[0]?.id ?? null);
  const [draftName, setDraftName] = useState("");
  const [draftCoordinates, setDraftCoordinates] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSavingField, setIsSavingField] = useState(false);
  const [selectedVariable, setSelectedVariable] = useState(DEFAULT_VARIABLE);
  const [selectedWeatherView, setSelectedWeatherView] = useState("blended");
  const [selectedCropKey, setSelectedCropKey] = useState(DEFAULT_CROP_KEY);
  const [selectedCellIds, setSelectedCellIds] = useState([]);
  const [activeSideTab, setActiveSideTab] = useState(() => window.innerWidth < 768 ? "map" : "climate");
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isFieldMenuOpen, setIsFieldMenuOpen] = useState(false);
  const [splashStage, setSplashStage] = useState("visible");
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
    window.localStorage.setItem("sunMode", sunMode ? "true" : "false");
  }, [sunMode]);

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

  function handleDismissSplash() {
    if (splashStage !== "visible") {
      return;
    }

    setSplashStage("exiting");
    window.setTimeout(() => {
      setSplashStage("hidden");
    }, SPLASH_EXIT_DURATION_MS);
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
  const assignedCoveragePercent = selectedField
    ? (fieldEconomics.totals.assignedHectares / Math.max(selectedField.hectares, 0.0001)) * 100
    : 0;
  const activeClimateCondition = weatherState.averages
    ? selectedWeatherView === "current"
      ? `${Math.round(weatherState.averages.currentTemperature ?? 0)} C`
      : `${Math.round(weatherState.averages.temperature ?? 0)} C`
    : "--";
  const planStatusLabel = plansState.loading
    ? "Analizando"
    : plansState.plans.length > 0
      ? `${plansState.plans.length} planes`
      : "Sin planes";

  return (
    <>
      {splashStage !== "hidden" ? (
        <div
          className={`splash-screen ${splashStage === "exiting" ? "is-exiting" : ""}`}
          role="button"
          tabIndex={0}
          onClick={handleDismissSplash}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              handleDismissSplash();
            }
          }}
          style={{ "--splash-banner": `url(${splashBannerImage})` }}
        >
          <div className="splash-screen__content">
            <p className="splash-screen__copy">
              Clima, lotes y rentabilidad en una sola experiencia visual.
            </p>
            <span className="splash-screen__hint">👆 Tocar para entrar</span>
          </div>
        </div>
      ) : null}

      <div className={`app-shell ${splashStage !== "hidden" ? "app-shell--behind-splash" : "app-shell--ready"} ${sunMode ? "sun-mode" : ""} active-tab-${activeSideTab}`}>

      {/* HEADER: compacto en tableta, completo en desktop */}
      <header className="app-header">
        <div className="brand-block" style={{ "--brand-banner": `url(${bannerImage})` }}>
          <div className="brand-header-row">
            <div className="brand-inline">
              <div className="brand-copy">
                <p className="eyebrow">MiCampo Workspace</p>
                <h1>Una consola visual para gestionar clima, cultivo y rentabilidad en un mismo lugar.</h1>
                <p className="lede">
                  El mapa lidera la experiencia y el analisis acompana con contexto, decisiones y planes accionables.
                </p>
              </div>
            </div>

            <div className="header-tools">
              <div className="header-actions">
                <button
                  className={`sun-mode-button ${sunMode ? "active" : ""}`}
                  type="button"
                  onClick={() => setSunMode((current) => !current)}
                  aria-label="Alternar Modo Campo"
                >
                  <span>{sunMode ? "☀️" : "🌤️"}</span>
                  <span className="sun-mode-button__label">{sunMode ? "Modo Campo: ON" : "Modo Campo"}</span>
                </button>
                <button className="gear-button" type="button" onClick={() => setIsConfigOpen((current) => !current)} aria-label="Abrir ajustes">
                  <span aria-hidden="true">⚙</span>
                  <span className="gear-button__label">Ajustes</span>
                </button>
              </div>
            </div>
          </div>

          <div className="metric-ribbon">
            <article className="hero-metric">
              <span>Lotes cargados</span>
              <strong>{fields.length}</strong>
            </article>
            <article className="hero-metric">
              <span>Clima activo</span>
              <strong>{activeClimateCondition}</strong>
            </article>
            <article className="hero-metric">
              <span>Superficie asignada</span>
              <strong>{selectedField ? `${assignedCoveragePercent.toFixed(0)} %` : "--"}</strong>
            </article>
            <article className="hero-metric">
              <span>Planes IA</span>
              <strong>{planStatusLabel}</strong>
            </article>
          </div>
        </div>

        {isConfigOpen ? (
          <div className="settings-panel settings-dock">
            <div className="settings-header">
              <div>
                <p className="section-tag">⚙ Ajustes</p>
                <h2>Claves y servicios</h2>
              </div>
              <button className="settings-close-btn" type="button" onClick={() => setIsConfigOpen(false)}>
                ✕ Cerrar
              </button>
            </div>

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

            <div className="settings-meta">
              <span>OpenWeather: {weatherApiKey ? "✅ configurada" : "⏳ pendiente"}</span>
              <span>Gemini: {geminiApiKey ? "✅ configurada" : "⏳ pendiente"}</span>
              <span>Persistencia: localStorage</span>
            </div>
            <p className="helper-text">Las claves se guardan localmente en este navegador y pueden cambiarse cuando quieras.</p>
          </div>
        ) : null}
      </header>

      {/* Selector de Lote para Celulares (Mobile only) */}
      <div className="mobile-field-selector-container">
        <p className="section-tag">🌾 Lote activo</p>
        <button
          className="side-panel-field-trigger mobile-field-trigger"
          type="button"
          onClick={() => setIsFieldMenuOpen((current) => !current)}
        >
          <span>{selectedField?.name ?? "Selecciona un lote"}</span>
          <strong>{selectedField ? `${selectedField.hectares.toFixed(2)} ha · ${selectedFieldGrid.length} celdas` : "Tocar para elegir un lote"}</strong>
        </button>
        {isFieldMenuOpen ? (
          <div className="floating-menu mobile-field-menu">
            {fields.length === 0 ? (
              <div className="floating-menu-empty">No hay lotes guardados aún.</div>
            ) : (
              fields.map((field) => (
                <div key={field.id} className="floating-menu-row">
                  <button className="floating-menu-select" type="button" onClick={() => handleSelectField(field.id)}>
                    <strong>📍 {field.name}</strong>
                    <span>{field.hectares.toFixed(2)} ha</span>
                  </button>
                  <button className="floating-menu-delete" type="button" onClick={() => handleDeleteField(field.id)}>
                    🗑️ Borrar
                  </button>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>

      {/* Barra de navegación de Pestañas para Celulares (Mobile only, arriba del todo) */}
      <div className="mobile-tab-switcher-container">
        <div className="tab-switcher mobile-nav-tabs">
          <button
            className={`tab-button ${activeSideTab === "map" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveSideTab("map")}
          >
            🗺️ Mapa
          </button>
          <button
            className={`tab-button ${activeSideTab === "climate" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveSideTab("climate")}
          >
            🌤️ Clima
          </button>
          <button
            className={`tab-button ${activeSideTab === "economics" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveSideTab("economics")}
          >
            💰 Economía
          </button>
          <button
            className={`tab-button ${activeSideTab === "plans" ? "active" : ""}`}
            type="button"
            onClick={() => setActiveSideTab("plans")}
          >
            🤖 Planes IA
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        <main className="workspace-main">
          <section className="overview-strip">
            <article className="overview-card emphasis">
              <span className="overview-label">Rentabilidad estimada</span>
              <strong>{selectedField ? formatMoney(fieldEconomics.totals.profit) : "--"}</strong>
              <p>{selectedField ? `${fieldEconomics.totals.profitabilityPercent.toFixed(1)} % de margen total` : "Selecciona un lote para ver el potencial economico."}</p>
            </article>

            <article className="overview-card">
              <span className="overview-label">Cobertura del lote</span>
              <strong>{selectedField ? `${fieldEconomics.totals.assignedHectares.toFixed(2)} ha` : "--"}</strong>
              <p>{selectedField ? `${fieldEconomics.totals.assignedCells} celdas con cultivo asignado` : "Todavia no hay celdas activas."}</p>
            </article>

            <article className="overview-card">
              <span className="overview-label">Ultima actualizacion</span>
              <strong>{formatShortDate(weatherState.lastUpdated)}</strong>
              <p>{weatherState.loading ? "Consultando clima por celda..." : weatherState.notice || "Datos sincronizados con el analisis actual."}</p>
            </article>
          </section>

          <FieldMap
            sunMode={sunMode}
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
          <div className="side-panel-surface">
            <div className="side-panel-head">
              <div className="side-panel-selector">
                <p className="section-tag">🌾 Lote activo</p>
                <button
                  className="side-panel-field-trigger"
                  type="button"
                  onClick={() => setIsFieldMenuOpen((current) => !current)}
                >
                  <span>{selectedField?.name ?? "Selecciona un lote"}</span>
                  <strong>{selectedField ? `${selectedField.hectares.toFixed(2)} ha · ${selectedFieldGrid.length} celdas` : "Tocar para abrir lotes guardados"}</strong>
                </button>
                {isFieldMenuOpen ? (
                  <div className="floating-menu side-panel-menu">
                    {fields.length === 0 ? (
                      <div className="floating-menu-empty">No hay lotes guardados aún.</div>
                    ) : (
                      fields.map((field) => (
                        <div key={field.id} className="floating-menu-row">
                          <button className="floating-menu-select" type="button" onClick={() => handleSelectField(field.id)}>
                            <strong>📍 {field.name}</strong>
                            <span>{field.hectares.toFixed(2)} ha</span>
                          </button>
                          <button className="floating-menu-delete" type="button" onClick={() => handleDeleteField(field.id)}>
                            🗑️ Borrar
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
              <span className="side-panel-badge">{selectedField ? `${selectedField.hectares.toFixed(2)} ha` : "Sin lote"}</span>
            </div>

            {/* Pestañas de navegación — en tableta/celular se convierten en barra inferior */}
            <div className="tab-switcher tablet-nav-tabs">
              <button
                className={`tab-button mobile-map-tab-btn ${activeSideTab === "map" ? "active" : ""}`}
                type="button"
                onClick={() => setActiveSideTab("map")}
              >
                🗺️ Mapa
              </button>
              <button
                className={`tab-button ${activeSideTab === "climate" ? "active" : ""}`}
                type="button"
                onClick={() => setActiveSideTab("climate")}
              >
                🌤️ Clima
              </button>
              <button
                className={`tab-button ${activeSideTab === "economics" ? "active" : ""}`}
                type="button"
                onClick={() => setActiveSideTab("economics")}
              >
                💰 Economía
              </button>
              <button
                className={`tab-button ${activeSideTab === "plans" ? "active" : ""}`}
                type="button"
                onClick={() => setActiveSideTab("plans")}
              >
                🤖 Planes IA
              </button>
            </div>

            <div className="inspector-highlights">
              <div className="inspector-pill">
                <span>🌡️ Clima</span>
                <strong>{weatherState.cells.length} celdas</strong>
              </div>
              <div className="inspector-pill">
                <span>💵 Ingreso</span>
                <strong>{selectedField ? formatMoney(fieldEconomics.totals.revenue) : "--"}</strong>
              </div>
              <div className="inspector-pill">
                <span>🤖 IA</span>
                <strong>{planStatusLabel}</strong>
              </div>
            </div>

            <div className="side-panel-body">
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
            </div>
          </div>
        </aside>
      </div>
      </div>
    </>
  );
}

export default App;

