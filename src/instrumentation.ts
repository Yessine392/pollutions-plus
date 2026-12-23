import type { Instrumentation } from "next";

// Erreurs côté serveur (rendu, routes d'API) : journalisées et regroupées avec celles du navigateur
// (src/lib/obs.ts). Ni l'en-tête de la requête ni l'adresse IP ne sont gardés.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  try {
    const { erreurServeur } = await import("@/lib/obs");
    await erreurServeur(err, request.path, `${context.routeType} ${context.routePath}`);
  } catch (e) {
    console.error("obs onRequestError", e);
  }
};
