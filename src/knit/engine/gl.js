// WebGL2 helpers: programs with their uniforms, buffers, textures and render targets.
// Every object that this file makes is in `made`, so dispose() gives all of it back. `bytes` is the graphics memory that they
// ask for, so a test can hold the limit.

export function createContext(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: false, ...opts });
  if (!gl) return null;
  // Half-float targets carry the bath and the still mode. iPhone Safari has the half-float extension.
  const half = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
  gl.getExtension('EXT_color_buffer_float');
  return { gl, half, made: [], bytes: 0, side: gl.getExtension('KHR_parallel_shader_compile') };
}

// A computer without a graphics card calculates each picture itself. One frame then takes seconds, and the page stops.
const SOFT = /swiftshader|llvmpipe|softpipe|software/i;
export function isSoft(gl) {
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  return SOFT.test(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function dispose(ctx) {
  for (const free of ctx.made.splice(0)) free();
}

function shader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\nprecision highp sampler2DShadow;\n${src}`);
  gl.compileShader(s);
  return s;
}
// The lines before the first error, for a readable message in development.
function near(log, src) {
  const n = /0:(\d+)/.exec(log);
  return n ? src.split('\n').slice(Math.max(0, n[1] - 12), n[1] - 5).join('\n') : '';
}

// list: { name: [vertex text, fragment text] }. All of them start at once, and the phone works on them side by side. The
// function that comes back is false until they are ready; then it gives { name: { p, u } }.
export function programs(ctx, list) {
  const { gl } = ctx;
  const going = Object.entries(list).map(([name, [vs, fs]]) => {
    const p = gl.createProgram();
    const [v, f] = [shader(gl, gl.VERTEX_SHADER, vs), shader(gl, gl.FRAGMENT_SHADER, fs)];
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    return { name, p, v, f, vs, fs };
  });
  let done = null;
  return (now = false) => {
    if (!done && (now || !ctx.side || going.every((g) => gl.getProgramParameter(g.p, ctx.side.COMPLETION_STATUS_KHR))))
      done = Object.fromEntries(going.map((g) => [g.name, linked(ctx, g)]));
    return done;
  };
}

// The uniforms are read one time, so u.name is fast.
function linked(ctx, { p, v, f, vs, fs }) {
  const { gl } = ctx;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    const bad = gl.getShaderInfoLog(v);
    const log = bad || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p);
    throw new Error(`studio shader: ${log}\n${near(log, bad ? vs : fs)}`);
  }
  gl.deleteShader(v);
  gl.deleteShader(f);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  keep(ctx, () => gl.deleteProgram(p));
  return { p, u };
}

// Remember how to free an object. The function that comes back frees it now and forgets it.
function keep(ctx, free, bytes = 0) {
  const all = () => {
    ctx.bytes -= bytes;
    free();
  };
  ctx.bytes += bytes;
  ctx.made.push(all);
  return () => {
    const i = ctx.made.indexOf(all);
    if (i < 0) return;
    ctx.made.splice(i, 1);
    all();
  };
}

export function buffer(ctx, data, target = ctx.gl.ARRAY_BUFFER, usage = ctx.gl.STATIC_DRAW) {
  const { gl } = ctx;
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage);
  return { b, free: keep(ctx, () => gl.deleteBuffer(b), data.byteLength || data) };
}

// A vertex array. attribs: [{ loc, buffer, size, stride, offset, divisor, int }].
export function vertexArray(ctx, attribs, index) {
  const { gl } = ctx;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const a of attribs) {
    gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer.b);
    gl.enableVertexAttribArray(a.loc);
    if (a.int) gl.vertexAttribIPointer(a.loc, a.size, gl.UNSIGNED_INT, a.stride || 0, a.offset || 0);
    else gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, a.stride || 0, a.offset || 0);
    if (a.divisor) gl.vertexAttribDivisor(a.loc, a.divisor);
  }
  if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index.b);
  gl.bindVertexArray(null);
  return { vao, free: keep(ctx, () => gl.deleteVertexArray(vao)) };
}

// fmt: 'rgba8' | 'rgb8' | 'srgb8' | 'rgba16f' | 'rgba32f'. layers > 0 gives an array texture.
export function texture(ctx, w, h, fmt, data = null, { linear = true, repeat = false, mips = false, layers = 0 } = {}) {
  const { gl } = ctx;
  const F = { rgba8: [gl.RGBA8, gl.UNSIGNED_BYTE], rgb8: [gl.RGB8, gl.UNSIGNED_BYTE, gl.RGB], srgb8: [gl.SRGB8_ALPHA8, gl.UNSIGNED_BYTE], rgba16f: [gl.RGBA16F, gl.HALF_FLOAT], rgba32f: [gl.RGBA32F, gl.FLOAT] }[fmt];
  const target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const t = gl.createTexture();
  gl.bindTexture(target, t);
  if (layers) gl.texImage3D(target, 0, F[0], w, h, layers, 0, F[2] || gl.RGBA, F[1], data);
  else gl.texImage2D(target, 0, F[0], w, h, 0, F[2] || gl.RGBA, F[1], data);
  if (mips) gl.generateMipmap(target);
  const f = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, repeat === true ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  const size = { rgb8: 3, rgba16f: 8, rgba32f: 16 }[fmt] || 4;
  return { t, w, h, target, layers, free: keep(ctx, () => gl.deleteTexture(t), w * h * (layers || 1) * size * (mips ? 4 / 3 : 1)) };
}

// A depth texture that a shader can read. fine: 24 bits in place of 16.
export function depthTexture(ctx, w, h, fine = false) {
  const { gl } = ctx;
  const t = gl.createTexture();
  const T = gl.TEXTURE_2D;
  gl.bindTexture(T, t);
  if (fine) gl.texImage2D(T, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  else gl.texImage2D(T, 0, gl.DEPTH_COMPONENT16, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { t, w, h, target: T, free: keep(ctx, () => gl.deleteTexture(t), w * h * (fine ? 4 : 2)) };
}

// A picture with n samples in each pixel, in light that is even for the eye (sRGB), with its depth. blitFramebuffer makes the mean.
export function samples(ctx, w, h, n) {
  const { gl } = ctx;
  const most = Math.min(n, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.SRGB8_ALPHA8, gl.SAMPLES)[0] || 0);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const all = [[gl.COLOR_ATTACHMENT0, gl.SRGB8_ALPHA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]].map(([at, fmt]) => {
    const r = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, fmt, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    return keep(ctx, () => gl.deleteRenderbuffer(r), w * h * Math.max(1, most) * 4);
  });
  const free = keep(ctx, () => gl.deleteFramebuffer(fb));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, w, h, free: () => [free, ...all].forEach((f) => f()) };
}

// A render target from ready textures. color or depth can be null.
export function target(ctx, color, depth) {
  const { gl } = ctx;
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color.t, 0);
  else {
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, ok, w: (color || depth).w, h: (color || depth).h, color, depth, free: keep(ctx, () => gl.deleteFramebuffer(fb)) };
}

export function bindTex(ctx, unit, tex, loc) {
  const { gl } = ctx;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(tex.target, tex.t);
  if (loc) gl.uniform1i(loc, unit);
}

// One triangle over the full target, for passes that work on pixels.
export const FULL_VS = 'out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.-1.,0.,1.); }';
