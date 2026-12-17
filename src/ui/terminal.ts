import { createInterface, emitKeypressEvents, type Key } from "node:readline";
import type { ReadStream, WriteStream } from "node:tty";
import { isCancel, select } from "@clack/prompts";

export class Cancelled extends Error {}
export class InteractionRequired extends Error {}

export function terminalText(text: string) {
  return Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 ||
      (code >= 127 && code <= 159) ||
      /\p{Cf}/u.test(character)
      ? `\\u{${code.toString(16)}}`
      : character;
  }).join("");
}

type Choice = { value: string; label: string };
export type Item = Choice & {
  group: string;
  aliases?: readonly string[];
  hint?: string;
};
type Picker = {
  message: string;
  items: Item[];
  selected: readonly string[];
  required?: boolean;
  details?: boolean;
  onToggle?: (value: string, selected: boolean) => void;
  hints?: (selected: string[]) => ReadonlyMap<string, string>;
};
type Selection = {
  selected: string[];
  action: "accept" | "back" | "details";
  item?: string;
};
export type Terminal = {
  line: (message: string) => void;
  choose: (message: string, choices: Choice[]) => Promise<string>;
  pick: (options: Picker) => Promise<Selection>;
  close: () => void;
};

function matching(items: Item[], search: string) {
  const query = search.trim().toLowerCase();
  return items.filter(({ value, label, aliases }) =>
    [value, label, ...(aliases ?? [])].some((text) =>
      text.toLowerCase().includes(query),
    ),
  );
}

function toggle(
  selection: Set<string>,
  value: string,
  onToggle: Picker["onToggle"],
) {
  if (!selection.delete(value)) selection.add(value);
  onToggle?.(value, selection.has(value));
}

function keyboardPicker(
  input: ReadStream,
  output: WriteStream,
  signal: AbortSignal,
  { message, items, selected, required, details, hints, onToggle }: Picker,
): Promise<Selection> {
  const selection = new Set(selected);
  const collapsed = new Set<string>();
  const wasRaw = input.isRaw;
  const wasFlowing = input.readableFlowing;
  let search = "";
  let cursor = 0;
  let drawn = 0;
  let hint = "";
  type Row = { group: string; label: string; item?: Item };
  let rows: Row[] = [];

  function draw() {
    const groups = Map.groupBy(matching(items, search), ({ group }) => group);
    const currentHints = hints?.([...selection]);
    rows = [...groups].flatMap(([group, entries]): Row[] => {
      const closed = collapsed.has(group) && !search;
      return [
        {
          group,
          label: `${closed ? "+" : "-"} ${group} (${entries.filter(({ value }) => selection.has(value)).length}/${entries.length})`,
        },
        ...(closed
          ? []
          : entries.map((item) => {
              const note = currentHints?.get(item.value) ?? item.hint;
              return {
                group,
                item,
                label: `  [${selection.has(item.value) ? "x" : " "}] ${item.label}${note ? ` (${note})` : ""}`,
              };
            })),
      ];
    });
    cursor = Math.max(0, Math.min(cursor, rows.length - 1));
    const limit = Math.max(
      1,
      Math.min(12, (output.rows || 24) - (details ? 7 : 6)),
    );
    const start = Math.min(
      Math.max(0, cursor - limit + 1),
      Math.max(0, rows.length - limit),
    );
    const lines = [
      `${message} (${selection.size} selected)`,
      `Search: ${search}`,
      ...rows
        .slice(start, start + limit)
        .map(
          ({ label }, index) =>
            `${start + index === cursor ? ">" : " "} ${label}`,
        ),
      ...(rows.length ? [] : ["No matches"]),
      "Up/Down move  Space toggle",
      "Left/Right group  Enter accept",
      "Ctrl+U clear  Esc back",
      ...(details ? ["Ctrl+D details"] : []),
      ...(hint ? [hint] : []),
    ];
    clear();
    const width = Math.max(1, (output.columns || 80) - 1);
    // Two cells per non-ASCII character keeps cursor movement safe on wide glyphs.
    output.write(
      lines
        .map((line) => {
          let columns = 0;
          return Array.from(terminalText(line))
            .filter((character) => {
              columns += (character.codePointAt(0) ?? 0) > 127 ? 2 : 1;
              return columns <= width;
            })
            .join("");
        })
        .join("\n"),
    );
    drawn = lines.length;
  }

  function clear() {
    if (drawn) output.write(`\r\x1b[${drawn - 1}A\x1b[J`);
    drawn = 0;
  }

  return new Promise((resolve, reject) => {
    function finish(action?: Selection["action"], item?: string) {
      input.off("keypress", keypress);
      input.off("end", cancel);
      input.off("close", cancel);
      output.off("resize", draw);
      signal.removeEventListener("abort", cancel);
      input.setRawMode(wasRaw);
      if (!wasFlowing) input.pause();
      clear();
      if (action)
        resolve({
          action,
          selected: [...selection],
          ...(item ? { item } : {}),
        });
      else reject(new Cancelled());
    }

    const cancel = () => finish();
    function keypress(text: string | undefined, key: Key) {
      const row = rows[cursor];
      const item = row?.item;
      hint = "";
      if (key.ctrl && key.name === "c") return cancel();
      if (key.name === "escape") return finish("back");
      if (key.ctrl && key.name === "d" && details && item)
        return finish("details", item.value);
      if (key.name === "return") {
        if (!required || selection.size) return finish("accept");
        hint = "Select at least one.";
      } else if (key.name === "up") cursor--;
      else if (key.name === "down") cursor++;
      else if (key.name === "left" && row && !search) {
        collapsed.add(row.group);
        cursor = rows.findIndex(({ group }) => group === row.group);
      } else if (key.name === "right" && row) collapsed.delete(row.group);
      else if (key.name === "space" && row) {
        if (item) {
          toggle(selection, item.value, onToggle);
        } else if (!collapsed.delete(row.group)) collapsed.add(row.group);
      } else if (key.ctrl && key.name === "u") {
        search = "";
        cursor = 0;
      } else if (key.name === "backspace") {
        search = Array.from(search).slice(0, -1).join("");
        cursor = 0;
      } else if (text && !key.ctrl && !key.meta && !/[\p{C}]/u.test(text)) {
        search = (search + text).slice(0, 120);
        cursor = 0;
      }
      draw();
    }

    if (signal.aborted || input.readableEnded || input.destroyed) {
      reject(new Cancelled());
      return;
    }
    emitKeypressEvents(input);
    input.on("keypress", keypress);
    input.once("end", cancel);
    input.once("close", cancel);
    signal.addEventListener("abort", cancel, { once: true });
    output.on("resize", draw);
    input.setRawMode(true);
    input.resume();
    draw();
  });
}

