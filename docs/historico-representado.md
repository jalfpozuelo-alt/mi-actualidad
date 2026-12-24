# Histórico realmente representado

La implementación usa la misma serie para el gráfico y «Ver datos». Las series anuales se filtran a periodos anuales; afiliación se anualiza desde el histórico mensual; la autonomía financiera representa sus filas anuales en el detalle. No se rellenan huecos.

El primer y último periodo representados actualmente se calculan directamente desde `socioeconomic-indicators.json` mediante esas reglas. La prueba de regresión verifica la igualdad entre ambas rutas y la prueba de merge impide perder observaciones existentes durante una actualización. La matriz de fuentes y comparabilidad está en `public/data/historical-methodology.json`.
