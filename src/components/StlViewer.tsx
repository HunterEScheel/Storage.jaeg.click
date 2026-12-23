import { useEffect, useRef, useState } from 'react';
import {
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { messageOf } from '../ui';

/** Loaded on demand (three.js is most of this app's weight). STL has no units; slicers read it as mm. */
export default function StlViewer({ blob }: { blob: Blob }) {
  const holder = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState('Opening the model…');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let cleanup = () => {};
    blob
      .arrayBuffer()
      .then((buffer) => {
        if (stopped) return;
        const view = show(holder.current!, buffer);
        cleanup = view.dispose;
        setInfo(view.info);
      })
      .catch((e) => !stopped && setError(messageOf(e)));
    return () => {
      stopped = true;
      cleanup();
    };
  }, [blob]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div ref={holder} className="min-h-0 flex-1 overflow-hidden rounded-lg bg-zinc-950" />
      {error ? (
        <p className="text-sm text-red-400">Can't show this model: {error}</p>
      ) : (
        <p className="text-xs text-zinc-400">{info}</p>
      )}
    </div>
  );
}

function show(holder: HTMLElement, buffer: ArrayBuffer) {
  const geometry = new STLLoader().parse(buffer);
  const count = geometry.getAttribute('position')?.count ?? 0;
  if (!count) throw new Error('the file has no triangles in it');
  const size = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never).getSize(new Vector3());
  geometry.center();
  const radius = Math.max(size.length() / 2, 0.001);

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  holder.append(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#09090b');
  // Flat shading takes the normals from the triangles; many STLs store wrong ones.
  const material = new MeshStandardMaterial({ color: '#a5b4fc', roughness: 0.65, flatShading: true, side: 2 });
  scene.add(new Mesh(geometry, material), new HemisphereLight('#ffffff', '#3f3f46', 1.6));

  // Models are printed with Z up. The light rides on the camera, so no side is ever dark.
  const camera = new PerspectiveCamera(40, 1, radius / 100, radius * 100);
  camera.up.set(0, 0, 1);
  camera.position.set(0.7, -1, 0.6).setLength(radius * 3.1);
  const light = new DirectionalLight('#ffffff', 2);
  light.position.set(1, 1.5, 1);
  camera.add(light);
  scene.add(camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener('change', draw);
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = holder;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(holder);
  controls.update();

  const mm = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return {
    info: `${mm(size.x)} × ${mm(size.y)} × ${mm(size.z)} mm · ${(count / 3).toLocaleString()} triangles · drag to turn, scroll to zoom`,
    dispose() {
      resize.disconnect();
      controls.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
