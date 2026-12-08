/**
 * Ratio the pointer position returns to when it leaves, so effects rest in the middle.
 * @hime5 react-ui.pointer.center
 */
const CENTER = "0.5";

/**
 * Attribute present while the pointer is over a stage, letting CSS switch hover effects on.
 * @hime5 react-ui.pointer.attribute
 */
const POINTER_ATTRIBUTE = "data-pointer";

/**
 * Selector of the layers inside a stage that follow the pointer across the viewport.
 * @hime5 react-ui.pointer.stage-layer
 */
const STAGE_LAYER = "[data-stage-layer]";

/** Bounding box fields used to locate the pointer. */
type RectSide = "left" | "top" | "width" | "height";

/** Parts of a pointer event needed to place the pointer on its element. */
export type PointerSource = Readonly<{
  currentTarget: HTMLElement;
  clientX: number;
  clientY: number;
}>;

/** Parts of a pointer event needed to reset the element it left. */
export type PointerStage = Readonly<{ currentTarget: HTMLElement }>;

/** Turns a client position and box into horizontal and vertical ratios. */
type Locate = (
  pointer: Readonly<{ clientX: number; clientY: number; rect: Readonly<Record<RectSide, number>> }>,
) => Readonly<{ ratioX: number; ratioY: number }>;

/** Chooses which elements receive the pointer ratios from a stage. */
type Targets = (stage: HTMLElement) => readonly HTMLElement[];

/** Gives the stage element alone. */
const self: Targets = (stage) => [stage];

/** Gives the marked layers inside the stage. */
const stageLayers: Targets = (stage) => [...stage.querySelectorAll<HTMLElement>(STAGE_LAYER)];

/** Sets the pointer ratios as CSS variables and toggles the hover attribute on each element. */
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

/** Builds a pointer move handler from a way to locate the pointer and the elements to update. */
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

/** Builds a pointer leave handler that recenters the elements and clears the hover attribute. */
const pointerReleaser =
  (targets: Targets) =>
  ({ currentTarget }: PointerStage): void => {
    place(targets(currentTarget), { active: false, ratioX: CENTER, ratioY: CENTER });
  };

/** Pointer move handler that sets the ratios relative to the hovered element itself. */
export const followPointer = pointerFollower(
  ({ clientX, clientY, rect }) => ({
    ratioX: (clientX - rect.left) / rect.width,
    ratioY: (clientY - rect.top) / rect.height,
  }),
  self,
);

/** Pointer move handler that sets viewport-relative ratios on the stage's marked layers. */
export const followViewportPointer = pointerFollower(
  ({ clientX, clientY }) => ({
    ratioX: clientX / globalThis.innerWidth,
    ratioY: clientY / globalThis.innerHeight,
  }),
  stageLayers,
);

/** Pointer leave handler that recenters the hovered element. */
export const releasePointer = pointerReleaser(self);

/** Pointer leave handler that recenters the stage's marked layers. */
export const releaseStageLayers = pointerReleaser(stageLayers);
