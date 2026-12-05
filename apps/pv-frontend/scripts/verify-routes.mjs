import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// The workspace keeps one .env at the repository root; load it so this script sees
// the same configuration the server it boots will see.
for (const name of [".env", ".env.local"]) {
  const path = resolve(import.meta.dirname, "../../..", name);
  if (existsSync(path)) process.loadEnvFile(path);
}

/**
 * The style attributes `style-src-attr` permits, kept in sync with the policy by
 * importing it rather than by restating it.
 *
 * The policy listed one hash and Next emits two, so every `fill` image in
 * production was blocked and the product page collapsed. Reading the hashes
 * from the same module the proxy uses means the gate below cannot drift from
 * what the browser is actually sent.
 */
const { NEXT_IMAGE_STYLE_HASHES } = await import("../src/lib/security-headers.ts");
const allowedStyleHashes = new Set(NEXT_IMAGE_STYLE_HASHES);

function styleAttributeHash(declaration) {
  return `sha256-${createHash("sha256").update(declaration).digest("base64")}`;
}

/**
 * Boots the production build and checks every public route answers and renders the
 * shell. This catches what a typecheck cannot: a route that compiles but throws at
 * request time — a missing environment variable, a bad query, a deleted component
 * still referenced by a layout.
 *
 * Routes that read the database are only checked when DATABASE_URL is set, so the
 * suite still means something in CI without a database rather than failing there.
 */

const port = 4187;
const origin = `http://127.0.0.1:${port}`;

/**
 * Nothing is genuinely database-free any more.
 *
 * `/track` was here because its own page reads nothing — but it renders inside
 * the storefront layout, which loads the brand strip and the customer session on
 * every route beneath it. So without a `DATABASE_URL` this suite booted a server
 * and asserted one route that was always going to 500, which is worse than
 * asserting nothing: it failed the gate for a reason unrelated to the change
 * being verified. A layout dependency belongs to every route under it.
 */
const staticRoutes = [];
const databaseRoutes = [
  "/",
  "/track",
  "/shop",
  "/categories",
  "/search",
  "/cart",
  "/contact",
  "/device-swap",
  "/about",
  "/returns",
  "/privacy",
  "/terms",
  "/account/sign-in",
  "/account/register",
  "/account/forgot-password",
];

/**
 * The customer account is the only gated part of the storefront, and it must
 * send a signed-out visitor to the customer sign-in page — never to the staff
 * one. The two identity stacks share no session and no code path (AGENTS.md §5),
 * and a redirect that crossed them would be the first visible sign that they had
 * started to merge.
 */
const protectedAccountRoutes = [
  "/account",
  "/account/orders",
  "/account/saved",
  "/account/details",
  // The post-sign-up welcome. It is reached only with a session in hand, so a
  // signed-out request must be turned away like any other account route —
  // otherwise it becomes a page that congratulates a stranger on an account
  // that does not exist.
  "/account/welcome",
];

/**
 * Every protected admin route must send an unauthenticated visitor to the login
 * screen. This is the check the work plan claimed for months before it existed:
 * a route that renders admin data to a signed-out request is the failure the
 * whole session layer is there to prevent, and it is exactly the kind of thing a
 * typecheck cannot see.
 */
const protectedAdminRoutes = [
  "/admin",
  "/admin/profile",
  "/admin/products",
  "/admin/storefront",
  "/admin/categories",
  "/admin/categories/types",
  "/admin/devices",
  "/admin/delivery",
  "/admin/orders",
  "/admin/payments",
  "/admin/customers",
  "/admin/reviews",
  "/admin/contact",
  "/admin/device-swaps",
  "/admin/staff",
  "/admin/roles",
  "/admin/settings",
];

/**
 * The API answers JSON, not the HTML shell, so these are checked separately.
 * `/api/v1/cart` with no cookie is the honest empty cart rather than an error —
 * a visitor who has never added anything is not a failure case.
 */
