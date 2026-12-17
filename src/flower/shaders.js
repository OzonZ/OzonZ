// ─── Shared GLSL Chunks ──────────────────────────────────────────────────────

const COMMON_PROJ = /* glsl */ `
uniform mat3 uTurn;
uniform vec2 uPan;
uniform vec2 uProjScale;
uniform float uCamDist;

vec4 projectView(vec3 viewPos, out float depthOut) {
  float depth = max(uCamDist - viewPos.z, 0.5);
  depthOut = depth;
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  const float nearZ = 2.0;
  const float farZ = 38.0;
  float zClip = ((farZ + nearZ) * depth - 2.0 * farZ * nearZ) / (farZ - nearZ);
  return vec4(xClip, yClip, zClip, depth);
}
`;

const COMMON_SHADE = /* glsl */ `
const vec3 KEY_LIGHT = normalize(vec3(-0.50, 0.68, 0.54));
const vec3 RIM_LIGHT = normalize(vec3(0.80, 0.35, 0.10));
const vec3 PETAL_SHADOW = vec3(236.0, 128.0, 184.0) / 255.0;
const vec3 INTRO_FLASH = vec3(255.0, 244.0, 248.0) / 255.0;
const vec3 DUST_COL = vec3(150.0, 226.0, 255.0) / 255.0;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void materialParams(int matId, out float shine, out float ambient) {
  // Exact lily_bouquet.py arrays + box materials 9, 10
  if (matId == 1) { shine = 0.13; ambient = 0.50; }
  else if (matId == 2) { shine = 0.25; ambient = 0.54; }
  else if (matId == 3) { shine = 0.04; ambient = 0.46; }
  else if (matId == 4) { shine = 0.12; ambient = 0.38; }
  else if (matId == 5) { shine = 0.10; ambient = 0.60; }
  else if (matId == 6) { shine = 0.38; ambient = 0.58; }
  else if (matId == 7) { shine = 0.30; ambient = 0.66; }
  else if (matId == 8) { shine = 0.20; ambient = 0.62; }
  else if (matId == 9) { shine = 0.16; ambient = 0.52; }
  else if (matId == 10) { shine = 0.42; ambient = 0.60; }
  else if (matId == 11) { shine = 0.14; ambient = 0.68; }
  else if (matId == 12) { shine = 0.46; ambient = 0.50; }
  else { shine = 0.0; ambient = 0.50; }
}

vec3 shadeBouquet(vec3 viewPos, vec3 viewNrm, vec3 baseCol, int matId, float camDist, out float glint) {
  vec3 viewDir = normalize(vec3(0.0, 0.0, camDist) - viewPos);
  vec3 n = normalize(viewNrm);
  float facing = dot(n, viewDir);
  if (facing < 0.0) {
    n = -n;
    facing = -facing;
  }
  float key = dot(n, KEY_LIGHT);
  float diffuse = max((key + 0.35) / 1.35, 0.0);
  float rim = max(dot(n, RIM_LIGHT), 0.0) * pow(1.0 - clamp(facing, 0.0, 1.0), 2.0);
  float mirror = max(dot(n, normalize(KEY_LIGHT + viewDir)), 0.0);

  float shine, ambient;
  materialParams(matId, shine, ambient);

  float light = ambient + (1.10 - ambient) * diffuse + 0.30 * rim;
  vec3 col = baseCol * light;

  if (matId == 1 || matId == 8) {
    float shadow = clamp(1.05 - light, 0.0, 0.5) * 2.0;
    col *= 1.0 + shadow * (PETAL_SHADOW - 1.0);
  }
  col += vec3(shine * pow(mirror, 24.0));
  glint = (matId == 8) ? smoothstep(0.90, 0.985, mirror) : 0.0;
  return col;
}

vec4 packDepthMat(float depth, int matId) {
  float dNorm = clamp((depth - 2.0) / 36.0, 0.0, 1.0);
  float dScaled = dNorm * 65535.0;
  float hi = floor(dScaled / 256.0) / 255.0;
  float lo = mod(dScaled, 256.0) / 255.0;
  return vec4(hi, lo, float(matId) / 15.0, 1.0);
}
`;

// ─── 1. Static Bouquet Shader (Paper, Ribbon, Leaves, Roses) ─────────────────

export const STATIC_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, arrive, group, extra

${COMMON_PROJ}

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vWorldPos;
out vec3 vColor;
out float vDepth;
out float vArrive;
flat out int vMatId;

void main() {
  vec3 vp = uTurn * aPos;
  vec3 vn = uTurn * aNrm;
  float d;
  gl_Position = projectView(vp, d);
  vViewPos = vp;
  vViewNrm = vn;
  vWorldPos = aPos;
  vColor = aCol;
  vDepth = d;
  vArrive = aMeta.y;
  vMatId = int(round(aMeta.x));
}
`;

export const STATIC_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vWorldPos;
in vec3 vColor;
in float vDepth;
in float vArrive;
flat in int vMatId;

uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vWorldPos * 18.0)) - 0.5) * 0.028;
    float arrive = clamp(vArrive + jitter, 0.015, 0.99);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, vColor, vMatId, uCamDist, glint);
  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2B. Articulated 3D ASCII Envelope, Hinged Flap, Wax Seal & Unfolding Paper ─

export const ENVELOPE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, dissolveAt, partId, paperInnerMask

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uPaperSlide;
uniform float uUnfoldAngle;
uniform float uEnvScale;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vLocalPos;
out vec3 vColor;
out float vDepth;
out float vDissolve;
out float vInnerMask;
flat out int vMatId;
flat out int vPartId;

void main() {
  int partId = int(round(aMeta.z));
  vec3 p = aPos;
  vec3 n = aNrm;

  if (partId == 1 && uFlapAngle > 0.0001) {
    // Hinged top triangular flap swings UP & OUTWARD toward viewer around (0, +hh, +hd)
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
    n = vec3(n.x, ca * n.y + sa * n.z, -sa * n.y + ca * n.z);
  } else if (partId == 3 || partId == 4) {
    // Folded letter paper tucked at yBase = +0.30, slides smoothly out & unfolds flat!
    float zBase = -0.014;
    if (partId == 4 && uUnfoldAngle > 0.0001) {
      float ca = cos(uUnfoldAngle);
      float sa = sin(uUnfoldAngle);
      vec3 rel = vec3(p.x, p.y, 0.0);
      p = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z + zBase + 0.002);
      n = vec3(n.x, ca * n.y - sa * n.z, sa * n.y + ca * n.z);
    } else {
      p.z += zBase;
    }
    p.y += 0.30 + uPaperSlide * 0.58;
    p.z += uPaperSlide * 0.095;
  }

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 worldNrm = normalize(uEnvFrame * n);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vLocalPos = aPos;
  vColor = aCol;
  vDepth = d;
  vDissolve = aMeta.y;
  vInnerMask = aMeta.w;
  vMatId = int(round(aMeta.x));
  vPartId = partId;
}
`;

