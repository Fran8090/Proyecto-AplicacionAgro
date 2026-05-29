import { useEffect, useState } from "react";

function formatMoney(value) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function formatPercent(value) {
  return `${(value ?? 0).toFixed(1)} %`;
}

export function AIPlansPanel({
  selectedField,
  userInputs,
  onUserInputsChange,
  onGeneratePlans,
  plansState,
}) {
  const [currentPlanIndex, setCurrentPlanIndex] = useState(0);
  const currentPlan = plansState.plans[currentPlanIndex] ?? null;

  useEffect(() => {
    setCurrentPlanIndex(0);
  }, [plansState.plans]);

  function handlePreviousPlan() {
    setCurrentPlanIndex((current) => (current === 0 ? plansState.plans.length - 1 : current - 1));
  }

  function handleNextPlan() {
    setCurrentPlanIndex((current) => (current === plansState.plans.length - 1 ? 0 : current + 1));
  }

  return (
    <section className="panel panel-embedded">
      <div className="panel-header">
        <div>
          <p className="section-tag">IA</p>
          <h2>Planes de cultivo guiados</h2>
        </div>
      </div>

      {!selectedField ? (
        <div className="empty-state">
          <p>Selecciona un campo para generar planes con IA.</p>
        </div>
      ) : (
        <>
          <div className="feature-hero plans-hero">
            <div>
              <span className="feature-kicker">Asistente estrategico</span>
              <strong>{plansState.plans.length > 0 ? "Planes listos" : "Preparar escenario"}</strong>
              <p>
                Define el contexto del lote y deja que la IA proponga una estrategia conservadora, balanceada y agresiva.
              </p>
            </div>
            <div className="feature-hero-meta">
              <span>{plansState.loading ? "Generando..." : `${plansState.plans.length} planes disponibles`}</span>
              <span>{selectedField.hectares.toFixed(2)} ha en analisis</span>
            </div>
          </div>

          <div className="control-surface">
            <div className="summary-grid">
              <label className="input-stack">
                <span className="field-label">Tipo de suelo</span>
                <select
                  className="select-input"
                  value={userInputs.soilQuality}
                  onChange={(event) => onUserInputsChange("soilQuality", event.target.value)}
                >
                  <option value="bajo">Bajo</option>
                  <option value="medio">Medio</option>
                  <option value="alto">Alto</option>
                </select>
              </label>

              <label className="input-stack">
                <span className="field-label">Tolerancia al riesgo</span>
                <select
                  className="select-input"
                  value={userInputs.riskTolerance}
                  onChange={(event) => onUserInputsChange("riskTolerance", event.target.value)}
                >
                  <option value="bajo">Bajo</option>
                  <option value="medio">Medio</option>
                  <option value="alto">Alto</option>
                </select>
              </label>

              <label className="input-stack">
                <span className="field-label">Acceso a riego</span>
                <select
                  className="select-input"
                  value={userInputs.hasIrrigation ? "si" : "no"}
                  onChange={(event) => onUserInputsChange("hasIrrigation", event.target.value === "si")}
                >
                  <option value="si">Si</option>
                  <option value="no">No</option>
                </select>
              </label>

              <label className="input-stack">
                <span className="field-label">Comentario libre</span>
                <textarea
                  className="text-input textarea-input"
                  rows="4"
                  value={userInputs.comments}
                  onChange={(event) => onUserInputsChange("comments", event.target.value)}
                  placeholder="Ej: prefiero algo seguro y con menores costos de implantacion"
                />
              </label>
            </div>

            <div className="button-row">
              <button className="primary-button" type="button" onClick={onGeneratePlans} disabled={plansState.loading}>
                {plansState.loading ? "⏳ Generando planes..." : "🤖 Generar planes"}
              </button>
            </div>
          </div>

          {plansState.notice ? <p className="helper-text">{plansState.notice}</p> : null}
          {plansState.error ? <p className="error-text">{plansState.error}</p> : null}

          {currentPlan ? (
            <div className="plan-carousel">
              <button className="carousel-button" type="button" onClick={handlePreviousPlan} aria-label="Plan anterior">
                ◄ Ant.
              </button>

              <article className={`plan-card ${currentPlan.color}`}>
                <div className="plan-card-header">
                  <div className="plan-card-topline">
                    <span className="plan-chip">{currentPlan.nombre}</span>
                    <span className="plan-counter">
                      {currentPlanIndex + 1} / {plansState.plans.length}
                    </span>
                  </div>
                  <strong className="plan-title">{currentPlan.cultivo}</strong>
                </div>

                <p className="plan-justification">{currentPlan.justificacion}</p>

                <div className="plan-meta">
                  <span>Ventajas: {currentPlan.ventajas}</span>
                  <span>Riesgos: {currentPlan.riesgos}</span>
                </div>

                <div className="summary-grid">
                  <div className="summary-card accent-card">
                    <span>Costo total</span>
                    <strong>{currentPlan.metric ? formatMoney(currentPlan.metric.costTotal) : "--"}</strong>
                  </div>
                  <div className="summary-card accent-card">
                    <span>Ingreso estimado</span>
                    <strong>{currentPlan.metric ? formatMoney(currentPlan.metric.incomeTotal) : "--"}</strong>
                  </div>
                  <div className="summary-card accent-card">
                    <span>Rentabilidad</span>
                    <strong>{currentPlan.metric ? formatMoney(currentPlan.metric.profitability) : "--"}</strong>
                  </div>
                  <div className="summary-card accent-card">
                    <span>Riesgo</span>
                    <strong>{currentPlan.metric?.risk ?? "--"}</strong>
                  </div>
                  <div className="summary-card accent-card">
                    <span>Margen %</span>
                    <strong>{currentPlan.metric ? formatPercent(currentPlan.metric.profitabilityPercent) : "--"}</strong>
                  </div>
                </div>
              </article>

              <button className="carousel-button" type="button" onClick={handleNextPlan} aria-label="Plan siguiente">
                Sig. ►
              </button>
            </div>
          ) : (
            <div className="empty-state">
              <p>Todavia no hay planes generados.</p>
              <span>Define el contexto del lote y ejecuta el analisis para recibir estrategias comparables.</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