const apiRoutes = [
  { path: "/api/v1/cart", method: "GET", expect: 200 },
  // A checkout with no Idempotency-Key header must be refused, not quietly
  // accepted: that header is what stops a retried order being placed twice.
  { path: "/api/v1/checkout", method: "POST", expect: 422 },
  { path: "/api/v1/device-swap-enquiries", method: "POST", expect: 422 },
];

const routes = process.env.DATABASE_URL?.trim()
  ? [...databaseRoutes, ...staticRoutes]
  : staticRoutes;

/**
 * A product page, found by following the first product link on the home page.
 *
 * It cannot be a fixed path — the slug depends on what is published — and
 * leaving it out is why a product page that threw on every request shipped:
 * every route in the list above still answered 200. A shop with nothing
 * published has no link to follow, and the check is skipped rather than failed.
 */
async function findProductRoute() {
  const response = await fetch(`${origin}/`, { redirect: "manual" });
  if (!response.ok) return null;
  const match = (await response.text()).match(/href="(\/products\/[^"?#]+)"/);
  return match?.[1] ?? null;
}

const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
  { cwd: process.cwd(), env: process.env, stdio: ["ignore", "pipe", "pipe"] },
);

let serverOutput = "";
server.stdout.on("data", (chunk) => (serverOutput += chunk.toString()));
server.stderr.on("data", (chunk) => (serverOutput += chunk.toString()));

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(origin, { redirect: "manual" });
      if (response.status > 0) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error(`Production server did not become ready.\n${serverOutput}`);
}

