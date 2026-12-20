# Arquitectura

Mi Actualidad es una aplicación React/TypeScript construida con Vite. `src/main.tsx` monta la navegación; las páginas principales están en `src/`; los JSON públicos viven en `public/data/`; los recolectores y adaptadores en `scripts/`; y las automatizaciones en `.github/workflows/`.

El proyecto utiliza Node.js 22, React, TypeScript, Vite, ECharts y CSS propio con modo claro/oscuro. GitHub almacena el código y ejecuta las tareas. GitHub Pages publica el frontend; Vercel aloja previews y endpoints protegidos de administración según la configuración enlazada.

## Estructura

- `src/`: interfaz y componentes.
- `public/data/`: datos consumidos por el frontend.
- `scripts/`: descarga, normalización, validación y merge de datos.
- `api/`: endpoints protegidos.
- `.github/workflows/`: actualización de noticias, indicadores y Pages.
- `tests/`: pruebas Node integradas.
- `docs/`: documentación de continuidad.

