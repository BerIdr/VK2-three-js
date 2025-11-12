// src/main.js
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/* ---- MUOKKAA NÄITÄ POLKUJA TARVITTAESSA ---- */
const HDR_FILE = "dark.hdr";            // public/hdrs/dark.hdr (tai esim. studio_small_03_1k.hdr)
const GLTF_PATH = "/models/scene.gltf"; // public/models/scene.gltf
/* -------------------------------------------- */

let scene, camera, renderer, controls;

init();
loadEnvironment();
addContent();        // valot + ground + apuruudukko
loadExternalModel(); // lataa malli ja NOSTAA sen maantasolle
animate();

/* ========== INIT ========== */
function init() {
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(4, 2.2, 6);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  // Akselit ja ruudukko (Y=0 taso näkyviin)
  scene.add(new THREE.AxesHelper(2));
  scene.add(new THREE.GridHelper(20, 20));

  window.addEventListener("resize", onResize);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/* ========== ENV MAP (HDR) ========== */
function loadEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  new RGBELoader()
    .setPath("/hdrs/") // tiedosto: public/hdrs/<HDR_FILE>
    .load(
      HDR_FILE,
      (hdrTex) => {
        const envMap = pmrem.fromEquirectangular(hdrTex).texture;
        scene.environment = envMap;  // valaistus PBR-materiaaleille
        scene.background  = envMap;  // näkyvä tausta (valinnainen)
        hdrTex.dispose();
        pmrem.dispose();
      },
      undefined,
      (err) => {
        console.error("HDR load failed:", err);
        scene.background = new THREE.Color(0x202530); // fallback
      }
    );
}

/* ========== VALOT + GROUND ========== */
function addContent() {
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(5, 8, 3);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  scene.add(dir);

  const ambient = new THREE.AmbientLight(0xffffff, 0.18);
  scene.add(ambient);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 64),
    new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.95 })
  );
  ground.rotation.set(-Math.PI / 2, 0, 0);
  ground.receiveShadow = true;
  scene.add(ground);
}

/* ========== GLTF-MALLIN LATAUS ========== */
function loadExternalModel() {
  const loader = new GLTFLoader();

  loader.load(
    GLTF_PATH, // esim. /models/scene.gltf
    (gltf) => {
      const model = gltf.scene;

      // perusasetukset
      model.position.set(0, 0, 0);
      model.scale.set(1, 1, 1);

      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material && o.material.map) {
            o.material.map.colorSpace = THREE.SRGBColorSpace;
            o.material.needsUpdate = true;
          }
        }
      });

      // (valinnainen) skaalaa “järkevän” kokoiseksi, esim. max-mitta ~3 m
      autoScale(model, 3.0);

      // NOSTA mallin alin kohta Y=0 tasolle (ei uppoa lattian alle)
      placeOnGround(model);

      scene.add(model);

      // Kohdista kamera malliin
      fitCameraToObject(camera, model, controls);
    },
    undefined,
    (err) => console.error("GLTF load error:", err)
  );
}

/* ========== ANIMATE ========== */
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

/* ========== APUFUNKTIO: nosta maantasolle ========== */
function placeOnGround(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const minY = box.min.y;     // alin kohta maailmankoord.
  object.position.y += -minY; // nosta niin että minY osuu 0:aan
  object.updateMatrixWorld(true);
}

/* ========== APU: automaattinen skaalaus ========== */
function autoScale(object, desiredMaxSize = 3.0) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = desiredMaxSize / maxDim;
  object.scale.multiplyScalar(scale);
  object.updateMatrixWorld(true);
}

/* ========== APU: kamera kohdistus objektiin ========== */
function fitCameraToObject(cam, object, controls, offset = 1.2) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const maxDim = Math.max(size.x, size.y, size.z);
  const fov = cam.fov * (Math.PI / 180);
  let cameraZ = Math.abs((maxDim / 2) / Math.tan(fov / 2));
  cameraZ *= offset;

  cam.position.set(center.x + cameraZ, center.y + cameraZ * 0.6, center.z + cameraZ);
  cam.near = Math.max(0.01, cameraZ / 100);
  cam.far = cameraZ * 100;
  cam.updateProjectionMatrix();

  if (controls) {
    controls.target.copy(center);
    controls.update();
  } else {
    cam.lookAt(center);
  }
}
