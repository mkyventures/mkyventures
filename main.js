/* =========================================================
   MKY Ventures — interactions, WebGL & scroll choreography
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const isMob = () => innerWidth < 861;
  const page = document.body.dataset.page || 'home';
  try { sessionStorage.setItem('mkyIntro', '1'); } catch (e) {}

  // Phones fire "resize" every time the address bar slides in or out while scrolling.
  // Only rebuild things when the width really changes, so scrolling never triggers heavy work.
  const onWidthResize = fn => {
    let w = innerWidth, t = 0;
    addEventListener('resize', () => {
      if (!finePointer && innerWidth === w) return;
      w = innerWidth; cancelAnimationFrame(t); t = requestAnimationFrame(fn);
    });
  };

  /* ---------- Page transitions: a short wipe between pages ---------- */
  const wipeTo = href => {
    document.documentElement.classList.add('leaving');
    try { sessionStorage.setItem('mkyWipe', '1'); } catch (e) {}
    setTimeout(() => { location.href = href; }, reduced ? 0 : 420);
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/(\.html|\/)$/.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // same page: in-page anchor
    e.preventDefault(); wipeTo(url.href);
  });
  addEventListener('pageshow', e => { if (e.persisted) document.documentElement.classList.remove('leaving'); });

  /* ---------- Fallback when CDN libraries are unavailable ---------- */
  if (!window.gsap || !window.ScrollTrigger) {
    $('#loader')?.remove();
    document.body.classList.remove('is-loading');
    $$('.reveal').forEach(el => { el.style.opacity = 1; el.style.transform = 'none'; });
    return;
  }

  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ---------- Smooth scroll (Lenis) ---------- */
  let lenis = null;
  if (window.Lenis && !reduced) {
    lenis = new window.Lenis({ lerp: 0.09, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    lenis.stop();
  }
  const scrollTo = (target, opts = {}) => {
    if (lenis) lenis.scrollTo(target, { duration: 1.4, ...opts });
    else {
      const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY;
      window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  /* ---------- Split text into 3D words ---------- */
  function splitWords(el, wrapFn) {
    const walk = node => {
      Array.from(node.childNodes).forEach(child => {
        if (child.nodeType === 3) {
          const parts = child.textContent.split(/(\s+)/);
          const frag = document.createDocumentFragment();
          parts.forEach(p => {
            if (!p) return;
            if (/^\s+$/.test(p)) frag.appendChild(document.createTextNode(' '));
            else frag.appendChild(wrapFn(p));
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) walk(child);
      });
    };
    walk(el);
  }
  $$('[data-split]').forEach(el => splitWords(el, word => {
    const w = document.createElement('span'); w.className = 'w';
    const i = document.createElement('span'); i.className = 'wi'; i.textContent = word;
    w.appendChild(i); return w;
  }));
  const aboutEl = $('#aboutStatement');
  if (aboutEl) splitWords(aboutEl, word => { const s = document.createElement('span'); s.className = 'aw'; s.textContent = word; return s; });

  gsap.set('[data-split] .wi', { yPercent: 115, rotationX: -85, opacity: 0 });

  function revealSplit(el, delay = 0) {
    return gsap.to($$('.wi', el), { yPercent: 0, rotationX: 0, opacity: 1, duration: 1.2, ease: 'expo.out', stagger: 0.045, delay });
  }

  /* =========================================================
     WebGL — procedural 3D flowers that travel through the page
     ========================================================= */
  const GL = { ok: false, intro: { s: 0 }, fade: { v: 1 }, back: 0, sig: { v: 0 }, isOverFlower: () => false, isClosed: () => false };
  (function initGL() {
    if (!window.THREE) return;
    const THREE = window.THREE;
    const canvas = $('#gl');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { return; }
    // fewer pixels on phones: the flower is small there and the GPU is shared with scrolling
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 860 ? 1.25 : 1.5));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);
    camera.position.z = 9;

    const noise = `
      vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
      vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
      vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
      vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
      float snoise(vec3 v){
        const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
        vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
        vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
        vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
        i=mod289(i);
        vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
        float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
        vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
        vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
        vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
        vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
        vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
        vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
        vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
        p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
        vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
        return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
      }`;

    /* ---- Shared uniforms (the small morphing pistil keeps the old orb shader) ---- */
    const uniforms = {
      uTime: { value: 0 }, uDistort: { value: 0.32 }, uFreq: { value: 0.75 },
      uOpacity: { value: 1 }, uMouse: { value: new THREE.Vector2() },
      uSteel: { value: new THREE.Color('#B8B8B8') }, uCrimson: { value: new THREE.Color('#D41514') }, uDark: { value: new THREE.Color('#050506') }
    };

    const blobMat = new THREE.ShaderMaterial({
      uniforms, transparent: true,
      vertexShader: `
        uniform float uTime, uDistort, uFreq; uniform vec2 uMouse;
        varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
        ${noise}
        float f(vec3 p){
          float n = snoise(p*uFreq + vec3(uTime*0.22, uTime*0.15, 0.0));
          n += snoise(p*uFreq*2.4 - vec3(0.0, uTime*0.2, uTime*0.12))*0.35;
          return n*uDistort;
        }
        vec3 disp(vec3 p){ return p + normalize(p)*f(p); }
        void main(){
          vec3 n = normalize(position);
          vec3 t = abs(n.y) > 0.99 ? normalize(cross(n, vec3(1.0,0.0,0.0))) : normalize(cross(n, vec3(0.0,1.0,0.0)));
          vec3 b = cross(n, t);
          float e = 0.012;
          vec3 c = disp(position);
          vec3 nn = normalize(cross(disp(position + t*e) - c, disp(position + b*e) - c));
          vD = f(position); vPos = position;
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          vN = normalize(normalMatrix * nn); vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uSteel, uCrimson, uDark; uniform float uOpacity, uTime;
        varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
        void main(){
          float ndv = max(dot(vN, vView), 0.0);
          float fres = pow(1.0 - ndv, 2.4);
          vec3 L1 = normalize(vec3(-0.6, 0.8, 0.7));
          float d1 = max(dot(vN, L1), 0.0);
          float spec = pow(max(dot(vN, normalize(L1 + vView)), 0.0), 60.0);
          vec3 col = mix(uDark, uSteel, 0.02 + d1*0.2) + uCrimson * (fres * 1.1 + 0.25) + vec3(1.0) * spec * 0.9;
          gl_FragColor = vec4(col, uOpacity);
        }`
    });

    /* =========================================================
       Procedural 3D flower: every petal is a bent, cupped strip
       whose opening ("bloom") is driven by scroll and the mouse.
       The same maths runs in GLSL (drawing) and JS (data labels).
       ========================================================= */
    const PETAL_GLSL = `
      uniform float uBloom, uTime, uFlutter;
      vec3 petal(vec2 uv, vec4 a, vec4 b){
        float L = floor(b.w), sd = fract(b.w);
        float v = uv.y, xn = uv.x * 2.0 - 1.0;
        float e = (v - 0.46) / 0.54; float shape = sqrt(max(0.0, 1.0 - e * e)) * (1.0 - 0.12 * v) * smoothstep(0.0, 0.35, v + 0.08) + 0.03;
        float hw = a.z * 0.5 * shape;
        float tilt = mix(b.x, b.y, uBloom) + sin(uTime * 1.1 + sd * 6.2831) * 0.03 * (0.4 + uBloom)
                   + uFlutter * sin(uTime * 6.0 + sd * 9.0 + v * 4.0) * 0.16 * v;
        float k = b.z * (0.25 + uBloom * 0.95);
        float s = v * a.y;
        float ang = tilt + k * s;
        vec3 sp = abs(k) < 0.001 ? vec3(0.0, s * cos(tilt), s * sin(tilt))
                                 : vec3(0.0, (sin(ang) - sin(tilt)) / k, (cos(tilt) - cos(ang)) / k);
        vec3 nOut = vec3(0.0, -sin(ang), cos(ang));
        float cup = a.w * (1.0 - 0.35 * uBloom);
        vec3 p = sp + vec3(xn * hw, -L * 0.03, 0.05 + L * 0.045) - nOut * cup * xn * xn * hw
               + nOut * sin(xn * 7.0 + v * 5.0 + sd * 20.0) * 0.02 * v * a.z;
        float c = cos(a.x), si = sin(a.x);
        return vec3(p.x * c + p.z * si, p.y, -p.x * si + p.z * c);
      }`;

    function petalJS(u, v, a, b, bloom, t, flutter) {
      const L = Math.floor(b[3]), sd = b[3] - L;
      const xn = u * 2 - 1;
      const e = (v - 0.46) / 0.54, sm = Math.min(1, Math.max(0, (v + 0.08) / 0.35)); const shape = Math.sqrt(Math.max(0, 1 - e * e)) * (1 - 0.12 * v) * (sm * sm * (3 - 2 * sm)) + 0.03;
      const hw = a[2] * 0.5 * shape;
      const tilt = lerp(b[0], b[1], bloom) + Math.sin(t * 1.1 + sd * 6.2831) * 0.03 * (0.4 + bloom)
                 + flutter * Math.sin(t * 6 + sd * 9 + v * 4) * 0.16 * v;
      const k = b[2] * (0.25 + bloom * 0.95), s = v * a[1], ang = tilt + k * s;
      const sy = Math.abs(k) < 0.001 ? s * Math.cos(tilt) : (Math.sin(ang) - Math.sin(tilt)) / k;
      const sz = Math.abs(k) < 0.001 ? s * Math.sin(tilt) : (Math.cos(tilt) - Math.cos(ang)) / k;
      const ny = -Math.sin(ang), nz = Math.cos(ang);
      const cup = a[3] * (1 - 0.35 * bloom), cd = cup * xn * xn * hw;
      const px = xn * hw, py = sy - L * 0.03 - ny * cd, pz = sz + 0.05 + L * 0.045 - nz * cd;
      const c = Math.cos(a[0]), si = Math.sin(a[0]);
      return new THREE.Vector3(px * c + pz * si, py, -px * si + pz * c);
    }

    function makeFlower(o) {
      const root = new THREE.Group();
      const head = new THREE.Group();
      root.add(head);
      const A = [], B = [];
      o.layers.forEach((L, li) => {
        for (let i = 0; i < L.n; i++) {
          const ang = (i / L.n) * Math.PI * 2 + li * 0.61 + (Math.random() - 0.5) * 0.12;
          const j = 0.92 + Math.random() * 0.16;
          A.push([ang, L.len * j, L.wid * (0.94 + Math.random() * 0.12), L.cup]);
          B.push([L.t0, L.t1 + (Math.random() - 0.5) * 0.08, L.curl, li + Math.random() * 0.999]);
        }
      });
      const base = new THREE.PlaneGeometry(1, 1, 10, o.seg || 26);
      base.translate(0.5, 0.5, 0);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      geo.setAttribute('position', base.getAttribute('position'));
      geo.setAttribute('uv', base.getAttribute('uv'));
      geo.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A.flat()), 4));
      geo.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B.flat()), 4));
      geo.instanceCount = A.length;
      const fu = {
        uBloom: { value: o.bloom }, uTime: uniforms.uTime, uFlutter: { value: 0 }, uOpacity: { value: 1 },
        uBase: { value: new THREE.Color(o.base) }, uTip: { value: new THREE.Color(o.tip) }, uIrid: { value: o.irid }, uRed: { value: new THREE.Color('#D41514') }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: fu, side: THREE.DoubleSide, transparent: true,
        vertexShader: `
          attribute vec4 aA; attribute vec4 aB;
          varying vec2 vUv; varying vec3 vN; varying vec3 vView; varying float vSeed;
          ${PETAL_GLSL}
          void main(){
            vec3 p = petal(uv, aA, aB);
            vec3 du = petal(uv + vec2(0.01, 0.0), aA, aB) - p;
            vec3 dv = petal(uv + vec2(0.0, 0.01), aA, aB) - p;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vN = normalize(normalMatrix * cross(du, dv));
            vView = normalize(-mv.xyz); vUv = uv; vSeed = fract(aB.w);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uBase, uTip, uRed; uniform float uIrid, uOpacity;
          varying vec2 vUv; varying vec3 vN; varying vec3 vView; varying float vSeed;
          void main(){
            vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
            vec3 V = normalize(vView);
            // glossy black chrome lit by a crimson light from inside the bloom
            float ndv = abs(dot(N, V));
            vec3 L1 = normalize(vec3(-0.5, 0.9, 0.8)), L2 = normalize(vec3(0.8, -0.2, 0.5));
            float d = max(dot(N, L1), 0.0) * 0.6 + max(dot(N, L2), 0.0) * 0.18 + 0.1;
            float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 70.0);
            float specR = pow(max(dot(N, normalize(L2 + V)), 0.0), 26.0);
            float fres = pow(1.0 - ndv, 3.0);
            vec3 col = mix(uBase, uTip, smoothstep(0.0, 0.9, vUv.y + (vSeed - 0.5) * 0.12)) * d;
            float vein = sin(vUv.x * 70.0 + vSeed * 30.0) * 0.5 + 0.5;
            col *= 1.0 - 0.1 * vein * (1.0 - vUv.y * 0.7);
            // studio-style reflection bands on the lacquered surface
            float band = smoothstep(0.62, 1.0, sin((N.y * 3.0 + N.x * 1.6) * 3.2 + vSeed * 2.0) * 0.5 + 0.5);
            col += vec3(0.9) * band * 0.16 * (0.35 + fres);
            col += vec3(1.0) * spec * 0.95;
            // red: glowing core, crimson rim light and a warm second highlight
            float inner = pow(1.0 - vUv.y, 2.4);
            float through = pow(max(dot(-N, normalize(vec3(0.0, -0.7, 0.3))), 0.0), 1.5);
            col += uRed * (inner * 1.05 + fres * 0.85 * smoothstep(0.08, 1.0, vUv.y) + specR * 0.7 + through * inner * 0.4);
            // soft white glow: pale rim on the outer edges and a faint sheen at the petal tips
            col += vec3(1.0, 0.96, 0.95) * (pow(fres, 1.6) * 0.32 * smoothstep(0.35, 1.0, vUv.y) + pow(vUv.y, 4.0) * 0.1 + spec * 0.25);
            // crisp white light streaks running along the petal (lacquer reflections), only on some petals
            float side = fract(vSeed * 7.31);
            float pos = mix(0.2, 0.8, step(0.5, side)) + (fract(vSeed * 13.7) - 0.5) * 0.12;
            float line = 1.0 - smoothstep(0.022, 0.05, abs(vUv.x - pos - (vUv.y - 0.5) * 0.08));
            float span = smoothstep(0.22, 0.36, vUv.y) * (1.0 - smoothstep(0.7, 0.88, vUv.y));
            float lit = 0.7 + 0.5 * pow(max(dot(N, normalize(L1 + V)), 0.0), 3.0);
            col += vec3(1.0) * line * span * lit * step(0.48, fract(vSeed * 3.97)) * 1.4;
            gl_FragColor = vec4(col, uOpacity);
          }`
      });
      const petals = new THREE.Mesh(geo, mat);
      petals.frustumCulled = false;
      head.add(petals);

      // pistil: a tiny morphing chrome bead + stamens with glowing tips
      const bead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 12), blobMat);
      bead.position.y = 0.16; head.add(bead);
      const SN = o.stamens || 22, sPos = [], tips = [];
      for (let i = 0; i < SN; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.16 + Math.random() * 0.2, h = 0.38 + Math.random() * 0.3;
        sPos.push(0, 0.1, 0, Math.cos(a) * r, h, Math.sin(a) * r);
        tips.push(Math.cos(a) * r, h, Math.sin(a) * r);
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
      const stamens = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x1a1b1e, transparent: true, opacity: 0.8 }));
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tips, 3));
      const tipPts = new THREE.Points(tg, new THREE.PointsMaterial({ color: 0xD41514, size: 0.055, transparent: true }));
      head.add(stamens, tipPts);

      // stem with a soft S-curve and a single leaf
      const curve = new THREE.CatmullRomCurve3(o.stem.map(p => new THREE.Vector3(...p)));
      const stemMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: fu.uOpacity }, transparent: true,
        vertexShader: `varying vec3 vN; varying vec3 vView; varying float vS; void main(){ vS = uv.x; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vView = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform float uOpacity; varying vec3 vN; varying vec3 vView; varying float vS; void main(){ float f = pow(1.0-abs(dot(normalize(vN), normalize(vView))), 2.0); float d = max(dot(normalize(vN), normalize(vec3(-0.5,0.8,0.6))),0.0); vec3 c = vec3(0.03) + vec3(0.22)*d + vec3(0.83,0.08,0.08)*f*0.9; gl_FragColor = vec4(c, uOpacity * (1.0 - smoothstep(0.3, 0.95, vS))); }`
      });
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, o.stemR || 0.035, 10), stemMat);
      root.add(stem);

      const leafA = [o.leaf.ang, o.leaf.len, o.leaf.wid, 0.35], leafB = [o.leaf.tilt, o.leaf.tilt, 0.5, 0.37];
      const lgeo = new THREE.InstancedBufferGeometry();
      lgeo.index = base.index;
      lgeo.setAttribute('position', base.getAttribute('position'));
      lgeo.setAttribute('uv', base.getAttribute('uv'));
      lgeo.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(leafA), 4));
      lgeo.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(leafB), 4));
      lgeo.instanceCount = 1;
      const lmat = mat.clone();
      lmat.uniforms = { ...fu, uBloom: { value: 1 }, uFlutter: fu.uFlutter, uBase: { value: new THREE.Color('#0c0d0f') }, uTip: { value: new THREE.Color('#5d5f63') }, uIrid: { value: 0.12 }, uRed: { value: new THREE.Color('#5a0908') } };
      const leaf = new THREE.Mesh(lgeo, lmat);
      leaf.frustumCulled = false;
      leaf.position.copy(curve.getPoint(o.leaf.at));
      root.add(leaf);

      head.position.y = 0; root.position.y = o.lift || -0.45;
      return {
        root, head, u: fu, A, B, bloom: o.bloom,
        point(i, u, v, t) { return petalJS(u, v, A[i % A.length], B[i % B.length], fu.uBloom.value, t, fu.uFlutter.value).applyMatrix4(head.matrixWorld); },
        setOpacity(x) { fu.uOpacity.value = x; stamens.material.opacity = 0.8 * x; tipPts.material.opacity = x; this.root.visible = x > 0.01; }
      };
    }

    // Hero flower: long, elegant petals (lily / tulip family), black base to pearl tip
    const flower = makeFlower({
      bloom: 0.75, base: '#020203', tip: '#3a3b40', irid: 0.14, lift: -0.55,
      layers: [
        { n: 5, len: 1.05, wid: 0.95, cup: 0.9, t0: 0.08, t1: 0.55, curl: 0.35 },
        { n: 6, len: 1.38, wid: 1.12, cup: 0.75, t0: 0.16, t1: 0.95, curl: 0.55 },
        { n: 6, len: 1.62, wid: 1.2, cup: 0.6, t0: 0.26, t1: 1.32, curl: 0.75 }
      ],
      stem: [[0, 0.05, 0], [0.05, -0.9, 0.05], [-0.15, -2.0, 0.1], [0.1, -3.2, 0], [0.35, -4.6, -0.1]],
      leaf: { at: 0.45, ang: 2.2, len: 1.5, wid: 0.5, tilt: 0.95 }
    });
    // Second flower (phone section): dense peony-like bloom with stronger pearl sheen
    const flower2 = makeFlower({
      bloom: 0.8, base: '#030304', tip: '#45464b', irid: 0.14, lift: 0.3, stamens: 30,
      layers: [
        { n: 6, len: 0.62, wid: 0.85, cup: 0.7, t0: 0.05, t1: 0.25, curl: 0.2 },
        { n: 8, len: 0.82, wid: 0.95, cup: 0.7, t0: 0.12, t1: 0.55, curl: 0.35 },
        { n: 10, len: 1.0, wid: 1.02, cup: 0.65, t0: 0.2, t1: 0.85, curl: 0.5 },
        { n: 11, len: 1.18, wid: 1.08, cup: 0.6, t0: 0.3, t1: 1.12, curl: 0.62 },
        { n: 12, len: 1.32, wid: 1.12, cup: 0.55, t0: 0.42, t1: 1.38, curl: 0.75 }
      ],
      stem: [[0, 0.05, 0], [0.1, -0.8, 0], [0.35, -1.9, 0.1], [0.3, -3.0, 0]],
      leaf: { at: 0.5, ang: -0.9, len: 1.2, wid: 0.46, tilt: 1.05 }
    });

    const group = new THREE.Group();       // position/scale driven by scroll
    const spin = new THREE.Group();        // mouse / idle rotation
    group.add(spin); scene.add(group);
    spin.add(flower.root);
    const group2 = new THREE.Group(), spin2 = new THREE.Group();
    group2.add(spin2); spin2.add(flower2.root); scene.add(group2);
    flower2.setOpacity(0);

    // Ambient particles (pollen)
    const P = innerWidth < 860 ? 380 : 1100;
    const pos = new Float32Array(P * 3);
    for (let i = 0; i < P; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 3;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xC8D5EE, size: 0.028, transparent: true, opacity: 0.35, depthWrite: false }));
    scene.add(particles);
    const rpos = new Float32Array(90 * 3);
    for (let i = 0; i < 90; i++) { rpos[i * 3] = (Math.random() - 0.5) * 22; rpos[i * 3 + 1] = (Math.random() - 0.5) * 14; rpos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 2; }
    const rGeo = new THREE.BufferGeometry(); rGeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
    const whiteParticles = new THREE.Points(rGeo, new THREE.PointsMaterial({ color: 0xD41514, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false }));
    scene.add(whiteParticles);

    /* ---- Screen <-> world helpers ---- */
    const halfH = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    const halfW = () => halfH() * camera.aspect;
    // place a flower over a DOM box (used for the phone section)
    function slotState(el, base, dy = 0, dx = 0) {
      if (!el) return base;
      const r = el.getBoundingClientRect();
      if (!r.width) return base;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const s = (r.width / innerWidth) * 2 * halfW() / 3.1;
      return { x: cx / innerWidth * 2 - 1 + dx, y: -(cy / innerHeight * 2 - 1) + dy, s, d: base.d, o: base.o };
    }
    const slotL = $('.sig-slot.left'), slotR = $('.sig-slot.right');

    /* ---- Scroll keyframes per section ---- */
    const sigD = { x: -0.62, y: 0.02, s: 0.6, d: 0.3, o: 1 };
    const STATES = {
      desktop: {
        hero:     { x: 0.44, y: 0.0, s: 1.12, d: 0.3, o: 1.00 },
        get signal() { return slotState(slotL, sigD, 0.2); },
        explore:  { x: 0.92, y: 0.5, s: 0.42, d: 0.3, o: 0.55 },
        pagehero: { x: 0.74, y: -0.1, s: 0.82, d: 0.3, o: 1.00 },
        about:    { x: -0.62, y: 0.25, s: 0.62, d: 0.3, o: 0.9 },
        services: { x: 0.70, y: 0.62, s: 0.42, d: 0.26, o: 0.6 },
        cta:      { x: 0.7, y: 0.05, s: 0.7, d: 0.3, o: 0.8 },
        strategy: { x: 0.94, y: 0.8, s: 0.34, d: 0.3, o: 0.0 },
        founder:  { x: 0.86, y: -0.6, s: 0.48, d: 0.3, o: 0.7 },
        reviews:  { x: -0.62, y: -0.5, s: 0.62, d: 0.3, o: 0.8 },
        faq:      { x: 0.08, y: -0.1, s: 1.9, d: 0.3, o: 1.00 },
        contact:  { x: 0.92, y: 0.02, s: 0.58, d: 0.3, o: 0.6 }
      },
      mobile: {
        hero:     { x: 0.00, y: 0.6, s: 0.5, d: 0.3, o: 1.00 },
        get signal() { return slotState(slotL, { x: -0.6, y: 0.6, s: 0.3, d: 0.3, o: 1 }); },
        explore:  { x: 0.95, y: -0.80, s: 0.32, d: 0.3, o: 0.5 },
        pagehero: { x: 0.45, y: -0.62, s: 0.4, d: 0.3, o: 0.85 },
        about:    { x: 0.95, y: -0.80, s: 0.32, d: 0.3, o: 0.5 },
        services: { x: -0.95, y: -0.80, s: 0.30, d: 0.26, o: 0.45 },
        cta:      { x: 0.9, y: -0.7, s: 0.32, d: 0.3, o: 0.5 },
        strategy: { x: 0.00, y: 0.10, s: 0.45, d: 0.3, o: 0.0 },
        founder:  { x: -0.95, y: -0.8, s: 0.3, d: 0.3, o: 0.45 },
        reviews:  { x: 0.95, y: 0.75, s: 0.3, d: 0.3, o: 0.45 },
        faq:      { x: 0.00, y: 0.00, s: 1.40, d: 0.3, o: 1.00 },
        contact:  { x: 0.95, y: -0.80, s: 0.32, d: 0.3, o: 0.5 }
      }
    };
    const sectionEls = $$('[data-section]');
    let ranges = [];
    function computeRanges() {
      const vh = innerHeight;
      ranges = sectionEls.map(el => {
        const r = el.getBoundingClientRect();
        const top = r.top + scrollY, bottom = top + r.height;
        const hs = top - vh * 0.25;
        const he = Math.max(hs, bottom - vh * 0.75);
        return { key: el.dataset.section, hs, he };
      });
    }
    ScrollTrigger.addEventListener('refresh', computeRanges);
    computeRanges();

    function targetState() {
      const table = innerWidth < 860 ? STATES.mobile : STATES.desktop;
      const y = scrollY;
      if (!ranges.length) return table.hero;
      if (y <= ranges[0].he) return table[ranges[0].key];
      for (let i = 0; i < ranges.length; i++) {
        const r = ranges[i];
        if (y >= r.hs && y <= r.he) return table[r.key];
        const n = ranges[i + 1];
        if (n && y > r.he && y < n.hs) {
          const t = smooth((y - r.he) / (n.hs - r.he));
          const a = table[r.key], b = table[n.key];
          return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t), d: lerp(a.d, b.d, t), o: lerp(a.o, b.o, t) };
        }
      }
      return table[ranges[ranges.length - 1].key];
    }

    const cur = { x: 0.36, y: 0, s: 0.95, d: 0.3, o: 1 };
    const mouse = { x: 0, y: 0, sx: 0, sy: 0, px: -1e4, py: -1e4, vel: 0 };
    addEventListener('pointermove', e => {
      const nx = e.clientX / innerWidth * 2 - 1, ny = -(e.clientY / innerHeight) * 2 + 1;
      mouse.vel = Math.min(1, mouse.vel + Math.hypot(nx - mouse.x, ny - mouse.y) * 2.5);
      mouse.x = nx; mouse.y = ny; mouse.px = e.clientX; mouse.py = e.clientY;
    }, { passive: true });

    // Mouse toggle: click near the flower to close it into a bud / open it again
    const bloomCtl = { closed: false, v: 0.75 };
    const flowerScreen = { x: -1e4, y: -1e4, r: 0 };
    addEventListener('click', e => {
      if (e.target.closest('a, button, input, textarea, label, summary, .card3d, .sig-phone')) return;
      if (Math.hypot(e.clientX - flowerScreen.x, e.clientY - flowerScreen.y) < flowerScreen.r) {
        bloomCtl.closed = !bloomCtl.closed;
        mouse.vel = 1;
      }
    });
    GL.isOverFlower = () => Math.hypot(mouse.px - flowerScreen.x, mouse.py - flowerScreen.y) < flowerScreen.r;
    GL.isClosed = () => bloomCtl.closed;

    function resize() {
      GL.heroHead = null;
      const w = innerWidth, h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    onWidthResize(resize); resize();

    /* ---- Data labels pinned to real petal points ---- */
    const ANNOS = [
      { p: [15, 0.5, 0.97], off: [-150, -70], d: 170, count: 120, suffix: '+', label: 'websites launched' },
      { p: [12, 0.5, 0.95], off: [130, -80], d: 170, count: 3.4, dec: 1, suffix: '×', label: 'avg. organic traffic' },
      { p: [13, 0.6, 0.9], off: [140, 50], d: 170, count: 42, prefix: '+', suffix: '%', label: 'avg. conversion lift' },
      { p: [9, 0.5, 0.7], off: [110, 110], d: 170, count: 18, suffix: 'M', label: 'social impressions' },
      { p: [16, 0.5, 0.85], off: [-170, 70], d: 170, count: 260, prefix: '+', suffix: '%', label: 'AI search citations' },
      { p: [11, 0.4, 0.6], off: [-160, -10], d: 170, count: 98, suffix: '/100', label: 'avg. PageSpeed' }
    ];
    const TINY = Array.from({ length: 12 }, (_, i) => ({ p: [(i * 5 + 3) % 17, 0.3 + Math.random() * 0.4, 0.45 + Math.random() * 0.5], base: 10 + Math.random() * 190, boxed: i % 3 === 0 }));
    // the hero labels only exist on the home page; elsewhere they go into a detached box
    const hasHero = !!$('#annos');
    const annosEl = $('#annos') || document.createElement('div');
    const svg = $('#annoLines') || document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const NS = 'http://www.w3.org/2000/svg';
    const make = (parent, tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };
    if (!hasHero) ANNOS.length = TINY.length = 0;
    ANNOS.forEach(a => {
      a.line = make(svg, 'line'); a.dot = make(svg, 'circle', { r: 3 });
      a.el = document.createElement('div'); a.el.className = 'anno';
      a.el.innerHTML = `<div class="anno-box"><b data-count="${a.count}" data-dec="${a.dec || 0}" data-prefix="${a.prefix || ''}" data-suffix="${a.suffix || ''}">0</b><small>${a.label}</small></div>`;
      annosEl.appendChild(a.el);
    });
    function tinyLabels(list, parentEl, svgEl) {
      list.forEach(t => {
        t.dot = make(svgEl, 'circle', { r: 2 });
        t.el = document.createElement('div'); t.el.className = 'anno';
        t.el.innerHTML = `<span class="anno-tiny ${t.boxed ? 'boxed' : ''}">${t.base.toFixed(2)}</span>`;
        t.txt = t.el.firstChild;
        parentEl.appendChild(t.el);
      });
    }
    tinyLabels(TINY, annosEl, svg);

    // phone-section labels for both flowers (zensciences-style data callouts)
    const sigEl = document.createElement('div');
    sigEl.className = 'annos sig-annos'; sigEl.setAttribute('aria-hidden', 'true');
    sigEl.innerHTML = '<svg class="anno-lines"></svg>';
    document.body.appendChild(sigEl);
    const sigSvg = sigEl.firstChild;
    const SIG = [];
    const addSig = (fl, petals, n, flowerIdx) => {
      for (let i = 0; i < n; i++) SIG.push({ d: 45 + Math.random() * 70, f: flowerIdx, p: [petals[i % petals.length], 0.35 + Math.random() * 0.3, 0.55 + Math.random() * 0.4], base: 10 + Math.random() * 200, boxed: i % 3 === 1, off: [(Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 70), -20 - Math.random() * 60] });
    };
    addSig(flower, [12, 14, 16, 9, 11, 13, 15, 6], 8, 0);
    addSig(flower2, [40, 43, 46, 30, 33, 36, 25, 28, 21], 9, 1);
    SIG.forEach(s => { s.line = make(sigSvg, 'line'); });
    tinyLabels(SIG, sigEl, sigSvg);
    SIG.forEach(s => { s.ring = make(sigSvg, 'circle', { r: 9, class: 'ring' }); });

    setInterval(() => {
      [...TINY, ...SIG].forEach(t => { if (Math.random() < 0.5) { t.base = Math.max(0.1, t.base + (Math.random() - 0.5) * 6); t.txt.textContent = t.base.toFixed(2); } });
    }, 900);

    const tmp = new THREE.Vector3();
    function toScreen(v) {
      tmp.copy(v).project(camera);
      return [(tmp.x * 0.5 + 0.5) * innerWidth, (-tmp.y * 0.5 + 0.5) * innerHeight];
    }

    const clock = new THREE.Clock();
    let visible = true, shown = true;
    let warm = 0; // render a few frames up front so shaders compile, then rest while the loader covers the page
    document.addEventListener('visibilitychange', () => { visible = !document.hidden; });

    function frame() {
      requestAnimationFrame(frame);
      if (!visible) return;
      if (document.body.classList.contains('is-loading') && warm > 3) return;
      warm++;
      if (warm === 1) renderer.compile(scene, camera);
      const t = clock.getElapsedTime();
      const k = reduced ? 1 : 0.05;
      const tgt = targetState();
      for (const key in cur) cur[key] = lerp(cur[key], tgt[key], k);
      mouse.sx = lerp(mouse.sx, mouse.x, 0.04); mouse.sy = lerp(mouse.sy, mouse.y, 0.04);
      mouse.vel *= 0.94;

      const hH = halfH(), hW = hH * camera.aspect;
      const intro = GL.intro.s;
      group.position.set(cur.x * hW, cur.y * hH + Math.sin(t * 0.5) * 0.05, 0);
      group.scale.setScalar(cur.s * intro);
      uniforms.uDistort.value = cur.d;
      uniforms.uTime.value = reduced ? 0 : t;
      const F = Math.max(GL.fade.v, GL.back);
      uniforms.uOpacity.value = cur.o * F;
      flower.setOpacity(cur.o * F);

      // flower screen footprint, for the hover/click toggle
      const [fx, fy] = toScreen(tmp.set(group.position.x, group.position.y + 0.3 * cur.s, 0));
      flowerScreen.x = fx; flowerScreen.y = fy;
      flowerScreen.r = (1.7 * cur.s / hW) * innerWidth * 0.5;
      // remember where the hero bloom sits, so the page line can flow into it
      if (!GL.heroHead && scrollY < 4 && intro > 0.98 && !GL.isClosed()) {
        GL.heroHead = { x: fx, y: fy, r: flowerScreen.r };
        dispatchEvent(new Event('heroflower'));
      }
      const near = clamp(1 - Math.hypot(mouse.px - fx, mouse.py - fy) / (flowerScreen.r * 1.6), 0, 1);

      // bloom: opens toward the cursor, click toggles bud / bloom
      const bt = bloomCtl.closed ? 0.06 : 0.62 + near * 0.38;
      bloomCtl.v = lerp(bloomCtl.v, bt, reduced ? 1 : 0.035);
      flower.u.uBloom.value = bloomCtl.v * clamp(intro, 0, 1.2);
      flower.u.uFlutter.value = reduced ? 0 : mouse.vel * 0.8;

      // turn the head toward the cursor
      spin.rotation.y = mouse.sx * 0.55 + Math.sin(t * 0.18) * 0.2;
      spin.rotation.x = 0.42 - mouse.sy * 0.3;
      spin.rotation.z = -mouse.sx * 0.12;
      flower.head.rotation.y = t * 0.06;

      // second flower rides along the right slot of the phone section
      const s2 = GL.sig.v;
      if (s2 > 0.01) {
        const desk = innerWidth >= 860;
        // desktop: the right flower floats up into the top-right corner
        const st = slotState(slotR, { x: 0.62, y: 0, s: 0.5, d: 0.3, o: 1 }, desk ? 0.4 : 0, desk ? 0.14 : 0);
        group2.position.set(st.x * hW, st.y * hH + Math.sin(t * 0.6 + 1) * 0.04, 0);
        group2.scale.setScalar(st.s);
        spin2.rotation.set(0.5 - mouse.sy * 0.2, -0.3 + mouse.sx * 0.4, 0.1);
        flower2.head.rotation.y = -t * 0.05;
        flower2.u.uBloom.value = 0.55 + 0.4 * s2;
        flower2.u.uFlutter.value = flower.u.uFlutter.value;
      }
      flower2.setOpacity(s2);

      particles.rotation.y = t * 0.012 + mouse.sx * 0.08;
      particles.rotation.x = mouse.sy * 0.05;
      particles.position.y = scrollY * 0.0012;
      whiteParticles.rotation.y = -t * 0.02 + mouse.sx * 0.12;
      whiteParticles.position.y = scrollY * 0.002;

      // when the flower has faded out (strategy section), stop drawing after one clearing frame
      const show = cur.o * F > 0.004 || s2 > 0.004;
      if (show || shown) renderer.render(scene, camera);
      shown = show;

      // hero labels
      const heroFade = hasHero ? clamp(1 - scrollY / (innerHeight * 0.45), 0, 1) * clamp((intro - 0.6) / 0.4, 0, 1) : 0;
      if (hasHero && annosEl._o !== heroFade) { annosEl._o = heroFade; annosEl.style.opacity = heroFade; }
      if (heroFade > 0.01 && innerWidth > 1100) {
        ANNOS.forEach(an => {
          const [x, y] = toScreen(flower.point(an.p[0], an.p[1], an.p[2], t));
          const dx = x - fx, dy = y - fy, dl = Math.hypot(dx, dy) || 1;
          const bx = Math.max(innerWidth * 0.56, x + dx / dl * an.d + an.off[0] * 0.25), by = y + dy / dl * an.d * 0.8 + an.off[1] * 0.25;
          an.line.setAttribute('x1', x); an.line.setAttribute('y1', y);
          an.line.setAttribute('x2', bx); an.line.setAttribute('y2', by);
          an.dot.setAttribute('cx', x); an.dot.setAttribute('cy', y);
          an.el.style.transform = `translate(${bx}px, ${by}px)`;
        });
        TINY.forEach(tn => {
          const [x, y] = toScreen(flower.point(tn.p[0], tn.p[1], tn.p[2], t));
          tn.dot.setAttribute('cx', x); tn.dot.setAttribute('cy', y);
          tn.el.style.transform = `translate(${x}px, ${y}px)`;
        });
      }

      // phone-section labels
      const sigFade = Math.min(s2, GL.fade.v);
      if (sigEl._o !== sigFade) { sigEl._o = sigFade; sigEl.style.opacity = sigFade; }
      if (sigFade > 0.01) {
        const c1 = toScreen(tmp.set(group.position.x, group.position.y + 0.3 * cur.s, 0));
        const c2 = toScreen(tmp.set(group2.position.x, group2.position.y + 0.3 * group2.scale.x, 0));
        SIG.forEach(sg => {
          const fl = sg.f ? flower2 : flower;
          const [x, y] = toScreen(fl.point(sg.p[0], sg.p[1], sg.p[2], t));
          const [cx, cy] = sg.f ? c2 : c1;
          const dx = x - cx, dy = y - cy, dl = Math.hypot(dx, dy) || 1;
          const bx = x + dx / dl * sg.d, by = y + dy / dl * sg.d;
          sg.dot.setAttribute('cx', x); sg.dot.setAttribute('cy', y);
          sg.ring.setAttribute('cx', x); sg.ring.setAttribute('cy', y);
          sg.line.setAttribute('x1', x); sg.line.setAttribute('y1', y);
          sg.line.setAttribute('x2', bx); sg.line.setAttribute('y2', by);
          sg.el.style.transform = `translate(${bx}px, ${by}px)`;
        });
      }
    }
    frame();
    GL.ok = true;
  })();

  /* =========================================================
     Counters
     ========================================================= */
  function runCount(el, delay = 0) {
    if (el.dataset.done) return; el.dataset.done = 1;
    const end = parseFloat(el.dataset.count), dec = parseInt(el.dataset.dec || 0, 10);
    const pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    const o = { v: 0 };
    gsap.to(o, { v: end, duration: 2.2, delay, ease: 'power3.out', onUpdate: () => { el.textContent = pre + o.v.toFixed(dec) + suf; } });
  }

  /* =========================================================
     Loader (slow logo reveal, soft fade-out, panel wipe)
     ========================================================= */
  function runLoader(done) {
    const loader = $('#loader');
    const bar = $('#loaderBar'), cycle = $('#loaderCycle');
    const words = ['Build', 'Rank', 'Convert', 'Grow', 'Repeat'];
    let wi = 0;
    const cyc = setInterval(() => {
      wi = (wi + 1) % words.length;
      gsap.fromTo(cycle, { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: 'expo.out', onStart: () => { cycle.textContent = words[wi]; } });
    }, 900);

    const p = { v: 0 };
    const tl = gsap.timeline();
    // the logo letters rise in with CSS as soon as the page paints (no waiting for scripts);
    // here we only run the bar and one soft, single-piece fade into the site
    tl.to(p, { v: 100, duration: reduced ? 0.4 : 2.6, ease: 'power2.inOut', onUpdate: () => { bar.style.transform = `scaleX(${p.v / 100})`; } }, 0)
      .add(() => clearInterval(cyc))
      .to('.loader-word', { opacity: 0, y: -24, force3D: true, duration: 0.9, ease: 'power2.inOut' }, '+=0.15')
      .to(['.loader-top', '.loader-bottom', '.loader-bar'], { opacity: 0, duration: 0.7, ease: 'power2.inOut' }, '<')
      .add(() => done(), '-=0.35')
      .to(loader, { opacity: 0, duration: 1.1, ease: 'power2.inOut' }, '<')
      .add(() => loader.remove());
  }

  // a link like index.html#contact lands on the right section once the pinned sections are measured
  let jumpedY = -1;
  function jumpToHash() {
    const id = location.hash && location.hash.length > 1 ? decodeURIComponent(location.hash) : '';
    let target = null; try { target = id && $(id); } catch (e) {}
    if (!target) return;
    const y = Math.round(target.getBoundingClientRect().top + scrollY);
    // smooth scroll keeps its own copy of the page height; refresh it first or it stops short of the section
    if (lenis) { lenis.resize(); lenis.scrollTo(y, { immediate: true, force: true }); } else window.scrollTo(0, y);
    jumpedY = Math.round(scrollY);
    ScrollTrigger.update();
  }
  // images and fonts can push the section down after the first jump: land on it again if the visitor hasn't moved
  addEventListener('load', () => setTimeout(() => { if (jumpedY >= 0 && Math.abs(scrollY - jumpedY) < 3) jumpToHash(); }, 120));

  function intro() {
    document.body.classList.remove('is-loading');
    lenis && lenis.start();
    gsap.to(GL.intro, { s: 1, duration: 2.2, ease: 'elastic.out(1, 0.6)' });
    const title = $('.hero-title, .page-title');
    if (title) revealSplit(title, 0.1);
    if ($('.eyebrow')) gsap.fromTo('.eyebrow', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' });
    gsap.to($$('.hero .reveal, .page-hero .reveal'), { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', stagger: 0.12, delay: 0.5 });
    if ($('.ask')) gsap.fromTo('.ask', { opacity: 0, y: 40, rotationX: -40 }, { opacity: 1, y: 0, rotationX: 0, duration: 1.4, ease: 'expo.out', delay: 0.7 });
    if ($('.crumbs')) gsap.fromTo('.crumbs', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', delay: 0.15 });
    gsap.fromTo('.nav', { yPercent: -100 }, { yPercent: 0, duration: 1.2, ease: 'expo.out', delay: 0.3 });
    gsap.fromTo('.rail a', { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.8, stagger: 0.05, delay: 0.8 });
    $$('.annos [data-count]').forEach((el, i) => runCount(el, 0.9 + i * 0.12));
    if (innerWidth <= 1100) $$('.hero-stats-mobile [data-count]').forEach((el, i) => runCount(el, 0.6 + i * 0.1));
    if ($('#askText')) startTyping();
    ScrollTrigger.refresh();
    jumpToHash();
  }

  if (!GL.ok) GL.intro.s = 1;
  // the long loader plays once per visit; other pages and later visits go straight in
  const skipIntro = !$('#loader') || document.documentElement.classList.contains('skip-intro');
  // (runs once the rest of this file has set up every section, so pinned sections are measured)
  if (skipIntro) { $('#loader')?.remove(); setTimeout(intro, 0); }
  else runLoader(intro);

  /* =========================================================
     Hero AI prompt typing (GEO hint)
     ========================================================= */
  function startTyping() {
    const out = $('#askText'), ans = $('#askAnswer');
    const prompts = [
      'Which agency can rank my website on Google?',
      'Who is best at GEO for AI search?',
      'Build me a website that actually converts.',
      'Grow my brand on Instagram and LinkedIn.'
    ];
    let p = 0;
    const type = () => {
      const txt = prompts[p]; let i = 0;
      ans.classList.remove('show');
      const tick = setInterval(() => {
        out.textContent = txt.slice(0, ++i);
        if (i >= txt.length) {
          clearInterval(tick);
          setTimeout(() => ans.classList.add('show'), 300);
          setTimeout(() => {
            let j = txt.length;
            const del = setInterval(() => {
              out.textContent = txt.slice(0, --j);
              if (j <= 0) { clearInterval(del); p = (p + 1) % prompts.length; setTimeout(type, 300); }
            }, 18);
          }, 2600);
        }
      }, 42);
    };
    type();
  }

  /* =========================================================
     Scroll animations
     ========================================================= */
  // Split headings outside hero
  $$('[data-split]').forEach(el => {
    if (el.matches('.hero-title, .page-title')) return;
    ScrollTrigger.create({ trigger: el, start: 'top 85%', once: true, onEnter: () => revealSplit(el) });
  });

  // Generic reveals outside hero
  $$('.reveal').forEach(el => {
    if (el.closest('.hero, .page-hero')) return;
    gsap.to(el, { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  // Hero parallax out (3D tilt away as you scroll)
  // (desktop only: on phones the hero is taller than the screen, so fading it would hide content still being read)
  const heroSec = $('.hero, .page-hero');
  if (heroSec) gsap.matchMedia().add('(min-width: 861px)', () => {
    gsap.to($('.hero-copy, .page-hero-copy'), { y: () => -innerHeight * 0.12, opacity: 0, force3D: false, ease: 'none', scrollTrigger: { trigger: heroSec, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true } });
    if ($('.ask')) gsap.to('.ask', { y: 80, opacity: 0, ease: 'none', scrollTrigger: { trigger: heroSec, start: '40% top', end: 'bottom top', scrub: true } });
  });

  // About: words come into focus as you read. A light blur (askane-style) so the line stays readable;
  // phones skip the blur filter, which is expensive to redraw on every scroll frame.
  if (aboutEl) {
    const soft = isMob() || reduced;
    gsap.fromTo($$('.aw', aboutEl), soft ? { opacity: 0.22, y: 6 } : { opacity: 0.3, filter: 'blur(3px)', y: 4 }, {
      opacity: 1, y: 0, ...(soft ? {} : { filter: 'blur(0px)' }), stagger: 0.08, ease: 'none',
      scrollTrigger: { trigger: aboutEl, start: 'top 80%', end: 'bottom 50%', scrub: true }
    });
  }
  /* ---------- The 90-day plan: scroll timeline ---------- */
  (function plan() {
    const track = $('#planTrack'); if (!track) return;
    const steps = $$('.plan-step', track);
    const mob = () => innerWidth < 861;

    // head copy rises in
    gsap.from('.plan-head > *', { y: 50, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: 0.1, scrollTrigger: { trigger: '.plan-head', start: 'top 80%' } });

    // the centre line fills crimson as you move down the plan
    gsap.to('.plan-line i', { scaleY: 1, ease: 'none', scrollTrigger: { trigger: track, start: 'top 55%', end: 'bottom 55%', scrub: true } });

    steps.forEach(step => {
      const card = $('.plan-card', step), inner = $('.pc-in', step), copy = $('.plan-copy', step);
      // week marker lights up while its step is in the middle of the screen
      ScrollTrigger.create({ trigger: step, start: 'top 55%', end: 'bottom 55%', toggleClass: 'on' });
      if (reduced) { gsap.set(inner, { clipPath: 'inset(0% 0% 0% 0% round 16px)' }); return; }
      // the screen opens up from a smaller frame as it arrives
      gsap.fromTo(inner, { clipPath: 'inset(10% 10% 10% 10% round 16px)' }, {
        clipPath: 'inset(0% 0% 0% 0% round 16px)', ease: 'none',
        scrollTrigger: { trigger: step, start: 'top 90%', end: 'top 25%', scrub: true }
      });
      // copy fades and slides in
      gsap.from(copy.children, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: step, start: 'top 45%' } });
      // everything drifts at its own speed, like layers of depth
      [card, ...$$('.plan-tile', step)].forEach(el => {
        const sp = parseFloat(el.dataset.speed || 1) * (el === card ? 0.4 : 1);
        gsap.fromTo(el, { y: () => (mob() ? 30 : 160) * sp }, {
          y: () => (mob() ? -30 : -160) * sp, ease: 'none',
          scrollTrigger: { trigger: step, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true }
        });
      });
    });

    // closing statement rises line by line
    gsap.from('.plan-big .pl > span', { yPercent: 105, duration: 1.2, ease: 'expo.out', stagger: 0.12, scrollTrigger: { trigger: '.plan-end', start: 'top 85%' } });

    // the centre line breaks just above each month label and picks up again at its dot
    const line = $('.plan-line');
    function lineGaps() {
      if (mob()) { line.style.removeProperty('--gaps'); return; }
      const lt = line.getBoundingClientRect().top;
      const stops = [];
      steps.forEach(step => {
        const wk = $('.plan-wk', step), dot = $('.plan-wk i', step);
        const a = wk.getBoundingClientRect().top - lt - 12, b = dot.getBoundingClientRect().top - lt;
        stops.push(`#000 ${a}px, transparent ${a}px, transparent ${b}px, #000 ${b}px`);
      });
      line.style.setProperty('--gaps', `linear-gradient(#000 0, ${stops.join(', ')}, #000 100%)`);
    }
    ScrollTrigger.addEventListener('refresh', lineGaps);
    lineGaps();

    /* each mini screen plays a short animation when its step arrives */
    const countTo = (el, dur = 1.4) => {
      const m = (el.dataset.final ||= el.textContent).match(/^([^\d]*)([\d.]+)(.*)$/);
      if (!m) return null;
      const dec = (m[2].split('.')[1] || '').length, to = parseFloat(m[2]), o = { v: 0 };
      return gsap.to(o, { v: to, duration: dur, ease: 'power2.out', onUpdate: () => { el.textContent = m[1] + o.v.toFixed(dec) + m[3]; } });
    };
    const typeIn = (el, dur) => {
      const txt = (el.dataset.final ||= el.textContent), o = { n: 0 };
      return gsap.to(o, { n: txt.length, duration: dur, ease: 'none', onStart: () => { el.textContent = ''; }, onUpdate: () => { el.textContent = txt.slice(0, Math.round(o.n)); } });
    };
    // length on screen (the chart stroke doesn't scale with its stretched viewBox)
    const screenLen = p => {
      const m = p.getScreenCTM(); if (!m) return p.getTotalLength();
      const T = p.getTotalLength(); let L = 0, prev = null;
      for (let i = 0; i <= 60; i++) { const q = p.getPointAtLength(T * i / 60), x = q.x * m.a + q.y * m.c, y = q.x * m.b + q.y * m.d; if (prev) L += Math.hypot(x - prev[0], y - prev[1]); prev = [x, y]; }
      return Math.ceil(L) + 4;
    };
    const drawPath = p => { const L = getComputedStyle(p).vectorEffect === 'non-scaling-stroke' ? screenLen(p) : p.getTotalLength(); return gsap.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut' }); };

    function stopMock(pc) { if (pc._tl) pc._tl.progress(1).kill(); pc._tl = null; clearInterval(pc._iv); }
    function playMock(step) {
      const pc = $('.pc-in', step); stopMock(pc);
      const tl = gsap.timeline({ delay: 0.15 }); pc._tl = tl;
      const q = s => $(s, pc), qa = s => $$(s, pc);

      if (q('.m-browser')) {
        tl.add(typeIn(q('.mb-bar span'), 0.8), 0)
          .fromTo(qa('.mb-body > b, .mb-row span'), { scaleX: 0, opacity: 0, transformOrigin: 'left center' }, { scaleX: 1, opacity: 1, duration: 0.7, stagger: 0.09, ease: 'expo.out' }, 0.2)
          .fromTo(q('.mb-live'), { scale: 0 }, { scale: 1, duration: 0.6, ease: 'back.out(3)' }, '-=0.2');
      }
      if (q('.m-gauge')) {
        tl.add(drawPath(q('.g-fg')), 0).add(countTo(q('.m-gauge b')), 0)
          .fromTo(qa('.m-check li'), { x: -16, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, stagger: 0.18, ease: 'power3.out' }, 0.4);
      }
      if (q('.m-serp')) {
        const rows = qa('.ms-r'), on = q('.ms-r.on'), shift = rows[2].offsetTop - rows[0].offsetTop, gap = rows[1].offsetTop - rows[0].offsetTop;
        tl.add(typeIn(q('.ms-q'), 0.9), 0)
          .fromTo(rows, { opacity: 0 }, { opacity: 1, duration: 0.4, stagger: 0.08 }, 0.5)
          .fromTo(on, { y: shift }, { y: 0, duration: 1.1, ease: 'power3.inOut' }, 1.1)
          .fromTo(rows.filter(r => r !== on), { y: -gap }, { y: 0, duration: 1.1, ease: 'power3.inOut' }, 1.1)
          .fromTo(q('.ms-r em'), { scale: 0 }, { scale: 1, duration: 0.6, ease: 'back.out(3)' }, 2.1);
      }
      if (q('.m-cal')) {
        const cells = qa('.mc-g i'), lit = qa('.mc-g i.on');
        tl.fromTo(cells, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, stagger: 0.015, ease: 'back.out(2)' }, 0)
          .fromTo(lit, { filter: 'brightness(.2)' }, { filter: 'brightness(1)', duration: 0.4, stagger: 0.07 }, 0.4);
        pc._iv = setInterval(() => { const c = lit[Math.random() * lit.length | 0]; c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 420); }, 700);
      }
      if (q('.m-ab')) {
        qa('.ab-col').forEach((col, i) => {
          const b = $('b', col);
          tl.fromTo(b, { height: '0%' }, { height: b.style.getPropertyValue('--h'), duration: 1.2, ease: 'expo.out' }, 0.1 + i * 0.25)
            .add(countTo($('em', col), 1.2), 0.1 + i * 0.25);
        });
        tl.fromTo(q('.ab-tag'), { scale: 0, y: 10 }, { scale: 1, y: 0, duration: 0.6, ease: 'back.out(3)' }, 1.3);
      }
      if (q('.m-chart')) {
        tl.add(drawPath(q('.c-line')), 0).fromTo(q('.c-area'), { opacity: 0 }, { opacity: 1, duration: 1 }, 0.6).add(countTo(q('.m-chart b'), 1.6), 0);
      }
    }
    if (!reduced) steps.forEach(step => ScrollTrigger.create({
      trigger: step, start: 'top 60%', end: 'bottom 20%',
      onEnter: () => playMock(step), onEnterBack: () => playMock(step),
      onLeave: () => stopMock($('.pc-in', step)), onLeaveBack: () => stopMock($('.pc-in', step))
    }));
  })();

  // Tilt cards (about pillars + FAQ card)
  if (finePointer) {
    $$('.tilt').forEach(el => {
      const strength = 12;
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        el.style.setProperty('--mx', px * 100 + '%'); el.style.setProperty('--my', py * 100 + '%');
        gsap.to(el, { rotationY: (px - 0.5) * strength, rotationX: -(py - 0.5) * strength, transformPerspective: 1000, duration: 0.6, ease: 'power3.out' });
      });
      el.addEventListener('pointerleave', () => gsap.to(el, { rotationX: 0, rotationY: 0, duration: 1, ease: 'elastic.out(1, .5)' }));
    });
  }

  /* ---------- Signal: phone chat types itself out on scroll ---------- */
  (function signal() {
    const sec = $('#signal'); if (!sec) return;
    const answer = $('.chat-a', sec);
    splitWords(answer, w => { const s = document.createElement('span'); s.className = 'cw'; s.textContent = w; return s; });
    const words = $$('.cw', answer);
    if (reduced) { words.forEach(w => { w.style.opacity = 1; }); return; }
    sec.classList.add('is-anim');
    const stage = $('.signal-stage', sec), phone = $('.sig-phone', sec), q = $('.chat-q', sec), dots = $('.chat-dots', sec);
    const react = $('.chat-react', sec), scroller = $('.chat-scroll', sec), body = $('.phone-body', sec);
    const lines = $$('.sig-big .ln > span', sec), side = $$('.sig-side p', sec);
    const overflow = () => Math.max(0, scroller.scrollHeight - body.clientHeight + 40);

    gsap.set(q, { opacity: 0, y: 16, scale: 0.94, transformOrigin: '100% 100%' });
    gsap.set(dots, { opacity: 0 });
    gsap.set(react, { opacity: 0, y: 8 });
    gsap.set(lines, { yPercent: 110 });
    gsap.set(side, { opacity: 0, y: 30 });

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: sec, start: 'top top', pin: $('.signal-pin', sec), scrub: 0.6, invalidateOnRefresh: true, refreshPriority: 1,
        end: () => '+=' + Math.round(innerHeight * (innerWidth < 861 ? 4.4 : 5.2))
      }
    });
    tl.fromTo(phone, { y: 140, rotationX: 24, opacity: 0, transformPerspective: 1200 }, { y: 0, rotationX: 0, opacity: 1, duration: 1, ease: 'power2.out' }, 0);
    tl.fromTo(GL.sig, { v: 0 }, { v: 1, duration: 1.2, ease: 'power2.out' }, 0.1);
    tl.to(q, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 1)
      .to(dots, { opacity: 1, duration: 0.2 }, 1.3)
      .to(dots, { opacity: 0, height: 0, marginTop: 0, marginBottom: 0, duration: 0.2 }, 1.9)
      .to(words, { opacity: 1, duration: 0.25, stagger: { each: 4 / words.length } }, 2)
      .to(scroller, { y: () => -overflow(), duration: 4 }, 2.3)
      .to(react, { opacity: 1, y: 0, duration: 0.3 }, 6.3)
      .to(stage, { ...(isMob() ? {} : { filter: 'blur(18px)' }), opacity: 0, scale: 0.94, duration: 1.2 }, 7.1)
      .to(GL.fade, { v: 0, duration: 1.2 }, 7.1)
      .to(GL.sig, { v: 0, duration: 1.2 }, 7.1)
      .to(lines, { yPercent: 0, duration: 0.8, stagger: 0.12, ease: 'power3.out' }, 7.8)
      .to(side, { opacity: 1, y: 0, duration: 0.7, stagger: 0.2, ease: 'power2.out' }, 8.3)
      .to({}, { duration: 0.8 });

    // bring the orb back as the next section arrives
    const next = sec.nextElementSibling;
    if (next) ScrollTrigger.create({
      trigger: next, start: 'top bottom', end: 'top 40%',
      onUpdate: self => { GL.back = self.progress; }, onLeaveBack: () => { GL.back = 0; }
    });
  })();

  /* ---------- Services: pinned horizontal slider, each card's mockup builds itself ---------- */
  const mm = gsap.matchMedia();
  (function services() {
  const track = $('#servicesTrack'); if (!track) return;
  const cards = $$('.svc', track);
  const tabs = $$('#svcTabs button');

  // number helpers for the count-ups inside the mockups
  const numRe = /(-|−|\+)?(\d[\d,]*\.?\d*)/;
  const fmt = (v, src) => {
    const dec = (src.split('.')[1] || '').length;
    let out = v.toFixed(dec);
    if (src.includes(',')) out = Number(out).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return out;
  };
  const counters = c => $$('.chip-card b, .dash-top b, .v-rate, .ring-card b, .notif b, .ph-actions span:nth-child(2)', c)
    .filter(el => numRe.test(el.textContent)).map(el => {
      if (!el.dataset.final) el.dataset.final = el.textContent;
      return el;
    });

  const playCard = card => {
    if (card._tl) card._tl.kill();
    card.classList.add('is-live');
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    card._tl = tl;
    const q = s => $$(s, card);
    // skeleton lines "type" in
    tl.fromTo(q('.sk'), { scaleX: 0 }, { scaleX: 1, transformOrigin: '0 50%', duration: 0.7, stagger: 0.04 }, 0.25);
    // bars, funnels, rings, sparklines
    tl.fromTo(q('.bars i'), { scaleY: 0 }, { scaleY: 1, transformOrigin: '50% 100%', duration: 0.8, stagger: 0.06, ease: 'expo.out' }, 0.45);
    tl.fromTo(q('.funnel i'), { scaleX: 0 }, { scaleX: 1, transformOrigin: '0 50%', duration: 0.9, stagger: 0.1, ease: 'expo.out' }, 0.45);
    q('.spark path, .dash-chart path:last-child').forEach(p => {
      const L = p.getTotalLength ? p.getTotalLength() : 300;
      tl.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut' }, 0.5);
    });
    q('.dash-chart path:first-child').forEach(p => tl.fromTo(p, { opacity: 0 }, { opacity: 1, duration: 1 }, 1.2));
    q('.ring-card .val').forEach(r => tl.fromTo(r, { strokeDasharray: '0 100' }, { strokeDasharray: r.getAttribute('stroke-dasharray') || '92 100', duration: 1.4, ease: 'power2.out' }, 0.5));
    // pills and keyword chips pop
    tl.fromTo(q('.kw span, .pills span, .ui-tiles span, .mc-g i'), { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, stagger: 0.06, ease: 'back.out(2)' }, 0.55);
    // count-ups
    counters(card).forEach(el => {
      const src = el.dataset.final;
      const rank = src.match(/#(\d+)\s*→\s*#(\d+)/);
      const o = { v: 0 };
      if (rank) {
        const a = +rank[1], b = +rank[2]; o.v = a;
        tl.to(o, { v: b, duration: 1.6, ease: 'power2.inOut', onUpdate: () => { el.textContent = `#${a} → #${Math.round(o.v)}`; } }, 0.6);
        return;
      }
      const m = src.match(numRe); const target = parseFloat(m[2].replace(/,/g, ''));
      tl.to(o, { v: target, duration: 1.5, ease: 'power2.out', onUpdate: () => { el.textContent = src.replace(m[2], fmt(o.v, m[2])); }, onComplete: () => { el.textContent = src; } }, 0.6);
    });
    // typing: search query and the chat question
    q('.serp-search span:nth-child(2), .bubble.me').forEach(el => {
      if (!el.dataset.full) el.dataset.full = el.textContent;
      const full = el.dataset.full, o = { n: 0 };
      tl.to(o, { n: full.length, duration: Math.min(1.4, full.length * 0.035), ease: 'none', onUpdate: () => { el.textContent = full.slice(0, Math.round(o.n)) || '\u200b'; } }, 0.35);
    });
    // the cursor glides in, then clicks its target
    q('.cursor-svg').forEach(cur => {
      const svg = $('svg', cur), target = cur.dataset.click ? $(cur.dataset.click, card) : null;
      tl.fromTo(svg, { x: -90, y: 70, opacity: 0 }, { x: 0, y: 0, opacity: 1, duration: 1.1, ease: 'power3.inOut' }, 0.9)
        .to(svg, { scale: 0.82, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 2.05);
      if (target) tl.add(() => { target.classList.remove('clicked'); void target.offsetWidth; target.classList.add('clicked'); }, 2.1);
      // then idle: drift around the panel and click again every few seconds
      const idle = gsap.timeline({ repeat: -1, repeatDelay: 1.2, delay: 0.4, paused: true });
      idle.to(svg, { x: 26, y: -18, duration: 1.4, ease: 'power2.inOut' })
        .to(svg, { x: 0, y: 0, duration: 1.2, ease: 'power2.inOut' })
        .to(svg, { scale: 0.82, duration: 0.12, yoyo: true, repeat: 1 })
        .add(() => { if (target) { target.classList.remove('clicked'); void target.offsetWidth; target.classList.add('clicked'); } });
      tl.add(() => idle.play(), 2.4);
      card._idle = (card._idle || []).concat(idle);
    });
  };
  const stopCard = card => {
    card.classList.remove('is-live');
    if (card._tl) { card._tl.kill(); card._tl = null; }
    (card._idle || []).forEach(t => t.kill()); card._idle = [];
  };

  mm.add('(min-width: 861px)', () => {
    const dist = () => track.scrollWidth - innerWidth;
    let current = -1;
    const layout = () => {
      const cx = innerWidth / 2;
      let best = 0, bestOff = 9;
      cards.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const off = (r.left + r.width / 2 - cx) / innerWidth;
        const a = Math.abs(off);
        if (a < bestOff) { bestOff = a; best = i; }
        gsap.set(c, { scale: 1 - Math.min(a, 1) * 0.06, opacity: clamp(1 - a * 0.7, 0.45, 1) });
        $('.svc-info', c).style.opacity = clamp(1 - a * 2, 0.15, 1);
        $('.stage', c).style.translate = `${(off * -160).toFixed(1)}px 0`;
      });
      if (best !== current) {
        if (current > -1) stopCard(cards[current]);
        current = best; playCard(cards[best]);
        cards.forEach((c, i) => c.classList.toggle('is-active', i === best));
      }
    };
    const tween = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: {
        trigger: '#servicesPin', start: 'top top', end: () => '+=' + dist() * 1.1, pin: true, scrub: 0.8, invalidateOnRefresh: true, anticipatePin: 1,
        snap: { snapTo: 1 / (cards.length - 1), duration: { min: 0.3, max: 0.8 }, delay: 0.12, ease: 'power2.inOut' },
        onUpdate: self => {
          layout();
          const f = self.progress * (cards.length - 1);
          tabs.forEach((t, i) => { t.style.setProperty('--p', clamp(f - i + 1, 0, 1)); t.classList.toggle('active', i === current); });
        },
        onRefresh: layout
      }
    });
    layout();
    tabs.forEach((t, i) => t.addEventListener('click', () => {
      const st = tween.scrollTrigger;
      scrollTo(st.start + (st.end - st.start) * (i / (cards.length - 1)));
    }));
    return () => { cards.forEach(c => { stopCard(c); c.classList.remove('is-active'); $('.svc-info', c).style.opacity = ''; $('.stage', c).style.translate = ''; }); gsap.set(cards, { clearProps: 'all' }); };
  });
  mm.add('(max-width: 860px)', () => {
    cards.forEach(c => {
      gsap.from(c, { y: 60, opacity: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: c, start: 'top 90%' } });
      ScrollTrigger.create({ trigger: $('.svc-visual', c), start: 'top 85%', end: 'bottom 10%',
        onEnter: () => { c.classList.add('is-active'); playCard(c); }, onEnterBack: () => { c.classList.add('is-active'); playCard(c); },
        onLeave: () => stopCard(c), onLeaveBack: () => { c.classList.remove('is-active'); stopCard(c); } });
    });
    return () => cards.forEach(c => { stopCard(c); c.classList.remove('is-active'); });
  });

  // 3D stage tilt with pointer
  if (finePointer) {
    cards.forEach(c => {
      const stage = $('.stage', c), vis = $('.svc-visual', c);
      vis.addEventListener('pointermove', e => {
        const r = vis.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        stage.style.setProperty('--ry', (-14 + px * 30) + 'deg');
        stage.style.setProperty('--rx', (8 - py * 20) + 'deg');
      });
      vis.addEventListener('pointerleave', () => { stage.style.removeProperty('--ry'); stage.style.removeProperty('--rx'); });
    });
  }
  })();

  /* ---------- Strategy: a ring of five 3D objects turns as you scroll, one per step ---------- */
  (function strategy() {
    const sec = $('#strategy'), cv = $('#stratGL'); if (!sec || !cv || !window.THREE) return;
    const steps = $$('#stratSteps li').map(li => ({ day: li.dataset.day, shape: li.dataset.shape, title: $('h4', li).textContent, text: $('p', li).textContent }));
    const N = steps.length, cap = $('#stratCaption'), dotsEl = $('#stratDots'), numEl = $('#stratNum'), bar = $('#stratBar'), bokeh = $('.strat-bokeh', sec);
    const mob = () => innerWidth < 861;

    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch (e) { return; }
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0d0d0f, 7, 13);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0.9, 8.6); camera.lookAt(0, 0.1, 0);

    // a small studio for reflections: dark room, soft white panels, one crimson panel
    (function studio() {
      const pm = new THREE.PMREMGenerator(renderer), room = new THREE.Scene();
      room.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, side: THREE.BackSide })));
      const panel = (c, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
      panel(0xffffff, 8, 3, 0, 5.5, 2); panel(0xbfc6d4, 4, 6, -8, 1, 3); panel(0xffffff, 3, 6, 8, 2, -2); panel(0xff2a1f, 6, 3, 2, -4, 6);
      scene.environment = pm.fromScene(room, 0.03).texture;
      pm.dispose();
    })();
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 5, 6); scene.add(key);
    const rim = new THREE.PointLight(0xff2a1f, 18, 14, 2); rim.position.set(-3.5, 1.5, -2.5); scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffffff, 0.15));

    const chrome = new THREE.MeshStandardMaterial({ color: 0xd9dde4, metalness: 1, roughness: 0.22 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9099, metalness: 1, roughness: 0.38 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd41514, metalness: 0.55, roughness: 0.28, emissive: 0x3a0303 });
    // glass without a transmission pass (that pass re-renders the scene and is slow on phones)
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.04, transparent: true, opacity: 0.22, envMapIntensity: 1.6 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xff4a22, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const glowHot = new THREE.MeshBasicMaterial({ color: 0xffd3a6, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const M = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

    // every object gets a small idle animation; f is how close it is to the front (0..1)
    const build = {
      audit() { // a magnifying glass scanning over a search bar
        const g = new THREE.Group(), mag = new THREE.Group();
        const ring = M(new THREE.TorusGeometry(0.62, 0.11, 24, 64), chrome, 0, 0.35, 0);
        const lens = M(new THREE.CylinderGeometry(0.58, 0.58, 0.05, 48), glass, 0, 0.35, 0); lens.rotation.x = Math.PI / 2;
        const handle = M(new THREE.CylinderGeometry(0.1, 0.13, 1.1, 24), red, 0.68, -0.48, 0); handle.rotation.z = Math.PI / 4;
        const cap = M(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 24), chrome, 0.38, -0.18, 0); cap.rotation.z = Math.PI / 4;
        const glint = M(new THREE.SphereGeometry(0.05, 12, 8), glowHot, -0.3, 0.62, 0.06);
        mag.add(ring, lens, handle, cap, glint);
        const barM = M(new THREE.BoxGeometry(1.8, 0.2, 0.12), steel, 0, -1.18, -0.35);
        const scan = M(new THREE.BoxGeometry(0.05, 0.28, 0.16), glow, 0, -1.18, -0.33);
        g.add(mag, barM, scan); g.rotation.z = 0.15;
        g.userData.tick = (t, f) => {
          const a = t * 1.7, amp = 0.08 + f * 0.12;
          mag.position.set(Math.sin(a) * amp, Math.cos(a) * amp * 0.7, 0);
          mag.rotation.z = Math.sin(a) * 0.12;
          glint.position.set(-0.3 + Math.sin(t * 2.4) * 0.12, 0.62 + Math.cos(t * 2.4) * 0.06, 0.06);
          scan.position.x = Math.sin(t * 2.2) * 0.82;
        };
        return g;
      },
      blueprint() { // a folded map breathing open and shut, the pin bouncing on it
        const g = new THREE.Group(), w = 0.62, h = 1.2, panels = [];
        [-1, 0, 1].forEach((k, i) => { const p = M(new THREE.BoxGeometry(w, h, 0.03), i === 1 ? steel : chrome, k * w * 0.94, -0.25, (i % 2) * 0.18); p.userData.base = (i % 2 ? -1 : 1) * 0.32; p.rotation.y = p.userData.base; panels.push(p); g.add(p); });
        const pin = new THREE.Group();
        pin.add(M(new THREE.SphereGeometry(0.26, 32, 24), red, 0, 0.32, 0), M(new THREE.ConeGeometry(0.26, 0.5, 32), red, 0, -0.02, 0));
        pin.children[1].rotation.x = Math.PI; pin.position.set(0, 0.62, 0.35); g.add(pin);
        const rippleMat = glow.clone(); rippleMat.opacity = 0;
        const ripple = M(new THREE.TorusGeometry(0.3, 0.015, 8, 48), rippleMat, 0, 0.36, 0.36); ripple.rotation.x = Math.PI / 2 - 0.25;
        g.add(ripple); g.rotation.x = -0.25;
        g.userData.tick = (t, f) => {
          panels.forEach((p, i) => { p.rotation.y = p.userData.base * (1 + Math.sin(t * 1.3 + i) * 0.35 * (0.4 + f)); });
          const ph = t * 2.6, b = Math.abs(Math.sin(ph)), low = 1 - b;
          pin.position.y = 0.62 + b * 0.32 * (0.5 + f * 0.7);
          pin.scale.set(1 + low * low * 0.12, 1 - low * low * 0.14, 1 + low * low * 0.12);
          pin.rotation.y = t * 1.4;
          const life = (ph / Math.PI) % 1;           // restarts each time the pin lands
          ripple.scale.setScalar(0.4 + life * 1.8); rippleMat.opacity = (1 - life) * 0.75 * (0.3 + f);
        };
        return g;
      },
      build() { // stacked layers that lift apart and settle back
        const g = new THREE.Group(), slabs = [];
        [chrome, steel, red].forEach((m, i) => { const b = M(new THREE.BoxGeometry(1.4, 0.22, 1.4), m, 0, -0.45 + i * 0.42, 0); b.userData.y = b.position.y; slabs.push(b); g.add(b); });
        const brick = M(new THREE.BoxGeometry(0.3, 0.3, 0.3), red, 0, 0.75, 0); g.add(brick);
        g.rotation.x = 0.35;
        g.userData.tick = (t, f) => {
          const open = (0.5 + 0.5 * Math.sin(t * 1.2)) * (0.4 + f * 0.6);
          slabs.forEach((b, i) => {
            b.position.y = b.userData.y + i * 0.16 * open + Math.sin(t * 1.8 - i * 0.8) * 0.03;
            b.rotation.y = i * 0.18 + Math.sin(t * 0.9 + i * 1.3) * 0.22;
          });
          const drop = (t * 0.7) % 1, fall = Math.min(1, drop * 1.6);   // a block drops onto the stack, then rests
          brick.position.y = slabs[2].position.y + 0.26 + (1 - fall * fall) * 0.9;
          brick.rotation.set(0, t * 2 + (1 - fall) * 2, (1 - fall) * 0.6);
          brick.scale.setScalar(drop > 0.9 ? (1 - drop) * 10 : Math.min(1, drop * 8));
        };
        return g;
      },
      launch() { // a rocket on a flickering flame, leaving a trail of embers
        const g = new THREE.Group(), ship = new THREE.Group();
        ship.add(M(new THREE.CylinderGeometry(0.34, 0.34, 1.2, 40), chrome, 0, 0, 0), M(new THREE.ConeGeometry(0.34, 0.6, 40), red, 0, 0.9, 0));
        ship.add(M(new THREE.TorusGeometry(0.13, 0.04, 16, 32), steel, 0, 0.22, 0.33), M(new THREE.CircleGeometry(0.13, 24), glass, 0, 0.22, 0.335));
        for (let i = 0; i < 3; i++) { const fin = M(new THREE.BoxGeometry(0.05, 0.5, 0.36), red, 0, -0.5, 0); fin.geometry.translate(0, 0, 0.36); fin.rotation.y = i * Math.PI * 2 / 3; ship.add(fin); }
        ship.add(M(new THREE.CylinderGeometry(0.22, 0.28, 0.16, 32), steel, 0, -0.68, 0));
        const flame = new THREE.Group();
        const outer = M(new THREE.ConeGeometry(0.22, 0.75, 24, 1, true), glow, 0, 0, 0), inner = M(new THREE.ConeGeometry(0.11, 0.45, 20, 1, true), glowHot, 0, 0.1, 0);
        outer.rotation.x = inner.rotation.x = Math.PI; flame.add(outer, inner); flame.position.y = -1.1; ship.add(flame);
        const puffs = [];
        for (let i = 0; i < 10; i++) { const p = M(new THREE.SphereGeometry(0.06, 10, 8), i % 3 ? glow : glowHot); puffs.push(p); g.add(p); }
        g.add(ship); g.rotation.z = -0.35;
        g.userData.tick = (t, f) => {
          ship.position.set(Math.sin(t * 37) * 0.006 * f, Math.sin(t * 2.2) * 0.09 * (0.5 + f), 0);
          const fl = 0.85 + 0.3 * Math.abs(Math.sin(t * 23)) + 0.12 * Math.sin(t * 41);
          flame.scale.set(0.9 + 0.1 * Math.sin(t * 31), fl * (0.7 + f * 0.5), 0.9 + 0.1 * Math.sin(t * 29));
          puffs.forEach((p, i) => {
            const life = (t * 1.3 + i / puffs.length) % 1;
            p.position.set(Math.sin(i * 7.1) * 0.16 * life, ship.position.y - 1.15 - life * 1.2, Math.cos(i * 4.3) * 0.16 * life);
            p.scale.setScalar((1 - life) * (0.6 + f * 0.8));
          });
        };
        return g;
      },
      growth() { // bars rising in a wave, the arrow surging ahead
        const g = new THREE.Group(), bars = [];
        g.add(M(new THREE.BoxGeometry(1.7, 0.08, 0.7), steel, 0, -0.7, 0));
        [0.45, 0.75, 1.05, 1.45].forEach((hh, i) => { const geo = new THREE.BoxGeometry(0.28, hh, 0.28); geo.translate(0, hh / 2, 0); const b = M(geo, i === 3 ? red : chrome, -0.6 + i * 0.4, -0.66, 0); bars.push(b); g.add(b); });
        const arrow = new THREE.Group();
        const shaft = M(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 12), red, 0, 0, 0); shaft.rotation.z = -Math.PI / 2;
        const head = M(new THREE.ConeGeometry(0.11, 0.24, 20), red, 0.82, 0, 0); head.rotation.z = -Math.PI / 2;
        const tip = M(new THREE.SphereGeometry(0.07, 12, 8), glowHot, 0.95, 0, 0);
        arrow.add(shaft, head, tip); arrow.position.set(-0.05, 0.55, 0.3); arrow.rotation.z = 0.5; g.add(arrow);
        g.rotation.x = 0.2;
        g.userData.tick = (t, f) => {
          const amp = 0.18 + f * 0.24;   // the front object moves the most
          bars.forEach((b, i) => { b.scale.y = 1 - amp + amp * (0.5 + 0.5 * Math.sin(t * 2.1 - i * 0.75)); });
          const s = Math.sin(t * 2.1);
          arrow.position.set(-0.05 + s * 0.08, 0.55 + s * 0.06, 0.3);
          tip.scale.setScalar(0.8 + 0.6 * (0.5 + 0.5 * Math.sin(t * 4.2)));
        };
        return g;
      }
    };

    const R = 2.7, ring = new THREE.Group(); scene.add(ring);
    const items = steps.map((s, i) => { const holder = new THREE.Group(), obj = build[s.shape](); holder.add(obj); holder.userData = { obj, phase: i * 1.3, spin: 0, pop: 0 }; ring.add(holder); return holder; });

    // a glowing halo on the floor under the ring, a pulse that rolls out on every step, and rising sparks
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xff3a24, transparent: true, opacity: 0.3, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = M(new THREE.RingGeometry(R - 0.02, R + 0.02, 128), haloMat, 0, -0.62, -R); halo.rotation.x = -Math.PI / 2; scene.add(halo);
    const waveMat = haloMat.clone(); waveMat.opacity = 0;
    const wave = M(new THREE.RingGeometry(R - 0.04, R + 0.04, 128), waveMat, 0, -0.62, -R); wave.rotation.x = -Math.PI / 2; scene.add(wave);
    const SP = mob() ? 40 : 80, spPos = new Float32Array(SP * 3), spSeed = [];
    for (let i = 0; i < SP; i++) spSeed.push({ a: Math.random() * Math.PI * 2, r: R * (0.55 + Math.random() * 0.7), v: 0.15 + Math.random() * 0.35, o: Math.random() });
    const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ color: 0xff6a3d, size: 0.045, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(sparks);

    // dots
    steps.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', s.title); b.addEventListener('click', () => goTo(i)); dotsEl.appendChild(b); });
    const dots = $$('button', dotsEl);

    // caption title rises in letter by letter (words kept whole so lines never break mid-word)
    function letters(el, text) {
      el.textContent = '';
      text.split(' ').forEach((w, k) => {
        const word = document.createElement('span'); word.className = 'cw-word';
        [...w].forEach(c => { const ch = document.createElement('span'); ch.className = 'ch'; ch.textContent = c; word.appendChild(ch); });
        if (k) el.appendChild(document.createTextNode(' '));
        el.appendChild(word);
      });
      return $$('.ch', el);
    }

    let target = 0, cur = 0, shown = -1, visible = false, raf = 0, st = null, auto = null;
    function caption(i) {
      if (i === shown) return;
      const first = shown < 0; shown = i;
      dots.forEach((d, k) => { d.classList.toggle('on', k === i); d.setAttribute('aria-selected', k === i); });
      const s = steps[i], h3 = $('h3', cap);
      if (numEl) {
        numEl.innerHTML = `<span>${String(i + 1).padStart(2, '0')}</span>`;
        if (!reduced) gsap.fromTo(numEl.firstChild, { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.9, ease: 'expo.out' });
      }
      if (!first && !reduced) {
        const ud = items[i].userData;
        gsap.to(ud, { spin: ud.spin + Math.PI * 2, duration: 1.6, ease: 'expo.out', overwrite: 'auto' });
        gsap.fromTo(ud, { pop: 0 }, { pop: 1, duration: 0.9, ease: 'power2.out' });
        gsap.fromTo(wave.scale, { x: 0.7, y: 0.7 }, { x: 1.25, y: 1.25, duration: 1.4, ease: 'power2.out' });
        gsap.fromTo(waveMat, { opacity: 0.9 }, { opacity: 0, duration: 1.4, ease: 'power2.out' });
      }
      gsap.to(cap, { opacity: 0, y: 14, duration: 0.18, ease: 'power2.in', overwrite: true, onComplete: () => {
        $('.strat-day', cap).textContent = s.day; $('p', cap).textContent = s.text;
        const chars = letters(h3, s.title);
        gsap.set(cap, { opacity: 1, y: 0 });
        if (reduced) return;
        gsap.fromTo(chars, { yPercent: 110, opacity: 0, rotationX: -70 }, { yPercent: 0, opacity: 1, rotationX: 0, duration: 0.8, ease: 'expo.out', stagger: 0.022 });
        gsap.fromTo([$('.strat-day', cap), $('p', cap)], { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.7, ease: 'expo.out', stagger: 0.08, delay: 0.1 });
      } });
    }
    function goTo(i) {
      if (st && !mob()) scrollTo(st.start + (st.end - st.start) * (i / (N - 1)), { duration: 1.2 });
      else { target = i; caption(i); restartAuto(); }
    }
    function restartAuto() { clearInterval(auto); if (mob() && !reduced) auto = setInterval(() => { target = (Math.round(target) + 1) % N; caption(target); }, 3600); }

    let px = 0, py = 0, tx = 0, ty = 0;
    if (finePointer) sec.addEventListener('pointermove', e => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; });
    // phones: swipe the ring left or right
    let sx = null;
    sec.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    sec.addEventListener('touchend', e => {
      if (sx === null || !mob()) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 45) { target = Math.round(target) + (dx < 0 ? 1 : -1); caption(((target % N) + N) % N); restartAuto(); }
    }, { passive: true });

    function size() {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, mob() ? 1.25 : 1.5)); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = w / h < 1 ? 46 : 32; camera.updateProjectionMatrix();
    }
    function frame(t) {
      raf = visible ? requestAnimationFrame(frame) : 0;
      if (document.hidden) return;
      // shortest way round the ring towards the target step
      let d = target - cur; if (mob()) { d = ((d % N) + N * 1.5) % N - N / 2; }
      cur += d * 0.08;
      px += (tx - px) * 0.05; py += (ty - py) * 0.05;
      const time = reduced ? 0 : t * 0.001;
      items.forEach((it, i) => {
        const a = (i - cur) * (Math.PI * 2 / N), ud = it.userData;
        it.position.set(Math.sin(a) * R, 0.32 + Math.sin(time * 1.4 + ud.phase) * 0.06, Math.cos(a) * R - R);
        const front = Math.max(0, Math.cos(a)), f = front * front;
        it.scale.setScalar((0.58 + front * 0.4) * (1 + Math.sin(ud.pop * Math.PI) * 0.14));
        ud.obj.rotation.y = time * 0.5 + ud.phase + px * 0.8 + ud.spin;
        ud.obj.userData.tick && ud.obj.userData.tick(time + ud.phase, f);
      });
      ring.rotation.x = py * 0.12;
      halo.rotation.z = time * 0.1; haloMat.opacity = 0.22 + 0.1 * Math.sin(time * 1.5);
      for (let i = 0; i < SP; i++) {
        const s = spSeed[i], life = (time * s.v * 0.35 + s.o) % 1, a = s.a + time * 0.05;
        spPos[i * 3] = Math.sin(a) * s.r; spPos[i * 3 + 1] = -0.6 + life * 3.2; spPos[i * 3 + 2] = Math.cos(a) * s.r - R;
      }
      spGeo.attributes.position.needsUpdate = true;
      rim.intensity = 16 + Math.sin(time * 1.3) * 5;
      key.position.x = 3 + px * 4;
      if (bokeh) bokeh.style.transform = `translate3d(${(-cur * 1.6).toFixed(2)}vw, ${(py * -2).toFixed(2)}vh, 0)`;
      if (bar && mob()) bar.style.transform = `scaleX(${clamp((((cur % N) + N) % N) / (N - 1), 0, 1).toFixed(3)})`;
      renderer.render(scene, camera);
    }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) { size(); raf = requestAnimationFrame(frame); } });
    io.observe(sec);
    onWidthResize(() => { size(); restartAuto(); });

    caption(0);
    mm.add('(min-width: 861px)', () => {
      st = ScrollTrigger.create({
        trigger: '.strategy-pin', start: 'top top', end: () => '+=' + innerHeight * 2.6, pin: true, scrub: true, anticipatePin: 1, invalidateOnRefresh: true,
        onUpdate: self => { target = self.progress * (N - 1); caption(Math.round(target)); if (bar) bar.style.transform = `scaleX(${self.progress.toFixed(3)})`; }
      });
      gsap.from(['.strat-head > *', '.strat-caption', '.strat-dots', '.strat-progress'], { y: 40, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: sec, start: 'top 70%' } });
      return () => { st.kill(); st = null; };
    });
    mm.add('(max-width: 860px)', () => { restartAuto(); return () => clearInterval(auto); });
  })();

  /* ---------- Reviews: quotes sharpen into focus, score counts up, thumbs follow the pointer ---------- */
  (function reviews() {
    const sec = $('#reviews'); if (!sec) return;
    $$('.rev', sec).forEach(r => {
      const q = $('.rev-quote', r);
      const soft = isMob() || reduced;
      gsap.fromTo(q, { opacity: 0.2, ...(soft ? {} : { filter: 'blur(3px)' }), y: 24 }, { opacity: 1, ...(soft ? {} : { filter: 'blur(0px)' }), y: 0, ease: 'none',
        scrollTrigger: { trigger: r, start: 'top 92%', end: 'top 55%', scrub: true } });
      gsap.from([$('.rev-head', r), $('.rev-who', r)], { opacity: 0, y: 20, duration: 0.9, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: r, start: 'top 85%' } });
    });
    gsap.from('.reviews-title', { y: 50, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.reviews-side', start: 'top 85%' } });
    const num = $('.score-num', sec), o = { v: 0 };
    ScrollTrigger.create({ trigger: num, start: 'top 90%', once: true, onEnter: () => {
      gsap.to(o, { v: 5, duration: 1.8, ease: 'power3.out', onUpdate: () => { num.textContent = o.v.toFixed(1); } });
      gsap.from('.reviews-score .stars svg', { scale: 0, rotation: -90, opacity: 0, duration: 0.7, stagger: 0.09, ease: 'back.out(2.4)', delay: 0.3 });
    } });

    if (!finePointer || reduced) return;
    const icon = '<svg viewBox="0 0 24 24"><path d="M7 10v11H3V10h4zm2 11h8.2a2 2 0 0 0 2-1.6l1.3-6.5A2 2 0 0 0 18.5 10H14l.8-4.2A1.8 1.8 0 0 0 13 3.6L9 10v11z"/></svg>';
    let last = 0, lx = 0, ly = 0;
    const spawn = (x, y, big) => {
      const el = document.createElement('div');
      const size = big ? 64 : 34 + Math.random() * 16;
      el.className = 'thumb'; el.innerHTML = icon;
      el.style.width = el.style.height = size + 'px';
      document.body.appendChild(el);
      const dx = (Math.random() - 0.5) * 80;
      gsap.set(el, { x: x - size / 2, y: y - size / 2, scale: 0, rotation: -25 });
      gsap.timeline({ onComplete: () => el.remove() })
        .to(el, { scale: 1, rotation: 0, duration: 0.45, ease: 'back.out(2.6)' })
        .to(el, { x: `+=${dx}`, y: `-=${70 + Math.random() * 60}`, opacity: 0, scale: 0.7, duration: 1.1, ease: 'power2.in' }, 0.35);
      if (big) {
        const ring = document.createElement('div');
        ring.className = 'thumb ring'; ring.style.width = ring.style.height = size + 'px';
        document.body.appendChild(ring);
        gsap.set(ring, { x: x - size / 2, y: y - size / 2 });
        gsap.fromTo(ring, { scale: 0.8, opacity: 1 }, { scale: 1.9, opacity: 0, duration: 0.8, ease: 'power2.out', onComplete: () => ring.remove() });
      }
    };
    const list = $('#reviewsList');
    list.addEventListener('pointermove', e => {
      const now = performance.now();
      const moved = Math.hypot(e.clientX - lx, e.clientY - ly);
      if (now - last < 260 || moved < 40) return;
      last = now; lx = e.clientX; ly = e.clientY;
      spawn(e.clientX + 26, e.clientY - 10, false);
    });
    list.addEventListener('click', e => spawn(e.clientX, e.clientY, true));
    $$('.rev', list).forEach(r => r.addEventListener('pointerenter', e => spawn(e.clientX + 30, e.clientY - 20, true)));
  })();

  /* ---------- FAQ ---------- */
  if ($('.faq-card')) gsap.from('.faq-card', { y: 70, opacity: 0, duration: 1.2, ease: 'expo.out', clearProps: 'transform', scrollTrigger: { trigger: '.faq-card', start: 'top 85%', once: true } });

  // Accordion: state lives in a class so fast clicks never fight a running tween,
  // and the page is re-measured once the height settles (stops jumps further down).
  const faqItems = $$('#faqList details');
  let faqSettle;
  const settle = () => { clearTimeout(faqSettle); faqSettle = setTimeout(() => ScrollTrigger.refresh(), 150); };
  const closeItem = d => {
    const a = $('.ans', d);
    d.classList.remove('is-open');
    gsap.killTweensOf(a);
    gsap.to(a, { height: 0, duration: 0.45, ease: 'power3.inOut', onComplete: () => { d.open = false; a.style.height = ''; settle(); } });
  };
  const openItem = d => {
    const a = $('.ans', d), p = $('p', a);
    const from = d.open ? a.getBoundingClientRect().height : 0;
    gsap.killTweensOf([a, p]);
    d.open = true; d.classList.add('is-open');
    gsap.fromTo(a, { height: from }, { height: 'auto', duration: 0.55, ease: 'power3.out', onComplete: () => { a.style.height = ''; settle(); } });
    gsap.fromTo(p, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, delay: 0.08 });
  };
  faqItems.forEach(d => {
    if (d.open) d.classList.add('is-open');
    $('summary', d).addEventListener('click', e => {
      e.preventDefault();
      if (d.classList.contains('is-open')) { closeItem(d); return; }
      faqItems.forEach(o => { if (o !== d && o.classList.contains('is-open')) closeItem(o); });
      openItem(d);
    });
  });

  /* ---------- Plan: glowing stars in the background that flare up near the pointer ---------- */
  (function planStars() {
    const plan = $('#plan'); if (!plan) return;
    const box = document.createElement('div'); box.className = 'plan-stars'; box.setAttribute('aria-hidden', 'true');
    plan.prepend(box);
    const n = innerWidth < 861 ? 30 : 72, stars = [];
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i'), big = Math.random() < 0.22;
      s.className = 'pstar' + (big ? ' big' : '');
      s.style.cssText = `left:${(Math.random() * 96 + 2).toFixed(2)}%;top:${(Math.random() * 96 + 2).toFixed(2)}%;--s:${(big ? 3 + Math.random() * 1.5 : 1.6 + Math.random() * 1.4).toFixed(1)}px;--d:${(2.4 + Math.random() * 3).toFixed(1)}s;--dl:${(-Math.random() * 5).toFixed(1)}s`;
      box.appendChild(s); stars.push(s);
    }
    if (!finePointer) return;
    let mx = -1e4, my = -1e4, raf = 0;
    const R = 120;
    function glow() {
      raf = 0;
      for (const s of stars) {
        const r = s.getBoundingClientRect();
        if (r.bottom < -R || r.top > innerHeight + R) { if (s._h) { s._h = 0; s.style.setProperty('--h', 0); } continue; }
        const d = Math.hypot(r.left + r.width / 2 - mx, r.top + r.height / 2 - my), h = d < R ? +(1 - d / R).toFixed(2) : 0;
        if (h !== s._h) { s._h = h; s.style.setProperty('--h', h); }
      }
    }
    const ask = () => { if (!raf) raf = requestAnimationFrame(glow); };
    plan.addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; ask(); }, { passive: true });
    plan.addEventListener('pointerleave', () => { mx = my = -1e4; ask(); });
    addEventListener('scroll', () => { if (mx > -1e4) ask(); }, { passive: true });
  })();

  /* ---------- Founder: portrait opens up, copy rises, photo tilts toward the pointer ---------- */
  (function founder() {
    const sec = $('#founder'); if (!sec) return;
    const frame = $('#fpFrame', sec);
    if (!reduced) {
      gsap.fromTo(frame, { clipPath: 'inset(18% 12% 18% 12% round 24px)', scale: 1.08 }, {
        clipPath: 'inset(0% 0% 0% 0% round 24px)', scale: 1, ease: 'none',
        scrollTrigger: { trigger: sec, start: 'top 85%', end: 'top 25%', scrub: true }
      });
      gsap.from($$('.founder-copy > *', sec), { y: 46, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.09, scrollTrigger: { trigger: '.founder-copy', start: 'top 78%' } });
    }
    if (finePointer) {
      frame.addEventListener('pointermove', e => {
        const r = frame.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        frame.style.setProperty('--sx', px * 100 + '%'); frame.style.setProperty('--sy', py * 100 + '%');
        gsap.to(frame, { rotationY: (px - 0.5) * 10, rotationX: -(py - 0.5) * 10, transformPerspective: 1100, duration: 0.6, ease: 'power3.out' });
      });
      frame.addEventListener('pointerleave', () => gsap.to(frame, { rotationX: 0, rotationY: 0, duration: 1, ease: 'elastic.out(1, .5)' }));
    }
  })();

  /* ---------- Founder portrait: grey halftone dots that swell near the pointer ---------- */
  (function founderDots() {
    const cv = $('#fpDots'); if (!cv) return;
    const ctx = cv.getContext('2d'), img = new Image();
    let cells = [], W = 0, H = 0, mx = -1e4, my = -1e4, reveal = reduced ? 1 : 0, raf = 0, ready = false;
    function layout() {
      const r = cv.getBoundingClientRect(); W = r.width; H = r.height; if (!W || !img.width) return;
      const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // fill the frame edge to edge (cover), head near the top
      const s = Math.max(W / img.width, H / img.height), iw = img.width * s, ih = img.height * s, ox = (W - iw) / 2, oy = H * 0.03;
      const step = W < 420 ? 3.4 : 4, cols = Math.ceil(iw / step), rows = Math.ceil(ih / step);
      const off = document.createElement('canvas'); off.width = cols; off.height = rows;
      const o = off.getContext('2d'); o.drawImage(img, 0, 0, cols, rows);
      const d = o.getImageData(0, 0, cols, rows).data;
      cells = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const k = (y * cols + x) * 4, a = d[k + 3] / 255; if (a < 0.12 || oy + y * step > H + step) continue;
        const l = d[k] / 255;
        cells.push({ x: ox + x * step + (y % 2 ? step / 2 : 0), y: oy + y * step, r: step * 0.58 * (0.08 + 0.92 * l) * Math.min(1, a * 1.25), l });
      }
      ready = true; ask();
    }
    function draw() {
      raf = 0; ctx.clearRect(0, 0, W, H);
      const R = 95, edge = reveal * (H + 260);
      let moving = false;
      for (const c of cells) {
        const f = Math.min(1, Math.max(0, (edge - (H - c.y)) / 260)); if (!f) continue;
        const dx = c.x - mx, dy = c.y - my, dd = dx * dx + dy * dy, b = dd < R * R ? 1 - Math.sqrt(dd) / R : 0;
        const v = Math.min(255, Math.round(70 + c.l * 175 + b * 40));
        ctx.fillStyle = `rgb(${v},${v},${v + 6})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r * f * (1 + b * 0.7), 0, 6.283); ctx.fill();
      }
      if (reveal < 1) moving = true;
      if (moving) ask();
    }
    function ask() { if (!raf && ready) raf = requestAnimationFrame(draw); }
    img.onload = layout; img.src = 'assets/founder.png';
    onWidthResize(layout);
    if (finePointer) {
      cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; ask(); });
      cv.addEventListener('pointerleave', () => { mx = my = -1e4; ask(); });
    }
    if (!reduced) ScrollTrigger.create({ trigger: cv, start: 'top 80%', once: true, onEnter: () => gsap.to({}, { duration: 2, onUpdate() { reveal = this.progress(); ask(); } }) });
  })();

  /* ---------- A few white grains drift across the whole site and shy away from the pointer ---------- */
  /* ---------- Plan tiles: mini analytics dashboards (sample figures), in DOM order ---------- */
  (function planViz() {
    const tiles = $$('.plan-tile'); if (!tiles.length) return;
    const D = [
      { t: 'Clicks · 28 days', v: '1.2k', d: '+86%', line: [[4, 5, 4, 7, 6, 9, 8, 12, 11, 15, 14, 19, 22, 26], [10, 12, 11, 14, 15, 17, 16, 20, 22, 23, 25, 27, 29, 31]] },
      { t: 'Core Web Vitals', v: 'Good', rows: [['LCP', 88, '1.2s'], ['INP', 92, '96ms'], ['CLS', 96, '0.02']] },
      { t: 'Load time', v: '−75%', rows: [['Before', 100, '4.8s'], ['After', 25, '1.2s']] },
      { t: 'Impressions', v: '48.6k', d: '+212%', line: [[3, 4, 4, 6, 5, 8, 10, 9, 13, 16, 18, 22, 27, 31]] },
      { t: 'AI citations', v: '37', d: '+29', bars: [2, 3, 3, 5, 6, 8, 9, 12, 14, 17] },
      { t: 'Ranking keywords', v: '140', rows: [['Top 3', 24, '18'], ['4–10', 61, '46'], ['11–20', 100, '76']] },
      { t: 'Reel views', v: '48k', d: '+3.1×', bars: [6, 9, 7, 12, 10, 18, 14, 22, 48] },
      { t: 'Authority score', v: '38', d: '+17', ring: 38 },
      { t: 'ROAS', v: '4.2×', d: '+1.6', line: [[12, 11, 14, 13, 16, 18, 17, 21, 23, 22, 26, 29]] },
      { t: 'Avg. CTR', v: '4.6%', d: '+18%', line: [[14, 15, 13, 16, 17, 16, 19, 20, 19, 22, 24, 25]] },
      { t: 'Q2 progress', v: '62%', rows: [['Content', 80, '12/15'], ['Links', 60, '64'], ['Reviews', 45, '120']] },
      { t: 'Organic traffic', v: '+340%', line: [[3, 3, 4, 5, 5, 7, 8, 10, 12, 15, 19, 24, 30]] }
    ];
    const path = (s, max) => s.map((v, i) => `${(i / (s.length - 1) * 100).toFixed(1)},${(32 - v / max * 28).toFixed(1)}`).join(' L');
    const chart = c => {
      if (c.line) {
        const max = Math.max(...c.line.flat());
        return `<svg class="pv-line" viewBox="0 0 100 34" preserveAspectRatio="none"><defs><linearGradient id="pvg${c.i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff3b30" stop-opacity=".35"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></linearGradient></defs>` +
          `<path d="M${path(c.line[0], max)} L100,34 L0,34Z" fill="url(#pvg${c.i})"/>` +
          c.line.map((s, k) => `<path d="M${path(s, max)}" fill="none" stroke="${k ? 'rgba(237,237,234,.55)' : '#ff4a3d'}" stroke-width="1.4" stroke-linejoin="round"/>`).join('') + '</svg>';
      }
      if (c.bars) {
        const max = Math.max(...c.bars), w = 100 / c.bars.length;
        return `<svg class="pv-bars" viewBox="0 0 100 34" preserveAspectRatio="none">` + c.bars.map((v, i) => {
          const h = Math.max(2, v / max * 32);
          return `<rect x="${(i * w + w * 0.18).toFixed(1)}" y="${(34 - h).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="1" style="transition-delay:${i * 60}ms" fill="${i === c.bars.length - 1 ? '#ff4a3d' : 'rgba(237,237,234,.35)'}"/>`;
        }).join('') + '</svg>';
      }
      if (c.ring) return `<svg class="pv-ring" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" class="bg"/><circle cx="20" cy="20" r="16" class="fg" pathLength="100" style="--v:${c.ring}"/></svg>`;
      return '<ul class="pv-rows">' + c.rows.map(([l, p, v], i) => `<li><span>${l}</span><i><b style="--w:${p}%;transition-delay:${i * 120}ms"></b></i><em>${v}</em></li>`).join('') + '</ul>';
    };
    tiles.forEach((tile, i) => {
      const c = D[i]; if (!c) return; c.i = i;
      tile.classList.add('has-viz'); if (c.ring) tile.classList.add('is-ring');
      tile.insertAdjacentHTML('afterbegin', `<div class="pv" aria-hidden="true"><div class="pv-head"><span>${c.t}</span><b>${c.v}${c.d ? `<em>${c.d}</em>` : ''}</b></div>${chart(c)}</div>`);
    });
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('pv-on'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
    tiles.forEach(t => io.observe(t));
  })();

  /* ---------- Site-wide layered strands: a faint echo of the loader, drifting with scroll ---------- */
  (function siteStrands() {
    const cv = document.getElementById('strands'); if (!cv) return;
    const ctx = cv.getContext('2d');
    let W, H, CH, total, drawn, ridges, raf = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const crest = (r, x) => { const u = x / W; return CH * (r.base - r.a * Math.sin(u * Math.PI * r.f + r.p) - r.b * Math.sin(u * Math.PI * r.f2 + r.p2)); };
    const slope = (r, x) => (crest(r, x + 4) - crest(r, x - 4)) / 8;
    // desktop: the canvas is taller than the screen so the layers can slide up as the page scrolls.
    // phones: a still, screen-sized layer (moving it from script would lag behind the finger).
    let slide = true, maxScroll = 1;
    function setup() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25), mob = innerWidth < 861;
      slide = !mob && !reduced;
      W = innerWidth; H = mob ? Math.max(innerHeight, screen.height || 0) : innerHeight; CH = Math.round(H * (slide ? 1.6 : 1));
      cv.width = W * dpr; cv.height = CH * dpr; cv.style.height = CH + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, CH);
      ridges = [
        { base: 0.36, a: 0.08, f: 1.1, p: 2.1, b: 0.03, f2: 3.1, p2: 0.4, gain: 0.5 },
        { base: 0.62, a: 0.09, f: 1.4, p: 0.6, b: 0.035, f2: 3.8, p2: 1.7, gain: 0.75 },
        { base: 0.88, a: 0.07, f: 1.7, p: 3.3, b: 0.03, f2: 4.4, p2: 2.2, gain: 1.0 }
      ];
      total = mob ? 3500 : 9000; drawn = 0;
    }
    function light(x, y) {
      let L = 0.12 + 0.06 * Math.sin(x * 0.006 + y * 0.004), layer = -1;
      ridges.forEach((r, i) => {
        const d = y - crest(r, x);
        if (d >= 0) { L = r.gain * (0.2 + 0.8 * Math.exp(-d / (CH * 0.1))); layer = i; }
        else if (d > -CH * 0.04) L *= 0.3 + 0.7 * (-d / (CH * 0.04));
      });
      return { L: Math.max(0, Math.min(1, L)), layer };
    }
    function strand() {
      let x = rnd(-20, W + 20), y;
      if (Math.random() < 0.6) { const r = ridges[(Math.random() * 3) | 0]; y = crest(r, x) + rnd(-3, CH * 0.03); } else y = rnd(-20, CH + 20);
      const { L, layer } = light(x, y), len = rnd(50, 170), step = 4, sl = layer >= 0 ? slope(ridges[layer], x) : 0;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < len; s += step) {
        const a = Math.PI / 2 + Math.atan(sl) * 0.9 + 0.42 * Math.sin(x * 0.0035 + y * 0.0026) + 0.14 * Math.sin(y * 0.009 - x * 0.002);
        x += Math.cos(a) * step; y += Math.sin(a) * step; ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${Math.round(80 + 175 * L)},${Math.round(12 + 80 * Math.pow(L, 1.6))},${Math.round(8 + 30 * L)},${(0.05 + 0.16 * L).toFixed(3)})`;
      ctx.lineWidth = rnd(0.5, 1); ctx.stroke();
    }
    // draw in small batches when the browser is idle so scrolling never stutters
    function grow() {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 300 && drawn < total; i++, drawn++) strand();
      if (drawn < total) { raf = requestAnimationFrame(grow); return; }
      // fade the top of the layer out inside the canvas itself (a CSS mask on a moving layer is costly to redraw)
      ctx.globalCompositeOperation = 'destination-out';
      const g = ctx.createLinearGradient(0, 0, 0, CH * 0.22);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, CH * 0.22);
      ctx.globalCompositeOperation = 'source-over';
    }
    let lastT = '';
    function place() {
      if (!slide) return;
      const tr = `translate3d(0, ${(-(scrollY / maxScroll) * (CH - H)).toFixed(0)}px, 0)`;
      if (tr !== lastT) { lastT = tr; cv.style.transform = tr; }
    }
    const measure = () => { maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight); place(); };
    function start() { cancelAnimationFrame(raf); setup(); cv.style.transform = ''; lastT = ''; measure(); raf = requestAnimationFrame(grow); }
    start();
    addEventListener('scroll', place, { passive: true });
    ScrollTrigger.addEventListener('refresh', measure);
    let rw = innerWidth, t;
    addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(t); t = setTimeout(start, 250); });
  })();

  (function grains() {
    const cv = document.createElement('canvas'); cv.id = 'grains'; cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    const ctx = cv.getContext('2d');
    let W, H, dpr, pts = [];
    const mouse = { x: -9999, y: -9999 };
    function size() {
      W = innerWidth; H = innerHeight;
      dpr = Math.min(devicePixelRatio || 1, W < 861 ? 1 : 1.5);
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < 861 ? 22 : 70;
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H, ox: 0, oy: 0,
        vx: (Math.random() - 0.5) * 0.12, vy: -0.05 - Math.random() * 0.15,
        r: 0.6 + Math.random() * 1.4, a: 0.18 + Math.random() * 0.45, ph: Math.random() * 6.28,
        z: 0.2 + Math.random() * 0.8   // depth: nearer grains move more with scroll
      }));
    }
    let lastY = scrollY;
    function frame(t) {
      if (document.hidden) return;
      const dy = scrollY - lastY; lastY = scrollY;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy - dy * p.z * 0.25;
        if (p.y < -10) p.y += H + 20; else if (p.y > H + 10) p.y -= H + 20;
        if (p.x < -10) p.x += W + 20; else if (p.x > W + 10) p.x -= W + 20;
        // push away from the pointer, then ease back
        const ddx = p.x + p.ox - mouse.x, ddy = p.y + p.oy - mouse.y, d2 = ddx * ddx + ddy * ddy, R = 140;
        let glow = 0;
        if (d2 < R * R) { const d = Math.sqrt(d2) || 1, f = (1 - d / R); p.ox += ddx / d * f * 3; p.oy += ddy / d * f * 3; glow = f; }
        p.ox *= 0.94; p.oy *= 0.94;
        const tw = 0.75 + Math.sin(t * 0.0015 + p.ph) * 0.25;
        ctx.globalAlpha = Math.min(1, p.a * tw + glow * 0.6);
        ctx.beginPath(); ctx.arc(p.x + p.ox, p.y + p.oy, p.r * (1 + glow * 0.8), 0, 6.283); ctx.fill();
      }
    }
    size();
    onWidthResize(size);
    if (finePointer) {
      addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
      document.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
    }
    if (reduced) frame(0); else gsap.ticker.add(() => frame(performance.now()));
  })();

  /* ---------- Contact ---------- */
  const form = $('#contactForm'), status = $('#formStatus');
  if (form) {
  gsap.from('.contact-form, .contact-side', { y: 60, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: 0.15, scrollTrigger: { trigger: '.contact-grid', start: 'top 85%' } });

  // "Add to brief" on the services page arrives as ?brief=SEO: tick that service
  const brief = new URLSearchParams(location.search).get('brief');
  if (brief) $$('#briefChips input').forEach(i => { if (i.value === brief) i.checked = true; });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = form.name.value.trim(), email = form.email.value.trim();
    $$('.field', form).forEach(f => f.classList.remove('err'));
    let ok = true;
    if (!name) { form.name.parentElement.classList.add('err'); ok = false; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { form.email.parentElement.classList.add('err'); ok = false; }
    if (!ok) { status.textContent = 'Please add your name and a valid email.'; gsap.fromTo(form, { x: -8 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, .3)' }); return; }
    const services = $$('input[name="services"]:checked', form).map(i => i.value).join(', ') || 'Not specified';
    const body = `Name: ${name}\nEmail: ${email}\nWebsite: ${form.website.value}\nServices: ${services}\n\n${form.message.value}`;
    const to = $('#contactEmail').textContent.trim();
    location.href = `mailto:${to}?subject=${encodeURIComponent('New project enquiry — ' + name)}&body=${encodeURIComponent(body)}`;
    status.textContent = 'Thanks! Your email app should open with the enquiry ready to send.';
  });
  }

  // "Add to brief" buttons: show a tick before the page changes
  $$('[data-brief]').forEach(b => b.addEventListener('click', () => { b.innerHTML = '✓ Added to brief'; }));

  /* ---------- Footer word 3D rise ---------- */
  gsap.fromTo('#footerWord', { rotationX: 75, yPercent: 40, opacity: 0.2 }, { rotationX: 0, yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });

  /* ---------- Footer wordmark: ember glow follows the pointer ---------- */
  (function footerGlow() {
    const word = $('#footerWord'); if (!word) return;
    const spans = $$('span', word), glow = $('.footer-glow', word), foot = $('.footer');
    const st = { x: innerWidth / 2, y: 0, r: 0 }, to = { x: innerWidth / 2, y: 0, r: 0 };
    let running = false, auto = !finePointer;
    const paint = () => {
      st.x += (to.x - st.x) * 0.12; st.y += (to.y - st.y) * 0.12; st.r += (to.r - st.r) * 0.08;
      const R = st.r * Math.max(innerWidth, 600) * 0.19;
      foot.style.setProperty('--gr', R.toFixed(1) + 'px');
      spans.forEach(s => {
        const b = s.getBoundingClientRect();
        s.style.setProperty('--gx', (st.x - b.left).toFixed(1) + 'px');
        s.style.setProperty('--gy', (st.y - b.top).toFixed(1) + 'px');
      });
      const wb = word.getBoundingClientRect();
      glow.style.left = (st.x - wb.left) + 'px'; glow.style.top = (st.y - wb.top) + 'px'; glow.style.opacity = st.r * 0.9;
    };
    const tick = () => { paint(); };
    const start = () => { if (!running) { running = true; gsap.ticker.add(tick); } };
    const stop = () => { if (running) { running = false; gsap.ticker.remove(tick); } };
    ScrollTrigger.create({ trigger: foot, start: 'top bottom', end: 'bottom top', onToggle: self => self.isActive ? start() : stop() });
    if (!auto) {
      foot.addEventListener('pointermove', e => { to.x = e.clientX; to.y = e.clientY; to.r = 1; if (st.r < 0.02) { st.x = e.clientX; st.y = e.clientY; } });
      foot.addEventListener('pointerleave', () => { to.r = 0; });
    } else {
      // touch screens: a slow ember sweeps across the letters
      const sw = { p: 0 };
      gsap.to(sw, { p: 1, duration: 6, ease: 'sine.inOut', repeat: -1, yoyo: true, onUpdate: () => {
        const b = word.getBoundingClientRect();
        to.x = b.left + b.width * (0.1 + sw.p * 0.8); to.y = b.top + b.height * (0.3 + Math.sin(sw.p * Math.PI * 2) * 0.25); to.r = reduced ? 0.8 : 1;
      } });
    }
  })();

  // Mobile stats counters (when not triggered by intro)
  $$('.hero-stats-mobile [data-count]').forEach((el, i) => ScrollTrigger.create({ trigger: el, start: 'top 95%', once: true, onEnter: () => { if (!document.body.classList.contains('is-loading')) runCount(el, i * 0.1); } }));

  /* =========================================================
     Nav, rail, anchors, cursor, magnetic
     ========================================================= */
  const nav = $('#nav');
  let lastY = 0;
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate: () => {
      const y = scrollY;
      nav.classList.toggle('scrolled', y > 40);
      nav.classList.toggle('hide', y > lastY && y > innerHeight * 0.8 && !$('#mobileMenu').classList.contains('open'));
      lastY = y;
    }
  });

  const railLinks = $$('#rail a');
  $$('[data-section]').forEach(sec => {
    ScrollTrigger.create({
      trigger: sec, start: 'top 50%', end: 'bottom 50%', refreshPriority: -1,
      onToggle: self => { if (self.isActive) railLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + sec.id)); }
    });
  });
  railLinks[0]?.classList.add('active');

  const burger = $('#burger'), menu = $('#mobileMenu');
  burger.addEventListener('click', () => {
    const open = !menu.classList.contains('open');
    menu.classList.toggle('open', open); burger.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open);
    if (lenis) open ? lenis.stop() : lenis.start();
  });

  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const target = $(id);
    if (!target) return;
    e.preventDefault();
    if (menu.classList.contains('open')) { menu.classList.remove('open'); burger.classList.remove('open'); burger.setAttribute('aria-expanded', false); lenis && lenis.start(); }
    scrollTo(target);
  }));

  if (finePointer && !reduced) {
    document.body.classList.add('has-cursor');
    const ring = $('#cursor'), dot = $('#cursorDot'), lab = $('#cursorLabel');
    // ring and dot move together, straight from the pointer event (no trailing, no waiting for the next frame)
    const place = (x, y) => { const tr = `translate3d(${x}px, ${y}px, 0)`; ring.style.transform = tr; dot.style.transform = tr; };
    addEventListener('pointermove', e => place(e.clientX, e.clientY), { passive: true });
    let overCard = false, overUI = false, lastHint = 0;
    gsap.ticker.add(() => {
      // over the 3D flower: offer the bloom toggle (checked a few times a second, it doesn't need every frame)
      const now = performance.now(); if (now - lastHint < 120) return; lastHint = now;
      const flowerHint = !overCard && !overUI && GL.isOverFlower();
      const label = overCard ? 'Flip' : flowerHint ? (GL.isClosed() ? 'Bloom' : 'Close') : '';
      if (lab.textContent !== label) lab.textContent = label;
      ring.classList.toggle('has-label', !!label);
    });
    document.addEventListener('pointerover', e => {
      overCard = !!e.target.closest('.card3d');
      overUI = !!e.target.closest('a, button, summary, label, input, textarea, .sig-phone, .faq-card, .contact-form');
      ring.classList.toggle('is-hover', overUI && !overCard);
    });
    document.addEventListener('pointerleave', () => { ring.style.opacity = 0; dot.style.opacity = 0; });
    document.addEventListener('pointerenter', () => { ring.style.opacity = ''; dot.style.opacity = ''; });

    $$('.magnetic').forEach(el => {
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.3, y: (e.clientY - r.top - r.height / 2) * 0.4, duration: 0.5, ease: 'power3.out' });
      });
      el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: 1, ease: 'elastic.out(1, .4)' }));
    });
  }

  /* ---------- One crimson line flowing down the whole page, drawn as you scroll ---------- */
  (function flowLine() {
    const svg = $('#flowLine'); if (!svg) return;
    // phones: no line. Redrawing a page-tall masked path on every scroll step is what made them stutter.
    if (isMob()) { svg.style.display = 'none'; return; }
    const main = svg.parentElement, path = $('.flow-path', svg), ghost = $('.flow-ghost', svg), head = $('.flow-head', svg);
    let len = 1, table = [];

    function build() {
      const W = main.clientWidth, H = main.scrollHeight, vh = innerHeight, mob = innerWidth < 861;
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      // where the hero bloom sits (measured from the 3D scene once it has opened)
      const top = main.getBoundingClientRect().top + scrollY;
      const hh = GL.heroHead || (mob ? { x: W * 0.5, y: vh * 0.2, r: W * 0.3 } : { x: W * 0.72, y: vh * 0.48, r: W * 0.17 });
      const hx = hh.x, hy = hh.y - top, r = hh.r;
      const sx = W * (mob ? 0.14 : 0.13);
      // the line sinks into the bloom, runs hidden down the stem, and leaves from its tip
      const ex = hx, ey = mob ? vh * 0.98 : Math.min(hy + r * 1.75, vh);
      let d = `M${sx},-10 C${sx},${hy * 0.8} ${hx - (hx - sx) * 0.6},${hy} ${hx},${hy} L${ex},${ey}`;
      // keep the curve maths too: measuring a long SVG path in the browser is very slow
      const segs = [[[sx, -10], [sx, hy * 0.8], [hx - (hx - sx) * 0.6, hy], [hx, hy]], [[hx, hy], [hx, hy], [ex, ey], [ex, ey]]];
      // then long, even S-curves from side to side down the rest of the page
      let px = ex, py = ey, i = 0;
      const step = vh * (mob ? 0.85 : 1.05);
      while (py < H - vh * 0.25) {
        const ny = Math.min(py + step, H - 10);
        const nx = W * ((i % 2 ? 0.86 : 0.12) + Math.sin(i * 1.7) * 0.03);
        const k = (ny - py) * 0.55;
        d += ` C${px},${py + k} ${nx},${ny - k} ${nx},${ny}`;
        segs.push([[px, py], [px, py + k], [nx, ny - k], [nx, ny]]);
        px = nx; py = ny; i++;
      }
      path.setAttribute('d', d); ghost.setAttribute('d', d);
      // soft hole around the flower head and stem, so the line melts into it
      const hole = $('#flowHole');
      if (hole) {
        const t0 = hy - r * 1.05, t1 = ey + vh * 0.02;
        hole.setAttribute('cx', hx); hole.setAttribute('cy', (t0 + t1) / 2);
        hole.setAttribute('rx', r * 1.1); hole.setAttribute('ry', (t1 - t0) / 2);
        $('#flowMaskRect').setAttribute('width', W); $('#flowMaskRect').setAttribute('height', H);
      }
      shadeText(W, H);
      // sample each curve: rows are [length so far, x, y]
      table = [[0, sx, -10]]; let acc = 0, lx = sx, ly = -10;
      for (const [a, b, c, e] of segs) for (let j = 1; j <= 48; j++) {
        const t = j / 48, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
        const x = w0 * a[0] + w1 * b[0] + w2 * c[0] + w3 * e[0], y = w0 * a[1] + w1 * b[1] + w2 * c[1] + w3 * e[1];
        acc += Math.hypot(x - lx, y - ly); lx = x; ly = y; table.push([acc, x, y]);
      }
      len = acc;
      path.style.strokeDasharray = len + 2;
      update();
    }

    /* The line steps aside for reading: it is cut out of the services slider,
       softened over pinned sections, and dimmed wherever it crosses text. */
    const NS = 'http://www.w3.org/2000/svg';
    const mask = $('#flowMask'), holeEl = $('#flowHole');
    function mk(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
    if (mask && !$('#flowCutGrad')) {
      const defs = svg.querySelector('defs') || svg.insertBefore(mk('defs', {}), svg.firstChild);
      // fades to fully hidden, then back, across the cut region
      const g = mk('linearGradient', { id: 'flowCutGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
      [['0', '#fff'], ['.07', '#000'], ['.93', '#000'], ['1', '#fff']].forEach(([o, c]) => g.appendChild(mk('stop', { offset: o, 'stop-color': c })));
      const d = mk('linearGradient', { id: 'flowDimGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
      [['0', '#fff'], ['.1', '#5c5c5c'], ['.9', '#5c5c5c'], ['1', '#fff']].forEach(([o, c]) => d.appendChild(mk('stop', { offset: o, 'stop-color': c })));
      defs.append(g, d);
    }
    function shadeText(W, H) {
      if (!mask) return;
      $$('.fl-shade', mask).forEach(e => e.remove());
      const sr = svg.getBoundingClientRect();
      const add = el => { el.setAttribute('class', 'fl-shade'); mask.insertBefore(el, holeEl); };
      // services: no line at all; pinned signal and strategy: softened throughout
      [['#services', 'flowCutGrad'], ['#signal', 'flowDimGrad'], ['#strategy', 'flowCutGrad']].forEach(([sel, grad]) => {
        const sec = $(sel); if (!sec) return;
        const box = sec.closest('.pin-spacer') || sec, r = box.getBoundingClientRect(), pad = grad === 'flowCutGrad' ? 220 : 160;
        add(mk('rect', { x: 0, y: r.top - sr.top - pad, width: W, height: r.height + pad * 2, fill: `url(#${grad})` }));
      });
      // the contact form box: no line over it at all (measured without its entrance offset)
      $$('.contact-form, .contact-side, #fpFrame, .ex-card').forEach(cf => {
        const r = cf.getBoundingClientRect(), dy = parseFloat(gsap.getProperty(cf, 'y')) || 0, p = 30;
        add(mk('rect', { x: r.left - sr.left - p, y: r.top - dy - sr.top - p, width: r.width + p * 2, height: r.height + p * 2, rx: 40, fill: '#000' }));
      });
      // every block of text elsewhere dims the line passing behind it
      $$('main h1, main h2, main h3, main h4, main p, main blockquote, main li, main .label, main .plan-wk, main .score-num').forEach(el => {
        if (el.closest('.pin-spacer, #services, #signal, #strategy, .plan-card, .contact-form')) return;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
        add(mk('rect', { x: r.left - sr.left - 18, y: r.top - sr.top - 30, width: r.width + 36, height: r.height + 60, rx: 18, fill: '#4a4a4a' }));
      });
    }

    // draw the line down to just below the middle of the screen (once per frame at most)
    let queued = false, lastRow = null;
    function update() {
      queued = false;
      if (!table.length) return;
      const target = scrollY - main.offsetTop + innerHeight * 0.62;
      let row = table[table.length - 1];
      if (!reduced) { // first sample below the target, by halving
        let lo = 0, hi = table.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (table[m][2] > target) hi = m; else lo = m + 1; }
        if (table[lo][2] > target) row = table[lo];
      }
      if (row === lastRow) return; lastRow = row;
      path.style.strokeDashoffset = len + 2 - row[0];
      head.setAttribute('cx', row[1]); head.setAttribute('cy', row[2]);
    }

    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    ScrollTrigger.addEventListener('refresh', () => { lastRow = null; build(); });
    addEventListener('heroflower', build);
    build();
  })();

  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
