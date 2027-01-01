/* ============================================================================
   DCodex ULTRA-HD WebGL Three.js 3D Hero Scene
   - Full-bleed hero canvas: glowing 3D wave stretches ALL the way down behind
     and beneath the transparent glass hero card (zero hard cutoff line!)
   - High-precision anti-aliased rendering (EdgesGeometry crystals, 256-seg
     smooth neon Torus rings, GLSL fwidth() anti-aliased cyber wave grid)
   - Razor-sharp exact transparent DCodex logo with subtle volumetric 3D depth
     and metallic holographic light-sweep shader
   - Lens-flare comet spheres + 3D drifting starfield + smooth drag/mouse 3D
   ============================================================================ */

import * as THREE from 'three';

let hero3dCleanup = null;

function createGlowSpriteTexture(innerColor, midColor, outerColor = 'rgba(0,0,0,0)') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 126);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.22, midColor);
    g.addColorStop(0.6, outerColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
}

function createStarFlareTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 60);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
}

export function initHero3D() {
    const heroSection = document.getElementById('home');
    const container = document.getElementById('dcodex-3d-stage');
    if (!heroSection || !container) return;

    if (hero3dCleanup) {
        hero3dCleanup();
        hero3dCleanup = null;
    }

    const isMobile = window.innerWidth <= 768;
    const reduced =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
        });
    } catch (err) {
        console.warn('WebGL unavailable, falling back to CSS logo:', err);
        return;
    }

    // Native Retina / Ultra-HD sharpness (no tone-mapping washout!)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const getSize = () => ({
        w: Math.max(container.clientWidth, 300),
        h: Math.max(container.clientHeight, 480),
    });
    const initSize = getSize();
    renderer.setSize(initSize.w, initSize.h);
    renderer.domElement.className = 'dcodex-webgl-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');

    container.querySelectorAll('.dcodex-webgl-canvas').forEach((el) => el.remove());
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(44, initSize.w / initSize.h, 0.1, 120);
    const computeLayout = (w, h) => {
        const aspect = w / h;
        const portrait = aspect < 0.95;
        // Scale camera distance dynamically so full logo + orbital rings never clip horizontally on portrait phones
        const camZ = portrait ? Math.max(8.2, Math.min(13.2, 5.1 / aspect)) : 6.6;
        const rigY = portrait ? 1.75 : 0.92;
        const rigScale = portrait ? Math.max(0.76, Math.min(0.95, aspect * 1.48)) : 1.0;
        const waveY = portrait ? -1.15 : -1.52;
        return { aspect, portrait, camZ, rigY, rigScale, waveY };
    };
    let layout = computeLayout(initSize.w, initSize.h);
    camera.position.set(0, 0.35, layout.camZ);

    // Master 3D rig holding logo, rings, crystals & stars
    const logoRig = new THREE.Group();
    logoRig.position.y = layout.rigY;
    logoRig.scale.setScalar(layout.rigScale);
    scene.add(logoRig);

    // Ambient & cinematic colored lights for glossy 3D crystal faces
    scene.add(new THREE.AmbientLight(0xa855f7, 1.0));

    const magentaLight = new THREE.PointLight(0xf026ff, 22, 26);
    magentaLight.position.set(-4.5, 2.6, 3.8);
    scene.add(magentaLight);

    const blueLight = new THREE.PointLight(0x00d4ff, 22, 26);
    blueLight.position.set(4.5, 0.2, 4.0);
    scene.add(blueLight);

    const topRimLight = new THREE.PointLight(0xffffff, 12, 20);
    topRimLight.position.set(0, 4.8, 2.6);
    scene.add(topRimLight);

    // ------------------------------------------------------------------------
    // 1. EXACT TRANSPARENT DCODEX LOGO — RAZOR-SHARP + VOLUMETRIC 3D DEPTH
    // ------------------------------------------------------------------------
    const logoGroup = new THREE.Group();
    logoRig.add(logoGroup);

    const logoUniforms = {
        uMap: { value: null },
        uTime: { value: 0 },
        uSweepPos: { value: -1.2 },
        uOpacity: { value: 0 },
    };

    const textureLoader = new THREE.TextureLoader();
    textureLoader.load('/img/dcodex-logo.png', (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

        const aspect = tex.image.width / tex.image.height;
        const logoWidth = 4.35;
        const logoHeight = logoWidth / aspect;

        const geo = new THREE.PlaneGeometry(logoWidth, logoHeight, 1, 1);

        // Crisp subtle bevel depth layers strictly BEHIND the opaque front logo (zero milky haze!)
        const sliceCount = 8;
        for (let i = sliceCount; i >= 1; i--) {
            const frac = i / sliceCount;
            const tint = new THREE.Color().lerpColors(
                new THREE.Color(0x00b8ff),
                new THREE.Color(0xc026d3),
                frac
            );
            const sliceMat = new THREE.MeshBasicMaterial({
                map: tex,
                color: tint,
                transparent: true,
                opacity: 0.065 * (1 - frac * 0.55),
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            });
            const slice = new THREE.Mesh(geo, sliceMat);
            slice.position.z = -i * 0.022;
            slice.scale.setScalar(1 + i * 0.0011);
            logoGroup.add(slice);
        }

        // Front ultra-HD crisp logo face — exact vivid original colors + delicate specular sweep
        logoUniforms.uMap.value = tex;
        const frontMat = new THREE.ShaderMaterial({
            uniforms: logoUniforms,
            transparent: true,
            depthWrite: true,
            side: THREE.DoubleSide,
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D uMap;
                uniform float uTime;
                uniform float uSweepPos;
                uniform float uOpacity;
                varying vec2 vUv;

                void main() {
                    vec4 texCol = texture2D(uMap, vUv);
                    if (texCol.a < 0.015) discard;

                    // Subtle diagonal metallic glint sweep (preserves pure original colors!)
                    float diag = vUv.x * 0.85 + vUv.y * 0.35;
                    float sweep = smoothstep(0.11, 0.0, abs(diag - uSweepPos));
                    vec3 sheenColor = mix(vec3(1.0, 0.35, 1.0), vec3(0.25, 0.9, 1.0), vUv.x);

                    // Rich contrast & saturation preservation (zero pastel washout)
                    vec3 richCol = pow(max(texCol.rgb, 0.0), vec3(0.96)) * 1.06;
                    float lum = dot(texCol.rgb, vec3(0.299, 0.587, 0.114));

                    vec3 finalCol = richCol + sheenColor * sweep * 0.32 * lum;
                    gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), texCol.a * uOpacity);
                }
            `,
        });

        const frontMesh = new THREE.Mesh(geo, frontMat);
        frontMesh.position.z = 0.05;
        frontMesh.renderOrder = 3;
        logoGroup.add(frontMesh);

        // Deep subtle backlight glow pushed further back so it frames without washing out letters
        const haloTex = createGlowSpriteTexture(
            'rgba(190, 20, 255, 0.28)',
            'rgba(88, 28, 200, 0.16)',
            'rgba(0, 180, 255, 0.08)'
        );
        const haloSprite = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: haloTex,
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                opacity: 0.65,
            })
        );
        haloSprite.scale.set(logoWidth * 1.48, logoHeight * 1.35, 1);
        haloSprite.position.z = -1.1;
        logoGroup.add(haloSprite);

        heroSection.classList.add('webgl-ready');
    });

    // ------------------------------------------------------------------------
    // 2. HIGH-RESOLUTION 3D ORBITAL ENERGY RINGS (256 SEGMENTS, ZERO JAGGIES!)
    // ------------------------------------------------------------------------
    const flareMagenta = createGlowSpriteTexture(
        'rgba(255,255,255,1)',
        'rgba(240,38,255,0.85)',
        'rgba(147,51,234,0.22)'
    );
    const flareBlue = createGlowSpriteTexture(
        'rgba(255,255,255,1)',
        'rgba(0,212,255,0.85)',
        'rgba(41,121,255,0.22)'
    );

    const ring1Group = new THREE.Group();
    ring1Group.rotation.set(Math.PI * 0.41, 0.1, -0.2);
    logoRig.add(ring1Group);

    const ring1Radius = 2.65;
    const ring1Geo = new THREE.TorusGeometry(ring1Radius, 0.022, 28, 256);
    const ring1Mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uTime;
            varying vec2 vUv;
            void main() {
                float a = fract(vUv.x - uTime * 0.18);
                float comet1 = pow(a, 6.0);
                float comet2 = pow(fract(a + 0.5), 6.0);
                vec3 mag = vec3(0.95, 0.2, 1.0);
                vec3 blu = vec3(0.0, 0.86, 1.0);
                vec3 col = mix(mag, blu, 0.5 + 0.5 * sin(vUv.x * 6.28318));
                float alpha = 0.16 + comet1 * 0.92 + comet2 * 0.86;
                gl_FragColor = vec4(col * (1.1 + comet1 * 1.45 + comet2 * 1.2), clamp(alpha, 0.0, 1.0));
            }
        `,
    });
    ring1Group.add(new THREE.Mesh(ring1Geo, ring1Mat));

    const comet1 = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: flareMagenta,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    comet1.scale.set(0.75, 0.75, 1);
    ring1Group.add(comet1);

    // Smooth Ring 2 (Electric Blue)
    const ring2Group = new THREE.Group();
    ring2Group.rotation.set(Math.PI * 0.45, -0.22, 0.26);
    logoRig.add(ring2Group);

    const ring2Radius = 3.08;
    const ring2Geo = new THREE.TorusGeometry(ring2Radius, 0.015, 24, 256);
    const ring2Mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float uTime;
            varying vec2 vUv;
            void main() {
                float a = fract(vUv.x + uTime * 0.14);
                float trail = pow(a, 5.0);
                vec3 col = mix(vec3(0.0, 0.84, 1.0), vec3(0.68, 0.35, 1.0), 0.5 + 0.5 * cos(vUv.x * 6.28318));
                float alpha = 0.12 + trail * 0.78;
                gl_FragColor = vec4(col * (1.0 + trail * 1.2), clamp(alpha, 0.0, 1.0));
            }
        `,
    });
    ring2Group.add(new THREE.Mesh(ring2Geo, ring2Mat));

    const comet2 = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: flareBlue,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    comet2.scale.set(0.65, 0.65, 1);
    ring2Group.add(comet2);

    // Smooth Ring 3 (ultra-clean hairline purple ring — NO ugly wireframe diagonals!)
    const ring3Radius = 3.55;
    const ring3Geo = new THREE.TorusGeometry(ring3Radius, 0.008, 16, 256);
    const ring3Mat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const ring3 = new THREE.Mesh(ring3Geo, ring3Mat);
    ring3.rotation.set(Math.PI * 0.39, 0.34, -0.28);
    logoRig.add(ring3);

    // ------------------------------------------------------------------------
    // 3. CRISP ARCHITECTURAL 3D CYBER CRYSTALS (Full quality on desktop & mobile)
    // ------------------------------------------------------------------------
    const crystalCount = isMobile ? 10 : 12;
    const crystals = [];
    const geoPool = [
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.IcosahedronGeometry(0.145, 0),
        new THREE.DodecahedronGeometry(0.14, 0),
    ];

    for (let i = 0; i < crystalCount; i++) {
        const angle = (i / crystalCount) * Math.PI * 2;
        // Keep crystals orbiting cleanly OUTSIDE the logo so D and Codex stay 100% crisp & unobstructed
        const radius = 3.35 + Math.random() * 1.15;
        const geo = geoPool[i % geoPool.length];
        const edgesGeo = new THREE.EdgesGeometry(geo);
        const isBlue = i % 2 === 0;

        const coreMat = new THREE.MeshPhysicalMaterial({
            color: isBlue ? 0x062048 : 0x3b0852,
            emissive: isBlue ? 0x00aaff : 0xe024ff,
            emissiveIntensity: 0.55,
            metalness: 0.85,
            roughness: 0.15,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            transparent: true,
            opacity: 0.55,
        });

        const edgeMat = new THREE.LineBasicMaterial({
            color: isBlue ? 0x4ae8ff : 0xff70ff,
            transparent: true,
            opacity: 0.88,
            blending: THREE.AdditiveBlending,
        });

        const group = new THREE.Group();
        group.add(new THREE.Mesh(geo, coreMat));
        group.add(new THREE.LineSegments(edgesGeo, edgeMat));

        const baseY = (Math.random() - 0.5) * 1.65;
        const baseZ = (Math.random() - 0.5) * 2.4;
        group.position.set(Math.cos(angle) * radius, baseY, baseZ);
        group.scale.setScalar(0.68 + Math.random() * 0.72);

        logoRig.add(group);
        crystals.push({
            mesh: group,
            baseY,
            angle,
            radius,
            speed: 0.1 + Math.random() * 0.16,
            bobSpeed: 0.8 + Math.random() * 0.75,
            rotSpeedX: (Math.random() - 0.5) * 0.018,
            rotSpeedY: (Math.random() - 0.5) * 0.022,
            phase: Math.random() * Math.PI * 2,
        });
    }

    // ------------------------------------------------------------------------
    // 4. FULL-WIDTH, FULL-DEPTH ANTI-ALIASED GLSL 3D ENERGY WAVE FLOOR
    //    Extends seamlessly behind AND ALL THE WAY BELOW the transparent card!
    // ------------------------------------------------------------------------
    const waveWidth = 34;
    const waveDepth = 28;
    const waveGeo = new THREE.PlaneGeometry(waveWidth, waveDepth, 160, 120);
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

                // Smooth sweeping multi-harmonic 3D wave terrain
                float w1 = sin(p.x * 0.42 + uTime * 0.95) * 0.42;
                float w2 = cos(p.z * 0.46 - uTime * 0.78) * 0.36;
                float w3 = sin((p.x + p.z) * 0.28 + uTime * 0.58) * 0.26;
                float rippleDist = length(p.xz - vec2(uMouse.x * 5.0, -uMouse.y * 4.0));
                float mouseWave = sin(rippleDist * 1.4 - uTime * 3.0) * exp(-rippleDist * 0.22) * 0.24;

                p.y += w1 + w2 + w3 + mouseWave;
                vElev = p.y;

                vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
                vDist = -mvPosition.z;
                gl_Position = projectionMatrix * mvPosition;
            }
        `,
        fragmentShader: `
            uniform float uTime;
            varying vec2 vUv;
            varying float vElev;
            varying float vDist;

            void main() {
                // Razor-sharp anti-aliased square grid lines using fwidth (zero diagonal triangles!)
                vec2 gridCoord = vUv * vec2(52.0, 42.0);
                vec2 gridDist = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), 0.0001);
                float line = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);
                float gridAlpha = pow(line, 1.15);

                // Subtle luminous intersection dots where grid lines cross
                vec2 cell = fract(gridCoord - 0.5) - 0.5;
                float node = smoothstep(0.11, 0.02, length(cell));

                // Smooth vibrant magenta -> royal purple -> electric blue gradient
                float crest = smoothstep(-0.7, 0.85, vElev);
                vec3 deepViolet = vec3(0.48, 0.12, 0.96);
                vec3 neonMagenta = vec3(1.0, 0.1, 1.0);
                vec3 electricBlue = vec3(0.0, 0.88, 1.0);

                float hueMix = 0.5 + 0.5 * sin(vUv.x * 5.2 - uTime * 0.45 + vElev * 0.8);
                vec3 baseColor = mix(deepViolet, electricBlue, hueMix);
                vec3 col = mix(baseColor, neonMagenta, crest * 0.72);

                // Smooth atmospheric distance fade into deep space (front & far horizon + sides)
                float fadeFront = smoothstep(0.0, 0.14, vUv.y);
                float fadeBack = smoothstep(1.0, 0.58, vUv.y);
                float fadeSides = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
                float fadeDepth = smoothstep(26.0, 3.0, vDist);
                float mask = fadeFront * fadeBack * fadeSides * fadeDepth;

                // Subtle translucent glowing surface tint so wave feels volumetric under the glass card
                float fill = crest * 0.09 * mask;
                float linesOut = (gridAlpha * (0.48 + crest * 0.55) + node * 0.42 * (0.4 + crest)) * mask;

                float alpha = clamp(linesOut + fill, 0.0, 0.92);
                if (alpha < 0.008) discard;

                gl_FragColor = vec4(col * (1.05 + crest * 0.45), alpha);
            }
        `,
    });

    const waveMesh = new THREE.Mesh(waveGeo, waveMat);
    // Spans beneath the logo all the way down past the transparent card to the bottom edge!
    waveMesh.position.set(0, layout.waveY, -3.2);
    waveMesh.rotation.x = layout.portrait ? 0.14 : 0.06;
    scene.add(waveMesh);

    // ------------------------------------------------------------------------
    // 5. HIGH-DEFINITION 3D STARFIELD / SPARKLE CLOUD (FULL VIEWPORT)
    // ------------------------------------------------------------------------
    const starCount = isMobile ? 240 : 320;
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const palette = [
        new THREE.Color(0xf026ff),
        new THREE.Color(0x00d4ff),
        new THREE.Color(0xb44cff),
        new THREE.Color(0xffffff),
    ];

    for (let i = 0; i < starCount; i++) {
        starPos[i * 3] = (Math.random() - 0.5) * 16.0;
        starPos[i * 3 + 1] = (Math.random() - 0.5) * 9.5;
        starPos[i * 3 + 2] = (Math.random() - 0.5) * 10.0 - 1.5;

        const c = palette[i % palette.length];
        starColors[i * 3] = c.r;
        starColors[i * 3 + 1] = c.g;
        starColors[i * 3 + 2] = c.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

    const starMat = new THREE.PointsMaterial({
        size: isMobile ? 0.1 : 0.125,
        map: createStarFlareTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // ------------------------------------------------------------------------
    // 6. INTERACTIVE MOUSE 3D PARALLAX + DRAG-TO-SPIN MOMENTUM
    // ------------------------------------------------------------------------
    const targetRot = { x: 0, y: 0 };
    const mouseNorm = { x: 0, y: 0 };
    const dragState = { active: false, lastX: 0, lastY: 0, velX: 0, velY: 0, rotX: 0, rotY: 0 };

    const onPointerMove = (e) => {
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = (e.clientY / window.innerHeight) * 2 - 1;
        mouseNorm.x = nx;
        mouseNorm.y = ny;
        targetRot.y = nx * 0.42;
        targetRot.x = ny * 0.22;

        if (dragState.active) {
            const dx = e.clientX - dragState.lastX;
            const dy = e.clientY - dragState.lastY;
            dragState.velY = dx * 0.008;
            dragState.velX = dy * 0.005;
            dragState.rotY += dragState.velY;
            dragState.rotX = Math.max(-0.5, Math.min(0.5, dragState.rotX + dragState.velX));
            dragState.lastX = e.clientX;
            dragState.lastY = e.clientY;
        }
    };

    const onPointerDown = (e) => {
        // Ignore clicks on buttons/links/inputs inside the glass hero card
        if (e.target.closest('a, button, .hero-content')) return;
        dragState.active = true;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;
        heroSection.classList.add('is-dragging-3d');
    };

    const onPointerUp = () => {
        dragState.active = false;
        heroSection.classList.remove('is-dragging-3d');
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    heroSection.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
        const { w, h } = getSize();
        layout = computeLayout(w, h);
        camera.aspect = layout.aspect;
        camera.updateProjectionMatrix();
        logoRig.position.y = layout.rigY;
        logoRig.scale.setScalar(layout.rigScale);
        waveMesh.position.y = layout.waveY;
        waveMesh.rotation.x = layout.portrait ? 0.14 : 0.06;
        renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize, { passive: true });
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // ------------------------------------------------------------------------
    // 7. ANIMATION LOOP (performance.now — zero deprecation warnings!)
    // ------------------------------------------------------------------------
    let rafId = null;
    const startTime = performance.now();

    function animate() {
        rafId = requestAnimationFrame(animate);
        const t = (performance.now() - startTime) * 0.001;

        logoUniforms.uTime.value = t;
        logoUniforms.uOpacity.value = Math.min(1, t * 1.45);
        logoUniforms.uSweepPos.value = ((t * 0.34) % 2.4) - 0.55;

        ring1Mat.uniforms.uTime.value = t;
        ring2Mat.uniforms.uTime.value = t;

        waveUniforms.uTime.value = t;
        waveUniforms.uMouse.value.x += (mouseNorm.x - waveUniforms.uMouse.value.x) * 0.06;
        waveUniforms.uMouse.value.y += (mouseNorm.y - waveUniforms.uMouse.value.y) * 0.06;

        // Smooth camera parallax looking gently across the 3D scene & wave floor
        camera.position.z += (layout.camZ - camera.position.z) * 0.08;
        camera.position.x += (mouseNorm.x * 0.45 - camera.position.x) * 0.05;
        camera.position.y += (0.35 - mouseNorm.y * 0.22 - camera.position.y) * 0.05;
        camera.lookAt(0, layout.portrait ? 0.15 : -0.1, -0.5);

        // Inertia on logo rig
        if (!dragState.active) {
            dragState.rotY *= 0.96;
            dragState.rotX *= 0.95;
            dragState.rotY += dragState.velY;
            dragState.velY *= 0.92;
        }

        const autoYaw = reduced ? 0 : Math.sin(t * 0.5) * 0.13;
        const autoPitch = reduced ? 0 : Math.cos(t * 0.38) * 0.05;

        logoRig.rotation.y += (targetRot.y + autoYaw + dragState.rotY - logoRig.rotation.y) * 0.075;
        logoRig.rotation.x += (targetRot.x + autoPitch + dragState.rotX - logoRig.rotation.x) * 0.075;

        // Float logo gently
        logoGroup.position.y = Math.sin(t * 1.2) * 0.09;
        logoGroup.position.z = Math.cos(t * 0.85) * 0.07;

        // Comets smoothly orbit around torus rings
        const c1a = t * 1.15;
        comet1.position.set(Math.cos(c1a) * ring1Radius, Math.sin(c1a) * ring1Radius, 0);

        const c2a = -t * 0.88 + 1.8;
        comet2.position.set(Math.cos(c2a) * ring2Radius, Math.sin(c2a) * ring2Radius, 0);

        ring3.rotation.z = -t * 0.08;

        // Animate crisp 3D crystals
        for (const c of crystals) {
            c.angle += c.speed * 0.008;
            c.mesh.position.x = Math.cos(c.angle) * c.radius;
            c.mesh.position.y = c.baseY + Math.sin(t * c.bobSpeed + c.phase) * 0.22;
            c.mesh.rotation.x += c.rotSpeedX;
            c.mesh.rotation.y += c.rotSpeedY;
        }

        // Subtle starfield drift
        stars.rotation.y = t * 0.025;
        stars.rotation.x = Math.sin(t * 0.1) * 0.025;

        // Orbit point lights for live specular glint across crystals
        magentaLight.position.x = Math.sin(t * 0.6) * 5.0;
        blueLight.position.x = Math.cos(t * 0.52) * 5.0;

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

    hero3dCleanup = () => {
        if (rafId) cancelAnimationFrame(rafId);
        resizeObs.disconnect();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('resize', onResize);
        heroSection.removeEventListener('pointerdown', onPointerDown);
        document.removeEventListener('visibilitychange', onVisibility);
        renderer.dispose();
    };
}
