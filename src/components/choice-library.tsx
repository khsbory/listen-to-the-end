"use client";

import { createLibrary, type ComponentRenderProps } from "@openuidev/react-lang";
import { createContext, useContext, useId } from "react";

import { cardDefinition, listDefinition, readChoices, type ChoiceDetails } from "@/lib/choice-schema";

export const SelectionContext = createContext<{
  selectedId: string | null;
  canSelect: boolean;
  select: (id: string) => void;
} | null>(null);

const CardContext = createContext({ id: "", suffix: "" });

export function SessionDetails({ time, room, id }: Pick<ChoiceDetails, "time" | "room"> & { id?: string }) {
  return (
    <dl id={id} className="session-details">
      <div><dt>Time</dt><dd>{time}</dd></div>
      <div><dt>Room</dt><dd>{room}</dd></div>
    </dl>
  );
}

function ChoiceCard({ props: { title, time, room } }: ComponentRenderProps<ChoiceDetails>) {
  const { id, suffix } = useContext(CardContext);
  const selection = useContext(SelectionContext);
  const headingId = useId();
  const detailsId = useId();
  const selected = selection?.selectedId === id;

  if (!id) return null;

  return (
    <article
      aria-labelledby={headingId}
      className="choice-card"
      data-selected={selected}
      data-testid="choice-card"
    >
      <h3 id={headingId}>{title}</h3>
      <SessionDetails id={detailsId} time={time} room={room} />
      <button
        type="button"
        className="choice-button"
        aria-label={suffix ? "Select " + title + suffix : undefined}
        aria-describedby={detailsId}
        aria-pressed={selected}
        aria-disabled={!selection?.canSelect}
        onClick={() => selection?.canSelect && selection.select(id)}
      >
        Select {title}
      </button>
      {selected && <p className="selected-label">Selected</p>}
    </article>
  );
}

function ChoiceList({ props: { cards }, renderNode }: ComponentRenderProps<{ cards: unknown }>) {
  const choices = readChoices(cards);
  const titleCounts = new Map<string, number>();
  const detailsCounts = new Map<string, number>();
  for (const { details } of choices) {
    const title = details.title.toLowerCase();
    const identity = JSON.stringify([title, details.time, details.room]);
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
    detailsCounts.set(identity, (detailsCounts.get(identity) ?? 0) + 1);
  }

  return (
    <ul className="choice-list" role="list">
      {choices.map(({ id, details, node }) => {
        const title = details.title.toLowerCase();
        const identity = JSON.stringify([title, details.time, details.room]);
        const duplicateTitle = (titleCounts.get(title) ?? 0) > 1;
        const duplicateDetails = (detailsCounts.get(identity) ?? 0) > 1;
        const qualifier = duplicateDetails ? ", " + id : "";
        const suffix = duplicateTitle ? " (" + details.time + ", " + details.room + qualifier + ")" : "";
        // Use source identity because forward references disappear until their statements arrive.
        return (
          <li key={id}>
            <CardContext.Provider value={{ id, suffix }}>
              {renderNode(node)}
            </CardContext.Provider>
          </li>
        );
      })}
    </ul>
  );
}

export const choiceLibrary = createLibrary({
  root: listDefinition.name,
  components: [
    { ...listDefinition, component: ChoiceList },
    { ...cardDefinition, component: ChoiceCard },
  ],
});
