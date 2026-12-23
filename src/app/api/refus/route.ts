import { connection } from "next/server";

// Réponse donnée aux robots et aux accès directs écartés par src/lib/protection.ts
export async function GET() {
  await connection();
  return new Response(
    "Accès refusé. La copie automatique de ce site n'est pas autorisée (droits réservés, article L.122-5-3 du code de la propriété intellectuelle).\n" +
      "Access denied. Automated copying and text and data mining of this site are not permitted.\n" +
      "https://pollutions-plus.vercel.app/licences\n",
    { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } },
  );
}