export const ENVELOPE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vLocalPos;
in vec3 vColor;
in float vDepth;
in float vDissolve;
in float vInnerMask;
flat in int vMatId;
flat in int vPartId;

uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uPaperSlide;
uniform float uPaperReadDim;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  // Hide folded paper until envelope flap has begun opening
  if ((vPartId == 3 || vPartId == 4) && uPaperSlide < 0.012) discard;

  // Appear smoothly with final lilies during bouquet formation
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vLocalPos * 22.0)) - 0.5) * 0.025;
    float arrive = clamp(0.91 + jitter, 0.88, 0.985);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  // Cellular dissolve for Wax Seal (part 2) & Emptied Envelope (parts 0, 1)
  float disAmount = 0.0;
  if (vPartId == 2) disAmount = uSealDissolve;
  else if (vPartId == 0 || vPartId == 1) disAmount = uEnvDissolve;

  float edgeGlow = 0.0;
  if (disAmount > 0.001) {
    if (disAmount >= 1.05) discard;
    float cellNoise = (hash31(floor(vLocalPos * 24.0)) - 0.5) * 0.12;
    float threshold = clamp(vDissolve + cellNoise, 0.01, 0.99);
    if (disAmount > threshold) discard;
    edgeGlow = 1.0 - smoothstep(0.0, 0.15, threshold - disAmount);
  }

  vec3 baseCol = vColor;
  // As camera zooms into unfolded 3D ASCII paper, deepen inner field to dark rose-obsidian velvet
  // so luminous ivory poetry sits crisply on top of the live ASCII texture & glowing rose border!
  if ((vPartId == 3 || vPartId == 4) && uPaperReadDim > 0.001) {
    vec3 velvet = vec3(0.11, 0.062, 0.092);
    baseCol = mix(baseCol, velvet, vInnerMask * uPaperReadDim * 0.92);
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, baseCol, vMatId, uCamDist, glint);

  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }
  if (edgeGlow > 0.001) {
    vec3 glowTint = mix(INTRO_FLASH, DUST_COL, smoothstep(0.25, 0.95, edgeGlow));
    col = mix(col, glowTint * 1.4, edgeGlow * 0.92);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2C. GPU Dissolve Stardust for 3D Wax Seal & Emptied Envelope ────────────

export const ENV_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aOrigin;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec4 aParams; // disAt, swirlAng, radSpeed, liftSpeed
layout(location = 3) in float aPart;

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uEnvScale;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  int partId = int(round(aPart));
  float dis = (partId == 2) ? uSealDissolve : uEnvDissolve;
  float age = (dis - aParams.x) * 1.35;
  if (age <= 0.0 || age >= 1.0 || dis <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  vec3 p = aOrigin;
  if (partId == 1 && uFlapAngle > 0.0001) {
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
  }

  float swirl = aParams.y + age * 4.4;
  float expand = sin(3.14159265 * pow(age, 0.78)) * aParams.z * 0.65;
  p += vec3(
    cos(swirl) * expand,
    age * aParams.w * 0.68,
    sin(swirl) * expand * 0.5 + age * 0.14
  );

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 viewPos = uTurn * worldPos;
  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 SPARK = vec3(1.0, 0.88, 0.95);
  vec3 c = mix(aColor, SPARK, smoothstep(0.0, 0.22, age));
  c = mix(c, DUST, smoothstep(0.18, 0.68, age) * 0.88);
  vColor = c;

  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.65, 1.0, age));
  gl_PointSize = clamp(uDotSize * (1.15 - 0.35 * age) * (15.5 / depth), 1.5, 8.5);
}
`;

// ─── 2. Gift Box Shader (with Lid Lift + Swirling Cellular Dissolve) ─────────

export const GIFT_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, dissolveAt, isLid, extra

${COMMON_PROJ}

uniform float uLidOpen;
uniform float uLidPivotY;
uniform float uFloatY;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vLocalPos;
out vec3 vColor;
out float vDepth;
out float vDissolve;
flat out int vMatId;

void main() {
  vec3 p = aPos;
  vec3 n = aNrm;

  // Gently lift and tilt the lid right as scroll starts opening the gift
  if (aMeta.z > 0.5 && uLidOpen > 0.0001) {
    vec3 rel = p - vec3(0.0, uLidPivotY, -1.15);
    float ang = -0.32 * uLidOpen;
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 rotRel = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z);
    p = rotRel + vec3(0.0, uLidPivotY + 0.58 * uLidOpen, -1.15);
    n = vec3(n.x, ca * n.y - sa * n.z, sa * n.y + ca * n.z);
  }

  p.y += uFloatY;

  vec3 vp = uTurn * p;
  vec3 vn = uTurn * n;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vLocalPos = aPos;
  vColor = aCol;
  vDepth = d;
  vDissolve = aMeta.y;
  vMatId = int(round(aMeta.x));
}
`;

export const GIFT_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vLocalPos;
in vec3 vColor;
in float vDepth;
in float vDissolve;
flat in int vMatId;

