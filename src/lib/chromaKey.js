function parseHexColor(hex) {
  const value = String(hex || '#ff00ff').replace('#', '');
  const full = value.length === 3 ? value.split('').map((part) => part + part).join('') : value.padEnd(6, '0');
  return {
    r: parseInt(full.slice(0, 2), 16) / 255,
    g: parseInt(full.slice(2, 4), 16) / 255,
    b: parseInt(full.slice(4, 6), 16) / 255,
  };
}

export function createChromaKeyer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true });
  if (!gl) {
    return {
      draw(ctx, source, dx, dy, dw, dh) {
        ctx.drawImage(source, dx, dy, dw, dh);
      },
      destroy() {},
    };
  }

  const vertex = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vertex, `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = vec2(a_pos.x * 0.5 + 0.5, 1.0 - (a_pos.y * 0.5 + 0.5));
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `);
  gl.compileShader(vertex);

  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fragment, `
    precision mediump float;
    varying vec2 v_uv;
    uniform sampler2D u_tex;
    uniform vec3 u_key;
    uniform float u_threshold;
    uniform float u_enabled;
    void main() {
      vec4 color = texture2D(u_tex, v_uv);
      float dist = distance(color.rgb, u_key);
      float alpha = u_enabled > 0.5 ? smoothstep(u_threshold, u_threshold + 0.08, dist) : 1.0;
      gl_FragColor = vec4(color.rgb, color.a * alpha);
    }
  `);
  gl.compileShader(fragment);

  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const keyLoc = gl.getUniformLocation(program, 'u_key');
  const thresholdLoc = gl.getUniformLocation(program, 'u_threshold');
  const enabledLoc = gl.getUniformLocation(program, 'u_enabled');

  return {
    draw(ctx, source, dx, dy, dw, dh, key = {}) {
      const width = Math.max(1, Math.round(dw));
      const height = Math.max(1, Math.round(dh));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.useProgram(program);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      } catch {
        ctx.drawImage(source, dx, dy, dw, dh);
        return;
      }
      const rgb = parseHexColor(key.color || '#ff00ff');
      gl.uniform3f(keyLoc, rgb.r, rgb.g, rgb.b);
      gl.uniform1f(thresholdLoc, key.threshold ?? 0.18);
      gl.uniform1f(enabledLoc, key.enabled ? 1 : 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.drawImage(canvas, dx, dy, dw, dh);
    },
    destroy() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
