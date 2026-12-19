// DC motor damped rocking model. Tesla Q7: without a commutator the stable
// equilibrium is theta = pi when alpha = +k * motorTorque - b * omega.

import { MOTOR_N, MOTOR_AREA, MOTOR_SIDE, motorTorque, commutatedSign, sideForce, maxTorque } from "../induction-physics.js";

export const MOTOR_K = 900;
export const MOTOR_B = 14;
export const SETTLE_THETA = Math.PI;

export function motorAlpha(theta, omega, I, B, commutator, k = MOTOR_K, b = MOTOR_B) {
  const tau = motorTorque(MOTOR_N, I, MOTOR_AREA, B, theta, commutator);
  return k * tau - b * omega;
}

export function stepMotor(state, dt, I, B, commutator) {
  const alpha = motorAlpha(state.theta, state.omega, I, B, commutator);
  state.omega += alpha * dt;
  state.theta += state.omega * dt;
  const twoPi = Math.PI * 2;
  state.theta = ((state.theta % twoPi) + twoPi) % twoPi;
  return state;
}

export function settleWithoutCommutator({ I = 1, B = 0.3, theta0 = 0.35, omega0 = 0, seconds = 8, dt = 1 / 72 } = {}) {
  const st = { theta: theta0, omega: omega0 };
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) stepMotor(st, dt, I, B, false);
  return st;
}

export function motorReadouts(I, B, theta, commutator) {
  return {
    F: sideForce(MOTOR_N, I, MOTOR_SIDE, B),
    tau: motorTorque(MOTOR_N, I, MOTOR_AREA, B, theta, commutator),
    tauMax: maxTorque(MOTOR_N, I, MOTOR_AREA, B),
    sign: commutatedSign(theta, commutator)
  };
}

/** Visual coil yaw: armature rotation equals the physics angle theta. */
export function visualCoilAngle(theta) {
  return theta;
}