uniform float uCamDist;
uniform float uDissolve;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  if (uDissolve >= 1.0) discard;
  float cellNoise = (hash31(floor(vLocalPos * 11.5)) - 0.5) * 0.11;
  float threshold = clamp(vDissolve + cellNoise, 0.01, 0.99);
  if (uDissolve > threshold) discard;

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, vColor, vMatId, uCamDist, glint);

  // Glowing pink-to-cyan stardust edge along dissolving boundary
  if (uDissolve > 0.001) {
    float distToEdge = threshold - uDissolve;
    float edgeGlow = 1.0 - smoothstep(0.0, 0.14, distToEdge);
    vec3 glowTint = mix(INTRO_FLASH, DUST_COL, smoothstep(0.25, 0.95, edgeGlow));
    col = mix(col, glowTint * 1.35, edgeGlow * 0.90);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2B. Articulated 3D ASCII Envelope, Hinged Flap, Wax Seal & Unfolding Paper ─

export const ENVELOPE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, dissolveAt, partId, paperInnerMask

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uPaperSlide;
uniform float uUnfoldAngle;
uniform float uEnvScale;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vLocalPos;
out vec3 vColor;
out float vDepth;
out float vDissolve;
out float vInnerMask;
flat out int vMatId;
flat out int vPartId;

void main() {
  int partId = int(round(aMeta.z));
  vec3 p = aPos;
  vec3 n = aNrm;

  if (partId == 1 && uFlapAngle > 0.0001) {
    // Hinged top triangular flap swings UP & OUTWARD toward viewer around (0, +hh, +hd)
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
    n = vec3(n.x, ca * n.y + sa * n.z, -sa * n.y + ca * n.z);
  } else if (partId == 3 || partId == 4) {
    // Folded letter paper tucked at yBase = +0.30, slides smoothly out & unfolds flat!
    float zBase = -0.014;
    if (partId == 4 && uUnfoldAngle > 0.0001) {
      float ca = cos(uUnfoldAngle);
      float sa = sin(uUnfoldAngle);
      vec3 rel = vec3(p.x, p.y, 0.0);
      p = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z + zBase + 0.002);
      n = vec3(n.x, ca * n.y - sa * n.z, sa * n.y + ca * n.z);
    } else {
      p.z += zBase;
    }
    p.y += 0.30 + uPaperSlide * 0.58;
    p.z += uPaperSlide * 0.095;
  }

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 worldNrm = normalize(uEnvFrame * n);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vLocalPos = aPos;
  vColor = aCol;
  vDepth = d;
  vDissolve = aMeta.y;
  vInnerMask = aMeta.w;
  vMatId = int(round(aMeta.x));
  vPartId = partId;
}
`;

export const ENVELOPE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vLocalPos;
in vec3 vColor;
in float vDepth;
in float vDissolve;
in float vInnerMask;
flat in int vMatId;
flat in int vPartId;

uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uPaperSlide;
uniform float uPaperReadDim;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  // Hide folded paper until envelope flap has begun opening
  if ((vPartId == 3 || vPartId == 4) && uPaperSlide < 0.012) discard;

  // Appear smoothly with final lilies during bouquet formation
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vLocalPos * 22.0)) - 0.5) * 0.025;
    float arrive = clamp(0.91 + jitter, 0.88, 0.985);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  // Cellular dissolve for Wax Seal (part 2) & Emptied Envelope (parts 0, 1)
  float disAmount = 0.0;
  if (vPartId == 2) disAmount = uSealDissolve;
  else if (vPartId == 0 || vPartId == 1) disAmount = uEnvDissolve;

  float edgeGlow = 0.0;
  if (disAmount > 0.001) {
    if (disAmount >= 1.05) discard;
    float cellNoise = (hash31(floor(vLocalPos * 24.0)) - 0.5) * 0.12;
    float threshold = clamp(vDissolve + cellNoise, 0.01, 0.99);
    if (disAmount > threshold) discard;
    edgeGlow = 1.0 - smoothstep(0.0, 0.15, threshold - disAmount);
  }

  vec3 baseCol = vColor;
  // As camera zooms into unfolded 3D ASCII paper, deepen inner field to dark rose-obsidian velvet
  // so luminous ivory poetry sits crisply on top of the live ASCII texture & glowing rose border!
  if ((vPartId == 3 || vPartId == 4) && uPaperReadDim > 0.001) {
    vec3 velvet = vec3(0.11, 0.062, 0.092);
    baseCol = mix(baseCol, velvet, vInnerMask * uPaperReadDim * 0.92);
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, baseCol, vMatId, uCamDist, glint);

  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }
  if (edgeGlow > 0.001) {
    vec3 glowTint = mix(INTRO_FLASH, DUST_COL, smoothstep(0.25, 0.95, edgeGlow));
    col = mix(col, glowTint * 1.4, edgeGlow * 0.92);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2C. GPU Dissolve Stardust for 3D Wax Seal & Emptied Envelope ────────────

export const ENV_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aOrigin;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec4 aParams; // disAt, swirlAng, radSpeed, liftSpeed
layout(location = 3) in float aPart;

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uEnvScale;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  int partId = int(round(aPart));
  float dis = (partId == 2) ? uSealDissolve : uEnvDissolve;
  float age = (dis - aParams.x) * 1.35;
  if (age <= 0.0 || age >= 1.0 || dis <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  vec3 p = aOrigin;
  if (partId == 1 && uFlapAngle > 0.0001) {
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
  }

  float swirl = aParams.y + age * 4.4;
  float expand = sin(3.14159265 * pow(age, 0.78)) * aParams.z * 0.65;
  p += vec3(
    cos(swirl) * expand,
    age * aParams.w * 0.68,
    sin(swirl) * expand * 0.5 + age * 0.14
  );

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 viewPos = uTurn * worldPos;
  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 SPARK = vec3(1.0, 0.88, 0.95);
  vec3 c = mix(aColor, SPARK, smoothstep(0.0, 0.22, age));
  c = mix(c, DUST, smoothstep(0.18, 0.68, age) * 0.88);
  vColor = c;

  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.65, 1.0, age));
  gl_PointSize = clamp(uDotSize * (1.15 - 0.35 * age) * (15.5 / depth), 1.5, 8.5);
}
`;

// ─── 3. Animated Lily Petals & Dew Drops Shader ──────────────────────────────

export const LILY_PETAL_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec4 aMeta;  // lilyIdx, rowIdx, s, phi
layout(location = 1) in vec4 aShape; // across, lift, tiltV, tiltS
layout(location = 2) in vec4 aExtra; // petals: (u, v, arrive, matId) | dew: (r, g, b, arrive)

${COMMON_PROJ}

uniform sampler2D uCurveTex; // RGBA32F: (sinTheta, cosTheta, r, h)
uniform float uCurveSteps;
uniform mat3 uLilyFrames[9];
uniform vec3 uLilyOrigins[9];
uniform float uLilySizes[9];
uniform float uLilyBlooms[9];
uniform int uIsDew;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vWorldPos;
out vec4 vExtra;
out float vDepth;
out float vArrive;
flat out int vMatId;

