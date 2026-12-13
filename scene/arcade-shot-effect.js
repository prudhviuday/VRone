import { BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';

export function createArcadeShotEffect(root) {
  const group = new Group();
  group.visible = false;
  root.add(group);
  const points = new Float32BufferAttribute(new Float32Array(6), 3);
  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute('position', points);
  const line = new Line(lineGeometry, new LineBasicMaterial({
    color: 0xffcc69, transparent: true, opacity: 0.85, depthWrite: false,
  }));
  line.frustumCulled = false;
  const sphere = new SphereGeometry(0.07, 8, 5);
  const glow = new MeshBasicMaterial({color: 0xffe6ad, transparent: true, depthWrite: false});
  const pulse = new Mesh(sphere, glow);
  const flash = new Mesh(sphere, new MeshBasicMaterial({
    color: 0xffde92, toneMapped: false, depthWrite: false,
  }));
  group.add(line, pulse, flash);
  const start = new Vector3();
  const target = new Vector3();
  let shotTime = -Infinity;

  return {
    fire(origin, end, time) {
      start.copy(origin);
      target.copy(end);
      shotTime = time;
    },
    reset() { shotTime = -Infinity; group.visible = false; },
    update(time, enabled) {
      const age = time - shotTime;
      group.visible = enabled && age >= 0 && age < 0.10;
      if (!group.visible) return;
      const progress = Math.min(1, age / 0.032);
      flash.visible = age < 0.045;
      flash.position.copy(start);
      flash.scale.set(1.35, 1.35, 2.1);
      flash.lookAt(target);
      pulse.position.copy(start).lerp(target, progress);
      points.setXYZ(0, start.x, start.y, start.z);
      points.setXYZ(1, pulse.position.x, pulse.position.y, pulse.position.z);
      points.needsUpdate = true;
      line.material.opacity = 0.8 * (1 - age / 0.10);
      glow.opacity = 1 - age / 0.10;
    },
  };
}
