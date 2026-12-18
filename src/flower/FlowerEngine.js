import { buildAsciiTables, renderGlyphAtlasCanvas } from './asciiAtlas';
import {
  buildAllSceneData,
  butterflyFrameAndPos,
  fillLilyCurves,
} from './bouquetGeometry';
import {
  BREATH,
  BUTTERFLY_FLAPS,
  CAMERA_DISTANCE,
  CAMERA_TILT,
  CENTER_HEIGHT,
  CLOSEUP_LILY,
  CLOSEUP_SLOWDOWN,
  CLOSEUP_ZOOM,
  INTRO_GLOW,
  INTRO_SECONDS,
  LILY_CURVE_STEPS,
  LOOP_SECONDS,
  START_ANGLE,
  TAU,
} from './constants';
import { clamp, cross3, mix3, norm3, smoothstep } from './math';
import {
  AMBIENT_PARTICLE_VS,
  ASCII_POST_FS,
  BUTTERFLY_FS,
  BUTTERFLY_VS,
  DISSOLVE_PARTICLE_VS,
  ENVELOPE_FS,
  ENVELOPE_VS,
  ENV_PARTICLE_VS,
  FULLSCREEN_VS,
  GIFT_FS,
  GIFT_VS,
  LILY_PETAL_FS,
  LILY_PETAL_VS,
  PARTICLE_FS,
  RESOLVE_FS,
  STAMEN_VS,
  STATIC_FS,
  STATIC_VS,
  WEAVE_PARTICLE_VS,
} from './shaders';

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

function makeBuffer(gl, data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
  const buf = gl.createBuffer();
  gl.bindBuffer(target, buf);
  gl.bufferData(target, data, usage);
  return buf;
}

function buildTurnMat3(yaw, tilt) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(tilt);
  const sx = Math.sin(tilt);
  return new Float32Array([
    cy, sx * sy, -cx * sy,
    0, cx, sx,
    sy, -sx * cy, cx * cy,
  ]);
}

function buildViewTiltMat3(tilt) {
  return buildTurnMat3(0, tilt);
}

function frameToGlMat3(frame) {
  const [r0, r1, r2] = frame;
  return new Float32Array([
    r0[0], r0[1], r0[2],
    r1[0], r1[1], r1[2],
    r2[0], r2[1], r2[2],
  ]);
}

function mulMat3Vec3(mColMajor, v) {
  return [
    mColMajor[0] * v[0] + mColMajor[3] * v[1] + mColMajor[6] * v[2],
    mColMajor[1] * v[0] + mColMajor[4] * v[1] + mColMajor[7] * v[2],
    mColMajor[2] * v[0] + mColMajor[5] * v[1] + mColMajor[8] * v[2],
  ];
}

