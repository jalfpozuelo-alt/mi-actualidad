# Indicadores socioeconómicos

El catálogo está en `public/data/socioeconomic-indicators.json` y contiene 26 indicadores agrupados en empleo y actividad económica. Cada registro conserva valor, unidad, periodo, fecha oficial, fuente, estado y observaciones históricas. Las series anuales se separan de los datos trimestrales o mensuales en la representación.

Las fuentes incluyen INE, Seguridad Social, SEPE, Eurostat e IGAE según el indicador. Las fórmulas específicas están declaradas en cada registro y sus adaptadores en `scripts/refresh-socioeconomic.mjs`.

El catálogo actual conserva 21 indicadores: se retiraron Producción industrial, Comercio minorista, Productividad por hora, Inversión y Coste salarial. El IPC usa la tabla INE 76134 para recuperar la variación anual y mantiene el último dato mensual oficial.

## Seguridad Social

La ficha «Autonomía financiera de la Seguridad Social» conserva tres series: autonomía, dependencia estatal y cobertura mediante cotizaciones. Los gráficos principales comienzan en 2003. 2025 está incorporado como ejecución provisional de diciembre y 2026 como acumulado corriente separado.

Fuentes principales: portal de [información presupuestaria de la Seguridad Social](https://www.seg-social.es/wps/portal/wss/internet/InformacionEconomicoFinanciera/InformacionPresupuestariaFinanciera/393/396) y [ejecución de diciembre de 2025](https://www.seg-social.es/wps/wcm/connect/wss/a3ce0c08-8068-486b-b7ed-c69ba179f3ce/L_Sistema_Diciembre%2BProvisional_2025.pdf?MOD=AJPERES).

Limitación conocida: el descubrimiento automático de nuevos PDF/XLS anuales desde el índice oficial aún necesita una integración específica; no se deben presentar como automática las cargas manuales históricas.

