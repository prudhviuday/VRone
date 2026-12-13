import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, TextureLoader,
} from 'three';

export function addRehearsalSet(scene, floor) {
  const set = new Group();
  set.name = 'Concrete rehearsal set';
  set.position.set(0, 0, -4.3);
  scene.add(set);

  const wall = new MeshStandardMaterial({ color: 0x8a939b, roughness: 0.94 });
  const trim = new MeshStandardMaterial({ color: 0x293540, roughness: 0.78 });
  const warm = new MeshBasicMaterial({ color: 0xffca88 });
  const cool = new MeshBasicMaterial({ color: 0xafdaff });

  function box(name, material, size, position) {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.name = name;
    mesh.position.set(...position);
    set.add(mesh);
  }

  box('Concrete backdrop', wall, [7.4, 3.3, 0.14], [0, 1.65, 0]);
  box('Backdrop baseboard', trim, [7.45, 0.15, 0.2], [0, 0.075, 0.07]);
  for (const [x, light] of [[-2.35, warm], [2.35, cool]]) {
    box('Light housing', trim, [0.18, 2.45, 0.12], [x, 1.38, 0.13]);
    box('Diffused light strip', light, [0.065, 2.12, 0.025], [x, 1.38, 0.204]);
    box('Stage equipment plinth', trim, [0.53, 0.30, 0.45], [x, 0.15, 0.43]);
  }

  const loader = new TextureLoader();
  const base = import.meta.env.BASE_URL + 'stage/';
  function applyTexture(name, channel, colorSpace) {
    loader.load(base + name, texture => {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.repeat.set(2, 1);
      if (colorSpace) texture.colorSpace = colorSpace;
      wall[channel] = texture;
      wall.needsUpdate = true;

      const floorTexture = texture.clone();
      floorTexture.repeat.set(8, 8);
      floorTexture.needsUpdate = true;
      floor.material[channel] = floorTexture;
      floor.material.needsUpdate = true;
    }, undefined, error => console.warn('Rehearsal texture unavailable:', name, error));
  }
  applyTexture('concrete_diff_1k.jpg', 'map', SRGBColorSpace);
  applyTexture('concrete_rough_1k.jpg', 'roughnessMap');
}