void main() {
  int lily = int(round(aMeta.x));
  int row = int(round(aMeta.y));
  float sParam = clamp(aMeta.z, 0.0, 1.0);
  float phi = aMeta.w;

  // Linearly interpolate exact precomputed curve (sinTheta, cosTheta, r, h)
  float fIdx = sParam * uCurveSteps;
  int i0 = int(floor(fIdx));
  int i1 = min(i0 + 1, int(uCurveSteps));
  float frac = fIdx - float(i0);
  vec4 c0 = texelFetch(uCurveTex, ivec2(i0, row), 0);
  vec4 c1 = texelFetch(uCurveTex, ivec2(i1, row), 0);
  vec4 cv = mix(c0, c1, frac);

  float sn = cv.x;
  float cs = cv.y;
  float r = cv.z;
  float h = cv.w;

  float bloom = uLilyBlooms[lily];
  float lift = aShape.y;
  float radial = r - lift * cs;
  float height = h + lift * sn;
  float across = aShape.x * (0.55 + 0.45 * bloom);

  float cp = cos(phi);
  float sp = sin(phi);
  vec3 localPos = vec3(radial * cp - across * sp, height, radial * sp + across * cp) * uLilySizes[lily];

  // Normal matching Lilies.petal_normals
  float along = aShape.w;
  float side = aShape.z;
  float nRadial = along * sn - cs;
  float nHeight = sn + along * cs;
  vec3 localNrm = vec3(nRadial * cp - side * sp, nHeight, nRadial * sp + side * cp);

  // local @ frame -> world, then world -> view
  mat3 frame = uLilyFrames[lily];
  vec3 worldPos = frame * localPos + uLilyOrigins[lily];
  vec3 worldNrm = normalize(frame * localNrm);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vWorldPos = worldPos;
  vExtra = aExtra;
  vDepth = d;
  vArrive = (uIsDew == 1) ? aExtra.w : aExtra.z;
  vMatId = (uIsDew == 1) ? 8 : 1;
}
`;

export const LILY_PETAL_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vWorldPos;
in vec4 vExtra;
in float vDepth;
in float vArrive;
flat in int vMatId;

uniform sampler2D uPetalAtlas;
uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;
uniform int uIsDew;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vWorldPos * 18.0)) - 0.5) * 0.028;
    float arrive = clamp(vArrive + jitter, 0.015, 0.99);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  vec3 baseCol;
  vec3 nrm = vViewNrm;
  if (uIsDew == 1) {
    baseCol = vExtra.rgb;
  } else {
    vec4 tex = texture(uPetalAtlas, vExtra.xy);
    baseCol = tex.rgb;
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, nrm, baseCol, vMatId, uCamDist, glint);
  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2B. Articulated 3D ASCII Envelope, Hinged Flap, Wax Seal & Unfolding Paper ─

export const ENVELOPE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, dissolveAt, partId, paperInnerMask

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uPaperSlide;
uniform float uUnfoldAngle;
uniform float uEnvScale;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vLocalPos;
out vec3 vColor;
out float vDepth;
out float vDissolve;
out float vInnerMask;
flat out int vMatId;
flat out int vPartId;

void main() {
  int partId = int(round(aMeta.z));
  vec3 p = aPos;
  vec3 n = aNrm;

  if (partId == 1 && uFlapAngle > 0.0001) {
    // Hinged top triangular flap swings UP & OUTWARD toward viewer around (0, +hh, +hd)
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
    n = vec3(n.x, ca * n.y + sa * n.z, -sa * n.y + ca * n.z);
  } else if (partId == 3 || partId == 4) {
    // Folded letter paper tucked at yBase = +0.30, slides smoothly out & unfolds flat!
    float zBase = -0.014;
    if (partId == 4 && uUnfoldAngle > 0.0001) {
      float ca = cos(uUnfoldAngle);
      float sa = sin(uUnfoldAngle);
      vec3 rel = vec3(p.x, p.y, 0.0);
      p = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z + zBase + 0.002);
      n = vec3(n.x, ca * n.y - sa * n.z, sa * n.y + ca * n.z);
    } else {
      p.z += zBase;
    }
    p.y += 0.30 + uPaperSlide * 0.58;
    p.z += uPaperSlide * 0.095;
  }

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 worldNrm = normalize(uEnvFrame * n);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vLocalPos = aPos;
  vColor = aCol;
  vDepth = d;
  vDissolve = aMeta.y;
  vInnerMask = aMeta.w;
  vMatId = int(round(aMeta.x));
  vPartId = partId;
}
`;

export const ENVELOPE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vLocalPos;
in vec3 vColor;
in float vDepth;
in float vDissolve;
in float vInnerMask;
flat in int vMatId;
flat in int vPartId;

uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uPaperSlide;
uniform float uPaperReadDim;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  // Hide folded paper until envelope flap has begun opening
  if ((vPartId == 3 || vPartId == 4) && uPaperSlide < 0.012) discard;

  // Appear smoothly with final lilies during bouquet formation
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vLocalPos * 22.0)) - 0.5) * 0.025;
    float arrive = clamp(0.91 + jitter, 0.88, 0.985);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  // Cellular dissolve for Wax Seal (part 2) & Emptied Envelope (parts 0, 1)
  float disAmount = 0.0;
  if (vPartId == 2) disAmount = uSealDissolve;
  else if (vPartId == 0 || vPartId == 1) disAmount = uEnvDissolve;

  float edgeGlow = 0.0;
  if (disAmount > 0.001) {
    if (disAmount >= 1.05) discard;
    float cellNoise = (hash31(floor(vLocalPos * 24.0)) - 0.5) * 0.12;
    float threshold = clamp(vDissolve + cellNoise, 0.01, 0.99);
    if (disAmount > threshold) discard;
    edgeGlow = 1.0 - smoothstep(0.0, 0.15, threshold - disAmount);
  }

  vec3 baseCol = vColor;
  // As camera zooms into unfolded 3D ASCII paper, deepen inner field to dark rose-obsidian velvet
  // so luminous ivory poetry sits crisply on top of the live ASCII texture & glowing rose border!
  if ((vPartId == 3 || vPartId == 4) && uPaperReadDim > 0.001) {
    vec3 velvet = vec3(0.11, 0.062, 0.092);
    baseCol = mix(baseCol, velvet, vInnerMask * uPaperReadDim * 0.92);
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, baseCol, vMatId, uCamDist, glint);

  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }
  if (edgeGlow > 0.001) {
    vec3 glowTint = mix(INTRO_FLASH, DUST_COL, smoothstep(0.25, 0.95, edgeGlow));
    col = mix(col, glowTint * 1.4, edgeGlow * 0.92);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2C. GPU Dissolve Stardust for 3D Wax Seal & Emptied Envelope ────────────

export const ENV_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aOrigin;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec4 aParams; // disAt, swirlAng, radSpeed, liftSpeed
layout(location = 3) in float aPart;

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uEnvScale;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  int partId = int(round(aPart));
  float dis = (partId == 2) ? uSealDissolve : uEnvDissolve;
  float age = (dis - aParams.x) * 1.35;
  if (age <= 0.0 || age >= 1.0 || dis <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  vec3 p = aOrigin;
  if (partId == 1 && uFlapAngle > 0.0001) {
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
  }

  float swirl = aParams.y + age * 4.4;
  float expand = sin(3.14159265 * pow(age, 0.78)) * aParams.z * 0.65;
  p += vec3(
    cos(swirl) * expand,
    age * aParams.w * 0.68,
    sin(swirl) * expand * 0.5 + age * 0.14
  );

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 viewPos = uTurn * worldPos;
  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 SPARK = vec3(1.0, 0.88, 0.95);
  vec3 c = mix(aColor, SPARK, smoothstep(0.0, 0.22, age));
  c = mix(c, DUST, smoothstep(0.18, 0.68, age) * 0.88);
  vColor = c;

  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.65, 1.0, age));
  gl_PointSize = clamp(uDotSize * (1.15 - 0.35 * age) * (15.5 / depth), 1.5, 8.5);
}
`;

// ─── 4. Animated Lily Stamens & Pistil Shader ────────────────────────────────

export const STAMEN_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // lilyIdx, arrive, matId, 0

${COMMON_PROJ}

uniform mat3 uLilyFrames[9];
uniform vec3 uLilyOrigins[9];
uniform float uLilySizes[9];
uniform float uLilyBlooms[9];

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vWorldPos;
out vec3 vColor;
out float vDepth;
out float vArrive;
flat out int vMatId;

void main() {
  int lily = int(round(aMeta.x));
  float grow = 0.35 + 0.65 * uLilyBlooms[lily];
  vec3 localPos = aPos * vec3(grow * grow, grow, grow * grow) * uLilySizes[lily];
  mat3 frame = uLilyFrames[lily];
  vec3 worldPos = frame * localPos + uLilyOrigins[lily];
  vec3 worldNrm = normalize(frame * aNrm);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vWorldPos = worldPos;
  vColor = aCol;
  vDepth = d;
  vArrive = aMeta.y;
  vMatId = int(round(aMeta.z));
}
`;

// ─── 5. Animated Blue Morpho Butterfly Shader ────────────────────────────────

export const BUTTERFLY_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in float aWingFlag; // +1 right, -1 left, 0 body

${COMMON_PROJ}

uniform mat3 uFlyFrame; // rows = side, up, ahead (uploaded column-major so uFlyFrame * local)
uniform vec3 uFlyPos;
uniform float uFlapRad;
uniform float uFlyScale;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vColor;
out float vDepth;
flat out int vMatId;

void main() {
  vec3 p = aPos;
  vec3 n = aNrm;
  float cf = cos(uFlapRad);
  float sf = sin(uFlapRad);

  if (aWingFlag > 0.5) {
    // Right wing
    p = vec3(aPos.x * cf, aPos.x * sf, aPos.z);
    n = vec3(-sf, cf, 0.0);
  } else if (aWingFlag < -0.5) {
    // Left wing (mirrored across X)
    p = vec3(-aPos.x * cf, aPos.x * sf, aPos.z);
    n = vec3(sf, cf, 0.0);
  }

  vec3 worldPos = uFlyFrame * (p * uFlyScale) + uFlyPos;
  vec3 worldNrm = normalize(uFlyFrame * n);

  // Note: uTurn for butterfly is ONLY camera tilt (view matrix, no bouquet yaw!)
  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vColor = aCol;
  vDepth = d;
  vMatId = 7; // MAT.WING
}
`;

export const BUTTERFLY_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vColor;
in float vDepth;
flat in int vMatId;

uniform float uCamDist;
uniform float uFlyAlpha;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  if (uFlyAlpha <= 0.01) discard;
  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, vColor, vMatId, uCamDist, glint);
  col *= uFlyAlpha;
  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2B. Articulated 3D ASCII Envelope, Hinged Flap, Wax Seal & Unfolding Paper ─

export const ENVELOPE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMeta; // matId, dissolveAt, partId, paperInnerMask

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uPaperSlide;
uniform float uUnfoldAngle;
uniform float uEnvScale;

out vec3 vViewPos;
out vec3 vViewNrm;
out vec3 vLocalPos;
out vec3 vColor;
out float vDepth;
out float vDissolve;
out float vInnerMask;
flat out int vMatId;
flat out int vPartId;

void main() {
  int partId = int(round(aMeta.z));
  vec3 p = aPos;
  vec3 n = aNrm;

  if (partId == 1 && uFlapAngle > 0.0001) {
    // Hinged top triangular flap swings UP & OUTWARD toward viewer around (0, +hh, +hd)
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
    n = vec3(n.x, ca * n.y + sa * n.z, -sa * n.y + ca * n.z);
  } else if (partId == 3 || partId == 4) {
    // Folded letter paper tucked at yBase = +0.30, slides smoothly out & unfolds flat!
    float zBase = -0.014;
    if (partId == 4 && uUnfoldAngle > 0.0001) {
      float ca = cos(uUnfoldAngle);
      float sa = sin(uUnfoldAngle);
      vec3 rel = vec3(p.x, p.y, 0.0);
      p = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z + zBase + 0.002);
      n = vec3(n.x, ca * n.y - sa * n.z, sa * n.y + ca * n.z);
    } else {
      p.z += zBase;
    }
    p.y += 0.30 + uPaperSlide * 0.58;
    p.z += uPaperSlide * 0.095;
  }

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 worldNrm = normalize(uEnvFrame * n);

  vec3 vp = uTurn * worldPos;
  vec3 vn = uTurn * worldNrm;
  float d;
  gl_Position = projectView(vp, d);

  vViewPos = vp;
  vViewNrm = vn;
  vLocalPos = aPos;
  vColor = aCol;
  vDepth = d;
  vDissolve = aMeta.y;
  vInnerMask = aMeta.w;
  vMatId = int(round(aMeta.x));
  vPartId = partId;
}
`;

