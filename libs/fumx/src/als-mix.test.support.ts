import { Array as Arr, Option, String as Str, pipe } from "effect";

import { FIRST, indexIn, timeOf } from "./als-xml.test.support.ts";

/** @hime5 fumx.test.als-mix.gain-point */
export interface GainPoint {
  readonly beat: number;
  readonly gain: number;
}

/** @hime5 fumx.test.als-mix.mix-spec */
export interface MixSpec {
  readonly volume: number;
  readonly pan: number;
  readonly send: number;
  readonly automation: readonly GainPoint[];
}

const withManual = (xml: string, element: string, value: number): string => {
  const start = indexIn({ text: xml, search: element, from: FIRST });
  const at = indexIn({ text: xml, search: "<Manual Value=", from: start });
  const end = indexIn({ text: xml, search: "/>", from: at });
  return `${pipe(xml, Str.slice(FIRST, at))}<Manual Value="${String(value)}" ${pipe(xml, Str.slice(end))}`;
};

/** @hime5 fumx.test.als-mix.target-id-prefix */
const TARGET_ID_PREFIX = '<AutomationTarget Id="';

const floatEvent = (point: GainPoint, event: number): string => {
  const time = timeOf({ beat: point.beat, id: event });
  return `<FloatEvent Id="${String(event)}" Time="${String(time)}" Value="${String(point.gain)}" />`;
};

const withAutomation = (xml: string, points: readonly GainPoint[]): string => {
  const volume = indexIn({ text: xml, search: "<Volume>", from: FIRST });
  const idStart =
    indexIn({ text: xml, search: TARGET_ID_PREFIX, from: volume }) + TARGET_ID_PREFIX.length;
  const idEnd = indexIn({ text: xml, search: '">', from: idStart });
  const id = Str.slice(idStart, idEnd)(xml);
  const events = pipe(points, Arr.map(floatEvent), Arr.join(""));
  const envelope = `<Envelopes><AutomationEnvelope Id="0"><EnvelopeTarget><PointeeId Value="${id}" /></EnvelopeTarget><Automation><Events>${events}</Events><AutomationTransformViewState><IsTransformPending Value="false" /><TimeAndValueTransforms /></AutomationTransformViewState></Automation></AutomationEnvelope></Envelopes>`;
  return pipe(xml, Str.replace("<Envelopes />", envelope));
};

const mixed =
  (xml: string) =>
  (given: MixSpec): string => {
    const loud = withManual(xml, "<Volume>", given.volume);
    const panned = withManual(loud, "<Pan>", given.pan);
    const sent = withManual(panned, "<Send>", given.send);
    return withAutomation(sent, given.automation);
  };

/** @hime5 fumx.test.als-mix.mixing */
export type Mixing = Readonly<{ xml: string; mix: Option.Option<MixSpec> }>;

export const withMix = ({ xml, mix }: Mixing): string =>
  Option.match(mix, { onNone: () => xml, onSome: mixed(xml) });
