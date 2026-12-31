import { getHtmlLiveHeight, isHtmlLiveLanguage } from "./htmlLive";

describe("isHtmlLiveLanguage", () => {
  it("should match live HTML with and without a height", () => {
    expect(isHtmlLiveLanguage("html-live")).toBe(true);
    expect(isHtmlLiveLanguage("html-live-640")).toBe(true);
  });

  it("should not match other languages", () => {
    for (const language of ["html", "html-live-", "html-live-x", "", null]) {
      expect(isHtmlLiveLanguage(language)).toBe(false);
    }
  });
});

describe("getHtmlLiveHeight", () => {
  it("should read, default and limit the height", () => {
    expect(getHtmlLiveHeight("html-live-640")).toBe(640);
    expect(getHtmlLiveHeight("html-live")).toBe(480);
    expect(getHtmlLiveHeight("html-live-1")).toBe(80);
    expect(getHtmlLiveHeight("html-live-999999")).toBe(5000);
  });
});