export const ENVELOPE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vViewPos;
in vec3 vViewNrm;
in vec3 vLocalPos;
in vec3 vColor;
in float vDepth;
in float vDissolve;
in float vInnerMask;
flat in int vMatId;
flat in int vPartId;

uniform float uCamDist;
uniform float uAssembleT;
uniform float uIntroSeconds;
uniform float uIntroGlow;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uPaperSlide;
uniform float uPaperReadDim;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

${COMMON_SHADE}

void main() {
  // Hide folded paper until envelope flap has begun opening
  if ((vPartId == 3 || vPartId == 4) && uPaperSlide < 0.012) discard;

  // Appear smoothly with final lilies during bouquet formation
  float age = 10.0;
  if (uAssembleT < 1.0) {
    float jitter = (hash31(floor(vLocalPos * 22.0)) - 0.5) * 0.025;
    float arrive = clamp(0.91 + jitter, 0.88, 0.985);
    age = (uAssembleT - arrive) * uIntroSeconds;
    if (age < 0.0) discard;
  }

  // Cellular dissolve for Wax Seal (part 2) & Emptied Envelope (parts 0, 1)
  float disAmount = 0.0;
  if (vPartId == 2) disAmount = uSealDissolve;
  else if (vPartId == 0 || vPartId == 1) disAmount = uEnvDissolve;

  float edgeGlow = 0.0;
  if (disAmount > 0.001) {
    if (disAmount >= 1.05) discard;
    float cellNoise = (hash31(floor(vLocalPos * 24.0)) - 0.5) * 0.12;
    float threshold = clamp(vDissolve + cellNoise, 0.01, 0.99);
    if (disAmount > threshold) discard;
    edgeGlow = 1.0 - smoothstep(0.0, 0.15, threshold - disAmount);
  }

  vec3 baseCol = vColor;
  // As camera zooms into unfolded 3D ASCII paper, deepen inner field to dark rose-obsidian velvet
  // so luminous ivory poetry sits crisply on top of the live ASCII texture & glowing rose border!
  if ((vPartId == 3 || vPartId == 4) && uPaperReadDim > 0.001) {
    vec3 velvet = vec3(0.11, 0.062, 0.092);
    baseCol = mix(baseCol, velvet, vInnerMask * uPaperReadDim * 0.92);
  }

  float glint;
  vec3 col = shadeBouquet(vViewPos, vViewNrm, baseCol, vMatId, uCamDist, glint);

  if (uAssembleT < 1.0) {
    float fresh = exp(-age / uIntroGlow);
    col = mix(col, INTRO_FLASH, 0.70 * fresh);
  }
  if (edgeGlow > 0.001) {
    vec3 glowTint = mix(INTRO_FLASH, DUST_COL, smoothstep(0.25, 0.95, edgeGlow));
    col = mix(col, glowTint * 1.4, edgeGlow * 0.92);
  }

  outColor = vec4(clamp(col * 0.5, 0.0, 1.0), glint);
  outDepthMat = packDepthMat(vDepth, vMatId);
}
`;

// ─── 2C. GPU Dissolve Stardust for 3D Wax Seal & Emptied Envelope ────────────

export const ENV_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aOrigin;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec4 aParams; // disAt, swirlAng, radSpeed, liftSpeed
layout(location = 3) in float aPart;

${COMMON_PROJ}

uniform mat3 uEnvFrame;
uniform vec3 uEnvOrigin;
uniform float uEnvHH;
uniform float uEnvHD;
uniform float uFlapAngle;
uniform float uEnvScale;
uniform float uSealDissolve;
uniform float uEnvDissolve;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  int partId = int(round(aPart));
  float dis = (partId == 2) ? uSealDissolve : uEnvDissolve;
  float age = (dis - aParams.x) * 1.35;
  if (age <= 0.0 || age >= 1.0 || dis <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  vec3 p = aOrigin;
  if (partId == 1 && uFlapAngle > 0.0001) {
    vec3 rel = p - vec3(0.0, uEnvHH, uEnvHD);
    float ca = cos(uFlapAngle);
    float sa = sin(uFlapAngle);
    p = vec3(rel.x, ca * rel.y + sa * rel.z, -sa * rel.y + ca * rel.z) + vec3(0.0, uEnvHH, uEnvHD);
  }

  float swirl = aParams.y + age * 4.4;
  float expand = sin(3.14159265 * pow(age, 0.78)) * aParams.z * 0.65;
  p += vec3(
    cos(swirl) * expand,
    age * aParams.w * 0.68,
    sin(swirl) * expand * 0.5 + age * 0.14
  );

  vec3 worldPos = uEnvFrame * (p * uEnvScale) + uEnvOrigin;
  vec3 viewPos = uTurn * worldPos;
  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 SPARK = vec3(1.0, 0.88, 0.95);
  vec3 c = mix(aColor, SPARK, smoothstep(0.0, 0.22, age));
  c = mix(c, DUST, smoothstep(0.18, 0.68, age) * 0.88);
  vColor = c;

  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.65, 1.0, age));
  gl_PointSize = clamp(uDotSize * (1.15 - 0.35 * age) * (15.5 / depth), 1.5, 8.5);
}
`;

// ─── 6. Fullscreen Quad Vertex Shader ────────────────────────────────────────

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

// ─── 7. Pass 2: 2x2 Front-Surface Resolve Shader (exact front threshold) ─────

export const RESOLVE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uHiColor;
uniform sampler2D uHiDepthMat;
uniform float uZoom;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepthMat;

float unpackDepth(vec4 dm) {
  if (dm.a < 0.5) return 99.0;
  float dScaled = dm.r * 255.0 * 256.0 + dm.g * 255.0;
  return 2.0 + (dScaled / 65535.0) * 36.0;
}

