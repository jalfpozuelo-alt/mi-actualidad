# Operación

## Instalación y pruebas

```bash
npm ci
npm test
npm run build
npm run dev
```

Las pruebas se ejecutan con Node test runner. El build produce `dist/` con Vite.

## Actualizaciones

Los workflows de `.github/workflows/` ejecutan las tareas programadas y manuales. Las fuentes se consultan, se validan y se fusionan por periodo mediante `scripts/indicator-history.mjs`; un periodo revisado sustituye su valor anterior sin duplicarlo. Si una fuente falla, el proceso conserva el último dato válido y registra el error.

## Despliegues y recuperación

Los cambios se prueban primero en `staging` mediante un Preview de Vercel. Producción debe promoverse solo tras verificar el Preview. La recuperación consiste en volver a promover el último deployment READY conocido; los datos persistentes de administración no forman parte del bundle público.

No guardar tokens ni contraseñas en el repositorio. Las variables necesarias se documentan únicamente por nombre en `.env.example`.

## Actualización manual de indicadores

El botón `Actualizar indicadores` llama a `api/refresh-indicators`, que valida la sesión y envía el evento `refresh-indicators` al workflow `.github/workflows/indicators-manual.yml`. El workflow ejecuta `npm run refresh-indicators`, actualiza el IPC, pasa `npm run check` y solo hace commit si cambian los datos; un push nuevo activa el despliegue normal.

La interfaz consulta `api/status?kind=indicators` cada cinco segundos y refleja los estados reales de GitHub: en cola, en ejecución, terminado o error. Al terminar correctamente vuelve a descargar `public/data/socioeconomic-indicators.json`, indica si cambió el `snapshotDate` y recarga la página. Si no hay cambios, conserva los datos y lo comunica; ante error conserva la última fotografía válida.

Cuando hay un `snapshotDate` nuevo, consulta `api/status?kind=deployment&sha=<commit>` y acepta únicamente el despliegue de Vercel cuyo identificador de commit coincida exactamente con `<commit>`. No se acepta ningún despliegue creado después de la ejecución que corresponda a otro commit. Solo tras recibir `READY` para ese commit exacto vuelve a descargar el JSON y valida que el `snapshotDate` ya no sea el anterior. El límite es de cinco minutos; si se supera, no declara éxito.
### Robustez de la consulta IPC

El refresco del IPC consulta el catálogo y las tablas oficiales del INE mediante `scripts/refresh-ipc.mjs`. Cada respuesta JSON se descarga con `AbortController`, un límite de 45 segundos, hasta tres intentos y espera progresiva. La respuesta se valida antes de procesarla; si la fuente no responde tras los intentos, el proceso termina con error explícito y el workflow conserva el último archivo válido porque solo publica después de completar la generación y las comprobaciones.

## Publicación única en Vercel (propuesta de migración)

- GitHub Actions recupera y valida noticias, IPC, indicadores, históricos y gráficos políticos; solo guarda los cambios en `main`. Vercel detecta ese nuevo commit y publica la aplicación, sin volver a recopilar datos.
- La rama de pruebas no modifica `main`, no actualiza datos reales y oculta los controles de propietario. Los endpoints de mutación rechazan las solicitudes fuera de producción.
- Tras comprobar la vista previa y obtener autorización expresa, integrar en `main` y verificar el deployment READY, la sesión de propietario y los archivos públicos de Vercel. Mantener la antigua URL operativa hasta esa verificación. Solo entonces, con autorización, ejecutar manualmente `deploy.yml` en `main` para sustituir la antigua copia por una redirección a Vercel. El comportamiento de acceso directo a recursos con clientes que no ejecutan JavaScript y las preferencias de navegador almacenadas en Pages requieren comprobarse antes del corte.
- La redirección nunca se publica desde ramas de pruebas. Si hubiera una dependencia no migrada, mantener Pages temporalmente. No eliminar el repositorio ni sus datos, credenciales u horarios.
- El acceso de propietario conserva la sesión y destino OAuth de Vercel. No probar actualizaciones reales ni guardado privado en una vista previa.
