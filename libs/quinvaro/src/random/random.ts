/** @hime5 quinvaro.random.modulus */
const MODULUS = 2_147_483_647;

/** @hime5 quinvaro.random.multiplier */
const MULTIPLIER = 16_807;

export const lehmer = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * MULTIPLIER) % MODULUS;
    return state / MODULUS;
  };
};
