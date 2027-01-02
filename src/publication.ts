export const PRODUCTION_ORIGIN = "https://mi-actualidad.vercel.app";
export const productionOrigin = (origin: string) => origin === PRODUCTION_ORIGIN;
export const isProductionSite = () => typeof window !== "undefined" && productionOrigin(window.location.origin);
export const API = "./api";
