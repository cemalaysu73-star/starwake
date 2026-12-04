/* =========================================================================
 *  assets.js — loads the CC0 photoscanned assets (Poly Haven) that ship in
 *  /assets: tiling ground textures and a few nature models.
 *  Includes a tiny glTF 2.0 reader (positions / normals / uvs / indices +
 *  PBR textures) so no extra loader library is needed. If anything fails
 *  (e.g. the game is opened from file://) the game falls back to its
 *  procedural look — assets are an enhancement, never a requirement.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const BASE = "assets/";
  const TEXTURES = { grass: "leafy_grass", rock: "rock_face_03", sand: "coast_sand_01", snow: "snow_02", dirt: "brown_mud_rocks_01", bark: "bark_brown_02" };
  const MODELS = ["moon_rock_02", "moon_rock_03", "rock_09", "fern_02", "shrub_sorrel_01"];
  /* Poly Haven ships the leaf cut-out as a separate map the glTF does not reference */
  const ALPHA = { fern_02: 1, shrub_sorrel_01: 1 };
  /* leaf-cluster cards composited from Poly Haven leaf atlases (see assets/README.md) */
  const CARDS = { broad: "leaves_broad", willow: "leaves_willow", fan: "fronds_fan", strip: "frond_strip" };

  const A = { ready: false, failed: false, tex: {}, models: {}, loaded: 0, total: 0 };
  const loader = new THREE.TextureLoader();

  function loadTex(url, opts) {
    return new Promise((resolve, reject) => {
      loader.load(url, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (opts && opts.srgb) t.encoding = THREE.sRGBEncoding;
        if (opts && opts.flipY === false) t.flipY = false;
        A.loaded++; if (A.onProgress) A.onProgress(A.loaded, A.total);
        resolve(t);
      }, undefined, () => reject(new Error("texture " + url)));
    });
  }

  const COMP = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

  async function loadModel(name) {
    const dir = BASE + "models/" + name + "/";
    const g = await (await fetch(dir + name + ".gltf")).json();
    const bin = await (await fetch(dir + g.buffers[0].uri)).arrayBuffer();
    A.loaded += 2; if (A.onProgress) A.onProgress(A.loaded, A.total);

    const accessor = (i) => {
      const a = g.accessors[i], bv = g.bufferViews[a.bufferView];
      const C = COMP[a.componentType];
      const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
      const n = SIZE[a.type] * a.count;
      return new C(bin.slice(off, off + n * C.BYTES_PER_ELEMENT));
    };

    /* one geometry per node — multi-node files are variant collections */
    const geos = [];
    for (const node of g.nodes) {
      if (node.mesh === undefined) continue;
      const prim = g.meshes[node.mesh].primitives[0];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(accessor(prim.attributes.POSITION), 3));
      if (prim.attributes.NORMAL !== undefined) geo.setAttribute("normal", new THREE.BufferAttribute(accessor(prim.attributes.NORMAL), 3));
      if (prim.attributes.TEXCOORD_0 !== undefined) geo.setAttribute("uv", new THREE.BufferAttribute(accessor(prim.attributes.TEXCOORD_0), 2));
      if (prim.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(accessor(prim.indices), 1));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      /* stand it on the origin: centred in x/z, base at y = 0 */
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      geo.computeBoundingBox();
      const s = new THREE.Vector3(); geo.boundingBox.getSize(s);
      geo.userData.size = Math.max(s.x, s.y, s.z);
      geo.userData.height = s.y;
      geos.push(geo);
    }

    const md = g.materials[0], pbr = md.pbrMetallicRoughness || {};
    const img = (texInfo) => dir + g.images[g.textures[texInfo.index].source].uri;
    const [map, normalMap, arm] = await Promise.all([
      pbr.baseColorTexture ? loadTex(img(pbr.baseColorTexture), { srgb: true, flipY: false }) : null,
      md.normalTexture ? loadTex(img(md.normalTexture), { flipY: false }) : null,
      pbr.metallicRoughnessTexture ? loadTex(img(pbr.metallicRoughnessTexture), { flipY: false }) : null,
    ]);
    const alphaMap = ALPHA[name] ? await loadTex(dir + "textures/" + name + "_alpha_1k.jpg", { flipY: false }) : null;
    const mat = new THREE.MeshStandardMaterial({
      map, normalMap, roughnessMap: arm, alphaMap, roughness: 1, metalness: 0,
      alphaTest: md.alphaMode === "MASK" ? (md.alphaCutoff || 0.5) : 0,
      side: md.doubleSided && md.alphaMode === "MASK" ? THREE.DoubleSide : THREE.FrontSide,
    });
    /* glTF normal maps use flipped green relative to three's default */
    if (normalMap) mat.normalScale.set(1, -1);
    return { geos, mat };
  }

  A.load = async function (onProgress) {
    A.onProgress = onProgress;
    A.total = Object.keys(TEXTURES).length * 2 + MODELS.length * 5 + Object.keys(ALPHA).length + Object.keys(CARDS).length;
    try {
      const texJobs = Object.entries(TEXTURES).map(async ([k, name]) => {
        const dir = BASE + "textures/" + name + "/";
        const [c, n] = await Promise.all([loadTex(dir + "diff.jpg", { srgb: k === "bark" }), loadTex(dir + "nor.jpg")]);
        A.tex[k] = { color: c, normal: n };
      });
      const modelJobs = MODELS.map(async (m) => { A.models[m] = await loadModel(m); });
      A.leaf = {};
      const cardJobs = Object.entries(CARDS).map(async ([k, f]) => {
        const t = await loadTex(BASE + "generated/" + f + ".png", { srgb: true });
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        A.leaf[k] = t;
      });
      await Promise.all(texJobs.concat(modelJobs, cardJobs));
      A.tex.bark.color.repeat.set(1.5, 3); A.tex.bark.normal.repeat.set(1.5, 3);
      A.ready = true;
    } catch (e) {
      A.failed = true;
      console.warn("[assets] HD assets unavailable, using procedural fallback:", e.message);
    }
    return A.ready;
  };

  SW.Assets = A;
})(window.SW = window.SW || {});
