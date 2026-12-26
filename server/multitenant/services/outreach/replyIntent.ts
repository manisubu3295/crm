/** Sorts a reply so a person sees the promising ones first. Plain rules, English and Tamil. */
export type ReplyIntent = "not_interested" | "demo" | "price" | "interested" | "question" | "other";

const RULES: Array<[ReplyIntent, RegExp]> = [
  // Refusals first: "not interested" contains "interested".
  ["not_interested", /\bnot\s+(interested|required|needed|now)\b|\bno\s+(thanks|need)\b|\b(don'?t|do not)\s+(need|want)\b|\balready\s+(have|using)\b|\bvendam\b|வேண்டாம்|விருப்பம்\s*இல்லை/i],
  ["demo", /\b(demo|trial)\b|\bshow\s+me\b|டெமோ/i],
  ["price", /\b(price|pricing|cost|charges?|rate|quote|quotation|how\s+much|evlo|evalo)\b|விலை|எவ்வளவு/i],
  ["interested", /^\s*(yes|yeah|ok|okay|sure|aama|ஆம்|சரி)\b|\b(interested|call\s+me|send\s+(details|brochure)|more\s+details|tell\s+me\s+more)\b|விவரம்/i],
  ["question", /\?|\b(how|what|when|where|can|does|is\s+it)\b|எப்படி|என்ன/i],
];

export function classifyReply(text: string): ReplyIntent {
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";
}

export const HOT_INTENTS: ReplyIntent[] = ["demo", "price", "interested"];
export const INTENT_LABEL: Record<ReplyIntent, string> = {
  not_interested: "not interested", demo: "wants a demo", price: "asked the price",
  interested: "interested", question: "has a question", other: "replied",
};
