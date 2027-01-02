# Mi Actualidad — guía técnica de continuidad

Índice de documentación ampliada: [docs/README.md](docs/README.md).

Guía única para que otra persona o agente pueda mantener el proyecto sin depender del historial de conversación.

## Proyecto y arquitectura

- Nombre: Mi Actualidad.
- Repositorio: jalfpozuelo-alt/mi-actualidad.
- Publicación oficial: Vercel (`https://mi-actualidad.vercel.app/`), a partir de `main`. GitHub conserva el código, los datos y las automatizaciones. El despliegue de Pages queda reservado para redirigir la URL histórica una vez aprobada la migración.
- src/main.tsx: navegación, cabecera, modo día/noche, noticias y montaje de pestañas.
- src/SeguimientoGobierno.tsx: seguimiento del programa electoral y administración.
- src/IndicadoresSocioeconomicos.tsx: fichas, históricos, foto inicial y evolución de color.
- src/ParlamentoEuropeo.tsx y src/EuropaPolitica.tsx: gráficos políticos europeos.
- src/political-categories.ts: categorías y colores políticos compartidos.
- src/styles.css, src/premium.css, src/europa-politica.css: estilos generales, premium, modo noche y gráficos.
- public/data/: JSON consumidos por la web.
- scripts/: recolectores y adaptadores.
- .github/workflows/: automatizaciones.

## Ubicación local

El proyecto está en:

C:\Users\jalfp\Documents\ChatGPT\Web Noticias

La documentación que estás leyendo es:

C:\Users\jalfp\Documents\ChatGPT\Web Noticias\README.md

## Desarrollo y despliegue

Requiere Node.js 22.

    npm ci
    npm run check
    npm run dev

npm run check ejecuta pruebas y compilación Vite. Vercel publica `dist` al recibir la versión nueva de `main`; las ramas de pruebas generan vistas previas de solo lectura. En iPhone/PWA, cerrar y abrir si se conserva una edición anterior.

## Noticias y traducción

Recolector: scripts/collect-feeds.mjs. Workflow: .github/workflows/generate.yml. Resultado: public/data/news-feed.json.

- España e Internacional: máximo 24 horas.
- Tecnología e IA: máximo 48 horas.
- Solo se muestran imágenes proporcionadas por la fuente.
- Se descartan titulares genéricos de páginas de directo, como «últimas noticias» o «aquí están las noticias más recientes», y se conservan los titulares concretos.
- No se añade texto genérico de “titular traducido” o “fuente original”; el titular enlaza directamente.

Google Cloud está desactivado temporalmente porque devolvió HTTP 403. El traductor actual es MyMemory: reintenta, decodifica HTML, valida respuestas, usa caché en generated/translation-cache.json y omite noticias extranjeras que no pueda traducir con fiabilidad. El diagnóstico no debe guardar claves ni datos sensibles.

## Indicadores socioeconómicos

Datos: public/data/socioeconomic-indicators.json. Workflows activos: `.github/workflows/indicators-daily.yml`, `indicators-manual.yml` y `socioeconomic-history.yml`. El archivo `indicators.yml` es legado.

Cada indicador conserva initialValue, initialPeriod e initialPublishedAt; las observaciones nuevas se añaden sin duplicar. “Publicado” es la fecha oficial de la fuente. La fecha general de actualización solo cambia cuando entra un dato nuevo válido. El color es negro sin comparación, verde si mejora y rojo si empeora.

El PIB visible principal es pib-tasa-interanual: tasa interanual trimestral. No sustituirlo por nivel en euros.

### Pensiones

Indicadores mensuales: pensionistas-total, pension-media, pension-jubilacion-media y coste-pensiones-mensual.

La cifra de pensionistas debe proceder de la tabla mensual oficial Evolución mensual de las pensiones de la Seguridad Social, no del comunicado redondeado. Referencia exacta documentada: 9.555.064 personas en noviembre de 2026. Es un recuento de personas, no de pensiones, e incluye incapacidad permanente, jubilación, viudedad, orfandad y favor de familiares. Una persona con varias pensiones cuenta una vez.

Las pensiones medias son importes mensuales brutos antes de IRPF y deducciones. La media del sistema incluye las modalidades contributivas; la media de jubilación solo esa modalidad. Si falla la descarga mensual, conservar el último dato exacto válido.

El adaptador aplica controles de plausibilidad antes de fusionar datos: el SMI debe ser un importe mensual dentro de un rango salarial razonable, nunca un año; las pensiones medias deben estar dentro de un rango de euros mensual razonable. Si una extracción devuelve 2026 para el SMI, 6,7 para la pensión de jubilación u otro valor fuera de rango, se rechaza y se conserva el último valor válido.

## Programa electoral

Datos: public/data/pp-2026-measures.json.

Los bloques se abren para mostrar apartados y después medidas. El diseño actual usa tarjetas editoriales; los apartados se leen como índice: etiqueta y contador arriba, título debajo, alineados a la izquierda. En modo noche el menú usa fondo verde oscuro, etiqueta naranja y texto blanco de alto contraste. No reintroducir fondos grises heredados.

Las medidas conservan texto, estado, página, fuente y botones de detalle/verificación. El botón de verificación copia una consulta completa para ChatGPT; no consulta automáticamente.

La administración usa api/admin-measure.ts; los secretos solo viven en Vercel/GitHub.

### Acceso privado con Google