export function createTerminal(
  input: ReadStream,
  output: WriteStream,
  signal: AbortSignal,
  plain: boolean,
): Terminal {
  const line = (message: string) => {
    output.write(`${terminalText(message)}\n`);
  };
  const numbered =
    plain ||
    process.env.TERM === "dumb" ||
    (output.columns > 0 && output.columns < 32) ||
    (output.rows > 0 && output.rows < 8);
  let reader: ReturnType<typeof createInterface> | undefined;
  let lines: AsyncIterator<string> | undefined;

  async function answer() {
    signal.throwIfAborted();
    if (!reader) {
      reader = createInterface({ input, output, terminal: false, signal });
      lines = reader[Symbol.asyncIterator]();
    }
    const result = await lines?.next();
    if (!result || result.done || result.value.trim() === "cancel")
      throw new Cancelled();
    return result.value.trim();
  }

  async function choose(message: string, choices: Choice[]) {
    if (numbered) {
      line(message);
      choices.forEach(({ label }, index) => {
        line(`  ${index + 1}. ${label}`);
      });
      line("Enter a number or type cancel.");
      while (true) {
        const value = await answer();
        const choice = value ? choices[Number(value) - 1] : choices[0];
        if (choice) return choice.value;
        line("Choose one of the listed numbers.");
      }
    }
    if (signal.aborted || input.readableEnded || input.destroyed)
      throw new Cancelled();
    const active = new AbortController();
    const stop = () => active.abort();
    input.once("end", stop);
    input.once("close", stop);
    try {
      const value = await select({
        message: terminalText(message),
        options: choices.map(({ value, label }) => ({
          value,
          label: terminalText(label),
        })),
        showInstructions: true,
        withGuide: false,
        maxItems: 5,
        input,
        output,
        signal: AbortSignal.any([signal, active.signal]),
      });
      if (isCancel(value)) throw new Cancelled();
      return value;
    } finally {
      input.off("end", stop);
      input.off("close", stop);
    }
  }

  async function pick(options: Picker): Promise<Selection> {
    if (!numbered) return keyboardPicker(input, output, signal, options);
    const { message, items, required, details, hints } = options;
    const selected = new Set(options.selected);
    let search = "";
    while (true) {
      const matches = matching(items, search);
      const currentHints = hints?.([...selected]);
      line(`${message} (${selected.size} selected)`);
      matches.forEach(({ group, label, hint, value }, index) => {
        const note = currentHints?.get(value) ?? hint;
        line(
          `  ${index + 1}. [${selected.has(value) ? "x" : " "}] ${group} / ${label}${note ? ` (${note})` : ""}`,
        );
      });
      if (!matches.length) line("No matches.");
      line(
        `Number toggles, /search filters, / clears, Enter accepts, back returns${details ? ", d NUMBER shows details" : ""}.`,
      );
      const value = await answer();
      if (value === "back") return { action: "back", selected: [...selected] };
      if (!value) {
        if (!required || selected.size)
          return { action: "accept", selected: [...selected] };
        line("Select at least one.");
      } else if (value.startsWith("/")) search = value.slice(1);
      else {
        const match = /^(d )?(\d+)$/.exec(value);
        const item = match && matches[Number(match[2]) - 1];
        if (!item) line("Choose one of the listed numbers or enter a search.");
        else if (match[1]) {
          if (details)
            return {
              action: "details",
              selected: [...selected],
              item: item.value,
            };
        } else toggle(selected, item.value, options.onToggle);
      }
    }
  }

  return { line, choose, pick, close: () => reader?.close() };
}