let failure;
try {
  await waitForServer();
  const results = [];
  let nonced = 0;
  const productRoute = process.env.DATABASE_URL?.trim() ? await findProductRoute() : null;
  for (const route of productRoute === null ? routes : [...routes, productRoute]) {
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    if (response.status < 200 || response.status >= 400) {
      throw new Error(`${route} returned HTTP ${response.status}\n${serverOutput}`);
    }
    const body = await response.text();
    if (!body.includes("Pouch Villa")) {
      throw new Error(`${route} did not render the Pouch Villa shell`);
    }

    /*
      A page that throws inside a Suspense boundary streams its shell first, so
      the response is still 200 and still contains the shell — the status check
      and the shell check above both pass while the visitor gets "This page could
      not load."

      That is not hypothetical. The home page shipped in exactly that state after
      it began reading two tables a migration had not yet created: every route
      here answered 200, and the product check below was *skipped*, because a
      broken home page has no product link to follow and that is indistinguishable
      from a shop with nothing published.

      The error boundary itself is no use as a signal — it is a Client Component,
      so it renders in the browser and never appears in this HTML. What does
      appear is the flight row React streams in its place: `N:E{"digest":"…"}`,
      which is the rejected-row encoding that tells the client to show a boundary.
      Matching that catches the failure wherever the boundary happens to live.
    */
    if (/\d+:E\{\\?"digest\\?":/.test(body)) {
      throw new Error(
        `${route} streamed a server error and rendered its error boundary.\n` +
          "The response is still 200 because the shell streamed before the error. " +
          "The server output below has the reason — most often a query against a " +
          "table a migration has not created yet.\n" +
          serverOutput,
      );
    }

    /*
      Every script on every page must carry the nonce. One that does not is a
      script the browser refuses to run, and the page breaks in production while
      a typecheck, a build and every other check here still pass.

      Checked on each route rather than only the home page: a hand-written
      <script> tends to be added to one page, and the point of the gate is to
      catch it wherever it lands.
    */
    const unnonced = [...body.matchAll(/<script\b([^>]*)>/g)]
      .map((match) => match[1])
      .filter((attrs) => !attrs.includes("nonce="));
    if (unnonced.length > 0) {
      throw new Error(
        `${unnonced.length} script tag(s) on ${route} carry no nonce and would be blocked by the ` +
          `Content-Security-Policy. If it is one of ours, read x-nonce from headers().`,
      );
    }
    nonced += body.match(/<script\b/g)?.length ?? 0;

    /*
      And every inline style attribute must be one `style-src-attr` permits.
      This is the gate that was missing when the policy listed one of the two
      declarations `next/image` emits: the build passed, the route answered 200,
      and every `fill` image in production was blocked by the browser.
    */
    for (const [, declaration] of body.matchAll(/ style="([^"]*)"/g)) {
      const unescaped = declaration.replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
      if (!allowedStyleHashes.has(styleAttributeHash(unescaped))) {
        throw new Error(
          `${route} carries a style attribute the Content-Security-Policy blocks:
` +
            `  ${unescaped}
  ${styleAttributeHash(unescaped)}
` +
            "Prefer a class. If it comes from the framework, add its hash to " +
            "NEXT_IMAGE_STYLE_HASHES in src/lib/security-headers.ts.",
        );
      }
    }

    results.push(`${response.status} ${route}`);
  }

  // Check the actual HTML head a share crawler receives, including Next's metadata merging.
  const descriptions = new Set();
  for (const route of productRoute === null ? routes : [...routes, productRoute]) {
    const response = await fetch(`${origin}${route}`, {
      headers: { "User-Agent": "WhatsApp" },
      redirect: "manual",
    });
    const head = (await response.text()).split("</head>", 1)[0];
    const images = [...head.matchAll(/<meta property="og:image" content="([^"]+)"\/>/g)];
    const expectedImagePath = `/social/v1${route === "/" ? "/home" : route}`;
    if (
      !response.ok ||
      images.length !== 1 ||
      new URL(images[0][1]).pathname !== expectedImagePath
    ) {
      throw new Error(`${route} did not serve its own Open Graph card in the HTML head`);
    }
    const description = head.match(/<meta property="og:description" content="([^"]+)"\/>/)?.[1];
    if (!description || descriptions.has(description)) {
      throw new Error(`${route} did not serve a distinct Open Graph description in the HTML head`);
    }
    descriptions.add(description);
  }

  // Exercise the bundled renderer and its local brand assets without a database.
  for (const name of ["home", "about", "returns", "device-swap"]) {
    const route = `/social/v1/${name}`;
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    if (!response.ok || response.headers.get("content-type") !== "image/png") {
      throw new Error(`${route} did not serve a PNG (HTTP ${response.status})\n${serverOutput}`);
    }
    const png = Buffer.from(await response.arrayBuffer());
    if (png.length < 24 || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) {
      throw new Error(`${route} did not serve a 1200 × 630 card`);
    }
    results.push(`200 ${route} (1200 × 630 PNG)`);
  }

  /*
    The security headers, asserted against a running server rather than a unit
    test, because what matters is that the proxy actually runs on a document
    request and that Next honours the nonce it was given. A policy that is
    correct in a string builder and absent from the response protects nothing.
  */
  {
    const response = await fetch(`${origin}/`, { redirect: "manual" });
    const csp = response.headers.get("content-security-policy") ?? "";
    if (csp === "") throw new Error("/ served no Content-Security-Policy header");
    if (csp.includes("'unsafe-inline'")) {
      throw new Error("Content-Security-Policy allows 'unsafe-inline'; AGENTS.md §5 forbids it");
    }
    if (!/script-src[^;]*'nonce-/.test(csp)) {
      throw new Error("Content-Security-Policy does not carry a script nonce");
    }
    for (const header of ["x-content-type-options", "referrer-policy", "x-frame-options"]) {
      if (!response.headers.has(header)) throw new Error(`/ served no ${header} header`);
    }

    // The per-script nonce check runs in the route loop above, on every page
    // rather than only this one. This block asserts the header itself.
    results.push(`CSP ok on every route, ${nonced} script tags, all nonced`);
  }

  /*
    The order-document route, asserted to *load* rather than to render.

    It builds a PDF, which pulls pdf-lib, a QR encoder and a 13KB base64 logo
    module into a serverless function. None of that is exercised by a typecheck,
    a unit test or a `next build` — those run under a different module resolver
    than the bundled function does, and the failure mode is an import that
    resolves everywhere except in production.

    An anonymous request for an order id that cannot exist takes the route all
    the way through its imports, its session lookup and a real database query
    before returning 404 at the authorisation check. So a 404 here proves the
    module graph loaded; a 500 is the bundling failure this exists to catch.

    Only the deliberate 404 is acceptable. Nothing is asserted about the PDF
    itself — producing one needs an order and a session, which the unit tests
    cover and this cannot.
  */
  if (process.env.DATABASE_URL?.trim()) {
    const missingOrder = "00000000-0000-4000-8000-000000000000";
    for (const kind of ["invoice", "receipt"]) {
      const route = `/api/v1/orders/${missingOrder}/receipt?kind=${kind}`;
      const response = await fetch(`${origin}${route}`, { redirect: "manual" });
      if (response.status !== 404) {
        throw new Error(
          `${route} returned HTTP ${response.status}; an unauthorised request for a ` +
            "non-existent order must be refused with 404. A 500 here is usually a " +
            "module that cannot be resolved inside the bundled function — pdf-lib, " +
            "qrcode, or the generated logo asset.\n" +
            serverOutput,
        );
      }
      results.push(`404 ${route}`);
    }
  }

  for (const route of protectedAdminRoutes) {
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    // Next answers a redirecting Server Component with 307.
    if (response.status !== 307 && response.status !== 302) {
      throw new Error(
        `${route} returned HTTP ${response.status}; a signed-out request must be redirected to /admin/login`,
      );
    }
    const location = response.headers.get("location") ?? "";
    if (!location.includes("/admin/login")) {
      throw new Error(`${route} redirected to ${location} rather than /admin/login`);
    }
    results.push(`${response.status} ${route} -> /admin/login`);
  }

  if (process.env.DATABASE_URL?.trim()) {
    for (const route of protectedAccountRoutes) {
      const response = await fetch(`${origin}${route}`, { redirect: "manual" });
      if (response.status !== 307 && response.status !== 302) {
        throw new Error(
          `${route} returned HTTP ${response.status}; a signed-out request must be redirected to the customer sign-in`,
        );
      }
      const location = response.headers.get("location") ?? "";
      if (!location.includes("/account/sign-in")) {
        throw new Error(`${route} redirected to ${location} rather than /account/sign-in`);
      }
      if (location.includes("/admin")) {
        throw new Error(`${route} redirected a customer into the staff login at ${location}`);
      }
      results.push(`${response.status} ${route} -> /account/sign-in`);
    }

    for (const route of apiRoutes) {
      const response = await fetch(`${origin}${route.path}`, {
        method: route.method,
        redirect: "manual",
        ...(route.method === "POST"
          ? { headers: { "Content-Type": "application/json" }, body: "{}" }
          : {}),
      });
      if (response.status !== route.expect) {
        throw new Error(
          `${route.method} ${route.path} returned HTTP ${response.status}, expected ${route.expect}\n${serverOutput}`,
        );
      }
      const body = await response.json();
      if (typeof body?.ok !== "boolean") {
        throw new Error(`${route.method} ${route.path} did not answer the { ok } envelope`);
      }
      results.push(`${response.status} ${route.method} ${route.path}`);
    }
  }

  console.log(results.join("\n"));
  if (routes === staticRoutes) {
    console.log("(database-backed routes skipped: DATABASE_URL is not set)");
  }
} catch (error) {
  failure = error;
} finally {
  // Waiting for the child to actually exit avoids a libuv assertion on Windows,
  // where the process was torn down while its stdio handles were still closing.
  server.kill("SIGTERM");
  await Promise.race([once(server, "exit"), new Promise((r) => setTimeout(r, 5000))]);
}

if (failure) {
  console.error(failure.message);
  process.exit(1);
}
