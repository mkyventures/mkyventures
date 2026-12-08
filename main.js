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
  splitWords(aboutEl, word => { const s = document.createElement('span'); s.className = 'aw'; s.textContent = word; return s; });

  gsap.set('[data-split] .wi', { yPercent: 115, rotationX: -85, opacity: 0 });

  function revealSplit(el, delay = 0) {
    return gsap.to($$('.wi', el), { yPercent: 0, rotationX: 0, opacity: 1, duration: 1.2, ease: 'expo.out', stagger: 0.045, delay });
  }

  /* =========================================================
     WebGL — morphing data-orb that travels through the page
     ========================================================= */
  const GL = { ok: false, intro: { s: 0 }, fade: { v: 1 }, back: 0 };
  (function initGL() {
    if (!window.THREE) return;
    const THREE = window.THREE;
    const canvas = $('#gl');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 860 ? 1.5 : 1.75));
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

    const uniforms = {
      uTime: { value: 0 }, uDistort: { value: 0.32 }, uFreq: { value: 0.75 },
      uOpacity: { value: 1 }, uMouse: { value: new THREE.Vector2() },
      uSteel: { value: new THREE.Color('#B8B8B8') }, uCrimson: { value: new THREE.Color('#FFFFFF') }, uDark: { value: new THREE.Color('#050506') }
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
          n += dot(normalize(p).xy, uMouse)*0.18;
          return n*uDistort;
        }
        vec3 disp(vec3 p){ return p + normalize(p)*f(p); }
        void main(){
          vec3 n = normalize(position);
          vec3 t = abs(n.y) > 0.99 ? normalize(cross(n, vec3(1.0,0.0,0.0))) : normalize(cross(n, vec3(0.0,1.0,0.0)));
          vec3 b = cross(n, t);
          float e = 0.012;
          vec3 c = disp(position);
          vec3 pa = disp(position + t*e);
          vec3 pb = disp(position + b*e);
          vec3 nn = normalize(cross(pa - c, pb - c));
          vD = f(position);
          vPos = position;
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          vN = normalize(normalMatrix * nn);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uSteel, uCrimson, uDark; uniform float uOpacity, uTime;
        varying vec3 vN; varying vec3 vView; varying float vD; varying vec3 vPos;
        void main(){
          float ndv = max(dot(vN, vView), 0.0);
          float fres = pow(1.0 - ndv, 2.4);
          vec3 L1 = normalize(vec3(-0.6, 0.8, 0.7));
          vec3 L2 = normalize(vec3(0.9, -0.3, 0.4));
          float d1 = max(dot(vN, L1), 0.0);
          float d2 = max(dot(vN, L2), 0.0);
          vec3 H = normalize(L1 + vView);
          float spec = pow(max(dot(vN, H), 0.0), 60.0);
          float band = pow(sin(vD*22.0 + vPos.y*3.0 + uTime*0.6)*0.5+0.5, 10.0);
          vec3 col = mix(uDark, uSteel, 0.04 + d1*0.38);
          col += uSteel * d2 * 0.22;
          col += uCrimson * band * 0.16;
          col += uCrimson * fres * 0.95;
          col += uCrimson * spec * 0.85;
          col = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
          gl_FragColor = vec4(col, uOpacity);
        }`
    });

    const group = new THREE.Group();       // position/scale driven by scroll
    const spin = new THREE.Group();        // slow mouse/idle rotation
    group.add(spin); scene.add(group);

    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, innerWidth < 860 ? 28 : 48), blobMat);
    spin.add(blob);

    // Data shell — wire points around the orb
    const shellGeo = new THREE.IcosahedronGeometry(2.15, 5);
    const shell = new THREE.Points(shellGeo, new THREE.PointsMaterial({ color: 0x0D0E11, size: 0.018, transparent: true, opacity: 0.45, depthWrite: false }));
    spin.add(shell);

    // Orbit rings
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x0D0E11, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.006, 6, 220), ringMat);
    ring.rotation.set(1.2, 0.3, 0);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.004, 6, 220), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.7 }));
    ring2.rotation.set(-1.0, -0.5, 0.4);
    group.add(ring, ring2);
    const sat = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 16), new THREE.MeshBasicMaterial({ color: 0x0D0E11 }));
    group.add(sat);

    // Ambient particles
    const P = innerWidth < 860 ? 600 : 1400;
    const pos = new Float32Array(P * 3);
    for (let i = 0; i < P; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 3;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0x0D0E11, size: 0.028, transparent: true, opacity: 0.4, depthWrite: false }));
    scene.add(particles);
    const rpos = new Float32Array(90 * 3);
    for (let i = 0; i < 90; i++) { rpos[i * 3] = (Math.random() - 0.5) * 22; rpos[i * 3 + 1] = (Math.random() - 0.5) * 14; rpos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 2; }
    const rGeo = new THREE.BufferGeometry(); rGeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
    const redParticles = new THREE.Points(rGeo, new THREE.PointsMaterial({ color: 0xFFFFFF, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false }));
    scene.add(redParticles);

    /* ---- Scroll keyframes per section ---- */
    const STATES = {
      desktop: {
        hero:     { x: 0.36, y: 0.00, s: 0.90, d: 0.24, o: 1.00 },
        signal:   { x: -0.62, y: 0.02, s: 0.60, d: 0.32, o: 1.00 },
        about:    { x: -0.62, y: 0.25, s: 0.62, d: 0.48, o: 0.85 },
        services: { x: 0.70, y: 0.62, s: 0.42, d: 0.26, o: 0.45 },
        strategy: { x: 0.00, y: 0.05, s: 0.70, d: 0.55, o: 0.55 },
        faq:      { x: 0.08, y: 0.00, s: 2.10, d: 0.55, o: 1.00 },
        contact:  { x: 0.80, y: -0.50, s: 0.70, d: 0.50, o: 0.55 }
      },
      mobile: {
        hero:     { x: 0.00, y: 0.44, s: 0.60, d: 0.26, o: 1.00 },
        signal:   { x: 0.80, y: 0.72, s: 0.30, d: 0.32, o: 0.70 },
        about:    { x: 0.95, y: -0.80, s: 0.32, d: 0.45, o: 0.40 },
        services: { x: -0.95, y: -0.80, s: 0.30, d: 0.26, o: 0.35 },
        strategy: { x: 0.00, y: 0.10, s: 0.45, d: 0.55, o: 0.45 },
        faq:      { x: 0.00, y: 0.00, s: 1.50, d: 0.55, o: 1.00 },
        contact:  { x: 0.95, y: -0.80, s: 0.32, d: 0.50, o: 0.40 }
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

    const cur = { x: 0.36, y: 0, s: 0.9, d: 0.24, o: 1 };
    const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = -(e.clientY / innerHeight) * 2 + 1; }, { passive: true });

    function resize() {
      const w = innerWidth, h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    addEventListener('resize', resize); resize();

    /* ---- Hero annotations (zensciences-style data labels) ---- */
    const ANNOS = [
      { dir: [0.15, 0.95, 0.35], off: [-150, -90], count: 120, suffix: '+', label: 'websites launched' },
      { dir: [0.85, 0.55, 0.35], off: [130, -95], count: 3.4, dec: 1, suffix: '×', label: 'avg. organic traffic' },
      { dir: [0.95, -0.25, 0.3], off: [135, 60], count: 42, prefix: '+', suffix: '%', label: 'avg. conversion lift', red: true },
      { dir: [0.25, -0.95, 0.3], off: [90, 95], count: 18, suffix: 'M', label: 'social impressions' },
      { dir: [-0.75, -0.6, 0.45], off: [-170, 80], count: 260, prefix: '+', suffix: '%', label: 'AI search citations', red: true },
      { dir: [-0.95, 0.3, 0.3], off: [-150, -10], count: 98, suffix: '/100', label: 'avg. PageSpeed' }
    ];
    const TINY = Array.from({ length: 11 }, (_, i) => {
      const th = i * 2.399963, y = 1 - (i / 10) * 2, r = Math.sqrt(1 - y * y);
      return { dir: [Math.cos(th) * r, y * 0.95, Math.abs(Math.sin(th) * r) + 0.15], base: 10 + Math.random() * 190, boxed: i % 3 === 0 };
    });
    const annosEl = $('#annos'), svg = $('#annoLines');
    const NS = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.appendChild(n); return n; };
    ANNOS.forEach(a => {
      a.v = new THREE.Vector3(...a.dir).normalize().multiplyScalar(1.62);
      a.line = make('line'); a.dot = make('circle', { r: 3, class: a.red ? 'red' : '' });
      a.el = document.createElement('div'); a.el.className = 'anno';
      a.el.innerHTML = `<div class="anno-box ${a.red ? 'red' : ''}"><b data-count="${a.count}" data-dec="${a.dec || 0}" data-prefix="${a.prefix || ''}" data-suffix="${a.suffix || ''}">0</b><small>${a.label}</small></div>`;
      annosEl.appendChild(a.el);
    });
    TINY.forEach(t => {
      t.v = new THREE.Vector3(...t.dir).normalize().multiplyScalar(1.58);
      t.dot = make('circle', { r: 2 });
      t.el = document.createElement('div'); t.el.className = 'anno';
      t.el.innerHTML = `<span class="anno-tiny ${t.boxed ? 'boxed' : ''}">${t.base.toFixed(2)}</span>`;
      t.txt = t.el.firstChild;
      annosEl.appendChild(t.el);
    });
    setInterval(() => {
      TINY.forEach(t => { if (Math.random() < 0.5) { t.base = Math.max(0.1, t.base + (Math.random() - 0.5) * 6); t.txt.textContent = t.base.toFixed(2); } });
    }, 900);

    const tmp = new THREE.Vector3();
    function project(v) {
      tmp.copy(v).applyMatrix4(spin.matrixWorld).project(camera);
      return [(tmp.x * 0.5 + 0.5) * innerWidth, (-tmp.y * 0.5 + 0.5) * innerHeight];
    }

    const clock = new THREE.Clock();
    let visible = true;
    document.addEventListener('visibilitychange', () => { visible = !document.hidden; });

    function frame() {
      requestAnimationFrame(frame);
      if (!visible) return;
      const t = clock.getElapsedTime();
      const k = reduced ? 1 : 0.06;
      const tgt = targetState();
      for (const key in cur) cur[key] = lerp(cur[key], tgt[key], k);
      mouse.sx = lerp(mouse.sx, mouse.x, 0.05); mouse.sy = lerp(mouse.sy, mouse.y, 0.05);

      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const halfW = halfH * camera.aspect;
      const intro = GL.intro.s;
      group.position.set(cur.x * halfW, cur.y * halfH + Math.sin(t * 0.6) * 0.06, 0);
      group.scale.setScalar(cur.s * intro);
      uniforms.uDistort.value = cur.d;
      const F = Math.max(GL.fade.v, GL.back);
      uniforms.uOpacity.value = cur.o * F;
      uniforms.uTime.value = reduced ? 0 : t;
      uniforms.uMouse.value.set(mouse.sx, mouse.sy);

      spin.rotation.y = mouse.sx * 0.35 + Math.sin(t * 0.2) * 0.15;
      spin.rotation.x = -mouse.sy * 0.25;
      blob.rotation.y = t * 0.08;
      shell.rotation.y = -t * 0.05; shell.rotation.z = t * 0.02;
      shell.material.opacity = 0.55 * cur.o * F;
      ring.rotation.z = t * 0.15; ring2.rotation.z = -t * 0.1;
      ring.material.opacity = 0.85 * cur.o * F; ring2.material.opacity = 0.45 * cur.o * F; sat.visible = F > 0.05;
      const a = t * 0.6;
      sat.position.set(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0).applyEuler(ring.rotation);

      particles.rotation.y = t * 0.012 + mouse.sx * 0.08;
      particles.rotation.x = mouse.sy * 0.05;
      particles.position.y = scrollY * 0.0012;
      redParticles.rotation.y = -t * 0.02 + mouse.sx * 0.12;
      redParticles.position.y = scrollY * 0.002;

      renderer.render(scene, camera);

      // annotations
      const heroFade = clamp(1 - scrollY / (innerHeight * 0.45), 0, 1) * clamp((intro - 0.6) / 0.4, 0, 1);
      annosEl.style.opacity = heroFade;
      if (heroFade > 0.01 && innerWidth > 1100) {
        scene.updateMatrixWorld();
        ANNOS.forEach(an => {
          const [x, y] = project(an.v);
          const bx = x + an.off[0], by = y + an.off[1];
          an.line.setAttribute('x1', x); an.line.setAttribute('y1', y);
          an.line.setAttribute('x2', bx); an.line.setAttribute('y2', by);
          an.dot.setAttribute('cx', x); an.dot.setAttribute('cy', y);
          an.el.style.transform = `translate(${bx}px, ${by}px)`;
        });
        TINY.forEach(tn => {
          const [x, y] = project(tn.v);
          tn.dot.setAttribute('cx', x); tn.dot.setAttribute('cy', y);
          tn.el.style.transform = `translate(${x}px, ${y}px)`;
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
     Loader (CRZ-style counter + panel wipe)
     ========================================================= */
  function runLoader(done) {
    const loader = $('#loader');
    const countEl = $('#loaderCount'), bar = $('#loaderBar'), cycle = $('#loaderCycle');
    const words = ['Build', 'Rank', 'Convert', 'Grow', 'Repeat'];
    let wi = 0;
    const cyc = setInterval(() => {
      wi = (wi + 1) % words.length;
      gsap.fromTo(cycle, { yPercent: 100 }, { yPercent: 0, duration: 0.5, ease: 'expo.out', onStart: () => { cycle.textContent = words[wi]; } });
    }, 520);

    const p = { v: 0 };
    const tl = gsap.timeline();
    tl.to('.loader-word span', { y: 0, yPercent: 0, rotationX: 0, opacity: 1, duration: 1.1, stagger: 0.08, ease: 'expo.out' }, 0.1)
      .to(p, {
        v: 100, duration: reduced ? 0.4 : 2.6, ease: 'power2.inOut',
        onUpdate: () => { const v = Math.round(p.v); countEl.textContent = String(v).padStart(3, '0'); bar.style.width = v + '%'; }
      }, 0.2)
      .add(() => clearInterval(cyc))
      .to('.loader-word span', { yPercent: -120, rotationX: 70, opacity: 0, duration: 0.7, stagger: 0.05, ease: 'power3.in' }, '+=0.15')
      .to(['.loader-top', '.loader-bottom', '.loader-bar'], { opacity: 0, y: -20, duration: 0.5, ease: 'power2.in' }, '<')
      .to('.loader-panels span', { scaleY: 0, rotationX: -25, duration: 1.1, stagger: 0.07, ease: 'expo.inOut' }, '-=0.1')
      .add(() => done(), '-=0.75')
      .add(() => loader.remove());
  }

  function intro() {
    document.body.classList.remove('is-loading');
    lenis && lenis.start();
    gsap.to(GL.intro, { s: 1, duration: 2.2, ease: 'elastic.out(1, 0.6)' });
    revealSplit($('.hero-title'), 0.1);
    gsap.fromTo('.eyebrow', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' });
    gsap.to('.hero .reveal', { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', stagger: 0.12, delay: 0.5 });
    gsap.fromTo('.ask', { opacity: 0, y: 40, rotationX: -40 }, { opacity: 1, y: 0, rotationX: 0, duration: 1.4, ease: 'expo.out', delay: 0.7 });
    gsap.fromTo('.nav', { yPercent: -100 }, { yPercent: 0, duration: 1.2, ease: 'expo.out', delay: 0.3 });
    gsap.fromTo('.rail a', { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.8, stagger: 0.05, delay: 0.8 });
    $$('.annos [data-count]').forEach((el, i) => runCount(el, 0.9 + i * 0.12));
    if (innerWidth <= 1100) $$('.hero-stats-mobile [data-count]').forEach((el, i) => runCount(el, 0.6 + i * 0.1));
    startTyping();
    ScrollTrigger.refresh();
  }

  if (!GL.ok) GL.intro.s = 1;
  runLoader(intro);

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
    if (el.classList.contains('hero-title')) return;
    ScrollTrigger.create({ trigger: el, start: 'top 85%', once: true, onEnter: () => revealSplit(el) });
  });

  // Generic reveals outside hero
  $$('.reveal').forEach(el => {
    if (el.closest('.hero')) return;
    gsap.to(el, { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  // Hero parallax out (3D tilt away as you scroll)
  // (desktop only: on phones the hero is taller than the screen, so fading it would hide content still being read)
  gsap.matchMedia().add('(min-width: 861px)', () => {
    gsap.to('.hero-copy', { yPercent: -25, rotationX: 18, opacity: 0, transformPerspective: 900, transformOrigin: '50% 0%', ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to('.ask', { y: 80, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: '40% top', end: 'bottom top', scrub: true } });
  });

  // Marquee 3D skew with scroll velocity
  const mq = $('.marquee-track');
  ScrollTrigger.create({
    trigger: '.marquee', start: 'top bottom', end: 'bottom top',
    onUpdate: self => { const v = clamp(self.getVelocity() / 300, -12, 12); gsap.to(mq, { skewX: -v, duration: 0.5, overwrite: true }); }
  });

  // About — word-by-word fill
  gsap.to('#aboutStatement .aw', {
    opacity: 1, stagger: 0.08, ease: 'none',
    scrollTrigger: { trigger: '#aboutStatement', start: 'top 78%', end: 'bottom 45%', scrub: true }
  });
  gsap.from('.pillar', {
    y: 120, rotationX: -40, rotationY: (i) => (i - 1.5) * 10, opacity: 0, transformOrigin: '50% 100%',
    duration: 1.4, ease: 'expo.out', stagger: 0.1,
    scrollTrigger: { trigger: '.about-grid', start: 'top 85%' }
  });

  // Tilt cards (about pillars + FAQ card)
  if (finePointer) {
    $$('.tilt, .faq-card').forEach(el => {
      const strength = el.classList.contains('faq-card') ? 4 : 12;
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
    const react = $('.chat-react', sec), scroller = $('.chat-scroll', sec), body = $('.phone-body', sec), obj = $('.sig-obj', sec);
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
        trigger: sec, start: 'top top', pin: $('.signal-pin', sec), scrub: 0.6, invalidateOnRefresh: true,
        end: () => '+=' + Math.round(innerHeight * (innerWidth < 861 ? 3.2 : 3.6))
      }
    });
    tl.fromTo(phone, { y: 140, rotationX: 24, opacity: 0, transformPerspective: 1200 }, { y: 0, rotationX: 0, opacity: 1, duration: 1, ease: 'power2.out' }, 0);
    if (obj) tl.fromTo(obj, { opacity: 0, scale: 0.8, x: 60 }, { opacity: 1, scale: 1, x: 0, duration: 1, ease: 'power2.out' }, 0.2);
    tl.to(q, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(2)' }, 1)
      .to(dots, { opacity: 1, duration: 0.2 }, 1.3)
      .to(dots, { opacity: 0, height: 0, marginTop: 0, marginBottom: 0, duration: 0.2 }, 1.9)
      .to(words, { opacity: 1, duration: 0.25, stagger: { each: 4 / words.length } }, 2)
      .to(scroller, { y: () => -overflow(), duration: 4 }, 2.3)
      .to(react, { opacity: 1, y: 0, duration: 0.3 }, 6.3)
      .to(stage, { filter: 'blur(18px)', opacity: 0, scale: 0.94, duration: 1.2 }, 7.1)
      .to(GL.fade, { v: 0, duration: 1.2 }, 7.1)
      .to(lines, { yPercent: 0, duration: 0.8, stagger: 0.12, ease: 'power3.out' }, 7.8)
      .to(side, { opacity: 1, y: 0, duration: 0.7, stagger: 0.2, ease: 'power2.out' }, 8.3)
      .to({}, { duration: 0.8 });

    // bring the orb back as the next section arrives
    ScrollTrigger.create({
      trigger: '#about', start: 'top bottom', end: 'top 40%',
      onUpdate: self => { GL.back = self.progress; }, onLeaveBack: () => { GL.back = 0; }
    });
  })();

  /* ---------- Services: pinned horizontal 3D carousel ---------- */
  const mm = gsap.matchMedia();
  const track = $('#servicesTrack');
  const cards = $$('.svc', track);
  const tabs = $$('#svcTabs button');

  mm.add('(min-width: 861px)', () => {
    const dist = () => track.scrollWidth - innerWidth;
    const applyCard3D = () => {
      const cx = innerWidth / 2;
      cards.forEach(c => {
        const r = c.getBoundingClientRect();
        const off = (r.left + r.width / 2 - cx) / innerWidth;
        gsap.set(c, { rotationY: clamp(-off * 38, -40, 40), z: -Math.abs(off) * 380, opacity: clamp(1 - Math.abs(off) * 0.55, 0.35, 1), transformOrigin: off > 0 ? '0% 50%' : '100% 50%' });
      });
    };
    const tween = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: {
        trigger: '#servicesPin', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1,
        onUpdate: self => {
          applyCard3D();
          const f = self.progress * (cards.length - 1);
          const active = Math.round(f);
          tabs.forEach((t, i) => { t.style.setProperty('--p', clamp(f - i + 1, 0, 1)); t.classList.toggle('active', i === active); });
        },
        onRefresh: applyCard3D
      }
    });
    applyCard3D();
    tabs.forEach((t, i) => t.addEventListener('click', () => {
      const st = tween.scrollTrigger;
      scrollTo(st.start + (st.end - st.start) * (i / (cards.length - 1)));
    }));
    return () => gsap.set(cards, { clearProps: 'all' });
  });
  mm.add('(max-width: 860px)', () => {
    cards.forEach(c => gsap.from(c, { y: 80, rotationX: -25, opacity: 0, transformPerspective: 1000, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: c, start: 'top 90%' } }));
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

  /* ---------- Strategy: deck deals into a 3D fan ---------- */
  const deckCards = $$('.card3d');
  mm.add('(min-width: 861px)', () => {
    const w = () => deckCards[0].offsetWidth;
    const fan = i => { const k = i - 2; return { x: k * w() * 1.12, y: k * k * 16, rotation: k * 7, rotationY: -k * 10, z: -Math.abs(k) * 50 }; };
    gsap.set(deckCards, { x: 0, y: () => innerHeight * 0.55, rotation: i => (i - 2) * 2.5, rotationX: 65, rotationY: 0, z: i => -i * 4, opacity: 0 });
    gsap.set('.strat-title.top span', { xPercent: -35, rotationY: 50, opacity: 0, transformPerspective: 1000 });
    gsap.set('.strat-title.bottom span', { xPercent: 35, rotationY: -50, opacity: 0, transformPerspective: 1000 });
    gsap.set(['.strat-cta', '.strat-hint'], { opacity: 0, y: 30 });

    const tl = gsap.timeline({
      scrollTrigger: { trigger: '.strategy-pin', start: 'top top', end: '+=140%', pin: true, scrub: 1, anticipatePin: 1, invalidateOnRefresh: true }
    });
    tl.to('.strat-title.top span', { xPercent: 0, rotationY: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0)
      .to(deckCards, { y: 0, rotationX: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: 'power3.out' }, 0.1)
      .to(deckCards, { x: i => fan(i).x, y: i => fan(i).y, rotation: i => fan(i).rotation, rotationY: i => fan(i).rotationY, z: i => fan(i).z, duration: 0.6, ease: 'power2.inOut' }, 0.6)
      .to('.strat-title.bottom span', { xPercent: 0, rotationY: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0.75)
      .to(['.strat-cta', '.strat-hint'], { opacity: 1, y: 0, duration: 0.3, stagger: 0.05 }, 1.05)
      .to({}, { duration: 0.25 });

    const deck = $('#deck');
    const onMove = e => {
      const px = e.clientX / innerWidth - 0.5, py = e.clientY / innerHeight - 0.5;
      gsap.to(deck, { rotationY: px * 14, rotationX: -py * 10, duration: 1, ease: 'power3.out' });
    };
    if (finePointer) $('.strategy-pin').addEventListener('pointermove', onMove);
    return () => {
      gsap.set([deckCards, '.strat-title span', '.strat-cta', '.strat-hint', deck], { clearProps: 'all' });
      $('.strategy-pin').removeEventListener('pointermove', onMove);
    };
  });
  mm.add('(max-width: 860px)', () => {
    gsap.from('.strat-title span', { yPercent: 60, rotationX: -60, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: 0.2, scrollTrigger: { trigger: '.strategy', start: 'top 75%' } });
  });
  deckCards.forEach(c => c.addEventListener('click', () => c.classList.toggle('flipped')));

  /* ---------- FAQ ---------- */
  gsap.from('.faq-card', { y: 100, rotationX: -25, opacity: 0, transformPerspective: 1200, transformOrigin: '50% 100%', duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: '.faq-card', start: 'top 85%' } });
  const faqItems = $$('#faqList details');
  faqItems.forEach(d => {
    const sum = $('summary', d), ans = $('.ans', d);
    sum.addEventListener('click', e => {
      e.preventDefault();
      if (d.open) {
        gsap.to(ans, { height: 0, duration: 0.5, ease: 'power3.inOut', onComplete: () => { d.open = false; ans.style.height = ''; } });
      } else {
        faqItems.forEach(o => { if (o !== d && o.open) { const oa = $('.ans', o); gsap.to(oa, { height: 0, duration: 0.5, ease: 'power3.inOut', onComplete: () => { o.open = false; oa.style.height = ''; } }); } });
        d.open = true;
        gsap.fromTo(ans, { height: 0 }, { height: 'auto', duration: 0.6, ease: 'power3.out' });
        gsap.fromTo($('p', ans), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, delay: 0.1 });
      }
    });
  });

  /* ---------- Contact ---------- */
  gsap.from('.contact-form, .contact-side', { y: 80, rotationX: -18, opacity: 0, transformPerspective: 1200, duration: 1.3, ease: 'expo.out', stagger: 0.15, scrollTrigger: { trigger: '.contact-grid', start: 'top 85%' } });

  $$('[data-brief]').forEach(b => b.addEventListener('click', () => {
    const box = $(`#briefChips input[value="${b.dataset.brief}"]`);
    if (box) box.checked = true;
    const old = b.innerHTML;
    b.innerHTML = '✓ Added to brief';
    setTimeout(() => { b.innerHTML = old; }, 2200);
  }));

  const form = $('#contactForm'), status = $('#formStatus');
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

  /* ---------- Footer word 3D rise ---------- */
  gsap.fromTo('#footerWord', { rotationX: 75, yPercent: 40, opacity: 0.2 }, { rotationX: 0, yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });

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
      trigger: sec, start: 'top 50%', end: 'bottom 50%',
      onToggle: self => { if (self.isActive) railLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + sec.id)); }
    });
  });
  railLinks[0].classList.add('active');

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
    const pos = { x: innerWidth / 2, y: innerHeight / 2 }, rp = { ...pos };
    addEventListener('pointermove', e => { pos.x = e.clientX; pos.y = e.clientY; dot.style.transform = `translate(${pos.x}px, ${pos.y}px)`; }, { passive: true });
    gsap.ticker.add(() => {
      rp.x = lerp(rp.x, pos.x, 0.16); rp.y = lerp(rp.y, pos.y, 0.16);
      ring.style.transform = `translate(${rp.x}px, ${rp.y}px)`;
    });
    document.addEventListener('pointerover', e => {
      const card = e.target.closest('.card3d');
      const hov = e.target.closest('a, button, summary, label, input, textarea');
      ring.classList.toggle('has-label', !!card);
      lab.textContent = card ? 'Flip' : '';
      ring.classList.toggle('is-hover', !!hov && !card);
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

  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