void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 2;
  vec4 c00 = texelFetch(uHiColor, base + ivec2(0, 0), 0);
  vec4 c10 = texelFetch(uHiColor, base + ivec2(1, 0), 0);
  vec4 c01 = texelFetch(uHiColor, base + ivec2(0, 1), 0);
  vec4 c11 = texelFetch(uHiColor, base + ivec2(1, 1), 0);

  vec4 d00 = texelFetch(uHiDepthMat, base + ivec2(0, 0), 0);
  vec4 d10 = texelFetch(uHiDepthMat, base + ivec2(1, 0), 0);
  vec4 d01 = texelFetch(uHiDepthMat, base + ivec2(0, 1), 0);
  vec4 d11 = texelFetch(uHiDepthMat, base + ivec2(1, 1), 0);

  float z00 = unpackDepth(d00);
  float z10 = unpackDepth(d10);
  float z01 = unpackDepth(d01);
  float z11 = unpackDepth(d11);

  float nearZ = min(min(z00, z10), min(z01, z11));
  if (nearZ > 90.0) {
    outColor = vec4(0.0);
    outDepthMat = vec4(0.0);
    return;
  }

  float tol = 0.045 / sqrt(max(uZoom, 0.5));
  vec3 sumCol = vec3(0.0);
  float count = 0.0;
  float maxSparkle = 0.0;

  if (z00 <= nearZ + tol) { sumCol += c00.rgb; count += 1.0; maxSparkle = max(maxSparkle, c00.a); }
  if (z10 <= nearZ + tol) { sumCol += c10.rgb; count += 1.0; maxSparkle = max(maxSparkle, c10.a); }
  if (z01 <= nearZ + tol) { sumCol += c01.rgb; count += 1.0; maxSparkle = max(maxSparkle, c01.a); }
  if (z11 <= nearZ + tol) { sumCol += c11.rgb; count += 1.0; maxSparkle = max(maxSparkle, c11.a); }

  vec4 frontDM = d00;
  float bestZ = z00;
  if (z10 < bestZ) { bestZ = z10; frontDM = d10; }
  if (z01 < bestZ) { bestZ = z01; frontDM = d01; }
  if (z11 < bestZ) { bestZ = z11; frontDM = d11; }

  outColor = vec4(sumCol / max(count, 1.0), maxSparkle);
  outDepthMat = frontDM;
}
`;

// ─── 8. Pass 3: ASCII Token + Contact Outline Post-Process Shader ────────────

export const ASCII_POST_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uCellColor;
uniform sampler2D uCellDepthMat;
uniform sampler2D uGlyphAtlas;
uniform sampler2D uTokenTable;

uniform vec2 uViewport;
uniform vec2 uCellSize;
uniform ivec2 uGridSize;
uniform float uNumChars;
uniform float uClose;

out vec4 fragColor;

const vec3 BG = vec3(5.0, 5.0, 5.0) / 255.0;
const float CELL_FILL = 0.56;
const float BRIGHTNESS = 1.22;
const float OUTLINE = 0.55;

float unpackDepth(vec4 dm) {
  if (dm.a < 0.5) return 99.0;
  float dScaled = dm.r * 255.0 * 256.0 + dm.g * 255.0;
  return 2.0 + (dScaled / 65535.0) * 36.0;
}

void main() {
  float xPx = gl_FragCoord.x;
  float yFromTop = uViewport.y - gl_FragCoord.y;

  int col = int(floor(xPx / uCellSize.x));
  int rowTop = int(floor(yFromTop / uCellSize.y));
  int fboY = clamp(uGridSize.y - 1 - rowTop, 0, uGridSize.y - 1);
  int fboX = clamp(col, 0, uGridSize.x - 1);

  vec4 cellC = texelFetch(uCellColor, ivec2(fboX, fboY), 0);
  vec4 cellDM = texelFetch(uCellDepthMat, ivec2(fboX, fboY), 0);

  if (cellDM.a < 0.5) {
    fragColor = vec4(BG, 1.0);
    return;
  }

  // Exact _contact depth outline from 4 neighbors
  float dCenter = unpackDepth(cellDM);
  float dL = (fboX > 0) ? unpackDepth(texelFetch(uCellDepthMat, ivec2(fboX - 1, fboY), 0)) : 99.0;
  float dR = (fboX < uGridSize.x - 1) ? unpackDepth(texelFetch(uCellDepthMat, ivec2(fboX + 1, fboY), 0)) : 99.0;
  float dD = (fboY > 0) ? unpackDepth(texelFetch(uCellDepthMat, ivec2(fboX, fboY - 1), 0)) : 99.0;
  float dU = (fboY < uGridSize.y - 1) ? unpackDepth(texelFetch(uCellDepthMat, ivec2(fboX, fboY + 1), 0)) : 99.0;
  float closest = min(min(dL, dR), min(dD, dU));
  float contact = 1.0 - OUTLINE * smoothstep(0.10, 0.50, dCenter - closest);

  // Unpack HDR color (* 2.0), apply contact & brightness, dewdrop sparkle
  vec3 color = cellC.rgb * 2.0 * contact * BRIGHTNESS;
  float sparkle = cellC.a;
  color = mix(color, vec3(1.0), clamp(sparkle, 0.0, 1.0));

  // Bottom HUD vignette fade during hero lily closeup
  float heightRatio = (float(rowTop) + 0.5) / float(max(uGridSize.y, 1));
  color *= 1.0 - 0.92 * uClose * smoothstep(0.76, 0.93, heightRatio);
  color = clamp(color, 0.0, 1.0);

  float light = dot(color, vec3(0.30, 0.59, 0.11));
  if (light < 6.0 / 255.0) {
    fragColor = vec4(BG, 1.0);
    return;
  }

  int matId = int(round(cellDM.b * 15.0));
  if (sparkle > 0.45) matId = 8; // DEW_M '@' sparkle

  int tier = (light > 52.0 / 255.0 ? 1 : 0) + (light > 118.0 / 255.0 ? 1 : 0);
  int tokenRow = matId * 3 + tier;
  int tokenLen = max(int(round(texelFetch(uTokenTable, ivec2(0, tokenRow), 0).r * 255.0)), 1);
  int charSlot = (col + 5 * rowTop) % tokenLen;
  int charIdx = int(round(texelFetch(uTokenTable, ivec2(1 + charSlot, tokenRow), 0).r * 255.0));

  vec2 localUV = vec2(fract(xPx / uCellSize.x), fract(yFromTop / uCellSize.y));
  float u = (float(charIdx) + localUV.x) / uNumChars;
  float ink = texture(uGlyphAtlas, vec2(u, localUV.y)).r;

  float cellTone = CELL_FILL + (1.0 - CELL_FILL) * ink;
  vec3 outRGB = max(color * cellTone, BG);
  fragColor = vec4(outRGB, 1.0);
}
`;

// ─── 9. Pass 4A: Bouquet Weave Stardust Particles (exact Intro.draw feel) ────

