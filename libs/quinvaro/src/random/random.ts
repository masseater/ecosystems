/** @hime5 quinvaro.random.modulus */
const MODULUS = 2_147_483_647;

/** @hime5 quinvaro.random.multiplier */
const MULTIPLIER = 16_807;

/** @hime5 quinvaro.random.none */
const NONE = 0;

/** @hime5 quinvaro.random.fallback-state */
const FALLBACK_STATE = 1;

const firstState = (seed: number): number => {
  const state = ((Math.trunc(seed) % MODULUS) + MODULUS) % MODULUS;
  if (state > NONE) {
    return state;
  }
  return FALLBACK_STATE;
};

export const lehmer = (seed: number): (() => number) => {
  let state = firstState(seed);
  return () => {
    state = (state * MULTIPLIER) % MODULUS;
    return state / MODULUS;
  };
};
