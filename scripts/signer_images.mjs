// Signe les images de la carte : un bloc XMP (auteur, droits réservés, adresse du site) dans chaque .webp de
// public/data, sans toucher aux pixels. Une copie telle quelle garde ainsi la preuve de son origine.
// Lancé au build sur Vercel et en CI seulement, pour ne pas modifier les fichiers suivis par git en local.
//
// Usage : node scripts/signer_images.mjs [dossier] (avec un dossier : signe toujours)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const XMP = Buffer.from(
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmpRights:Marked="True" xmpRights:WebStatement="https://pollutions-plus.vercel.app/licences"><dc:creator><rdf:Seq><rdf:li>Pollutions+</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© Pollutions+, tous droits réservés</rdf:li></rdf:Alt></dc:rights></rdf:Description></rdf:RDF></x:xmpmeta>`,
);

function bloc(nom, data) {
  const tete = Buffer.alloc(8);
  tete.write(nom, 0, "latin1");
  tete.writeUInt32LE(data.length, 4);
  return Buffer.concat([tete, data, Buffer.alloc(data.length % 2)]);
}

/** Image signée, ou null si le fichier est déjà signé ou n'est pas un WebP reconnu. */
export function signer(img) {
  if (img.toString("latin1", 0, 4) !== "RIFF" || img.toString("latin1", 8, 12) !== "WEBP") return null;
  const type = img.toString("latin1", 12, 16);
  const corps = img.subarray(12, 8 + img.readUInt32LE(4));
  let suite;
  if (type === "VP8X") {
    if (img[20] & 0x04) return null;
    suite = Buffer.from(corps);
    suite[8] |= 0x04;
  } else {
    let l, h, alpha = 0;
    if (type === "VP8 ") {
      l = img.readUInt16LE(26) & 0x3fff;
      h = img.readUInt16LE(28) & 0x3fff;
    } else if (type === "VP8L") {
      const b = img.readUInt32LE(21);
      l = (b & 0x3fff) + 1;
      h = ((b >>> 14) & 0x3fff) + 1;
      alpha = (b >>> 28) & 1 ? 0x10 : 0;
    } else return null;
    const x = Buffer.alloc(10);
    x[0] = 0x04 | alpha;
    x.writeUIntLE(l - 1, 4, 3);
    x.writeUIntLE(h - 1, 7, 3);
    suite = Buffer.concat([bloc("VP8X", x), corps]);
  }
  const contenu = Buffer.concat([Buffer.from("WEBP"), suite, bloc("XMP ", XMP)]);
  const tete = Buffer.alloc(8);
  tete.write("RIFF", 0, "latin1");
  tete.writeUInt32LE(contenu.length, 4);
  return Buffer.concat([tete, contenu]);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const dossier = process.argv[2];
  if (dossier || process.env.VERCEL || process.env.CI) {
    const racine = dossier ?? join(import.meta.dirname, "..", "public", "data");
    let n = 0;
    for (const f of readdirSync(racine, { recursive: true })) {
      if (!f.endsWith(".webp")) continue;
      const s = signer(readFileSync(join(racine, f)));
      if (s) {
        writeFileSync(join(racine, f), s);
        n++;
      }
    }
    console.log(`images signées : ${n}`);
  }
}
