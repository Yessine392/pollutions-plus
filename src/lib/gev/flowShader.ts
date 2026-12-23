// Matériau « flux » repris de God's Eye View (licence MIT, © 2026 Bilawal Sidhu, voir README.md) :
// FLOW_MATERIAL de src/render/cesium/drawStreamlines.js (trace fantôme, traînée et pointe lumineuse qui
// avancent dans le sens du courant, extrémités adoucies, bords doux) et ses constantes TIP_SPEED,
// GHOST_ALPHA. Adaptations : le matériau Cesium (czm_material) devient un nuanceur GLSL ES 3.0 complet
// pour une couche personnalisée MapLibre ; la position le long du tracé (`along`) et la phase viennent
// des sommets au lieu de la coordonnée de texture `st.s` ; largeur en pixels et halo ajoutés.

/** GEV : vitesse de la pointe en longueurs de tracé par seconde, opacité de la trace fantôme. */
export const TIP_SPEED = 0.16;
export const GHOST_ALPHA = 0.25;
/** GEV : la pointe avance au plus 30 fois par seconde. */
export const STEP_SECONDS = 0.032;

export const FLOW_VS = `#version 300 es
precision highp float;
in vec2 a_pos;      // Mercator 0..1
in vec2 a_normal;   // normale (déjà allongée aux coudes), Mercator, y vers le bas
in float a_side;    // -1 ou +1
in float a_along;   // position le long du tracé, en périodes de la pulsation
in float a_frac;    // 0..1 du début à la fin du tracé (extrémités adoucies)
in float a_phase;   // décalage propre au tracé
in float a_width;   // largeur en pixels
in vec4 a_color;    // couleur de base (rgb) et opacité de la trace fantôme (a) ; a < 0 : tracé estompé, a >= 1,5 : tracé choisi (a - 2)
uniform mat4 u_matrix;
uniform float u_unitsPerPx;
uniform float u_widthScale;
uniform float u_minWidth;
uniform float u_cull;
out float v_side;
out float v_baseWidth;
out float v_along;
out float v_frac;
out float v_phase;
out float v_half;
out vec4 v_color;
void main() {
  // niveau de détail : un tracé trop fin pour ce zoom sort du cadre (ses triangles ne coûtent rien)
  // (un cours d'eau choisi reste visible à tous les zooms)
  if (u_cull > 0.0 && a_color.a < 1.5 && a_width < u_cull * 0.6) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float w = max(a_color.a >= 1.5 ? 1.6 : u_minWidth, a_width * u_widthScale);
  v_half = w * 0.5;
  v_baseWidth = a_width;
  // un pixel de plus pour l'anticrénelage du bord
  vec2 p = a_pos + a_normal * a_side * (v_half + 1.0) * u_unitsPerPx;
  gl_Position = u_matrix * vec4(p, 0.0, 1.0);
  v_side = a_side;
  v_along = a_along;
  v_frac = a_frac;
  v_phase = a_phase;
  v_color = a_color;
}`;

// Le cœur du matériau est celui de GEV, ligne à ligne : behind, tail, tip, ends, edge.
export const FLOW_FS = `#version 300 es
precision highp float;
in float v_side;
in float v_along;
in float v_frac;
in float v_phase;
in float v_half;
in float v_baseWidth;
in vec4 v_color;
uniform float u_cull;      // niveau de détail : les tracés plus fins que u_cull s'effacent (petits cours d'eau dézoomés)
uniform float u_time;
uniform float u_tipSpeed;
uniform float u_tail;      // GEV : 0.64
uniform float u_tailLen;   // GEV : 0.32
uniform float u_tipLen;    // GEV : 0.045
uniform float u_fade;      // fondu selon le zoom (heightFade)
uniform float u_glow;      // 0 : trait ; 1 : halo
uniform float u_endsLen;   // GEV : 0.055 ; 0 : pas d'adoucissement aux extrémités
uniform float u_tailLight; // Pollutions+ : la traînée éclaircit aussi la couleur (GEV : 0)
uniform float u_trace;     // Pollutions+ : opacité de la trace (0 quand un rendu la dessine déjà)
uniform float u_pulse;     // Pollutions+ : force de la pulsation, réduite de loin (0..1)
out vec4 fragColor;
void main() {
  float offset = fract((v_phase + 1.0) * 0.61803398875);
  float behind = fract(u_time * u_tipSpeed + offset - v_along);
  // Pollutions+ : à l'échelle du pays, une pulsation ne fait que quelques pixels et hachait les fleuves en perles
  float tail = (1.0 - smoothstep(0.0, u_tailLen, behind)) * u_pulse;
  float tip = (1.0 - smoothstep(0.0, u_tipLen, behind)) * u_pulse;
  float ends = u_endsLen > 0.0 ? smoothstep(0.0, u_endsLen, v_frac) * (1.0 - smoothstep(1.0 - u_endsLen, 1.0, v_frac)) : 1.0;
  // bord : GEV adoucit en coordonnée de texture ; ici, couverture d'un pixel au bord du trait
  float d = abs(v_side) * (v_half + 1.0);
  float edge = u_glow > 0.5 ? pow(1.0 - abs(v_side), 2.0) : clamp(v_half + 0.5 - d, 0.0, 1.0);
  // Pollutions+ : un cours d'eau choisi ressort, les autres s'estompent (pulsation presque éteinte)
  bool chosen = v_color.a >= 1.5;
  float dim = v_color.a < 0.0 ? 0.12 : 1.0;
  float ghost = chosen ? v_color.a - 2.0 : abs(v_color.a);
  vec3 diffuse = mix(v_color.rgb, vec3(0.91, 0.99, 1.0), max(tip, tail * u_tailLight) * dim);
  float lod = u_cull > 0.0 && !chosen ? smoothstep(u_cull * 0.6, u_cull, v_baseWidth) : 1.0;
  if (lod <= 0.0) discard;
  if (!chosen) ghost *= u_trace;
  float alpha = (ghost * (1.0 + 0.45 * (1.0 - u_pulse)) + (u_tail * tail + 0.16 * tip) * dim) * ends * edge * u_fade * lod;
  if (u_glow > 0.5) { alpha *= 0.32 * (chosen ? 1.0 : u_trace); diffuse = mix(v_color.rgb, diffuse, 0.6); }
  alpha = clamp(alpha, 0.0, 1.0);
  fragColor = vec4(diffuse * alpha, alpha);
}`;
