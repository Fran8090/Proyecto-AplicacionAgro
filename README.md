# MiCampo MVP

Aplicacion web MVP para registrar multiples campos, dibujarlos sobre un mapa, generar una grilla aproximada de 1 ha por celda y consultar datos climaticos usando OpenWeather.

## Stack

- React + Vite
- Leaflet + OpenStreetMap
- Turf.js para calculos geoespaciales
- localStorage para persistencia local

## Funcionalidades incluidas

- Alta y eliminacion de multiples campos
- Dibujo de poligonos por clicks sobre el mapa
- Calculo automatico de superficie en hectareas
- Generacion de grilla interna con muestreo maximo de 24 celdas
- Consulta de temperatura, humedad y lluvia por celda
- Visualizacion tipo heatmap segun variable seleccionada
- Resumen promedio del campo y refresco manual del clima

## Como correrlo

```bash
npm install
npm run dev
```

Luego abri la URL que muestra Vite y pega tu API key de OpenWeather en el panel lateral. La clave queda guardada en el navegador para este MVP.

## Build de produccion

```bash
npm run build
```
