export function FieldList({ fields, selectedFieldId, onDeleteField, onSelectField }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="section-tag">🌾 Campos</p>
          <h2>Lotes guardados</h2>
        </div>
        <span className="counter">{fields.length}</span>
      </div>

      {fields.length === 0 ? (
        <div className="empty-state">
          <p>Todavia no hay campos guardados.</p>
          <span>Dibuja un polígono en el mapa y completá el nombre para crear el primero.</span>
        </div>
      ) : (
        <div className="field-list">
          {fields.map((field) => (
            <article
              key={field.id}
              className={`field-card ${field.id === selectedFieldId ? "selected" : ""}`}
            >
              <button
                className="field-card__select-btn"
                type="button"
                onClick={() => onSelectField(field.id)}
              >
                <h3>📍 {field.name}</h3>
                <p>{field.hectares.toFixed(2)} ha</p>
              </button>
              <button
                className="ghost-button field-card__delete-btn"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onDeleteField(field.id);
                }}
              >
                🗑️ Borrar Campo
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

