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

