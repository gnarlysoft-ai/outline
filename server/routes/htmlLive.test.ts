import { parser, serializer } from "@server/editor";
import { getTestServer } from "@server/test/support";

const server = getTestServer();

describe("/embeds/html-live", () => {
  it("should run in a sandbox without the wiki's origin", async () => {
    const res = await server.get("/embeds/html-live");
    const policy = res.headers.get("content-security-policy") ?? "";

    expect(res.status).toEqual(200);
    expect(policy).toContain("sandbox allow-scripts;");
    expect(policy).not.toContain("allow-same-origin");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-src 'none'");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("live HTML in Markdown", () => {
  const html = [
    "<!doctype html>",
    "",
    "<style>b { color: red }</style>",
    "<script>",
    "  const a = `one ${1 + 1}`; // a * b _c_ \\n &amp;",
    '  document.title = "```";',
    "</script>",
  ].join("\n");

  it("should keep the HTML and the height through a round trip", () => {
    const markdown = `Before\n\n\`\`\`\`html-live-640\n${html}\n\`\`\`\`\n\nAfter`;
    const doc = parser.parse(markdown);
    const block = doc!.child(1);

    expect(block.type.name).toEqual("code_block");
    expect(block.attrs.language).toEqual("html-live-640");
    expect(block.textContent).toEqual(html);

    const again = parser.parse(serializer.serialize(doc!));
    expect(again!.toJSON()).toEqual(doc!.toJSON());
  });
});
