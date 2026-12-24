# Indicadores socioeconómicos

El catálogo está en `public/data/socioeconomic-indicators.json` y contiene 26 indicadores agrupados en empleo y actividad económica. Cada registro conserva valor, unidad, periodo, fecha oficial, fuente, estado y observaciones históricas. Las series anuales se separan de los datos trimestrales o mensuales en la representación.

Las fuentes incluyen INE, Seguridad Social, SEPE, Eurostat e IGAE según el indicador. Las fórmulas específicas están declaradas en cada registro y sus adaptadores en `scripts/refresh-socioeconomic.mjs`.

## Paro registrado y afiliación

`paro-registrado` descubre el índice oficial de [datos de avance del SEPE](https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance/paro.html), localiza el PDF nacional `evolparo.pdf` y extrae la última fila mensual publicada. No suma ficheros municipales, que contienen valores ocultos `<5` y no reproducen el total nacional. `afiliacion` descubre la última noticia mensual de la [Seguridad Social](https://revista.seg-social.es/estadisticas), ordena las publicaciones por año y mes y descarga el XLS de serie histórica enlazado desde el índice oficial. Ambos adaptadores conservan el dato anterior si la fuente falla y no usan fechas fijadas en el código.

El lector XLSX de afiliación resuelve las celdas con `t="s"` mediante `xl/sharedStrings.xml`, independientemente del orden de sus atributos XML, y conserva el periodo textual, el valor y las variaciones de cada observación. El histórico se deduplica por periodo al fusionarse con el catálogo.

El refresco no sustituye el histórico de afiliación si el XLS descargado no contiene la serie completa (al menos desde enero de 2001 y sin periodos duplicados); conserva entonces la última serie válida y registra el fallo de la fuente. El IPC anual solo incorpora ejercicios cerrados.

El catálogo actual conserva 21 indicadores: se retiraron Producción industrial, Comercio minorista, Productividad por hora, Inversión y Coste salarial. El IPC usa la tabla INE 76134 para recuperar la variación anual y mantiene el último dato mensual oficial.

El histórico anual del IPC general nacional usa la tabla 76134 del INE y cubre 1962–2025, con un registro por año correspondiente exclusivamente a `FK_Periodo=12` (diciembre), su variación interanual, URL oficial y fecha del registro. No se usan enero, medias anuales ni el primer dato disponible; si falta diciembre, se conserva la ausencia. El gráfico y la tabla consumen esos mismos registros y colorean los tramos según el gobierno vigente (incluye Franquismo, UCD, PSOE y PP); los colores son una referencia temporal y no atribuyen causalidad política a la inflación.

## Seguridad Social

La ficha «Autonomía financiera de la Seguridad Social» conserva tres series: autonomía, dependencia estatal y cobertura mediante cotizaciones. Los gráficos principales comienzan en 2003. 2025 está incorporado como ejecución provisional de diciembre y 2026 como acumulado corriente separado.

La cobertura mediante cotizaciones se calcula con las cotizaciones sociales acumuladas y las obligaciones no financieras de la misma ejecución oficial. El extractor ancla la cifra a la rúbrica «cotizaciones sociales ... ascienden a ... millones» para no confundirla con el porcentaje de variación interanual. Las interpretaciones de las tarjetas reciben explícitamente el valor y periodo que se muestran, y las líneas históricas conservan continuidad en los cambios de gobierno sin rellenar ausencias reales.

Fuentes principales: portal de [información presupuestaria de la Seguridad Social](https://www.seg-social.es/wps/portal/wss/internet/InformacionEconomicoFinanciera/InformacionPresupuestariaFinanciera/393/396) y [ejecución de diciembre de 2025](https://www.seg-social.es/wps/wcm/connect/wss/a3ce0c08-8068-486b-b7ed-c69ba179f3ce/L_Sistema_Diciembre%2BProvisional_2025.pdf?MOD=AJPERES).

Limitación conocida: el descubrimiento automático de nuevos PDF/XLS anuales desde el índice oficial aún necesita una integración específica; no se deben presentar como automática las cargas manuales históricas.

