import { getCropOptions } from "../services/economics";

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

export function CropEconomicsPanel({
  selectedField,
  selectedCellIds,
  cropProfiles,
  selectedCropKey,
  onSelectedCropKeyChange,
  onProfileChange,
  onApplyToSelected,
  onApplyToAll,
  onClearSelectedAssignments,
  fieldEconomics,
}) {
  const cropOptions = getCropOptions(cropProfiles);
  const activeProfile = cropProfiles[selectedCropKey];
  const hasCellDetails = fieldEconomics.perCell.length > 0;

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="section-tag">Economia</p>
          <h2>Modelo productivo del lote</h2>
        </div>
      </div>

      {!selectedField ? (
        <div className="empty-state">
          <p>Selecciona un campo para asignar cultivos y ver rentabilidad.</p>
        </div>
      ) : (
        <>
          <div className="feature-hero economics-hero">
            <div>
              <span className="feature-kicker">Resultado estimado</span>
              <strong>{formatMoney(fieldEconomics.totals.profit)}</strong>
              <p>{formatPercent(fieldEconomics.totals.profitabilityPercent)} de margen total del lote activo.</p>
            </div>
            <div className="feature-hero-meta">
              <span>{fieldEconomics.totals.assignedCells} celdas con cultivo</span>
              <span>{fieldEconomics.totals.assignedHectares.toFixed(2)} ha asignadas</span>
            </div>
          </div>

          <div className="control-surface">
            <div className="field-form">
              <label className="input-stack">
                <span className="field-label">Cultivo activo</span>
                <select className="select-input" value={selectedCropKey} onChange={(event) => onSelectedCropKeyChange(event.target.value)}>
                  {cropOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="summary-grid">
                <label className="input-stack">
                  <span className="field-label">Costo semilla USD/ha</span>
                  <input
                    className="text-input"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={activeProfile.seedCostPerHa}
                    onChange={(event) => onProfileChange(selectedCropKey, "seedCostPerHa", event.target.value)}
                  />
                </label>
                <label className="input-stack">
                  <span className="field-label">Otros costos USD/ha</span>
                  <input
                    className="text-input"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={activeProfile.operatingCostPerHa}
                    onChange={(event) => onProfileChange(selectedCropKey, "operatingCostPerHa", event.target.value)}
                  />
                </label>
                <label className="input-stack">
                  <span className="field-label">Rendimiento esperado tn/ha</span>
                  <input
                    className="text-input"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={activeProfile.expectedYieldTnHa}
                    onChange={(event) => onProfileChange(selectedCropKey, "expectedYieldTnHa", event.target.value)}
                  />
                </label>
                <label className="input-stack">
                  <span className="field-label">Precio cultivo USD/tn</span>
                  <input
                    className="text-input"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={activeProfile.cropPricePerTon}
                    onChange={(event) => onProfileChange(selectedCropKey, "cropPricePerTon", event.target.value)}
                  />
                </label>
              </div>

              <div className="status-box">
                <span>Celdas seleccionadas: {selectedCellIds.length}</span>
                <span>Celdas con cultivo asignado: {fieldEconomics.totals.assignedCells}</span>
                <span>Hectareas asignadas: {fieldEconomics.totals.assignedHectares.toFixed(2)} ha</span>
                <span>Ingreso estimado: {formatMoney(fieldEconomics.totals.revenue)}</span>
              </div>

              <div className="button-row">
                <button className="primary-button" type="button" onClick={onApplyToSelected} disabled={selectedCellIds.length === 0}>
                  ✅ Aplicar a selección
                </button>
                <button className="primary-button secondary" type="button" onClick={onApplyToAll}>
                  🌿 Aplicar a todo el campo
                </button>
                <button
                  className="ghost-button"
                  type="button"
                  onClick={onClearSelectedAssignments}
                  disabled={selectedCellIds.length === 0}
                >
                  🚫 Quitar cultivo
                </button>
              </div>
            </div>
          </div>

          <div className="summary-grid">
            <div className="summary-card accent-card">
              <span>Ingreso total estimado</span>
              <strong>{formatMoney(fieldEconomics.totals.revenue)}</strong>
            </div>
            <div className="summary-card accent-card">
              <span>Costo total estimado</span>
              <strong>{formatMoney(fieldEconomics.totals.cost)}</strong>
            </div>
            <div className="summary-card accent-card">
              <span>Ganancia total estimada</span>
              <strong>{formatMoney(fieldEconomics.totals.profit)}</strong>
            </div>
            <div className="summary-card accent-card">
              <span>Rentabilidad total</span>
              <strong>{formatPercent(fieldEconomics.totals.profitabilityPercent)}</strong>
            </div>
          </div>

          {hasCellDetails ? (
            <details className="accordion-panel">
              <summary>
                Detalle por celda
                <span>{fieldEconomics.perCell.length} asignadas</span>
              </summary>
              <div className="cell-list">
                {fieldEconomics.perCell.map(({ cell, economics }) => (
                  <article key={cell.id} className="cell-card">
                    <div>
                      <h3>Celda {cell.index + 1}</h3>
                      <p>
                        {economics.cropLabel} · {economics.areaHectares.toFixed(2)} ha
                      </p>
                    </div>
                    <div className="cell-metrics">
                      <span>Ingreso: {formatMoney(economics.revenue)}</span>
                      <span>Costo: {formatMoney(economics.cost)}</span>
                      <span>Ganancia: {formatMoney(economics.profit)}</span>
                      <span>Rentabilidad: {formatPercent(economics.profitabilityPercent)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </details>
          ) : (
            <div className="empty-state">
              <p>No hay celdas con cultivo asignado.</p>
              <span>Selecciona una o varias celdas en el mapa y aplica un cultivo.</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