export class FlowerEngine {
  constructor(canvas, onTelemetry, onEnvelopeProject) {
    this.canvas = canvas;
    this.onTelemetry = onTelemetry;
    this.onEnvelopeProject = onEnvelopeProject;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;

    this.targetScroll = 0;
    this.scroll = 0;
    this.dragYaw = 0;
    this.targetDragYaw = 0;
    this.elapsed = 0;
    this.postAssembleTime = 0;
    this.butterflyOrbitTime = 0;
    this.lastFrameTs = 0;
    this.lastHudTs = 0;
    this.rafId = null;
    this.disposed = false;
    this.autoCinema = false;

    // Interactive 3D ASCII letter-in-bouquet focus, zoom & scroll-driven open state
    this.letterMode = false;
    this.letterFocus = 0;
    this.letterProgress = 0;
    this.targetLetterProgress = 0;
    this.hoverPause = false;
    this.letterStartYaw = 0;
    this.letterZoomYaw = 0;
    this.lastBouquetYaw = (START_ANGLE * Math.PI) / 180;

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.cellW = 4;
    this.cellH = 7;
    this.cols = 1;
    this.rows = 1;
    this.focal = 1000;

    this.sceneData = buildAllSceneData();
    this._initPrograms();
    this._initTextures();
    this._initGeometryVAOs();
    this._initLilyUniformCache();

    this.bloomArray = new Float32Array(this.sceneData.lilies.count);
    this.curveData = new Float32Array(
      (LILY_CURVE_STEPS + 1) * this.sceneData.lilies.count * 2 * 4
    );

    const heroIdx = CLOSEUP_LILY;
    const heroOrigin = this.sceneData.lilies.origins[heroIdx];
    const heroAxis = this.sceneData.lilies.frames[heroIdx][1];
    this.heroWorld = [
      heroOrigin[0] + heroAxis[0] * 0.45,
      heroOrigin[1] + heroAxis[1] * 0.45,
      heroOrigin[2] + heroAxis[2] * 0.45,
    ];

    this.resize();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.disposed) this._uploadGlyphAtlas();
      });
    }
  }

  _initPrograms() {
    const gl = this.gl;
    this.progs = {
      static: createProgram(gl, STATIC_VS, STATIC_FS),
      gift: createProgram(gl, GIFT_VS, GIFT_FS),
      envelope: createProgram(gl, ENVELOPE_VS, ENVELOPE_FS),
      lilyPetal: createProgram(gl, LILY_PETAL_VS, LILY_PETAL_FS),
      stamen: createProgram(gl, STAMEN_VS, STATIC_FS),
      butterfly: createProgram(gl, BUTTERFLY_VS, BUTTERFLY_FS),
      resolve: createProgram(gl, FULLSCREEN_VS, RESOLVE_FS),
      ascii: createProgram(gl, FULLSCREEN_VS, ASCII_POST_FS),
      weavePart: createProgram(gl, WEAVE_PARTICLE_VS, PARTICLE_FS),
      dissolvePart: createProgram(gl, DISSOLVE_PARTICLE_VS, PARTICLE_FS),
      envPart: createProgram(gl, ENV_PARTICLE_VS, PARTICLE_FS),
      ambientPart: createProgram(gl, AMBIENT_PARTICLE_VS, PARTICLE_FS),
    };

    this.locs = {};
    for (const [name, prog] of Object.entries(this.progs)) {
      const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      const map = {};
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(prog, i);
        if (!info) continue;
        const cleanName = info.name.replace(/\[0\]$/, '');
        map[cleanName] = gl.getUniformLocation(prog, info.name);
      }
      this.locs[name] = map;
    }
  }

  _initTextures() {
    const gl = this.gl;

    this.asciiTables = buildAsciiTables();
    this.tokenTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tokenTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.asciiTables.tableWidth,
      this.asciiTables.tableHeight,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.asciiTables.tableData
    );

    this.glyphTex = gl.createTexture();
    this._uploadGlyphAtlas();

    const pa = this.sceneData.lilies.petalAtlas;
    this.petalAtlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.petalAtlasTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      pa.width,
      pa.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pa.data
    );

    this.curveTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      LILY_CURVE_STEPS + 1,
      this.sceneData.lilies.count * 2,
      0,
      gl.RGBA,
      gl.FLOAT,
      null
    );
  }

  _uploadGlyphAtlas() {
    const gl = this.gl;
    // Render glyph atlas crisp at 2x current physical cell dimensions with mipmaps
    const gw = Math.max(12, Math.min(36, this.cellW * 2));
    const gh = Math.max(20, Math.min(54, this.cellH * 2));
    const atlasCanvas = renderGlyphAtlasCanvas(this.asciiTables.chars, gw, gh);
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  _initLilyUniformCache() {
    const { frames, origins, sizes, count } = this.sceneData.lilies;
    this.lilyFramesFlat = new Float32Array(count * 9);
    this.lilyOriginsFlat = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.lilyFramesFlat.set(frameToGlMat3(frames[i]), i * 9);
      this.lilyOriginsFlat.set(origins[i], i * 3);
    }
    this.lilySizesFlat = sizes;
  }

  _makeIndexedVAO(attribs, indices) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bufs = [];
    for (const { loc, data, size } of attribs) {
      const buf = makeBuffer(gl, data);
      bufs.push(buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    let idxBuf = null;
    if (indices) {
      idxBuf = makeBuffer(gl, indices, gl.ELEMENT_ARRAY_BUFFER);
    }
    gl.bindVertexArray(null);
    return { vao, bufs, idxBuf, count: indices ? indices.length : 0 };
  }

  _initGeometryVAOs() {
    const gl = this.gl;
    const d = this.sceneData;

    this.vaos = {
      static: this._makeIndexedVAO(
        [
          { loc: 0, data: d.staticMesh.positions, size: 3 },
          { loc: 1, data: d.staticMesh.normals, size: 3 },
          { loc: 2, data: d.staticMesh.colors, size: 3 },
          { loc: 3, data: d.staticMesh.meta, size: 4 },
        ],
        d.staticMesh.indices
      ),
      gift: this._makeIndexedVAO(
        [
          { loc: 0, data: d.giftBox.mesh.positions, size: 3 },
          { loc: 1, data: d.giftBox.mesh.normals, size: 3 },
          { loc: 2, data: d.giftBox.mesh.colors, size: 3 },
          { loc: 3, data: d.giftBox.mesh.meta, size: 4 },
        ],
        d.giftBox.mesh.indices
      ),
      envelope: this._makeIndexedVAO(
        [
          { loc: 0, data: d.envelope.mesh.positions, size: 3 },
          { loc: 1, data: d.envelope.mesh.normals, size: 3 },
          { loc: 2, data: d.envelope.mesh.colors, size: 3 },
          { loc: 3, data: d.envelope.mesh.meta, size: 4 },
        ],
        d.envelope.mesh.indices
      ),
      envPart: {
        ...this._makeIndexedVAO([
          { loc: 0, data: d.envelope.particles.origin, size: 3 },
          { loc: 1, data: d.envelope.particles.color, size: 3 },
          { loc: 2, data: d.envelope.particles.params, size: 4 },
          { loc: 3, data: d.envelope.particles.part, size: 1 },
        ]),
        count: d.envelope.particles.count,
      },
      lilyPetal: this._makeIndexedVAO(
        [
          { loc: 0, data: d.lilies.petalMesh.meta, size: 4 },
          { loc: 1, data: d.lilies.petalMesh.shape, size: 4 },
          { loc: 2, data: d.lilies.petalMesh.uv, size: 4 },
        ],
        d.lilies.petalMesh.indices
      ),
      lilyDew: this._makeIndexedVAO(
        [
          { loc: 0, data: d.lilies.dewMesh.meta, size: 4 },
          { loc: 1, data: d.lilies.dewMesh.shape, size: 4 },
          { loc: 2, data: d.lilies.dewMesh.colorArrive, size: 4 },
        ],
        d.lilies.dewMesh.indices
      ),
      stamen: this._makeIndexedVAO(
        [
          { loc: 0, data: d.lilies.stamenMesh.positions, size: 3 },
          { loc: 1, data: d.lilies.stamenMesh.normals, size: 3 },
          { loc: 2, data: d.lilies.stamenMesh.colors, size: 3 },
          { loc: 3, data: d.lilies.stamenMesh.meta, size: 4 },
        ],
        d.lilies.stamenMesh.indices
      ),
      butterfly: this._makeIndexedVAO(
        [
          { loc: 0, data: d.butterfly.positions, size: 3 },
          { loc: 1, data: d.butterfly.normals, size: 3 },
          { loc: 2, data: d.butterfly.colors, size: 3 },
          { loc: 3, data: d.butterfly.wingFlag, size: 1 },
        ],
        d.butterfly.indices
      ),
      weavePart: {
        ...this._makeIndexedVAO([
          { loc: 0, data: d.weaveParticles.startWorld, size: 3 },
          { loc: 1, data: d.weaveParticles.targetWorld, size: 3 },
          { loc: 2, data: d.weaveParticles.color, size: 3 },
          { loc: 3, data: d.weaveParticles.drift, size: 3 },
          { loc: 4, data: d.weaveParticles.timing, size: 2 },
        ]),
        count: d.weaveParticles.count,
      },
      dissolvePart: {
        ...this._makeIndexedVAO([
          { loc: 0, data: d.dissolveParticles.origin, size: 3 },
          { loc: 1, data: d.dissolveParticles.color, size: 3 },
          { loc: 2, data: d.dissolveParticles.params, size: 4 },
          { loc: 3, data: d.dissolveParticles.target, size: 3 },
          { loc: 4, data: d.dissolveParticles.isLid, size: 1 },
        ]),
        count: d.dissolveParticles.count,
      },
      ambientPart: {
        ...this._makeIndexedVAO([
          { loc: 0, data: d.ambientParticles.pos, size: 3 },
          { loc: 1, data: d.ambientParticles.seed, size: 3 },
        ]),
        count: d.ambientParticles.count,
      },
    };

    this.emptyVAO = gl.createVertexArray();
  }

  _createMRTFramebuffer(w, h, withDepth) {
    const gl = this.gl;
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

    const makeAtt = (att) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_2D, tex, 0);
      return tex;
    };

    const colorTex = makeAtt(gl.COLOR_ATTACHMENT0);
    const depthMatTex = makeAtt(gl.COLOR_ATTACHMENT1);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    let depthRb = null;
    if (withDepth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, colorTex, depthMatTex, depthRb, w, h };
  }

  _disposeFBO(f) {
    if (!f) return;
    const gl = this.gl;
    gl.deleteFramebuffer(f.fbo);
    gl.deleteTexture(f.colorTex);
    gl.deleteTexture(f.depthMatTex);
    if (f.depthRb) gl.deleteRenderbuffer(f.depthRb);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const cssH = Math.max(1, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.dpr = dpr;
    this.width = Math.round(cssW * dpr);
    this.height = Math.round(cssH * dpr);
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    // Keep exact same ASCII density (~140 cells across bouquet) on PC, tablet, and mobile!
    // On landscape desktop (cssW/5.55 >= cssH/8.45), effectiveCssH === cssH === minDim -> 100% identical to desktop.
    const effectiveCssH = Math.min(cssH, cssW * (8.45 / 5.55));
    const cellHCss = dpr >= 1.5
      ? clamp(effectiveCssH * 0.0056, 3.6, 5.8)
      : clamp(Math.round(effectiveCssH * 0.0074), 4, 7);
    const cellWCss = dpr >= 1.5
      ? cellHCss * 0.60
      : Math.max(3, Math.round(cellHCss * 0.60));
    this.cellW = Math.max(3, Math.round(cellWCss * dpr));
    this.cellH = Math.max(4, Math.round(cellHCss * dpr));
    this.cols = Math.max(24, Math.ceil(this.width / this.cellW));
    this.rows = Math.max(24, Math.ceil(this.height / this.cellH));

    // Larger, grander bouquet framing with clean headroom for butterfly crest & closing caption
    const focalX = (this.width / 5.55) * CAMERA_DISTANCE;
    const focalY = (this.height / 8.45) * CAMERA_DISTANCE;
    this.focal = Math.min(focalX, focalY);

    this._uploadGlyphAtlas();
    this._disposeFBO(this.hiFBO);
    this._disposeFBO(this.cellFBO);
    this.hiFBO = this._createMRTFramebuffer(this.cols * 2, this.rows * 2, true);
    this.cellFBO = this._createMRTFramebuffer(this.cols, this.rows, false);
  }

  setScroll(p) {
    this.targetScroll = clamp(p, 0, 1);
  }

  resetToStart() {
    this.scroll = 0;
    this.targetScroll = 0;
    this.postAssembleTime = 0;
    this.butterflyOrbitTime = 0;
    this.dragYaw = 0;
    this.targetDragYaw = 0;
    this.letterMode = false;
    this.letterFocus = 0;
    this.letterProgress = 0;
    this.targetLetterProgress = 0;
  }

  setLetterMode(active, initialP = 0) {
    if (active && !this.letterMode) {
      const targetAz = -this.sceneData.envelope.azimuth;
      const cur = this.lastBouquetYaw;
      const delta = ((((targetAz - cur) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
      this.letterStartYaw = cur;
      this.letterZoomYaw = cur + delta;
      this.letterMode = true;
      this.letterProgress = clamp(initialP, 0, 1);
      this.targetLetterProgress = clamp(initialP, 0, 1);
    } else if (!active && this.letterMode) {
      this.letterMode = false;
      this.targetLetterProgress = 0;
    }
  }

  setLetterProgress(p) {
    this.targetLetterProgress = clamp(p, 0, 1);
  }

  setHoverPause(paused) {
    this.hoverPause = Boolean(paused);
  }

  addDragYaw(deltaRad) {
    this.targetDragYaw += deltaRad;
  }

  setAutoCinema(enabled) {
    this.autoCinema = enabled;
  }

  start() {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      const dt = Math.min((now - this.lastFrameTs) / 1000, 0.05);
      this.lastFrameTs = now;
      this._step(dt, now);
      this._render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _step(dt, now) {
    this.elapsed += dt;

    const scrollLerp = 1 - Math.exp(-8.5 * dt);
    this.scroll += (this.targetScroll - this.scroll) * scrollLerp;
    const yawLerp = 1 - Math.exp(-10.0 * dt);
    this.dragYaw += (this.targetDragYaw - this.dragYaw) * yawLerp;

    // Smoothly ramp letter focus zoom in/out and letter scroll progress
    const focusTarget = this.letterMode ? 1 : 0;
    const focusSpeed = this.letterMode ? 1.55 : 1.95;
    if (this.letterFocus < focusTarget) {
      this.letterFocus = Math.min(1, this.letterFocus + dt * focusSpeed);
    } else if (this.letterFocus > focusTarget) {
      this.letterFocus = Math.max(0, this.letterFocus - dt * focusSpeed);
    }
    const letterLerp = 1 - Math.exp(-9.0 * dt);
    this.letterProgress += (this.targetLetterProgress - this.letterProgress) * letterLerp;
    if (!this.letterMode && this.letterFocus < 0.02) {
      this.letterProgress = 0;
      this.targetLetterProgress = 0;
    }

    // Bouquet rotation pauses smoothly while hovering letter pin or reading the letter
    const hoverSlow = this.hoverPause ? 0.08 : 1.0;
    const orbitWeight =
      smoothstep(0.76, 0.86, this.scroll) *
      (1 - smoothstep(0, 0.5, this.letterFocus)) *
      hoverSlow;
    if (orbitWeight > 0.001) {
      this.postAssembleTime += dt * orbitWeight;
    } else if (this.scroll < 0.10) {
      this.postAssembleTime *= Math.exp(-4.0 * dt);
    }

    // Butterfly ALWAYS keeps flying & orbiting smoothly — even when bouquet pauses or while reading the letter!
    const flyLiveWeight = smoothstep(0.32, 0.40, this.scroll);
    if (flyLiveWeight > 0.001) {
      this.butterflyOrbitTime += dt * flyLiveWeight;
    } else if (this.scroll < 0.10) {
      this.butterflyOrbitTime *= Math.exp(-4.0 * dt);
    }

    if (this.onTelemetry && now - this.lastHudTs > 50) {
      this.lastHudTs = now;
      const state = this._computeState();
      const approxLetters = Math.round(
        this.cols *
          this.rows *
          (state.dissolve < 0.95
            ? 0.22 * (1 - state.dissolve * 0.72) + 0.30 * state.assembleT
            : (0.15 + 0.24 * state.assembleT) * (1 + 0.55 * state.close))
      );
      this.onTelemetry({
        scroll: this.scroll,
        rotationDeg: ((state.displayYaw * 180) / Math.PI % 360 + 360) % 360,
        bloomMean: state.bloomMean,
        letters: approxLetters,
        close: state.close,
      });
    }
  }

  _computeState() {
    const s = this.scroll;

    // Stage 1–2: Gift box opens & dissolves into pink/cyan stardust (0.06 -> 0.34)
    const lidOpen = smoothstep(0.05, 0.16, s);
    const dissolve = smoothstep(0.09, 0.35, s) * 1.84;
    const giftVisible = dissolve < 1.02;
    const giftFloatY = Math.sin(this.elapsed * 1.7) * 0.08 * (1 - smoothstep(0.07, 0.20, s));

    // Stage 3: Empty pink wrapping cone & satin bow weave ONLY (0.15 -> 0.32 -> assembleT 0..0.275)
    // Stage 4: Empty wrapped bouquet rotates by itself (0.32 -> 0.41 -> assembleT holds ~0.275..0.292)
    // Stage 5: Stems, foliage, leaves, roses, and lilies emerge ONE BY ONE (0.41 -> 0.79 -> assembleT 0.292..1.0)
    const wrapPhase = smoothstep(0.15, 0.32, s) * 0.275;
    const holdPhase = smoothstep(0.32, 0.41, s) * 0.017;
    const gardenPhase = smoothstep(0.41, 0.79, s) * 0.708;
    const assembleT = clamp(wrapPhase + holdPhase + gardenPhase, 0, 1);

    const flyAlpha = smoothstep(0.14, 0.22, s);

    // Stage 6: Hero Lily #1 closeup zoom (0.82 -> 0.96), then pull back to full bouquet
    const closeIn = smoothstep(0.82, 0.88, s);
    const closeOut = 1.0 - smoothstep(0.92, 0.985, s);
    const close = closeIn * closeOut;

    // Camera yaw:
    // Gift box turns gently on Screen 1
    const giftYaw = 0.54 + this.elapsed * 0.26 + this.dragYaw;

    // Bouquet yaw choreography:
    // - Starts at START_ANGLE (30° showing ribbon bow)
    // - Empty cone turns gracefully ~75° during 0.31 -> 0.42 BEFORE stems/flowers grow!
    // - Continues rotating smoothly as stems, roses, and lilies grow one by one
    // - Aligns Hero Lily #1 straight to camera (~210°) at closeup (s = 0.89), then rotates freely forever
    const emptyConeSpin = smoothstep(0.30, 0.43, s) * 1.25;
    const gardenSpin = smoothstep(0.43, 0.89, s) * 2.02;
    const finaleSpin = smoothstep(0.89, 1.0, s) * 0.95;
    const livePhase = (TAU * this.postAssembleTime) / LOOP_SECONDS;
    const rawPhase = emptyConeSpin + gardenSpin + finaleSpin + livePhase;
    const baseBouquetYaw =
      rawPhase +
      CLOSEUP_SLOWDOWN * Math.sin(rawPhase) * 0.32 +
      (START_ANGLE * Math.PI) / 180 +
      this.dragYaw;

    const lf = smoothstep(0, 1, this.letterFocus);
    const bouquetYaw = baseBouquetYaw * (1 - lf) + this.letterZoomYaw * lf;
    this.lastBouquetYaw = bouquetYaw;

    // Butterfly flight time:
    // - Spirals UP from bottom-left (-4..0s) as wrapping paper weaves (s: 0.15 -> 0.33)
    // - Continuously orbits above the bouquet FOREVER (even when bouquet pauses on hover or during letter reading!)
    let flySeconds;
    if (s < 0.33) {
      const f = smoothstep(0.15, 0.33, s);
      flySeconds = (f - 1.0) * INTRO_SECONDS;
    } else {
      const scrollOrbit = smoothstep(0.33, 0.82, s) * LOOP_SECONDS * 0.45;
      flySeconds = scrollOrbit + this.butterflyOrbitTime;
    }
    const flyBeat = Math.sin(
      (BUTTERFLY_FLAPS * TAU * (this.elapsed * 0.92)) / LOOP_SECONDS
    );
    const flapRad = ((24 + 40 * flyBeat) * Math.PI) / 180;

    // Per-lily bloom: each lily unfurls smoothly right after its own stem & bud materialize!
    let bloomSum = 0;
    const { count, offsets, lilyStarts } = this.sceneData.lilies;
    const postBloomBoost = 0.16 * smoothstep(0.75, 0.84, s);
    for (let i = 0; i < count; i++) {
      const start = lilyStarts[i];
      const opened = smoothstep(start + 0.02, start + 0.15, assembleT + postBloomBoost);
      const breath = 1.0 - BREATH * (0.5 + 0.5 * Math.sin(2 * this.elapsed * 0.65 + offsets[i]));
      const val = opened * breath;
      this.bloomArray[i] = val;
      bloomSum += val;
    }

    const tilt = (CAMERA_TILT * Math.PI) / 180;
    const env = this.sceneData.envelope;
    const lp = this.letterProgress;

    // ─── Native 3D ASCII Letter Kinematics (driven directly by scroll lp: 0 -> 1) ───
    // 1. Wax seal dissolves into GPU stardust (0.03 -> 0.24)
    const sealDissolve = lf > 0.1 ? smoothstep(0.03, 0.24, lp) * 1.82 : 0.0;
    // 2. 3D Triangular flap swings outward & upward (0.14 -> 0.36)
    const flapAngle = lf > 0.1 ? smoothstep(0.14, 0.36, lp) * ((175 * Math.PI) / 180) : 0.0;
    // 3. Folded 3D ASCII letter sheet slides up out of pocket (0.24 -> 0.54)
    const paperSlide = lf > 0.1 ? smoothstep(0.24, 0.54, lp) : 0.0;
    // 4. Upper half of 3D letter unfolds flat toward viewer (0.38 -> 0.64)
    const unfoldAngle = (1.0 - smoothstep(0.38, 0.64, lp)) * ((178 * Math.PI) / 180);
    // 5. Emptied 3D envelope pocket & flap dissolve into GPU stardust (0.40 -> 0.70)
    const envDissolve = lf > 0.1 ? smoothstep(0.40, 0.70, lp) * 1.84 : 0.0;
    // 6. Inner reading area deepens gently to velvet dark ASCII as camera zooms into paper (0.56 -> 0.74)
    const paperReadDim = lf > 0.1 ? smoothstep(0.56, 0.74, lp) : 0.0;

    // Blend envelope frame smoothly from jaunty bouquet restFrame -> camera-square readFrame!
    const sqFwd = norm3(mix3(env.restFrame[2], env.readFrame[2], lf));
    const sqRightRaw = mix3(env.restFrame[0], env.readFrame[0], lf);
    const sqUp = norm3(cross3(sqFwd, sqRightRaw));
    const sqRight = norm3(cross3(sqUp, sqFwd));
    const envFrame = [sqRight, sqUp, sqFwd];

    // Lift envelope smoothly slightly forward out of the lilies as camera focuses on it
    const liftFwd = 0.42 * lf;
    const envOrigin = [
      env.center[0] + sqFwd[0] * liftFwd,
      env.center[1] + sqFwd[1] * liftFwd,
      env.center[2] + sqFwd[2] * liftFwd,
    ];
    const envScale = 1.0 + 0.14 * lf;

    const bouquetTurn = buildTurnMat3(bouquetYaw, tilt);
    const giftTurn = buildTurnMat3(giftYaw, tilt);
    const viewTilt = buildViewTiltMat3(tilt);

    const heroView = mulMat3Vec3(bouquetTurn, this.heroWorld);
    const envOriginView = mulMat3Vec3(bouquetTurn, envOrigin);
    const envOutView = mulMat3Vec3(bouquetTurn, sqFwd);

    // Center of unfolded 3D ASCII paper in world space (glides smoothly from envelope -> paper center)
    const paperCenterLocalY = (0.30 + paperSlide * 0.58) * envScale;
    const paperCenterLocalZ = paperSlide * 0.095 * envScale;
    const paperCenterWorld = [
      envOrigin[0] + sqUp[0] * paperCenterLocalY + sqFwd[0] * paperCenterLocalZ,
      envOrigin[1] + sqUp[1] * paperCenterLocalY + sqFwd[1] * paperCenterLocalZ,
      envOrigin[2] + sqUp[2] * paperCenterLocalY + sqFwd[2] * paperCenterLocalZ,
    ];
    const paperCenterView = mulMat3Vec3(bouquetTurn, paperCenterWorld);

    // Camera zoom: smoothly zooms onto envelope (~3.1x), then zooms into unfolded 3D ASCII paper (~4.4-5.2x responsive!)
    const paperFocusT = smoothstep(0.46, 0.74, lp) * lf;
    const focusView = mix3(envOriginView, paperCenterView, paperFocusT);
    const focusDepth = Math.max(CAMERA_DISTANCE - focusView[2], 2.0);
    const desiredPaperH = env.paperHalfH * 2 * envScale;
    const desiredPaperW = env.paperHW * 2 * envScale;
    const zoomFitH = (this.height * 0.80 * focusDepth) / (this.focal * desiredPaperH);
    const zoomFitW = (this.width * 0.90 * focusDepth) / (this.focal * desiredPaperW);
    const targetPaperZoom = clamp(Math.min(zoomFitH, zoomFitW), 2.2, 5.4);
    const envBaseZoom = clamp(
      Math.min(
        (this.height * 0.36 * focusDepth) / (this.focal * env.hh * 2 * envScale),
        (this.width * 0.56 * focusDepth) / (this.focal * env.hw * 2 * envScale)
      ),
      2.0,
      3.5
    );
    const targetLetterZoom = envBaseZoom + (targetPaperZoom - envBaseZoom) * paperFocusT;

    const closeupZoom = Math.pow(CLOSEUP_ZOOM, close * (1 - lf));
    const letterZoom = Math.pow(targetLetterZoom, lf);
    const zoom = closeupZoom * letterZoom;
    const shift = ((1.0 - 1.0 / closeupZoom) / (1.0 - 1.0 / CLOSEUP_ZOOM)) * (1 - lf);

    const giftZoomAdjust = 1.0 - 0.16 * (1 - smoothstep(0.05, 0.22, s));
    const effectiveZoom = zoom * giftZoomAdjust;

    const basePanY = -CENTER_HEIGHT - 0.12 + 0.26 * (1 - smoothstep(0.03, 0.22, s));
    const normalPanX = heroView[0] * shift;
    const normalPanY = basePanY * (1.0 - shift) + heroView[1] * shift;
    const pan = [
      normalPanX * (1 - lf) + focusView[0] * lf,
      normalPanY * (1 - lf) + focusView[1] * lf,
    ];

    // Exact 2D CSS pixel projection of envelope (for pin) AND unfolded 3D paper (for pure typography alignment!)
    const envDepth = Math.max(CAMERA_DISTANCE - envOriginView[2], 0.5);
    const envScalePx = (this.focal * effectiveZoom) / envDepth;
    const envScreenX = (this.width * 0.5 + envScalePx * (envOriginView[0] - pan[0])) / this.dpr;
    const envScreenY = (this.height * 0.5 - envScalePx * (envOriginView[1] - pan[1])) / this.dpr;

    const paperDepth = Math.max(CAMERA_DISTANCE - paperCenterView[2], 0.5);
    const paperScalePx = (this.focal * effectiveZoom) / paperDepth;
    const paperScreenX = (this.width * 0.5 + paperScalePx * (paperCenterView[0] - pan[0])) / this.dpr;
    const paperScreenY = (this.height * 0.5 - paperScalePx * (paperCenterView[1] - pan[1])) / this.dpr;
    const paperScreenW = (desiredPaperW * paperScalePx) / this.dpr;
    const paperScreenH = (desiredPaperH * paperScalePx) / this.dpr;

    return {
      lidOpen,
      dissolve,
      giftVisible,
      giftFloatY,
      assembleT,
      flyAlpha,
      close: close * (1 - lf),
      letterFocus: lf,
      letterProgress: lp,
      zoom: effectiveZoom,
      bouquetTurn,
      giftTurn,
      viewTilt,
      pan,
      envAnim: {
        frame: envFrame,
        origin: envOrigin,
        scale: envScale,
        flapAngle,
        paperSlide,
        unfoldAngle,
        sealDissolve,
        envDissolve,
        paperReadDim,
      },
      envProjection: {
        x: envScreenX,
        y: envScreenY,
        facingFront: envOutView[2] > 0.14,
        visibility: smoothstep(0.08, 0.42, envOutView[2]),
        ready: assembleT >= 0.93 && close < 0.45,
        letterFocus: lf,
        letterProgress: lp,
        paperRect: {
          cx: paperScreenX,
          cy: paperScreenY,
          w: paperScreenW,
          h: paperScreenH,
        },
      },
      flySeconds,
      flyBeat,
      flapRad,
      bloomMean: bloomSum / count,
      displayYaw: s < 0.18 ? giftYaw : bouquetYaw,
    };
  }

  _setCommonProj(locs, turnMat3, state) {
    const gl = this.gl;
    const projX = (2.0 * this.focal * state.zoom) / this.width;
    const projY = (2.0 * this.focal * state.zoom) / this.height;
    gl.uniformMatrix3fv(locs.uTurn, false, turnMat3);
    gl.uniform2f(locs.uPan, state.pan[0], state.pan[1]);
    gl.uniform2f(locs.uProjScale, projX, projY);
    gl.uniform1f(locs.uCamDist, CAMERA_DISTANCE);
  }

  _render() {
    const gl = this.gl;
    const state = this._computeState();
    if (this.onEnvelopeProject) {
      this.onEnvelopeProject(state.envProjection);
    }
    const projX = (2.0 * this.focal * state.zoom) / this.width;
    const projY = (2.0 * this.focal * state.zoom) / this.height;

    // ─── PASS 1: 3D Geometry -> 2x2 Supersampled MRT FBO ─────────────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hiFBO.fbo);
    gl.viewport(0, 0, this.hiFBO.w, this.hiFBO.h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1.0, 0);

    if (state.giftVisible) {
      const prog = this.progs.gift;
      const locs = this.locs.gift;
      gl.useProgram(prog);
      this._setCommonProj(locs, state.giftTurn, state);
      gl.uniform1f(locs.uLidOpen, state.lidOpen);
      gl.uniform1f(locs.uLidPivotY, this.sceneData.giftBox.lidPivotY);
      gl.uniform1f(locs.uFloatY, state.giftFloatY);
      gl.uniform1f(locs.uDissolve, state.dissolve);
      gl.bindVertexArray(this.vaos.gift.vao);
      gl.drawElements(gl.TRIANGLES, this.vaos.gift.count, gl.UNSIGNED_INT, 0);
    }

    if (state.assembleT > 0.001) {
      fillLilyCurves(this.bloomArray, this.curveData);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        LILY_CURVE_STEPS + 1,
        this.sceneData.lilies.count * 2,
        gl.RGBA,
        gl.FLOAT,
        this.curveData
      );

      {
        const prog = this.progs.static;
        const locs = this.locs.static;
        gl.useProgram(prog);
        this._setCommonProj(locs, state.bouquetTurn, state);
        gl.uniform1f(locs.uAssembleT, state.assembleT);
        gl.uniform1f(locs.uIntroSeconds, INTRO_SECONDS * 1.45);
        gl.uniform1f(locs.uIntroGlow, INTRO_GLOW);
        gl.bindVertexArray(this.vaos.static.vao);
        gl.drawElements(gl.TRIANGLES, this.vaos.static.count, gl.UNSIGNED_INT, 0);
      }

      {
        const prog = this.progs.lilyPetal;
        const locs = this.locs.lilyPetal;
        gl.useProgram(prog);
        this._setCommonProj(locs, state.bouquetTurn, state);
        gl.uniform1i(locs.uCurveTex, 0);
        gl.uniform1f(locs.uCurveSteps, LILY_CURVE_STEPS);
        gl.uniformMatrix3fv(locs.uLilyFrames, false, this.lilyFramesFlat);
        gl.uniform3fv(locs.uLilyOrigins, this.lilyOriginsFlat);
        gl.uniform1fv(locs.uLilySizes, this.lilySizesFlat);
        gl.uniform1fv(locs.uLilyBlooms, this.bloomArray);
        gl.uniform1f(locs.uAssembleT, state.assembleT);
        gl.uniform1f(locs.uIntroSeconds, INTRO_SECONDS * 1.45);
        gl.uniform1f(locs.uIntroGlow, INTRO_GLOW);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.petalAtlasTex);
        gl.uniform1i(locs.uPetalAtlas, 1);

        gl.uniform1i(locs.uIsDew, 0);
        gl.bindVertexArray(this.vaos.lilyPetal.vao);
        gl.drawElements(gl.TRIANGLES, this.vaos.lilyPetal.count, gl.UNSIGNED_INT, 0);

        gl.uniform1i(locs.uIsDew, 1);
        gl.bindVertexArray(this.vaos.lilyDew.vao);
        gl.drawElements(gl.TRIANGLES, this.vaos.lilyDew.count, gl.UNSIGNED_INT, 0);
      }

      {
        const prog = this.progs.stamen;
        const locs = this.locs.stamen;
        gl.useProgram(prog);
        this._setCommonProj(locs, state.bouquetTurn, state);
        gl.uniformMatrix3fv(locs.uLilyFrames, false, this.lilyFramesFlat);
        gl.uniform3fv(locs.uLilyOrigins, this.lilyOriginsFlat);
        gl.uniform1fv(locs.uLilySizes, this.lilySizesFlat);
        gl.uniform1fv(locs.uLilyBlooms, this.bloomArray);
        gl.uniform1f(locs.uAssembleT, state.assembleT);
        gl.uniform1f(locs.uIntroSeconds, INTRO_SECONDS * 1.45);
        gl.uniform1f(locs.uIntroGlow, INTRO_GLOW);
        gl.bindVertexArray(this.vaos.stamen.vao);
        gl.drawElements(gl.TRIANGLES, this.vaos.stamen.count, gl.UNSIGNED_INT, 0);
      }

      // Articulated 3D ASCII Envelope, Hinged Flap, Wax Seal & Unfolding Paper Sheet
      if (state.assembleT >= 0.87) {
        const ea = state.envAnim;
        const env = this.sceneData.envelope;
        const prog = this.progs.envelope;
        const locs = this.locs.envelope;
        gl.useProgram(prog);
        this._setCommonProj(locs, state.bouquetTurn, state);
        gl.uniformMatrix3fv(locs.uEnvFrame, false, frameToGlMat3(ea.frame));
        gl.uniform3f(locs.uEnvOrigin, ea.origin[0], ea.origin[1], ea.origin[2]);
        gl.uniform1f(locs.uEnvHH, env.hh);
        gl.uniform1f(locs.uEnvHD, env.hd);
        gl.uniform1f(locs.uFlapAngle, ea.flapAngle);
        gl.uniform1f(locs.uPaperSlide, ea.paperSlide);
        gl.uniform1f(locs.uUnfoldAngle, ea.unfoldAngle);
        gl.uniform1f(locs.uEnvScale, ea.scale);
        gl.uniform1f(locs.uAssembleT, state.assembleT);
        gl.uniform1f(locs.uIntroSeconds, INTRO_SECONDS * 1.45);
        gl.uniform1f(locs.uIntroGlow, INTRO_GLOW);
        gl.uniform1f(locs.uSealDissolve, ea.sealDissolve);
        gl.uniform1f(locs.uEnvDissolve, ea.envDissolve);
        gl.uniform1f(locs.uPaperSlide, ea.paperSlide);
        gl.uniform1f(locs.uPaperReadDim, ea.paperReadDim);
        gl.bindVertexArray(this.vaos.envelope.vao);
        gl.drawElements(gl.TRIANGLES, this.vaos.envelope.count, gl.UNSIGNED_INT, 0);
      }
    }

    if (state.flyAlpha > 0.01) {
      const { frame, where } = butterflyFrameAndPos(state.flySeconds);
      const bobY = -0.05 * state.flyBeat;
      const prog = this.progs.butterfly;
      const locs = this.locs.butterfly;
      gl.useProgram(prog);
      this._setCommonProj(locs, state.viewTilt, state);
      gl.uniformMatrix3fv(locs.uFlyFrame, false, frameToGlMat3(frame));
      gl.uniform3f(locs.uFlyPos, where[0], where[1] + bobY, where[2]);
      gl.uniform1f(locs.uFlapRad, state.flapRad);
      gl.uniform1f(locs.uFlyScale, 0.72 + 0.28 * state.flyAlpha);
      gl.uniform1f(locs.uFlyAlpha, state.flyAlpha);
      gl.bindVertexArray(this.vaos.butterfly.vao);
      gl.drawElements(gl.TRIANGLES, this.vaos.butterfly.count, gl.UNSIGNED_INT, 0);
    }

    // ─── PASS 2: 2x2 Front-Surface Resolve -> Cell-Grid FBO ──────────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellFBO.fbo);
    gl.viewport(0, 0, this.cellFBO.w, this.cellFBO.h);
    gl.disable(gl.DEPTH_TEST);

    {
      const prog = this.progs.resolve;
      const locs = this.locs.resolve;
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.hiFBO.colorTex);
      gl.uniform1i(locs.uHiColor, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.hiFBO.depthMatTex);
      gl.uniform1i(locs.uHiDepthMat, 1);
      gl.uniform1f(locs.uZoom, state.zoom);
      gl.bindVertexArray(this.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ─── PASS 3: Fullscreen ASCII Token + Contact Outline Pass ───────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);

    {
      const prog = this.progs.ascii;
      const locs = this.locs.ascii;
      gl.useProgram(prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.cellFBO.colorTex);
      gl.uniform1i(locs.uCellColor, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.cellFBO.depthMatTex);
      gl.uniform1i(locs.uCellDepthMat, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
      gl.uniform1i(locs.uGlyphAtlas, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.tokenTex);
      gl.uniform1i(locs.uTokenTable, 3);

      gl.uniform2f(locs.uViewport, this.width, this.height);
      gl.uniform2f(locs.uCellSize, this.cellW, this.cellH);
      gl.uniform2i(locs.uGridSize, this.cols, this.rows);
      gl.uniform1f(locs.uNumChars, this.asciiTables.chars.length);
      gl.uniform1f(locs.uClose, state.close);

      gl.bindVertexArray(this.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ─── PASS 4: GPU Stardust & Dissolving Gift-Box Particles ────────────────
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    const dotSize = 2.8 * this.dpr;

    {
      const prog = this.progs.ambientPart;
      const locs = this.locs.ambientPart;
      gl.useProgram(prog);
      gl.uniformMatrix3fv(locs.uViewTilt, false, state.viewTilt);
      gl.uniform2f(locs.uPan, state.pan[0], state.pan[1]);
      gl.uniform2f(locs.uProjScale, projX, projY);
      gl.uniform1f(locs.uCamDist, CAMERA_DISTANCE);
      gl.uniform1f(locs.uTime, this.elapsed);
      gl.uniform1f(locs.uDotSize, dotSize);
      gl.bindVertexArray(this.vaos.ambientPart.vao);
      gl.drawArrays(gl.POINTS, 0, this.vaos.ambientPart.count);
    }

    if (state.dissolve > 0.001 && state.dissolve < 1.9) {
      const prog = this.progs.dissolvePart;
      const locs = this.locs.dissolvePart;
      gl.useProgram(prog);
      gl.uniformMatrix3fv(locs.uGiftTurn, false, state.giftTurn);
      gl.uniformMatrix3fv(locs.uBouquetTurn, false, state.bouquetTurn);
      gl.uniform2f(locs.uPan, state.pan[0], state.pan[1]);
      gl.uniform2f(locs.uProjScale, projX, projY);
      gl.uniform1f(locs.uCamDist, CAMERA_DISTANCE);
      gl.uniform1f(locs.uDissolve, state.dissolve);
      gl.uniform1f(locs.uAssembleT, state.assembleT);
      gl.uniform1f(locs.uLidOpen, state.lidOpen);
      gl.uniform1f(locs.uLidPivotY, this.sceneData.giftBox.lidPivotY);
      gl.uniform1f(locs.uFloatY, state.giftFloatY);
      gl.uniform1f(locs.uDotSize, dotSize * 1.05);
      gl.bindVertexArray(this.vaos.dissolvePart.vao);
      gl.drawArrays(gl.POINTS, 0, this.vaos.dissolvePart.count);
    }

    if (state.assembleT > 0.001 && state.assembleT < 1.0) {
      const prog = this.progs.weavePart;
      const locs = this.locs.weavePart;
      gl.useProgram(prog);
      gl.uniformMatrix3fv(locs.uViewTilt, false, state.viewTilt);
      gl.uniformMatrix3fv(locs.uTurn, false, state.bouquetTurn);
      gl.uniform2f(locs.uPan, state.pan[0], state.pan[1]);
      gl.uniform2f(locs.uProjScale, projX, projY);
      gl.uniform1f(locs.uCamDist, CAMERA_DISTANCE);
      gl.uniform1f(locs.uAssembleT, state.assembleT);
      gl.uniform1f(locs.uFlight, 0.11);
      gl.uniform1f(locs.uDotSize, dotSize * 1.05);
      gl.bindVertexArray(this.vaos.weavePart.vao);
      gl.drawArrays(gl.POINTS, 0, this.vaos.weavePart.count);
    }

    // 4D. Native GPU Dissolve Stardust for 3D Wax Seal & Emptied 3D Envelope
    if (state.envAnim.sealDissolve > 0.001 || state.envAnim.envDissolve > 0.001) {
      const ea = state.envAnim;
      const env = this.sceneData.envelope;
      const prog = this.progs.envPart;
      const locs = this.locs.envPart;
      gl.useProgram(prog);
      this._setCommonProj(locs, state.bouquetTurn, state);
      gl.uniformMatrix3fv(locs.uEnvFrame, false, frameToGlMat3(ea.frame));
      gl.uniform3f(locs.uEnvOrigin, ea.origin[0], ea.origin[1], ea.origin[2]);
      gl.uniform1f(locs.uEnvHH, env.hh);
      gl.uniform1f(locs.uEnvHD, env.hd);
      gl.uniform1f(locs.uFlapAngle, ea.flapAngle);
      gl.uniform1f(locs.uEnvScale, ea.scale);
      gl.uniform1f(locs.uSealDissolve, ea.sealDissolve);
      gl.uniform1f(locs.uEnvDissolve, ea.envDissolve);
      gl.uniform1f(locs.uDotSize, dotSize * 1.15);
      gl.bindVertexArray(this.vaos.envPart.vao);
      gl.drawArrays(gl.POINTS, 0, this.vaos.envPart.count);
    }

    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const gl = this.gl;
    this._disposeFBO(this.hiFBO);
    this._disposeFBO(this.cellFBO);
    gl.deleteTexture(this.tokenTex);
    gl.deleteTexture(this.glyphTex);
    gl.deleteTexture(this.petalAtlasTex);
    gl.deleteTexture(this.curveTex);
    for (const v of Object.values(this.vaos)) {
      gl.deleteVertexArray(v.vao);
      for (const b of v.bufs) gl.deleteBuffer(b);
      if (v.idxBuf) gl.deleteBuffer(v.idxBuf);
    }
    gl.deleteVertexArray(this.emptyVAO);
    for (const p of Object.values(this.progs)) {
      gl.deleteProgram(p);
    }
  }
}
