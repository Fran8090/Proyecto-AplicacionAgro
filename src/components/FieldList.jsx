export function FieldList({ fields, selectedFieldId, onDeleteField, onSelectField }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="section-tag">Campos</p>
          <h2>Lotes guardados</h2>
        </div>
        <span className="counter">{fields.length}</span>
      </div>

      {fields.length === 0 ? (
        <div className="empty-state">
          <p>Todavía no hay campos guardados.</p>
          <span>Dibujá un polígono en el mapa y completá el nombre para crear el primero.</span>
        </div>
      ) : (
        <div className="field-list">
          {fields.map((field) => (
            <article
              key={field.id}
              className={`field-card ${field.id === selectedFieldId ? "selected" : ""}`}
              onClick={() => onSelectField(field.id)}
            >
              <div>
                <h3>{field.name}</h3>
                <p>{field.hectares.toFixed(2)} ha</p>
              </div>
              <button
                className="ghost-button"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onDeleteField(field.id);
                }}
              >
                Eliminar
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
