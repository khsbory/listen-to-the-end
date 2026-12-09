import { createLibrary, defineComponent, isElementNode, type ElementNode } from "@openuidev/lang-core";
import { z } from "zod";

const detailsSchema = z.object({
  title: z.string().trim().min(1),
  time: z.string().trim().min(1),
  room: z.string().trim().min(1),
});

export type ChoiceDetails = z.infer<typeof detailsSchema>;

export const cardDefinition = defineComponent({
  name: "ChoiceCard",
  description: "A single festival session, with its original title, time and room.",
  props: detailsSchema,
  component: null,
});

export const listDefinition = defineComponent({
  name: "ChoiceList",
  description: "The list of separate festival session cards, in schedule order.",
  props: z.object({ cards: z.array(cardDefinition.ref) }),
  component: null,
});

export const choiceSchemaLibrary = createLibrary({
  root: listDefinition.name,
  components: [listDefinition, cardDefinition],
});

export function readChoices(cards: unknown) {
  const choices: { id: string; details: ChoiceDetails; node: ElementNode }[] = [];
  if (!Array.isArray(cards)) return choices;

  const seen = new Set<string>();
  for (const node of cards) {
    if (!isElementNode(node) || node.typeName !== cardDefinition.name) continue;
    const id = node.statementId ?? node.componentId;
    const details = detailsSchema.safeParse(node.props);
    if (!id || seen.has(id) || !details.success) continue;
    seen.add(id);
    choices.push({ id, details: details.data, node });
  }
  return choices;
}
