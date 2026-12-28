import { memo, useEffect, useRef } from 'react';

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/* Ribbons of split light over a white, glossy floor, like sun through a glass prism. */
const FRAGMENT = `
precision mediump float;
uniform vec2 size; uniform float time; uniform float energy; uniform float shift;
vec3 spectrum(float t) {
  vec3 peach = vec3(1.0, .60, .46), rose = vec3(.93, .47, .68), ice = vec3(.36, .69, 1.0), mint = vec3(.45, .92, .76);
  t = clamp(t, 0.0, 1.0) * 3.0;
  return t < 1.0 ? mix(peach, rose, t) : t < 2.0 ? mix(rose, ice, t - 1.0) : mix(ice, mint, t - 2.0);
}
// How much of each colour the ribbons take out of the white.
vec3 tint(vec2 q) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float wave = sin(q.x * (1.1 + n * .23) + time * (.16 + n * .03) + n * 1.7) * .16 + sin(q.x * 2.7 - time * .11 + n * 2.1) * .05;
    float d = q.y - (.34 + n * .05) - wave;
    float body = exp(-abs(d) * (d > 0.0 ? 4.2 : 15.0));
    float strands = .72 + .28 * sin(q.x * 34.0 + n * 9.0 + sin(q.x * 6.0 + time * .3) * 3.0);
    float fade = smoothstep(1.9, .2, abs(q.x + sin(time * .07 + n) * .4));
    sum += (vec3(1.0) - spectrum(q.x * .32 + .5 + shift + n * .05)) * body * strands * fade * .15;
  }
  return sum;
}
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float aspect = size.x / size.y;
  vec2 q = vec2((uv.x - .5) * max(aspect, 1.0) * 1.5, uv.y);
  float floorLine = .2;
  vec3 absorbed = vec3(0.0);
  if (q.y > floorLine) {
    absorbed = tint(vec2(q.x, (q.y - floorLine) * 1.05)) * energy;
  } else {
    float depth = (floorLine - q.y) / floorLine;
    vec2 r = vec2(q.x + sin(q.y * 90.0 + time * .5) * .012 * (1.0 + depth * 2.0), depth * .42);
    absorbed = tint(r) * energy * .4 * (1.0 - depth * .75);
  }
  absorbed += (vec3(1.0) - spectrum(uv.x)) * exp(-abs(q.y - floorLine) * 170.0) * .16 * energy * smoothstep(.75, .1, abs(uv.x - .5));
  vec3 color = vec3(.985, .989, 1.0) * exp(-absorbed * 1.7);
  color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.0;
  gl_FragColor = vec4(color, 1.0);
}`;

interface Props {
  /** How bright the light is, from 0 to 1. */
  energy: number;
  /** Moves the colours towards warm (negative) or cool (positive). */
  shift?: number;
  /** Stops drawing while something covers the background, so videos get the whole graphics chip. */
  paused?: boolean;
}

export const Ambient = memo(function Ambient({ energy, shift = 0, paused = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef({ energy, shift });
  target.current = { energy, shift };

  useEffect(() => {
    const element = canvas.current!;
    if (paused) return;
    const gl = element.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Background light is off:', gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const [size, time, glow, tone] = ['size', 'time', 'energy', 'shift'].map(uniform);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let { energy: currentEnergy, shift: currentShift } = target.current;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // The light moves slowly and is soft, so 30 frames at reduced size look the same and cost far less.
      if (now - last < 32) return;
      last = now;
      const scale = Math.min(1, 900 / Math.max(innerWidth, innerHeight));
      const width = Math.round(innerWidth * scale);
      const height = Math.round(innerHeight * scale);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
        gl.viewport(0, 0, width, height);
      }
      const ease = still ? 1 : 0.04;
      currentEnergy += (target.current.energy - currentEnergy) * ease;
      currentShift += (target.current.shift - currentShift) * ease;
      gl.uniform2f(size, width, height);
      gl.uniform1f(time, still ? 12 : now / 1000 + 12);
      gl.uniform1f(glow, currentEnergy);
      gl.uniform1f(tone, currentShift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [paused]);

  return <canvas ref={canvas} aria-hidden className="fixed inset-0 -z-10 h-full w-full" />;
});
