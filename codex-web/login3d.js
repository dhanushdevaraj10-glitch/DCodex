/* ============================================================================
   DCodex Login Portal — Clean, Sleek, Minimalist Ultra-HD 3D Scene
   - Smooth full-screen anti-aliased GLSL neon wave horizon (magenta/purple/blue)
   - Deep 3D warp starfield streaming forward (hyperdrive surge on login!)
   - Subtle ambient backlight glow framing the exact HD DCodex logo
   - Sparse outer architectural crystals (zero tangled circles or clutter!)
   ============================================================================ */

import * as THREE from 'three';

let cleanupFn = null;
let warpBoost = 0;

export function triggerLoginWarp() {
    warpBoost = 1.0;
}

export function initLogin3D() {
    const canvasHost = document.getElementById('login-3d-bg');
    if (!canvasHost) return;

    if (cleanupFn) {
        cleanupFn();
        cleanupFn = null;
    }

    const isMobile = window.innerWidth <= 900;
    const reduced =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
        });
    } catch {
        return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const getSize = () => ({ w: window.innerWidth, h: window.innerHeight });
    const size = getSize();
    renderer.setSize(size.w, size.h);
    renderer.domElement.className = 'login-webgl-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    canvasHost.innerHTML = '';
    canvasHost.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, size.w / size.h, 0.1, 140);
    camera.position.set(0, 0.55, 8.6);

    // Subtle lighting for outer crystal facets
    scene.add(new THREE.AmbientLight(0x8b5cf6, 0.9));
    const l1 = new THREE.PointLight(0xf026ff, 22, 28);
    l1.position.set(-7, 3, 4);
    scene.add(l1);
    const l2 = new THREE.PointLight(0x00d4ff, 22, 28);
    l2.position.set(7, -1, 4);
    scene.add(l2);

    // ------------------------------------------------------------------------
    // 1. CLEAN FULL-SCREEN ANTI-ALIASED GLSL 3D WAVE HORIZON
    // ------------------------------------------------------------------------
    const waveGeo = new THREE.PlaneGeometry(38, 30, 150, 110);
    waveGeo.rotateX(-Math.PI / 2);

    const waveUniforms = {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
    };

    const waveMat = new THREE.ShaderMaterial({
        uniforms: waveUniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `
            uniform float uTime;
            uniform vec2 uMouse;
            varying vec2 vUv;
            varying float vElev;
            varying float vDist;

            void main() {
                vUv = uv;
                vec3 p = position;
                float w1 = sin(p.x * 0.36 + uTime * 0.8) * 0.38;
                float w2 = cos(p.z * 0.4 - uTime * 0.65) * 0.32;
                float w3 = sin((p.x - p.z) * 0.24 + uTime * 0.5) * 0.22;
                p.y += w1 + w2 + w3;
                vElev = p.y;

                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                vDist = -mv.z;
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: `
            uniform float uTime;
            varying vec2 vUv;
            varying float vElev;
            varying float vDist;

            void main() {
                vec2 gridCoord = vUv * vec2(48.0, 38.0);
                vec2 gridDist = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), 0.0001);
                float line = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);
                float gridAlpha = pow(line, 1.18);

                vec2 cell = fract(gridCoord - 0.5) - 0.5;
                float node = smoothstep(0.095, 0.02, length(cell));

                float crest = smoothstep(-0.65, 0.78, vElev);
                vec3 violet = vec3(0.46, 0.12, 0.94);
                vec3 magenta = vec3(0.98, 0.12, 1.0);
                vec3 cyan = vec3(0.0, 0.86, 1.0);

                float hueMix = 0.5 + 0.5 * sin(vUv.x * 4.8 - uTime * 0.38 + vElev * 0.7);
                vec3 col = mix(mix(violet, cyan, hueMix), magenta, crest * 0.65);

                float fadeFront = smoothstep(0.0, 0.16, vUv.y);
                float fadeBack = smoothstep(1.0, 0.55, vUv.y);
                float fadeSides = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
                float fadeDepth = smoothstep(28.0, 3.0, vDist);
                float mask = fadeFront * fadeBack * fadeSides * fadeDepth;

                float alpha = clamp((gridAlpha * (0.42 + crest * 0.48) + node * 0.34 * (0.4 + crest) + crest * 0.06) * mask, 0.0, 0.82);
                if (alpha < 0.008) discard;

                gl_FragColor = vec4(col * (1.02 + crest * 0.38), alpha);
            }
        `,
    });

    const waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.position.set(0, -2.55, -4.5);
    waveMesh.rotation.x = 0.08;
    scene.add(waveMesh);

    // ------------------------------------------------------------------------
    // 2. SOFT AMBIENT BACKLIGHT GLOW BEHIND THE EXACT DCODEX LOGO
    // ------------------------------------------------------------------------
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gctx = glowCanvas.getContext('2d');
    const gg = gctx.createRadialGradient(128, 128, 6, 128, 128, 124);
    gg.addColorStop(0, 'rgba(220, 30, 255, 0.28)');
    gg.addColorStop(0.45, 'rgba(109, 40, 217, 0.16)');
    gg.addColorStop(0.75, 'rgba(0, 212, 255, 0.09)');
    gg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    gctx.fillStyle = gg;
    gctx.fillRect(0, 0, 256, 256);

    const glowSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(glowCanvas),
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: 0.82,
        })
    );
    const positionGlow = () => {
        const mob = window.innerWidth <= 900;
        glowSprite.position.set(mob ? 0 : -2.65, mob ? 2.2 : 0.25, -2.5);
        glowSprite.scale.set(mob ? 5.6 : 7.8, mob ? 4.6 : 6.4, 1);
    };
    positionGlow();
    scene.add(glowSprite);

    // ------------------------------------------------------------------------
    // 3. SPARSE OUTER 3D ARCHITECTURAL CRYSTALS (clean edges, zero clutter)
    // ------------------------------------------------------------------------
    const crystalSpots = isMobile
        ? [
              [-3.6, 3.2, -3.5, 0.65],
              [3.6, 2.4, -4.0, 0.58],
              [-3.8, -1.8, -3.2, 0.52],
              [3.7, -2.1, -3.6, 0.6],
          ]
        : [
              [-6.6, 2.8, -3.8, 0.85],
              [-6.2, -1.5, -4.2, 0.68],
              [6.8, 2.6, -4.4, 0.78],
              [6.4, -1.8, -3.6, 0.72],
              [-1.4, 3.6, -5.8, 0.55],
              [1.8, -2.6, -5.2, 0.58],
          ];

    const geos = [
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.IcosahedronGeometry(0.25, 0),
        new THREE.DodecahedronGeometry(0.26, 0),
    ];

    const crystals = crystalSpots.map(([x, y, z, s], i) => {
        const g = geos[i % geos.length];
        const isBlue = i % 2 === 0;
        const grp = new THREE.Group();

        grp.add(
            new THREE.Mesh(
                g,
                new THREE.MeshPhysicalMaterial({
                    color: isBlue ? 0x062048 : 0x3b0852,
                    emissive: isBlue ? 0x00aaff : 0xf026ff,
                    emissiveIntensity: 0.48,
                    metalness: 0.85,
                    roughness: 0.18,
                    clearcoat: 1.0,
                    transparent: true,
                    opacity: 0.36,
                })
            )
        );
        grp.add(
            new THREE.LineSegments(
                new THREE.EdgesGeometry(g),
                new THREE.LineBasicMaterial({
                    color: isBlue ? 0x5ef2ff : 0xff70ff,
                    transparent: true,
                    opacity: 0.78,
                    blending: THREE.AdditiveBlending,
                })
            )
        );

        grp.position.set(x, y, z);
        grp.scale.setScalar(s);
        scene.add(grp);
        return {
            mesh: grp,
            baseY: y,
            bob: 0.65 + (i % 3) * 0.25,
            phase: i * 1.1,
            rx: (i % 2 === 0 ? 1 : -1) * 0.008,
            ry: (i % 2 === 0 ? -1 : 1) * 0.011,
        };
    });

    // ------------------------------------------------------------------------
    // 4. CLEAN 3D WARP STARFIELD (hyperdrive surge on successful login!)
    // ------------------------------------------------------------------------
    const starCount = isMobile ? 160 : 300;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const palette = [
        new THREE.Color(0xf026ff),
        new THREE.Color(0x00d4ff),
        new THREE.Color(0xb44cff),
        new THREE.Color(0xffffff),
    ];

    for (let i = 0; i < starCount; i++) {
        starPos[i * 3] = (Math.random() - 0.5) * 20;
        starPos[i * 3 + 1] = (Math.random() - 0.5) * 12;
        starPos[i * 3 + 2] = -Math.random() * 36 + 2;

        const c = palette[i % palette.length];
        starCol[i * 3] = c.r;
        starCol[i * 3 + 1] = c.g;
        starCol[i * 3 + 2] = c.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));

    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = 48;
    dotCanvas.height = 48;
    const dctx = dotCanvas.getContext('2d');
    const dg = dctx.createRadialGradient(24, 24, 1, 24, 24, 22);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(0.35, 'rgba(255,255,255,0.78)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = dg;
    dctx.fillRect(0, 0, 48, 48);

    const starMat = new THREE.PointsMaterial({
        size: isMobile ? 0.11 : 0.13,
        map: new THREE.CanvasTexture(dotCanvas),
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    const mouse = { x: 0, y: 0 };
    const onMove = (e) => {
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const onResize = () => {
        const s = getSize();
        camera.aspect = s.w / s.h;
        camera.updateProjectionMatrix();
        renderer.setSize(s.w, s.h);
        positionGlow();
    };
    window.addEventListener('resize', onResize, { passive: true });

    let rafId = null;
    const startTime = performance.now();

    function animate() {
        rafId = requestAnimationFrame(animate);
        const t = (performance.now() - startTime) * 0.001;

        warpBoost = Math.max(0, warpBoost - 0.008);
        const speedMult = 1 + warpBoost * 10.0;

        waveUniforms.uTime.value = t * (1 + warpBoost * 2.5);

        if (!reduced) {
            const posArr = starGeo.attributes.position.array;
            const zStep = 0.04 * speedMult;
            for (let i = 0; i < starCount; i++) {
                const zi = i * 3 + 2;
                posArr[zi] += zStep;
                if (posArr[zi] > 9.0) {
                    posArr[zi] = -32 - Math.random() * 6;
                }
            }
            starGeo.attributes.position.needsUpdate = true;
            starMat.size = (isMobile ? 0.11 : 0.13) + warpBoost * 0.14;
        }

        for (const c of crystals) {
            if (!reduced) {
                c.mesh.position.y = c.baseY + Math.sin(t * c.bob + c.phase) * 0.28;
                c.mesh.rotation.x += c.rx * speedMult;
                c.mesh.rotation.y += c.ry * speedMult;
            }
        }

        camera.position.x += (mouse.x * 0.55 - camera.position.x) * 0.045;
        camera.position.y += (0.55 - mouse.y * 0.3 - camera.position.y) * 0.045;
        camera.position.z = 8.6 - warpBoost * 2.2;
        camera.lookAt(0, -0.35, -2.0);

        renderer.render(scene, camera);
    }

    animate();

    const onVisibility = () => {
        if (document.hidden && rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        } else if (!document.hidden && !rafId) {
            animate();
        }
    };
    document.addEventListener('visibilitychange', onVisibility);

    cleanupFn = () => {
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisibility);
        renderer.dispose();
    };
}
