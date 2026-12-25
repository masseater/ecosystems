import type { Morpheme } from "./tokenize.ts";

/** @hime5 textlint-rule-preset-ja.parts.noun */
const NOUN = "名詞";

/** @hime5 textlint-rule-preset-ja.parts.verb */
const VERB = "動詞";

/** @hime5 textlint-rule-preset-ja.parts.auxiliary */
const AUXILIARY = "助動詞";

/** @hime5 textlint-rule-preset-ja.parts.particle */
const PARTICLE = "助詞";

/** @hime5 textlint-rule-preset-ja.parts.topic-particle */
const TOPIC_PARTICLE = "係助詞";

/** @hime5 textlint-rule-preset-ja.parts.dependent */
const DEPENDENT = "非自立";

/** @hime5 textlint-rule-preset-ja.parts.plain-form */
const PLAIN_FORM = "基本形";

/** @hime5 textlint-rule-preset-ja.parts.topic */
const TOPIC = "は";

export const isNoun = ({ pos }: Morpheme): boolean => pos === NOUN;

export const isDependentNoun = (morpheme: Morpheme): boolean =>
  isNoun(morpheme) && morpheme.pos_detail_1 === DEPENDENT;

export const isVerb = ({ pos }: Morpheme): boolean => pos === VERB;

export const isAuxiliary = ({ pos }: Morpheme): boolean => pos === AUXILIARY;

export const isParticle = ({ pos }: Morpheme): boolean => pos === PARTICLE;

export const isTopicParticle = (morpheme: Morpheme): boolean =>
  isParticle(morpheme) && morpheme.pos_detail_1 === TOPIC_PARTICLE;

export const isTopicMarker = (morpheme: Morpheme): boolean =>
  isTopicParticle(morpheme) && morpheme.basic_form === TOPIC;

export const isPlainForm = ({ conjugated_form }: Morpheme): boolean =>
  conjugated_form === PLAIN_FORM;
