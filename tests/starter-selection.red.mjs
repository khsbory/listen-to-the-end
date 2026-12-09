import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Renderer } from "@openuidev/react-lang";
import { library, ThemeProvider } from "@openuidev/intelligent-ui-library";

// Synthetic OpenUI Lang fixture for the unmodified starter registry only.
const fixture = `root = Col([Card([Title("Fixture Signal Lab"), Text("10:15 - Copper Room")]), Card([Title("Fixture Echo Walk"), Text("11:00 - Indigo Room")]), Card([Title("Fixture Rhythm Circle"), Text("12:30 - Amber Room")])])`;
const html = renderToStaticMarkup(
  createElement(ThemeProvider, { mode: "light" }, createElement(Renderer, { library, response: fixture })),
);
for (const title of ["Fixture Signal Lab", "Fixture Echo Walk", "Fixture Rhythm Circle"]) {
  assert.ok(html.includes(title), `OpenUI renderer should display ${title}`);
}
console.log("Starter OpenUI renderer displayed all three synthetic cards.");
assert.ok(/<button\b[^>]*aria-label="Select Fixture Echo Walk/.test(html), "The rendered card must expose a named keyboard selection button.");