Los controles de actualización, administración y consulta de OpenAI no se muestran a visitantes sin sesión. El acceso se inicia en `https://mi-actualidad.vercel.app/api/auth/google`; Google devuelve a `api/auth/callback/google`, que comprueba el correo verificado contra `ADMIN_EMAIL` y crea una cookie de sesión HttpOnly. `api/auth/me` informa si la sesión está autorizada y los endpoints protegidos aceptan esa sesión; la contraseña antigua se conserva temporalmente como compatibilidad de emergencia.

Variables de Producción en Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL` y `AUTH_SESSION_SECRET`. La URI OAuth registrada en Google es `https://mi-actualidad.vercel.app/api/auth/callback/google`. No guardar client secrets ni sesiones en el repositorio.\n\nLa consulta opcional de OpenAI usa api/ask-openai.ts y la variable secreta OPENAI_API_KEY en Vercel. Al pulsar «Consultar con OpenAI» añade búsqueda web en vivo con contexto corto y hasta dos llamadas, priorizando fuentes oficiales; «Copiar consulta para IA» sigue disponible sin consumir API. Solo aparece al activar Administración y enviar la contraseña; limita la medida a 8.000 caracteres y la respuesta a 700 tokens. La instrucción se centra exclusivamente en el Gobierno actual del PP desde su toma de posesión, separa actuaciones anteriores y exige fechas y fuentes primarias. La respuesta se puede cerrar desde la propia ficha; el uso se conserva internamente sin mostrar texto de coste. Si OpenAI rechaza una petición, el endpoint registra solo estado y código resumidos y muestra una causa segura (credencial, permisos, cuota o modelo), sin exponer claves. El botón de copiar consulta sigue disponible sin coste.

## Gráficos políticos

Workflow: .github/workflows/governments.yml, diario a las 06:53 (Europe/Madrid) y manual.

- public/data/eu-parliament.json: Parlamento Europeo.
- public/data/eu-governments.json: gobiernos de la UE.
- public/data/political-update-status.json: fecha común.

Los dos gráficos comparten categorías y colores. Pulsar un grupo abre el detalle; pulsarlo de nuevo lo cierra; pulsar otro cambia la selección. Los títulos usan el color exacto del segmento con contraste automático.

No se ha incorporado un tercer gráfico del Congreso: el portal oficial ofrece CSV/JSON/XML, pero no se ha verificado una URL fija y estable para automatizarlo. No usar cifras de terceros ni una foto inventada.

## Mantenimiento seguro

Antes de cambiar algo, leer este documento y localizar el workflow/adaptador afectado. Mantener históricos y separar datos oficiales, provisionales y ausentes. No sustituir datos exactos por redondeos.

    npm run check

Después, revisar diff, workflow y despliegue de Vercel. Actualizar este README si cambian rutas, fuentes, frecuencias, variables o reglas de conservación.

## Protocolo para continuar el proyecto

1. Usar el repositorio de GitHub como fuente de verdad para el código publicado.
2. Leer este README antes de modificar nada.
3. Revisar el workflow y el JSON que alimentan la funcionalidad concreta.
4. Mantener los cambios acotados y no sobrescribir históricos ni secretos.
5. Ejecutar `npm run check` y revisar el diff.
6. Publicar mediante GitHub Actions (datos) y Vercel (web) y comprobar el resultado en la URL oficial.
7. Actualizar este README cuando cambien arquitectura, fuentes, horarios, límites o comportamiento visible.

La copia local de trabajo está en `C:\Users\jalfp\Documents\ChatGPT\Web Noticias`. Si la copia local y GitHub difieren, debe compararse el historial y tomar como referencia el último commit publicado, no asumir que la carpeta local es más reciente.

## Política de autorización y salvaguarda

- No modificar código, datos, históricos, workflows, configuración, secretos ni documentación sustancial sin autorización expresa del propietario.
- No publicar, desplegar, ejecutar workflows manuales ni cambiar horarios automáticamente por iniciativa propia.
- No borrar, resetear, sobrescribir ni migrar datos existentes para resolver un problema visual o de extracción.
- Antes de una modificación autorizada, conservar el estado actual y trabajar con cambios acotados y reversibles.
- Separar diagnóstico, propuesta y ejecución: una explicación o recomendación no autoriza por sí sola a escribir en el repositorio.
- Si una fuente o requisito es ambiguo, detenerse y pedir confirmación antes de usar datos de terceros o fijar cifras.
- Los secretos y credenciales nunca se muestran, copian a documentación ni se incluyen en logs.
- Si una tarea no está autorizada, limitarse a inspeccionar, explicar y proponer; no realizar cambios ni despliegues.
- Toda modificación autorizada que afecte al funcionamiento, arquitectura, fuentes, workflows, seguridad o mantenimiento debe actualizar este README y sincronizar la misma versión en GitHub y en la copia local de Web Noticias.
- Antes de cerrar una modificación, comprobar que ambos README contienen el mismo contenido y que la documentación describe el estado realmente publicado.

## Recuperación y protección

GitHub conserva el historial de commits y sirve como copia versionada de recuperación. La copia local no debe eliminarse ni sustituirse sin conservar antes una copia del estado vigente. Ante un fallo, primero se identifica el último commit estable y se revierte de forma controlada; no se usa un reset destructivo ni se borran históricos para “arreglar” la publicación. Antes de publicar una mejora se debe pasar la compilación y, si afecta a datos, comprobar también el JSON y el workflow correspondiente.



<!-- Auth and public-control deployment validated 2026-12-15. -->


<!-- Pages publish checkpoint -->
