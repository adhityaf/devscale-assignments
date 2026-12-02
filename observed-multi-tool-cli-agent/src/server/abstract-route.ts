import { extractAbstraction } from "../pipelines/extract-abstraction.ts";
import { matchTopic } from "../pipelines/match-topic.ts";
import { z } from "zod";

const page = await Bun.file(new URL("./assets/abstract.html", import.meta.url)).text();
const maxLength = 100_000;
const comparisonInput = z.object({
  abstractionId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  title: z.string().trim().min(1).max(2000),
});

export async function handleAbstractRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);

  if (!["/abstract", "/abstract/compare"].includes(url.pathname)) return null;

  if (request.method === "GET") {
    return new Response(page, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
  }

  if (request.headers.get("origin") && request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "Requests must come from the same page." }, { status: 403 });
  }

  if (url.pathname === "/abstract/compare") {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid comparison input." }, { status: 400 });
    }
    const parsed = comparisonInput.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: "Enter the abstract ID as a positive integer and a title of 1–2,000 characters." },
        { status: 400 },
      );
    }

    try {
      const result = await matchTopic.run({ input: parsed.data });
      return Response.json(result.output, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      console.error("Title comparison failed:", error);
      return Response.json(
        {
          error:
            "The comparison failed. Make sure an abstract with that ID is stored. Error details are in the Studio terminal.",
        },
        { status: 500 },
      );
    }
  }

  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "text/plain") {
    return Response.json({ error: "Send the abstract as plain text." }, { status: 415 });
  }

  const text = await request.text();

  if (!text.trim() || text.length > maxLength) {
    return Response.json(
      { error: "Enter an abstract of 1–100,000 characters. The text must not be only whitespace." },
      { status: 400 },
    );
  }

  try {
    const result = await extractAbstraction.run({ input: { text } });
    return Response.json(result.output, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Abstract extraction failed:", error);
    return Response.json(
      { error: "Extraction or saving failed. Check the Studio terminal before trying again." },
      { status: 500 },
    );
  }
}
