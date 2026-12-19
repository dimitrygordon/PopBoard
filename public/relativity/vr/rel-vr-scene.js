// Relativity VR stationary tabletop diorama. No Lightspeed Ride, no cockpit flight.

import { derived, lengthContract } from "./rel-vr-model.js";

const TABLE_Y = 0.78;

export function buildRelativityScene(THREE, eyeY) {
  const root = new THREE.Group();
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.06, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x3a4d63, roughness: 0.55, metalness: 0.12 })
  );
  table.position.set(0, TABLE_Y, -0.85);
  root.add(table);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const clock = new THREE.Group();
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x56b4e9, metalness: 0.4, roughness: 0.3 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.18), mirrorMat);
  const bot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.18), mirrorMat);
  top.position.set(-0.42, TABLE_Y + 0.42, -0.85);
  bot.position.set(-0.42, TABLE_Y + 0.08, -0.85);
  const photon = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  photon.position.copy(bot.position);
  clock.add(top, bot, photon);
  root.add(clock);

  const train = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xe69f00, roughness: 0.45 })
  );
  train.position.set(0.18, TABLE_Y + 0.12, -0.85);
  root.add(train);

  const flashA = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xd55e00 })
  );
  const flashB = flashA.clone();
  flashA.position.set(-0.12, TABLE_Y + 0.18, -0.7);
  flashB.position.set(0.36, TABLE_Y + 0.18, -0.7);
  root.add(flashA, flashB);

  const mink = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.32),
    new THREE.MeshBasicMaterial({ color: 0x18222e })
  );
  mink.position.set(0.52, TABLE_Y + 0.28, -0.55);
  mink.rotation.y = -0.3;
  root.add(mink);

  const light = new THREE.DirectionalLight(0xffffff, 1.1);
  light.position.set(0.4, 2.2, 0.6);
  root.add(light);
  root.add(new THREE.AmbientLight(0x8899aa, 0.55));

  return { root, table, clock, photon, train, flashA, flashB, mink, eyeY };
}

export function updateRelativityScene(bits, state, t) {
  const d = derived(state);
  const len = lengthContract(0.5, state.beta);
  bits.train.scale.x = Math.max(0.25, len.L_parallel / 0.5);
  bits.clock.visible = state.bench === "clock" || state.bench === "minkowski";
  bits.train.visible = state.bench === "length" || state.bench === "simultaneity";
  bits.flashA.visible = state.bench === "simultaneity";
  bits.flashB.visible = state.bench === "simultaneity";
  bits.mink.visible = state.bench === "minkowski";
  if (state.playing) {
    const phase = (t * (0.6 / Math.max(0.2, d.gamma))) % 1;
    const y0 = bits.clock.children[1].position.y;
    const y1 = bits.clock.children[0].position.y;
    bits.photon.position.y = phase < 0.5 ? y0 + (y1 - y0) * (phase * 2) : y1 - (y1 - y0) * ((phase - 0.5) * 2);
  }
  const flashOn = state.playing ? Math.sin(t * 4) > 0 : true;
  bits.flashA.material.color.set(flashOn ? 0xf0e442 : 0xd55e00);
  bits.flashB.material.color.set(flashOn ? 0xf0e442 : 0xd55e00);
}
