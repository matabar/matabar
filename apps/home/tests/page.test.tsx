import { expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import Page from "../app/page"

const html = renderToStaticMarkup(<Page />)

test("the landing page shows the domain as its heading", () => {
  expect(html).toContain("<h1")
  expect(html).toContain("matabar.online")
})

// The page has no links yet. When it gets some, every internal one must point
// to a route that exists, so this list and the app directory must agree.
const routes = new Set(["/"])

test("every internal link points to an existing route", () => {
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? "")
  for (const href of hrefs.filter((h) => h.startsWith("/"))) {
    expect(routes.has(href)).toBe(true)
  }
})