export const WEAVE_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aStart;
layout(location = 1) in vec3 aTarget;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec3 aDrift;
layout(location = 4) in vec2 aTiming; // arrive, sizeRand

uniform mat3 uViewTilt;   // butterfly trail uses only camera tilt
uniform mat3 uTurn;       // bouquet targets rotate with bouquet yaw
uniform vec2 uPan;
uniform vec2 uProjScale;
uniform float uCamDist;
uniform float uAssembleT;
uniform float uFlight;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  float arrive = aTiming.x;
  float p = 1.0 + (uAssembleT - arrive) / uFlight;
  if (p <= 0.0 || p >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  float ease = p * p * (3.0 - 2.0 * p);
  vec3 startView = uViewTilt * aStart;
  vec3 targetView = uTurn * aTarget;
  vec3 driftView = uViewTilt * aDrift;
  vec3 viewPos = mix(startView, targetView, ease) + driftView * sin(3.14159265 * p);

  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  float dustMix = 0.85 * pow(1.0 - p, 1.5);
  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  vColor = mix(aColor, DUST, dustMix);
  vAlpha = sin(3.14159265 * clamp(p * 1.15, 0.0, 1.0));
  gl_PointSize = clamp(uDotSize * aTiming.y * (16.5 / depth), 1.5, 9.0);
}
`;

// ─── 10. Pass 4B: Gift Box Dissolve Swirl Particles ──────────────────────────

export const DISSOLVE_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aOrigin;
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec4 aParams; // dissolveAt, swirlAng, radialSpeed, liftSpeed
layout(location = 3) in vec3 aTarget;
layout(location = 4) in float aIsLid;

uniform mat3 uGiftTurn;
uniform mat3 uBouquetTurn;
uniform vec2 uPan;
uniform vec2 uProjScale;
uniform float uCamDist;
uniform float uDissolve;
uniform float uAssembleT;
uniform float uLidOpen;
uniform float uLidPivotY;
uniform float uFloatY;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  float dAt = aParams.x;
  // Particle spawns right when its box cell dissolves and lives for ~0.68 dissolve-span
  float age = (uDissolve - dAt) * 1.38;
  if (age <= 0.0 || age >= 1.0 || uDissolve <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  // Match lid lift at exact moment of release
  vec3 startP = aOrigin;
  if (aIsLid > 0.5 && uLidOpen > 0.0001) {
    float liftAtRelease = min(uLidOpen, 1.0);
    vec3 rel = startP - vec3(0.0, uLidPivotY, -1.15);
    float ang = -0.32 * liftAtRelease;
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 rotRel = vec3(rel.x, ca * rel.y - sa * rel.z, sa * rel.y + ca * rel.z);
    startP = rotRel + vec3(0.0, uLidPivotY + 0.58 * liftAtRelease, -1.15);
  }
  startP.y += uFloatY;

  // Swirl outward & rise in a luminous spiral vortex, then curve toward the bouquet
  float swirl = aParams.y + age * 4.2;
  float expand = sin(3.14159265 * pow(age, 0.78)) * aParams.z * 0.95;
  vec3 vortexOffset = vec3(
    cos(swirl) * expand,
    age * aParams.w * 0.85 - 0.6 * age * age,
    sin(swirl) * expand
  );

  vec3 startView = uGiftTurn * (startP + vortexOffset);
  vec3 targetView = uBouquetTurn * aTarget;
  float pull = smoothstep(0.32, 0.96, age) * smoothstep(0.05, 0.50, uAssembleT);
  vec3 viewPos = mix(startView, targetView, pull * 0.88);

  float depth = max(uCamDist - viewPos.z, 0.5);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 DUST = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 SPARK = vec3(1.0, 0.86, 0.94);
  // Box pink -> bright blush flash -> shimmering morpho-cyan stardust
  vec3 c = mix(aColor, SPARK, smoothstep(0.0, 0.20, age));
  c = mix(c, DUST, smoothstep(0.18, 0.68, age) * 0.88);
  vColor = c;

  float fadeIn = smoothstep(0.0, 0.07, age);
  float fadeOut = 1.0 - smoothstep(0.68, 1.0, age);
  vAlpha = fadeIn * fadeOut;
  gl_PointSize = clamp(uDotSize * (1.15 - 0.35 * age) * (16.5 / depth), 1.5, 9.0);
}
`;

// ─── 11. Pass 4C: Ambient Stardust Motes ─────────────────────────────────────

export const AMBIENT_PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aSeed; // phase, speed, colorMix

uniform mat3 uViewTilt;
uniform vec2 uPan;
uniform vec2 uProjScale;
uniform float uCamDist;
uniform float uTime;
uniform float uDotSize;

out vec3 vColor;
out float vAlpha;

void main() {
  float t = uTime * aSeed.y + aSeed.x;
  float ang = uTime * 0.06 * aSeed.y;
  float ca = cos(ang);
  float sa = sin(ang);
  vec3 p = vec3(
    ca * aPos.x - sa * aPos.z + sin(t * 0.7) * 0.18,
    aPos.y + sin(t * 0.45) * 0.28,
    sa * aPos.x + ca * aPos.z + cos(t * 0.6) * 0.18
  );

  vec3 viewPos = uViewTilt * p;
  float depth = max(uCamDist - viewPos.z, 1.0);
  float xClip = uProjScale.x * (viewPos.x - uPan.x);
  float yClip = uProjScale.y * (viewPos.y - uPan.y);
  gl_Position = vec4(xClip / depth, yClip / depth, 0.0, 1.0);

  const vec3 CYAN = vec3(150.0, 226.0, 255.0) / 255.0;
  const vec3 PINK = vec3(255.0, 172.0, 212.0) / 255.0;
  vColor = mix(CYAN, PINK, aSeed.z);
  vAlpha = 0.22 + 0.38 * pow(0.5 + 0.5 * sin(t * 1.9), 2.0);
  gl_PointSize = clamp(uDotSize * 0.85 * (16.0 / depth), 1.2, 5.5);
}
`;

export const PARTICLE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlpha;

out vec4 fragColor;

void main() {
  if (vAlpha <= 0.005) discard;
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  // Crisp luminous stardust core matching Intro.draw pixel sparkle with subtle soft halo
  float core = smoothstep(0.25, 0.04, r2);
  fragColor = vec4(vColor * (0.9 + 0.35 * core), vAlpha * core);
}
`;
