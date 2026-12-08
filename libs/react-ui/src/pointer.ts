/** @hime5 react-ui.pointer.center */
const CENTER = "0.5";

/** @hime5 react-ui.pointer.attribute */
const POINTER_ATTRIBUTE = "data-pointer";

/** @hime5 react-ui.pointer.stage-layer */
const STAGE_LAYER = "[data-stage-layer]";

/** @hime5 react-ui.pointer.rect-side */
type RectSide = "left" | "top" | "width" | "height";

/** @hime5 react-ui.pointer.pointer-source */
export type PointerSource = Readonly<{
  currentTarget: HTMLElement;
  clientX: number;
  clientY: number;
}>;

/** @hime5 react-ui.pointer.pointer-stage */
export type PointerStage = Readonly<{ currentTarget: HTMLElement }>;

/** @hime5 react-ui.pointer.locate */
type Locate = (
  pointer: Readonly<{ clientX: number; clientY: number; rect: Readonly<Record<RectSide, number>> }>,
) => Readonly<{ ratioX: number; ratioY: number }>;

/** @hime5 react-ui.pointer.targets */
type Targets = (stage: HTMLElement) => readonly HTMLElement[];

const self: Targets = (stage) => [stage];

const stageLayers: Targets = (stage) => [...stage.querySelectorAll<HTMLElement>(STAGE_LAYER)];

const place = (
  targets: readonly HTMLElement[],
  pointer: Readonly<{ active: boolean; ratioX: string; ratioY: string }>,
): void => {
  for (const target of targets) {
    target.toggleAttribute(POINTER_ATTRIBUTE, pointer.active);
    target.style.setProperty("--mx", pointer.ratioX);
    target.style.setProperty("--my", pointer.ratioY);
  }
};

const pointerFollower =
  (locate: Locate, targets: Targets) =>
  (event: PointerSource): void => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const { ratioX, ratioY } = locate({
      clientX: event.clientX,
      clientY: event.clientY,
      rect: { left, top, width, height },
    });
    place(targets(event.currentTarget), {
      active: true,
      ratioX: String(ratioX),
      ratioY: String(ratioY),
    });
  };

const pointerReleaser =
  (targets: Targets) =>
  ({ currentTarget }: PointerStage): void => {
    place(targets(currentTarget), { active: false, ratioX: CENTER, ratioY: CENTER });
  };

export const followPointer = pointerFollower(
  ({ clientX, clientY, rect }) => ({
    ratioX: (clientX - rect.left) / rect.width,
    ratioY: (clientY - rect.top) / rect.height,
  }),
  self,
);

export const followViewportPointer = pointerFollower(
  ({ clientX, clientY }) => ({
    ratioX: clientX / globalThis.innerWidth,
    ratioY: clientY / globalThis.innerHeight,
  }),
  stageLayers,
);

export const releasePointer = pointerReleaser(self);

export const releaseStageLayers = pointerReleaser(stageLayers);
